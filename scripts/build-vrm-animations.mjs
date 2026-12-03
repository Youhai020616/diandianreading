#!/usr/bin/env node
/**
 * Builds lightweight, spec-compliant `VRMC_vrm_animation` (`.vrma` / glTF 2.0 GLB)
 * locomotion binaries under `public/animations/`:
 *
 * - `idle.vrma`: Graceful, relaxed everyday bookshop/study standing idle (narrow neat stance,
 *   natural breathing & subtle weight shift, relaxed arms, softly open hands).
 * - `walk.vrma`: Real Vicon optical human motion capture from CMU Graphics Lab (`07_01.bvh`,
 *   1.37 m/s natural walk, symmetric relaxed arm swing, 0° seamless loop, softly open hands).
 * - `jog.vrma`: Real Vicon optical human motion capture from CMU Graphics Lab (`16_35.bvh`,
 *   2.65 m/s natural jog, 0° seamless loop, natural relaxed running hands).
 * - `idle_talking.vrma`: CC0 Quaternius `Idle_Talking_Loop` expressive conversational upper body
 *   paired with neat relaxed standing lower body & softly open hands.
 *
 * Every exported `.vrma` uses canonical VRM 1.0 T-pose normalized rotations (`+Z` forward,
 * `+X` left, `+Y` up) and centered in-place `hips` translation for universal VRM 0.x / 1.0 support.
 */
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";

const UAL_DIR =
  process.argv[2] ||
  "/Users/xyh/.gemini/antigravity/brain/1ded6948-b50f-4045-84ca-9a1716a722b5/scratch/ual";
const CMU_DIR =
  process.argv[3] ||
  "/Users/xyh/.gemini/antigravity/brain/1ded6948-b50f-4045-84ca-9a1716a722b5/scratch/cmu";
const OUTPUT_DIR = path.resolve(process.cwd(), "public/animations");

/** Ordered parent-before-child mapping from Quaternius Rigify DEF bones to VRM 1.0 human bones */
const BONE_MAP = [
  ["DEF-hips", "hips", null],
  ["DEF-spine.001", "spine", "hips"],
  ["DEF-spine.002", "chest", "spine"],
  ["DEF-spine.003", "upperChest", "chest"],
  ["DEF-neck", "neck", "upperChest"],
  ["DEF-head", "head", "neck"],

  ["DEF-shoulder.L", "leftShoulder", "upperChest"],
  ["DEF-upper_arm.L", "leftUpperArm", "leftShoulder"],
  ["DEF-forearm.L", "leftLowerArm", "leftUpperArm"],
  ["DEF-hand.L", "leftHand", "leftLowerArm"],

  ["DEF-thumb.01.L", "leftThumbMetacarpal", "leftHand"],
  ["DEF-thumb.02.L", "leftThumbProximal", "leftThumbMetacarpal"],
  ["DEF-thumb.03.L", "leftThumbDistal", "leftThumbProximal"],
  ["DEF-f_index.01.L", "leftIndexProximal", "leftHand"],
  ["DEF-f_index.02.L", "leftIndexIntermediate", "leftIndexProximal"],
  ["DEF-f_index.03.L", "leftIndexDistal", "leftIndexIntermediate"],
  ["DEF-f_middle.01.L", "leftMiddleProximal", "leftHand"],
  ["DEF-f_middle.02.L", "leftMiddleIntermediate", "leftMiddleProximal"],
  ["DEF-f_middle.03.L", "leftMiddleDistal", "leftMiddleIntermediate"],
  ["DEF-f_ring.01.L", "leftRingProximal", "leftHand"],
  ["DEF-f_ring.02.L", "leftRingIntermediate", "leftRingProximal"],
  ["DEF-f_ring.03.L", "leftRingDistal", "leftRingIntermediate"],
  ["DEF-f_pinky.01.L", "leftLittleProximal", "leftHand"],
  ["DEF-f_pinky.02.L", "leftLittleIntermediate", "leftLittleProximal"],
  ["DEF-f_pinky.03.L", "leftLittleDistal", "leftLittleIntermediate"],

  ["DEF-shoulder.R", "rightShoulder", "upperChest"],
  ["DEF-upper_arm.R", "rightUpperArm", "rightShoulder"],
  ["DEF-forearm.R", "rightLowerArm", "rightUpperArm"],
  ["DEF-hand.R", "rightHand", "rightLowerArm"],

  ["DEF-thumb.01.R", "rightThumbMetacarpal", "rightHand"],
  ["DEF-thumb.02.R", "rightThumbProximal", "rightThumbMetacarpal"],
  ["DEF-thumb.03.R", "rightThumbDistal", "rightThumbProximal"],
  ["DEF-f_index.01.R", "rightIndexProximal", "rightHand"],
  ["DEF-f_index.02.R", "rightIndexIntermediate", "rightIndexProximal"],
  ["DEF-f_index.03.R", "rightIndexDistal", "rightIndexIntermediate"],
  ["DEF-f_middle.01.R", "rightMiddleProximal", "rightHand"],
  ["DEF-f_middle.02.R", "rightMiddleIntermediate", "rightMiddleProximal"],
  ["DEF-f_middle.03.R", "rightMiddleDistal", "rightMiddleIntermediate"],
  ["DEF-f_ring.01.R", "rightRingProximal", "rightHand"],
  ["DEF-f_ring.02.R", "rightRingIntermediate", "rightRingProximal"],
  ["DEF-f_ring.03.R", "rightRingDistal", "rightRingIntermediate"],
  ["DEF-f_pinky.01.R", "rightLittleProximal", "rightHand"],
  ["DEF-f_pinky.02.R", "rightLittleIntermediate", "rightLittleProximal"],
  ["DEF-f_pinky.03.R", "rightLittleDistal", "rightLittleIntermediate"],

  ["DEF-thigh.L", "leftUpperLeg", "hips"],
  ["DEF-shin.L", "leftLowerLeg", "leftUpperLeg"],
  ["DEF-foot.L", "leftFoot", "leftLowerLeg"],
  ["DEF-toe.L", "leftToes", "leftFoot"],

  ["DEF-thigh.R", "rightUpperLeg", "hips"],
  ["DEF-shin.R", "rightLowerLeg", "rightUpperLeg"],
  ["DEF-foot.R", "rightFoot", "rightLowerLeg"],
  ["DEF-toe.R", "rightToes", "rightFoot"],
];

/** CMU MotionBuilder-friendly BVH bone name -> VRM 1.0 human bone name */
const CMU_TO_VRM_BONE = {
  hips: "Hips",
  spine: "Spine",
  chest: "Spine1",
  upperChest: null, // CMU has Spine + Spine1; keep upperChest identity so total spine rotation is exact
  neck: "Neck1",
  head: "Head",
  leftShoulder: "LeftShoulder",
  leftUpperArm: "LeftArm",
  leftLowerArm: "LeftForeArm",
  leftHand: "LeftHand",
  rightShoulder: "RightShoulder",
  rightUpperArm: "RightArm",
  rightLowerArm: "RightForeArm",
  rightHand: "RightHand",
  leftUpperLeg: "LeftUpLeg",
  leftLowerLeg: "LeftLeg",
  leftFoot: "LeftFoot",
  leftToes: "LeftToeBase",
  rightUpperLeg: "RightUpLeg",
  rightLowerLeg: "RightLeg",
  rightFoot: "RightFoot",
  rightToes: "RightToeBase",
};

const LOWER_BODY_BONES = new Set([
  "hips",
  "leftUpperLeg",
  "leftLowerLeg",
  "leftFoot",
  "leftToes",
  "rightUpperLeg",
  "rightLowerLeg",
  "rightFoot",
  "rightToes",
]);

/** Canonical VRM 1.0 Euler `[rx, ry, rz]` (YXZ) for softly open, natural resting hands */
const RELAXED_FINGER_EULERS = {
  leftThumbMetacarpal: [0.06, 0.14, -0.05],
  leftThumbProximal: [0.04, 0.1, -0.02],
  leftThumbDistal: [0.02, 0.08, 0],
  leftIndexProximal: [0, 0, -0.16],
  leftIndexIntermediate: [0, 0, -0.22],
  leftIndexDistal: [0, 0, -0.14],
  leftMiddleProximal: [0, 0, -0.22],
  leftMiddleIntermediate: [0, 0, -0.28],
  leftMiddleDistal: [0, 0, -0.18],
  leftRingProximal: [0, 0, -0.28],
  leftRingIntermediate: [0, 0, -0.34],
  leftRingDistal: [0, 0, -0.22],
  leftLittleProximal: [0, 0, -0.34],
  leftLittleIntermediate: [0, 0, -0.38],
  leftLittleDistal: [0, 0, -0.24],

  rightThumbMetacarpal: [0.06, -0.14, 0.05],
  rightThumbProximal: [0.04, -0.1, 0.02],
  rightThumbDistal: [0.02, -0.08, 0],
  rightIndexProximal: [0, 0, 0.16],
  rightIndexIntermediate: [0, 0, 0.22],
  rightIndexDistal: [0, 0, 0.14],
  rightMiddleProximal: [0, 0, 0.22],
  rightMiddleIntermediate: [0, 0, 0.28],
  rightMiddleDistal: [0, 0, 0.18],
  rightRingProximal: [0, 0, 0.28],
  rightRingIntermediate: [0, 0, 0.34],
  rightRingDistal: [0, 0, 0.22],
  rightLittleProximal: [0, 0, 0.34],
  rightLittleIntermediate: [0, 0, 0.38],
  rightLittleDistal: [0, 0, 0.24],
};

function eulerToQuat(rx, ry, rz) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ"));
}

// ---------- Load Quaternius UAL reference skeleton (canonical VRM 1.0 metric T-pose nodes) ----------
const gltfPath = path.join(UAL_DIR, "AnimationLibrary_Godot_Standard.gltf");
const binPath = path.join(UAL_DIR, "AnimationLibrary_Godot_Standard.bin");
const gltf = JSON.parse(fs.readFileSync(gltfPath, "utf8"));
const bin = fs.readFileSync(binPath);

function readFloatAccessor(idx) {
  const acc = gltf.accessors[idx];
  const bv = gltf.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  const out = new Float32Array(acc.count * comps);
  const view = new DataView(bin.buffer, bin.byteOffset + byteOffset, acc.count * comps * 4);
  for (let i = 0; i < out.length; i++) out[i] = view.getFloat32(i * 4, true);
  return { count: acc.count, comps, data: out };
}

const srcNodes = gltf.nodes.map((n, i) => {
  const o = new THREE.Object3D();
  o.name = n.name || `node_${i}`;
  if (n.translation) o.position.fromArray(n.translation);
  if (n.rotation) o.quaternion.fromArray(n.rotation);
  if (n.scale) o.scale.fromArray(n.scale);
  return o;
});
gltf.nodes.forEach((n, i) => {
  for (const childIdx of n.children || []) srcNodes[i].add(srcNodes[childIdx]);
});
const rigRootIdx = gltf.nodes.findIndex((n) => n.name === "Rig");
srcNodes[rigRootIdx >= 0 ? rigRootIdx : srcNodes.length - 1].updateMatrixWorld(true);

const srcIndexByName = new Map();
gltf.nodes.forEach((n, i) => {
  if (n.name) srcIndexByName.set(n.name, i);
});

const srcWorldPos = new Map();
const srcWorldQuat = new Map();
const srcParentWorldQuat = new Map();
const srcParentWorldMat = new Map();
for (const [srcName] of BONE_MAP) {
  const idx = srcIndexByName.get(srcName);
  if (idx === undefined) throw new Error(`Missing source bone: ${srcName}`);
  const o = srcNodes[idx];
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  o.getWorldPosition(p);
  o.getWorldQuaternion(q);
  srcWorldPos.set(srcName, p);
  srcWorldQuat.set(srcName, q);

  const pq = new THREE.Quaternion();
  const pm = new THREE.Matrix4();
  if (o.parent) {
    o.parent.getWorldQuaternion(pq);
    pm.copy(o.parent.matrixWorld);
  }
  srcParentWorldQuat.set(srcName, pq);
  srcParentWorldMat.set(srcName, pm);
}
const restHipsWorld = srcWorldPos.get("DEF-hips");

// ---------- BVH Parser & CMU Optical Mocap -> VRMA Converter ----------
function parseBvh(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const [hierStr, motStr] = text.split("MOTION");
  const lines = hierStr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const joints = [];
  const stack = [];
  let channelOffset = 0;
  for (const line of lines) {
    if (line.startsWith("ROOT ") || line.startsWith("JOINT ")) {
      const name = line.split(/\s+/)[1];
      const parent = stack.length ? stack[stack.length - 1] : null;
      const j = { name, parent, offset: [0, 0, 0], channels: [], chStart: channelOffset };
      joints.push(j);
      stack.push(j);
    } else if (line.startsWith("End Site")) {
      stack.push({ name: "__end__", isEnd: true, offset: [0, 0, 0], channels: [] });
    } else if (line.startsWith("OFFSET ")) {
      stack[stack.length - 1].offset = line.split(/\s+/).slice(1).map(Number);
    } else if (line.startsWith("CHANNELS ")) {
      const parts = line.split(/\s+/);
      const n = Number(parts[1]);
      const j = stack[stack.length - 1];
      j.channels = parts.slice(2, 2 + n);
      j.chStart = channelOffset;
      channelOffset += n;
    } else if (line === "}") {
      stack.pop();
    }
  }
  const mLines = motStr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let frameTime = 1 / 120;
  const frames = [];
  for (const l of mLines) {
    if (l.startsWith("Frames:")) continue;
    if (l.startsWith("Frame Time:")) {
      frameTime = Number(l.split(":")[1].trim());
      continue;
    }
    frames.push(l.split(/\s+/).map(Number));
  }
  return { joints, frameTime, frames };
}

function evalBvhFrame(bvh, frameIdx) {
  const f = bvh.frames[frameIdx];
  const objs = new Map();
  for (const j of bvh.joints) {
    const o = new THREE.Object3D();
    o.position.set(j.offset[0], j.offset[1], j.offset[2]);
    let rx = 0;
    let ry = 0;
    let rz = 0;
    const order = [];
    for (let i = 0; i < j.channels.length; i++) {
      const ch = j.channels[i];
      const val = f[j.chStart + i];
      if (ch === "Xposition") o.position.x = val;
      else if (ch === "Yposition") o.position.y = val;
      else if (ch === "Zposition") o.position.z = val;
      else if (ch === "Xrotation") {
        rx = (val * Math.PI) / 180;
        order.push("X");
      } else if (ch === "Yrotation") {
        ry = (val * Math.PI) / 180;
        order.push("Y");
      } else if (ch === "Zrotation") {
        rz = (val * Math.PI) / 180;
        order.push("Z");
      }
    }
    if (order.length === 3) {
      o.quaternion.setFromEuler(new THREE.Euler(rx, ry, rz, order.join("")));
    }
    if (j.parent) objs.get(j.parent.name).add(o);
    objs.set(j.name, o);
  }
  objs.get(bvh.joints[0].name).updateMatrixWorld(true);
  return objs;
}

const PAIRED_LEFT_RIGHT_BONES = [
  ["leftShoulder", "rightShoulder"],
  ["leftUpperArm", "rightUpperArm"],
  ["leftLowerArm", "rightLowerArm"],
  ["leftHand", "rightHand"],
  ["leftThumbMetacarpal", "rightThumbMetacarpal"],
  ["leftThumbProximal", "rightThumbProximal"],
  ["leftThumbDistal", "rightThumbDistal"],
  ["leftIndexProximal", "rightIndexProximal"],
  ["leftIndexIntermediate", "rightIndexIntermediate"],
  ["leftIndexDistal", "rightIndexDistal"],
  ["leftMiddleProximal", "rightMiddleProximal"],
  ["leftMiddleIntermediate", "rightMiddleIntermediate"],
  ["leftMiddleDistal", "rightMiddleDistal"],
  ["leftRingProximal", "rightRingProximal"],
  ["leftRingIntermediate", "rightRingIntermediate"],
  ["leftRingDistal", "rightRingDistal"],
  ["leftLittleProximal", "rightLittleProximal"],
  ["leftLittleIntermediate", "rightLittleIntermediate"],
  ["leftLittleDistal", "rightLittleDistal"],
  ["leftUpperLeg", "rightUpperLeg"],
  ["leftLowerLeg", "rightLowerLeg"],
  ["leftFoot", "rightFoot"],
  ["leftToes", "rightToes"],
];

const CENTRAL_BONES = ["hips", "spine", "chest", "upperChest", "neck", "head"];

/** Sagittal YZ-plane mirror (`+X` left <-> `-X` right) for a canonical VRM 1.0 local quaternion. */
function mirrorQuatYZ(q) {
  return new THREE.Quaternion(q.x, -q.y, -q.z, q.w).normalize();
}

/** Shortest-arc slerp between two unit quaternions (handles antipodal hemisphere flips). */
function slerpShortest(a, b, t) {
  const qb = b.clone();
  if (a.dot(qb) < 0) qb.set(-qb.x, -qb.y, -qb.z, -qb.w);
  return a.clone().slerp(qb, t).normalize();
}

/** Circular periodic `[0.22, 0.56, 0.22]` geodesic smoothing on SO(3) modulo `M` (guarantees C2 wrap). */
function smoothQuatCycleCircular(arr, passes = 3, weight = 0.44) {
  const M = arr.length;
  let cur = arr.map((q) => q.clone());
  for (let p = 0; p < passes; p++) {
    const next = new Array(M);
    for (let i = 0; i < M; i++) {
      const prev = cur[(i - 1 + M) % M];
      const nxt = cur[(i + 1) % M];
      const mid = slerpShortest(prev, nxt, 0.5);
      next[i] = slerpShortest(cur[i], mid, weight);
    }
    cur = next;
  }
  return cur;
}

/** Circular periodic `[0.22, 0.56, 0.22]` smoothing for scalar arrays modulo `M`. */
function smoothScalarCycleCircular(arr, passes = 3, weight = 0.44) {
  const M = arr.length;
  let cur = [...arr];
  for (let p = 0; p < passes; p++) {
    const next = new Array(M);
    for (let i = 0; i < M; i++) {
      const mid = 0.5 * (cur[(i - 1 + M) % M] + cur[(i + 1) % M]);
      next[i] = cur[i] * (1 - weight) + mid * weight;
    }
    cur = next;
  }
  return cur;
}

/** Smooth C-infinity softplus knee floor so raw Vicon `0.0°` hard-clamps become velvet-smooth human stance knees. */
function softenKneeFlexionCycle(quats, minRad = 0.082, sharpness = 0.068) {
  return quats.map((q) => {
    const e = new THREE.Euler().setFromQuaternion(q, "YXZ");
    const softX = minRad + sharpness * Math.log(1 + Math.exp((e.x - minRad) / sharpness));
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(softX, e.y, e.z, "YXZ")).normalize();
  });
}

/** Scales dynamic oscillation of a periodic quaternion cycle around its mean quaternion (preserves phase & exact symmetry). */
function scaleDynamicCycleAroundMean(quats, scale) {
  if (Math.abs(scale - 1) < 1e-4) return quats;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let sw = 0;
  const ref = quats[0];
  for (const q of quats) {
    const s = ref.dot(q) < 0 ? -1 : 1;
    sx += q.x * s;
    sy += q.y * s;
    sz += q.z * s;
    sw += q.w * s;
  }
  const meanQ = new THREE.Quaternion(sx, sy, sz, sw).normalize();
  return quats.map((q) => slerpShortest(meanQ, q, scale));
}

/** Stabilizes excessive world-space head yaw oscillation while keeping exact 0° center symmetry. */
function stabilizeWorldHeadYaw(symQuats, worldYawKeep) {
  if (Math.abs(worldYawKeep - 1) < 1e-4) return;
  const M = symQuats.get("hips").length;
  const headQs = symQuats.get("head");
  const neckQs = symQuats.get("neck");
  const spineChain = ["hips", "spine", "chest", "upperChest", "neck", "head"];
  for (let i = 0; i < M; i++) {
    const wq = new THREE.Quaternion();
    for (const b of spineChain) wq.multiply(symQuats.get(b)[i]);
    const wEuler = new THREE.Euler().setFromQuaternion(wq, "YXZ");
    const cancelYaw = -wEuler.y * (1 - worldYawKeep);
    // Split vestibular counter-yaw cleanly between neck (35%) and head (65%)
    neckQs[i].multiply(eulerToQuat(0, cancelYaw * 0.35, 0)).normalize();
    headQs[i].multiply(eulerToQuat(0, cancelYaw * 0.65, 0)).normalize();
  }
}

/**
 * Evaluates our canonical VRM 1.0 skeleton across `M` periodic frames and returns
 * foot positions + articulated 6-point sole minimum height per frame.
 */
function evaluateCanonicalCycleKinematics(boneQuatsMap, hipsPosArr) {
  const M = hipsPosArr.length;
  const vrmNodeByName = new Map();
  const root = new THREE.Object3D();

  // Build exact canonical VRM hierarchy matching `packVrmaGlb`
  const vrmIdxByName = new Map();
  BONE_MAP.forEach(([, vrmName], idx) => vrmIdxByName.set(vrmName, idx));

  for (const [srcName, vrmName, parentVrm] of BONE_MAP) {
    const o = new THREE.Object3D();
    o.name = vrmName;
    const wp = srcWorldPos.get(srcName);
    if (parentVrm === null) {
      o.position.set(0, wp.y, 0);
      root.add(o);
    } else {
      const parentSrc = BONE_MAP[vrmIdxByName.get(parentVrm)][0];
      const pwp = srcWorldPos.get(parentSrc);
      o.position.set(wp.x - pwp.x, wp.y - pwp.y, wp.z - pwp.z);
      vrmNodeByName.get(parentVrm).add(o);
    }
    vrmNodeByName.set(vrmName, o);
  }
  root.updateMatrixWorld(true);

  // Calibrate articulated 6-point sole footprint at rest T-pose (`y = 0` plane)
  const buildSolePts = (footName, toeName) => {
    const footNode = vrmNodeByName.get(footName);
    const toeNode = vrmNodeByName.get(toeName);
    const fW = new THREE.Vector3();
    const tW = new THREE.Vector3();
    footNode.getWorldPosition(fW);
    toeNode.getWorldPosition(tW);
    const toLocal = (node, z) => {
      const pt = new THREE.Vector3(fW.x, 0, z);
      node.worldToLocal(pt);
      return pt;
    };
    const ballZ = Math.max(fW.z + 0.045, tW.z - 0.01);
    const toeZ = Math.max(tW.z + 0.075, fW.z + 0.165);
    return {
      footNode,
      toeNode,
      footPts: [toLocal(footNode, fW.z - 0.065), toLocal(footNode, ballZ)],
      toePt: toLocal(toeNode, toeZ),
    };
  };
  const leftSole = buildSolePts("leftFoot", "leftToes");
  const rightSole = buildSolePts("rightFoot", "rightToes");

  const frames = new Array(M);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < M; i++) {
    const hipsNode = vrmNodeByName.get("hips");
    hipsNode.position.copy(hipsPosArr[i]);
    for (const [, vrmName] of BONE_MAP) {
      vrmNodeByName.get(vrmName).quaternion.copy(boneQuatsMap.get(vrmName)[i]);
    }
    root.updateMatrixWorld(true);

    const sampleSide = (s) => {
      let minY = Infinity;
      for (const pt of s.footPts) {
        tmp.copy(pt);
        s.footNode.localToWorld(tmp);
        if (tmp.y < minY) minY = tmp.y;
      }
      tmp.copy(s.toePt);
      s.toeNode.localToWorld(tmp);
      if (tmp.y < minY) minY = tmp.y;
      const footPos = new THREE.Vector3();
      s.footNode.getWorldPosition(footPos);
      return { minY, footPos };
    };
    const L = sampleSide(leftSole);
    const R = sampleSide(rightSole);
    frames[i] = {
      footL: L.footPos,
      footR: R.footPos,
      minSoleL: L.minY,
      minSoleR: R.minY,
      minSoleY: Math.min(L.minY, R.minY),
    };
  }
  return frames;
}

/**
 * Converts a real CMU optical-mocap BVH cycle `[startFrame..endFrame]` into a
 * studio-mastered, 64-frame uniform-grid, 100% L/R-symmetric, C2-continuous,
 * phase-aligned (`u=0` Right Strike, `u=0.5` Left Strike), floor-grounded `.vrma` binary!
 */
function buildCmuBvhVrma(bvhFile, outClipName, opts) {
  const {
    startFrame,
    endFrame,
    gridSteps = 64,
    fingerStyle = "open",
    armOutClearanceRad = 0.03,
    armSwingScale = 1.0,
    headYawScale = 1.0,
    softenKneeLock = false,
    bakeGroundContact = false,
    smoothPasses = 3,
  } = opts;
  const bvh = parseBvh(path.join(CMU_DIR, bvhFile));

  // Measure exact rest world quaternions & correct Frame-0 arm droop so arms align to pure ±X!
  const restObjs = evalBvhFrame(bvh, 0);
  const restPos = (name) => {
    const v = new THREE.Vector3();
    restObjs.get(name).getWorldPosition(v);
    return v;
  };
  const restHipsPos0 = restPos("Hips");
  const restToeL0 = restPos("LeftToeBase");
  const restToeR0 = restPos("RightToeBase");
  const cmuHipsHeight = Math.max(1, restHipsPos0.y - Math.min(restToeL0.y, restToeR0.y));
  const meterScale = restHipsWorld.y / cmuHipsHeight;

  // Measure true floor height directly from the walk/jog stance toes (avoids Frame-0 T-pose height offset)
  let walkMinToeY = Infinity;
  for (let f = startFrame; f <= endFrame; f += 2) {
    const o = evalBvhFrame(bvh, f);
    const tl = new THREE.Vector3();
    const tr = new THREE.Vector3();
    o.get("LeftToeBase").getWorldPosition(tl);
    o.get("RightToeBase").getWorldPosition(tr);
    walkMinToeY = Math.min(walkMinToeY, tl.y, tr.y);
  }
  const groundY0 = walkMinToeY - 0.015 / meterScale;

  // Measure Frame-0 arm droop angle (LeftArm -> LeftForeArm relative to pure +X)
  const lArmDir = restPos("LeftForeArm").sub(restPos("LeftArm")).normalize();
  const rArmDir = restPos("RightForeArm").sub(restPos("RightArm")).normalize();
  const lDroopFix = new THREE.Quaternion().setFromUnitVectors(lArmDir, new THREE.Vector3(1, 0, 0));
  const rDroopFix = new THREE.Quaternion().setFromUnitVectors(rArmDir, new THREE.Vector3(-1, 0, 0));

  const restWorldInv = new Map();
  for (const [vrmBone, bvhName] of Object.entries(CMU_TO_VRM_BONE)) {
    if (!bvhName || !restObjs.has(bvhName)) continue;
    const wq = new THREE.Quaternion();
    restObjs.get(bvhName).getWorldQuaternion(wq);
    if (vrmBone === "leftUpperArm" || vrmBone === "leftLowerArm" || vrmBone === "leftHand") {
      wq.premultiply(lDroopFix);
    } else if (vrmBone === "rightUpperArm" || vrmBone === "rightLowerArm" || vrmBone === "rightHand") {
      wq.premultiply(rDroopFix);
    }
    restWorldInv.set(vrmBone, wq.invert());
  }

  // Compute true average forward walking heading across [startFrame..endFrame] and align strictly to +Z
  const oStart = evalBvhFrame(bvh, startFrame);
  const oEnd = evalBvhFrame(bvh, endFrame);
  const pStart = new THREE.Vector3();
  const pEnd = new THREE.Vector3();
  oStart.get("Hips").getWorldPosition(pStart);
  oEnd.get("Hips").getWorldPosition(pEnd);
  const dispX = pEnd.x - pStart.x;
  const dispZ = pEnd.z - pStart.z;
  const heading = Math.atan2(dispX, dispZ);
  const invHeadingQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading);
  const totalDispMeters = Math.hypot(dispX, dispZ) * meterScale;
  const duration = (endFrame - startFrame) * bvh.frameTime;

  // Extract raw 120fps BVH frames `[startFrame..endFrame]`
  const rawCount = endFrame - startFrame + 1;
  const parentByVrm = new Map();
  for (const [, vrmName, parentVrm] of BONE_MAP) {
    parentByVrm.set(vrmName, parentVrm);
  }

  const rawBoneQuats = new Map();
  for (const [, vrmName] of BONE_MAP) rawBoneQuats.set(vrmName, []);
  const rawHipsPos = [];

  for (let k = 0; k < rawCount; k++) {
    const fIdx = startFrame + k;
    const objs = evalBvhFrame(bvh, fIdx);
    const u = k / (rawCount - 1);

    const hp = new THREE.Vector3();
    objs.get("Hips").getWorldPosition(hp);
    const rel = hp.clone().sub(pStart).applyQuaternion(invHeadingQ).multiplyScalar(meterScale);
    rel.z -= totalDispMeters * u;
    const hipsY = (hp.y - groundY0) * meterScale;
    rawHipsPos.push(new THREE.Vector3(rel.x, hipsY, rel.z));

    const dWorld = new Map();
    for (const [vrmBone, bvhName] of Object.entries(CMU_TO_VRM_BONE)) {
      if (!bvhName || !objs.has(bvhName)) continue;
      const wq = new THREE.Quaternion();
      objs.get(bvhName).getWorldQuaternion(wq);
      const dw = invHeadingQ.clone().multiply(wq).multiply(restWorldInv.get(vrmBone)).normalize();
      dWorld.set(vrmBone, dw);
    }

    for (const [, vrmName] of BONE_MAP) {
      if (vrmName in RELAXED_FINGER_EULERS) {
        const scale = fingerStyle === "jog" ? 1.8 : 1.0;
        const [fx, fy, fz] = RELAXED_FINGER_EULERS[vrmName];
        const sign = vrmName.startsWith("left") ? -1 : 1;
        const flex = Math.sin(u * Math.PI * 2) * 0.03;
        rawBoneQuats.get(vrmName).push(eulerToQuat(fx, fy, fz * scale + sign * flex).normalize());
        continue;
      }
      if (!dWorld.has(vrmName)) {
        rawBoneQuats.get(vrmName).push(new THREE.Quaternion());
        continue;
      }
      let pName = parentByVrm.get(vrmName);
      while (pName && !dWorld.has(pName)) pName = parentByVrm.get(pName);
      const qLocal = pName
        ? dWorld.get(pName).clone().invert().multiply(dWorld.get(vrmName)).normalize()
        : dWorld.get(vrmName).clone();

      if (vrmName === "leftUpperArm" && armOutClearanceRad > 0) {
        qLocal.premultiply(eulerToQuat(0, 0, armOutClearanceRad));
      } else if (vrmName === "rightUpperArm" && armOutClearanceRad > 0) {
        qLocal.premultiply(eulerToQuat(0, 0, -armOutClearanceRad));
      }
      rawBoneQuats.get(vrmName).push(qLocal.normalize());
    }
  }

  // Step 1: Close raw seam cleanly before uniform periodic resampling onto `M = gridSteps`
  const M = gridSteps;
  const half = M / 2;
  const posGap = rawHipsPos[0].clone().sub(rawHipsPos[rawCount - 1]);
  const closedHips = rawHipsPos.map((p, k) => {
    const u = k / (rawCount - 1);
    const w = u * u * (3 - 2 * u);
    return new THREE.Vector3(p.x + posGap.x * w, p.y + posGap.y * w, p.z + posGap.z * w);
  });

  const gridHips = new Array(M);
  for (let i = 0; i < M; i++) {
    const f = (i / M) * (rawCount - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(rawCount - 1, i0 + 1);
    gridHips[i] = closedHips[i0].clone().lerp(closedHips[i1], f - i0);
  }

  const gridQuats = new Map();
  for (const [, vrmName] of BONE_MAP) {
    const qs = rawBoneQuats.get(vrmName);
    const q0 = qs[0].clone();
    const qLast = qs[rawCount - 1].clone();
    if (q0.dot(qLast) < 0) qLast.set(-qLast.x, -qLast.y, -qLast.z, -qLast.w);
    const qGap = q0.clone().multiply(qLast.clone().invert()).normalize();
    const idQ = new THREE.Quaternion();
    const closed = qs.map((q, k) => {
      const u = k / (rawCount - 1);
      const w = u * u * (3 - 2 * u);
      const corr = idQ.clone().slerp(qGap, w);
      return corr.multiply(q).normalize();
    });
    const resampled = new Array(M);
    for (let i = 0; i < M; i++) {
      const f = (i / M) * (rawCount - 1);
      const i0 = Math.floor(f);
      const i1 = Math.min(rawCount - 1, i0 + 1);
      resampled[i] = slerpShortest(closed[i0], closed[i1], f - i0);
    }
    gridQuats.set(vrmName, resampled);
  }

  // Step 2: Exact 50/50 Half-Cycle YZ-Mirror Symmetrization!
  // Eliminates ALL left/right arm-swing & stride asymmetry ("limp") AND zeroes ALL constant head/spine tilt biases!
  const symQuats = new Map();
  for (const boneName of CENTRAL_BONES) {
    const src = gridQuats.get(boneName);
    const out = new Array(M);
    for (let i = 0; i < M; i++) {
      const opp = mirrorQuatYZ(src[(i + half) % M]);
      out[i] = slerpShortest(src[i], opp, 0.5);
    }
    symQuats.set(boneName, out);
  }
  for (const [lName, rName] of PAIRED_LEFT_RIGHT_BONES) {
    const srcL = gridQuats.get(lName);
    const srcR = gridQuats.get(rName);
    const outL = new Array(M);
    const outR = new Array(M);
    for (let i = 0; i < M; i++) {
      const oppR = mirrorQuatYZ(srcR[(i + half) % M]);
      outL[i] = slerpShortest(srcL[i], oppR, 0.5);
    }
    for (let i = 0; i < M; i++) {
      outR[i] = mirrorQuatYZ(outL[(i + half) % M]);
    }
    symQuats.set(lName, outL);
    symQuats.set(rName, outR);
  }

  // Symmetric hips translation: symmetric lateral sway + symmetric double-humped vertical bob + ZERO Z surge!
  const symHipsX = new Array(M);
  const symHipsY = new Array(M);
  for (let i = 0; i < M; i++) {
    symHipsX[i] = 0.5 * (gridHips[i].x - gridHips[(i + half) % M].x);
    symHipsY[i] = 0.5 * (gridHips[i].y + gridHips[(i + half) % M].y);
  }

  // Step 3: Optional anatomical soft-knee floor & arm/head poise calibration (100% symmetry-preserving!)
  if (softenKneeLock) {
    symQuats.set("leftLowerLeg", softenKneeFlexionCycle(symQuats.get("leftLowerLeg"), 0.082, 0.068));
    symQuats.set("rightLowerLeg", softenKneeFlexionCycle(symQuats.get("rightLowerLeg"), 0.082, 0.068));
  }
  if (Math.abs(armSwingScale - 1) > 1e-4) {
    for (const [lBone, rBone] of [
      ["leftUpperArm", "rightUpperArm"],
      ["leftLowerArm", "rightLowerArm"],
    ]) {
      const scaledL = scaleDynamicCycleAroundMean(symQuats.get(lBone), armSwingScale);
      const scaledR = scaledL.map((_, i) => mirrorQuatYZ(scaledL[(i + half) % M]));
      symQuats.set(lBone, scaledL);
      symQuats.set(rBone, scaledR);
    }
  }
  if (Math.abs(headYawScale - 1) > 1e-4) {
    stabilizeWorldHeadYaw(symQuats, headYawScale);
  }

  // Step 4: Circular Periodic Geodesic Smoothing modulo M -> guarantees true C2 smoothness across the loop seam!
  for (const [, vrmName] of BONE_MAP) {
    if (vrmName in RELAXED_FINGER_EULERS) continue;
    symQuats.set(vrmName, smoothQuatCycleCircular(symQuats.get(vrmName), smoothPasses, 0.44));
  }
  const smoothHipsX = smoothScalarCycleCircular(symHipsX, smoothPasses, 0.44);
  const smoothHipsY = smoothScalarCycleCircular(symHipsY, smoothPasses, 0.44);
  let finalHips = smoothHipsX.map((x, i) => new THREE.Vector3(x, smoothHipsY[i], 0));

  // Step 5: Exact Phase Alignment so BOTH `walk.vrma` and `jog.vrma` have Right Heel Strike at `u = 0.000`
  // and Left Heel Strike at `u = 0.500` -> 100% phase-locked Walk <-> Jog blend + millisecond-accurate footsteps!
  const dtGrid = duration / M;
  const kinPre = evaluateCanonicalCycleKinematics(symQuats, finalHips);
  const minSoleR = Math.min(...kinPre.map((f) => f.minSoleR));
  let strikeIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < M; i++) {
    const prev = kinPre[(i - 1 + M) % M];
    const cur = kinPre[i];
    const nxt = kinPre[(i + 1) % M];
    const vzPrev = (cur.footR.z - prev.footR.z) / dtGrid;
    const vzCur = (nxt.footR.z - cur.footR.z) / dtGrid;
    // Right foot transitions from moving forward to planting backward at max forward reach
    if (vzPrev >= -0.2 && vzCur < -0.2 && cur.footR.z > 0.08) {
      const score = cur.footR.z - (cur.minSoleR - minSoleR) * 2.5;
      if (score > bestScore) {
        bestScore = score;
        strikeIdx = i;
      }
    }
  }
  if (strikeIdx !== 0) {
    const shiftArr = (arr) => arr.map((_, i) => arr[(i + strikeIdx) % M]);
    finalHips = shiftArr(finalHips);
    for (const [, vrmName] of BONE_MAP) {
      symQuats.set(vrmName, shiftArr(symQuats.get(vrmName)));
    }
  }

  // Step 6: Bake smooth stance-foot ground contact directly into `walk.vrma` `hips.y` (`minSoleY ≈ 0.002m ± 2mm`)
  // Eliminates vertical sawtooth bounce and keeps runtime SpringBone hair/skirt 100% calm!
  if (bakeGroundContact) {
    const kinAligned = evaluateCanonicalCycleKinematics(symQuats, finalHips);
    const minSoleArr = kinAligned.map((f) => f.minSoleY);
    const smoothMinSole = smoothScalarCycleCircular(minSoleArr, 2, 0.44);
    for (let i = 0; i < M; i++) {
      finalHips[i].y -= smoothMinSole[i] - 0.002;
    }
  }

  // Step 7: Measure exact grounded stance-foot backward speed (true zero-skate ground speed!)
  const kinFinal = evaluateCanonicalCycleKinematics(symQuats, finalHips);
  const minYRFinal = Math.min(...kinFinal.map((f) => f.minSoleR));
  const stanceVels = [];
  for (let i = 0; i < M; i++) {
    const a = kinFinal[i];
    const b = kinFinal[(i + 1) % M];
    const vz = (b.footR.z - a.footR.z) / dtGrid;
    if (a.minSoleR <= minYRFinal + 0.025 && vz < -0.25) {
      stanceVels.push(-vz);
    }
  }
  stanceVels.sort((a, b) => a - b);
  const measuredStanceSpeed = stanceVels.length
    ? stanceVels[Math.floor(stanceVels.length / 2)]
    : totalDispMeters / duration;

  // Pack `M + 1` frames (`0..M`, where wrap frame `M` === exact copy of frame `0`)
  const outCount = M + 1;
  const times = new Float32Array(outCount);
  const outHipsPos = new Float32Array(outCount * 3);
  for (let i = 0; i < outCount; i++) {
    const srcIdx = i % M;
    times[i] = (i / M) * duration;
    outHipsPos[i * 3] = finalHips[srcIdx].x;
    outHipsPos[i * 3 + 1] = finalHips[srcIdx].y;
    outHipsPos[i * 3 + 2] = finalHips[srcIdx].z;
  }

  const tracks = [{ vrmName: "hips", path: "translation", times, values: outHipsPos }];
  for (const [, vrmName] of BONE_MAP) {
    const qs = symQuats.get(vrmName);
    const outQuats = new Float32Array(outCount * 4);
    const prev = new THREE.Quaternion();
    for (let i = 0; i < outCount; i++) {
      const q = qs[i % M].clone().normalize();
      if (i > 0 && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prev.copy(q);
      outQuats[i * 4] = q.x;
      outQuats[i * 4 + 1] = q.y;
      outQuats[i * 4 + 2] = q.z;
      outQuats[i * 4 + 3] = q.w;
    }
    tracks.push({ vrmName, path: "rotation", times, values: outQuats });
  }

  return {
    buf: packVrmaGlb(outClipName, tracks),
    duration,
    naturalSpeed: measuredStanceSpeed,
  };
}

// ---------- Graceful Bookshop Standing Idle ----------
function sampleGracefulIdleBoneEuler(vrmName, u) {
  const w1 = Math.sin(u * Math.PI * 2);
  const c1 = Math.cos(u * Math.PI * 2);
  const w2 = Math.sin(u * Math.PI * 4);

  if (vrmName in RELAXED_FINGER_EULERS) {
    const [fx, fy, fz] = RELAXED_FINGER_EULERS[vrmName];
    const sign = vrmName.startsWith("left") ? -1 : 1;
    return [fx, fy, fz + sign * w1 * 0.025];
  }

  switch (vrmName) {
    case "hips":
      return [0.008, 0.03 + w1 * 0.014, 0.018 + w1 * 0.012];
    case "spine":
      return [-0.012 + w1 * 0.01, -0.012 - w1 * 0.006, -0.01 - w1 * 0.008];
    case "chest":
      return [0.014 + w1 * 0.018, -0.012, -0.008 - w1 * 0.005];
    case "upperChest":
      return [0.012 + w1 * 0.014, -0.006, 0];
    case "neck":
      return [-0.01 - w1 * 0.01, 0.005, 0.004 * c1];
    case "head":
      return [0.012 - w1 * 0.012, -0.005 + c1 * 0.028, -0.008 + w1 * 0.012];

    case "leftShoulder":
      return [0, 0, -0.055 + w1 * 0.016];
    case "rightShoulder":
      return [0, 0, 0.055 - w1 * 0.016];
    case "leftUpperArm":
      return [0.025 + w1 * 0.014, -0.05, -1.295 - w1 * 0.016];
    case "rightUpperArm":
      return [0.025 + w1 * 0.014, 0.05, 1.295 + w1 * 0.016];
    case "leftLowerArm":
      return [0.06, -0.24 - w1 * 0.025, 0.03];
    case "rightLowerArm":
      return [0.06, 0.24 + w1 * 0.025, -0.03];
    case "leftHand":
      return [0.03, -0.04, 0.08 + w2 * 0.015];
    case "rightHand":
      return [0.03, 0.04, -0.08 - w2 * 0.015];

    case "leftUpperLeg":
      return [-0.038 + w1 * 0.006, 0.045, -0.018 - w1 * 0.008];
    case "rightUpperLeg":
      return [-0.018 - w1 * 0.006, -0.055, 0.018 - w1 * 0.008];
    case "leftLowerLeg":
      return [0.068 - w1 * 0.008, 0, 0];
    case "rightLowerLeg":
      return [0.042 + w1 * 0.008, 0, 0];
    case "leftFoot":
      return [-0.032 + w1 * 0.002, 0.02, 0.014 + w1 * 0.006];
    case "rightFoot":
      return [-0.024 - w1 * 0.002, -0.02, -0.014 + w1 * 0.006];
    case "leftToes":
    case "rightToes":
      return [0, 0, 0];
    default:
      return [0, 0, 0];
  }
}

function packVrmaGlb(outClipName, boneTracks) {
  const vrmNodeIndexByBone = new Map();
  BONE_MAP.forEach(([, vrmName], i) => vrmNodeIndexByBone.set(vrmName, i));

  const childrenByNode = BONE_MAP.map(() => []);
  BONE_MAP.forEach(([, vrmName, parentVrm], i) => {
    if (parentVrm !== null) childrenByNode[vrmNodeIndexByBone.get(parentVrm)].push(i);
  });

  const outNodes = BONE_MAP.map(([srcName, vrmName, parentVrm], i) => {
    const wp = srcWorldPos.get(srcName);
    let tx = 0;
    let ty = 0;
    let tz = 0;
    if (parentVrm === null) {
      ty = wp.y;
    } else {
      const parentSrc = BONE_MAP[vrmNodeIndexByBone.get(parentVrm)][0];
      const pwp = srcWorldPos.get(parentSrc);
      tx = wp.x - pwp.x;
      ty = wp.y - pwp.y;
      tz = wp.z - pwp.z;
    }
    const node = {
      name: vrmName,
      translation: [+tx.toFixed(6), +ty.toFixed(6), +tz.toFixed(6)],
      rotation: [0, 0, 0, 1],
    };
    if (childrenByNode[i].length > 0) node.children = childrenByNode[i];
    return node;
  });

  const humanBones = {};
  BONE_MAP.forEach(([, vrmName], i) => {
    humanBones[vrmName] = { node: i };
  });

  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let byteLength = 0;

  function pushAccessor(float32Arr, type, computeMinMax = false) {
    const buf = Buffer.from(float32Arr.buffer, float32Arr.byteOffset, float32Arr.byteLength);
    const pad = (4 - (buf.length % 4)) % 4;
    const bvIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: buf.length });
    chunks.push(buf);
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    byteLength += buf.length + pad;

    const comps = type === "SCALAR" ? 1 : type === "VEC3" ? 3 : 4;
    const count = float32Arr.length / comps;
    const acc = { bufferView: bvIdx, componentType: 5126, count, type };
    if (computeMinMax) {
      const min = new Array(comps).fill(Infinity);
      const max = new Array(comps).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < comps; c++) {
          const v = float32Arr[i * comps + c];
          if (v < min[c]) min[c] = v;
          if (v > max[c]) max[c] = v;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const accIdx = accessors.length;
    accessors.push(acc);
    return accIdx;
  }

  const timeAccessorCache = new Map();
  function getTimeAccessor(times) {
    const key = `${times.length}:${times[0].toFixed(5)}:${times[times.length - 1].toFixed(5)}`;
    if (timeAccessorCache.has(key)) return timeAccessorCache.get(key);
    const idx = pushAccessor(times, "SCALAR", true);
    timeAccessorCache.set(key, idx);
    return idx;
  }

  const outSamplers = [];
  const outChannels = [];
  for (const track of boneTracks) {
    const outNodeIdx = vrmNodeIndexByBone.get(track.vrmName);
    if (outNodeIdx === undefined) continue;
    const inputAcc = getTimeAccessor(track.times);
    const outputAcc = pushAccessor(track.values, track.path === "translation" ? "VEC3" : "VEC4", false);
    const samplerIdx = outSamplers.length;
    outSamplers.push({ input: inputAcc, interpolation: "LINEAR", output: outputAcc });
    outChannels.push({ sampler: samplerIdx, target: { node: outNodeIdx, path: track.path } });
  }

  const binBuf = Buffer.concat(chunks);
  const outGltf = {
    asset: {
      version: "2.0",
      generator: "diandianreading CMU Optical Mocap + CC0 UAL VRMA builder",
    },
    extensionsUsed: ["VRMC_vrm_animation"],
    extensions: {
      VRMC_vrm_animation: { specVersion: "1.0", humanoid: { humanBones } },
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: outNodes,
    animations: [{ name: outClipName, channels: outChannels, samplers: outSamplers }],
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.length }],
  };

  const jsonRaw = Buffer.from(JSON.stringify(outGltf), "utf8");
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = jsonPad > 0 ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;
  const binPad = (4 - (binBuf.length % 4)) % 4;
  const binChunk = binPad > 0 ? Buffer.concat([binBuf, Buffer.alloc(binPad, 0x00)]) : binBuf;

  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHead = Buffer.alloc(8);
  jsonHead.writeUInt32LE(jsonChunk.length, 0);
  jsonHead.writeUInt32LE(0x4e4f534a, 4);

  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(binChunk.length, 0);
  binHead.writeUInt32LE(0x004e4942, 4);

  return Buffer.concat([header, jsonHead, jsonChunk, binHead, binChunk]);
}

function buildGracefulIdleVrma(durationSec = 4.4, frameCount = 61) {
  const times = new Float32Array(frameCount);
  for (let k = 0; k < frameCount; k++) times[k] = (k / (frameCount - 1)) * durationSec;
  const tracks = [];
  const hipsPos = new Float32Array(frameCount * 3);
  for (let k = 0; k < frameCount; k++) {
    const u = k / (frameCount - 1);
    const w1 = Math.sin(u * Math.PI * 2);
    hipsPos[k * 3] = 0.008 + w1 * 0.008;
    hipsPos[k * 3 + 1] = restHipsWorld.y - 0.006 + w1 * 0.004;
    hipsPos[k * 3 + 2] = 0;
  }
  tracks.push({ vrmName: "hips", path: "translation", times, values: hipsPos });

  for (const [, vrmName] of BONE_MAP) {
    const values = new Float32Array(frameCount * 4);
    const prev = new THREE.Quaternion();
    for (let k = 0; k < frameCount; k++) {
      const u = k / (frameCount - 1);
      const [rx, ry, rz] = sampleGracefulIdleBoneEuler(vrmName, u);
      const q = eulerToQuat(rx, ry, rz).normalize();
      if (k > 0 && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prev.copy(q);
      values[k * 4] = q.x;
      values[k * 4 + 1] = q.y;
      values[k * 4 + 2] = q.z;
      values[k * 4 + 3] = q.w;
    }
    tracks.push({ vrmName, path: "rotation", times, values });
  }
  return packVrmaGlb("Idle", tracks);
}

function buildUalTalkingVrma() {
  const anim = gltf.animations.find((a) => a.name === "Idle_Talking_Loop");
  if (!anim) throw new Error("Idle_Talking_Loop not found");
  let clipDur = 1.0;
  for (const s of anim.samplers) {
    const ts = readFloatAccessor(s.input).data;
    if (ts[ts.length - 1] > clipDur) clipDur = ts[ts.length - 1];
  }
  const tracks = [];
  for (const [srcName, vrmName] of BONE_MAP) {
    const srcIdx = srcIndexByName.get(srcName);
    const rotCh = anim.channels.find((c) => c.target.node === srcIdx && c.target.path === "rotation");
    if (rotCh) {
      const samp = anim.samplers[rotCh.sampler];
      const times = readFloatAccessor(samp.input).data;
      const rawQuats = readFloatAccessor(samp.output).data;
      const count = times.length;
      const outQuats = new Float32Array(count * 4);
      const trackEnd = times[count - 1] > 1e-4 ? times[count - 1] : clipDur;
      const prev = new THREE.Quaternion();

      if (LOWER_BODY_BONES.has(vrmName)) {
        for (let k = 0; k < count; k++) {
          const u = times[k] / trackEnd;
          const [rx, ry, rz] = sampleGracefulIdleBoneEuler(vrmName, u);
          const q = eulerToQuat(rx, ry, rz).normalize();
          if (k > 0 && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          prev.copy(q);
          outQuats[k * 4] = q.x;
          outQuats[k * 4 + 1] = q.y;
          outQuats[k * 4 + 2] = q.z;
          outQuats[k * 4 + 3] = q.w;
        }
      } else if (vrmName in RELAXED_FINGER_EULERS) {
        const [fx, fy, fz] = RELAXED_FINGER_EULERS[vrmName];
        const sign = vrmName.startsWith("left") ? -1 : 1;
        for (let k = 0; k < count; k++) {
          const u = times[k] / trackEnd;
          const q = eulerToQuat(fx, fy, fz + sign * Math.sin(u * Math.PI * 2) * 0.035).normalize();
          if (k > 0 && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          prev.copy(q);
          outQuats[k * 4] = q.x;
          outQuats[k * 4 + 1] = q.y;
          outQuats[k * 4 + 2] = q.z;
          outQuats[k * 4 + 3] = q.w;
        }
      } else {
        const pQ = srcParentWorldQuat.get(srcName);
        const invWQ = srcWorldQuat.get(srcName).clone().invert();
        const q = new THREE.Quaternion();
        for (let k = 0; k < count; k++) {
          q.set(rawQuats[k * 4], rawQuats[k * 4 + 1], rawQuats[k * 4 + 2], rawQuats[k * 4 + 3]);
          q.premultiply(pQ).multiply(invWQ).normalize();
          if (k > 0 && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          prev.copy(q);
          outQuats[k * 4] = q.x;
          outQuats[k * 4 + 1] = q.y;
          outQuats[k * 4 + 2] = q.z;
          outQuats[k * 4 + 3] = q.w;
        }
      }
      tracks.push({ vrmName, path: "rotation", times, values: outQuats });
    }
    if (vrmName === "hips") {
      const transCh = anim.channels.find((c) => c.target.node === srcIdx && c.target.path === "translation");
      if (transCh) {
        const times = readFloatAccessor(anim.samplers[transCh.sampler].input).data;
        const count = times.length;
        const trackEnd = times[count - 1] > 1e-4 ? times[count - 1] : clipDur;
        const outPos = new Float32Array(count * 3);
        for (let k = 0; k < count; k++) {
          const u = times[k] / trackEnd;
          const w1 = Math.sin(u * Math.PI * 2);
          outPos[k * 3] = 0.008 + w1 * 0.008;
          outPos[k * 3 + 1] = restHipsWorld.y - 0.006 + w1 * 0.004;
          outPos[k * 3 + 2] = 0;
        }
        tracks.push({ vrmName: "hips", path: "translation", times, values: outPos });
      }
    }
  }
  return packVrmaGlb("IdleTalking", tracks);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const idleBuf = buildGracefulIdleVrma(4.4, 61);
const walkRes = buildCmuBvhVrma("07_01.bvh", "Walk", {
  startFrame: 97,
  endFrame: 227,
  gridSteps: 64,
  fingerStyle: "open",
  armOutClearanceRad: 0.0,
  armSwingScale: 0.84,
  softenKneeLock: true,
  bakeGroundContact: true,
  smoothPasses: 3,
});
const jogRes = buildCmuBvhVrma("16_35.bvh", "Jog", {
  startFrame: 19,
  endFrame: 117,
  gridSteps: 64,
  fingerStyle: "jog",
  armOutClearanceRad: 0.035,
  headYawScale: 0.55,
  softenKneeLock: false,
  bakeGroundContact: false,
  smoothPasses: 3,
});
const talkBuf = buildUalTalkingVrma();

fs.writeFileSync(path.join(OUTPUT_DIR, "idle.vrma"), idleBuf);
fs.writeFileSync(path.join(OUTPUT_DIR, "walk.vrma"), walkRes.buf);
fs.writeFileSync(path.join(OUTPUT_DIR, "jog.vrma"), jogRes.buf);
fs.writeFileSync(path.join(OUTPUT_DIR, "idle_talking.vrma"), talkBuf);

console.log(`Wrote idle.vrma (${(idleBuf.length / 1024).toFixed(1)} KB) — graceful bookshop standing idle`);
console.log(
  `Wrote walk.vrma (${(walkRes.buf.length / 1024).toFixed(1)} KB) — CMU 07_01 optical mocap [dur=${walkRes.duration.toFixed(3)}s, speed=${walkRes.naturalSpeed.toFixed(2)}m/s]`,
);
console.log(
  `Wrote jog.vrma (${(jogRes.buf.length / 1024).toFixed(1)} KB) — CMU 16_35 optical mocap [dur=${jogRes.duration.toFixed(3)}s, speed=${jogRes.naturalSpeed.toFixed(2)}m/s]`,
);
console.log(`Wrote idle_talking.vrma (${(talkBuf.length / 1024).toFixed(1)} KB) — conversational idle`);
