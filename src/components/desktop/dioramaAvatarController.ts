import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from "@pixiv/three-vrm";
import type { DioramaNeonConfig } from "./neonDioramaScene";
import {
  computeSeatedChairPlacement,
  computeStandingFloorOffset,
  getStudyAvatarPreset,
  loadCustomVrmBinary,
  mapCanonicalVrmEuler,
  resolveActiveAvatarPose,
  type StudyAvatarActivePose,
  type StudyAvatarActivityContext,
  type StudyAvatarConfig,
  type StudyAvatarExpressionMood,
  type StudyAvatarLocomotionMode,
} from "./studyAvatarModel";
import {
  findNearestWalkableCell,
  findWalkableGridPath,
  gridCellToWorld,
  isWorldPointWalkable,
  lerpAngleShortest,
  sampleNavGridHeight,
  stepWithWallSlide,
  worldToGridCell,
  type RoomNavGrid,
} from "./roomNavGrid";
import { getStudyRoomSpot, type StudyRoomSpotId } from "./studyRoomSpots";
import {
  advancePurePursuitPath,
  computeDualSidedFloorCorrection,
  computeTurnAlignedVelocityStep,
  loadSharedVrmLocomotionBundle,
  samplePurePursuitLookahead,
  VrmLocomotionMixer,
  type VrmLocomotionAssetBundle,
} from "./vrmLocomotion";

export interface AvatarRuntimeState {
  locomotionMode: StudyAvatarLocomotionMode;
  activeSpot: StudyRoomSpotId | null;
  isWalking: boolean;
  localX: number;
  localY: number;
  localZ: number;
  yaw: number;
}

export interface AvatarScreenAnchor {
  x: number;
  y: number;
  visible: boolean;
}

export interface AvatarLoadStatus {
  loading: boolean;
  error?: string;
}

type BoneEulerMap = Partial<Record<VRMHumanBoneName, [number, number, number]>>;

// Session cache for built-in VRM binaries so switching presets / revisiting room is instantaneous.
const presetBufferCache = new Map<string, Promise<ArrayBuffer>>();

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
  let pending = presetBufferCache.get(assetPath);
  if (!pending) {
    pending = fetchLocalArrayBuffer(assetPath).catch((err) => {
      presetBufferCache.delete(assetPath);
      throw err;
    });
    presetBufferCache.set(assetPath, pending);
  }
  return pending;
}

function createBookPageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 340;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#faf3e3";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle paper vignette along inner spine
  const grad = ctx.createLinearGradient(0, 0, 36, 0);
  grad.addColorStop(0, "rgba(120, 95, 68, 0.22)");
  grad.addColorStop(1, "rgba(120, 95, 68, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 36, canvas.height);

  // Delicate mock typography lines
  ctx.fillStyle = "rgba(82, 68, 54, 0.52)";
  ctx.fillRect(34, 34, 92, 6);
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

function createOpenBookProp(pageTexture: THREE.Texture): {
  group: THREE.Group;
  turningLeaf: THREE.Group;
  coverMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  group.name = "studyAvatarOpenBook";

  const coverMat = new THREE.MeshStandardMaterial({
    color: "#3f5f8a",
    roughness: 0.72,
    metalness: 0.06,
  });
  const pageMat = new THREE.MeshStandardMaterial({
    map: pageTexture,
    color: "#fffbf2",
    roughness: 0.9,
    metalness: 0,
  });
  const spineMat = new THREE.MeshStandardMaterial({
    color: "#2c4466",
    roughness: 0.68,
    metalness: 0.08,
  });

  // Spine
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.022, 0.38), spineMat);
  spine.position.set(0, -0.008, 0);
  group.add(spine);

  // Left & right slightly opened book halves (angle ~18 deg UPWARD into a natural V-cradle facing the reader)
  const halfAngle = 0.32;
  const makeSide = (dir: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.rotation.z = dir * halfAngle;

    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.016, 0.39), coverMat);
    cover.position.set(dir * 0.145, -0.006, 0);
    pivot.add(cover);

    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.026, 0.362), pageMat);
    pages.position.set(dir * 0.135, 0.014, 0);
    pivot.add(pages);

    return pivot;
  };

  group.add(makeSide(-1));
  group.add(makeSide(1));

  // Ribbon bookmark
  const ribbon = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.004, 0.43),
    new THREE.MeshStandardMaterial({ color: "#e06c58", roughness: 0.75 }),
  );
  ribbon.position.set(0.01, 0.02, 0.03);
  group.add(ribbon);

  // Animated single turning page leaf pivoted at the spine
  const turningLeaf = new THREE.Group();
  turningLeaf.position.set(0, 0.029, 0);
  const leafMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.248, 0.0035, 0.354),
    pageMat,
  );
  leafMesh.position.set(-0.124, 0, 0);
  turningLeaf.add(leafMesh);
  turningLeaf.visible = false;
  group.add(turningLeaf);

  return { group, turningLeaf, coverMat };
}

/**
 * Hollow ceramic coffee mug sized in unscaled VRM meter units (~8.6cm tall, 7.2cm wide)
 * designed to mount directly onto the avatar's `rightHand` bone with zero clipping.
 */
function createCoffeeMugProp(): THREE.Group {
  const group = new THREE.Group();
  group.name = "studyAvatarCoffeeMug";

  const ceramicMat = new THREE.MeshStandardMaterial({
    color: "#f6efe4",
    roughness: 0.34,
    metalness: 0.04,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: "#d98856",
    roughness: 0.42,
    metalness: 0.06,
  });
  const coffeeMat = new THREE.MeshStandardMaterial({
    color: "#3e2212",
    roughness: 0.16,
    metalness: 0.08,
  });

  // Hollow mug profile via LatheGeometry (outer wall -> rounded rim -> inner wall -> inner floor)
  const profile = [
    new THREE.Vector2(0.0, -0.043),
    new THREE.Vector2(0.032, -0.043),
    new THREE.Vector2(0.036, -0.038),
    new THREE.Vector2(0.037, 0.04),
    new THREE.Vector2(0.035, 0.043),
    new THREE.Vector2(0.032, 0.04),
    new THREE.Vector2(0.031, -0.034),
    new THREE.Vector2(0.0, -0.034),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 24), ceramicMat);
  group.add(body);

  // Subtle warm terracotta decorative band around mid-body
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0375, 0.0372, 0.015, 24, 1, true),
    bandMat,
  );
  band.position.y = -0.004;
  group.add(band);

  // Recessed glossy dark coffee surface inside the mug
  const liquid = new THREE.Mesh(new THREE.CircleGeometry(0.0315, 22), coffeeMat);
  liquid.rotation.x = -Math.PI / 2;
  liquid.position.y = 0.028;
  group.add(liquid);

  // Curved C-shaped handle on the -X side (where the curled right fingers grip)
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.023, 0.0055, 10, 20, Math.PI * 1.18),
    ceramicMat,
  );
  handle.position.set(-0.035, 0.002, 0);
  handle.rotation.z = Math.PI * 0.42;
  group.add(handle);

  return group;
}

function createHeadphonesAccessory(): THREE.Group {
  const group = new THREE.Group();
  group.name = "studyAvatarHeadphones";

  const bandMat = new THREE.MeshStandardMaterial({
    color: "#2b3242",
    roughness: 0.48,
    metalness: 0.25,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: "#e6a256",
    roughness: 0.36,
    metalness: 0.55,
  });
  const padMat = new THREE.MeshStandardMaterial({
    color: "#1f2430",
    roughness: 0.82,
    metalness: 0.04,
  });

  // Top headband arch (sized cleanly outside stylized anime hair volume)
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.013, 12, 30, Math.PI), bandMat);
  arch.position.set(0, 0.024, 0);
  group.add(arch);

  const makeCup = (side: -1 | 1) => {
    const cup = new THREE.Group();
    cup.position.set(side * 0.132, 0.008, 0);

    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.04, 0.034, 20), bandMat);
    shell.rotation.z = Math.PI / 2;
    cup.add(shell);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.038, 18), accentMat);
    rim.rotation.z = Math.PI / 2;
    cup.add(rim);

    const cushion = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.014, 10, 20), padMat);
    cushion.rotation.y = Math.PI / 2;
    cushion.position.x = -side * 0.017;
    cup.add(cushion);

    return cup;
  };

  group.add(makeCup(-1));
  group.add(makeCup(1));

  return group;
}

function createGlassesAccessory(): THREE.Group {
  const group = new THREE.Group();
  group.name = "studyAvatarGlasses";

  const frameMat = new THREE.MeshStandardMaterial({
    color: "#d4a44c",
    roughness: 0.24,
    metalness: 0.78,
  });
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
    const ring = new THREE.Mesh(new THREE.TorusGeometry(lensRadius, 0.003, 10, 24), frameMat);
    ring.position.set(side * lensSpacing, 0, 0);
    group.add(ring);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(lensRadius - 0.0012, 20), lensMat);
    lens.position.set(side * lensSpacing, 0, 0);
    group.add(lens);

    // Temple arm extending back along -Z
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.003, 0.118), frameMat);
    arm.position.set(side * (lensSpacing + lensRadius), 0.003, -0.058);
    group.add(arm);
  }

  // Nose bridge
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.0032, 0.0032), frameMat);
  bridge.position.set(0, 0.004, 0);
  group.add(bridge);

  return group;
}

// Canonical seated poses authored in VRM 1.0 coordinates (`+Z` forward, `+X` left, `+Y` up)
// using `YXZ` Euler order (`Rz` applied first, then `Rx`, then `Ry`).
const BASE_SEATED_LOWER_BODY: BoneEulerMap = {
  // Thighs rest horizontally along the seat cushion top (slightly lifted by ~2 deg to stay flush on cushion)
  leftUpperLeg: [-1.54, 0.08, 0.02],
  rightUpperLeg: [-1.54, -0.08, -0.02],
  // Shins hang cleanly past the front cushion edge, angled slightly forward (~11 deg) above the oak floor
  leftLowerLeg: [1.34, 0, 0],
  rightLowerLeg: [1.34, 0, 0],
  // Relaxed flat shoe angle parallel to the floor
  leftFoot: [0.18, 0, 0],
  rightFoot: [0.18, 0, 0],
};

const POSE_TARGETS: Record<StudyAvatarActivePose, BoneEulerMap> = {
  reading: {
    ...BASE_SEATED_LOWER_BODY,
    // Analytically solved 50/50 split forearm supination across all 4 VRMs (female & male proportions):
    // elbows stay tucked well inside chair armrests (|X|<=0.32, armC>=0.17) & clear of the desk (deskC>=0.26),
    // and both palms face flat UP-BACK ([0, +0.73, -0.68]) directly matching the open hardcover book back cover!
    spine: [-0.06, 0, 0],
    chest: [-0.04, 0, 0],
    neck: [0.18, 0, 0],
    head: [0.24, 0, 0],
    leftShoulder: [0, 0, -0.02],
    rightShoulder: [0, 0, 0.02],
    leftUpperArm: [-0.36, -0.14, -1.32],
    rightUpperArm: [-0.36, 0.14, 1.32],
    leftLowerArm: [-0.78, -2.12, 0],
    rightLowerArm: [-0.78, 2.12, 0],
    leftHand: [-0.88, 0.12, 0.18],
    rightHand: [-0.88, -0.12, -0.18],
    // Gentle flat cradling curl strictly underneath the blue hardcover back cover (0mm page penetration)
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
  },
  typing: {
    ...BASE_SEATED_LOWER_BODY,
    // Analytically solved 50/50 split forearm pronation against exact raycasted room geometry:
    // wooden tabletop Y=1.164 (front edge Z=0.782), mechanical keyboard keycaps Y=1.22 (Z=1.07..1.48).
    // Elbows clear the wooden lip (Y≈1.22, deskC>=0.063), palms face 98% flat DOWN directly over home-row keys!
    spine: [0.06, 0, 0],
    chest: [0.06, 0, 0],
    neck: [0.04, 0, 0],
    head: [0.1, 0, 0],
    leftShoulder: [0, -0.06, 0.02],
    rightShoulder: [0, 0.06, -0.02],
    leftUpperArm: [-1.22, -0.22, -1.08],
    rightUpperArm: [-1.22, 0.22, 1.08],
    leftLowerArm: [0.78, -0.66, -0.14],
    rightLowerArm: [0.78, 0.66, 0.14],
    leftHand: [0.78, 0, -0.04],
    rightHand: [0.78, 0, 0.04],
    // Natural arched touch-typing finger curl hovering 1-2cm right over the keycaps
    leftIndexProximal: [0, 0, -0.36],
    leftIndexIntermediate: [0, 0, -0.34],
    leftMiddleProximal: [0, 0, -0.4],
    leftMiddleIntermediate: [0, 0, -0.34],
    leftRingProximal: [0, 0, -0.42],
    leftLittleProximal: [0, 0, -0.38],
    rightIndexProximal: [0, 0, 0.36],
    rightIndexIntermediate: [0, 0, 0.34],
    rightMiddleProximal: [0, 0, 0.4],
    rightMiddleIntermediate: [0, 0, 0.34],
    rightRingProximal: [0, 0, 0.42],
    rightLittleProximal: [0, 0, 0.38],
  },
  music: {
    ...BASE_SEATED_LOWER_BODY,
    // Relaxed lap-resting pose: elbows comfortably inside armrests (armC>=0.19),
    // palms flat down resting atop thighs (Y=0.73..0.80), well behind both wooden desk & white drawer!
    spine: [-0.06, 0, 0],
    chest: [-0.05, 0, 0],
    neck: [0.03, 0.04, 0],
    head: [0.04, 0.06, 0.05],
    leftShoulder: [0, 0, -0.04],
    rightShoulder: [0, 0, 0.04],
    leftUpperArm: [0.28, -0.18, -1.44],
    rightUpperArm: [0.28, 0.18, 1.44],
    leftLowerArm: [0.78, -1.36, -0.02],
    rightLowerArm: [0.78, 1.36, 0.02],
    leftHand: [0.78, 0, 0.12],
    rightHand: [0.78, 0, -0.12],
    leftIndexProximal: [0, 0, -0.14],
    leftMiddleProximal: [0, 0, -0.18],
    leftRingProximal: [0, 0, -0.22],
    leftLittleProximal: [0, 0, -0.24],
    rightIndexProximal: [0, 0, 0.14],
    rightMiddleProximal: [0, 0, 0.18],
    rightRingProximal: [0, 0, 0.22],
    rightLittleProximal: [0, 0, 0.24],
  },
  relax: {
    ...BASE_SEATED_LOWER_BODY,
    // Left arm rests naturally on lap; right arm holds the hollow ceramic mug cleanly in front of chest
    // (wr Y=1.32..1.36, mug bottom Y>=1.24, deskC>=0.18, armC>=0.19) with palm facing inward & thumb up!
    spine: [-0.08, 0.04, 0],
    chest: [-0.06, 0.05, 0],
    neck: [-0.02, 0.12, 0.03],
    head: [-0.02, 0.14, 0.05],
    leftShoulder: [0, 0, -0.04],
    rightShoulder: [0, 0, 0.02],
    leftUpperArm: [0.28, -0.18, -1.44],
    rightUpperArm: [-0.36, 0.16, 1.34],
    leftLowerArm: [0.78, -1.36, -0.02],
    rightLowerArm: [0, 1.88, 0],
    leftHand: [0.78, 0, 0.12],
    rightHand: [0, -0.65, 0],
    leftIndexProximal: [0, 0, -0.14],
    leftMiddleProximal: [0, 0, -0.18],
    leftRingProximal: [0, 0, -0.22],
    leftLittleProximal: [0, 0, -0.24],
    rightThumbMetacarpal: [0, -0.45, 0.25],
    rightThumbProximal: [0, -0.55, 0.2],
    rightThumbDistal: [0, -0.45, 0],
    rightIndexProximal: [0, 0, 0.92],
    rightIndexIntermediate: [0, 0, 0.86],
    rightMiddleProximal: [0, 0, 0.96],
    rightMiddleIntermediate: [0, 0, 0.88],
    rightRingProximal: [0, 0, 0.96],
    rightLittleProximal: [0, 0, 0.9],
  },
};

const STANDING_IDLE_POSE: BoneEulerMap = {
  spine: [0.01, 0, 0],
  chest: [-0.01, 0, 0],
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
  leftRingProximal: [0, 0, -0.25],
  leftLittleProximal: [0, 0, -0.28],
  rightIndexProximal: [0, 0, 0.18],
  rightMiddleProximal: [0, 0, 0.22],
  rightRingProximal: [0, 0, 0.25],
  rightLittleProximal: [0, 0, 0.28],
  leftUpperLeg: [0, 0.04, -0.02],
  rightUpperLeg: [0, -0.04, 0.02],
  leftLowerLeg: [0.04, 0, 0],
  rightLowerLeg: [0.04, 0, 0],
  leftFoot: [-0.02, 0, 0],
  rightFoot: [-0.02, 0, 0],
};

const SEATED_BEANBAG_POSE: BoneEulerMap = {
  spine: [-0.22, 0, 0],
  chest: [-0.14, 0, 0],
  neck: [0.16, 0, 0],
  head: [0.16, 0.04, 0.03],
  leftShoulder: [0, 0, -0.04],
  rightShoulder: [0, 0, 0.04],
  leftUpperArm: [0.06, -0.08, -1.2],
  rightUpperArm: [0.06, 0.08, 1.2],
  leftLowerArm: [0.18, -0.42, 0.06],
  rightLowerArm: [0.18, 0.42, -0.06],
  leftHand: [0.06, -0.08, -0.14],
  rightHand: [0.06, 0.08, 0.14],
  leftIndexProximal: [0, 0, -0.18],
  leftMiddleProximal: [0, 0, -0.22],
  rightIndexProximal: [0, 0, 0.18],
  rightMiddleProximal: [0, 0, 0.22],
  // Low floor-beanbag posture: thighs rise naturally out of the deep cushion bowl,
  // knees bend smoothly clear of the beanbag rim, and soles rest flat on the oak floor (-2.04 + 1.50 + 0.54 = 0).
  leftUpperLeg: [-2.04, 0.14, -0.04],
  rightUpperLeg: [-2.04, -0.14, 0.04],
  leftLowerLeg: [1.5, 0, 0],
  rightLowerLeg: [1.5, 0, 0],
  leftFoot: [0.54, 0, 0],
  rightFoot: [0.54, 0, 0],
};

const SEATED_BED_POSE: BoneEulerMap = {
  spine: [-0.02, 0, 0],
  chest: [0.02, 0, 0],
  neck: [0.04, 0.06, 0],
  head: [0.04, 0.08, 0.03],
  leftShoulder: [0, 0, -0.04],
  rightShoulder: [0, 0, 0.04],
  leftUpperArm: [0.06, -0.08, -1.18],
  rightUpperArm: [0.06, 0.08, 1.18],
  leftLowerArm: [0.12, -0.32, 0.08],
  rightLowerArm: [0.12, 0.32, -0.08],
  leftHand: [0.06, 0, 0.42],
  rightHand: [0.06, 0, -0.42],
  leftIndexProximal: [0, 0, -0.14],
  leftMiddleProximal: [0, 0, -0.18],
  rightIndexProximal: [0, 0, 0.14],
  rightMiddleProximal: [0, 0, 0.18],
  leftUpperLeg: [-1.56, 0.08, -0.02],
  rightUpperLeg: [-1.56, -0.08, 0.02],
  leftLowerLeg: [1.42, 0, 0],
  rightLowerLeg: [1.42, 0, 0],
  leftFoot: [0.16, 0, 0],
  rightFoot: [0.16, 0, 0],
};

const SEATED_FLOOR_CHESS_POSE: BoneEulerMap = {
  spine: [0.1, 0, 0],
  chest: [0.06, 0, 0],
  neck: [0.1, 0, 0],
  head: [0.16, 0, 0],
  leftShoulder: [0, 0, -0.04],
  rightShoulder: [0, 0, 0.04],
  // Natural chess-thinking pose: left hand rests calmly on lap while right hand hovers
  // palm-down right above the near white tabletop rim (Y>=1.20 vs 1.075, clear of all chess pieces).
  leftUpperArm: [-0.08, -0.14, -1.28],
  rightUpperArm: [-0.25, 0.25, 1.19],
  leftLowerArm: [0.16, -0.72, 0.08],
  rightLowerArm: [0.6, 1.52, 0],
  leftHand: [0.08, 0, 0.08],
  rightHand: [0.55, 0, -0.15],
  leftIndexProximal: [0, 0, -0.18],
  leftMiddleProximal: [0, 0, -0.22],
  rightIndexProximal: [0, 0, 0.28],
  rightMiddleProximal: [0, 0, 0.3],
  rightRingProximal: [0, 0, 0.32],
  rightLittleProximal: [0, 0, 0.34],
  // Neat Seiza (kneeling at low Japanese chess table): thighs angle gently forward-down so skirts
  // drape naturally without stretching, knees & insteps rest flush on the oak floor, clear of table.
  leftUpperLeg: [-0.78, 0.08, -0.02],
  rightUpperLeg: [-0.78, -0.08, 0.02],
  leftLowerLeg: [2.32, 0, 0],
  rightLowerLeg: [2.32, 0, 0],
  leftFoot: [0.88, 0, 0],
  rightFoot: [0.88, 0, 0],
};

const STANDING_INSPECT_POSE: BoneEulerMap = {
  ...STANDING_IDLE_POSE,
  spine: [0.02, 0, 0],
  chest: [0.02, -0.04, 0],
  neck: [-0.06, 0, 0],
  head: [-0.08, 0.06, 0.04],
  rightUpperArm: [-0.36, 0.22, 1.28],
  rightLowerArm: [-0.2, 2.05, 0],
  rightHand: [-0.3, -0.18, -0.14],
};

const CROUCHING_PET_DOG_POSE: BoneEulerMap = {
  spine: [0.34, 0, 0],
  chest: [0.22, 0, 0],
  neck: [0.14, 0, 0],
  head: [0.2, 0, 0.04],
  leftShoulder: [0, 0, -0.04],
  rightShoulder: [0, 0, 0.04],
  leftUpperArm: [-0.1, -0.1, -1.26],
  rightUpperArm: [-0.78, 0.12, 1.24],
  leftLowerArm: [0.15, -0.55, 0.08],
  rightLowerArm: [0.25, 0.45, -0.06],
  leftHand: [0.06, 0, 0.06],
  rightHand: [0.1, 0, -0.15],
  leftIndexProximal: [0, 0, -0.18],
  leftMiddleProximal: [0, 0, -0.22],
  rightIndexProximal: [0, 0, 0.16],
  rightMiddleProximal: [0, 0, 0.18],
  leftUpperLeg: [-1.05, 0.14, -0.04],
  rightUpperLeg: [-1.05, -0.14, 0.04],
  leftLowerLeg: [1.75, 0, 0],
  rightLowerLeg: [1.75, 0, 0],
  leftFoot: [-0.7, 0, 0],
  rightFoot: [-0.7, 0, 0],
};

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
  "leftIndexIntermediate",
  "leftMiddleProximal",
  "leftMiddleIntermediate",
  "leftRingProximal",
  "leftLittleProximal",
  "rightThumbMetacarpal",
  "rightThumbProximal",
  "rightThumbDistal",
  "rightIndexProximal",
  "rightIndexIntermediate",
  "rightMiddleProximal",
  "rightMiddleIntermediate",
  "rightRingProximal",
  "rightLittleProximal",
  "leftUpperLeg",
  "rightUpperLeg",
  "leftLowerLeg",
  "rightLowerLeg",
  "leftFoot",
  "rightFoot",
];

/**
 * Seated 3D VRM companion living directly on the Study Room's desk chair (`chairTopMesh`).
 * - Supports both VRM 0.x (bundled CC0 Vita & Shibu) and VRM 1.0 (any custom user `.vrm` import)
 * - Auto-calibrates scale and seat alignment from humanoid bones
 * - Runs smooth procedural reading / typing / music / relax poses, blinking, page-turning,
 *   3D accessories (headphones, round glasses, open hardcover book, mug), and click-to-wave greeting
 * - Uses a dedicated 3-point light rig synced to Day/Night & Neon RGB config (leaving the baked room untouched)
 */
export class DioramaAvatarController {
  private readonly mountGroup = new THREE.Group();
  private readonly avatarWrapper = new THREE.Group();
  private readonly hitTarget: THREE.Mesh;
  private readonly pageTexture: THREE.CanvasTexture;
  private readonly openBook: ReturnType<typeof createOpenBookProp>;
  private readonly coffeeMug: THREE.Group;
  private readonly headphones: THREE.Group;
  private readonly glasses: THREE.Group;

  // Dedicated 3-point avatar lighting rig (only affects PBR / MToon materials, never baked room shaders)
  private readonly lightGroup = new THREE.Group();
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly neonFillLight: THREE.PointLight;
  private readonly deskWarmLight: THREE.PointLight;

  private readonly daySkyColor = new THREE.Color("#fff7ec");
  private readonly dayGroundColor = new THREE.Color("#d5b394");
  private readonly nightSkyColor = new THREE.Color("#697ec2");
  private readonly nightGroundColor = new THREE.Color("#262139");
  private readonly dayKeyColor = new THREE.Color("#fff4e0");
  private readonly nightKeyColor = new THREE.Color("#ffcf9e");

  private vrm: VRM | null = null;
  private locomotionMixer: VrmLocomotionMixer | null = null;
  private locomotionFloorOffsetY = 0;
  private isVrm0 = true;
  private vrmScale = 2.02;
  private seatHipZ = 0.22;
  private headLocalY = 1.9;
  private soleMinY = 0;
  private unscaledHipsPos = new THREE.Vector3(0, 0.98, 0);
  private chairSeatedOffset = new THREE.Vector3(0, 0, 0);
  private loadedKey: string | null = null;
  private loadSeq = 0;
  private disposed = false;
  private hiddenForStationFocus = false;

  // Room-space roaming, multi-furniture posture & live expression state
  private readonly chairAnchorPos = new THREE.Vector3();
  private readonly mountLocalPos = new THREE.Vector3();
  private readonly targetVrmOffset = new THREE.Vector3();
  private parentRoomRoot: THREE.Group;
  private navGrid: RoomNavGrid | null = null;
  private locomotionMode: StudyAvatarLocomotionMode = "seated_chair";
  private activeSpot: StudyRoomSpotId | null = "chair";
  private pendingSpotArrival: StudyRoomSpotId | null = null;
  private onSpotArrivedCallback: ((spot: StudyRoomSpotId) => void) | null = null;
  private currentYaw = 0;
  private targetYaw = 0;
  private walkPath: THREE.Vector3[] = [];
  private walkPhase = 0;
  private velX = 0;
  private velZ = 0;
  private currentMoveSpeed = 0;
  private keyboardHandledThisFrame = false;
  private petDogTimer = 0;
  private expressionMood: StudyAvatarExpressionMood = "neutral";
  private expressionMoodTimer = 0;
  private readonly walkRippleMesh: THREE.Mesh;
  private readonly walkRippleTex: THREE.CanvasTexture;
  private readonly walkRippleMat: THREE.MeshBasicMaterial;
  private walkRippleAge = 1;
  private readonly walkRippleDuration = 0.65;

  private config: StudyAvatarConfig;
  private activity: StudyAvatarActivityContext;
  private onLoadStatus?: (status: AvatarLoadStatus) => void;

  private elapsed = 0;
  private waveTimer = 0;
  private blinkTimer = 2.8;
  private blinkProgress = -1;
  private pageTurnTimer = 4.5;
  private pageTurnProgress = -1;
  private nightMix = 0;

  private readonly tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpQuat2 = new THREE.Quaternion();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();
  private readonly tmpVec3 = new THREE.Vector3();
  private readonly tmpVec4 = new THREE.Vector3();
  private leftHandRaw: THREE.Object3D | null = null;
  private rightHandRaw: THREE.Object3D | null = null;
  private leftPalmRaw: THREE.Object3D | null = null;
  private rightPalmRaw: THREE.Object3D | null = null;
  private leftFootRaw: THREE.Object3D | null = null;
  private rightFootRaw: THREE.Object3D | null = null;
  private leftToesRaw: THREE.Object3D | null = null;
  private rightToesRaw: THREE.Object3D | null = null;
  private leftKneeRaw: THREE.Object3D | null = null;
  private rightKneeRaw: THREE.Object3D | null = null;
  private leftFootSoleLocalPts: THREE.Vector3[] = [];
  private rightFootSoleLocalPts: THREE.Vector3[] = [];
  private leftToeSoleLocalPt: THREE.Vector3 | null = null;
  private rightToeSoleLocalPt: THREE.Vector3 | null = null;
  private crouchGroundOffsetY = -0.44;
  private readonly tmpFootPos = new THREE.Vector3();

  constructor(
    parentRoomRoot: THREE.Group,
    chairAnchorPos: THREE.Vector3,
    initialConfig: StudyAvatarConfig,
    initialActivity: StudyAvatarActivityContext,
    initialNightMix: number,
    initialNeon: DioramaNeonConfig,
    onLoadStatus?: (status: AvatarLoadStatus) => void,
  ) {
    this.config = {
      ...initialConfig,
      accessories: { ...initialConfig.accessories },
    };
    this.activity = { ...initialActivity };
    this.nightMix = initialNightMix;
    this.onLoadStatus = onLoadStatus;

    this.parentRoomRoot = parentRoomRoot;
    this.chairAnchorPos.copy(chairAnchorPos);
    this.mountLocalPos.copy(chairAnchorPos);
    this.mountGroup.name = "studyAvatarMount";
    this.mountGroup.position.copy(chairAnchorPos);
    parentRoomRoot.add(this.mountGroup);

    // Subtle glowing floor ring shown when clicking the oak floor to walk the avatar there
    const rippleCanvas = document.createElement("canvas");
    rippleCanvas.width = 128;
    rippleCanvas.height = 128;
    const rctx = rippleCanvas.getContext("2d")!;
    rctx.strokeStyle = "rgba(96, 165, 250, 0.92)";
    rctx.lineWidth = 6;
    rctx.beginPath();
    rctx.arc(64, 64, 48, 0, Math.PI * 2);
    rctx.stroke();
    rctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
    rctx.lineWidth = 2.5;
    rctx.beginPath();
    rctx.arc(64, 64, 34, 0, Math.PI * 2);
    rctx.stroke();
    this.walkRippleTex = new THREE.CanvasTexture(rippleCanvas);
    this.walkRippleTex.colorSpace = THREE.SRGBColorSpace;
    this.walkRippleMat = new THREE.MeshBasicMaterial({
      map: this.walkRippleTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    this.walkRippleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), this.walkRippleMat);
    this.walkRippleMesh.rotation.x = -Math.PI / 2;
    this.walkRippleMesh.visible = false;
    parentRoomRoot.add(this.walkRippleMesh);

    this.mountGroup.add(this.avatarWrapper);

    // Lightweight invisible bounding cylinder for instant raycast hover & click on the seated character
    const hitGeo = new THREE.CylinderGeometry(0.62, 0.68, 2.05, 12);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.hitTarget = new THREE.Mesh(hitGeo, hitMat);
    this.hitTarget.position.set(0, 1.15, 0.16);
    this.hitTarget.userData.hotspotId = "avatar";
    this.hitTarget.visible = false;
    this.mountGroup.add(this.hitTarget);

    // 3D study props
    this.pageTexture = createBookPageTexture();
    this.openBook = createOpenBookProp(this.pageTexture);
    this.openBook.group.scale.setScalar(0.82);
    this.openBook.group.position.set(0, 1.46, 0.68);
    this.openBook.group.rotation.set(-0.74, 0, 0);
    this.openBook.group.visible = false;
    this.mountGroup.add(this.openBook.group);

    this.coffeeMug = createCoffeeMugProp();
    this.coffeeMug.visible = false;

    // Head-mounted accessories (attached dynamically to `rawHead` bone when VRM finishes loading)
    this.headphones = createHeadphonesAccessory();
    this.headphones.visible = false;
    this.glasses = createGlassesAccessory();
    this.glasses.visible = false;

    // Dedicated lighting rig placed in roomRoot local space around the chair & desk
    this.hemiLight = new THREE.HemisphereLight(this.daySkyColor, this.dayGroundColor, 1.1);
    this.keyLight = new THREE.DirectionalLight(this.dayKeyColor, 1.35);
    this.keyLight.position.set(5.5, 6.2, -3.5);
    this.keyLight.target.position.set(0, 1.25, 0.15);
    this.lightGroup.add(this.hemiLight, this.keyLight, this.keyLight.target);

    // Monitor backlight & warm desk LED rim fills
    this.neonFillLight = new THREE.PointLight(initialNeon.pcColor, 0.45, 7.5, 1.6);
    this.neonFillLight.position.set(-0.15, 1.9, 2.05);
    this.deskWarmLight = new THREE.PointLight(initialNeon.deskColor, 0.35, 6.2, 1.7);
    this.deskWarmLight.position.set(0.95, 1.25, 1.35);
    this.lightGroup.add(this.neonFillLight, this.deskWarmLight);
    this.mountGroup.add(this.lightGroup);

    this.setNightMix(initialNightMix);
    this.setNeonConfig(initialNeon);

    void this.applyConfig(this.config, true);
  }

  public getHitTarget(): THREE.Object3D {
    return this.hitTarget;
  }

  public isVisible(): boolean {
    return this.vrm !== null && this.config.presetId !== "none" && !this.hiddenForStationFocus;
  }

  public setHiddenForStationFocus(hidden: boolean): void {
    this.hiddenForStationFocus = hidden;
    this.avatarWrapper.visible = !hidden;
    this.hitTarget.visible = !hidden && this.vrm !== null && this.config.presetId !== "none";
    this.syncAccessoryVisibility();
  }

  public setNavigationContext(
    navGrid: RoomNavGrid,
    onSpotArrived?: (spot: StudyRoomSpotId) => void,
  ): void {
    this.navGrid = navGrid;
    this.onSpotArrivedCallback = onSpotArrived ?? null;
  }

  public getRuntimeState(): AvatarRuntimeState {
    return {
      locomotionMode: this.locomotionMode,
      activeSpot: this.activeSpot,
      isWalking: this.locomotionMode === "walking",
      localX: this.mountLocalPos.x,
      localY: this.mountLocalPos.y,
      localZ: this.mountLocalPos.z,
      yaw: this.currentYaw,
    };
  }

  public getWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    this.mountGroup.updateMatrixWorld(true);
    return target.set(0, 0, 0).applyMatrix4(this.mountGroup.matrixWorld);
  }

  public setExpressionMood(mood: StudyAvatarExpressionMood, durationSec = 4.2): void {
    this.expressionMood = mood;
    this.expressionMoodTimer = mood === "neutral" ? 0 : Math.max(0.8, durationSec);
  }

  private getLocalFloorY(): number {
    if (!this.navGrid) return 0.14;
    return this.navGrid.floorY - this.parentRoomRoot.position.y;
  }

  private worldToRoomLocal(worldPt: THREE.Vector3): THREE.Vector3 {
    return worldPt.clone().sub(this.parentRoomRoot.position);
  }

  private roomLocalToWorld(localPt: THREE.Vector3): THREE.Vector3 {
    return localPt.clone().add(this.parentRoomRoot.position);
  }

  /**
   * Smoothly steps off any seated furniture onto its nearest open oak floor cell before roaming.
   */
  private ensureStandingOnFloor(): void {
    if (
      this.locomotionMode === "standing_idle" ||
      this.locomotionMode === "walking" ||
      this.locomotionMode === "standing_inspect"
    ) {
      return;
    }
    const localFloorY = this.getLocalFloorY();
    if (this.activeSpot && this.activeSpot !== "dog") {
      const spot = getStudyRoomSpot(this.activeSpot);
      if (spot) {
        this.mountLocalPos.set(spot.approachLocal[0], localFloorY, spot.approachLocal[2]);
      } else {
        this.mountLocalPos.y = localFloorY;
      }
    } else {
      this.mountLocalPos.y = localFloorY;
    }
    this.mountGroup.position.copy(this.mountLocalPos);
    this.activeSpot = null;
    this.pendingSpotArrival = null;
    this.petDogTimer = 0;
    this.locomotionMode = "standing_idle";
    this.syncAccessoryVisibility();
  }

  /**
   * Continuous WASD / arrow-key game movement with collision wall-sliding against `RoomNavGrid`.
   */
  public applyKeyboardMove(worldDirX: number, worldDirZ: number, sprint: boolean, dt: number): boolean {
    if (!this.vrm || !this.navGrid || this.config.presetId === "none") return false;
    this.keyboardHandledThisFrame = true;
    const len = Math.hypot(worldDirX, worldDirZ);
    if (len < 1e-4) {
      if (this.walkPath.length > 0) return false;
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
      if (brake.speed > 0.04 && this.locomotionMode === "walking") {
        const curWorld = this.roomLocalToWorld(this.mountLocalPos);
        const step = stepWithWallSlide(
          this.navGrid,
          this.navGrid.avatarWalkable,
          curWorld.x,
          curWorld.z,
          this.velX * dt,
          this.velZ * dt,
        );
        const floorYWorld = sampleNavGridHeight(this.navGrid, step.x, step.z);
        this.mountLocalPos.set(
          step.x - this.parentRoomRoot.position.x,
          floorYWorld - this.parentRoomRoot.position.y,
          step.z - this.parentRoomRoot.position.z,
        );
        this.mountGroup.position.copy(this.mountLocalPos);
        const actualSpeed = dt > 1e-4 ? Math.hypot(step.x - curWorld.x, step.z - curWorld.z) / dt : 0;
        const stillMoving = step.moved && actualSpeed > 0.06;
        this.currentMoveSpeed = stillMoving ? actualSpeed : 0;
        this.locomotionMode = stillMoving ? "walking" : "standing_idle";
        if (!stillMoving) {
          this.velX = 0;
          this.velZ = 0;
        }
        return stillMoving;
      }
      if (this.locomotionMode === "walking") {
        this.locomotionMode = "standing_idle";
      }
      this.velX = 0;
      this.velZ = 0;
      this.currentMoveSpeed = 0;
      return false;
    }

    this.ensureStandingOnFloor();
    this.walkPath = [];
    this.pendingSpotArrival = null;
    this.waveTimer = 0;

    const targetSpeed = sprint ? 3.95 : 2.25;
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

    const curWorld = this.roomLocalToWorld(this.mountLocalPos);
    const step = stepWithWallSlide(
      this.navGrid,
      this.navGrid.avatarWalkable,
      curWorld.x,
      curWorld.z,
      this.velX * dt,
      this.velZ * dt,
    );

    const floorYWorld = sampleNavGridHeight(this.navGrid, step.x, step.z);
    this.mountLocalPos.set(
      step.x - this.parentRoomRoot.position.x,
      floorYWorld - this.parentRoomRoot.position.y,
      step.z - this.parentRoomRoot.position.z,
    );
    this.mountGroup.position.copy(this.mountLocalPos);
    const actualDx = step.x - curWorld.x;
    const actualDz = step.z - curWorld.z;
    const actualSpeed = dt > 1e-4 ? Math.hypot(actualDx, actualDz) / dt : 0;
    if (dt > 1e-4) {
      this.velX = actualDx / dt;
      this.velZ = actualDz / dt;
    }
    this.currentMoveSpeed = step.moved ? actualSpeed : 0;
    this.locomotionMode = step.moved && actualSpeed > 0.06 ? "walking" : "standing_idle";
    return step.moved;
  }

  /**
   * Routes the avatar smoothly across the oak floor to a clicked world point using the shared BFS grid.
   */
  public walkToWorldPoint(worldPoint: THREE.Vector3, showRipple = true): boolean {
    if (!this.vrm || !this.navGrid || this.config.presetId === "none") return false;
    this.ensureStandingOnFloor();
    this.pendingSpotArrival = null;

    const curWorld = this.roomLocalToWorld(this.mountLocalPos);
    const startCell = worldToGridCell(this.navGrid, curWorld.x, curWorld.z);
    const rawGoal = worldToGridCell(this.navGrid, worldPoint.x, worldPoint.z);
    const goalCell = findNearestWalkableCell(
      this.navGrid.avatarWalkable,
      this.navGrid.cols,
      this.navGrid.rows,
      rawGoal.col,
      rawGoal.row,
    );
    if (!goalCell) return false;

    const cells = findWalkableGridPath(
      this.navGrid.avatarWalkable,
      this.navGrid.cols,
      this.navGrid.rows,
      startCell,
      goalCell,
    );
    if (cells.length === 0) return false;

    const localFloorY = this.getLocalFloorY();
    this.walkPath = cells.map((cell) => {
      const wPt = gridCellToWorld(this.navGrid!, cell.col, cell.row);
      return new THREE.Vector3(
        wPt.x - this.parentRoomRoot.position.x,
        localFloorY,
        wPt.z - this.parentRoomRoot.position.z,
      );
    });
    this.locomotionMode = "walking";
    this.waveTimer = 0;

    if (showRipple && this.walkPath.length > 0) {
      const dest = this.walkPath[this.walkPath.length - 1]!;
      this.walkRippleMesh.position.set(dest.x, localFloorY + 0.032, dest.z);
      this.walkRippleMesh.visible = true;
      this.walkRippleAge = 0;
    }
    return true;
  }

  /**
   * Walks the avatar across the room to an interactive furniture spot (or the roaming 3D dog)
   * and smoothly transitions into that spot's bespoke posture upon arrival.
   */
  public walkToSpot(spotId: StudyRoomSpotId, dynamicDogWorldPos?: THREE.Vector3): boolean {
    if (!this.vrm || this.config.presetId === "none") return false;

    if (spotId === "dog") {
      if (!dynamicDogWorldPos || !this.navGrid) return false;
      this.ensureStandingOnFloor();
      const curWorld = this.roomLocalToWorld(this.mountLocalPos);
      const fromDog = curWorld.clone().sub(dynamicDogWorldPos);
      fromDog.y = 0;
      if (fromDog.lengthSq() < 0.01) fromDog.set(0, 0, 1);
      fromDog.normalize().multiplyScalar(0.9);
      const standTargetWorld = dynamicDogWorldPos.clone().add(fromDog);
      this.walkToWorldPoint(standTargetWorld, false);
      this.pendingSpotArrival = "dog";
      this.targetYaw = Math.atan2(
        dynamicDogWorldPos.x - standTargetWorld.x,
        dynamicDogWorldPos.z - standTargetWorld.z,
      );
      if (this.walkPath.length === 0) {
        this.arriveAtSpot("dog", dynamicDogWorldPos);
      }
      return true;
    }

    const spot = getStudyRoomSpot(spotId);
    if (!spot) return false;
    if (this.activeSpot === spotId && this.locomotionMode !== "walking") {
      this.onSpotArrivedCallback?.(spotId);
      return true;
    }

    if (!this.navGrid) {
      this.arriveAtSpot(spotId);
      return true;
    }

    this.ensureStandingOnFloor();
    const approachWorld = this.roomLocalToWorld(
      new THREE.Vector3(spot.approachLocal[0], spot.approachLocal[1], spot.approachLocal[2]),
    );
    const ok = this.walkToWorldPoint(approachWorld, false);
    this.pendingSpotArrival = spotId;
    if (!ok || this.walkPath.length === 0) {
      this.arriveAtSpot(spotId);
    }
    return true;
  }

  private arriveAtSpot(spotId: StudyRoomSpotId, dogWorldPos?: THREE.Vector3): void {
    this.walkPath = [];
    this.pendingSpotArrival = null;
    this.currentMoveSpeed = 0;
    this.activeSpot = spotId;

    if (spotId === "dog") {
      this.locomotionMode = "crouching_pet_dog";
      this.petDogTimer = 2.6;
      if (dogWorldPos) {
        const dogLocal = this.worldToRoomLocal(dogWorldPos);
        this.targetYaw = Math.atan2(
          dogLocal.x - this.mountLocalPos.x,
          dogLocal.z - this.mountLocalPos.z,
        );
      }
      this.setExpressionMood("happy", 2.8);
      this.syncAccessoryVisibility();
      this.onSpotArrivedCallback?.("dog");
      return;
    }

    const spot = getStudyRoomSpot(spotId);
    if (!spot) return;

    const localFloorY = this.getLocalFloorY();
    if (spotId === "chair") {
      this.mountLocalPos.copy(this.chairAnchorPos);
      this.locomotionMode = "seated_chair";
    } else if (spotId === "beanbag") {
      this.mountLocalPos.set(spot.anchorLocal[0], spot.anchorLocal[1], spot.anchorLocal[2]);
      this.locomotionMode = "seated_beanbag";
    } else if (spotId === "bed") {
      this.mountLocalPos.set(spot.anchorLocal[0], spot.anchorLocal[1], spot.anchorLocal[2]);
      this.locomotionMode = "seated_bed";
    } else if (spotId === "chess_table") {
      this.mountLocalPos.set(spot.anchorLocal[0], localFloorY, spot.anchorLocal[2]);
      this.locomotionMode = "seated_floor_chess";
    } else {
      this.mountLocalPos.set(spot.anchorLocal[0], localFloorY, spot.anchorLocal[2]);
      this.locomotionMode = "standing_inspect";
    }

    this.mountGroup.position.copy(this.mountLocalPos);
    this.targetYaw = spot.yaw;
    this.syncAccessoryVisibility();
    this.onSpotArrivedCallback?.(spotId);
  }

  public getFocusWorldAnchor(): THREE.Vector3 {
    this.mountGroup.updateMatrixWorld(true);
    const localFocusY =
      this.locomotionMode === "seated_chair"
        ? Math.max(1.2, this.headLocalY - 0.18)
        : this.locomotionMode === "seated_floor_chess" || this.locomotionMode === "crouching_pet_dog"
          ? 1.25
          : this.locomotionMode === "seated_beanbag"
            ? 1.3
            : 1.75;
    return new THREE.Vector3(0, localFocusY, 0.14).applyMatrix4(
      this.mountGroup.matrixWorld,
    );
  }

  public getHeadScreenAnchor(
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
  ): AvatarScreenAnchor {
    if (!this.isVisible() || viewportWidth <= 0 || viewportHeight <= 0) {
      return { x: 0, y: 0, visible: false };
    }
    this.mountGroup.updateMatrixWorld(true);
    const bubbleOffsetY =
      this.locomotionMode === "seated_chair"
        ? this.headLocalY + 0.34
        : this.locomotionMode === "seated_floor_chess" || this.locomotionMode === "crouching_pet_dog"
          ? 1.85
          : this.locomotionMode === "seated_beanbag"
            ? 1.95
            : this.locomotionMode === "seated_bed"
              ? 2.05
              : 2.85;
    this.tmpVec.set(0, bubbleOffsetY, 0.08).applyMatrix4(this.mountGroup.matrixWorld);
    this.tmpVec.project(camera);
    if (this.tmpVec.z < -1 || this.tmpVec.z > 1) {
      return { x: 0, y: 0, visible: false };
    }
    const x = (this.tmpVec.x * 0.5 + 0.5) * viewportWidth;
    const y = (-this.tmpVec.y * 0.5 + 0.5) * viewportHeight;
    const visible = x >= -60 && x <= viewportWidth + 60 && y >= -40 && y <= viewportHeight + 60;
    return { x, y, visible };
  }

  public setActivity(next: StudyAvatarActivityContext): void {
    this.activity = { ...next };
    this.syncBookCoverTint();
  }

  public setNightMix(mix: number): void {
    this.nightMix = Math.max(0, Math.min(1, mix));
    this.hemiLight.color.copy(this.daySkyColor).lerp(this.nightSkyColor, this.nightMix);
    this.hemiLight.groundColor.copy(this.dayGroundColor).lerp(this.nightGroundColor, this.nightMix);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.18, 0.62, this.nightMix);

    this.keyLight.color.copy(this.dayKeyColor).lerp(this.nightKeyColor, this.nightMix);
    this.keyLight.intensity = THREE.MathUtils.lerp(1.38, 0.86, this.nightMix);

    this.neonFillLight.intensity = THREE.MathUtils.lerp(0.28, 1.45, this.nightMix);
    this.deskWarmLight.intensity = THREE.MathUtils.lerp(0.22, 1.15, this.nightMix);
  }

  public setNeonConfig(neon: DioramaNeonConfig): void {
    this.neonFillLight.color.set(neon.pcColor);
    this.deskWarmLight.color.set(neon.deskColor);
  }

  public greet(): void {
    if (!this.vrm) return;
    this.waveTimer = 2.6;
  }

  public async setConfig(next: StudyAvatarConfig, forceReloadCustom = false): Promise<void> {
    const prevKey = this.loadedKey;
    this.config = {
      ...next,
      accessories: { ...next.accessories },
    };
    const nextKey = this.computeSourceKey(this.config);
    if (forceReloadCustom || prevKey !== nextKey) {
      await this.applyConfig(this.config, forceReloadCustom);
    } else {
      this.syncAccessoryVisibility();
    }
  }

  private computeSourceKey(cfg: StudyAvatarConfig): string {
    if (cfg.presetId === "none") return "none";
    if (cfg.presetId === "custom") return `custom:${cfg.customFileName ?? "vrm"}`;
    return `preset:${cfg.presetId}`;
  }

  private async applyConfig(cfg: StudyAvatarConfig, forceReload = false): Promise<void> {
    const seq = ++this.loadSeq;
    const targetKey = this.computeSourceKey(cfg);

    if (cfg.presetId === "none") {
      this.unloadCurrentVrm();
      this.loadedKey = "none";
      this.hitTarget.visible = false;
      this.openBook.group.visible = false;
      this.coffeeMug.visible = false;
      this.onLoadStatus?.({ loading: false });
      return;
    }

    if (!forceReload && this.loadedKey === targetKey && this.vrm) {
      this.syncAccessoryVisibility();
      return;
    }

    this.onLoadStatus?.({ loading: true });

    try {
      let buffer: ArrayBuffer | null = null;
      if (cfg.presetId === "custom") {
        buffer = await loadCustomVrmBinary();
        if (!buffer) {
          throw new Error("未找到本地保存的自定义 .vrm 模型，请重新导入");
        }
      } else {
        const preset = getStudyAvatarPreset(cfg.presetId);
        if (!preset) {
          throw new Error("未知的书房人物预设");
        }
        buffer = await loadPresetVrmBuffer(preset.assetPath);
      }

      if (this.disposed || seq !== this.loadSeq) return;

      const loader = new GLTFLoader();
      loader.register((parser) => new VRMLoaderPlugin(parser));

      const [gltf, locomotionBundle] = await Promise.all([
        new Promise<{ userData: { vrm?: VRM } }>((resolve, reject) => {
          loader.parse(
            buffer.slice(0),
            "",
            (parsed) => resolve(parsed as { userData: { vrm?: VRM } }),
            (err) => reject(err instanceof Error ? err : new Error("VRM 模型解析失败")),
          );
        }),
        loadSharedVrmLocomotionBundle().catch(() => null),
      ]);

      if (this.disposed || seq !== this.loadSeq) {
        if (gltf.userData.vrm) {
          VRMUtils.deepDispose(gltf.userData.vrm.scene);
        }
        return;
      }

      const vrm = gltf.userData.vrm;
      if (!vrm) {
        throw new Error("文件中未检测到有效的 VRM 人形骨骼数据");
      }

      this.unloadCurrentVrm();
      this.mountVrm(vrm, locomotionBundle);
      this.loadedKey = targetKey;
      this.avatarWrapper.visible = !this.hiddenForStationFocus;
      this.hitTarget.visible = !this.hiddenForStationFocus;
      this.syncBookCoverTint();
      this.syncAccessoryVisibility();
      this.onLoadStatus?.({ loading: false });
    } catch (err) {
      if (this.disposed || seq !== this.loadSeq) return;
      const msg = err instanceof Error ? err.message : "人物模型加载失败";
      this.onLoadStatus?.({ loading: false, error: msg });
    }
  }

  private unloadCurrentVrm(): void {
    this.locomotionMixer?.dispose();
    this.locomotionMixer = null;
    this.headphones.parent?.remove(this.headphones);
    this.glasses.parent?.remove(this.glasses);
    this.coffeeMug.parent?.remove(this.coffeeMug);
    this.leftHandRaw = null;
    this.rightHandRaw = null;
    this.leftPalmRaw = null;
    this.rightPalmRaw = null;
    this.leftFootRaw = null;
    this.rightFootRaw = null;
    this.leftToesRaw = null;
    this.rightToesRaw = null;
    this.leftKneeRaw = null;
    this.rightKneeRaw = null;
    this.leftFootSoleLocalPts = [];
    this.rightFootSoleLocalPts = [];
    this.leftToeSoleLocalPt = null;
    this.rightToeSoleLocalPt = null;
    if (this.vrm) {
      this.avatarWrapper.remove(this.vrm.scene);
      VRMUtils.deepDispose(this.vrm.scene);
      this.vrm = null;
    }
  }

  private mountVrm(vrm: VRM, locomotionBundle: VrmLocomotionAssetBundle | null): void {
    VRMUtils.removeUnnecessaryVertices(vrm.scene);
    VRMUtils.combineSkeletons(vrm.scene);
    // Normalize VRM 0.x to face +Z so both VRM 0.x and VRM 1.0 face the desk identically
    this.isVrm0 = vrm.meta?.metaVersion === "0";
    VRMUtils.rotateVRM0(vrm);

    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false;
    });

    // Reset scale & position and measure unscaled bone heights & sole bottom in `avatarWrapper` LOCAL space
    // (never world space, since `roomRoot` is recentered downward by ~2.69 units!)
    vrm.scene.scale.setScalar(1);
    vrm.scene.position.set(0, 0, 0);
    vrm.scene.updateMatrixWorld(true);
    const restBox = new THREE.Box3().setFromObject(vrm.scene);
    const soleMinY = Number.isFinite(restBox.min.y) ? restBox.min.y : 0;

    this.avatarWrapper.add(vrm.scene);
    this.avatarWrapper.updateMatrixWorld(true);

    const hipsRaw = vrm.humanoid.getRawBoneNode("hips");
    const headRaw = vrm.humanoid.getRawBoneNode("head");
    const upperLegRaw = vrm.humanoid.getRawBoneNode("leftUpperLeg");
    const lowerLegRaw = vrm.humanoid.getRawBoneNode("leftLowerLeg");

    const hipsWorld = new THREE.Vector3(0, 0.98, 0);
    const headWorld = new THREE.Vector3(0, 1.46, 0);
    const upperLegWorld = new THREE.Vector3(0, 0.94, 0);
    const lowerLegWorld = new THREE.Vector3(0, 0.57, 0);
    if (hipsRaw) hipsRaw.getWorldPosition(hipsWorld);
    if (headRaw) headRaw.getWorldPosition(headWorld);
    if (upperLegRaw) upperLegRaw.getWorldPosition(upperLegWorld);
    if (lowerLegRaw) lowerLegRaw.getWorldPosition(lowerLegWorld);
    this.avatarWrapper.worldToLocal(hipsWorld);
    this.avatarWrapper.worldToLocal(headWorld);
    this.avatarWrapper.worldToLocal(upperLegWorld);
    this.avatarWrapper.worldToLocal(lowerLegWorld);

    const torsoMeters = Math.max(0.25, headWorld.y - hipsWorld.y);
    const thighMeters = Math.max(0.18, upperLegWorld.y - lowerLegWorld.y);
    const shinAndFootMeters = Math.max(0.22, lowerLegWorld.y - soleMinY);

    // Capture exact heel / mid-sole / toe-tip contact points in each foot bone's LOCAL frame
    // while `vrm.scene` is still in neutral unscaled T-pose (scale=1, pos=0). Once scaled & posed,
    // `footRaw.localToWorld(pt)` automatically applies `placement.scale` + full live bone rotations!
    this.leftFootRaw = vrm.humanoid.getRawBoneNode("leftFoot");
    this.rightFootRaw = vrm.humanoid.getRawBoneNode("rightFoot");
    this.leftToesRaw = vrm.humanoid.getRawBoneNode("leftToes");
    this.rightToesRaw = vrm.humanoid.getRawBoneNode("rightToes");
    this.leftKneeRaw = vrm.humanoid.getRawBoneNode("leftLowerLeg");
    this.rightKneeRaw = vrm.humanoid.getRawBoneNode("rightLowerLeg");
    const buildArticulatedFootSole = (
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
          footPts: [toBoneLocal(footRaw, fLocal.z - 0.068), toBoneLocal(footRaw, ballZ)],
          toePt: toBoneLocal(toesRaw, toeZ),
        };
      }
      return {
        footPts: [
          toBoneLocal(footRaw, fLocal.z - 0.068),
          toBoneLocal(footRaw, fLocal.z + 0.045),
          toBoneLocal(footRaw, fLocal.z + 0.2),
        ],
        toePt: null,
      };
    };
    const leftSole = buildArticulatedFootSole(this.leftFootRaw, this.leftToesRaw);
    const rightSole = buildArticulatedFootSole(this.rightFootRaw, this.rightToesRaw);
    this.leftFootSoleLocalPts = leftSole.footPts;
    this.rightFootSoleLocalPts = rightSole.footPts;
    this.leftToeSoleLocalPt = leftSole.toePt;
    this.rightToeSoleLocalPt = rightSole.toePt;

    const placement = computeSeatedChairPlacement({
      torsoHeightMeters: torsoMeters,
      thighLengthMeters: thighMeters,
      lowerLegHeightMeters: shinAndFootMeters,
    });
    this.vrmScale = placement.scale;
    this.seatHipZ = placement.hipZ;
    this.soleMinY = soleMinY;
    this.locomotionFloorOffsetY = computeStandingFloorOffset(soleMinY, placement.scale);
    this.unscaledHipsPos.copy(hipsWorld);
    this.chairSeatedOffset.set(
      0,
      placement.hipY - hipsWorld.y * placement.scale,
      placement.hipZ - hipsWorld.z * placement.scale,
    );

    if (locomotionBundle) {
      this.locomotionMixer = new VrmLocomotionMixer(vrm, locomotionBundle, placement.scale);
    }

    vrm.scene.scale.setScalar(placement.scale);
    vrm.scene.position.copy(this.chairSeatedOffset);

    this.headLocalY = placement.hipY + torsoMeters * placement.scale + 0.24 * placement.scale;

    // Mount glasses & headphones directly onto the raw `head` bone so they move seamlessly with head tilts
    if (headRaw) {
      this.attachHeadAccessories(vrm, headRaw);
    }

    // Mount the hollow ceramic coffee mug directly onto the raw `rightHand` bone so it moves
    // locked inside the avatar's curled grip with zero wrist/palm clipping; also capture palm/hand
    // bones so the 3D open hardcover book rests flush atop both palms with zero finger penetration.
    this.leftHandRaw = vrm.humanoid.getRawBoneNode("leftHand");
    const rightHandRaw = vrm.humanoid.getRawBoneNode("rightHand");
    this.leftPalmRaw = vrm.humanoid.getRawBoneNode("leftMiddleProximal") ?? this.leftHandRaw;
    this.rightPalmRaw = vrm.humanoid.getRawBoneNode("rightMiddleProximal") ?? rightHandRaw;
    this.crouchGroundOffsetY = computeStandingFloorOffset(soleMinY, placement.scale) - 0.44;
    if (rightHandRaw) {
      this.attachHandMug(rightHandRaw);
    }

    this.vrm = vrm;
    // Snap immediately into initial seated pose so the first rendered frame never flashes a T-pose
    this.applyPoseImmediate(resolveActiveAvatarPose(this.config.poseMode, this.activity));
    vrm.update(0.016);
  }

  private attachHeadAccessories(vrm: VRM, headRaw: THREE.Object3D): void {
    vrm.scene.updateMatrixWorld(true);
    const leftEye = vrm.humanoid.getRawBoneNode("leftEye");
    const rightEye = vrm.humanoid.getRawBoneNode("rightEye");

    // Determine forward direction inside rawHead local space using eye bones (or VRM spec fallback)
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
      // Eyeball bone origin sits inside the skull (~68mm behind the nasal bridge & lashes)
      eyeLocalZ = this.tmpVec.z + forwardZ * 0.072;
    }

    // Glasses sit cleanly in front of both eyes & nose bridge; flip Y 180deg for VRM 0.0 so temple arms extend backward
    this.glasses.scale.setScalar(glassesScale);
    this.glasses.position.set(0, eyeLocalY, eyeLocalZ);
    this.glasses.rotation.set(0, this.isVrm0 ? Math.PI : 0, 0);
    headRaw.add(this.glasses);

    // Headphones arch neatly over the crown & ears with room for anime hair volume
    this.headphones.position.set(0, eyeLocalY + 0.032, forwardZ * -0.008);
    this.headphones.rotation.set(0, this.isVrm0 ? Math.PI : 0, 0);
    headRaw.add(this.headphones);
  }

  private attachHandMug(rightHandRaw: THREE.Object3D): void {
    // Anchor the mug right at the curled finger grip inside `rightHand` local space;
    // orientation is gravity-stabilized every frame in `update()` so coffee stays level & upright!
    this.rightHandRaw = rightHandRaw;
    const dirX = this.isVrm0 ? 1 : -1;
    this.coffeeMug.position.set(dirX * 0.088, -0.044, 0);
    rightHandRaw.add(this.coffeeMug);
  }

  private syncBookCoverTint(): void {
    const title = this.activity.recentBookTitle ?? "";
    const palette = ["#3f5f8a", "#7c4d3e", "#3d6b59", "#6a4c7a", "#8a5a36"];
    let hash = 0;
    for (let i = 0; i < title.length; i++) {
      hash = (hash * 31 + title.charCodeAt(i)) | 0;
    }
    const hex = palette[Math.abs(hash) % palette.length] ?? palette[0]!;
    this.openBook.coverMat.color.set(hex);
  }

  private syncAccessoryVisibility(): void {
    const activePose = resolveActiveAvatarPose(this.config.poseMode, this.activity);
    const visible = this.isVisible();
    const atChair = this.locomotionMode === "seated_chair";
    this.headphones.visible = visible && (this.config.accessories.headphones || (atChair && activePose === "music"));
    this.glasses.visible = visible && this.config.accessories.glasses;
    this.openBook.group.visible = visible && atChair && activePose === "reading";
    this.coffeeMug.visible = visible && atChair && activePose === "relax";
  }

  private applyPoseImmediate(pose: StudyAvatarActivePose): void {
    if (!this.vrm) return;
    const map = POSE_TARGETS[pose];
    for (const boneName of ANIMATED_BONES) {
      const node = this.vrm.humanoid.getNormalizedBoneNode(boneName);
      if (!node) continue;
      const target = map[boneName] ?? [0, 0, 0];
      const [rx, ry, rz] = mapCanonicalVrmEuler(target[0], target[1], target[2], this.isVrm0);
      this.tmpEuler.set(rx, ry, rz, "YXZ");
      node.quaternion.setFromEuler(this.tmpEuler);
    }
  }

  public update(dt: number, dogWorldPos?: THREE.Vector3): void {
    if (!this.vrm || this.config.presetId === "none") return;

    this.elapsed += dt;
    const t = this.elapsed;

    // 0. Update floor click-to-walk ripple ring
    if (this.walkRippleMesh.visible) {
      this.walkRippleAge += dt;
      const p = Math.min(1, this.walkRippleAge / this.walkRippleDuration);
      const rs = 0.42 + p * 1.05;
      this.walkRippleMesh.scale.set(rs, rs, 1);
      this.walkRippleMat.opacity = (1 - p) * 0.85;
      if (p >= 1) this.walkRippleMesh.visible = false;
    }

    // 0b. Follow BFS walk path waypoints smoothly with corner blending & guaranteed arrival convergence
    const keyboardHandled = this.keyboardHandledThisFrame;
    this.keyboardHandledThisFrame = false;
    if (this.locomotionMode === "walking" && this.walkPath.length === 0 && !keyboardHandled) {
      // Safety net: never allow orphaned walking state (marching in place) when no path & no keyboard input
      this.applyKeyboardMove(0, 0, false, dt);
      this.keyboardHandledThisFrame = false;
    }
    if (this.locomotionMode === "walking" && this.walkPath.length > 0) {
      advancePurePursuitPath(this.mountLocalPos.x, this.mountLocalPos.z, this.walkPath, 0.38, 0.65);
      const nextPt = this.walkPath[0]!;
      const dx = nextPt.x - this.mountLocalPos.x;
      const dz = nextPt.z - this.mountLocalPos.z;
      const dist = Math.hypot(dx, dz);
      let totalRemaining = dist;
      for (let i = 0; i + 1 < this.walkPath.length; i++) {
        const a = this.walkPath[i]!;
        const b = this.walkPath[i + 1]!;
        totalRemaining += Math.hypot(b.x - a.x, b.z - a.z);
      }
      const baseWalkSpeed = 2.45;
      if (this.walkPath.length === 1 && dist <= 0.1) {
        this.mountLocalPos.x = nextPt.x;
        this.mountLocalPos.z = nextPt.z;
        this.walkPath.shift();
        this.velX = 0;
        this.velZ = 0;
        if (this.pendingSpotArrival) {
          this.arriveAtSpot(this.pendingSpotArrival, dogWorldPos);
        } else {
          this.locomotionMode = "standing_idle";
          this.currentMoveSpeed = 0;
        }
      } else {
        const approachFactor = Math.min(1, Math.max(0.36, totalRemaining / 0.85));
        const aim =
          this.walkPath.length > 1
            ? samplePurePursuitLookahead(this.mountLocalPos.x, this.mountLocalPos.z, this.walkPath, 0.65) ??
              nextPt
            : nextPt;
        const steer = computeTurnAlignedVelocityStep({
          velX: this.velX,
          velZ: this.velZ,
          desiredDirX: aim.x - this.mountLocalPos.x,
          desiredDirZ: aim.z - this.mountLocalPos.z,
          targetSpeed: baseWalkSpeed * approachFactor,
          currentYaw: this.currentYaw,
          dt,
        });
        this.velX = steer.velX;
        this.velZ = steer.velZ;
        if (steer.targetYaw !== null) {
          this.targetYaw = steer.targetYaw;
        }
        const prevX = this.mountLocalPos.x;
        const prevZ = this.mountLocalPos.z;
        if (this.walkPath.length === 1 && dist < 0.48) {
          // Monotonic final-approach tracking guarantees zero goal-point orbiting
          const stepDist = Math.min(dist, steer.speed * dt);
          if (dist > 1e-4) {
            this.mountLocalPos.x += (dx / dist) * stepDist;
            this.mountLocalPos.z += (dz / dist) * stepDist;
          }
        } else {
          const candX = prevX + this.velX * dt;
          const candZ = prevZ + this.velZ * dt;
          // Convert room-local candidate back into navGrid world space for accurate walkability checks!
          const candWorldX = candX + this.parentRoomRoot.position.x;
          const candWorldZ = candZ + this.parentRoomRoot.position.z;
          if (!this.navGrid || isWorldPointWalkable(this.navGrid, this.navGrid.avatarWalkable, candWorldX, candWorldZ)) {
            this.mountLocalPos.x = candX;
            this.mountLocalPos.z = candZ;
          } else if (dist > 1e-4) {
            const stepDist = Math.min(dist, steer.speed * dt);
            this.mountLocalPos.x += (dx / dist) * stepDist;
            this.mountLocalPos.z += (dz / dist) * stepDist;
          }
        }
        this.currentMoveSpeed =
          dt > 1e-4 ? Math.hypot(this.mountLocalPos.x - prevX, this.mountLocalPos.z - prevZ) / dt : steer.speed;
      }
      this.mountGroup.position.copy(this.mountLocalPos);
    }

    // 0c. Auto-stand back up cleanly after petting the Golden Retriever
    if (this.locomotionMode === "crouching_pet_dog") {
      this.petDogTimer -= dt;
      if (this.petDogTimer <= 0) {
        this.locomotionMode = "standing_idle";
        this.activeSpot = null;
      }
    }

    // 0d. Timed expression mood decay
    if (this.expressionMoodTimer > 0) {
      this.expressionMoodTimer -= dt;
      if (this.expressionMoodTimer <= 0) {
        this.expressionMood = "neutral";
      }
    }

    // Smooth yaw rotation & mode-appropriate vertical offset for `vrm.scene`
    const prevYaw = this.currentYaw;
    this.currentYaw = lerpAngleShortest(this.currentYaw, this.targetYaw, 1 - Math.exp(-13.5 * dt));
    let yawDelta = ((this.currentYaw - prevYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
    const turnRateRadPerSec = dt > 1e-4 ? yawDelta / dt : 0;
    this.mountGroup.rotation.y = this.currentYaw;

    const standY = computeStandingFloorOffset(this.soleMinY, this.vrmScale);
    const useVrmLocomotion =
      Boolean(this.locomotionMixer) &&
      (this.locomotionMode === "standing_idle" ||
        this.locomotionMode === "walking" ||
        this.locomotionMode === "standing_inspect");

    let walkBob = 0;
    if (!useVrmLocomotion) {
      this.locomotionMixer?.deactivateAndRestoreRestHips();
      this.locomotionFloorOffsetY = standY;
      if (this.locomotionMode === "walking") {
        this.walkPhase += Math.max(1.2, this.currentMoveSpeed) * dt * 2.8;
        walkBob = -Math.abs(Math.sin(this.walkPhase)) * 0.025;
      }
    }

    if (useVrmLocomotion) {
      this.targetVrmOffset.set(0, this.locomotionFloorOffsetY, 0);
      this.vrm.scene.position.x = THREE.MathUtils.lerp(this.vrm.scene.position.x, 0, 1 - Math.exp(-14 * dt));
      this.vrm.scene.position.z = THREE.MathUtils.lerp(this.vrm.scene.position.z, 0, 1 - Math.exp(-14 * dt));
      this.vrm.scene.position.y = this.locomotionFloorOffsetY;
    } else if (this.locomotionMode === "seated_chair") {
      this.targetVrmOffset.copy(this.chairSeatedOffset);
      this.vrm.scene.position.lerp(this.targetVrmOffset, 1 - Math.exp(-11 * dt));
    } else if (this.locomotionMode === "seated_beanbag") {
      this.targetVrmOffset.set(0, 0.35 - this.unscaledHipsPos.y * this.vrmScale, 0.04);
      this.vrm.scene.position.lerp(this.targetVrmOffset, 1 - Math.exp(-11 * dt));
    } else if (this.locomotionMode === "seated_bed") {
      this.targetVrmOffset.set(0, 0.24 - this.unscaledHipsPos.y * this.vrmScale, 0.08);
      this.vrm.scene.position.lerp(this.targetVrmOffset, 1 - Math.exp(-11 * dt));
    } else if (this.locomotionMode === "seated_floor_chess") {
      this.targetVrmOffset.set(0, 0.68 - this.unscaledHipsPos.y * this.vrmScale, 0);
      this.vrm.scene.position.lerp(this.targetVrmOffset, 1 - Math.exp(-11 * dt));
    } else if (this.locomotionMode === "crouching_pet_dog") {
      this.targetVrmOffset.set(0, this.crouchGroundOffsetY, 0);
      this.vrm.scene.position.lerp(this.targetVrmOffset, 1 - Math.exp(-11 * dt));
    } else {
      this.targetVrmOffset.set(0, standY + walkBob, 0);
      this.vrm.scene.position.lerp(this.targetVrmOffset, 1 - Math.exp(-11 * dt));
    }

    const activePose = resolveActiveAvatarPose(this.config.poseMode, this.activity);
    this.syncAccessoryVisibility();

    const basePose: BoneEulerMap =
      this.locomotionMode === "seated_chair"
        ? POSE_TARGETS[activePose]
        : this.locomotionMode === "seated_beanbag"
          ? SEATED_BEANBAG_POSE
          : this.locomotionMode === "seated_bed"
            ? SEATED_BED_POSE
            : this.locomotionMode === "seated_floor_chess"
              ? SEATED_FLOOR_CHESS_POSE
              : this.locomotionMode === "standing_inspect"
                ? STANDING_INSPECT_POSE
                : this.locomotionMode === "crouching_pet_dog"
                  ? CROUCHING_PET_DOG_POSE
                  : STANDING_IDLE_POSE;
    const damping = 1 - Math.exp(-8.5 * dt);

    // Subtle organic breathing & pose-specific life motion
    const breath = Math.sin(t * 1.65);
    const sway = Math.sin(t * 0.9);
    const beat = Math.sin(t * 3.4);
    const beat2 = Math.sin(t * 6.8);

    // Occasional gentle page-turn during chair reading pose
    let pageLift = 0;
    if (this.locomotionMode === "seated_chair" && activePose === "reading" && this.waveTimer <= 0) {
      if (this.pageTurnProgress >= 0) {
        this.pageTurnProgress += dt * 1.15;
        if (this.pageTurnProgress >= 1) {
          this.pageTurnProgress = -1;
          this.pageTurnTimer = 5.5 + Math.random() * 5.0;
          this.openBook.turningLeaf.visible = false;
        } else {
          const p = this.pageTurnProgress;
          pageLift = Math.sin(p * Math.PI);
          this.openBook.turningLeaf.visible = true;
          // Sweep page leaf OVER the top (+Y) from the right (-X) page across the spine to the left (+X) page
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
      this.openBook.turningLeaf.visible = false;
    }

    // Greeting wave timer when user clicks the avatar
    let waveWeight = 0;
    if (this.waveTimer > 0) {
      this.waveTimer = Math.max(0, this.waveTimer - dt);
      waveWeight = Math.min(1, this.waveTimer / 0.35);
    }

    let locomotionJogWeight = 0;
    if (useVrmLocomotion && this.locomotionMixer) {
      const blend = this.locomotionMixer.update(dt, {
        worldSpeed: this.locomotionMode === "walking" ? this.currentMoveSpeed : 0,
        preferTalkingIdle: this.locomotionMode === "standing_inspect",
        turnRateRadPerSec,
      });
      locomotionJogWeight = blend.jogWeight;

      if (waveWeight > 0) {
        const w = waveWeight;
        const wag = Math.sin(t * 9.5);
        this.locomotionMixer.slerpPostMixerEuler("head", -0.04, 0.36, 0.05, w);
        this.locomotionMixer.slerpPostMixerEuler("leftShoulder", 0, 0, 0.04, w);
        this.locomotionMixer.slerpPostMixerEuler("leftUpperArm", -1.1, 0.12, -0.42, w);
        this.locomotionMixer.slerpPostMixerEuler("leftLowerArm", 0.75, -1.15 + wag * 0.14, wag * 0.2, w);
        this.locomotionMixer.slerpPostMixerEuler("leftHand", 0.75, wag * 0.12, 0.06, w);
      }
    } else {
    for (const boneName of ANIMATED_BONES) {
      const node = this.vrm.humanoid.getNormalizedBoneNode(boneName);
      if (!node) continue;
      const base = basePose[boneName] ?? [0, 0, 0];

      let rx = base[0];
      let ry = base[1];
      let rz = base[2];

      // 1. Organic breathing
      if (boneName === "chest") {
        rx += breath * 0.024;
      } else if (boneName === "spine") {
        rx += breath * 0.012;
      }

      // 2. Pose-specific lively micro-animations
      if (this.locomotionMode === "walking") {
        const sw = Math.sin(this.walkPhase);
        const cw = Math.cos(this.walkPhase);
        if (boneName === "spine") {
          rx = 0.05;
          ry = -sw * 0.06;
        } else if (boneName === "chest") {
          ry = -sw * 0.05;
        } else if (boneName === "leftUpperLeg") {
          rx = sw * 0.44;
          rz = -0.02;
        } else if (boneName === "rightUpperLeg") {
          rx = -sw * 0.44;
          rz = 0.02;
        } else if (boneName === "leftLowerLeg") {
          rx = Math.max(0.06, -cw * 0.52 + 0.24);
        } else if (boneName === "rightLowerLeg") {
          rx = Math.max(0.06, cw * 0.52 + 0.24);
        } else if (boneName === "leftFoot") {
          rx = -sw * 0.14;
        } else if (boneName === "rightFoot") {
          rx = sw * 0.14;
        } else if (boneName === "leftUpperArm") {
          rx = -sw * 0.34;
          rz = -1.36;
        } else if (boneName === "rightUpperArm") {
          rx = sw * 0.34;
          rz = 1.36;
        } else if (boneName === "leftLowerArm") {
          ry = -0.26 - Math.max(0, sw) * 0.22;
        } else if (boneName === "rightLowerArm") {
          ry = 0.26 + Math.max(0, -sw) * 0.22;
        }
      } else if (this.locomotionMode === "crouching_pet_dog") {
        if (boneName === "rightLowerArm") {
          rx += Math.sin(t * 8.5) * 0.14;
          rz += Math.sin(t * 8.5) * 0.08;
        } else if (boneName === "head") {
          rz += Math.sin(t * 2.4) * 0.06;
        }
      } else if (this.locomotionMode === "seated_bed") {
        // Swing gently forward only (negative delta reduces knee bend) so calves never clip back into the bed frame
        if (boneName === "leftLowerLeg") {
          rx -= Math.max(0, Math.sin(t * 2.1)) * 0.14;
        } else if (boneName === "rightLowerLeg") {
          rx -= Math.max(0, Math.sin(t * 2.1 + Math.PI)) * 0.14;
        } else if (boneName === "head") {
          ry += Math.sin(t * 0.6) * 0.09;
        }
      } else if (this.locomotionMode === "seated_floor_chess") {
        if (boneName === "head") {
          ry += Math.sin(t * 0.7) * 0.08;
          rx += Math.sin(t * 1.1) * 0.03;
        }
      } else if (this.locomotionMode === "standing_idle" || this.locomotionMode === "standing_inspect") {
        if (boneName === "head") {
          ry += Math.sin(t * 0.55) * 0.08;
        }
      } else if (activePose === "reading") {
        if (boneName === "head") {
          ry += Math.sin(t * 0.55) * 0.07;
          rx += Math.sin(t * 0.85) * 0.025;
        } else if (boneName === "rightUpperArm" && pageLift > 0) {
          // Gentle outward nudge while turning page so right hand stays clear of the pages
          ry += pageLift * 0.08;
        } else if (boneName === "rightHand" && pageLift > 0) {
          rz -= pageLift * 0.14;
        }
      } else if (activePose === "typing") {
        if (boneName === "leftLowerArm") {
          rx += Math.sin(t * 9.5) * 0.02;
        } else if (boneName === "rightLowerArm") {
          rx += Math.sin(t * 9.5 + 1.9) * 0.02;
        } else if (boneName === "leftHand") {
          rz += Math.sin(t * 13.5) * 0.035;
        } else if (boneName === "rightHand") {
          rz += Math.sin(t * 13.5 + 2.1) * 0.035;
        } else if (boneName === "leftIndexProximal") {
          rz -= Math.max(0, Math.sin(t * 16.0)) * 0.2;
        } else if (boneName === "leftMiddleProximal") {
          rz -= Math.max(0, Math.sin(t * 16.0 + 1.8)) * 0.2;
        } else if (boneName === "leftRingProximal") {
          rz -= Math.max(0, Math.sin(t * 16.0 + 3.6)) * 0.18;
        } else if (boneName === "rightIndexProximal") {
          rz += Math.max(0, Math.sin(t * 16.0 + 0.9)) * 0.2;
        } else if (boneName === "rightMiddleProximal") {
          rz += Math.max(0, Math.sin(t * 16.0 + 2.7)) * 0.2;
        } else if (boneName === "rightRingProximal") {
          rz += Math.max(0, Math.sin(t * 16.0 + 4.5)) * 0.18;
        } else if (boneName === "head") {
          ry += Math.sin(t * 0.7) * 0.08;
        }
      } else if (activePose === "music") {
        if (boneName === "head") {
          rz += beat * 0.11;
          rx += Math.abs(beat2) * 0.045;
          ry += sway * 0.08;
        } else if (boneName === "chest") {
          rz += beat * 0.045;
        } else if (boneName === "leftUpperArm" || boneName === "rightUpperArm") {
          rx += beat * 0.02;
        }
      } else if (activePose === "relax") {
        const sipCycle = Math.max(0, Math.sin(t * 0.65 - 0.6));
        const sip = sipCycle * sipCycle;
        if (boneName === "head") {
          ry += Math.sin(t * 0.45) * 0.1;
          rx += sip * 0.06;
        } else if (boneName === "rightUpperArm") {
          rx -= sip * 0.14;
          ry += sip * 0.12;
        } else if (boneName === "rightLowerArm") {
          ry += sip * 0.24;
        } else if (boneName === "rightHand") {
          ry -= sip * 0.12;
        }
      }

      // 3. Friendly look-and-wave toward the user camera (`+X` left-shoulder side) when clicked.
      // Elbow & waving hand stay cleanly IN FRONT of the gaming chair backrest (`Z > 0.40`) and
      // well above armrests & clear of the desk; open palm faces the camera (`+X/+Z`).
      if (waveWeight > 0) {
        const w = waveWeight;
        const wag = Math.sin(t * 9.5);
        if (boneName === "chest") {
          ry = THREE.MathUtils.lerp(ry, 0.22, w);
        } else if (boneName === "neck") {
          ry = THREE.MathUtils.lerp(ry, 0.3, w);
          rx = THREE.MathUtils.lerp(rx, -0.02, w);
        } else if (boneName === "head") {
          ry = THREE.MathUtils.lerp(ry, 0.42, w);
          rx = THREE.MathUtils.lerp(rx, -0.04, w);
          rz = THREE.MathUtils.lerp(rz, 0.06, w);
        } else if (boneName === "leftShoulder") {
          rx = THREE.MathUtils.lerp(rx, 0, w);
          ry = THREE.MathUtils.lerp(ry, 0, w);
          rz = THREE.MathUtils.lerp(rz, 0.04, w);
        } else if (boneName === "leftUpperArm") {
          rx = THREE.MathUtils.lerp(rx, -1.1, w);
          ry = THREE.MathUtils.lerp(ry, 0.12, w);
          rz = THREE.MathUtils.lerp(rz, -0.42, w);
        } else if (boneName === "leftLowerArm") {
          rx = THREE.MathUtils.lerp(rx, 0.75, w);
          ry = THREE.MathUtils.lerp(ry, -1.15 + wag * 0.14, w);
          rz = THREE.MathUtils.lerp(rz, wag * 0.2, w);
        } else if (boneName === "leftHand") {
          rx = THREE.MathUtils.lerp(rx, 0.75, w);
          ry = THREE.MathUtils.lerp(ry, wag * 0.12, w);
          rz = THREE.MathUtils.lerp(rz, 0.06, w);
        } else if (
          boneName === "leftIndexProximal" ||
          boneName === "leftIndexIntermediate" ||
          boneName === "leftMiddleProximal" ||
          boneName === "leftMiddleIntermediate" ||
          boneName === "leftRingProximal" ||
          boneName === "leftLittleProximal"
        ) {
          // Open waving fingers naturally straight
          rz = THREE.MathUtils.lerp(rz, -0.04, w);
        } else if (activePose === "reading" && boneName === "rightUpperArm") {
          // Counter torso turn slightly so right hand holds the open book steadily on the right side
          ry = THREE.MathUtils.lerp(ry, 0.02, w);
        }
      }

      const [mrx, mry, mrz] = mapCanonicalVrmEuler(rx, ry, rz, this.isVrm0);
      this.tmpEuler.set(mrx, mry, mrz, "YXZ");
      this.tmpQuat.setFromEuler(this.tmpEuler);
      node.quaternion.slerp(this.tmpQuat, damping);
    }
    }

    // Remove stale hardcoded book position before vrm.update; book is synced right after bone matrices update!
    // Expressions: natural blinking + happy smile when waving + gentle relaxed eyes on music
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
        if (this.blinkTimer <= 0) {
          this.blinkProgress = 0;
        }
      }

      const musicChill =
        this.locomotionMode === "seated_chair" && activePose === "music"
          ? 0.35 + Math.max(0, beat) * 0.18
          : 0;
      const moodHappy =
        this.expressionMood === "happy"
          ? 0.75
          : this.expressionMood === "excited"
            ? 0.92
            : this.expressionMood === "playful"
              ? 0.62
              : 0;
      const moodRelaxed =
        this.expressionMood === "relaxed"
          ? 0.65
          : this.locomotionMode === "seated_beanbag" || this.locomotionMode === "seated_bed"
            ? 0.42
            : activePose === "relax"
              ? 0.55
              : activePose === "reading"
                ? 0.2
                : 0;
      const moodSurprised = this.expressionMood === "surprised" ? 0.85 : 0;

      expr.setValue(VRMExpressionPresetName.Blink, Math.max(blinkVal, musicChill * 0.45));
      expr.setValue(
        VRMExpressionPresetName.Happy,
        Math.max(moodHappy, waveWeight > 0 ? waveWeight * 0.85 : activePose === "music" ? 0.28 : 0.12),
      );
      expr.setValue(VRMExpressionPresetName.Relaxed, moodRelaxed);
      expr.setValue(VRMExpressionPresetName.Surprised, moodSurprised);
    }

    // Pre-SpringBone 6-point floor grounding during VRMA locomotion so hair/skirt physics never lag vertically!
    if (useVrmLocomotion && (this.leftFootRaw || this.rightFootRaw)) {
      this.vrm.humanoid.update();
      this.mountGroup.updateMatrixWorld(true);
      let minShoeLocalY = Infinity;
      const sampleFootSoles = (footRaw: THREE.Object3D | null, localPts: THREE.Vector3[]) => {
        if (!footRaw) return;
        for (const pt of localPts) {
          this.tmpFootPos.copy(pt);
          footRaw.localToWorld(this.tmpFootPos);
          this.mountGroup.worldToLocal(this.tmpFootPos);
          if (this.tmpFootPos.y < minShoeLocalY) minShoeLocalY = this.tmpFootPos.y;
        }
      };
      sampleFootSoles(this.leftFootRaw, this.leftFootSoleLocalPts);
      sampleFootSoles(this.rightFootRaw, this.rightFootSoleLocalPts);
      if (this.leftToesRaw && this.leftToeSoleLocalPt) {
        this.tmpFootPos.copy(this.leftToeSoleLocalPt);
        this.leftToesRaw.localToWorld(this.tmpFootPos);
        this.mountGroup.worldToLocal(this.tmpFootPos);
        if (this.tmpFootPos.y < minShoeLocalY) minShoeLocalY = this.tmpFootPos.y;
      }
      if (this.rightToesRaw && this.rightToeSoleLocalPt) {
        this.tmpFootPos.copy(this.rightToeSoleLocalPt);
        this.rightToesRaw.localToWorld(this.tmpFootPos);
        this.mountGroup.worldToLocal(this.tmpFootPos);
        if (this.tmpFootPos.y < minShoeLocalY) minShoeLocalY = this.tmpFootPos.y;
      }
      if (Number.isFinite(minShoeLocalY)) {
        const floorYInMount = this.getLocalFloorY() - this.mountLocalPos.y;
        const corr = computeDualSidedFloorCorrection({
          minSoleY: minShoeLocalY,
          targetFloorY: floorYInMount + 0.008,
          jogWeight: locomotionJogWeight,
          heightRatio: this.locomotionMixer?.getHeightRatio() ?? 1.9,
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

    // Exact 6-point heel/mid-sole/toe-tip live floor clamp for bespoke furniture poses
    // (beanbag, floor chess, crouch-petting): preserves exact calibrated floor clamp.
    if (
      !useVrmLocomotion &&
      (this.locomotionMode === "crouching_pet_dog" ||
        this.locomotionMode === "seated_beanbag" ||
        this.locomotionMode === "seated_floor_chess") &&
      (this.leftFootRaw || this.rightFootRaw)
    ) {
      this.mountGroup.updateMatrixWorld(true);
      let minShoeLocalY = Infinity;
      const sampleFootSoles = (footRaw: THREE.Object3D | null, localPts: THREE.Vector3[]) => {
        if (!footRaw) return;
        for (const pt of localPts) {
          this.tmpFootPos.copy(pt);
          footRaw.localToWorld(this.tmpFootPos);
          this.mountGroup.worldToLocal(this.tmpFootPos);
          if (this.tmpFootPos.y < minShoeLocalY) minShoeLocalY = this.tmpFootPos.y;
        }
      };
      sampleFootSoles(this.leftFootRaw, this.leftFootSoleLocalPts);
      sampleFootSoles(this.rightFootRaw, this.rightFootSoleLocalPts);
      if (this.leftToesRaw && this.leftToeSoleLocalPt) {
        this.tmpFootPos.copy(this.leftToeSoleLocalPt);
        this.leftToesRaw.localToWorld(this.tmpFootPos);
        this.mountGroup.worldToLocal(this.tmpFootPos);
        if (this.tmpFootPos.y < minShoeLocalY) minShoeLocalY = this.tmpFootPos.y;
      }
      if (this.rightToesRaw && this.rightToeSoleLocalPt) {
        this.tmpFootPos.copy(this.rightToeSoleLocalPt);
        this.rightToesRaw.localToWorld(this.tmpFootPos);
        this.mountGroup.worldToLocal(this.tmpFootPos);
        if (this.tmpFootPos.y < minShoeLocalY) minShoeLocalY = this.tmpFootPos.y;
      }
      // In Seiza kneeling at the low chess table, scaled kneecap & shin mesh also contact the oak floor
      if (this.locomotionMode === "seated_floor_chess") {
        const kneePadRadius = 0.066 * this.vrmScale;
        const shinAnkleRadius = 0.042 * this.vrmScale;
        for (const kneeRaw of [this.leftKneeRaw, this.rightKneeRaw]) {
          if (!kneeRaw) continue;
          kneeRaw.getWorldPosition(this.tmpFootPos);
          this.mountGroup.worldToLocal(this.tmpFootPos);
          const kneeBottomY = this.tmpFootPos.y - kneePadRadius;
          if (kneeBottomY < minShoeLocalY) minShoeLocalY = kneeBottomY;
        }
        for (const footRaw of [this.leftFootRaw, this.rightFootRaw]) {
          if (!footRaw) continue;
          footRaw.getWorldPosition(this.tmpFootPos);
          this.mountGroup.worldToLocal(this.tmpFootPos);
          const ankleBottomY = this.tmpFootPos.y - shinAnkleRadius;
          if (ankleBottomY < minShoeLocalY) minShoeLocalY = ankleBottomY;
        }
      }

      if (Number.isFinite(minShoeLocalY)) {
        const floorYInMount = this.getLocalFloorY() - this.mountLocalPos.y;
        const margin = 0.012;
        if (useVrmLocomotion) {
          const corr = computeDualSidedFloorCorrection({
            minSoleY: minShoeLocalY,
            targetFloorY: floorYInMount + 0.008,
            jogWeight: locomotionJogWeight,
            heightRatio: this.locomotionMixer?.getHeightRatio() ?? 1.9,
            dt,
          });
          if (Math.abs(corr) > 1e-5) {
            this.locomotionFloorOffsetY += corr;
            this.vrm.scene.position.y = this.locomotionFloorOffsetY;
          }
        } else if (this.locomotionMode === "crouching_pet_dog") {
          const desiredY = this.vrm.scene.position.y + (floorYInMount + 0.008 - minShoeLocalY);
          this.crouchGroundOffsetY = THREE.MathUtils.clamp(desiredY, standY - 0.95, standY + 0.14);
          this.vrm.scene.position.y = this.crouchGroundOffsetY;
        } else if (minShoeLocalY < floorYInMount + margin) {
          // One-way upward floor clamp: keep heel & toe soles strictly above the oak floor planks
          const lift = floorYInMount + margin - minShoeLocalY;
          this.vrm.scene.position.y += Math.min(0.45, lift);
        }
        this.vrm.scene.updateMatrixWorld(true);
      }
    }

    // Anchor the 3D open hardcover book strictly on the palm-facing normal side of both palms
    // (`leftMiddleProximal` / `rightMiddleProximal`) so the blue back cover sits flush atop all 10 fingers
    // with ZERO fingers poking through the cream pages and full clearance above the desktop (Y=1.164).
    // When waving hello (`waveWeight > 0`), smoothly hand the open book cleanly onto the RIGHT palm
    // so the book rests on the right side instead of flying into the face/chest!
    if (this.openBook.group.visible) {
      const bookTiltX = -0.74 + breath * 0.015;
      const bookYawY = THREE.MathUtils.lerp(Math.sin(t * 0.5) * 0.02, 0.08, waveWeight);
      this.openBook.group.rotation.set(bookTiltX, bookYawY, 0, "YXZ");
      if (this.leftPalmRaw && this.rightPalmRaw) {
        this.mountGroup.updateMatrixWorld(true);
        this.leftPalmRaw.getWorldPosition(this.tmpVec);
        this.rightPalmRaw.getWorldPosition(this.tmpVec2);
        this.mountGroup.worldToLocal(this.tmpVec);
        this.mountGroup.worldToLocal(this.tmpVec2);

        // Book up-normal (pointing from back cover toward cream pages & eyes) & local +X right-page axis
        this.tmpVec3.set(0, 1, 0).applyEuler(this.openBook.group.rotation);
        this.tmpVec4.set(1, 0, 0).applyEuler(this.openBook.group.rotation);

        // 1) Normal two-hand reading position (rock-steady in left palm while right hand nudges a page turn)
        const rightWeight = 0.5 * (1 - pageLift);
        const leftWeight = 1 - rightWeight;
        const twoX =
          (pageLift > 0.01 ? 0 : (this.tmpVec.x + this.tmpVec2.x) * 0.5) + this.tmpVec3.x * 0.016;
        const twoY =
          Math.max(1.36, this.tmpVec.y * leftWeight + this.tmpVec2.y * rightWeight + this.tmpVec3.y * 0.016);
        const twoZ =
          Math.min(0.76, this.tmpVec.z * leftWeight + this.tmpVec2.z * rightWeight + this.tmpVec3.z * 0.016);

        // 2) Right-hand cradle position during greeting wave (right palm centered under right blue back cover)
        const rightHoldX = this.tmpVec2.x + this.tmpVec4.x * 0.08 + this.tmpVec3.x * 0.032;
        const rightHoldY = Math.max(1.36, this.tmpVec2.y + this.tmpVec4.y * 0.08 + this.tmpVec3.y * 0.032);
        const rightHoldZ = Math.min(0.8, this.tmpVec2.z + this.tmpVec4.z * 0.08 + this.tmpVec3.z * 0.032);

        this.openBook.group.position.set(
          THREE.MathUtils.lerp(twoX, rightHoldX, waveWeight),
          THREE.MathUtils.lerp(twoY, rightHoldY, waveWeight),
          THREE.MathUtils.lerp(twoZ, rightHoldZ, waveWeight),
        );
      } else {
        this.openBook.group.position.set(0, 1.46 + breath * 0.012, this.seatHipZ + 0.44);
      }
    }

    // Gravity-stabilize the hand-mounted coffee mug after VRM bone matrices update so the cup
    // ALWAYS stays upright (dark coffee facing the ceiling) and gently tilts toward lips on sip!
    if (this.coffeeMug.visible && this.rightHandRaw) {
      this.rightHandRaw.updateWorldMatrix(true, false);
      this.rightHandRaw.getWorldQuaternion(this.tmpQuat);
      this.mountGroup.getWorldQuaternion(this.tmpQuat2);
      const sipCycle = Math.max(0, Math.sin(t * 0.65 - 0.6));
      const sip = sipCycle * sipCycle;
      // Target world orientation: upright relative to room, handle toward avatar's right-back, gentle sip tilt
      this.tmpEuler.set(-sip * 0.34, Math.PI * 0.18, 0, "YXZ");
      const desiredWorldQuat = this.tmpQuat2.multiply(new THREE.Quaternion().setFromEuler(this.tmpEuler));
      this.coffeeMug.quaternion.copy(this.tmpQuat).invert().multiply(desiredWorldQuat);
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
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
    };

    disposeGroup(this.openBook.group);
    disposeGroup(this.coffeeMug);
    disposeGroup(this.headphones);
    disposeGroup(this.glasses);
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
