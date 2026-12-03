import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  computeLibraryHallLayout,
  normalizeBookTitleForMatch,
  SHELF_BAY_WIDTH,
  SHELF_TIERS_Y,
  type BookcaseBaySpec,
  type Library3DBook,
  type LibraryBookPlacement,
  type LibraryHallLayout,
  type PaintingFrameSpec,
} from "./libraryBookModel";
import { BookFoleyAudio } from "./bookFoleyAudio";
import {
  loadSavedStudyAvatarConfig,
  type StudyAvatarConfig,
  type StudyAvatarExpressionMood,
} from "../desktop/studyAvatarModel";
import {
  buildLibraryNavGrid,
  clampToNearestWalkablePoint,
  isNearLibraryNorthDoor,
  type LibraryNavGrid,
} from "./libraryNavGrid";
import {
  LibraryAvatarController,
  type LibraryAvatarScreenAnchor,
} from "./libraryAvatarController";
import {
  createBookBackCoverTexture,
  createBookshopWalnutTexture,
  createBookSpineTexture,
  createEditorialFrontCoverMaps,
  createGalleryPaintingTexture,
  createPageBlockTexture,
  createRealFrontCoverTexture,
  createSunlitOakFloorTexture,
  extractPaletteFromCoverImage,
  getBookBasePalette,
} from "./bookshopTextures";

export type BookshopCameraMode = "third_person" | "first_person";

export interface BookshopHoverInfo {
  book: Library3DBook;
  x: number;
  y: number;
}

export interface BookshopHotspotHoverInfo {
  kind: "northDoor" | "avatar";
  label: string;
  x: number;
  y: number;
}

export interface BookshopLibraryCallbacks {
  onHoverBook?: (info: BookshopHoverInfo | null) => void;
  onHoverHotspot?: (info: BookshopHotspotHoverInfo | null) => void;
  onHeldBookChange?: (book: Library3DBook | null) => void;
  onAvatarReadingBookChange?: (book: Library3DBook | null) => void;
  onOpenBookRequest?: (book: Library3DBook) => void;
  onCameraModeChange?: (mode: BookshopCameraMode) => void;
  onAvatarClick?: () => void;
  onAvatarScreenAnchor?: (anchor: LibraryAvatarScreenAnchor | null) => void;
  onNearNorthDoorChange?: (near: boolean) => void;
  onReturnToStudyRoom?: () => void;
}

interface BookMaterialBundle {
  book: Library3DBook;
  frontMat: THREE.MeshStandardMaterial;
  spineMat: THREE.MeshStandardMaterial;
  backMat: THREE.MeshStandardMaterial;
  boardEdgeMat: THREE.MeshStandardMaterial;
  disposables: Array<{ dispose(): void }>;
  coverLoaded: boolean;
}

interface BookRuntime {
  placementId: string;
  book: Library3DBook;
  placement: LibraryBookPlacement;
  root: THREE.Group;
  frontCoverPivot: THREE.Group;
  homePos: THREE.Vector3;
  homeQuat: THREE.Quaternion;
  hoverAmount: number;
  highlightPulse: number;
}

const DEFAULT_CAM_POS = new THREE.Vector3(-1.45, 1.66, 5.45);
const DEFAULT_CAM_YAW = -0.34;
const DEFAULT_CAM_PITCH = 0.01;
const EYE_HEIGHT = 1.66;

// Session-persistent decoded photographic cover cache so books render with real covers immediately on frame 0
// without ever flashing back to placeholder covers!
const decodedCoverImageCache = new Map<string, HTMLImageElement>();

function getBookCoverCacheKey(book: Library3DBook): string | null {
  if (book.file?.filePath) return `file:${book.file.filePath}`;
  if (book.remoteCoverUrl) return `url:${book.remoteCoverUrl}`;
  if (book.bookRecord?.id && book.bookRecord.coverUrl) return `rec:${book.bookRecord.id}:${book.bookRecord.coverUrl}`;
  return null;
}

function computeBooksSignature(books: readonly Library3DBook[]): string {
  return books
    .map((b) => `${b.id}|${b.kind}|${b.canOpenInline ? 1 : 0}|${b.remoteCoverUrl ?? ""}|${b.file?.filePath ?? ""}`)
    .join("\n");
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = src;
  });
}

function shortestAngleLerp(current: number, target: number, alpha: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * alpha;
}

/**
 * Grand Sunlit Loft 3D Independent Bookshop Engine (Three.js r187):
 * - Soaring 15.6m × 16.0m × 5.55m gallery loft with warm matte caramel-ochre ceiling,
 *   crisp white crown molding, and long suspended matte-bronze ceiling track lighting rails
 * - Full North storefront wall with dark walnut entrance door + tall sky-blue glass transom,
 *   3 giant paned windows casting real diagonal daylight & mullion shadows across golden-oak
 *   floorboards, and a long low 2-tier slanted wooden display rack hugging the window sill
 * - 10 spaced tall open-back satin walnut wall bookcases displaying books cleanly face-out
 *   against sunlit cream plaster walls, alternating with 6 framed impressionist paintings
 * - Spacious center floor with foreground right wooden slanted lectern, foreground 4-column
 *   stack table, long 6-legged central gallery table, checkout counter, and cafe tables
 * - Shared unit BoxGeometry + deduplicated per-book material bundles for silky 60fps performance
 *   with 250+ physical 3D books and real photographic covers hydrated via BookCoverCache!
 */
export class BookshopLibraryEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: BookshopLibraryCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(-9, -9);
  private readonly foley = new BookFoleyAudio();

  private isNight: boolean;
  private layout: LibraryHallLayout;
  private navGrid: LibraryNavGrid;
  private readonly avatarController: LibraryAvatarController;

  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly roomGroup = new THREE.Group();
  private readonly booksGroup = new THREE.Group();
  private readonly roomDisposables: Array<{ dispose(): void }> = [];
  private readonly sharedDisposables: Array<{ dispose(): void }> = [];
  private readonly bookMaterialCache = new Map<string, BookMaterialBundle>();
  private readonly bookRuntimes = new Map<string, BookRuntime>();
  private readonly pickMeshes: THREE.Object3D[] = [];
  private floorMesh: THREE.Mesh | null = null;
  private northDoorMeshes: THREE.Object3D[] = [];
  private northDoorOutline: THREE.LineSegments | null = null;

  private cameraMode: BookshopCameraMode = "third_person";
  private orbitYaw = DEFAULT_CAM_YAW;
  private targetOrbitYaw = DEFAULT_CAM_YAW;
  private orbitPitch = 0.19;
  private targetOrbitPitch = 0.19;
  private orbitDist = 3.08;
  private targetOrbitDist = 3.08;
  private hoveredHotspot: "northDoor" | "avatar" | null = null;
  private nearNorthDoor = false;
  private lastEmittedAvatarAnchor: LibraryAvatarScreenAnchor | null = null;

  private readonly unitBoxGeo: THREE.BoxGeometry;
  private readonly pageBlockMat: THREE.MeshStandardMaterial;
  private readonly endpaperMat: THREE.MeshStandardMaterial;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly bounceLight: THREE.DirectionalLight;
  private readonly inspectKeyLight: THREE.PointLight;

  private readonly camPos = DEFAULT_CAM_POS.clone();
  private readonly targetCamPos = DEFAULT_CAM_POS.clone();
  private readonly thirdPersonLookAt = new THREE.Vector3();
  private readonly tmpCamDesiredPos = new THREE.Vector3();
  private readonly tmpCamDesiredLook = new THREE.Vector3();
  private camYaw = DEFAULT_CAM_YAW;
  private targetCamYaw = DEFAULT_CAM_YAW;
  private camPitch = DEFAULT_CAM_PITCH;
  private targetCamPitch = DEFAULT_CAM_PITCH;

  private hoveredPlacementId: string | null = null;
  private heldPlacementId: string | null = null;
  private avatarReadingPlacementId: string | null = null;
  private openingPlacementId: string | null = null;
  private openingElapsed = 0;
  private readonly openingDuration = 0.36;
  private openingCallback: ((book: Library3DBook) => void) | null = null;

  private inspectRotY = 0;
  private inspectRotX = 0.03;
  private inspectVelY = 0;
  private inspectVelX = 0;
  private inspectDist = 0.54;
  private targetInspectDist = 0.54;

  private isDragging = false;
  private dragMode: "look" | "pan" | "inspect" = "look";
  private dragMoved = 0;
  private lastPointer = { x: 0, y: 0 };
  private lastScreenPointer = { x: 0, y: 0 };
  private lastInspectMoveTime = 0;
  private hoverLockPointer = { x: -999, y: -999 };
  private readonly topStackPlacementIds = new Set<string>();

  private readonly keysDown = new Set<string>();
  private lastBooksSignature = "";
  private coverLoadGen = 0;
  private rafId = 0;
  private paused = false;
  private disposed = false;
  private lastFrameTime = performance.now();
  private lastWidth = 0;
  private lastHeight = 0;
  private lastDpr = 1;
  private needsResize = false;
  private readonly ro: ResizeObserver;

  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpQuatA = new THREE.Quaternion();
  private readonly tmpQuatB = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(
    container: HTMLElement,
    initialBooks: readonly Library3DBook[],
    initialNight: boolean,
    callbacks: BookshopLibraryCallbacks = {},
  ) {
    this.container = container;
    this.isNight = initialNight;
    this.callbacks = callbacks;
    this.layout = computeLibraryHallLayout(initialBooks);
    this.navGrid = buildLibraryNavGrid(this.layout);
    const initialAvatarConfig = loadSavedStudyAvatarConfig();
    this.cameraMode = initialAvatarConfig.presetId === "none" ? "first_person" : "third_person";

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(initialNight ? "#181513" : "#e8dfd0");

    // 55-deg airy gallery-loft architectural FOV (near=0.12 gives 2.4x crisper depth precision!)
    this.camera = new THREE.PerspectiveCamera(55, 16 / 10, 0.12, 65);
    this.camera.rotation.order = "YXZ";

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = initialNight ? 1.05 : 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = "library3d-canvas";
    this.container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = initialNight ? 0.25 : 0.36;
    roomEnv.dispose();
    pmrem.dispose();

    this.unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const pageTex = createPageBlockTexture();
    this.pageBlockMat = new THREE.MeshStandardMaterial({
      map: pageTex,
      roughness: 0.9,
      metalness: 0,
    });
    this.endpaperMat = new THREE.MeshStandardMaterial({
      color: "#f7f2e6",
      roughness: 0.92,
      metalness: 0,
    });
    this.sharedDisposables.push(this.unitBoxGeo, pageTex, this.pageBlockMat, this.endpaperMat);

    // Bright Loft Daylight Lighting Rig: sun streams through the giant North windows toward the SE floor & East wall!
    this.hemiLight = new THREE.HemisphereLight(
      initialNight ? "#6a7491" : "#fffcf4",
      initialNight ? "#2e2218" : "#d8a468",
      initialNight ? 0.48 : 1.12,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(
      initialNight ? "#93b2e8" : "#fff2d8",
      initialNight ? 0.44 : 2.3,
    );
    this.sunLight.position.set(-7.8, 5.4, -15.5);
    this.sunLight.target.position.set(1.8, 0.4, 1.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1.0;
    this.sunLight.shadow.camera.far = 38;
    this.sunLight.shadow.camera.left = -12.5;
    this.sunLight.shadow.camera.right = 12.5;
    this.sunLight.shadow.camera.top = 10.5;
    this.sunLight.shadow.camera.bottom = -10.5;
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.018;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Gentle warm indoor floor-bounce fill light so shadowed sides remain clear & inviting
    this.bounceLight = new THREE.DirectionalLight(
      initialNight ? "#ffc47c" : "#fff4e2",
      initialNight ? 0.58 : 0.42,
    );
    this.bounceLight.position.set(6.5, 4.2, 7.5);
    this.scene.add(this.bounceLight);

    // Soft studio light for close-up held book inspection
    this.inspectKeyLight = new THREE.PointLight("#fff8eb", 0, 2.8, 1.4);
    this.scene.add(this.inspectKeyLight);

    this.scene.add(this.roomGroup);
    this.scene.add(this.booksGroup);

    this.rebuildRoomArchitecture();
    this.avatarController = new LibraryAvatarController(
      this.scene,
      this.navGrid,
      initialAvatarConfig,
      initialNight,
      (intensity) => {
        if (!this.paused && !this.heldPlacementId && this.cameraMode === "third_person") {
          this.foley.playFootstep(intensity);
        }
      },
    );
    this.avatarController.setHiddenForInspect(this.cameraMode === "first_person");
    this.rebuildBooks(initialBooks);
    this.syncCameraForModeImmediate();
    this.callbacks.onCameraModeChange?.(this.cameraMode);

    this.bindEvents();
    this.syncSize();
    this.renderer.render(this.scene, this.camera);
    // Defer setSize to tick() so canvas.width/height is never cleared between rAF and paint (zero resize flicker!)
    this.ro = new ResizeObserver(() => {
      this.needsResize = true;
      if (this.paused && !this.disposed) {
        this.syncSize();
        this.renderer.render(this.scene, this.camera);
      }
    });
    this.ro.observe(this.container);

    this.rafId = window.requestAnimationFrame(this.tick);
  }

  public setMuted(muted: boolean): void {
    this.foley.setMuted(muted);
  }

  public setPaused(paused: boolean, hideHeldBook = false): void {
    if (this.disposed) return;
    if (this.heldPlacementId) {
      const rt = this.bookRuntimes.get(this.heldPlacementId);
      if (rt) rt.root.visible = !hideHeldBook;
    }
    if (paused) {
      // Render one clean frame without the held book so the transparent 3D guide floats over pure library space
      this.renderer.render(this.scene, this.camera);
      this.paused = true;
      this.keysDown.clear();
      if (this.rafId) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else {
      this.paused = false;
      this.lastFrameTime = performance.now();
      if (!this.rafId) {
        this.rafId = window.requestAnimationFrame(this.tick);
      }
    }
  }

  public setNightMode(night: boolean): void {
    if (this.isNight === night) return;
    this.isNight = night;
    this.scene.background = new THREE.Color(night ? "#181513" : "#e8dfd0");
    this.scene.environmentIntensity = night ? 0.25 : 0.36;
    this.renderer.toneMappingExposure = night ? 1.05 : 1.06;

    this.hemiLight.color.set(night ? "#6a7491" : "#fffcf4");
    this.hemiLight.groundColor.set(night ? "#2e2218" : "#d8a468");
    this.hemiLight.intensity = night ? 0.48 : 1.12;

    this.sunLight.color.set(night ? "#93b2e8" : "#fff2d8");
    this.sunLight.intensity = night ? 0.44 : 2.3;

    this.bounceLight.color.set(night ? "#ffc47c" : "#fff4e2");
    this.bounceLight.intensity = night ? 0.58 : 0.42;

    this.avatarController.setNightMode(night);
    this.rebuildRoomArchitecture();
  }

  public setAvatarConfig(config: StudyAvatarConfig): void {
    this.avatarController.setConfig(config);
    if (config.presetId === "none" && this.cameraMode === "third_person") {
      this.setCameraMode("first_person");
    } else {
      this.avatarController.setHiddenForInspect(this.cameraMode === "first_person" || Boolean(this.heldPlacementId));
    }
  }

  public setAvatarExpression(mood: StudyAvatarExpressionMood, durationSec = 4.5): void {
    this.avatarController.setExpressionMood(mood, durationSec);
  }

  public stopAvatarWalk(): void {
    this.avatarController.stopWalking();
  }

  public getCameraMode(): BookshopCameraMode {
    return this.cameraMode;
  }

  public setCameraMode(mode: BookshopCameraMode): void {
    const effectiveMode: BookshopCameraMode =
      mode === "third_person" && !this.avatarController.isEnabled() ? "first_person" : mode;
    if (this.cameraMode === effectiveMode) return;

    if (effectiveMode === "first_person") {
      const avPos = this.avatarController.getPosition(this.tmpVecA);
      this.targetCamPos.set(avPos.x, EYE_HEIGHT, avPos.z);
      this.clampCameraPosition(this.targetCamPos);
      this.targetCamYaw = this.targetOrbitYaw;
      this.targetCamPitch = THREE.MathUtils.clamp(-this.targetOrbitPitch * 0.45, -0.35, 0.25);
      this.cameraMode = "first_person";
      this.releaseAvatarReadingBook(true);
      this.avatarController.stopReadingBook();
      this.avatarController.setHiddenForInspect(true);
    } else {
      if (this.heldPlacementId) {
        this.putBackBook(true);
      }
      // Place avatar neatly at current first-person walkable floor spot before pulling camera out
      const clamped = clampToNearestWalkablePoint(this.navGrid, this.camPos.x, this.camPos.z);
      this.avatarController.walkToPoint(clamped.x, clamped.z, false);
      this.targetOrbitYaw = this.camYaw;
      this.targetOrbitPitch = 0.19;
      this.cameraMode = "third_person";
      this.avatarController.setHiddenForInspect(false);
    }
    this.callbacks.onCameraModeChange?.(this.cameraMode);
  }

  public toggleCameraMode(): BookshopCameraMode {
    const next: BookshopCameraMode = this.cameraMode === "third_person" ? "first_person" : "third_person";
    this.setCameraMode(next);
    return this.cameraMode;
  }

  private findBestRuntimeForBook(bookIdOrTitle: string): BookRuntime | null {
    const normQuery = normalizeBookTitleForMatch(bookIdOrTitle);
    let exactMatch: BookRuntime | null = null;
    let titleMatch: BookRuntime | null = null;

    for (const rt of this.bookRuntimes.values()) {
      if (rt.book.id === bookIdOrTitle) {
        if (
          !exactMatch ||
          (rt.placement.zone === "table" &&
            exactMatch.placement.zone === "table" &&
            rt.placement.tierIndex > exactMatch.placement.tierIndex)
        ) {
          exactMatch = rt;
        }
      } else if (normQuery && normalizeBookTitleForMatch(rt.book.title) === normQuery) {
        if (!titleMatch) titleMatch = rt;
      }
    }
    return exactMatch ?? titleMatch;
  }

  /**
   * Guides the 3D companion along the walkable aisles straight to a specific book's shelf/table,
   * pulses the target book with a warm highlight, and frames both the avatar and the shelf cleanly.
   */
  public guideAvatarToBook(
    bookIdOrTitle: string,
    options: { mood?: StudyAvatarExpressionMood; onArrived?: (book: Library3DBook) => void } = {},
  ): Library3DBook | null {
    const targetRt = this.findBestRuntimeForBook(bookIdOrTitle);
    if (!targetRt) return null;

    if (this.heldPlacementId) {
      this.putBackBook(true);
    }
    this.releaseAvatarReadingBook(true);
    targetRt.highlightPulse = 2.6;
    if (options.mood) {
      this.avatarController.setExpressionMood(options.mood, 5.5);
    }

    const { focusCameraPos, focusLookAt } = targetRt.placement;
    if (!this.avatarController.isEnabled()) {
      this.focusBookById(targetRt.book.id, false);
      options.onArrived?.(targetRt.book);
      return targetRt.book;
    }

    if (this.cameraMode !== "third_person") {
      this.cameraMode = "third_person";
      this.avatarController.setHiddenForInspect(false);
      this.callbacks.onCameraModeChange?.("third_person");
    }

    const standPt = clampToNearestWalkablePoint(this.navGrid, focusCameraPos.x, focusCameraPos.z);
    // Frame the companion from the wide-open aisle in a warm 3/4 portrait angle so both her smiling face
    // AND the actual found book open in her hands are crystal clear (never her back turned to the user!).
    const toBookDx = focusLookAt.x - standPt.x;
    const toBookDz = focusLookAt.z - standPt.z;
    const aisleYaw = Math.atan2(-toBookDx, -toBookDz);
    this.targetOrbitYaw = aisleYaw + 0.24;
    this.targetOrbitPitch = 0.14;
    this.targetOrbitDist = 2.22;

    this.avatarController.walkToReadBook(
      standPt.x,
      standPt.z,
      focusLookAt.x,
      focusLookAt.y,
      focusLookAt.z,
      () => {
        this.claimAvatarReadingBook(targetRt.placementId);
        this.avatarController.setExpressionMood(options.mood ?? "happy", 5.5);
        options.onArrived?.(targetRt.book);
      },
      aisleYaw - 0.14,
    );
    return targetRt.book;
  }

  public getAvatarReadingBook(): Library3DBook | null {
    if (!this.avatarReadingPlacementId) return null;
    return this.bookRuntimes.get(this.avatarReadingPlacementId)?.book ?? null;
  }

  /**
   * Hands the book currently held by the companion directly into the user's close-up 3D inspection view.
   */
  public takeAvatarReadingBook(): boolean {
    const id = this.avatarReadingPlacementId;
    if (!id || !this.bookRuntimes.has(id)) return false;
    this.releaseAvatarReadingBook(true);
    this.avatarController.stopReadingBook();
    this.pickUpPlacement(id);
    return true;
  }

  private syncAvatarReadingBookVisual(): void {
    if (!this.avatarReadingPlacementId) return;
    const rt = this.bookRuntimes.get(this.avatarReadingPlacementId);
    if (!rt) return;
    const mats = this.bookMaterialCache.get(rt.book.id);
    if (!mats) return;
    this.avatarController.setReadingBookVisual({
      coverColor: `#${mats.boardEdgeMat.color.getHexString()}`,
      frontMap: mats.frontMat.map,
      backMap: mats.backMat.map,
    });
  }

  private claimAvatarReadingBook(placementId: string): void {
    if (this.disposed || this.heldPlacementId) return;
    const rt = this.bookRuntimes.get(placementId);
    if (!rt) return;
    if (this.avatarReadingPlacementId && this.avatarReadingPlacementId !== placementId) {
      this.releaseAvatarReadingBook(true);
    }
    this.avatarReadingPlacementId = placementId;
    const isBuriedInStack =
      rt.placement.zone === "table" && !this.topStackPlacementIds.has(placementId);
    if (!isBuriedInStack) {
      rt.root.visible = false;
    }
    if (this.hoveredPlacementId === placementId) {
      this.hoveredPlacementId = null;
      this.callbacks.onHoverBook?.(null);
    }
    this.syncAvatarReadingBookVisual();
    this.foley.playBookPickup(false);
    this.callbacks.onAvatarReadingBookChange?.(rt.book);
  }

  private releaseAvatarReadingBook(silent = false): void {
    if (!this.avatarReadingPlacementId) return;
    const rt = this.bookRuntimes.get(this.avatarReadingPlacementId);
    if (rt && this.heldPlacementId !== this.avatarReadingPlacementId) {
      rt.root.visible = true;
    }
    this.avatarReadingPlacementId = null;
    this.callbacks.onAvatarReadingBookChange?.(null);
    if (!silent) {
      this.foley.playBookPickup(true);
    }
  }

  /**
   * Gently strolls the companion to browse a random displayed bookshelf when idle in autonomous mode,
   * picks the book off the shelf into her hands, and reads it with real cover art & gentle page turns.
   */
  public strollAvatarToRandomShelf(): boolean {
    if (
      this.disposed ||
      this.paused ||
      this.heldPlacementId ||
      this.cameraMode !== "third_person" ||
      !this.avatarController.isEnabled()
    ) {
      return false;
    }
    const state = this.avatarController.getRuntimeState();
    if (state.isWalking) return false;

    const prevReadId = this.avatarReadingPlacementId;
    const shelfCandidates: BookRuntime[] = [];
    const fallbackCandidates: BookRuntime[] = [];
    for (const rt of this.bookRuntimes.values()) {
      if (rt.placementId === prevReadId) continue;
      // Never pull a buried book out from the middle of a table stack
      if (rt.placement.zone === "table" && !this.topStackPlacementIds.has(rt.placementId)) continue;
      const { focusCameraPos } = rt.placement;
      const dist = Math.hypot(focusCameraPos.x - state.x, focusCameraPos.z - state.z);
      if (dist >= 1.8 && dist <= 9.5) {
        if (rt.placement.zone === "shelf" || rt.placement.zone === "rack" || rt.placement.zone === "lectern") {
          shelfCandidates.push(rt);
        } else {
          fallbackCandidates.push(rt);
        }
      }
    }
    const pool = shelfCandidates.length > 0 ? shelfCandidates : fallbackCandidates;
    if (pool.length === 0) return false;

    // Return the previous book to its shelf before walking to the next one
    this.releaseAvatarReadingBook(true);
    this.avatarController.stopReadingBook();

    const pick = pool[Math.floor(Math.random() * pool.length)]!;
    const { focusCameraPos, focusLookAt } = pick.placement;
    const standPt = clampToNearestWalkablePoint(this.navGrid, focusCameraPos.x, focusCameraPos.z);
    return this.avatarController.walkToReadBook(
      standPt.x,
      standPt.z,
      focusLookAt.x,
      focusLookAt.y,
      focusLookAt.z,
      () => {
        this.claimAvatarReadingBook(pick.placementId);
      },
    );
  }

  public updateBooks(nextBooks: readonly Library3DBook[]): void {
    // Ignore no-op parent re-renders (e.g., refreshDownloads or new [] references with identical books!)
    const nextSignature = computeBooksSignature(nextBooks);
    if (nextSignature === this.lastBooksSignature) return;

    const prevHeldBookId = this.heldPlacementId
      ? this.bookRuntimes.get(this.heldPlacementId)?.book.id ?? null
      : null;
    this.rebuildBooks(nextBooks);
    if (prevHeldBookId) {
      let matchedId: string | null = null;
      for (const rt of this.bookRuntimes.values()) {
        if (rt.book.id === prevHeldBookId) {
          matchedId = rt.placementId;
          break;
        }
      }
      if (matchedId) {
        this.heldPlacementId = matchedId;
        this.setRuntimeCastShadow(this.bookRuntimes.get(matchedId)!, false);
      } else {
        this.putBackBook(true);
      }
    }
  }

  public resetCamera(): void {
    this.putBackBook(true);
    this.releaseAvatarReadingBook(true);
    this.avatarController.stopReadingBook();
    this.targetCamPos.copy(DEFAULT_CAM_POS);
    this.targetCamYaw = DEFAULT_CAM_YAW;
    this.targetCamPitch = DEFAULT_CAM_PITCH;
    this.targetOrbitYaw = DEFAULT_CAM_YAW;
    this.targetOrbitPitch = 0.19;
    this.targetOrbitDist = 3.08;
    this.avatarController.resetToEntrance();
  }

  public focusBookById(bookId: string, pickUp = false): boolean {
    const targetRt = this.findBestRuntimeForBook(bookId);
    if (!targetRt) return false;
    if (this.heldPlacementId && this.heldPlacementId !== targetRt.placementId) {
      this.putBackBook(true);
    }
    const { focusCameraPos, focusLookAt } = targetRt.placement;
    this.targetCamPos.set(focusCameraPos.x, EYE_HEIGHT, focusCameraPos.z);
    this.clampCameraPosition(this.targetCamPos);
    const dx = focusLookAt.x - this.targetCamPos.x;
    const dy = focusLookAt.y - this.targetCamPos.y;
    const dz = focusLookAt.z - this.targetCamPos.z;
    const horiz = Math.max(0.001, Math.hypot(dx, dz));
    this.targetCamYaw = Math.atan2(-dx, -dz);
    this.targetCamPitch = Math.max(-0.55, Math.min(0.4, Math.atan2(dy, horiz)));
    targetRt.highlightPulse = 1.6;
    if (pickUp) {
      this.pickUpPlacement(targetRt.placementId);
    } else if (this.cameraMode === "third_person") {
      this.guideAvatarToBook(targetRt.book.id);
    }
    return true;
  }

  private setRuntimeCastShadow(rt: BookRuntime, enabled: boolean): void {
    rt.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = enabled;
      }
    });
  }

  public pickUpPlacement(placementId: string): void {
    const rt = this.bookRuntimes.get(placementId);
    if (!rt || this.openingPlacementId) return;
    this.releaseAvatarReadingBook(true);
    this.avatarController.stopReadingBook();
    if (this.heldPlacementId && this.heldPlacementId !== placementId) {
      const prevRt = this.bookRuntimes.get(this.heldPlacementId);
      if (prevRt) this.setRuntimeCastShadow(prevRt, true);
    }
    this.heldPlacementId = placementId;
    this.setRuntimeCastShadow(rt, false);
    this.avatarController.setHiddenForInspect(true);
    // Freeze camera cleanly in place while inspecting the book up close in first-person
    this.targetCamPos.copy(this.camera.position);
    this.targetCamYaw = this.camYaw;
    this.targetCamPitch = this.camPitch;
    this.inspectRotY = 0;
    this.inspectRotX = 0.03;
    this.inspectVelY = 0;
    this.inspectVelX = 0;
    this.inspectDist = 0.54;
    this.targetInspectDist = 0.54;
    this.hoveredPlacementId = null;
    this.setHoveredHotspot(null);
    this.foley.playBookPickup(false);
    this.callbacks.onHoverBook?.(null);
    this.callbacks.onHeldBookChange?.(rt.book);
    this.renderer.domElement.style.cursor = "grab";
  }

  public putBackBook(silent = false): void {
    if (!this.heldPlacementId && !this.openingPlacementId) return;
    const activeId = this.openingPlacementId ?? this.heldPlacementId;
    if (activeId) {
      const rt = this.bookRuntimes.get(activeId);
      if (rt) {
        rt.root.visible = true;
        rt.frontCoverPivot.rotation.y = 0;
        this.setRuntimeCastShadow(rt, true);
      }
    }
    this.heldPlacementId = null;
    this.openingPlacementId = null;
    this.openingCallback = null;
    this.openingElapsed = 0;
    this.avatarController.setHiddenForInspect(this.cameraMode === "first_person");
    if (!silent) this.foley.playBookPickup(true);
    this.callbacks.onHeldBookChange?.(null);
  }

  public openHeldBook(onDone: (book: Library3DBook) => void): void {
    if (!this.heldPlacementId || this.openingPlacementId) return;
    this.openingPlacementId = this.heldPlacementId;
    this.openingElapsed = 0;
    this.openingCallback = onDone;
    this.inspectVelX = 0;
    this.inspectVelY = 0;
    this.foley.playPageTurn();
  }

  private clearGroupDisposables(group: THREE.Group, list: Array<{ dispose(): void }>): void {
    while (group.children.length > 0) {
      group.remove(group.children[0]!);
    }
    for (const d of list) {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed GPU objects
      }
    }
    list.length = 0;
  }

  /**
   * Builds the soaring 15.6m × 16.0m × 5.55m sunlit gallery loft bookshop:
   * - Golden-honey oak floorboards streaming toward the giant North storefront windows
   * - Soaring warm matte caramel-ochre ceiling + crisp white crown molding + 2 suspended bronze track rails
   * - Backlit North storefront wall with dark walnut entrance door + tall sky-blue transom + 3 huge paned
   *   windows + a long 2-tier low slanted wooden book rack hugging the floor below the window sill
   * - Luminous cream plaster East, West & South gallery walls with 10 spaced tall open-back satin walnut
   *   bookcases alternating with 6 framed impressionist paintings
   * - Foreground bottom-right wooden slanted lectern, foreground 4-legged stacked discovery table,
   *   long 6-legged central gallery table, checkout counter, and 2 sunlit cafe reading tables!
   */
  private rebuildRoomArchitecture(): void {
    this.clearGroupDisposables(this.roomGroup, this.roomDisposables);
    this.floorMesh = null;
    this.northDoorMeshes = [];
    this.northDoorOutline = null;

    const track = <T extends { dispose(): void }>(obj: T): T => {
      this.roomDisposables.push(obj);
      return obj;
    };

    const { northWallZ, southWallZ, westWallX, eastWallX, ceilingHeight, bays, paintings } = this.layout;
    const spanX = eastWallX - westWallX;
    const spanZ = southWallZ - northWallZ;
    const centerX = (eastWallX + westWallX) * 0.5;
    const centerZ = (northWallZ + southWallZ) * 0.5;

    const floorTex = track(createSunlitOakFloorTexture(this.isNight));
    const walnutTex = track(createBookshopWalnutTexture(this.isNight));

    const floorMat = track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.62, metalness: 0.02 }));
    const walnutMat = track(new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.52, metalness: 0.04 }));
    const darkWalnutMat = track(
      new THREE.MeshStandardMaterial({
        color: this.isNight ? "#2b1910" : "#412617",
        roughness: 0.58,
        metalness: 0.04,
      }),
    );
    const galleryWallMat = track(
      new THREE.MeshStandardMaterial({
        color: this.isNight ? "#2b2520" : "#f2ede2",
        roughness: 0.92,
        metalness: 0,
      }),
    );
    const northWallMat = track(
      new THREE.MeshStandardMaterial({
        color: this.isNight ? "#231e1b" : "#b8b2a8",
        roughness: 0.92,
        metalness: 0,
      }),
    );
    const ceilingMat = track(
      new THREE.MeshStandardMaterial({
        color: this.isNight ? "#2b231c" : "#a88454",
        roughness: 0.94,
        metalness: 0,
      }),
    );
    const crownMat = track(
      new THREE.MeshStandardMaterial({
        color: this.isNight ? "#484038" : "#fcfaf4",
        roughness: 0.72,
      }),
    );
    const baseboardMat = track(
      new THREE.MeshStandardMaterial({
        color: this.isNight ? "#3c352e" : "#dcd7ce",
        roughness: 0.72,
      }),
    );
    const mullionMat = track(
      new THREE.MeshStandardMaterial({
        color: this.isNight ? "#1e1a18" : "#3a3531",
        roughness: 0.55,
        metalness: 0.25,
      }),
    );
    const bronzeTrackMat = track(
      new THREE.MeshStandardMaterial({
        color: "#3f3324",
        roughness: 0.44,
        metalness: 0.52,
      }),
    );
    const spotLensMat = track(
      new THREE.MeshBasicMaterial({
        color: this.isNight ? "#ffe2a6" : "#fff7e2",
      }),
    );
    const brassMat = track(new THREE.MeshStandardMaterial({ color: "#d8b46a", roughness: 0.28, metalness: 0.82 }));
    const frameMat = track(new THREE.MeshStandardMaterial({ color: "#6a472c", roughness: 0.52, metalness: 0.05 }));

    // 1. Golden-Honey Oak Floor & Soaring Warm Caramel-Ochre Ceiling
    const floorGeo = track(new THREE.PlaneGeometry(spanX, spanZ));
    floorGeo.rotateX(-Math.PI / 2);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(centerX, 0, centerZ);
    floorMesh.receiveShadow = true;
    this.floorMesh = floorMesh;
    this.roomGroup.add(floorMesh);

    const ceilGeo = track(new THREE.PlaneGeometry(spanX, spanZ));
    ceilGeo.rotateX(Math.PI / 2);
    const ceilMesh = new THREE.Mesh(ceilGeo, ceilingMat);
    ceilMesh.position.set(centerX, ceilingHeight, centerZ);
    this.roomGroup.add(ceilMesh);

    // Crisp White Crown Molding running cleanly around all 4 top wall edges!
    const crownNSGeo = track(new THREE.BoxGeometry(spanX, 0.095, 0.08));
    const crownEWGeo = track(new THREE.BoxGeometry(0.08, 0.095, spanZ));
    const crownN = new THREE.Mesh(crownNSGeo, crownMat);
    crownN.position.set(centerX, ceilingHeight - 0.048, northWallZ + 0.04);
    const crownS = new THREE.Mesh(crownNSGeo, crownMat);
    crownS.position.set(centerX, ceilingHeight - 0.048, southWallZ - 0.04);
    const crownE = new THREE.Mesh(crownEWGeo, crownMat);
    crownE.position.set(eastWallX - 0.04, ceilingHeight - 0.048, centerZ);
    const crownW = new THREE.Mesh(crownEWGeo, crownMat);
    crownW.position.set(westWallX + 0.04, ceilingHeight - 0.048, centerZ);
    this.roomGroup.add(crownN, crownS, crownE, crownW);

    // 2 Long Suspended Matte-Bronze Track Lighting Rails running along Z toward the storefront windows
    const railGeo = track(new THREE.BoxGeometry(0.038, 0.032, spanZ - 1.4));
    const rodGeo = track(new THREE.CylinderGeometry(0.009, 0.009, 0.2, 8));
    const canGeo = track(new THREE.CylinderGeometry(0.044, 0.052, 0.14, 12));
    const lensGeo = track(new THREE.CircleGeometry(0.044, 12));
    const trackY = ceilingHeight - 0.18;

    for (const rx of [-2.8, 2.85]) {
      const rail = new THREE.Mesh(railGeo, bronzeTrackMat);
      rail.position.set(rx, trackY, centerZ);
      this.roomGroup.add(rail);

      for (const rz of [-6.4, -2.2, 2.2, 6.4]) {
        const rod = new THREE.Mesh(rodGeo, bronzeTrackMat);
        rod.position.set(rx, ceilingHeight - 0.09, rz);
        this.roomGroup.add(rod);
      }

      for (const sz of [-6.0, -3.6, -1.2, 1.2, 3.6, 6.0]) {
        const spotGroup = new THREE.Group();
        spotGroup.position.set(rx, trackY - 0.07, sz);
        spotGroup.rotation.z = rx > 0 ? -0.34 : 0.34;
        const can = new THREE.Mesh(canGeo, bronzeTrackMat);
        const lens = new THREE.Mesh(lensGeo, spotLensMat);
        lens.rotation.x = Math.PI / 2;
        lens.position.y = -0.072;
        spotGroup.add(can, lens);
        this.roomGroup.add(spotGroup);
      }
    }

    // 2. Soaring Sunlit Cream Plaster East, West & South Gallery Walls + Baseboards
    const ewWallGeo = track(new THREE.PlaneGeometry(spanZ, ceilingHeight));
    const nsWallGeo = track(new THREE.PlaneGeometry(spanX, ceilingHeight));

    const eastWall = new THREE.Mesh(ewWallGeo, galleryWallMat);
    eastWall.rotation.y = -Math.PI / 2;
    eastWall.position.set(eastWallX, ceilingHeight * 0.5, centerZ);
    eastWall.receiveShadow = true;

    const westWall = new THREE.Mesh(ewWallGeo, galleryWallMat);
    westWall.rotation.y = Math.PI / 2;
    westWall.position.set(westWallX, ceilingHeight * 0.5, centerZ);
    westWall.receiveShadow = true;

    const southWall = new THREE.Mesh(nsWallGeo, galleryWallMat);
    southWall.rotation.y = Math.PI;
    southWall.position.set(centerX, ceilingHeight * 0.5, southWallZ);
    southWall.receiveShadow = true;

    this.roomGroup.add(eastWall, westWall, southWall);

    const baseEWGeo = track(new THREE.BoxGeometry(0.03, 0.14, spanZ));
    const baseE = new THREE.Mesh(baseEWGeo, baseboardMat);
    baseE.position.set(eastWallX - 0.015, 0.07, centerZ);
    const baseW = new THREE.Mesh(baseEWGeo, baseboardMat);
    baseW.position.set(westWallX + 0.015, 0.07, centerZ);
    const baseS = new THREE.Mesh(track(new THREE.BoxGeometry(spanX, 0.14, 0.03)), baseboardMat);
    baseS.position.set(centerX, 0.07, southWallZ - 0.015);
    const baseN = new THREE.Mesh(track(new THREE.BoxGeometry(spanX - 3.6, 0.14, 0.03)), baseboardMat);
    baseN.position.set(1.8, 0.07, northWallZ + 0.015);
    this.roomGroup.add(baseE, baseW, baseS, baseN);

    // 3. Full North Storefront Window & Entrance Door Wall (z = -8.0)
    // Crisp Daytime Sky-Blue Exterior Backdrop behind the open window apertures!
    const skyMat = track(
      new THREE.MeshBasicMaterial({
        color: this.isNight ? "#182746" : "#b5d4ef",
      }),
    );
    const skyPlane = new THREE.Mesh(track(new THREE.PlaneGeometry(spanX + 8, ceilingHeight + 4)), skyMat);
    skyPlane.position.set(centerX, ceilingHeight * 0.5, northWallZ - 1.0);
    this.roomGroup.add(skyPlane);

    const wallThick = 0.22;
    const wallCenterZ = northWallZ - wallThick * 0.5;
    const addNorthWallBlock = (x0: number, x1: number, y0: number, y1: number) => {
      const w = x1 - x0;
      const h = y1 - y0;
      if (w <= 0.01 || h <= 0.01) return;
      const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, wallThick)), northWallMat);
      mesh.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, wallCenterZ);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.roomGroup.add(mesh);
    };

    // Upper header above transom & all 3 windows (y: 4.95 .. 5.55)
    addNorthWallBlock(westWallX, eastWallX, 4.95, ceilingHeight);
    // Lower apron beneath the 3 giant storefront windows (x: -4.4 .. +7.8, y: 0 .. 1.10)
    addNorthWallBlock(-4.4, eastWallX, 0, 1.10);
    // Solid plaster band between entrance door top (2.80) and glass transom bottom (3.45)
    addNorthWallBlock(-6.2, -4.4, 2.80, 3.45);
    // Vertical wall piers framing the door & 3 giant storefront windows
    addNorthWallBlock(westWallX, -6.2, 0, 4.95);
    addNorthWallBlock(-4.4, -3.7, 1.10, 4.95);
    addNorthWallBlock(-0.3, 0.4, 1.10, 4.95);
    addNorthWallBlock(3.8, 4.5, 1.10, 4.95);
    addNorthWallBlock(7.2, eastWallX, 1.10, 4.95);

    // Dark Espresso-Walnut Shopfront Entrance Door (x: -6.2 .. -4.4, y: 0 .. 2.80) + Matching Study-Room Sign & Plaque
    const doorGroup = new THREE.Group();
    doorGroup.position.set(-5.3, 0, northWallZ - 0.04);

    // Sculpted dark walnut casing framing the doorway
    const jambLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 2.84, 0.14)), darkWalnutMat);
    jambLeft.position.set(-0.91, 1.42, 0.04);
    const jambRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 2.84, 0.14)), darkWalnutMat);
    jambRight.position.set(0.91, 1.42, 0.04);
    const lintelTrim = new THREE.Mesh(track(new THREE.BoxGeometry(1.94, 0.1, 0.16)), darkWalnutMat);
    lintelTrim.position.set(0, 2.84, 0.05);

    const doorSlab = new THREE.Mesh(track(new THREE.BoxGeometry(1.76, 2.78, 0.08)), darkWalnutMat);
    doorSlab.position.y = 1.39;
    doorSlab.castShadow = true;
    doorSlab.receiveShadow = true;
    const panelUpper = new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 0.96, 0.02)), walnutMat);
    panelUpper.position.set(0, 2.02, 0.042);
    const panelLower = new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 0.92, 0.02)), walnutMat);
    panelLower.position.set(0, 0.78, 0.042);
    const escutcheon = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.16, 0.02)), brassMat);
    escutcheon.position.set(-0.68, 1.24, 0.05);
    const lever = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.026, 0.045)), brassMat);
    lever.position.set(-0.61, 1.24, 0.075);

    // 1) Brushed brass door plaque centered on the upper panel ("点点书房") matching the Study Room's "点点图书馆" door
    const plaqueCanvas = document.createElement("canvas");
    plaqueCanvas.width = 512;
    plaqueCanvas.height = 160;
    const pCtx = plaqueCanvas.getContext("2d")!;
    const pGrad = pCtx.createLinearGradient(0, 0, 512, 160);
    pGrad.addColorStop(0, "#d7b36b");
    pGrad.addColorStop(0.5, "#f2d699");
    pGrad.addColorStop(1, "#be9449");
    pCtx.fillStyle = pGrad;
    pCtx.fillRect(0, 0, 512, 160);
    pCtx.strokeStyle = "rgba(62, 38, 16, 0.58)";
    pCtx.lineWidth = 8;
    pCtx.strokeRect(12, 12, 488, 136);
    pCtx.fillStyle = "#29170b";
    pCtx.font = '700 62px "Songti SC", "STSong", "PingFang SC", serif';
    pCtx.textAlign = "center";
    pCtx.textBaseline = "middle";
    pCtx.fillText("点点书房", 256, 84);
    const plaqueTex = track(new THREE.CanvasTexture(plaqueCanvas));
    plaqueTex.colorSpace = THREE.SRGBColorSpace;
    plaqueTex.anisotropy = 4;
    const plaqueMat = track(
      new THREE.MeshBasicMaterial({
        map: plaqueTex,
      }),
    );
    const doorPlaque = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.21, 0.018)), [
      brassMat,
      brassMat,
      brassMat,
      brassMat,
      plaqueMat,
      brassMat,
    ]);
    doorPlaque.position.set(0, 2.02, 0.06);

    // 2) Architectural walnut & warm-gold lintel signboard mounted on the plaster band right above the door
    const signCanvas = document.createElement("canvas");
    signCanvas.width = 768;
    signCanvas.height = 176;
    const sCtx = signCanvas.getContext("2d")!;
    const sGrad = sCtx.createLinearGradient(0, 0, 768, 176);
    sGrad.addColorStop(0, "#2f1e14");
    sGrad.addColorStop(0.5, "#3b2619");
    sGrad.addColorStop(1, "#2a1a11");
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 768, 176);
    sCtx.strokeStyle = "rgba(232, 194, 120, 0.72)";
    sCtx.lineWidth = 6;
    sCtx.strokeRect(12, 12, 744, 152);
    sCtx.fillStyle = "#faecc8";
    sCtx.font = '700 54px "Songti SC", "STSong", "PingFang SC", serif';
    sCtx.textAlign = "center";
    sCtx.textBaseline = "middle";
    sCtx.fillText("← 返回点点书房", 384, 70);
    sCtx.fillStyle = "rgba(235, 200, 134, 0.85)";
    sCtx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    sCtx.fillText("STUDY ROOM  ·  点击大门或按 E 返回", 384, 130);
    const signTex = track(new THREE.CanvasTexture(signCanvas));
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.anisotropy = 4;
    const signMat = track(
      new THREE.MeshBasicMaterial({
        map: signTex,
      }),
    );
    const lintelSign = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.36, 0.045)), [
      darkWalnutMat,
      darkWalnutMat,
      darkWalnutMat,
      darkWalnutMat,
      signMat,
      darkWalnutMat,
    ]);
    lintelSign.position.set(0, 3.14, 0.07);

    // 3) Woven coir welcome mat on the oak floor right in front of the return doorway
    const matCanvas = document.createElement("canvas");
    matCanvas.width = 256;
    matCanvas.height = 144;
    const mCtx = matCanvas.getContext("2d")!;
    mCtx.fillStyle = "#c8a37c";
    mCtx.fillRect(0, 0, 256, 144);
    for (let y = 0; y < 144; y += 6) {
      mCtx.fillStyle = y % 12 === 0 ? "rgba(110, 72, 38, 0.14)" : "rgba(255, 245, 228, 0.12)";
      mCtx.fillRect(0, y, 256, 3);
    }
    mCtx.strokeStyle = "#7a3b2a";
    mCtx.lineWidth = 8;
    mCtx.strokeRect(14, 14, 228, 116);
    mCtx.fillStyle = "#4d271b";
    mCtx.font = '700 22px "Courier New", Georgia, serif';
    mCtx.textAlign = "center";
    mCtx.textBaseline = "middle";
    mCtx.fillText("STUDY ROOM", 128, 74);
    const matTex = track(new THREE.CanvasTexture(matCanvas));
    matTex.colorSpace = THREE.SRGBColorSpace;
    const matMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.52, 0.018, 0.78)),
      track(new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.94, metalness: 0 })),
    );
    matMesh.position.set(0, 0.009, 0.56);
    matMesh.receiveShadow = true;

    const doorPickables: THREE.Object3D[] = [
      doorSlab,
      panelUpper,
      panelLower,
      doorPlaque,
      lintelSign,
      escutcheon,
      lever,
      matMesh,
    ];
    for (const obj of doorPickables) {
      obj.userData.libraryHotspot = "northDoor";
    }
    const doorEdgesGeo = track(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.92, 2.86, 0.14)));
    const doorOutlineMat = track(
      new THREE.LineBasicMaterial({ color: "#f6c97a", transparent: true, opacity: 0.92 }),
    );
    const doorOutline = new THREE.LineSegments(doorEdgesGeo, doorOutlineMat);
    doorOutline.position.set(0, 1.43, 0.05);
    doorOutline.visible = false;
    this.northDoorOutline = doorOutline;
    this.northDoorMeshes = doorPickables;
    doorGroup.add(
      jambLeft,
      jambRight,
      lintelTrim,
      doorSlab,
      panelUpper,
      panelLower,
      doorPlaque,
      lintelSign,
      escutcheon,
      lever,
      matMesh,
      doorOutline,
    );
    this.roomGroup.add(doorGroup);

    // Crisp Dark Charcoal-Bronze Cross Mullions inside the 3 Giant Windows (casting real sunlight shadows!)
    const windowSpans: Array<[number, number]> = [
      [-3.7, -0.3],
      [0.4, 3.8],
      [4.5, 7.2],
    ];
    for (const [wx0, wx1] of windowSpans) {
      const wWidth = wx1 - wx0;
      const wCenterX = (wx0 + wx1) * 0.5;
      const mv = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 3.85, 0.08)), mullionMat);
      mv.position.set(wCenterX, 3.025, wallCenterZ);
      mv.castShadow = true;
      const mh = new THREE.Mesh(track(new THREE.BoxGeometry(wWidth, 0.055, 0.08)), mullionMat);
      mh.position.set(wCenterX, 2.98, wallCenterZ);
      mh.castShadow = true;
      this.roomGroup.add(mv, mh);
    }

    // 4. Long Low 2-Tier Slanted Wooden Display Rack hugging the North Wall beneath the Windows!
    const rackLen = 10.3;
    const rackCenterX = 1.25;
    const rackGroup = new THREE.Group();
    rackGroup.position.set(rackCenterX, 0, northWallZ + 0.44);
    const rackBase = new THREE.Mesh(track(new THREE.BoxGeometry(rackLen, 0.24, 0.72)), walnutMat);
    rackBase.position.set(0, 0.12, 0);
    rackBase.castShadow = true;
    rackBase.receiveShadow = true;
    const rackStep = new THREE.Mesh(track(new THREE.BoxGeometry(rackLen, 0.36, 0.44)), walnutMat);
    rackStep.position.set(0, 0.42, -0.14);
    rackStep.castShadow = true;
    rackStep.receiveShadow = true;
    const rackBack = new THREE.Mesh(track(new THREE.BoxGeometry(rackLen, 0.88, 0.045)), walnutMat);
    rackBack.position.set(0, 0.44, -0.34);
    rackBack.castShadow = true;
    rackBack.receiveShadow = true;
    const rackLipLow = new THREE.Mesh(track(new THREE.BoxGeometry(rackLen, 0.036, 0.035)), darkWalnutMat);
    rackLipLow.position.set(0, 0.26, 0.34);
    const rackLipHigh = new THREE.Mesh(track(new THREE.BoxGeometry(rackLen, 0.036, 0.035)), darkWalnutMat);
    rackLipHigh.position.set(0, 0.61, 0.06);
    rackGroup.add(rackBase, rackStep, rackBack, rackLipLow, rackLipHigh);
    this.roomGroup.add(rackGroup);

    // 5. All 10 Spaced Tall Open-Back Satin Walnut Wall Bookcases (NO dark backboards!)
    const bayDepth = 0.34;
    const bayHeight = 2.52;
    const uprightGeo = track(new THREE.BoxGeometry(0.052, bayHeight, bayDepth));
    const shelfBoardGeo = track(new THREE.BoxGeometry(SHELF_BAY_WIDTH - 0.04, 0.032, bayDepth));
    const plinthGeo = track(new THREE.BoxGeometry(SHELF_BAY_WIDTH, 0.22, bayDepth + 0.01));

    const buildOpenBackBay = (bay: BookcaseBaySpec) => {
      const g = new THREE.Group();
      g.position.set(bay.centerX, 0, bay.centerZ);
      g.rotation.y = bay.rotationY;

      const bayZ = bayDepth * 0.5;
      const leftUp = new THREE.Mesh(uprightGeo, walnutMat);
      leftUp.position.set(-SHELF_BAY_WIDTH * 0.5 + 0.026, bayHeight * 0.5, bayZ);
      leftUp.castShadow = true;
      leftUp.receiveShadow = true;

      const rightUp = new THREE.Mesh(uprightGeo, walnutMat);
      rightUp.position.set(SHELF_BAY_WIDTH * 0.5 - 0.026, bayHeight * 0.5, bayZ);
      rightUp.castShadow = true;
      rightUp.receiveShadow = true;

      const plinth = new THREE.Mesh(plinthGeo, walnutMat);
      plinth.position.set(0, 0.11, bayZ);
      plinth.receiveShadow = true;

      g.add(leftUp, rightUp, plinth);

      for (const sy of [...SHELF_TIERS_Y, 2.50]) {
        const board = new THREE.Mesh(shelfBoardGeo, walnutMat);
        board.position.set(0, sy, bayZ);
        board.castShadow = true;
        board.receiveShadow = true;
        g.add(board);
      }

      this.roomGroup.add(g);
    };

    for (const bay of bays) {
      buildOpenBackBay(bay);
    }

    // 6. Framed Impressionist Gallery Paintings hung directly on the cream walls between bookcases!
    const buildPainting = (spec: PaintingFrameSpec) => {
      const tex = track(createGalleryPaintingTexture(spec.theme));
      const artMat = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0.02 }));
      const g = new THREE.Group();
      g.position.set(spec.centerX, spec.centerY, spec.centerZ);
      g.rotation.y = spec.rotationY;

      const frame = new THREE.Mesh(
        track(new THREE.BoxGeometry(spec.width + 0.08, spec.height + 0.08, 0.036)),
        frameMat,
      );
      frame.castShadow = true;
      frame.receiveShadow = true;
      const canvasMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(spec.width, spec.height)), artMat);
      canvasMesh.position.z = 0.02;
      g.add(frame, canvasMesh);
      this.roomGroup.add(g);
    };
    for (const p of paintings) {
      buildPainting(p);
    }

    // 7. Foreground Bottom-Right Chunky Slanted Wooden Lectern (x = +0.24, z = +3.16)
    const lectern = new THREE.Group();
    lectern.position.set(0.24, 0, 3.16);
    lectern.rotation.y = -0.24;

    const podiumBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 0.94, 0.50)), walnutMat);
    podiumBody.position.y = 0.47;
    podiumBody.castShadow = true;
    podiumBody.receiveShadow = true;

    const podiumPlinth = new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.06, 0.58)), darkWalnutMat);
    podiumPlinth.position.y = 0.03;
    podiumPlinth.receiveShadow = true;

    // Chunky beveled slanted top deck matching the bottom-right foreground lectern!
    const podiumTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.80, 0.09, 0.62)), walnutMat);
    podiumTop.position.set(0, 0.985, 0.02);
    podiumTop.rotation.x = 0.22;
    podiumTop.castShadow = true;
    podiumTop.receiveShadow = true;

    lectern.add(podiumBody, podiumPlinth, podiumTop);
    this.roomGroup.add(lectern);

    // 8. Foreground Left-Center 4-Legged Stacked Discovery Table (x = -1.95, z = +1.65, 1.56m × 0.90m)
    const buildWoodTable = (cx: number, cz: number, w: number, d: number, legPairsAlongZ: number) => {
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      const topH = 0.78;

      const top = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.048, d)), walnutMat);
      top.position.y = topH - 0.024;
      top.castShadow = true;
      top.receiveShadow = true;
      g.add(top);

      const apron = new THREE.Mesh(track(new THREE.BoxGeometry(w - 0.14, 0.065, d - 0.14)), darkWalnutMat);
      apron.position.y = topH - 0.075;
      apron.castShadow = true;
      g.add(apron);

      const legH = topH - 0.048;
      const legGeo = track(new THREE.BoxGeometry(0.056, legH, 0.056));
      const xOff = w * 0.5 - 0.085;
      const zMax = d * 0.5 - 0.12;
      for (let i = 0; i < legPairsAlongZ; i++) {
        const lz = legPairsAlongZ === 1 ? 0 : -zMax + (i / (legPairsAlongZ - 1)) * (zMax * 2);
        for (const lx of [-xOff, xOff]) {
          const leg = new THREE.Mesh(legGeo, walnutMat);
          leg.position.set(lx, legH * 0.5, lz);
          leg.castShadow = true;
          leg.receiveShadow = true;
          g.add(leg);
        }
      }
      this.roomGroup.add(g);
    };

    // Foreground 4-stack table (4 legs)
    buildWoodTable(-1.95, 1.65, 1.56, 0.90, 2);
    // Long Central 6-legged Gallery Table (5.40m long along Z × 0.92m wide!)
    buildWoodTable(1.95, -2.25, 0.92, 5.40, 3);

    // 9. Boutique Checkout Counter (South-East) & 2 Sunlit Cafe Reading Tables (West Aisle)
    const counter = new THREE.Group();
    counter.position.set(4.8, 0, 5.95);
    counter.rotation.y = -0.35;
    const cBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.95, 0.96, 0.68)), walnutMat);
    cBody.position.y = 0.48;
    cBody.castShadow = true;
    cBody.receiveShadow = true;
    const cTop = new THREE.Mesh(track(new THREE.BoxGeometry(2.06, 0.048, 0.76)), darkWalnutMat);
    cTop.position.y = 0.984;
    cTop.castShadow = true;
    counter.add(cBody, cTop);
    this.roomGroup.add(counter);

    const cafeTopGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 0.036, 24));
    const cafeStemGeo = track(new THREE.CylinderGeometry(0.03, 0.036, 0.72, 12));
    const cafeBaseGeo = track(new THREE.CylinderGeometry(0.24, 0.26, 0.024, 18));
    for (const cz of [1.4, 4.35]) {
      const cafe = new THREE.Group();
      cafe.position.set(-5.25, 0, cz);
      const top = new THREE.Mesh(cafeTopGeo, walnutMat);
      top.position.y = 0.74;
      top.castShadow = true;
      top.receiveShadow = true;
      const stem = new THREE.Mesh(cafeStemGeo, bronzeTrackMat);
      stem.position.y = 0.37;
      const base = new THREE.Mesh(cafeBaseGeo, bronzeTrackMat);
      base.position.y = 0.012;
      cafe.add(top, stem, base);
      this.roomGroup.add(cafe);
    }

    // Subtle warm indoor gallery lights (glowing richly in night mode, gentle ambient warmth by day)
    const indoorLightIntensity = this.isNight ? 3.8 : 0.35;
    for (const [lx, lz] of [
      [-2.8, -3.5],
      [2.85, -3.5],
      [-2.8, 2.5],
      [2.85, 2.5],
    ] as const) {
      const pt = new THREE.PointLight("#ffd290", indoorLightIntensity, 12, 1.5);
      pt.position.set(lx, 4.65, lz);
      this.roomGroup.add(pt);
    }
  }

  private clearBooks(): void {
    this.coverLoadGen++;
    if (this.avatarReadingPlacementId) {
      this.avatarReadingPlacementId = null;
      this.callbacks.onAvatarReadingBookChange?.(null);
    }
    this.avatarController.stopReadingBook();
    for (const bundle of this.bookMaterialCache.values()) {
      for (const d of bundle.disposables) {
        try {
          d.dispose();
        } catch {
          // Ignore disposed GPU objects
        }
      }
    }
    this.bookMaterialCache.clear();
    this.bookRuntimes.clear();
    this.pickMeshes.length = 0;
    while (this.booksGroup.children.length > 0) {
      this.booksGroup.remove(this.booksGroup.children[0]!);
    }
  }

  private rebuildBooks(books: readonly Library3DBook[]): void {
    this.clearBooks();
    this.lastBooksSignature = computeBooksSignature(books);
    this.layout = computeLibraryHallLayout(books);
    this.topStackPlacementIds.clear();

    // Identify the topmost book of every table stack so lower stack copies never lift through upper books
    const maxTierByStack = new Map<string, { tier: number; id: string }>();
    for (const p of this.layout.placements) {
      if (p.zone !== "table") continue;
      const key = `${p.bayIndex}:${p.slotIndex}`;
      const cur = maxTierByStack.get(key);
      if (!cur || p.tierIndex >= cur.tier) {
        maxTierByStack.set(key, { tier: p.tierIndex, id: p.placementId });
      }
    }
    for (const entry of maxTierByStack.values()) {
      this.topStackPlacementIds.add(entry.id);
    }

    for (const placement of this.layout.placements) {
      const rt = this.createPhysicalBookRuntime(placement);
      this.bookRuntimes.set(placement.placementId, rt);
      this.booksGroup.add(rt.root);
    }

    void this.hydrateRealCoversAsync(this.coverLoadGen);
  }

  private getOrCreateBookMaterials(book: Library3DBook): BookMaterialBundle {
    const existing = this.bookMaterialCache.get(book.id);
    if (existing) return existing;

    const basePalette = getBookBasePalette(book);
    const cacheKey = getBookCoverCacheKey(book);
    const cachedImg = cacheKey ? decodedCoverImageCache.get(cacheKey) : undefined;

    if (cachedImg) {
      const matchedPalette = extractPaletteFromCoverImage(cachedImg, basePalette);
      const frontTex = createRealFrontCoverTexture(cachedImg);
      const spineTex = createBookSpineTexture(book, matchedPalette);
      const backTex = createBookBackCoverTexture(book, matchedPalette);

      const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.54, metalness: 0.03 });
      const spineMat = new THREE.MeshStandardMaterial({ map: spineTex, roughness: 0.58, metalness: 0.03 });
      const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.58, metalness: 0.03 });
      const boardEdgeMat = new THREE.MeshStandardMaterial({ color: matchedPalette.spine, roughness: 0.65 });

      const bundle: BookMaterialBundle = {
        book,
        frontMat,
        spineMat,
        backMat,
        boardEdgeMat,
        disposables: [frontTex, spineTex, backTex, frontMat, spineMat, backMat, boardEdgeMat],
        coverLoaded: true,
      };
      this.bookMaterialCache.set(book.id, bundle);
      return bundle;
    }

    const { colorMap: frontTex, foilMaskMap } = createEditorialFrontCoverMaps(book, basePalette);
    const spineTex = createBookSpineTexture(book, basePalette);
    const backTex = createBookBackCoverTexture(book, basePalette);

    const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.54, metalness: 0.03 });
    const spineMat = new THREE.MeshStandardMaterial({ map: spineTex, roughness: 0.58, metalness: 0.03 });
    const backMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.58, metalness: 0.03 });
    const boardEdgeMat = new THREE.MeshStandardMaterial({ color: basePalette.spine, roughness: 0.65 });

    const bundle: BookMaterialBundle = {
      book,
      frontMat,
      spineMat,
      backMat,
      boardEdgeMat,
      disposables: [frontTex, foilMaskMap, spineTex, backTex, frontMat, spineMat, backMat, boardEdgeMat],
      coverLoaded: false,
    };
    this.bookMaterialCache.set(book.id, bundle);
    return bundle;
  }

  /**
   * Non-overlapping 2-mesh physical hardcover sharing `unitBoxGeo` & deduplicated per-book materials:
   * - Strictly separated along Z (`1.5mm` gap) & inset along spine `-X` (`1.5mm`) -> ZERO Z-fighting!
   * - `castShadow = true, receiveShadow = false` -> casts sharp shadows onto walls/tables/shelves with
   *   ZERO self-shadow acne / checkerboard flicker on spines or covers!
   */
  private createPhysicalBookRuntime(placement: LibraryBookPlacement): BookRuntime {
    const { book, placementId } = placement;
    const { width: w, height: h, thickness: t } = book;
    const boardThick = 0.0036;
    const sepGap = 0.0015;
    const overhang = 0.0032;
    const mats = this.getOrCreateBookMaterials(book);

    const root = new THREE.Group();
    root.rotation.order = "YXZ";
    root.position.set(placement.position.x, placement.position.y, placement.position.z);
    root.rotation.set(placement.rotation.x, placement.rotation.y, placement.rotation.z);

    // 1. Main Hardcover Body (owns full spine `-X`, back cover `-Z`, and white page edges `+X/+Y/-Y`)
    const bodyW = Math.max(0.05, w - overhang);
    const bodyH = Math.max(0.09, h - overhang * 0.6);
    const bodyT = Math.max(0.012, t - boardThick - sepGap);
    const bodyMesh = new THREE.Mesh(this.unitBoxGeo, [
      this.pageBlockMat,
      mats.spineMat,
      this.pageBlockMat,
      this.pageBlockMat,
      this.endpaperMat,
      mats.backMat,
    ]);
    bodyMesh.scale.set(bodyW, bodyH, bodyT);
    // Align bodyMesh `-X` cleanly at `-w * 0.5` and `-Z` at `-t * 0.5`, leaving strict `sepGap` before frontMesh!
    bodyMesh.position.set(-overhang * 0.5, 0, -(boardThick + sepGap) * 0.5);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = false;
    bodyMesh.userData.placementId = placementId;
    root.add(bodyMesh);
    this.pickMeshes.push(bodyMesh);

    // 2. Hinged Front Cover Board (strictly in front of bodyMesh by `sepGap` & inset `sepGap` behind spine edge)
    const frontW = Math.max(0.05, w - sepGap);
    const frontCoverPivot = new THREE.Group();
    frontCoverPivot.position.set(-w * 0.5 + sepGap, 0, t * 0.5 - boardThick * 0.5);
    const frontMesh = new THREE.Mesh(this.unitBoxGeo, [
      mats.boardEdgeMat,
      mats.boardEdgeMat,
      mats.boardEdgeMat,
      mats.boardEdgeMat,
      mats.frontMat,
      this.endpaperMat,
    ]);
    frontMesh.scale.set(frontW, h, boardThick);
    frontMesh.position.set(frontW * 0.5, 0, 0);
    frontMesh.castShadow = true;
    frontMesh.receiveShadow = false;
    frontMesh.userData.placementId = placementId;
    frontCoverPivot.add(frontMesh);
    this.pickMeshes.push(frontMesh);

    root.add(frontCoverPivot);

    return {
      placementId,
      book,
      placement,
      root,
      frontCoverPivot,
      homePos: root.position.clone(),
      homeQuat: root.quaternion.clone(),
      hoverAmount: 0,
      highlightPulse: 0,
    };
  }

  private async resolveRealCoverDataUrl(book: Library3DBook): Promise<string | null> {
    try {
      if (book.file && window.diandian?.router?.getDownloadedBookCover) {
        const localCover = await window.diandian.router.getDownloadedBookCover(book.file.filePath);
        if (localCover) return localCover;
      }
      if (book.remoteCoverUrl && window.diandian?.library?.getCoverByUrl) {
        const cached = await window.diandian.library.getCoverByUrl(book.remoteCoverUrl);
        if (cached) return cached;
      }
      if (book.bookRecord?.id && book.bookRecord.coverUrl && window.diandian?.library?.getBookCover) {
        const cached = await window.diandian.library.getBookCover(book.bookRecord.id);
        if (cached) return cached;
      }
    } catch {
      return null;
    }
    return null;
  }

  /**
   * Streams 100% REAL photographic book covers via Electron's disk-cached BookCoverCache
   * onto every unique book material bundle (automatically updating all stack copies at once!)
   */
  private async hydrateRealCoversAsync(gen: number): Promise<void> {
    const queue = Array.from(this.bookMaterialCache.values()).filter(
      (b) => Boolean(b.book.file) || Boolean(b.book.remoteCoverUrl) || Boolean(b.book.bookRecord?.coverUrl),
    );
    if (queue.length === 0) return;

    const concurrency = 6;
    let cursor = 0;

    const worker = async () => {
      while (cursor < queue.length) {
        if (this.disposed || gen !== this.coverLoadGen) return;
        const bundle = queue[cursor++]!;
        if (bundle.coverLoaded) continue;
        bundle.coverLoaded = true;

        const dataUrl = await this.resolveRealCoverDataUrl(bundle.book);
        if (!dataUrl || this.disposed || gen !== this.coverLoadGen) continue;

        try {
          const img = await loadImageElement(dataUrl);
          if (this.disposed || gen !== this.coverLoadGen) return;

          const cacheKey = getBookCoverCacheKey(bundle.book);
          if (cacheKey) decodedCoverImageCache.set(cacheKey, img);

          const basePalette = getBookBasePalette(bundle.book);
          const matchedPalette = extractPaletteFromCoverImage(img, basePalette);

          const newFront = createRealFrontCoverTexture(img);
          const newSpine = createBookSpineTexture(bundle.book, matchedPalette);
          const newBack = createBookBackCoverTexture(bundle.book, matchedPalette);

          const oldFront = bundle.frontMat.map;
          const oldSpine = bundle.spineMat.map;
          const oldBack = bundle.backMat.map;

          bundle.frontMat.map = newFront;
          bundle.frontMat.needsUpdate = true;
          bundle.spineMat.map = newSpine;
          bundle.spineMat.needsUpdate = true;
          bundle.backMat.map = newBack;
          bundle.backMat.needsUpdate = true;
          bundle.boardEdgeMat.color.set(matchedPalette.spine);

          bundle.disposables.push(newFront, newSpine, newBack);
          if (
            this.avatarReadingPlacementId &&
            this.bookRuntimes.get(this.avatarReadingPlacementId)?.book.id === bundle.book.id
          ) {
            this.syncAvatarReadingBookVisual();
          }
          oldFront?.dispose();
          oldSpine?.dispose();
          oldBack?.dispose();
        } catch {
          // Keep clean editorial cover if cover decode fails
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker()));
  }

  private clampCameraPosition(pos: THREE.Vector3): void {
    pos.x = Math.max(this.layout.westWallX + 0.78, Math.min(this.layout.eastWallX - 0.78, pos.x));
    pos.y = EYE_HEIGHT;
    pos.z = Math.max(this.layout.northWallZ + 1.05, Math.min(this.layout.southWallZ - 0.78, pos.z));
  }

  private applyCameraImmediate(): void {
    this.camera.position.copy(this.camPos);
    this.camera.rotation.set(this.camPitch, this.camYaw, 0, "YXZ");
    this.camera.updateMatrixWorld();
  }

  private syncSize(): void {
    this.needsResize = false;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const dpr = Math.min(1.75, window.devicePixelRatio || 1);
    if (w <= 0 || h <= 0 || (w === this.lastWidth && h === this.lastHeight && dpr === this.lastDpr)) return;
    this.lastWidth = w;
    this.lastHeight = h;
    this.lastDpr = dpr;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
  }

  private updatePointerFromEvent(ev: PointerEvent | WheelEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    this.lastScreenPointer = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }

  private computeDesiredThirdPersonCamera(outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const avPos = this.avatarController.getPosition(this.tmpVecA);
    outLook.set(avPos.x, 1.15, avPos.z);
    const cosP = Math.cos(this.orbitPitch);
    const sinP = Math.sin(this.orbitPitch);
    const offsetX = Math.sin(this.orbitYaw) * cosP * this.orbitDist;
    const offsetY = sinP * this.orbitDist;
    const offsetZ = Math.cos(this.orbitYaw) * cosP * this.orbitDist;
    outPos.set(outLook.x + offsetX, outLook.y + offsetY, outLook.z + offsetZ);
    // Keep third-person orbit camera comfortably inside the 4 gallery walls and above the floorboards
    outPos.x = Math.max(this.layout.westWallX + 0.36, Math.min(this.layout.eastWallX - 0.36, outPos.x));
    outPos.z = Math.max(this.layout.northWallZ + 0.48, Math.min(this.layout.southWallZ - 0.36, outPos.z));
    outPos.y = Math.max(0.45, Math.min(this.layout.ceilingHeight - 0.35, outPos.y));
  }

  private syncCameraForModeImmediate(): void {
    if (this.cameraMode === "third_person") {
      this.computeDesiredThirdPersonCamera(this.tmpCamDesiredPos, this.tmpCamDesiredLook);
      this.camPos.copy(this.tmpCamDesiredPos);
      this.thirdPersonLookAt.copy(this.tmpCamDesiredLook);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.thirdPersonLookAt);
      this.camYaw = this.camera.rotation.y;
      this.camPitch = this.camera.rotation.x;
      this.camera.updateMatrixWorld();
    } else {
      this.applyCameraImmediate();
    }
  }

  private setHoveredHotspot(kind: "northDoor" | "avatar" | null): void {
    if (this.northDoorOutline) {
      this.northDoorOutline.visible = kind === "northDoor";
    }
    if (kind === this.hoveredHotspot && !kind) return;
    this.hoveredHotspot = kind;
    if (!kind) {
      this.callbacks.onHoverHotspot?.(null);
      return;
    }
    this.callbacks.onHoverHotspot?.({
      kind,
      label: kind === "northDoor" ? "返回点点书房" : "点击打招呼",
      x: this.lastScreenPointer.x,
      y: this.lastScreenPointer.y,
    });
  }

  private pickSceneHotspot(): "northDoor" | "avatar" | null {
    const targets: THREE.Object3D[] = [...this.northDoorMeshes];
    if (this.avatarController.isVisible()) {
      targets.unshift(this.avatarController.getHitTarget());
    }
    if (targets.length === 0) return null;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(targets, false);
    for (const hit of hits) {
      if (hit.distance > 14.0) continue;
      const tag = hit.object.userData.libraryHotspot as "northDoor" | "avatar" | undefined;
      if (tag) return tag;
    }
    return null;
  }

  private pickFloorPoint(): THREE.Vector3 | null {
    if (!this.floorMesh) return null;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.floorMesh, false);
    const first = hits[0];
    if (!first || first.distance > 22.0) return null;
    return first.point;
  }

  private pickPlacementId(): string | null {
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    // Allow hovering or clicking directly on the open book held in the companion's hands!
    if (
      !this.heldPlacementId &&
      this.avatarReadingPlacementId &&
      this.avatarController.isHoldingBookVisible() &&
      this.bookRuntimes.has(this.avatarReadingPlacementId)
    ) {
      const heldHits = this.raycaster.intersectObject(this.avatarController.getOpenBookHitTarget(), false);
      if (heldHits.length > 0 && heldHits[0]!.distance <= 9.5) {
        return this.avatarReadingPlacementId;
      }
    }
    if (this.pickMeshes.length === 0) return null;
    const hits = this.raycaster.intersectObjects(this.pickMeshes, false);
    const maxDist = this.cameraMode === "third_person" ? 13.5 : 9.0;
    for (const hit of hits) {
      if (hit.distance > maxDist) continue;
      const id = hit.object.userData.placementId as string | undefined;
      if (id && id !== this.avatarReadingPlacementId && this.bookRuntimes.has(id)) return id;
    }
    return null;
  }

  private readonly onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0 && ev.button !== 1 && ev.button !== 2) return;
    this.isDragging = true;
    this.dragMoved = 0;
    this.lastPointer = { x: ev.clientX, y: ev.clientY };
    this.updatePointerFromEvent(ev);

    if (this.heldPlacementId) {
      this.dragMode = "inspect";
      this.inspectVelX = 0;
      this.inspectVelY = 0;
      this.renderer.domElement.style.cursor = "grabbing";
    } else {
      this.dragMode = ev.button === 2 || ev.button === 1 || ev.shiftKey ? "pan" : "look";
      this.renderer.domElement.style.cursor = this.dragMode === "pan" ? "move" : "grabbing";
    }
    this.renderer.domElement.setPointerCapture(ev.pointerId);
  };

  private readonly onPointerMove = (ev: PointerEvent) => {
    this.updatePointerFromEvent(ev);
    if (this.isDragging) {
      const dx = ev.clientX - this.lastPointer.x;
      const dy = ev.clientY - this.lastPointer.y;
      this.lastPointer = { x: ev.clientX, y: ev.clientY };
      this.dragMoved += Math.hypot(dx, dy);

      if (this.dragMode === "inspect" && this.heldPlacementId && !this.openingPlacementId) {
        const deltaY = dx * 0.0085;
        const deltaX = dy * 0.0068;
        this.inspectRotY += deltaY;
        this.inspectRotX = Math.max(-1.08, Math.min(1.08, this.inspectRotX + deltaX));
        // Smooth velocity in rad/sec so release inertia is rock-steady across 60Hz/120Hz displays
        this.inspectVelY = THREE.MathUtils.lerp(this.inspectVelY, Math.max(-8, Math.min(8, deltaY * 32)), 0.45);
        this.inspectVelX = THREE.MathUtils.lerp(this.inspectVelX, Math.max(-6, Math.min(6, deltaX * 26)), 0.45);
        this.lastInspectMoveTime = performance.now();
      } else if (this.cameraMode === "third_person") {
        this.targetOrbitYaw -= dx * 0.0048;
        this.targetOrbitPitch = Math.max(-0.16, Math.min(0.72, this.targetOrbitPitch + dy * 0.0036));
      } else if (this.dragMode === "pan") {
        const right = new THREE.Vector3(Math.cos(this.targetCamYaw), 0, -Math.sin(this.targetCamYaw));
        const forward = new THREE.Vector3(-Math.sin(this.targetCamYaw), 0, -Math.cos(this.targetCamYaw));
        this.targetCamPos.addScaledVector(right, -dx * 0.0075);
        this.targetCamPos.addScaledVector(forward, dy * 0.0075);
        this.clampCameraPosition(this.targetCamPos);
      } else if (this.dragMode === "look") {
        this.targetCamYaw += dx * 0.0038;
        this.targetCamPitch = Math.max(-0.56, Math.min(0.48, this.targetCamPitch + dy * 0.0032));
      }

      if (this.dragMoved > 6) {
        if (this.hoveredPlacementId) {
          this.hoveredPlacementId = null;
          this.callbacks.onHoverBook?.(null);
        }
        if (this.hoveredHotspot) {
          this.setHoveredHotspot(null);
        }
      }
      return;
    }

    if (this.heldPlacementId) {
      this.renderer.domElement.style.cursor = "grab";
      return;
    }

    const hitId = this.pickPlacementId();
    // Prevent hover-lift feedback oscillation: if the book lifted slightly out from under a stationary cursor,
    // keep the current hover stable until the cursor actually moves away (> 6px) or onto another book!
    if (!hitId && this.hoveredPlacementId) {
      const movedFromLock = Math.hypot(
        this.lastScreenPointer.x - this.hoverLockPointer.x,
        this.lastScreenPointer.y - this.hoverLockPointer.y,
      );
      if (movedFromLock < 6) {
        return;
      }
    }
    if (hitId !== this.hoveredPlacementId) {
      this.hoveredPlacementId = hitId;
      if (hitId) {
        this.hoverLockPointer = { x: this.lastScreenPointer.x, y: this.lastScreenPointer.y };
        this.foley.playHoverSlide();
      }
    } else if (hitId) {
      this.hoverLockPointer = { x: this.lastScreenPointer.x, y: this.lastScreenPointer.y };
    }
    if (hitId) {
      this.setHoveredHotspot(null);
      this.renderer.domElement.style.cursor = "pointer";
      const rt = this.bookRuntimes.get(hitId);
      if (rt) {
        this.callbacks.onHoverBook?.({
          book: rt.book,
          x: this.lastScreenPointer.x,
          y: this.lastScreenPointer.y,
        });
      }
    } else {
      this.callbacks.onHoverBook?.(null);
      const hotspot = this.pickSceneHotspot();
      this.setHoveredHotspot(hotspot);
      this.renderer.domElement.style.cursor = hotspot ? "pointer" : "grab";
    }
  };

  private readonly onPointerUp = (ev: PointerEvent) => {
    if (!this.isDragging) return;
    const endedMode = this.dragMode;
    this.isDragging = false;
    if (endedMode === "inspect" && performance.now() - this.lastInspectMoveTime > 90) {
      this.inspectVelX = 0;
      this.inspectVelY = 0;
    }
    try {
      this.renderer.domElement.releasePointerCapture(ev.pointerId);
    } catch {
      // Ignore already released capture
    }
    this.updatePointerFromEvent(ev);

    if (this.dragMoved < 6) {
      const hitId = this.pickPlacementId();
      if (this.heldPlacementId) {
        if (hitId === this.heldPlacementId) {
          // Single-clicking directly on the held book immediately opens the 3D curving page-flip guide!
          const rt = this.bookRuntimes.get(this.heldPlacementId);
          if (rt) this.callbacks.onOpenBookRequest?.(rt.book);
        } else {
          this.putBackBook();
        }
      } else if (endedMode === "look" && hitId) {
        if (hitId === this.avatarReadingPlacementId) {
          this.takeAvatarReadingBook();
        } else {
          this.pickUpPlacement(hitId);
        }
      } else if (endedMode === "look") {
        const hotspot = this.pickSceneHotspot();
        if (hotspot === "avatar") {
          this.avatarController.greet();
          this.callbacks.onAvatarClick?.();
        } else if (hotspot === "northDoor") {
          this.callbacks.onReturnToStudyRoom?.();
        } else if (this.cameraMode === "third_person") {
          const floorPt = this.pickFloorPoint();
          if (floorPt) {
            this.avatarController.walkToPoint(floorPt.x, floorPt.z, true);
          }
        }
      }
    }
    this.renderer.domElement.style.cursor = this.heldPlacementId
      ? "grab"
      : this.hoveredPlacementId || this.hoveredHotspot
        ? "pointer"
        : "grab";
  };

  private readonly onDoubleClick = (ev: MouseEvent) => {
    if (!this.heldPlacementId || this.openingPlacementId) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    if (this.pickPlacementId() === this.heldPlacementId) {
      const rt = this.bookRuntimes.get(this.heldPlacementId);
      if (rt) this.callbacks.onOpenBookRequest?.(rt.book);
    }
  };

  private readonly onWheel = (ev: WheelEvent) => {
    ev.preventDefault();
    if (this.heldPlacementId) {
      this.targetInspectDist = Math.max(0.36, Math.min(0.82, this.targetInspectDist + ev.deltaY * 0.0005));
      return;
    }
    if (this.cameraMode === "third_person") {
      this.targetOrbitDist = Math.max(1.65, Math.min(4.6, this.targetOrbitDist + ev.deltaY * 0.0022));
      return;
    }
    const forward = new THREE.Vector3(-Math.sin(this.targetCamYaw), 0, -Math.cos(this.targetCamYaw));
    const right = new THREE.Vector3(Math.cos(this.targetCamYaw), 0, -Math.sin(this.targetCamYaw));
    if (Math.abs(ev.deltaX) > 0.5) {
      this.targetCamPos.addScaledVector(right, ev.deltaX * 0.0052);
    }
    if (Math.abs(ev.deltaY) > 0.5) {
      this.targetCamPos.addScaledVector(forward, -ev.deltaY * 0.0052);
    }
    this.clampCameraPosition(this.targetCamPos);
  };

  private readonly onContextMenu = (ev: MouseEvent) => {
    ev.preventDefault();
  };

  private readonly onKeyDown = (ev: KeyboardEvent) => {
    if (this.paused) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (ev.key === "Escape" && this.heldPlacementId) {
      this.putBackBook();
      return;
    }
    const lower = ev.key.toLowerCase();
    if (!ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      if (lower === "v" && !ev.repeat) {
        this.toggleCameraMode();
        return;
      }
      if (lower === "e" && !ev.repeat && !this.heldPlacementId && this.nearNorthDoor) {
        this.callbacks.onReturnToStudyRoom?.();
        return;
      }
    }
    this.keysDown.add(lower);
  };

  private readonly onKeyUp = (ev: KeyboardEvent) => {
    this.keysDown.delete(ev.key.toLowerCase());
  };

  private readonly onWindowBlur = () => {
    this.keysDown.clear();
  };

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.style.cursor = "grab";
    el.addEventListener("pointerdown", this.onPointerDown);
    el.addEventListener("pointermove", this.onPointerMove);
    el.addEventListener("pointerup", this.onPointerUp);
    el.addEventListener("pointercancel", this.onPointerUp);
    el.addEventListener("dblclick", this.onDoubleClick);
    el.addEventListener("wheel", this.onWheel, { passive: false });
    el.addEventListener("contextmenu", this.onContextMenu);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
  }

  private unbindEvents(): void {
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this.onPointerDown);
    el.removeEventListener("pointermove", this.onPointerMove);
    el.removeEventListener("pointerup", this.onPointerUp);
    el.removeEventListener("pointercancel", this.onPointerUp);
    el.removeEventListener("dblclick", this.onDoubleClick);
    el.removeEventListener("wheel", this.onWheel);
    el.removeEventListener("contextmenu", this.onContextMenu);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
  }

  private readonly tick = () => {
    if (this.disposed || this.paused) {
      this.rafId = 0;
      return;
    }
    this.rafId = window.requestAnimationFrame(this.tick);

    const curDpr = Math.min(1.75, window.devicePixelRatio || 1);
    if (this.needsResize || curDpr !== this.lastDpr) {
      this.syncSize();
    }

    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameTime) / 1000));
    this.lastFrameTime = nowMs;

    // 1. WASD / Arrow locomotion (drives 3D VRM avatar in third-person, or free eye-height stroll in first-person)
    if (!this.heldPlacementId) {
      const moveF =
        (this.keysDown.has("w") || this.keysDown.has("arrowup") ? 1 : 0) -
        (this.keysDown.has("s") || this.keysDown.has("arrowdown") ? 1 : 0);
      const moveR =
        (this.keysDown.has("d") || this.keysDown.has("arrowright") ? 1 : 0) -
        (this.keysDown.has("a") || this.keysDown.has("arrowleft") ? 1 : 0);
      const sprint = this.keysDown.has("shift");

      if (this.cameraMode === "third_person") {
        const forwardX = -Math.sin(this.targetOrbitYaw);
        const forwardZ = -Math.cos(this.targetOrbitYaw);
        const rightX = Math.cos(this.targetOrbitYaw);
        const rightZ = -Math.sin(this.targetOrbitYaw);
        const dirX = forwardX * moveF + rightX * moveR;
        const dirZ = forwardZ * moveF + rightZ * moveR;
        this.avatarController.applyKeyboardMove(dirX, dirZ, sprint, dt);
      } else if (moveF !== 0 || moveR !== 0) {
        const speed = (sprint ? 5.2 : 3.6) * dt;
        const forward = this.tmpVecA.set(-Math.sin(this.targetCamYaw), 0, -Math.cos(this.targetCamYaw));
        const right = this.tmpVecB.set(Math.cos(this.targetCamYaw), 0, -Math.sin(this.targetCamYaw));
        this.targetCamPos.addScaledVector(forward, moveF * speed);
        this.targetCamPos.addScaledVector(right, moveR * speed);
        this.clampCameraPosition(this.targetCamPos);
      }
    }

    // 1b. Update VRM companion animations & floor grounding, and keep shelf book sync rock-solid
    this.avatarController.update(dt);
    if (
      this.avatarReadingPlacementId &&
      this.avatarController.getRuntimeState().mode !== "reading_book"
    ) {
      this.releaseAvatarReadingBook();
    }

    // 2. Smooth camera damping (third-person follow with damped lookAt vs first-person / held book close-up)
    const camDamp = 1 - Math.exp(-8.5 * dt);
    const lookDamp = 1 - Math.exp(-14 * dt);
    if (this.cameraMode === "third_person" && !this.heldPlacementId) {
      this.orbitYaw = shortestAngleLerp(this.orbitYaw, this.targetOrbitYaw, camDamp);
      this.orbitPitch = THREE.MathUtils.lerp(this.orbitPitch, this.targetOrbitPitch, camDamp);
      this.orbitDist = THREE.MathUtils.lerp(this.orbitDist, this.targetOrbitDist, camDamp);
      this.computeDesiredThirdPersonCamera(this.tmpCamDesiredPos, this.tmpCamDesiredLook);
      this.camPos.lerp(this.tmpCamDesiredPos, camDamp);
      this.thirdPersonLookAt.lerp(this.tmpCamDesiredLook, lookDamp);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.thirdPersonLookAt);
      this.camYaw = this.camera.rotation.y;
      this.camPitch = this.camera.rotation.x;
      this.camera.updateMatrixWorld();
    } else {
      this.camPos.lerp(this.targetCamPos, camDamp);
      this.camYaw = shortestAngleLerp(this.camYaw, this.targetCamYaw, camDamp);
      this.camPitch = THREE.MathUtils.lerp(this.camPitch, this.targetCamPitch, camDamp);
      this.applyCameraImmediate();
    }

    // 2b. Check North Door proximity for `[E] 返回点点书房` prompt & emit avatar head screen anchor
    const refPt =
      this.cameraMode === "third_person"
        ? this.avatarController.getPosition(this.tmpVecA)
        : this.camPos;
    const isNearDoor = !this.heldPlacementId && isNearLibraryNorthDoor(refPt.x, refPt.z, 3.2);
    if (isNearDoor !== this.nearNorthDoor) {
      this.nearNorthDoor = isNearDoor;
      this.callbacks.onNearNorthDoorChange?.(isNearDoor);
    }
    if (this.callbacks.onAvatarScreenAnchor) {
      const nextAnchor =
        this.cameraMode === "third_person" && !this.heldPlacementId && this.avatarController.isVisible()
          ? this.avatarController.getHeadScreenPosition(this.camera, this.lastWidth, this.lastHeight)
          : null;
      const prev = this.lastEmittedAvatarAnchor;
      const changed =
        Boolean(nextAnchor?.visible) !== Boolean(prev?.visible) ||
        (nextAnchor?.visible &&
          prev?.visible &&
          (Math.abs(nextAnchor.x - prev.x) > 0.75 || Math.abs(nextAnchor.y - prev.y) > 0.75));
      if (changed) {
        this.lastEmittedAvatarAnchor = nextAnchor?.visible ? nextAnchor : null;
        this.callbacks.onAvatarScreenAnchor(this.lastEmittedAvatarAnchor);
      }
    }

    // 3. Frame-rate independent inertial 360-deg inspection spin + soft studio front fill light
    if (this.heldPlacementId && !this.isDragging && !this.openingPlacementId) {
      const spinDecay = Math.exp(-6.2 * dt);
      if (Math.abs(this.inspectVelY) > 1e-4 || Math.abs(this.inspectVelX) > 1e-4) {
        this.inspectRotY += this.inspectVelY * dt;
        this.inspectRotX = Math.max(-1.08, Math.min(1.08, this.inspectRotX + this.inspectVelX * dt));
        this.inspectVelY *= spinDecay;
        this.inspectVelX *= spinDecay;
      } else {
        this.inspectVelY = 0;
        this.inspectVelX = 0;
      }
    }
    this.inspectDist = THREE.MathUtils.lerp(this.inspectDist, this.targetInspectDist, 1 - Math.exp(-12 * dt));

    const targetLight = this.heldPlacementId ? (this.isNight ? 1.65 : 0.75) : 0;
    this.inspectKeyLight.intensity = THREE.MathUtils.lerp(
      this.inspectKeyLight.intensity,
      targetLight,
      1 - Math.exp(-8 * dt),
    );
    this.inspectKeyLight.position.copy(this.camera.position);
    this.tmpVecA.set(0.16, 0.2, -0.22).applyQuaternion(this.camera.quaternion);
    this.inspectKeyLight.position.add(this.tmpVecA);

    // 4. Animate books (gentle non-oscillating hover lift, crisp held inspection, physical cover swing open)
    const bookDamp = 1 - Math.exp(-11 * dt);
    const holdDamp = 1 - Math.exp(-(this.isDragging ? 24 : 15) * dt);
    for (const [id, rt] of this.bookRuntimes.entries()) {
      const isHeld = id === this.heldPlacementId;
      const isOpening = id === this.openingPlacementId;
      const isHovered = !this.heldPlacementId && id === this.hoveredPlacementId;

      if (rt.highlightPulse > 0) {
        rt.highlightPulse = Math.max(0, rt.highlightPulse - dt * 0.85);
      }

      if (isHeld) {
        const dist = isOpening
          ? THREE.MathUtils.lerp(this.inspectDist, 0.28, Math.min(1, this.openingElapsed / this.openingDuration))
          : this.inspectDist;
        this.tmpVecA.set(0, -0.012, -dist).applyQuaternion(this.camera.quaternion).add(this.camera.position);
        rt.root.position.lerp(this.tmpVecA, holdDamp);

        if (isOpening) {
          this.openingElapsed += dt;
          const t = Math.min(1, this.openingElapsed / this.openingDuration);
          const ease = 1 - Math.pow(1 - t, 3);
          this.inspectRotY = shortestAngleLerp(this.inspectRotY, 0, 1 - Math.exp(-14 * dt));
          this.inspectRotX = THREE.MathUtils.lerp(this.inspectRotX, 0, 1 - Math.exp(-14 * dt));
          rt.frontCoverPivot.rotation.y = -ease * 2.38;

          if (t >= 1) {
            const cb = this.openingCallback;
            const openedBook = rt.book;
            this.putBackBook(true);
            cb?.(openedBook);
          }
        } else if (Math.abs(rt.frontCoverPivot.rotation.y) > 1e-4) {
          rt.frontCoverPivot.rotation.y = THREE.MathUtils.lerp(rt.frontCoverPivot.rotation.y, 0, bookDamp);
        } else {
          rt.frontCoverPivot.rotation.y = 0;
        }

        // Apply camera-space pitch AFTER book-axis yaw ("XYZ") so back-cover tilt is natural & wobble-free!
        this.tmpEuler.set(this.inspectRotX, this.inspectRotY, 0, "XYZ");
        this.tmpQuatA.setFromEuler(this.tmpEuler);
        this.tmpQuatB.copy(this.camera.quaternion).multiply(this.tmpQuatA);
        rt.root.quaternion.slerp(this.tmpQuatB, holdDamp);
      } else {
        const targetHover = isHovered ? 1 : rt.highlightPulse > 0 ? Math.sin(rt.highlightPulse * Math.PI) * 0.85 : 0;
        rt.hoverAmount = THREE.MathUtils.lerp(rt.hoverAmount, targetHover, 1 - Math.exp(-12 * dt));
        if (rt.hoverAmount < 0.001 && targetHover === 0) {
          rt.hoverAmount = 0;
        }

        this.tmpVecA.copy(rt.homePos);
        if (rt.hoverAmount > 0.001) {
          if (rt.placement.zone === "shelf" || rt.placement.zone === "rack") {
            this.tmpVecB.set(0, 0, 1).applyQuaternion(rt.homeQuat).setY(0).normalize();
            this.tmpVecA.addScaledVector(this.tmpVecB, rt.hoverAmount * 0.028);
            this.tmpVecA.y += rt.hoverAmount * 0.006;
          } else if (rt.placement.zone === "lectern" || this.topStackPlacementIds.has(id)) {
            this.tmpVecA.y += rt.hoverAmount * 0.016;
          } else {
            // Lower book in a stack slides gently outward instead of clipping into the book above it!
            this.tmpVecA.z += rt.hoverAmount * 0.022;
          }
        }

        if (rt.hoverAmount === 0 && rt.root.position.distanceToSquared(rt.homePos) < 1e-7) {
          rt.root.position.copy(rt.homePos);
          rt.root.quaternion.copy(rt.homeQuat);
        } else {
          rt.root.position.lerp(this.tmpVecA, bookDamp);
          rt.root.quaternion.slerp(rt.homeQuat, bookDamp);
        }

        if (Math.abs(rt.frontCoverPivot.rotation.y) > 1e-4) {
          rt.frontCoverPivot.rotation.y = THREE.MathUtils.lerp(rt.frontCoverPivot.rotation.y, 0, bookDamp);
        } else {
          rt.frontCoverPivot.rotation.y = 0;
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    this.ro.disconnect();
    this.unbindEvents();
    this.foley.dispose();
    this.avatarController.dispose();
    this.clearBooks();
    this.clearGroupDisposables(this.roomGroup, this.roomDisposables);
    this.envRT.dispose();
    for (const d of this.sharedDisposables) {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed GPU objects
      }
    }
    this.sharedDisposables.length = 0;
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
