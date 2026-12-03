import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { VRM, VRMHumanBoneName } from "@pixiv/three-vrm";
import {
  createVRMAnimationClip,
  VRMAnimationLoaderPlugin,
  VRMLookAtQuaternionProxy,
  type VRMAnimation,
} from "@pixiv/three-vrm-animation";
import { mapCanonicalVrmEuler } from "./studyAvatarModel";

export const VRM_LOCOMOTION_ASSETS = {
  idle: "./animations/idle.vrma",
  walk: "./animations/walk.vrma",
  jog: "./animations/jog.vrma",
  idleTalking: "./animations/idle_talking.vrma",
} as const;

export type VrmLocomotionClipKey = keyof typeof VRM_LOCOMOTION_ASSETS;

/** Exact measured planted-foot stance speed of symmetrized CMU `07_01` `walk.vrma` (`1.30 m/s`). */
export const WALK_CLIP_NATURAL_SPEED_MPS = 1.3;

/** Exact measured planted-foot stance speed of symmetrized CMU `16_35` `jog.vrma` (`2.29 m/s`). */
export const JOG_CLIP_NATURAL_SPEED_MPS = 2.29;

/** Reference rest hip height in the source CC0 Quaternius rig (meters). */
export const VRMA_REFERENCE_HIPS_Y = 0.9167;

export interface VrmLocomotionAssetBundle {
  idle: VRMAnimation;
  walk: VRMAnimation;
  jog: VRMAnimation;
  idleTalking: VRMAnimation;
}

export interface LocomotionBlendInput {
  /** Current horizontal movement speed normalized into canonical 1:1 human meters/sec. */
  normalizedSpeed: number;
  /** When idle (not moving), prefer conversational talking idle animation (e.g., chatting / guiding). */
  preferTalkingIdle?: boolean;
}

export interface LocomotionBlendState {
  idleWeight: number;
  talkingWeight: number;
  walkWeight: number;
  jogWeight: number;
  walkTimeScale: number;
  jogTimeScale: number;
  /** True while blending between walk and jog so gait phases stay locked in unison. */
  syncWalkJogPhase: boolean;
  /** Normalized blend factor (0 = full idle, 1 = full walk/jog). */
  movingWeight: number;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Pure 1D velocity-driven locomotion blend tree (`Idle / IdleTalking ↔ Walk ↔ Jog`)
 * with physical stride-locked `timeScale` so shoes never skate or shuffle.
 */
export function computeLocomotionBlendState(input: LocomotionBlendInput): LocomotionBlendState {
  const speed = Number.isFinite(input.normalizedSpeed) ? Math.max(0, input.normalizedSpeed) : 0;
  const preferTalking = Boolean(input.preferTalkingIdle);

  const IDLE_END = 0.05;
  const WALK_FULL = 0.55;
  const JOG_START = 1.72;
  const JOG_FULL = 2.25;

  const moveRatio = smoothstep01(IDLE_END, WALK_FULL, speed);
  const jogRatio = smoothstep01(JOG_START, JOG_FULL, speed);

  const restWeight = 1 - moveRatio;
  const idleWeight = preferTalking ? 0 : restWeight;
  const talkingWeight = preferTalking ? restWeight : 0;
  const walkWeight = moveRatio * (1 - jogRatio);
  const jogWeight = moveRatio * jogRatio;

  // Match playback cadence to exact planted-foot stance velocities (`1.30 m/s` walk, `2.29 m/s` jog)
  const walkTimeScale = THREE.MathUtils.clamp(
    speed / WALK_CLIP_NATURAL_SPEED_MPS,
    0.68,
    1.42,
  );
  const jogTimeScale = THREE.MathUtils.clamp(
    speed / JOG_CLIP_NATURAL_SPEED_MPS,
    0.78,
    1.32,
  );

  return {
    idleWeight,
    talkingWeight,
    walkWeight,
    jogWeight,
    walkTimeScale,
    jogTimeScale,
    syncWalkJogPhase: walkWeight > 0.01 && jogWeight > 0.01,
    movingWeight: moveRatio,
  };
}

export interface TurnAlignedVelocityInput {
  velX: number;
  velZ: number;
  desiredDirX: number;
  desiredDirZ: number;
  targetSpeed: number;
  currentYaw: number;
  dt: number;
  accelRate?: number;
  decelRate?: number;
}

export interface TurnAlignedVelocityResult {
  velX: number;
  velZ: number;
  speed: number;
  targetYaw: number | null;
}

/**
 * Computes smooth inertial ground velocity with turn-alignment speed throttling:
 * - Eliminates hard square-wave start/stop sliding between world movement and animation blend
 * - Throttles displacement during sharp ~180° reversals so the character pivots cleanly in place
 *   before striding forward instead of briefly moonwalking backward.
 */
export function computeTurnAlignedVelocityStep(
  input: TurnAlignedVelocityInput,
): TurnAlignedVelocityResult {
  const safeDt = Number.isFinite(input.dt) && input.dt > 0 ? Math.min(0.05, input.dt) : 0.016;
  const accelRate = input.accelRate ?? 13.5;
  const decelRate = input.decelRate ?? 11.5;
  const dirLen = Math.hypot(input.desiredDirX, input.desiredDirZ);

  if (dirLen < 1e-4 || input.targetSpeed <= 1e-4) {
    const brake = 1 - Math.exp(-decelRate * safeDt);
    let nextX = THREE.MathUtils.lerp(input.velX, 0, brake);
    let nextZ = THREE.MathUtils.lerp(input.velZ, 0, brake);
    let speed = Math.hypot(nextX, nextZ);
    if (speed < 0.025) {
      nextX = 0;
      nextZ = 0;
      speed = 0;
    }
    return { velX: nextX, velZ: nextZ, speed, targetYaw: null };
  }

  const nx = input.desiredDirX / dirLen;
  const nz = input.desiredDirZ / dirLen;
  const targetYaw = Math.atan2(nx, nz);

  let yawErr = ((targetYaw - input.currentYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (yawErr < -Math.PI) yawErr += Math.PI * 2;
  const absErr = Math.abs(yawErr);

  // Smoothly reduce ground travel during sharp (>60°) turns so character pivots cleanly on feet
  const turnAlign = Math.max(0.18, Math.cos(Math.min(Math.PI, absErr) * 0.65));
  const goalSpeed = input.targetSpeed * turnAlign;
  const goalVx = nx * goalSpeed;
  const goalVz = nz * goalSpeed;

  const curSpeed = Math.hypot(input.velX, input.velZ);
  const rate = goalSpeed >= curSpeed ? accelRate : decelRate;
  const damp = 1 - Math.exp(-rate * safeDt);
  const nextX = THREE.MathUtils.lerp(input.velX, goalVx, damp);
  const nextZ = THREE.MathUtils.lerp(input.velZ, goalVz, damp);
  return {
    velX: nextX,
    velZ: nextZ,
    speed: Math.hypot(nextX, nextZ),
    targetYaw,
  };
}

export interface PolylinePointXZ {
  x: number;
  z: number;
}

/**
 * Advances a mutable waypoint polyline whenever the character reaches a corner OR smoothly
 * rounds past a corner onto the next segment (preventing pure-pursuit corner-orbit deadlocks).
 */
export function advancePurePursuitPath<T extends PolylinePointXZ>(
  curX: number,
  curZ: number,
  path: T[],
  popRadius: number,
  lookaheadDist: number,
): void {
  const maxCorridor = Math.max(popRadius, lookaheadDist) * 1.15;
  while (path.length > 1) {
    const wp0 = path[0]!;
    const wp1 = path[1]!;
    if (Math.hypot(wp0.x - curX, wp0.z - curZ) <= popRadius) {
      path.shift();
      continue;
    }
    const segX = wp1.x - wp0.x;
    const segZ = wp1.z - wp0.z;
    const segLenSq = segX * segX + segZ * segZ;
    if (segLenSq < 1e-6) {
      path.shift();
      continue;
    }
    // Check if the character has already rounded past wp0 onto the outgoing segment wp0 -> wp1
    const proj = ((curX - wp0.x) * segX + (curZ - wp0.z) * segZ) / segLenSq;
    if (proj >= 0) {
      const clampedT = Math.min(1, proj);
      const closestX = wp0.x + segX * clampedT;
      const closestZ = wp0.z + segZ * clampedT;
      if (Math.hypot(curX - closestX, curZ - closestZ) <= maxCorridor) {
        path.shift();
        continue;
      }
    }
    break;
  }
}

/**
 * Pure-pursuit lookahead target along a waypoint polyline so click-to-walk and autonomous
 * shelf-roaming curve smoothly around corners without 45-degree waypoint velocity dips.
 */
export function samplePurePursuitLookahead(
  curX: number,
  curZ: number,
  path: readonly PolylinePointXZ[],
  lookaheadDist: number,
): PolylinePointXZ | null {
  if (path.length === 0) return null;
  let prevX = curX;
  let prevZ = curZ;
  let remaining = Math.max(0.05, lookaheadDist);

  for (let i = 0; i < path.length; i++) {
    const wp = path[i]!;
    const segDx = wp.x - prevX;
    const segDz = wp.z - prevZ;
    const segLen = Math.hypot(segDx, segDz);
    if (segLen >= remaining && segLen > 1e-5) {
      const t = remaining / segLen;
      return { x: prevX + segDx * t, z: prevZ + segDz * t };
    }
    remaining -= segLen;
    prevX = wp.x;
    prevZ = wp.z;
  }

  const last = path[path.length - 1]!;
  return { x: last.x, z: last.z };
}

export interface DualSidedFloorCorrectionInput {
  minSoleY: number;
  targetFloorY: number;
  jogWeight: number;
  heightRatio: number;
  dt: number;
}

/**
 * Computes a world-space Y adjustment for `vrm.scene.position.y` that BOTH:
 * - Immediately prevents shoe soles from clipping below `targetFloorY`
 * - Smoothly keeps the lowest stance shoe seated flush on `targetFloorY` during idle & walk
 *   (eliminating mid-stride floating while preserving natural airborne flight during jog).
 */
export function computeDualSidedFloorCorrection(input: DualSidedFloorCorrectionInput): number {
  const { minSoleY, targetFloorY, jogWeight, dt } = input;
  if (!Number.isFinite(minSoleY) || !Number.isFinite(targetFloorY)) return 0;
  const safeRatio = Number.isFinite(input.heightRatio) && input.heightRatio > 0.2 ? input.heightRatio : 1;
  const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(0.08, dt) : 0.016;

  const delta = targetFloorY - minSoleY;
  // Hard anti-penetration clamp upward
  if (delta > 0) {
    return Math.min(0.28 * safeRatio, delta);
  }

  // During idle & walking, at least one foot is always supporting body weight on the floor.
  // During jogging, allow a brief natural airborne flight clearance up to ~5.2cm (scaled).
  const maxAirClearance = jogWeight > 0.25 ? 0.052 * safeRatio * Math.min(1, jogWeight) : 0;
  const excessLift = -delta - maxAirClearance;
  if (excessLift <= 0.0005) return 0;

  const pullDamp = 1 - Math.exp(-16 * safeDt);
  return -Math.min(0.22 * safeRatio, excessLift * pullDamp);
}

function fetchLocalBinary(relPath: string): Promise<ArrayBuffer> {
  const url = new URL(relPath, window.location.href).href;
  if (window.location.protocol === "file:") {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", url, true);
      xhr.responseType = "arraybuffer";
      xhr.onload = () => {
        if ((xhr.status === 200 || xhr.status === 0) && xhr.response instanceof ArrayBuffer) {
          resolve(xhr.response);
        } else {
          reject(new Error(`无法读取动作文件 ${relPath} (status ${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error(`无法读取动作文件 ${relPath}`));
      xhr.send();
    });
  }
  return fetch(url, { cache: "no-store" }).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status} 加载动作文件失败: ${relPath}`);
    return res.arrayBuffer();
  });
}

let sharedBundlePromise: Promise<VrmLocomotionAssetBundle> | null = null;

/**
 * Loads and caches all bundled CC0 `.vrma` locomotion clips once across the entire session.
 */
export function loadSharedVrmLocomotionBundle(): Promise<VrmLocomotionAssetBundle> {
  if (!sharedBundlePromise) {
    sharedBundlePromise = (async () => {
      const loader = new GLTFLoader();
      loader.register((parser) => new VRMAnimationLoaderPlugin(parser));

      const loadOne = async (relPath: string): Promise<VRMAnimation> => {
        const buffer = await fetchLocalBinary(relPath);
        const gltf = await loader.parseAsync(buffer, "");
        const anims = gltf.userData.vrmAnimations as VRMAnimation[] | undefined;
        if (!anims || anims.length === 0) {
          throw new Error(`VRMA 文件缺少有效动作数据: ${relPath}`);
        }
        return anims[0]!;
      };

      const [idle, walk, jog, idleTalking] = await Promise.all([
        loadOne(VRM_LOCOMOTION_ASSETS.idle),
        loadOne(VRM_LOCOMOTION_ASSETS.walk),
        loadOne(VRM_LOCOMOTION_ASSETS.jog),
        loadOne(VRM_LOCOMOTION_ASSETS.idleTalking),
      ]);
      return { idle, walk, jog, idleTalking };
    })().catch((err) => {
      sharedBundlePromise = null;
      throw err;
    });
  }
  return sharedBundlePromise;
}

export interface VrmLocomotionUpdateOptions {
  /** Actual horizontal world-space velocity (world units / sec). */
  worldSpeed: number;
  /** Prefer conversational idle clip when stopped (e.g., chatting / presenting a book). */
  preferTalkingIdle?: boolean;
  /** Current yaw angular velocity (rad / sec) for subtle torso banking into turns. */
  turnRateRadPerSec?: number;
  /** Fired right as each heel/foot strikes the oak floor (`intensity` in `0..1`). */
  onFootstep?: (intensity: number) => void;
}

/**
 * Real-time `@pixiv/three-vrm-animation` locomotion blend controller shared by the
 * 3D Library and 3D Study Room. Drives all 52 humanoid bones cleanly via `THREE.AnimationMixer`
 * with velocity-filtered `Idle ↔ Walk ↔ Jog` blending, phase-locked stride transitions,
 * subtle turn banking, and safe deactivation for custom seated poses.
 */
export class VrmLocomotionMixer {
  private readonly vrm: VRM;
  private readonly isVrm0: boolean;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions: Record<VrmLocomotionClipKey, THREE.AnimationAction>;
  private readonly walkDuration: number;
  private readonly jogDuration: number;
  private readonly restHipsPos: THREE.Vector3;

  private heightRatio = 1;
  private active = false;
  private smoothNormalizedSpeed = 0;
  private smoothTurnBank = 0;
  private lastBlend: LocomotionBlendState = computeLocomotionBlendState({ normalizedSpeed: 0 });
  private smoothTalkingBlend = 0;
  private idleSettledSec = 1;
  private prevGaitPhase = 0;
  private footstepCooldownSec = 0;

  private readonly tmpEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly tmpQuat = new THREE.Quaternion();
  /**
   * Pure mixer-output quaternions captured before any post-mixer procedural overlay mutates a bone.
   * Restored right before the next `mixer.update()` so Three.js `PropertyMixer` caching on static
   * or constant tracks (e.g., `spine`) NEVER accumulates frame-over-frame!
   */
  private readonly savedMixerQuats = new Map<VRMHumanBoneName, THREE.Quaternion>();

  constructor(vrm: VRM, bundle: VrmLocomotionAssetBundle, vrmScale: number) {
    this.vrm = vrm;
    this.isVrm0 = vrm.meta?.metaVersion === "0";

    // Attach VRMLookAtQuaternionProxy proactively to suppress Pixiv's auto-create console warning
    if (vrm.lookAt) {
      const existing = vrm.scene.children.find((obj) => obj instanceof VRMLookAtQuaternionProxy);
      if (!existing) {
        const proxy = new VRMLookAtQuaternionProxy(vrm.lookAt);
        proxy.name = "VRMLookAtQuaternionProxy";
        vrm.scene.add(proxy);
      } else if (!existing.name) {
        existing.name = "VRMLookAtQuaternionProxy";
      }
    }

    const restHipsArr = vrm.humanoid.normalizedRestPose.hips?.position ?? [0, 0.92, 0];
    this.restHipsPos = new THREE.Vector3(restHipsArr[0], restHipsArr[1], restHipsArr[2]);
    this.setVrmScale(vrmScale);

    this.mixer = new THREE.AnimationMixer(vrm.scene);

    const makeAction = (anim: VRMAnimation, initialWeight: number): THREE.AnimationAction => {
      const clip = createVRMAnimationClip(anim, vrm);
      const action = this.mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.enabled = true;
      action.setEffectiveWeight(initialWeight);
      action.play();
      return action;
    };

    this.actions = {
      idle: makeAction(bundle.idle, 1),
      walk: makeAction(bundle.walk, 0),
      jog: makeAction(bundle.jog, 0),
      idleTalking: makeAction(bundle.idleTalking, 0),
    };
    this.walkDuration = Math.max(0.2, bundle.walk.duration);
    this.jogDuration = Math.max(0.2, bundle.jog.duration);
  }

  public setVrmScale(vrmScale: number): void {
    const safeScale = Number.isFinite(vrmScale) && vrmScale > 0.1 ? vrmScale : 1;
    const hipsY = Math.max(0.35, this.restHipsPos.y);
    this.heightRatio = (safeScale * hipsY) / VRMA_REFERENCE_HIPS_Y;
  }

  public getHeightRatio(): number {
    return this.heightRatio;
  }

  public getLastBlendState(): LocomotionBlendState {
    return this.lastBlend;
  }

  public isActive(): boolean {
    return this.active;
  }

  public activate(): void {
    if (this.active) return;
    this.active = true;
    this.smoothNormalizedSpeed = 0;
    this.smoothTurnBank = 0;
    this.actions.idle.enabled = true;
    this.actions.walk.enabled = true;
    this.actions.jog.enabled = true;
    this.actions.idleTalking.enabled = true;
    this.actions.idle.setEffectiveWeight(1);
    this.actions.walk.setEffectiveWeight(0);
    this.actions.jog.setEffectiveWeight(0);
    this.actions.idleTalking.setEffectiveWeight(0);
    this.actions.idle.play();
    this.actions.walk.play();
    this.actions.jog.play();
    this.actions.idleTalking.play();
  }

  /**
   * Cleanly yields skeletal control back to custom seated/furniture poses (Study Room chair,
   * beanbag, bed, chess seiza, dog petting) and resets hips translation/rotation to rest pose.
   */
  /**
   * Restores every bone touched by post-mixer overlays back to its exact pure-mixer quaternion
   * so Three.js `PropertyMixer` never skips an overwrite and accumulates additive deltas.
   */
  private restoreSavedMixerQuats(): void {
    if (this.savedMixerQuats.size === 0) return;
    for (const [boneName, savedQuat] of this.savedMixerQuats.entries()) {
      const node = this.vrm.humanoid.getNormalizedBoneNode(boneName);
      if (node) {
        node.quaternion.copy(savedQuat);
      }
    }
    this.savedMixerQuats.clear();
  }

  private captureBaseMixerQuat(boneName: VRMHumanBoneName, node: THREE.Object3D): void {
    if (!this.savedMixerQuats.has(boneName)) {
      this.savedMixerQuats.set(boneName, node.quaternion.clone());
    }
  }

  /**
   * Safely multiplies a canonical VRM 1.0 Euler delta onto a bone after `update()`,
   * automatically restoring the pure mixer quaternion before the next frame's `mixer.update()`.
   */
  public applyPostMixerAdditiveEuler(
    boneName: VRMHumanBoneName,
    rx: number,
    ry: number,
    rz: number,
  ): void {
    const node = this.vrm.humanoid.getNormalizedBoneNode(boneName);
    if (!node) return;
    this.captureBaseMixerQuat(boneName, node);
    const [mrx, mry, mrz] = mapCanonicalVrmEuler(rx, ry, rz, this.isVrm0);
    this.tmpEuler.set(mrx, mry, mrz, "YXZ");
    this.tmpQuat.setFromEuler(this.tmpEuler);
    node.quaternion.multiply(this.tmpQuat);
  }

  /**
   * Safely slerps a bone toward a canonical VRM 1.0 Euler target after `update()` (e.g., wave),
   * automatically restoring the pure mixer quaternion before the next frame's `mixer.update()`.
   */
  public slerpPostMixerEuler(
    boneName: VRMHumanBoneName,
    rx: number,
    ry: number,
    rz: number,
    weight: number,
  ): void {
    if (weight <= 0) return;
    const node = this.vrm.humanoid.getNormalizedBoneNode(boneName);
    if (!node) return;
    this.captureBaseMixerQuat(boneName, node);
    const [mrx, mry, mrz] = mapCanonicalVrmEuler(rx, ry, rz, this.isVrm0);
    this.tmpEuler.set(mrx, mry, mrz, "YXZ");
    this.tmpQuat.setFromEuler(this.tmpEuler);
    node.quaternion.slerp(this.tmpQuat, Math.min(1, weight));
  }

  public deactivateAndRestoreRestHips(): void {
    if (!this.active) return;
    this.restoreSavedMixerQuats();
    this.active = false;
    this.smoothNormalizedSpeed = 0;
    this.smoothTurnBank = 0;
    this.smoothTalkingBlend = 0;
    this.mixer.stopAllAction();

    const hips = this.vrm.humanoid.getNormalizedBoneNode("hips");
    if (hips) {
      hips.position.copy(this.restHipsPos);
      hips.quaternion.identity();
    }
    // Reset extra mocap bones that bespoke Study Room seated poses do not explicitly animate
    const extraResetBones = [
      "upperChest",
      "leftToes",
      "rightToes",
      "leftThumbMetacarpal",
      "leftThumbProximal",
      "leftThumbDistal",
      "leftIndexDistal",
      "leftMiddleDistal",
      "leftRingIntermediate",
      "leftRingDistal",
      "leftLittleIntermediate",
      "leftLittleDistal",
      "rightIndexDistal",
      "rightMiddleDistal",
      "rightRingIntermediate",
      "rightRingDistal",
      "rightLittleIntermediate",
      "rightLittleDistal",
    ] as const;
    for (const boneName of extraResetBones) {
      const node = this.vrm.humanoid.getNormalizedBoneNode(boneName);
      if (node) node.quaternion.identity();
    }
  }

  public update(dt: number, options: VrmLocomotionUpdateOptions): LocomotionBlendState {
    if (!this.active) {
      this.activate();
    }
    const safeDt = Math.min(0.05, Math.max(0.0001, dt));
    const targetNormSpeed = Math.max(0, options.worldSpeed) / Math.max(0.25, this.heightRatio);

    // Fast tracking of inertial ground velocity so legs stay tightly locked to physical movement
    const speedRate = targetNormSpeed > this.smoothNormalizedSpeed ? 16 : 12;
    this.smoothNormalizedSpeed = THREE.MathUtils.lerp(
      this.smoothNormalizedSpeed,
      targetNormSpeed,
      1 - Math.exp(-speedRate * safeDt),
    );
    if (targetNormSpeed < 0.01 && this.smoothNormalizedSpeed < 0.015) {
      this.smoothNormalizedSpeed = 0;
    }

    // Reset walk cycle cleanly to neutral passing/step-out phase (`u = 0.24`, both feet near center)
    // after standing still so step #1 flows effortlessly out of idle without a sudden wide leg split
    if (this.smoothNormalizedSpeed < 0.04) {
      this.idleSettledSec = Math.min(2, this.idleSettledSec + safeDt);
    } else {
      if (this.idleSettledSec >= 0.18) {
        const startPhase = 0.24;
        this.actions.walk.time = startPhase * this.walkDuration;
        this.actions.jog.time = startPhase * this.jogDuration;
        this.prevGaitPhase = startPhase;
      }
      this.idleSettledSec = 0;
    }

    const rawBlend = computeLocomotionBlendState({
      normalizedSpeed: this.smoothNormalizedSpeed,
      preferTalkingIdle: false,
    });

    // Smoothly blend between calm idle and conversational idle when stopped
    const targetTalk = options.preferTalkingIdle ? 1 : 0;
    this.smoothTalkingBlend = THREE.MathUtils.lerp(
      this.smoothTalkingBlend,
      targetTalk,
      1 - Math.exp(-5.5 * safeDt),
    );
    const restWeight = rawBlend.idleWeight + rawBlend.talkingWeight;
    const idleWeight = restWeight * (1 - this.smoothTalkingBlend);
    const talkingWeight = restWeight * this.smoothTalkingBlend;

    this.lastBlend = {
      ...rawBlend,
      idleWeight,
      talkingWeight,
    };

    // Apply blend weights & stride-locked playback rates
    this.actions.idle.setEffectiveWeight(idleWeight);
    this.actions.idleTalking.setEffectiveWeight(talkingWeight);
    this.actions.walk.setEffectiveWeight(rawBlend.walkWeight);
    this.actions.jog.setEffectiveWeight(rawBlend.jogWeight);

    this.actions.idle.setEffectiveTimeScale(1);
    this.actions.idleTalking.setEffectiveTimeScale(1);

    if (rawBlend.syncWalkJogPhase) {
      // Phase-synchronize walk and jog clips during crossfade so legs never cancel out
      const jogRatio = rawBlend.jogWeight / Math.max(1e-4, rawBlend.walkWeight + rawBlend.jogWeight);
      const syncedDuration = THREE.MathUtils.lerp(this.walkDuration, this.jogDuration, jogRatio);
      const speedScale = THREE.MathUtils.lerp(rawBlend.walkTimeScale, rawBlend.jogTimeScale, jogRatio);
      this.actions.walk.setEffectiveTimeScale((this.walkDuration / syncedDuration) * speedScale);
      this.actions.jog.setEffectiveTimeScale((this.jogDuration / syncedDuration) * speedScale);
      const walkPhase = (this.actions.walk.time % this.walkDuration) / this.walkDuration;
      this.actions.jog.time = walkPhase * this.jogDuration;
    } else {
      this.actions.walk.setEffectiveTimeScale(rawBlend.walkTimeScale);
      this.actions.jog.setEffectiveTimeScale(rawBlend.jogTimeScale);
    }

    // CRITICAL: Restore pure mixer quaternions from last frame BEFORE stepping AnimationMixer
    // so static/constant tracks (like `spine`) never accumulate post-mixer deltas across frames!
    this.restoreSavedMixerQuats();
    this.mixer.update(safeDt);

    // Emit phase-locked footstep events right at phase-aligned Right (`0.02`) & Left (`0.52`) heel strikes
    this.footstepCooldownSec = Math.max(0, this.footstepCooldownSec - safeDt);
    const useJogClock = rawBlend.jogWeight > rawBlend.walkWeight;
    const activeDur = useJogClock ? this.jogDuration : this.walkDuration;
    const activeTime = useJogClock ? this.actions.jog.time : this.actions.walk.time;
    const curPhase = ((activeTime % activeDur) + activeDur) % activeDur / activeDur;
    if (options.onFootstep && rawBlend.movingWeight > 0.32 && this.footstepCooldownSec <= 0) {
      const crossed = (mark: number) =>
        this.prevGaitPhase <= curPhase
          ? this.prevGaitPhase < mark && curPhase >= mark
          : this.prevGaitPhase < mark || curPhase >= mark;
      if (crossed(0.02) || crossed(0.52)) {
        this.footstepCooldownSec = 0.22;
        const intensity = Math.min(1, 0.35 + rawBlend.walkWeight * 0.28 + rawBlend.jogWeight * 0.65);
        options.onFootstep(intensity);
      }
    }
    this.prevGaitPhase = curPhase;

    // Subtle posture uplift ONLY for Quaternius `idleTalking` (whose mannequin rest spine leans forward);
    // CMU optical mocap `walk` & `jog` and our custom `idle` already carry authentic human upright poise!
    if (talkingWeight > 0.005) {
      this.applyPostMixerAdditiveEuler("upperChest", -0.155 * talkingWeight, 0, 0);
      this.applyPostMixerAdditiveEuler("neck", 0.068 * talkingWeight, 0, 0);
      this.applyPostMixerAdditiveEuler("head", -0.052 * talkingWeight, 0, 0);
    }

    // Subtle additive torso lean into turns while moving, with vestibular head horizon leveling
    // so the head always stays poised and level instead of tilting sideways on turns.
    const targetBank =
      rawBlend.movingWeight > 0.15 && Number.isFinite(options.turnRateRadPerSec)
        ? THREE.MathUtils.clamp(-(options.turnRateRadPerSec ?? 0) * 0.018, -0.055, 0.055) *
          rawBlend.movingWeight
        : 0;
    this.smoothTurnBank = THREE.MathUtils.lerp(
      this.smoothTurnBank,
      targetBank,
      1 - Math.exp(-9 * safeDt),
    );
    if (Math.abs(this.smoothTurnBank) > 0.001) {
      this.applyPostMixerAdditiveEuler("spine", 0, 0, this.smoothTurnBank * 0.5);
      this.applyPostMixerAdditiveEuler("chest", 0, 0, this.smoothTurnBank * 0.5);
      // Counter-roll neck/head so gaze stays naturally level with the horizon
      this.applyPostMixerAdditiveEuler("neck", 0, 0, -this.smoothTurnBank * 0.45);
      this.applyPostMixerAdditiveEuler("head", 0, 0, -this.smoothTurnBank * 0.45);
    }

    return this.lastBlend;
  }

  public dispose(): void {
    this.deactivateAndRestoreRestHips();
    this.mixer.uncacheRoot(this.vrm.scene);
  }
}
