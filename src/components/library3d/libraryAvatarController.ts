import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from "@pixiv/three-vrm";
import {
  computeStandingFloorOffset,
  getStudyAvatarPreset,
  loadCustomVrmBinary,
  mapCanonicalVrmEuler,
  type StudyAvatarConfig,
  type StudyAvatarExpressionMood,
} from "../desktop/studyAvatarModel";
import { lerpAngleShortest } from "../desktop/roomNavGrid";
import {
  advancePurePursuitPath,
  computeDualSidedFloorCorrection,
  computeTurnAlignedVelocityStep,
  loadSharedVrmLocomotionBundle,
  samplePurePursuitLookahead,
  VrmLocomotionMixer,
  type VrmLocomotionAssetBundle,
} from "../desktop/vrmLocomotion";
import {
  findLibraryPath,
  LIBRARY_AVATAR_SPAWN,
  stepLibraryWithWallSlide,
  type LibraryNavGrid,
  type LibraryPoint2D,
} from "./libraryNavGrid";

export type LibraryAvatarLocomotionMode =
  | "standing_idle"
  | "walking"
  | "guiding_book"
  | "reading_book";

export interface LibraryHeldBookVisual {
  coverColor: string;
  frontMap?: THREE.Texture | null;
  backMap?: THREE.Texture | null;
}

export interface LibraryOpenBookAnchorInput {
  leftPalm: { x: number; y: number; z: number };
  rightPalm: { x: number; y: number; z: number };
  bookUpNormal: { x: number; y: number; z: number };
  bookRightAxis: { x: number; y: number; z: number };
  pageLift: number;
  waveWeight: number;
  palmClearanceMeters?: number;
}

/**
 * Pure 1:1 metric palm-anchor math placing the open hardcover book strictly atop the palm-facing
 * normal side of both palms (`leftMiddleProximal` / `rightMiddleProximal`) with zero finger clipping,
 * smoothly shifting into a right-hand cradle whenever the avatar waves hello with her left hand.
 */
export function computeLibraryOpenBookAnchor(input: LibraryOpenBookAnchorInput): {
  x: number;
  y: number;
  z: number;
} {
  const { leftPalm, rightPalm, bookUpNormal, bookRightAxis, pageLift, waveWeight } = input;
  const clearance = input.palmClearanceMeters ?? 0.015;
  const rightWeight = 0.5 * (1 - pageLift);
  const leftWeight = 1 - rightWeight;

  const twoX =
    (pageLift > 0.01 ? leftPalm.x * 0.5 + rightPalm.x * 0.5 : (leftPalm.x + rightPalm.x) * 0.5) +
    bookUpNormal.x * clearance;
  const twoY =
    leftPalm.y * leftWeight + rightPalm.y * rightWeight + bookUpNormal.y * clearance;
  const twoZ =
    leftPalm.z * leftWeight + rightPalm.z * rightWeight + bookUpNormal.z * clearance;

  const rightHoldX = rightPalm.x + bookRightAxis.x * 0.048 + bookUpNormal.x * (clearance + 0.01);
  const rightHoldY = rightPalm.y + bookRightAxis.y * 0.048 + bookUpNormal.y * (clearance + 0.01);
  const rightHoldZ = rightPalm.z + bookRightAxis.z * 0.048 + bookUpNormal.z * (clearance + 0.01);

  return {
    x: THREE.MathUtils.lerp(twoX, rightHoldX, waveWeight),
    y: THREE.MathUtils.lerp(twoY, rightHoldY, waveWeight),
    z: THREE.MathUtils.lerp(twoZ, rightHoldZ, waveWeight),
  };
}

export interface LibraryAvatarScreenAnchor {
  x: number;
  y: number;
  visible: boolean;
}

export interface LibraryAvatarRuntimeState {
  mode: LibraryAvatarLocomotionMode;
  x: number;
  z: number;
  yaw: number;
  isWalking: boolean;
}

type BoneEulerMap = Partial<Record<VRMHumanBoneName, [number, number, number]>>;

// Session cache for bundled VRM binaries so entering the Library is instantaneous after Study Room.
const libraryVrmBufferCache = new Map<string, Promise<ArrayBuffer>>();

function resolvePublicAsset(relPath: string): string {
  return new URL(relPath, window.location.href).href;
}

async function fetchLocalArrayBuffer(relPath: string): Promise<ArrayBuffer> {
  const url = resolvePublicAsset(relPath);
  if (url.startsWith("file:")) {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", url, true);
      xhr.responseType = "arraybuffer";
      xhr.onload = () => {
        if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300)) {
          resolve(xhr.response as ArrayBuffer);
        } else {
          reject(new Error(`加载人物模型失败 (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error(`无法读取本地人物模型 ${relPath}`));
      xhr.send();
    });
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} 加载人物模型失败`);
  return res.arrayBuffer();
}

function loadPresetVrmBuffer(assetPath: string): Promise<ArrayBuffer> {
  let pending = libraryVrmBufferCache.get(assetPath);
  if (!pending) {
    pending = fetchLocalArrayBuffer(assetPath).catch((err) => {
      libraryVrmBufferCache.delete(assetPath);
      throw err;
    });
    libraryVrmBufferCache.set(assetPath, pending);
  }
  return pending;
}

function createLibraryHeadphones(): THREE.Group {
  const group = new THREE.Group();
  const bandMat = new THREE.MeshStandardMaterial({ color: "#2b3242", roughness: 0.48, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: "#e6a256", roughness: 0.36, metalness: 0.55 });
  const padMat = new THREE.MeshStandardMaterial({ color: "#1f2430", roughness: 0.82, metalness: 0.04 });

  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.013, 12, 28, Math.PI), bandMat);
  arch.position.set(0, 0.024, 0);
  group.add(arch);

  for (const side of [-1, 1] as const) {
    const cup = new THREE.Group();
    cup.position.set(side * 0.132, 0.008, 0);
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.034, 18), bandMat);
    shell.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.038, 16), accentMat);
    rim.rotation.z = Math.PI / 2;
    const cushion = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.014, 10, 18), padMat);
    cushion.rotation.y = Math.PI / 2;
    cushion.position.x = -side * 0.017;
    cup.add(shell, rim, cushion);
    group.add(cup);
  }
  return group;
}

function createLibraryGlasses(): THREE.Group {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: "#d4a44c", roughness: 0.24, metalness: 0.78 });
  const lensMat = new THREE.MeshStandardMaterial({
    color: "#e6f2ff",
    roughness: 0.1,
    metalness: 0.12,
    transparent: true,
    opacity: 0.24,
  });
  const lensSpacing = 0.037;
  const lensRadius = 0.0235;
  for (const side of [-1, 1] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(lensRadius, 0.003, 10, 22), frameMat);
    ring.position.set(side * lensSpacing, 0, 0);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(lensRadius - 0.0012, 18), lensMat);
    lens.position.set(side * lensSpacing, 0, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.003, 0.118), frameMat);
    arm.position.set(side * (lensSpacing + lensRadius), 0.003, -0.058);
    group.add(ring, lens, arm);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.0032, 0.0032), frameMat);
  bridge.position.set(0, 0.004, 0);
  group.add(bridge);
  return group;
}

function createLibraryBookPageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 340;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#faf3e3";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const grad = ctx.createLinearGradient(0, 0, 36, 0);
  grad.addColorStop(0, "rgba(120, 95, 68, 0.22)");
  grad.addColorStop(1, "rgba(120, 95, 68, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 36, canvas.height);

  ctx.fillStyle = "rgba(82, 68, 54, 0.54)";
  ctx.fillRect(34, 34, 96, 6);
  ctx.fillStyle = "rgba(96, 80, 64, 0.34)";
  for (let i = 0; i < 16; i++) {
    const y = 58 + i * 15;
    const width = i % 5 === 4 ? 128 : 184 - ((i * 19) % 24);
    ctx.fillRect(34, y, width, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Open hardcover book prop in 3D Library with real front/back cover artwork decals on the outer
 * boards (`-Y` faces facing outward toward viewers), cream printed pages facing the reader (`+Y`),
 * ribbon bookmark, and spine-pivoted turning page leaf.
 */
function createLibraryOpenBookProp(pageTexture: THREE.Texture): {
  group: THREE.Group;
  turningLeaf: THREE.Group;
  hitMesh: THREE.Mesh;
  coverMat: THREE.MeshStandardMaterial;
  spineMat: THREE.MeshStandardMaterial;
  frontJacketMat: THREE.MeshStandardMaterial;
  backJacketMat: THREE.MeshStandardMaterial;
  frontJacketMesh: THREE.Mesh;
  backJacketMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.name = "libraryAvatarOpenBook";

  const coverMat = new THREE.MeshStandardMaterial({
    color: "#3f5f8a",
    roughness: 0.72,
    metalness: 0.05,
  });
  const spineMat = new THREE.MeshStandardMaterial({
    color: "#2c4466",
    roughness: 0.68,
    metalness: 0.06,
  });
  const pageMat = new THREE.MeshStandardMaterial({
    map: pageTexture,
    color: "#fffbf2",
    roughness: 0.9,
    metalness: 0,
  });
  const frontJacketMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.56,
    metalness: 0.03,
  });
  const backJacketMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.6,
    metalness: 0.03,
  });

  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.022, 0.382), spineMat);
  spine.position.set(0, -0.008, 0);
  spine.castShadow = true;
  group.add(spine);

  const halfAngle = 0.32;
  const jacketGeo = new THREE.PlaneGeometry(0.268, 0.382);
  let frontJacketMesh!: THREE.Mesh;
  let backJacketMesh!: THREE.Mesh;

  const makeSide = (dir: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.rotation.z = dir * halfAngle;

    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.016, 0.39), coverMat);
    cover.position.set(dir * 0.145, -0.006, 0);
    cover.castShadow = true;
    pivot.add(cover);

    // Outer cover artwork mounted strictly 1mm outside the `-Y` board face (`rotation.x = +PI/2`
    // faces outward with `+Z` = top of book & `+X` = viewer right -> upright, unmirrored cover!)
    // When holding an open book facing you, your LEFT (`+X`) holds the front cover & RIGHT (`-X`) holds back cover.
    const isFrontSide = dir === 1;
    const jacket = new THREE.Mesh(jacketGeo, isFrontSide ? frontJacketMat : backJacketMat);
    jacket.position.set(dir * 0.145, -0.0152, 0);
    jacket.rotation.x = Math.PI / 2;
    jacket.visible = false;
    pivot.add(jacket);
    if (isFrontSide) frontJacketMesh = jacket;
    else backJacketMesh = jacket;

    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.026, 0.362), pageMat);
    pages.position.set(dir * 0.135, 0.014, 0);
    pivot.add(pages);

    return pivot;
  };

  group.add(makeSide(-1));
  group.add(makeSide(1));

  const ribbon = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.004, 0.43),
    new THREE.MeshStandardMaterial({ color: "#e06c58", roughness: 0.75 }),
  );
  ribbon.position.set(0.01, 0.02, 0.03);
  group.add(ribbon);

  const turningLeaf = new THREE.Group();
  turningLeaf.position.set(0, 0.029, 0);
  const leafMesh = new THREE.Mesh(new THREE.BoxGeometry(0.248, 0.0035, 0.354), pageMat);
  leafMesh.position.set(-0.124, 0, 0);
  turningLeaf.add(leafMesh);
  turningLeaf.visible = false;
  group.add(turningLeaf);

  // Forgiving invisible hit box so users can directly click the open book in the companion's hands
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.22, 0.48),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  hitMesh.position.set(0, 0.04, 0);
  group.add(hitMesh);

  return {
    group,
    turningLeaf,
    hitMesh,
    coverMat,
    spineMat,
    frontJacketMat,
    backJacketMat,
    frontJacketMesh,
    backJacketMesh,
  };
}

const STANDING_IDLE_POSE: BoneEulerMap = {
  spine: [0.02, 0, 0],
  chest: [0.01, 0, 0],
  neck: [0.02, 0, 0],
  head: [0.02, 0, 0],
  leftShoulder: [0, 0, -0.04],
  rightShoulder: [0, 0, 0.04],
  leftUpperArm: [0.04, 0, -1.36],
  rightUpperArm: [0.04, 0, 1.36],
  leftLowerArm: [0, -0.18, 0],
  rightLowerArm: [0, 0.18, 0],
  leftHand: [0.04, 0, 0.06],
  rightHand: [0.04, 0, -0.06],
  leftIndexProximal: [0, 0, -0.18],
  leftMiddleProximal: [0, 0, -0.22],
  rightIndexProximal: [0, 0, 0.18],
  rightMiddleProximal: [0, 0, 0.22],
  leftUpperLeg: [0, 0.04, -0.02],
  rightUpperLeg: [0, -0.04, 0.02],
  leftLowerLeg: [0.04, 0, 0],
  rightLowerLeg: [0.04, 0, 0],
  leftFoot: [-0.02, 0, 0],
  rightFoot: [-0.02, 0, 0],
};

const GUIDING_BOOK_POSE: BoneEulerMap = {
  ...STANDING_IDLE_POSE,
  spine: [0.02, 0, 0],
  chest: [0.02, -0.05, 0],
  neck: [-0.04, 0, 0],
  head: [-0.06, 0.05, 0.03],
};

/**
 * Standing two-hand open-book reading upper-body pose (analytically solved 50/50 split forearm
 * supination matching `dioramaAvatarController.ts` so both palms face flat UP-BACK directly
 * underneath the open hardcover book with zero finger poke-through).
 */
const STANDING_READING_UPPER_POSE: BoneEulerMap = {
  chest: [-0.03, 0, 0],
  upperChest: [0, 0, 0],
  neck: [0.16, 0, 0],
  head: [0.22, 0, 0],
  leftShoulder: [0, 0, -0.02],
  rightShoulder: [0, 0, 0.02],
  leftUpperArm: [-0.36, -0.14, -1.32],
  rightUpperArm: [-0.36, 0.14, 1.32],
  leftLowerArm: [-0.78, -2.12, 0],
  rightLowerArm: [-0.78, 2.12, 0],
  leftHand: [-0.88, 0.12, 0.18],
  rightHand: [-0.88, -0.12, -0.18],
  leftIndexProximal: [0, 0, -0.08],
  leftIndexIntermediate: [0, 0, -0.06],
  leftMiddleProximal: [0, 0, -0.08],
  leftMiddleIntermediate: [0, 0, -0.06],
  leftRingProximal: [0, 0, -0.08],
  leftLittleProximal: [0, 0, -0.08],
  rightIndexProximal: [0, 0, 0.08],
  rightIndexIntermediate: [0, 0, 0.06],
  rightMiddleProximal: [0, 0, 0.08],
  rightMiddleIntermediate: [0, 0, 0.06],
  rightRingProximal: [0, 0, 0.08],
  rightLittleProximal: [0, 0, 0.08],
};

const STANDING_READING_POSE: BoneEulerMap = {
  ...STANDING_IDLE_POSE,
  ...STANDING_READING_UPPER_POSE,
};

const READING_OVERLAY_BONES = Object.keys(STANDING_READING_UPPER_POSE) as VRMHumanBoneName[];

const ANIMATED_BONES: readonly VRMHumanBoneName[] = [
  "spine",
  "chest",
  "neck",
  "head",
  "leftShoulder",
  "rightShoulder",
  "leftUpperArm",
  "rightUpperArm",
  "leftLowerArm",
  "rightLowerArm",
  "leftHand",
  "rightHand",
  "leftIndexProximal",
  "leftMiddleProximal",
  "rightIndexProximal",
  "rightMiddleProximal",
  "leftUpperLeg",
  "rightUpperLeg",
  "leftLowerLeg",
  "rightLowerLeg",
  "leftFoot",
  "rightFoot",
];

/**
 * Computes a natural 1:1 real-metric human scale (`~1.62m`–`1.72m`) for the 3D Library hall
 * (where shelves are 2.52m, tables are 0.78m, and doors are 2.78m).
 */
export function computeLibraryAvatarMetricScale(rawHeightMeters: number): number {
  const safeHeight = Number.isFinite(rawHeightMeters) && rawHeightMeters > 0.6 ? rawHeightMeters : 1.62;
  const targetHeight = Math.max(1.58, Math.min(1.74, safeHeight));
  return Math.max(0.75, Math.min(1.35, targetHeight / safeHeight));
}

/**
 * 1:1 Metric-Scale 3D VRM Companion living inside the Sunlit Loft 3D Library (`BookshopLibraryEngine`).
 * Syncs appearance & accessories directly from Study Room's saved `StudyAvatarConfig`, supports
 * collision-free WASD / click-floor walking, bookshelf book-guiding, waving, and live expressions.
 */
export class LibraryAvatarController {
  private readonly scene: THREE.Scene;
  private readonly mountGroup = new THREE.Group();
  private readonly avatarWrapper = new THREE.Group();
  private readonly hitTarget: THREE.Mesh;
  private readonly headphones: THREE.Group;
  private readonly glasses: THREE.Group;
  private readonly pageTexture: THREE.CanvasTexture;
  private readonly openBook: ReturnType<typeof createLibraryOpenBookProp>;
  private readonly faceFillLight: THREE.PointLight;

  private readonly walkRippleMesh: THREE.Mesh;
  private readonly walkRippleTex: THREE.CanvasTexture;
  private readonly walkRippleMat: THREE.MeshBasicMaterial;
  private walkRippleAge = 1;
  private readonly walkRippleDuration = 0.65;

  private vrm: VRM | null = null;
  private locomotionMixer: VrmLocomotionMixer | null = null;
  private locomotionFloorOffsetY = 0;
  private isVrm0 = true;
  private vrmScale = 1.0;
  private soleMinY = 0;
  private headHeightMeters = 1.62;
  private loadedKey: string | null = null;
  private loadSeq = 0;
  private disposed = false;
  private hiddenForInspect = false;

  private navGrid: LibraryNavGrid;
  private config: StudyAvatarConfig;
  private isNight: boolean;

  private readonly pos = new THREE.Vector3(LIBRARY_AVATAR_SPAWN[0], 0, LIBRARY_AVATAR_SPAWN[1]);
  private currentYaw = Math.PI - 0.25; // Facing inward toward the sunlit shelves (-Z / +X)
  private targetYaw = Math.PI - 0.25;
  private mode: LibraryAvatarLocomotionMode = "standing_idle";
  private walkPath: LibraryPoint2D[] = [];
  private walkPhase = 0;
  private velX = 0;
  private velZ = 0;
  private currentSpeed = 0;
  private keyboardHandledThisFrame = false;
  private guideLookPitch = 0;
  private onFootstep?: (intensity: number) => void;
  private pendingArrivalCb: (() => void) | null = null;
  private pendingArrivalYaw: number | null = null;
  private pendingArrivalMode: LibraryAvatarLocomotionMode = "standing_idle";

  private elapsed = 0;
  private waveTimer = 0;
  private readingBlend = 0;
  private pageTurnTimer = 4.2;
  private pageTurnProgress = -1;
  private blinkTimer = 2.6;
  private blinkProgress = -1;
  private expressionMood: StudyAvatarExpressionMood = "neutral";
  private expressionMoodTimer = 0;

  private leftPalmRaw: THREE.Object3D | null = null;
  private rightPalmRaw: THREE.Object3D | null = null;
  private leftFootRaw: THREE.Object3D | null = null;
  private rightFootRaw: THREE.Object3D | null = null;
  private leftToesRaw: THREE.Object3D | null = null;
  private rightToesRaw: THREE.Object3D | null = null;
  private leftFootSolePts: THREE.Vector3[] = [];
  private rightFootSolePts: THREE.Vector3[] = [];
  private leftToeSolePt: THREE.Vector3 | null = null;
  private rightToeSolePt: THREE.Vector3 | null = null;

  private readonly tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();
  private readonly tmpVec3 = new THREE.Vector3();
  private readonly tmpVec4 = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    navGrid: LibraryNavGrid,
    initialConfig: StudyAvatarConfig,
    initialNight: boolean,
    onFootstep?: (intensity: number) => void,
  ) {
    this.scene = scene;
    this.navGrid = navGrid;
    this.onFootstep = onFootstep;
    this.config = {
      ...initialConfig,
      accessories: { ...initialConfig.accessories },
    };
    this.isNight = initialNight;

    this.mountGroup.name = "libraryAvatarMount";
    this.mountGroup.position.copy(this.pos);
    this.mountGroup.rotation.y = this.currentYaw;
    this.mountGroup.add(this.avatarWrapper);
    this.scene.add(this.mountGroup);

    // Subtle soft face fill light riding just in front of the avatar so expressions read clearly in daylight & night
    this.faceFillLight = new THREE.PointLight("#fff5e6", initialNight ? 0.55 : 0.26, 2.6, 1.5);
    this.faceFillLight.position.set(0, 1.48, 0.72);
    this.mountGroup.add(this.faceFillLight);

    // Click-to-walk warm oak floor ripple ring
    const rc = document.createElement("canvas");
    rc.width = 128;
    rc.height = 128;
    const rctx = rc.getContext("2d")!;
    rctx.clearRect(0, 0, 128, 128);
    rctx.strokeStyle = "rgba(217, 152, 68, 0.92)";
    rctx.lineWidth = 6;
    rctx.beginPath();
    rctx.arc(64, 64, 48, 0, Math.PI * 2);
    rctx.stroke();
    rctx.strokeStyle = "rgba(255, 244, 224, 0.7)";
    rctx.lineWidth = 2.5;
    rctx.beginPath();
    rctx.arc(64, 64, 34, 0, Math.PI * 2);
    rctx.stroke();
    this.walkRippleTex = new THREE.CanvasTexture(rc);
    this.walkRippleMat = new THREE.MeshBasicMaterial({
      map: this.walkRippleTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.walkRippleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), this.walkRippleMat);
    this.walkRippleMesh.rotation.x = -Math.PI / 2;
    this.walkRippleMesh.visible = false;
    this.scene.add(this.walkRippleMesh);

    // Lightweight invisible hit volume for direct clicking on the avatar in the Library
    this.hitTarget = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 1.65, 10),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    this.hitTarget.position.set(0, 0.84, 0);
    this.hitTarget.userData.libraryHotspot = "avatar";
    this.hitTarget.visible = false;
    this.mountGroup.add(this.hitTarget);

    this.headphones = createLibraryHeadphones();
    this.glasses = createLibraryGlasses();
    this.headphones.visible = false;
    this.glasses.visible = false;

    this.pageTexture = createLibraryBookPageTexture();
    this.openBook = createLibraryOpenBookProp(this.pageTexture);
    this.openBook.group.scale.setScalar(0.56);
    this.openBook.group.position.set(0, 1.12, 0.34);
    this.openBook.group.rotation.set(-0.74, 0, 0);
    this.openBook.group.visible = false;
    this.mountGroup.add(this.openBook.group);

    void this.syncModel();
  }

  public getHitTarget(): THREE.Object3D {
    return this.hitTarget;
  }

  public getOpenBookHitTarget(): THREE.Object3D {
    return this.openBook.hitMesh;
  }

  public isHoldingBookVisible(): boolean {
    return this.openBook.group.visible;
  }

  public isEnabled(): boolean {
    return this.config.presetId !== "none";
  }

  public isVisible(): boolean {
    return this.vrm !== null && this.config.presetId !== "none" && !this.hiddenForInspect;
  }

  public setHiddenForInspect(hidden: boolean): void {
    this.hiddenForInspect = hidden;
    this.avatarWrapper.visible = !hidden;
    this.hitTarget.visible = !hidden && this.vrm !== null && this.config.presetId !== "none";
    this.syncAccessories();
  }

  public setNavGrid(grid: LibraryNavGrid): void {
    this.navGrid = grid;
  }

  public setNightMode(night: boolean): void {
    this.isNight = night;
    this.faceFillLight.intensity = night ? 0.55 : 0.26;
  }

  public setConfig(next: StudyAvatarConfig): void {
    this.config = {
      ...next,
      accessories: { ...next.accessories },
    };
    this.syncAccessories();
    void this.syncModel();
  }

  public getPosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.pos);
  }

  public getYaw(): number {
    return this.currentYaw;
  }

  public getRuntimeState(): LibraryAvatarRuntimeState {
    return {
      mode: this.mode,
      x: this.pos.x,
      z: this.pos.z,
      yaw: this.currentYaw,
      isWalking: this.mode === "walking",
    };
  }

  public setExpressionMood(mood: StudyAvatarExpressionMood, durationSec = 4.5): void {
    this.expressionMood = mood;
    this.expressionMoodTimer = mood === "neutral" ? 0 : Math.max(0.8, durationSec);
  }

  public greet(): void {
    this.waveTimer = 2.4;
    this.setExpressionMood("happy", 3.2);
  }

  public resetToEntrance(): void {
    this.walkPath = [];
    this.pendingArrivalCb = null;
    this.pendingArrivalYaw = null;
    this.pos.set(LIBRARY_AVATAR_SPAWN[0], 0, LIBRARY_AVATAR_SPAWN[1]);
    this.currentYaw = Math.PI - 0.25;
    this.targetYaw = Math.PI - 0.25;
    this.mode = "standing_idle";
    this.velX = 0;
    this.velZ = 0;
    this.currentSpeed = 0;
    this.mountGroup.position.copy(this.pos);
    this.mountGroup.rotation.y = this.currentYaw;
  }

  public applyKeyboardMove(worldDirX: number, worldDirZ: number, sprint: boolean, dt: number): boolean {
    if (!this.vrm || this.config.presetId === "none") return false;
    this.keyboardHandledThisFrame = true;
    const len = Math.hypot(worldDirX, worldDirZ);
    if (len < 1e-4) {
      if (this.walkPath.length > 0) return false;
      // Smooth inertial deceleration into a planted stop (prevents hard stop foot skid)
      const brake = computeTurnAlignedVelocityStep({
        velX: this.velX,
        velZ: this.velZ,
        desiredDirX: 0,
        desiredDirZ: 0,
        targetSpeed: 0,
        currentYaw: this.currentYaw,
        dt,
      });
      this.velX = brake.velX;
      this.velZ = brake.velZ;
      if (brake.speed > 0.025 && this.mode === "walking") {
        const prevX = this.pos.x;
        const prevZ = this.pos.z;
        const step = stepLibraryWithWallSlide(this.navGrid, prevX, prevZ, this.velX * dt, this.velZ * dt);
        this.pos.x = step.x;
        this.pos.z = step.z;
        this.mountGroup.position.copy(this.pos);
        const actualSpeed = dt > 1e-4 ? Math.hypot(step.x - prevX, step.z - prevZ) / dt : 0;
        const stillMoving = step.moved && actualSpeed > 0.03;
        this.currentSpeed = stillMoving ? actualSpeed : 0;
        this.mode = stillMoving ? "walking" : "standing_idle";
        if (!stillMoving) {
          this.velX = 0;
          this.velZ = 0;
        }
        return stillMoving;
      }
      if (this.mode === "walking") {
        this.mode = "standing_idle";
      }
      this.velX = 0;
      this.velZ = 0;
      this.currentSpeed = 0;
      return false;
    }

    this.walkPath = [];
    this.pendingArrivalCb = null;
    this.pendingArrivalYaw = null;
    this.waveTimer = 0;

    const targetSpeed = sprint ? 2.65 : 1.36;
    const steer = computeTurnAlignedVelocityStep({
      velX: this.velX,
      velZ: this.velZ,
      desiredDirX: worldDirX,
      desiredDirZ: worldDirZ,
      targetSpeed,
      currentYaw: this.currentYaw,
      dt,
    });
    this.velX = steer.velX;
    this.velZ = steer.velZ;
    if (steer.targetYaw !== null) {
      this.targetYaw = steer.targetYaw;
    }

    const prevX = this.pos.x;
    const prevZ = this.pos.z;
    const step = stepLibraryWithWallSlide(this.navGrid, prevX, prevZ, this.velX * dt, this.velZ * dt);
    this.pos.x = step.x;
    this.pos.z = step.z;
    this.mountGroup.position.copy(this.pos);
    const actualDx = step.x - prevX;
    const actualDz = step.z - prevZ;
    const actualSpeed = dt > 1e-4 ? Math.hypot(actualDx, actualDz) / dt : 0;
    // Sync stored inertia with actual wall-slid displacement so pushing a bookcase never builds phantom speed
    if (dt > 1e-4) {
      this.velX = actualDx / dt;
      this.velZ = actualDz / dt;
    }
    this.currentSpeed = step.moved ? actualSpeed : 0;
    this.mode = step.moved && actualSpeed > 0.04 ? "walking" : "standing_idle";
    return step.moved;
  }

  public walkToPoint(goalX: number, goalZ: number, showRipple = true): boolean {
    if (!this.vrm || this.config.presetId === "none") return false;
    const path = findLibraryPath(this.navGrid, this.pos.x, this.pos.z, goalX, goalZ);
    if (path.length === 0) return false;
    this.walkPath = path;
    this.pendingArrivalCb = null;
    this.pendingArrivalYaw = null;
    this.pendingArrivalMode = "standing_idle";
    this.mode = "walking";
    this.waveTimer = 0;
    if (showRipple) {
      const end = path[path.length - 1]!;
      this.walkRippleMesh.position.set(end.x, 0.015, end.z);
      this.walkRippleAge = 0;
      this.walkRippleMesh.visible = true;
    }
    return true;
  }

  public walkToGuideBook(
    standX: number,
    standZ: number,
    lookAtX: number,
    lookAtY: number,
    lookAtZ: number,
    onArrived?: () => void,
  ): boolean {
    if (!this.vrm || this.config.presetId === "none") {
      onArrived?.();
      return false;
    }
    const path = findLibraryPath(this.navGrid, this.pos.x, this.pos.z, standX, standZ);
    const finalPt = path[path.length - 1] ?? { x: standX, z: standZ };
    const faceYaw = Math.atan2(lookAtX - finalPt.x, lookAtZ - finalPt.z);
    const horizDist = Math.max(0.4, Math.hypot(lookAtX - finalPt.x, lookAtZ - finalPt.z));
    // Positive head pitch looks down; negative looks up toward tall shelf tiers
    const eyeY = this.headHeightMeters - 0.1;
    this.guideLookPitch = THREE.MathUtils.clamp(-Math.atan2(lookAtY - eyeY, horizDist), -0.45, 0.42);

    this.walkPath = path;
    this.pendingArrivalYaw = faceYaw;
    this.pendingArrivalMode = "guiding_book";
    this.pendingArrivalCb = onArrived ?? null;
    this.waveTimer = 0;

    if (path.length === 0) {
      this.mode = "guiding_book";
      this.targetYaw = faceYaw;
      this.pendingArrivalYaw = null;
      this.pendingArrivalCb = null;
      onArrived?.();
      return true;
    }

    this.mode = "walking";
    this.walkRippleMesh.position.set(finalPt.x, 0.015, finalPt.z);
    this.walkRippleAge = 0;
    this.walkRippleMesh.visible = true;
    return true;
  }

  /**
   * Walks the companion autonomously to a bookshelf spot and transitions into `reading_book`
   * upon arrival so she genuinely holds & reads the picked book in her two hands.
   */
  public walkToReadBook(
    standX: number,
    standZ: number,
    lookAtX: number,
    lookAtY: number,
    lookAtZ: number,
    onArrived?: () => void,
    arrivalYawOverride?: number,
  ): boolean {
    if (!this.vrm || this.config.presetId === "none") {
      onArrived?.();
      return false;
    }
    const path = findLibraryPath(this.navGrid, this.pos.x, this.pos.z, standX, standZ);
    const finalPt = path[path.length - 1] ?? { x: standX, z: standZ };
    const faceYaw =
      typeof arrivalYawOverride === "number" && Number.isFinite(arrivalYawOverride)
        ? arrivalYawOverride
        : Math.atan2(lookAtX - finalPt.x, lookAtZ - finalPt.z);
    const horizDist = Math.max(0.4, Math.hypot(lookAtX - finalPt.x, lookAtZ - finalPt.z));
    const eyeY = this.headHeightMeters - 0.1;
    this.guideLookPitch = THREE.MathUtils.clamp(-Math.atan2(lookAtY - eyeY, horizDist), -0.45, 0.42);

    this.walkPath = path;
    this.pendingArrivalYaw = faceYaw;
    this.pendingArrivalMode = "reading_book";
    this.pendingArrivalCb = onArrived ?? null;
    this.waveTimer = 0;
    this.pageTurnProgress = -1;
    this.pageTurnTimer = 3.8 + Math.random() * 2.5;

    if (path.length === 0) {
      this.mode = "reading_book";
      this.targetYaw = faceYaw;
      this.pendingArrivalYaw = null;
      this.pendingArrivalCb = null;
      onArrived?.();
      return true;
    }

    this.mode = "walking";
    return true;
  }

  /**
   * Syncs the held open hardcover book's cover color & photographic jacket textures
   * to the exact shelf book the companion picked up.
   */
  public setReadingBookVisual(visual: LibraryHeldBookVisual): void {
    this.openBook.coverMat.color.set(visual.coverColor || "#3f5f8a");
    this.openBook.spineMat.color.set(visual.coverColor || "#2c4466").multiplyScalar(0.78);

    this.openBook.frontJacketMat.map = visual.frontMap ?? null;
    this.openBook.frontJacketMat.needsUpdate = true;
    this.openBook.frontJacketMesh.visible = Boolean(visual.frontMap);

    this.openBook.backJacketMat.map = visual.backMap ?? null;
    this.openBook.backJacketMat.needsUpdate = true;
    this.openBook.backJacketMesh.visible = Boolean(visual.backMap);
  }

  public stopWalking(): void {
    this.walkPath = [];
    this.pendingArrivalCb = null;
    this.pendingArrivalYaw = null;
    this.pendingArrivalMode = "standing_idle";
    this.velX = 0;
    this.velZ = 0;
    this.currentSpeed = 0;
    if (this.mode === "walking") {
      this.mode = "standing_idle";
    }
  }

  public stopReadingBook(): void {
    if (this.mode === "reading_book") {
      this.mode = "standing_idle";
    }
    if (this.pendingArrivalMode === "reading_book") {
      this.pendingArrivalMode = "standing_idle";
      this.pendingArrivalCb = null;
    }
    this.openBook.group.visible = false;
    this.openBook.turningLeaf.visible = false;
  }

  public getHeadScreenPosition(
    camera: THREE.Camera,
    viewportW: number,
    viewportH: number,
  ): LibraryAvatarScreenAnchor {
    if (!this.isVisible() || viewportW <= 0 || viewportH <= 0) {
      return { x: 0, y: 0, visible: false };
    }
    this.tmpVec.set(this.pos.x, this.headHeightMeters + 0.16, this.pos.z);
    this.tmpVec.project(camera);
    if (this.tmpVec.z < -1 || this.tmpVec.z > 1) {
      return { x: 0, y: 0, visible: false };
    }
    const x = (this.tmpVec.x * 0.5 + 0.5) * viewportW;
    const y = (-this.tmpVec.y * 0.5 + 0.5) * viewportH;
    const visible = x >= -60 && x <= viewportW + 60 && y >= -40 && y <= viewportH + 40;
    return { x, y, visible };
  }

  private async syncModel(): Promise<void> {
    if (this.disposed) return;
    if (this.config.presetId === "none") {
      this.loadedKey = "none";
      this.unloadCurrentVrm();
      this.hitTarget.visible = false;
      return;
    }

    const desiredKey =
      this.config.presetId === "custom"
        ? `custom:${this.config.customFileName || "local"}`
        : `preset:${this.config.presetId}`;
    if (desiredKey === this.loadedKey && this.vrm) {
      this.hitTarget.visible = !this.hiddenForInspect;
      return;
    }

    const seq = ++this.loadSeq;
    try {
      let buffer: ArrayBuffer;
      if (this.config.presetId === "custom") {
        const stored = await loadCustomVrmBinary();
        if (!stored) {
          const fallback = getStudyAvatarPreset("shibu")!;
          buffer = await loadPresetVrmBuffer(fallback.assetPath);
        } else {
          buffer = stored;
        }
      } else {
        const preset = getStudyAvatarPreset(this.config.presetId) ?? getStudyAvatarPreset("shibu")!;
        buffer = await loadPresetVrmBuffer(preset.assetPath);
      }

      if (this.disposed || seq !== this.loadSeq) return;

      const loader = new GLTFLoader();
      loader.register((parser) => new VRMLoaderPlugin(parser));
      const [gltf, locomotionBundle] = await Promise.all([
        loader.parseAsync(buffer.slice(0), ""),
        loadSharedVrmLocomotionBundle().catch(() => null),
      ]);
      if (this.disposed || seq !== this.loadSeq) {
        const unusedVrm = gltf.userData.vrm as VRM | undefined;
        if (unusedVrm) VRMUtils.deepDispose(unusedVrm.scene);
        return;
      }

      const vrm = gltf.userData.vrm as VRM | undefined;
      if (!vrm) throw new Error("VRM 数据无效");

      this.unloadCurrentVrm();
      this.mountVrm(vrm, locomotionBundle);
      this.loadedKey = desiredKey;
      this.hitTarget.visible = !this.hiddenForInspect;
      this.syncAccessories();
    } catch {
      // Keep bookshop serene even if a custom avatar file fails to parse
    }
  }

  private unloadCurrentVrm(): void {
    this.locomotionMixer?.dispose();
    this.locomotionMixer = null;
    this.headphones.parent?.remove(this.headphones);
    this.glasses.parent?.remove(this.glasses);
    this.leftPalmRaw = null;
    this.rightPalmRaw = null;
    this.leftFootRaw = null;
    this.rightFootRaw = null;
    this.leftToesRaw = null;
    this.rightToesRaw = null;
    this.leftFootSolePts = [];
    this.rightFootSolePts = [];
    this.leftToeSolePt = null;
    this.rightToeSolePt = null;
    if (this.vrm) {
      this.avatarWrapper.remove(this.vrm.scene);
      VRMUtils.deepDispose(this.vrm.scene);
      this.vrm = null;
    }
  }

  private mountVrm(vrm: VRM, locomotionBundle: VrmLocomotionAssetBundle | null): void {
    VRMUtils.removeUnnecessaryVertices(vrm.scene);
    VRMUtils.combineSkeletons(vrm.scene);
    this.isVrm0 = vrm.meta?.metaVersion === "0";
    VRMUtils.rotateVRM0(vrm);

    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    // Measure unscaled height & exact sole points BEFORE scaling so 1:1 floor grounding is millimeter-accurate
    vrm.scene.scale.setScalar(1);
    vrm.scene.position.set(0, 0, 0);
    vrm.scene.updateMatrixWorld(true);
    const restBox = new THREE.Box3().setFromObject(vrm.scene);
    const soleMinY = Number.isFinite(restBox.min.y) ? restBox.min.y : 0;
    const rawHeight = Number.isFinite(restBox.max.y) ? restBox.max.y - soleMinY : 1.62;

    this.avatarWrapper.add(vrm.scene);
    this.avatarWrapper.updateMatrixWorld(true);

    this.leftPalmRaw =
      vrm.humanoid.getRawBoneNode("leftMiddleProximal") ?? vrm.humanoid.getRawBoneNode("leftHand");
    this.rightPalmRaw =
      vrm.humanoid.getRawBoneNode("rightMiddleProximal") ?? vrm.humanoid.getRawBoneNode("rightHand");
    this.leftFootRaw = vrm.humanoid.getRawBoneNode("leftFoot");
    this.rightFootRaw = vrm.humanoid.getRawBoneNode("rightFoot");
    this.leftToesRaw = vrm.humanoid.getRawBoneNode("leftToes");
    this.rightToesRaw = vrm.humanoid.getRawBoneNode("rightToes");
    // Articulated sole sampling: heel & ball stay on `footRaw`, while toe-tip mounts on `toesRaw`
    // so bending toes flat on push-off (`toe-off`) never plunges a rigid ski below the floorboards!
    const buildArticulatedSole = (
      footRaw: THREE.Object3D | null,
      toesRaw: THREE.Object3D | null,
    ): { footPts: THREE.Vector3[]; toePt: THREE.Vector3 | null } => {
      if (!footRaw) return { footPts: [], toePt: null };
      const fLocal = new THREE.Vector3();
      footRaw.getWorldPosition(fLocal);
      this.avatarWrapper.worldToLocal(fLocal);
      const toBoneLocal = (bone: THREE.Object3D, z: number) => {
        const pt = new THREE.Vector3(fLocal.x, soleMinY, z);
        this.avatarWrapper.localToWorld(pt);
        bone.worldToLocal(pt);
        return pt;
      };
      if (toesRaw) {
        const tLocal = new THREE.Vector3();
        toesRaw.getWorldPosition(tLocal);
        this.avatarWrapper.worldToLocal(tLocal);
        const ballZ = Math.max(fLocal.z + 0.045, tLocal.z - 0.01);
        const toeZ = Math.max(tLocal.z + 0.075, fLocal.z + 0.165);
        return {
          footPts: [toBoneLocal(footRaw, fLocal.z - 0.065), toBoneLocal(footRaw, ballZ)],
          toePt: toBoneLocal(toesRaw, toeZ),
        };
      }
      return {
        footPts: [
          toBoneLocal(footRaw, fLocal.z - 0.065),
          toBoneLocal(footRaw, fLocal.z + 0.045),
          toBoneLocal(footRaw, fLocal.z + 0.19),
        ],
        toePt: null,
      };
    };
    const leftSole = buildArticulatedSole(this.leftFootRaw, this.leftToesRaw);
    const rightSole = buildArticulatedSole(this.rightFootRaw, this.rightToesRaw);
    this.leftFootSolePts = leftSole.footPts;
    this.rightFootSolePts = rightSole.footPts;
    this.leftToeSolePt = leftSole.toePt;
    this.rightToeSolePt = rightSole.toePt;

    this.vrmScale = computeLibraryAvatarMetricScale(rawHeight);
    this.soleMinY = soleMinY;
    this.headHeightMeters = rawHeight * this.vrmScale;
    this.locomotionFloorOffsetY = computeStandingFloorOffset(soleMinY, this.vrmScale);

    vrm.scene.scale.setScalar(this.vrmScale);
    vrm.scene.position.set(0, this.locomotionFloorOffsetY, 0);

    if (locomotionBundle) {
      this.locomotionMixer = new VrmLocomotionMixer(vrm, locomotionBundle, this.vrmScale);
      this.locomotionMixer.activate();
    }

    const headRaw = vrm.humanoid.getRawBoneNode("head");
    if (headRaw) {
      this.attachHeadAccessories(vrm, headRaw);
    }

    this.vrm = vrm;
    this.applyPoseImmediate(STANDING_IDLE_POSE);
    vrm.update(0.016);
  }

  private attachHeadAccessories(vrm: VRM, headRaw: THREE.Object3D): void {
    vrm.scene.updateMatrixWorld(true);
    const leftEye = vrm.humanoid.getRawBoneNode("leftEye");
    const rightEye = vrm.humanoid.getRawBoneNode("rightEye");
    const forwardZ = this.isVrm0 ? -1 : 1;
    let eyeLocalY = 0.082;
    let eyeLocalZ = forwardZ * 0.118;
    let glassesScale = 1;

    if (leftEye && rightEye) {
      leftEye.getWorldPosition(this.tmpVec);
      rightEye.getWorldPosition(this.tmpVec2);
      headRaw.worldToLocal(this.tmpVec);
      headRaw.worldToLocal(this.tmpVec2);
      const ipd = this.tmpVec.distanceTo(this.tmpVec2);
      if (ipd > 0.03 && ipd < 0.14) {
        glassesScale = Math.max(0.85, Math.min(1.3, ipd / 0.068));
      }
      this.tmpVec.add(this.tmpVec2).multiplyScalar(0.5);
      eyeLocalY = this.tmpVec.y - 0.004;
      eyeLocalZ = this.tmpVec.z + forwardZ * 0.072;
    }

    this.glasses.scale.setScalar(glassesScale);
    this.glasses.position.set(0, eyeLocalY, eyeLocalZ);
    this.glasses.rotation.set(0, this.isVrm0 ? Math.PI : 0, 0);
    headRaw.add(this.glasses);

    this.headphones.position.set(0, eyeLocalY + 0.032, forwardZ * -0.008);
    this.headphones.rotation.set(0, this.isVrm0 ? Math.PI : 0, 0);
    headRaw.add(this.headphones);
  }

  private syncAccessories(): void {
    const visible = this.isVisible();
    this.glasses.visible = visible && this.config.accessories.glasses;
    this.headphones.visible = visible && this.config.accessories.headphones;
    if (!visible) {
      this.openBook.group.visible = false;
      this.openBook.turningLeaf.visible = false;
    }
  }

  private applyPoseImmediate(pose: BoneEulerMap): void {
    if (!this.vrm) return;
    for (const boneName of ANIMATED_BONES) {
      const node = this.vrm.humanoid.getNormalizedBoneNode(boneName);
      if (!node) continue;
      const target = pose[boneName] ?? [0, 0, 0];
      const [rx, ry, rz] = mapCanonicalVrmEuler(target[0], target[1], target[2], this.isVrm0);
      this.tmpEuler.set(rx, ry, rz, "YXZ");
      node.quaternion.setFromEuler(this.tmpEuler);
    }
  }

  public update(dt: number): void {
    if (!this.vrm || this.config.presetId === "none") return;

    this.elapsed += dt;
    const t = this.elapsed;

    // 1. Update floor ripple ring
    if (this.walkRippleMesh.visible) {
      this.walkRippleAge += dt;
      const p = Math.min(1, this.walkRippleAge / this.walkRippleDuration);
      const rs = 0.55 + p * 0.95;
      this.walkRippleMesh.scale.set(rs, rs, 1);
      this.walkRippleMat.opacity = (1 - p) * 0.85;
      if (p >= 1) this.walkRippleMesh.visible = false;
    }

    // 2. Follow BFS waypoints smoothly with corner blending, turn-aligned acceleration & guaranteed convergence
    const keyboardHandled = this.keyboardHandledThisFrame;
    this.keyboardHandledThisFrame = false;
    if (this.mode === "walking" && this.walkPath.length === 0 && !keyboardHandled) {
      // Safety net: never march in place if keyboard input stopped (e.g. inspecting book or toggling camera)
      this.applyKeyboardMove(0, 0, false, dt);
      this.keyboardHandledThisFrame = false;
    }
    if (this.mode === "walking" && this.walkPath.length > 0) {
      advancePurePursuitPath(this.pos.x, this.pos.z, this.walkPath, 0.26, 0.42);
      const next = this.walkPath[0]!;
      const dx = next.x - this.pos.x;
      const dz = next.z - this.pos.z;
      const dist = Math.hypot(dx, dz);

      // Compute remaining path length for graceful arrival slowdown over the final 0.55m
      let totalRemaining = dist;
      for (let i = 0; i + 1 < this.walkPath.length; i++) {
        const a = this.walkPath[i]!;
        const b = this.walkPath[i + 1]!;
        totalRemaining += Math.hypot(b.x - a.x, b.z - a.z);
      }

      const baseSpeed = this.pendingArrivalMode === "guiding_book" ? 1.56 : 1.42;
      if (this.walkPath.length === 1 && dist <= 0.07) {
        this.pos.x = next.x;
        this.pos.z = next.z;
        this.walkPath.shift();
        this.velX = 0;
        this.velZ = 0;
        this.currentSpeed = 0;
        this.mode = this.pendingArrivalMode;
        if (this.pendingArrivalYaw !== null) {
          this.targetYaw = this.pendingArrivalYaw;
          this.pendingArrivalYaw = null;
        }
        const cb = this.pendingArrivalCb;
        this.pendingArrivalCb = null;
        cb?.();
      } else {
        const approachFactor = Math.min(1, Math.max(0.32, totalRemaining / 0.55));
        const aim =
          this.walkPath.length > 1
            ? samplePurePursuitLookahead(this.pos.x, this.pos.z, this.walkPath, 0.42) ?? next
            : next;
        const steer = computeTurnAlignedVelocityStep({
          velX: this.velX,
          velZ: this.velZ,
          desiredDirX: aim.x - this.pos.x,
          desiredDirZ: aim.z - this.pos.z,
          targetSpeed: baseSpeed * approachFactor,
          currentYaw: this.currentYaw,
          dt,
        });
        this.velX = steer.velX;
        this.velZ = steer.velZ;
        if (steer.targetYaw !== null) {
          this.targetYaw = steer.targetYaw;
        }
        const prevX = this.pos.x;
        const prevZ = this.pos.z;
        if (this.walkPath.length === 1 && dist < 0.35) {
          const stepDist = Math.min(dist, steer.speed * dt);
          if (dist > 1e-4) {
            this.pos.x += (dx / dist) * stepDist;
            this.pos.z += (dz / dist) * stepDist;
          }
        } else {
          const moved = stepLibraryWithWallSlide(
            this.navGrid,
            prevX,
            prevZ,
            this.velX * dt,
            this.velZ * dt,
          );
          if (moved.moved) {
            this.pos.x = moved.x;
            this.pos.z = moved.z;
          } else if (dist > 1e-4) {
            // Fallback directly toward waypoint if curved lookahead grazes an obstacle corner
            const stepDist = Math.min(dist, steer.speed * dt);
            this.pos.x += (dx / dist) * stepDist;
            this.pos.z += (dz / dist) * stepDist;
          }
        }
        this.currentSpeed =
          dt > 1e-4 ? Math.hypot(this.pos.x - prevX, this.pos.z - prevZ) / dt : steer.speed;
      }
      this.mountGroup.position.copy(this.pos);
    }

    // 3. Expression decay & crisp smooth yaw
    if (this.expressionMoodTimer > 0) {
      this.expressionMoodTimer -= dt;
      if (this.expressionMoodTimer <= 0) this.expressionMood = "neutral";
    }
    const prevYaw = this.currentYaw;
    this.currentYaw = lerpAngleShortest(this.currentYaw, this.targetYaw, 1 - Math.exp(-13.5 * dt));
    let yawDelta = ((this.currentYaw - prevYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
    const turnRateRadPerSec = dt > 1e-4 ? yawDelta / dt : 0;
    this.mountGroup.rotation.y = this.currentYaw;

    const standY = computeStandingFloorOffset(this.soleMinY, this.vrmScale);
    let waveWeight = 0;
    if (this.waveTimer > 0) {
      this.waveTimer = Math.max(0, this.waveTimer - dt);
      waveWeight = Math.min(1, this.waveTimer / 0.35);
    }

    const targetReadBlend = this.mode === "reading_book" ? 1 : 0;
    this.readingBlend = THREE.MathUtils.lerp(
      this.readingBlend,
      targetReadBlend,
      1 - Math.exp(-(targetReadBlend > this.readingBlend ? 7.5 : 13) * dt),
    );
    if (targetReadBlend === 0 && this.readingBlend < 0.01) {
      this.readingBlend = 0;
    }

    // Gentle periodic page turn while holding & reading a book in the 3D Library
    let pageLift = 0;
    if (this.mode === "reading_book" && this.readingBlend > 0.85 && waveWeight <= 0.05) {
      if (this.pageTurnProgress >= 0) {
        this.pageTurnProgress += dt * 1.1;
        if (this.pageTurnProgress >= 1) {
          this.pageTurnProgress = -1;
          this.pageTurnTimer = 5.0 + Math.random() * 4.5;
          this.openBook.turningLeaf.visible = false;
        } else {
          const p = this.pageTurnProgress;
          pageLift = Math.sin(p * Math.PI);
          this.openBook.turningLeaf.visible = true;
          this.openBook.turningLeaf.rotation.z = THREE.MathUtils.lerp(-0.32, -(Math.PI - 0.32), p);
        }
      } else {
        this.openBook.turningLeaf.visible = false;
        this.pageTurnTimer -= dt;
        if (this.pageTurnTimer <= 0) {
          this.pageTurnProgress = 0;
        }
      }
    } else {
      this.pageTurnProgress = -1;
      this.openBook.turningLeaf.visible = false;
    }

    const breath = Math.sin(t * 1.65);

    let jogWeight = 0;
    if (this.locomotionMixer) {
      // 4a. Real CC0 motion-capture VRMA blend tree (`Idle ↔ Walk ↔ Jog`)
      // Never play empty-handed chest-cupping `idleTalking` while inspecting/reading bookshelves!
      this.vrm.scene.position.set(0, this.locomotionFloorOffsetY, 0);
      const blend = this.locomotionMixer.update(dt, {
        worldSpeed: this.mode === "walking" ? this.currentSpeed : 0,
        preferTalkingIdle: false,
        turnRateRadPerSec,
        onFootstep: this.onFootstep,
      });
      jogWeight = blend.jogWeight;

      // Upper-body standing two-hand open-book reading overlay (smoothly blended over calm VRMA idle)
      if (this.readingBlend > 0.01) {
        const rb = this.readingBlend;
        for (const boneName of READING_OVERLAY_BONES) {
          const target = STANDING_READING_UPPER_POSE[boneName];
          if (!target) continue;
          let rx = target[0];
          let ry = target[1];
          let rz = target[2];
          if (boneName === "chest") rx += breath * 0.016;
          else if (boneName === "head") {
            rx += Math.sin(t * 0.9) * 0.025 + pageLift * 0.03;
            ry += Math.sin(t * 0.65) * 0.045;
          } else if (boneName === "rightUpperArm" && pageLift > 0) {
            rx -= pageLift * 0.14;
          } else if (boneName === "rightLowerArm" && pageLift > 0) {
            ry -= pageLift * 0.16;
          }
          this.locomotionMixer.slerpPostMixerEuler(boneName, rx, ry, rz, rb);
        }
      } else if (this.mode === "guiding_book") {
        // Subtle head gaze toward the highlighted shelf book (calm natural posture, no air-cupping!)
        this.locomotionMixer.applyPostMixerAdditiveEuler(
          "head",
          this.guideLookPitch * 0.48 + Math.sin(t * 0.9) * 0.025,
          Math.sin(t * 0.7) * 0.05,
          0,
        );
        this.locomotionMixer.applyPostMixerAdditiveEuler("neck", this.guideLookPitch * 0.25, 0, 0);
      } else if (blend.movingWeight < 0.2) {
        const idleWeight = 1 - blend.movingWeight * 5;
        this.locomotionMixer.applyPostMixerAdditiveEuler(
          "head",
          Math.sin(t * 0.85) * 0.018 * idleWeight,
          Math.sin(t * 0.52) * 0.065 * idleWeight,
          0,
        );
      }

      // Friendly wave-hello upper-body overlay blended cleanly over live VRMA breathing
      if (waveWeight > 0) {
        const w = waveWeight;
        const wag = Math.sin(t * 9.5);
        this.locomotionMixer.slerpPostMixerEuler("head", -0.02, 0.24, 0.05, w);
        this.locomotionMixer.slerpPostMixerEuler("leftShoulder", 0, 0, 0.04, w);
        this.locomotionMixer.slerpPostMixerEuler("leftUpperArm", -1.05, 0.08, -0.42, w);
        this.locomotionMixer.slerpPostMixerEuler("leftLowerArm", 0.72, -1.12 + wag * 0.14, wag * 0.2, w);
        this.locomotionMixer.slerpPostMixerEuler("leftHand", 0.72, wag * 0.12, 0.04, w);
      }
    } else {
      // 4b. Safe procedural fallback if VRMA clips are unavailable
      let walkBob = 0;
      if (this.mode === "walking") {
        this.walkPhase += Math.max(1.2, this.currentSpeed) * dt * 3.2;
        walkBob = -Math.abs(Math.sin(this.walkPhase)) * 0.022;
      }
      this.vrm.scene.position.set(0, standY + walkBob, 0);

      const basePose =
        this.mode === "reading_book"
          ? STANDING_READING_POSE
          : this.mode === "guiding_book"
            ? GUIDING_BOOK_POSE
            : STANDING_IDLE_POSE;
      const damping = 1 - Math.exp(-9 * dt);

      for (const boneName of ANIMATED_BONES) {
        const node = this.vrm.humanoid.getNormalizedBoneNode(boneName);
        if (!node) continue;
        const base = basePose[boneName] ?? [0, 0, 0];
        let rx = base[0];
        let ry = base[1];
        let rz = base[2];

        if (boneName === "chest") rx += breath * 0.022;
        else if (boneName === "spine") rx += breath * 0.01;

        if (this.mode === "walking") {
          const sw = Math.sin(this.walkPhase);
          const cw = Math.cos(this.walkPhase);
          if (boneName === "spine") {
            rx = 0.04;
            ry = -sw * 0.055;
          } else if (boneName === "chest") {
            ry = -sw * 0.045;
          } else if (boneName === "leftUpperLeg") {
            rx = sw * 0.38;
            rz = -0.02;
          } else if (boneName === "rightUpperLeg") {
            rx = -sw * 0.38;
            rz = 0.02;
          } else if (boneName === "leftLowerLeg") {
            rx = Math.max(0.06, -cw * 0.45 + 0.2);
          } else if (boneName === "rightLowerLeg") {
            rx = Math.max(0.06, cw * 0.45 + 0.2);
          } else if (boneName === "leftFoot") {
            rx = sw * 0.14;
          } else if (boneName === "rightFoot") {
            rx = -sw * 0.14;
          } else if (boneName === "leftUpperArm") {
            rx = -sw * 0.26;
            rz = -1.24;
          } else if (boneName === "rightUpperArm") {
            rx = sw * 0.26;
            rz = 1.24;
          } else if (boneName === "leftLowerArm") {
            ry = -0.32 - Math.max(0, sw) * 0.18;
          } else if (boneName === "rightLowerArm") {
            ry = 0.32 + Math.max(0, -sw) * 0.18;
          }
        } else if (this.mode === "guiding_book") {
          if (boneName === "head") {
            rx = this.guideLookPitch * 0.65 + Math.sin(t * 0.9) * 0.03;
            ry += Math.sin(t * 0.7) * 0.06;
          } else if (boneName === "neck") {
            rx = this.guideLookPitch * 0.35;
          }
        } else if (boneName === "head") {
          ry += Math.sin(t * 0.52) * 0.1;
          rx += Math.sin(t * 0.85) * 0.025;
        }

        if (waveWeight > 0) {
          const w = waveWeight;
          const wag = Math.sin(t * 9.5);
          if (boneName === "head") {
            ry = THREE.MathUtils.lerp(ry, 0.25, w);
            rz = THREE.MathUtils.lerp(rz, 0.05, w);
          } else if (boneName === "leftUpperArm") {
            rx = THREE.MathUtils.lerp(rx, -1.05, w);
            rz = THREE.MathUtils.lerp(rz, -0.42, w);
          } else if (boneName === "leftLowerArm") {
            rx = THREE.MathUtils.lerp(rx, 0.72, w);
            ry = THREE.MathUtils.lerp(ry, -1.12 + wag * 0.14, w);
            rz = THREE.MathUtils.lerp(rz, wag * 0.2, w);
          } else if (boneName === "leftHand") {
            rx = THREE.MathUtils.lerp(rx, 0.72, w);
            ry = THREE.MathUtils.lerp(ry, wag * 0.12, w);
          }
        }

        const [mrx, mry, mrz] = mapCanonicalVrmEuler(rx, ry, rz, this.isVrm0);
        this.tmpEuler.set(mrx, mry, mrz, "YXZ");
        this.tmpQuat.setFromEuler(this.tmpEuler);
        node.quaternion.slerp(this.tmpQuat, damping);
      }
    }

    // 5. Expressions & blinking
    const expr = this.vrm.expressionManager;
    if (expr) {
      let blinkVal = 0;
      if (this.blinkProgress >= 0) {
        this.blinkProgress += dt * 6.5;
        if (this.blinkProgress >= 1) {
          this.blinkProgress = -1;
          this.blinkTimer = 2.6 + Math.random() * 3.8;
        } else {
          blinkVal = Math.sin(this.blinkProgress * Math.PI);
        }
      } else {
        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0) this.blinkProgress = 0;
      }
      const moodHappy =
        this.expressionMood === "happy"
          ? 0.78
          : this.expressionMood === "excited"
            ? 0.92
            : this.expressionMood === "playful"
              ? 0.62
              : 0;
      const moodRelaxed = this.expressionMood === "relaxed" ? 0.62 : 0.14;
      const moodSurprised = this.expressionMood === "surprised" ? 0.82 : 0;

      expr.setValue(VRMExpressionPresetName.Blink, blinkVal);
      expr.setValue(VRMExpressionPresetName.Happy, Math.max(moodHappy, waveWeight * 0.85, 0.14));
      expr.setValue(VRMExpressionPresetName.Relaxed, moodRelaxed);
      expr.setValue(VRMExpressionPresetName.Surprised, moodSurprised);
    }

    // 6. Pre-SpringBone dual-sided 6-point sole floor grounding onto oak floor Y = 0.002:
    // Sync normalized->raw bones first so grounding runs BEFORE `vrm.update(dt)` steps hair/skirt SpringBones!
    if (this.leftFootRaw || this.rightFootRaw) {
      this.vrm.humanoid.update();
      this.mountGroup.updateMatrixWorld(true);
      let minSoleY = Infinity;
      const sample = (footRaw: THREE.Object3D | null, pts: THREE.Vector3[]) => {
        if (!footRaw) return;
        for (const pt of pts) {
          this.tmpVec.copy(pt);
          footRaw.localToWorld(this.tmpVec);
          if (this.tmpVec.y < minSoleY) minSoleY = this.tmpVec.y;
        }
      };
      sample(this.leftFootRaw, this.leftFootSolePts);
      sample(this.rightFootRaw, this.rightFootSolePts);
      if (this.leftToesRaw && this.leftToeSolePt) {
        this.tmpVec.copy(this.leftToeSolePt);
        this.leftToesRaw.localToWorld(this.tmpVec);
        if (this.tmpVec.y < minSoleY) minSoleY = this.tmpVec.y;
      }
      if (this.rightToesRaw && this.rightToeSolePt) {
        this.tmpVec.copy(this.rightToeSolePt);
        this.rightToesRaw.localToWorld(this.tmpVec);
        if (this.tmpVec.y < minSoleY) minSoleY = this.tmpVec.y;
      }
      if (Number.isFinite(minSoleY)) {
        const corr = computeDualSidedFloorCorrection({
          minSoleY,
          targetFloorY: 0.002,
          jogWeight,
          heightRatio: this.locomotionMixer?.getHeightRatio() ?? 1,
          dt,
        });
        if (Math.abs(corr) > 1e-5) {
          this.locomotionFloorOffsetY += corr;
          this.vrm.scene.position.y = this.locomotionFloorOffsetY;
          this.vrm.scene.updateMatrixWorld(true);
        }
      }
    }

    this.vrm.update(dt);

    // 7. Anchor the 3D open hardcover book flush atop both palms after final bone world matrices update!
    const showBook = this.isVisible() && this.readingBlend > 0.18;
    this.openBook.group.visible = showBook;
    if (showBook) {
      const bookScale = 0.56 * THREE.MathUtils.smoothstep(this.readingBlend, 0.18, 0.82);
      this.openBook.group.scale.setScalar(Math.max(0.05, bookScale));
      const bookTiltX = -0.74 + breath * 0.015;
      const bookYawY = THREE.MathUtils.lerp(Math.sin(t * 0.5) * 0.02, 0.08, waveWeight);
      this.openBook.group.rotation.set(bookTiltX, bookYawY, 0, "YXZ");

      if (this.leftPalmRaw && this.rightPalmRaw) {
        this.mountGroup.updateMatrixWorld(true);
        this.leftPalmRaw.getWorldPosition(this.tmpVec);
        this.rightPalmRaw.getWorldPosition(this.tmpVec2);
        this.mountGroup.worldToLocal(this.tmpVec);
        this.mountGroup.worldToLocal(this.tmpVec2);

        this.tmpVec3.set(0, 1, 0).applyEuler(this.openBook.group.rotation);
        this.tmpVec4.set(1, 0, 0).applyEuler(this.openBook.group.rotation);

        const anchored = computeLibraryOpenBookAnchor({
          leftPalm: this.tmpVec,
          rightPalm: this.tmpVec2,
          bookUpNormal: this.tmpVec3,
          bookRightAxis: this.tmpVec4,
          pageLift,
          waveWeight,
          palmClearanceMeters: 0.015,
        });
        this.openBook.group.position.set(anchored.x, anchored.y, anchored.z);
      } else {
        this.openBook.group.position.set(0, this.headHeightMeters * 0.69 + breath * 0.008, 0.34);
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.loadSeq++;
    this.unloadCurrentVrm();

    const disposeGroup = (group: THREE.Object3D) => {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material?.dispose();
        }
      });
    };
    // Detach borrowed shelf cover textures before disposing our own jacket materials
    this.openBook.frontJacketMat.map = null;
    this.openBook.backJacketMat.map = null;
    disposeGroup(this.headphones);
    disposeGroup(this.glasses);
    disposeGroup(this.openBook.group);
    this.pageTexture.dispose();

    this.hitTarget.geometry.dispose();
    (this.hitTarget.material as THREE.Material).dispose();
    this.walkRippleMesh.geometry.dispose();
    this.walkRippleMat.dispose();
    this.walkRippleTex.dispose();
    this.walkRippleMesh.parent?.remove(this.walkRippleMesh);
    this.mountGroup.parent?.remove(this.mountGroup);
  }
}
