import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  buildSharedRoomNavGrid,
  findNearestWalkableCell,
  findWalkableGridPath,
  gridCellToWorld,
  lerpAngleShortest,
  sampleNavGridHeight,
  worldToGridCell,
  type GridCell,
  type RoomNavGrid,
} from "./roomNavGrid";

export { findNearestWalkableCell, findWalkableGridPath, lerpAngleShortest, type GridCell };

const DOG_MODEL_REL_PATH = "./models/golden-dog.glb";
const TARGET_DOG_HEIGHT = 1.16;

export type DogClipMode = "idle" | "look" | "sniff" | "walk" | "run" | "jump";

const CLIP_CANDIDATES: Record<DogClipMode, readonly string[]> = {
  idle: ["AnimalArmature|Idle", "Idle"],
  look: ["AnimalArmature|Idle_2", "Idle_2", "AnimalArmature|Idle", "Idle"],
  sniff: ["AnimalArmature|Idle_2_HeadLow", "Idle_2_HeadLow", "AnimalArmature|Eating", "Eating"],
  walk: ["AnimalArmature|Walk", "Walk"],
  run: ["AnimalArmature|Gallop", "Gallop", "AnimalArmature|Walk", "Walk"],
  jump: ["AnimalArmature|Jump_ToIdle", "Jump_ToIdle", "AnimalArmature|Gallop_Jump", "Gallop_Jump"],
};

export interface DogScreenAnchor {
  x: number;
  y: number;
  visible: boolean;
}

let cachedDogGlbPromise: Promise<ArrayBuffer> | null = null;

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
          reject(new Error(`Failed to load ${url} (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error(`Failed to load local dog model ${relPath}`));
      xhr.send();
    });
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  return res.arrayBuffer();
}

function loadDogGlbBuffer(): Promise<ArrayBuffer> {
  if (!cachedDogGlbPromise) {
    cachedDogGlbPromise = fetchLocalArrayBuffer(DOG_MODEL_REL_PATH).catch((err) => {
      cachedDogGlbPromise = null;
      throw err;
    });
  }
  return cachedDogGlbPromise;
}

/**
 * Picks the best matching animation clip name from a loaded GLB clip list for a dog state.
 */
export function resolveDogClipName(mode: DogClipMode, availableNames: readonly string[]): string | null {
  const nameSet = new Set(availableNames);
  for (const candidate of CLIP_CANDIDATES[mode]) {
    if (nameSet.has(candidate)) return candidate;
  }
  return availableNames[0] ?? null;
}

function createSoftShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 58);
  grad.addColorStop(0, "rgba(22, 14, 8, 0.44)");
  grad.addColorStop(0.55, "rgba(22, 14, 8, 0.2)");
  grad.addColorStop(1, "rgba(22, 14, 8, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRippleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.strokeStyle = "rgba(245, 178, 72, 0.92)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255, 240, 200, 0.55)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(64, 64, 34, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cozy red leather collar with a tiny golden bell mounted directly onto the 3D dog's `Neck2` bone.
 * Sized in unscaled Quaternius bone units (armature has 100x scale, so 0.004 ≈ 40cm scaled down).
 */
function createDogCollarProp(): THREE.Group {
  const collar = new THREE.Group();
  collar.name = "goldenDogCollar";

  const strapMat = new THREE.MeshStandardMaterial({
    color: "#d94b3d",
    roughness: 0.46,
    metalness: 0.08,
  });
  const bellMat = new THREE.MeshStandardMaterial({
    color: "#f6c445",
    roughness: 0.24,
    metalness: 0.75,
  });

  const band = new THREE.Mesh(new THREE.TorusGeometry(0.00325, 0.00052, 10, 24), strapMat);
  band.rotation.x = Math.PI / 2;
  collar.add(band);

  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.00095, 14, 12), bellMat);
  bell.position.set(0, -0.00095, 0.0035);
  collar.add(bell);
  collar.position.set(0, 0.0003, -0.0002);

  return collar;
}

/**
 * True 3D Rigged & Animated Golden Retriever companion ("小金毛可乐") living directly on the
 * wooden oak floor inside the Three.js 3D Isometric Study Room.
 * - Powered by CC0 Quaternius rigged GLB (`public/models/golden-dog.glb`) restyled with warm
 *   honey-gold Retriever fur, soft drooping ears, cozy red collar with gold bell, and smooth
 *   skeletal animations (`Walk`, `Gallop`, `Idle`, `Idle_2`, `Idle_2_HeadLow`, `Jump_ToIdle`)
 * - Automatically maps open floor planks via single-pass heightfield rasterization to avoid furniture
 * - Supports autonomous roaming with true 3D yaw steering, floor-click ripple summoning, and joyful
 *   click-to-pet hops with wagging tail
 */
export class DioramaDogController {
  private readonly group = new THREE.Group();
  private readonly dogPivot = new THREE.Group();
  private readonly hitTarget: THREE.Mesh;
  private readonly shadowMesh: THREE.Mesh;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly shadowMat: THREE.MeshBasicMaterial;
  private readonly rippleMesh: THREE.Mesh;
  private readonly rippleTex: THREE.CanvasTexture;
  private readonly rippleMat: THREE.MeshBasicMaterial;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private dogModel: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly clipActions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private activeClipMode: DogClipMode = "idle";
  private readonly furMaterials: Array<{ mat: THREE.MeshStandardMaterial; dayColor: THREE.Color; nightColor: THREE.Color }> = [];
  private headBone: THREE.Object3D | null = null;
  private earBones: Array<{ bone: THREE.Object3D; side: -1 | 1; segment: 1 | 2 }> = [];
  private tailBones: THREE.Object3D[] = [];
  private collarProp: THREE.Group | null = null;
  private nightMix = 0;
  private disposed = false;

  private navGrid!: RoomNavGrid;
  private gridCols = 34;
  private gridRows = 34;
  private gridMinX = -4;
  private gridMaxX = 4;
  private gridMinZ = -3;
  private gridMaxZ = 3;
  private walkableGrid: boolean[] = [];
  private walkableCells: GridCell[] = [];
  private cellHeights: Float32Array = new Float32Array(0);
  private floorY = -1.7;
  private petFaceWorldPos: THREE.Vector3 | null = null;

  private dogPos = new THREE.Vector3(0, -1.7, 0);
  private currentYaw = Math.PI * 0.72;
  private targetYaw = Math.PI * 0.72;
  private path: THREE.Vector3[] = [];
  private mode: "pause" | "walk" | "petted" = "pause";
  private isRunningToSummon = false;
  private pauseRemaining = 3.2;
  private pettedRemaining = 0;
  private elapsed = 0;

  private rippleAge = 1;
  private rippleDuration = 0.72;
  private readonly tmpVec = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();
  private readonly earQuat = new THREE.Quaternion();
  private readonly earEuler = new THREE.Euler(0, 0, 0, "XYZ");
  private readonly tailQuat = new THREE.Quaternion();
  private readonly tailEuler = new THREE.Euler(0, 0, 0, "XYZ");

  constructor(
    parentScene: THREE.Object3D,
    floorMeshes: THREE.Object3D[],
    roomWorldBounds: THREE.Box3,
  ) {
    this.group.name = "dioramaGoldenDog";
    this.dogPivot.name = "dioramaGoldenDogPivot";
    this.group.add(this.dogPivot);

    // 1. Lightweight invisible click/hover capsule aligned around the 3D Golden Retriever
    const hitGeo = new THREE.CylinderGeometry(0.56, 0.62, 1.32, 12);
    hitGeo.translate(0, 0.66, 0);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.disposables.push(hitGeo, hitMat);
    this.hitTarget = new THREE.Mesh(hitGeo, hitMat);
    this.hitTarget.userData.hotspotId = "dog";
    this.dogPivot.add(this.hitTarget);

    // 2. Soft paw contact shadow resting flat on the wooden oak floor (tracks dog's 3D heading)
    this.shadowTex = createSoftShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(0.98, 1.36);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.84,
    });
    this.disposables.push(this.shadowTex, shadowGeo, this.shadowMat);
    this.shadowMesh = new THREE.Mesh(shadowGeo, this.shadowMat);
    this.shadowMesh.renderOrder = 1;
    this.group.add(this.shadowMesh);

    // 3. Expanding golden 3D floor-click summon ripple
    this.rippleTex = createRippleTexture();
    const rippleGeo = new THREE.PlaneGeometry(1.15, 1.15);
    rippleGeo.rotateX(-Math.PI / 2);
    this.rippleMat = new THREE.MeshBasicMaterial({
      map: this.rippleTex,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    });
    this.disposables.push(this.rippleTex, rippleGeo, this.rippleMat);
    this.rippleMesh = new THREE.Mesh(rippleGeo, this.rippleMat);
    this.rippleMesh.visible = false;
    this.rippleMesh.renderOrder = 1;
    this.group.add(this.rippleMesh);

    // 4. Scan actual 3D room meshes via single-pass heightfield rasterizer to build exact floor grid
    this.buildWalkableFloorGrid(floorMeshes, roomWorldBounds);
    this.applyDogTransform(0);
    parentScene.add(this.group);

    // 5. Async-load the real CC0 rigged 3D Golden Retriever GLB (~831 KB, cached after first load)
    void this.loadDogModel();
  }

  private async loadDogModel(): Promise<void> {
    try {
      const buffer = await loadDogGlbBuffer();
      if (this.disposed) return;

      const loader = new GLTFLoader();
      const gltf = await new Promise<GLTF>((resolve, reject) => {
        loader.parse(buffer.slice(0), "", resolve, (err) =>
          reject(err instanceof Error ? err : new Error("3D 小金毛模型解析失败")),
        );
      });
      if (this.disposed) {
        this.disposeObjectTree(gltf.scene);
        return;
      }

      const model = gltf.scene;
      this.restyleGoldenRetrieverMaterials(model);

      // Compute exact unscaled bounding box to normalize height and plant all 4 paws squarely on floorY
      model.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawHeight = Math.max(0.001, rawBox.max.y - rawBox.min.y);
      const scale = TARGET_DOG_HEIGHT / rawHeight;
      model.scale.setScalar(scale);
      model.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(model);
      const center = scaledBox.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -scaledBox.min.y, -center.z);

      // Discover key bones for head speech-bubble anchor, soft floppy Retriever ears, collar, and tail wag
      model.traverse((obj) => {
        obj.frustumCulled = false;
        if (obj.name === "Head") {
          this.headBone = obj;
        } else if (obj.name === "Neck2") {
          const collar = createDogCollarProp();
          obj.add(collar);
          this.collarProp = collar;
        } else if (obj.name === "Ear1.L") {
          this.earBones.push({ bone: obj, side: -1, segment: 1 });
        } else if (obj.name === "Ear2.L") {
          this.earBones.push({ bone: obj, side: -1, segment: 2 });
        } else if (obj.name === "Ear1.R") {
          this.earBones.push({ bone: obj, side: 1, segment: 1 });
        } else if (obj.name === "Ear2.R") {
          this.earBones.push({ bone: obj, side: 1, segment: 2 });
        } else if (obj.name === "Tail1" || obj.name === "Tail2") {
          this.tailBones.push(obj);
        }
      });

      this.dogModel = model;
      this.dogPivot.add(model);

      // Bind skeletal AnimationMixer & register all clips
      const mixer = new THREE.AnimationMixer(model);
      this.mixer = mixer;
      for (const clip of gltf.animations) {
        const action = mixer.clipAction(clip);
        this.clipActions.set(clip.name, action);
      }

      this.setNightMix(this.nightMix);
      this.playClipMode(this.mode === "walk" ? (this.isRunningToSummon ? "run" : "walk") : "idle", true);
    } catch {
      // Fail gracefully without crashing the 3D Study Room if model loading is interrupted
    }
  }

  private restyleGoldenRetrieverMaterials(root: THREE.Object3D): void {
    const seen = new Set<THREE.Material>();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const nextMats = mats.map((orig) => {
        const std = orig as THREE.MeshStandardMaterial;
        if (seen.has(orig)) return orig;
        seen.add(orig);

        const name = orig.name || "";
        const mat = std.clone();
        mat.flatShading = false;

        if (name === "Main") {
          // Warm honey-golden Retriever coat
          const day = new THREE.Color("#e8b460");
          const night = new THREE.Color("#c6924a");
          mat.color.copy(day);
          mat.roughness = 0.84;
          mat.metalness = 0.0;
          mat.emissive.set("#2e1b08");
          mat.emissiveIntensity = 0.24;
          this.furMaterials.push({ mat, dayColor: day, nightColor: night });
        } else if (name === "Main_Light") {
          // Creamy butter belly, fluffy chest ruff, muzzle & paws
          const day = new THREE.Color("#fdf0d5");
          const night = new THREE.Color("#d8c8ae");
          mat.color.copy(day);
          mat.roughness = 0.86;
          mat.metalness = 0.0;
          mat.emissive.set("#2c2214");
          mat.emissiveIntensity = 0.2;
          this.furMaterials.push({ mat, dayColor: day, nightColor: night });
        } else if (name === "Black") {
          // Glossy wet puppy nose & paw pads
          mat.color.set("#241812");
          mat.roughness = 0.28;
          mat.metalness = 0.06;
        } else if (name === "Eyes_White") {
          mat.color.set("#fffdf8");
          mat.roughness = 0.22;
          mat.emissive.set("#3a352e");
          mat.emissiveIntensity = 0.2;
        } else if (name === "Eyes_Pupil" || name === "Eyes_Black") {
          mat.color.set("#21120a");
          mat.roughness = 0.12;
          mat.metalness = 0.1;
        }
        mat.needsUpdate = true;
        orig.dispose();
        return mat;
      });
      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0]!;
    });
  }

  private playClipMode(mode: DogClipMode, immediate = false): void {
    this.activeClipMode = mode;
    if (!this.mixer || this.clipActions.size === 0) return;

    const clipName = resolveDogClipName(mode, Array.from(this.clipActions.keys()));
    if (!clipName) return;
    const nextAction = this.clipActions.get(clipName);
    if (!nextAction) return;

    if (this.activeAction === nextAction && nextAction.isRunning()) {
      return;
    }

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);
    nextAction.setLoop(mode === "jump" ? THREE.LoopRepeat : THREE.LoopRepeat, Infinity);
    nextAction.timeScale = mode === "run" ? 1.18 : mode === "walk" ? 1.1 : mode === "jump" ? 1.15 : 0.92;
    nextAction.play();

    if (this.activeAction && this.activeAction !== nextAction && !immediate) {
      this.activeAction.crossFadeTo(nextAction, 0.24, true);
    } else if (this.activeAction && this.activeAction !== nextAction) {
      this.activeAction.stop();
    }
    this.activeAction = nextAction;
  }

  private buildWalkableFloorGrid(meshes: THREE.Object3D[], bounds: THREE.Box3): void {
    const shared = buildSharedRoomNavGrid(meshes, bounds);
    this.navGrid = shared;
    this.gridCols = shared.cols;
    this.gridRows = shared.rows;
    this.gridMinX = shared.minX;
    this.gridMaxX = shared.maxX;
    this.gridMinZ = shared.minZ;
    this.gridMaxZ = shared.maxZ;
    this.floorY = shared.floorY;
    this.walkableGrid = shared.dogWalkable;
    this.walkableCells = shared.dogWalkableCells;
    this.cellHeights = shared.cellHeights;
    this.dogPos.set(shared.spawnX, shared.spawnY, shared.spawnZ);
  }

  public getNavGrid(): RoomNavGrid {
    return this.navGrid;
  }

  public getWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.dogPos);
  }

  private sampleSurfaceY(x: number, z: number): number {
    return sampleNavGridHeight(this.navGrid, x, z);
  }

  private cellToWorld(col: number, row: number): { x: number; z: number } {
    return gridCellToWorld(this.navGrid, col, row);
  }

  private worldToCell(x: number, z: number): GridCell {
    return worldToGridCell(this.navGrid, x, z);
  }

  public getHitTarget(): THREE.Object3D {
    return this.hitTarget;
  }

  public getFloorY(): number {
    return this.floorY;
  }

  public isPointOnOpenFloor(worldPoint: THREE.Vector3): boolean {
    if (Math.abs(worldPoint.y - this.floorY) > 0.14) return false;
    if (
      worldPoint.x < this.gridMinX ||
      worldPoint.x > this.gridMaxX ||
      worldPoint.z < this.gridMinZ ||
      worldPoint.z > this.gridMaxZ
    ) {
      return false;
    }
    const cell = this.worldToCell(worldPoint.x, worldPoint.z);
    return Boolean(this.walkableGrid[cell.row * this.gridCols + cell.col]);
  }

  public summonToWorldPoint(worldPoint: THREE.Vector3): boolean {
    if (this.walkableCells.length === 0) return false;
    const startCell = this.worldToCell(this.dogPos.x, this.dogPos.z);
    const goalCell = findNearestWalkableCell(
      this.walkableGrid,
      this.gridCols,
      this.gridRows,
      this.worldToCell(worldPoint.x, worldPoint.z).col,
      this.worldToCell(worldPoint.x, worldPoint.z).row,
    );
    if (!goalCell) return false;

    const cells = findWalkableGridPath(
      this.walkableGrid,
      this.gridCols,
      this.gridRows,
      startCell,
      goalCell,
    );
    if (cells.length === 0) return false;

    this.path = cells.map((c) => {
      const pt = this.cellToWorld(c.col, c.row);
      return new THREE.Vector3(pt.x, this.floorY, pt.z);
    });
    const dest = this.path[this.path.length - 1]!;
    const totalDist = Math.hypot(dest.x - this.dogPos.x, dest.z - this.dogPos.z);
    this.isRunningToSummon = totalDist >= 2.2;
    this.mode = "walk";
    this.pettedRemaining = 0;
    this.playClipMode(this.isRunningToSummon ? "run" : "walk");

    // Trigger expanding golden 3D ripple ring right where the user clicked
    const destY = this.sampleSurfaceY(dest.x, dest.z);
    this.rippleMesh.position.set(dest.x, destY + 0.028, dest.z);
    this.rippleMesh.visible = true;
    this.rippleAge = 0;
    return true;
  }

  public pet(fromWorldPos?: THREE.Vector3): void {
    this.mode = "petted";
    this.path = [];
    this.isRunningToSummon = false;
    this.pettedRemaining = fromWorldPos ? 2.4 : 1.75;
    this.petFaceWorldPos = fromWorldPos ? fromWorldPos.clone() : null;
    this.playClipMode("jump");
  }

  public setNightMix(mix: number): void {
    this.nightMix = Math.max(0, Math.min(1, mix));
    for (const entry of this.furMaterials) {
      entry.mat.color.copy(entry.dayColor).lerp(entry.nightColor, this.nightMix);
      entry.mat.emissiveIntensity = THREE.MathUtils.lerp(0.24, 0.34, this.nightMix);
    }
    this.shadowMat.opacity = THREE.MathUtils.lerp(0.82, 0.52, this.nightMix);
  }

  public getHeadScreenAnchor(
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
  ): DogScreenAnchor {
    if (this.headBone) {
      this.headBone.getWorldPosition(this.tmpVec);
      this.tmpVec.y += 0.48;
    } else {
      this.tmpVec.set(this.dogPos.x, this.dogPos.y + 1.46, this.dogPos.z);
    }
    this.tmpVec.project(camera);
    const visible =
      this.tmpVec.z >= -1 &&
      this.tmpVec.z <= 1 &&
      this.tmpVec.x >= -1.05 &&
      this.tmpVec.x <= 1.05 &&
      this.tmpVec.y >= -1.05 &&
      this.tmpVec.y <= 1.05;
    return {
      x: (this.tmpVec.x * 0.5 + 0.5) * viewportWidth,
      y: (-this.tmpVec.y * 0.5 + 0.5) * viewportHeight,
      visible,
    };
  }

  private applyDogTransform(jumpArc: number): void {
    const surfaceY = this.sampleSurfaceY(this.dogPos.x, this.dogPos.z);
    this.dogPos.y = surfaceY;
    this.dogPivot.position.set(this.dogPos.x, surfaceY + 0.01 + jumpArc, this.dogPos.z);
    this.dogPivot.rotation.y = this.currentYaw;

    this.shadowMesh.position.set(this.dogPos.x, surfaceY + 0.014, this.dogPos.z);
    this.shadowMesh.rotation.y = this.currentYaw;
    const shadowScale = Math.max(0.68, 1 - jumpArc * 0.65);
    this.shadowMesh.scale.set(shadowScale, shadowScale, 1);
  }

  private pickAutonomousRoamTarget(): void {
    if (this.walkableCells.length < 2) return;
    const startCell = this.worldToCell(this.dogPos.x, this.dogPos.z);
    const distant = this.walkableCells.filter(
      (c) => Math.hypot(c.col - startCell.col, c.row - startCell.row) >= 4,
    );
    const pool = distant.length > 0 ? distant : this.walkableCells;
    const chosen = pool[Math.floor(Math.random() * pool.length)]!;
    const cells = findWalkableGridPath(
      this.walkableGrid,
      this.gridCols,
      this.gridRows,
      startCell,
      chosen,
    );
    if (cells.length === 0) return;
    this.path = cells.map((c) => {
      const pt = this.cellToWorld(c.col, c.row);
      return new THREE.Vector3(pt.x, this.floorY, pt.z);
    });
    this.isRunningToSummon = false;
    this.mode = "walk";
    this.playClipMode("walk");
  }

  public update(dt: number, camera: THREE.Camera): void {
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    this.elapsed += clampedDt;

    // 1. Update floor-click summon ripple animation
    if (this.rippleMesh.visible) {
      this.rippleAge += clampedDt;
      const t = Math.min(1, this.rippleAge / this.rippleDuration);
      const scale = 0.45 + t * 1.15;
      this.rippleMesh.scale.set(scale, scale, 1);
      this.rippleMat.opacity = (1 - t) * 0.82;
      if (t >= 1) {
        this.rippleMesh.visible = false;
      }
    }

    // 2. State machine: joyful petted hop / true 3D trotting & galloping / cozy idle pause
    let jumpArc = 0;
    if (this.mode === "petted") {
      this.pettedRemaining -= clampedDt;
      const lookTarget = this.petFaceWorldPos ?? camera.position;
      this.targetYaw = Math.atan2(
        lookTarget.x - this.dogPos.x,
        lookTarget.z - this.dogPos.z,
      );
      const phase = Math.max(0, 1 - this.pettedRemaining / 1.75);
      jumpArc = Math.abs(Math.sin(phase * Math.PI * 2)) * 0.14;
      if (this.pettedRemaining <= 0) {
        this.mode = "pause";
        this.petFaceWorldPos = null;
        this.pauseRemaining = 4.6 + Math.random() * 3.8;
        this.playClipMode("look");
      }
    } else if (this.mode === "walk" && this.path.length > 0) {
      const target = this.path[0]!;
      this.moveDir.subVectors(target, this.dogPos);
      this.moveDir.y = 0;
      const dist = this.moveDir.length();
      const speed = this.isRunningToSummon ? 2.35 : 1.48;
      if (dist <= speed * clampedDt + 0.04) {
        this.dogPos.x = target.x;
        this.dogPos.z = target.z;
        this.path.shift();
        if (this.path.length === 0) {
          this.mode = "pause";
          this.isRunningToSummon = false;
          this.pauseRemaining = 5.2 + Math.random() * 5.2;
          const r = Math.random();
          this.playClipMode(r < 0.35 ? "look" : r < 0.62 ? "sniff" : "idle");
        }
      } else {
        this.moveDir.normalize();
        this.dogPos.x += this.moveDir.x * speed * clampedDt;
        this.dogPos.z += this.moveDir.z * speed * clampedDt;
        // True 3D heading toward movement vector (model faces +Z)
        this.targetYaw = Math.atan2(this.moveDir.x, this.moveDir.z);
        this.playClipMode(this.isRunningToSummon ? "run" : "walk");
      }
    } else {
      this.pauseRemaining -= clampedDt;
      if (this.pauseRemaining <= 0) {
        this.pickAutonomousRoamTarget();
      }
    }

    // Smooth shortest-angle 3D body turning
    const turnAlpha = 1 - Math.exp(-(this.mode === "petted" ? 9.0 : 8.5) * clampedDt);
    this.currentYaw = lerpAngleShortest(this.currentYaw, this.targetYaw, turnAlpha);

    // 3. Advance skeletal GLB animations
    if (this.mixer) {
      this.mixer.update(clampedDt);
      this.applyGoldenRetrieverBoneOverlays();
    }

    this.applyDogTransform(jumpArc);
  }

  /**
   * Adds soft Golden Retriever drooping ear posture + joyful tail wagging cleanly on top of
   * the skeletal animation mixer each frame.
   */
  private applyGoldenRetrieverBoneOverlays(): void {
    const t = this.elapsed;
    const isMoving = this.mode === "walk";
    const isPetted = this.mode === "petted";
    const earBounce = isPetted
      ? Math.sin(t * 14) * 0.12
      : isMoving
        ? Math.sin(t * 9.5) * 0.08
        : Math.sin(t * 2.1) * 0.025;

    for (const { bone, side, segment } of this.earBones) {
      // Gently fold upright ears outward & downward into plush floppy Golden Retriever ears
      const foldZ = side * (segment === 1 ? -0.62 : -0.45);
      const foldX = segment === 1 ? 0.36 + earBounce : 0.24 + earBounce * 0.7;
      this.earEuler.set(foldX, 0, foldZ, "XYZ");
      this.earQuat.setFromEuler(this.earEuler);
      bone.quaternion.multiply(this.earQuat);
    }

    // Lively happy Golden Retriever tail wag (calm sweep when idle, enthusiastic wag when petted/running)
    const wagFreq = isPetted ? 16.5 : isMoving ? 10.5 : 5.2;
    const wagAmp = isPetted ? 0.36 : isMoving ? 0.2 : 0.12;
    const wagAngle = Math.sin(t * wagFreq) * wagAmp;
    for (let i = 0; i < this.tailBones.length; i++) {
      const bone = this.tailBones[i]!;
      this.tailEuler.set(0, 0, wagAngle * (i === 0 ? 1 : 0.75), "XYZ");
      this.tailQuat.setFromEuler(this.tailEuler);
      bone.quaternion.multiply(this.tailQuat);
    }
  }

  private disposeObjectTree(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.clipActions.clear();
    this.activeAction = null;
    this.furMaterials.length = 0;
    this.earBones.length = 0;
    this.tailBones.length = 0;
    this.headBone = null;

    if (this.collarProp) {
      this.collarProp.removeFromParent();
      this.disposeObjectTree(this.collarProp);
      this.collarProp = null;
    }
    if (this.dogModel) {
      this.dogModel.removeFromParent();
      this.disposeObjectTree(this.dogModel);
      this.dogModel = null;
    }

    this.group.removeFromParent();
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
  }
}
