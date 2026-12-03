import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMAnimationLoaderPlugin, type VRMAnimation } from "@pixiv/three-vrm-animation";
import type { VRM, VRMHumanBoneName } from "@pixiv/three-vrm";
import {
  advancePurePursuitPath,
  computeDualSidedFloorCorrection,
  computeLocomotionBlendState,
  computeTurnAlignedVelocityStep,
  JOG_CLIP_NATURAL_SPEED_MPS,
  samplePurePursuitLookahead,
  VrmLocomotionMixer,
  WALK_CLIP_NATURAL_SPEED_MPS,
} from "../src/components/desktop/vrmLocomotion";

describe("VRM motion-capture locomotion", () => {
  it("parses all 4 bundled CC0 .vrma files with 52 humanoid rotation tracks and hips translation", async () => {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
    const animDir = path.resolve(process.cwd(), "public/animations");

    for (const file of ["idle.vrma", "walk.vrma", "jog.vrma", "idle_talking.vrma"]) {
      const buf = fs.readFileSync(path.join(animDir, file));
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const gltf = await loader.parseAsync(ab, "");
      const anims = gltf.userData.vrmAnimations as VRMAnimation[] | undefined;

      expect(anims, `${file} should expose vrmAnimations`).toBeDefined();
      expect(anims?.length).toBe(1);
      const anim = anims![0]!;
      expect(anim.duration).toBeGreaterThan(0.5);
      expect(anim.restHipsPosition.y).toBeGreaterThan(0.7);
      expect(anim.humanoidTracks.rotation.size).toBe(52);
      expect(anim.humanoidTracks.translation.size).toBe(1);
      expect(anim.humanoidTracks.translation.has("hips")).toBe(true);

      // Verify mathematically seamless loop closure across all 52 bone tracks
      for (const [boneName, tr] of anim.humanoidTracks.rotation.entries()) {
        const last = tr.values.length - 4;
        const q0 = new THREE.Quaternion(tr.values[0], tr.values[1], tr.values[2], tr.values[3]);
        const q1 = new THREE.Quaternion(
          tr.values[last],
          tr.values[last + 1],
          tr.values[last + 2],
          tr.values[last + 3],
        );
        expect(q0.angleTo(q1), `${file}:${boneName} loop seam`).toBeLessThan(0.015);
      }
    }
  });

  it("blends smoothly across idle, talking idle, walk, and phase-synced jog with stride-locked timeScale", () => {
    const idle = computeLocomotionBlendState({ normalizedSpeed: 0 });
    expect(idle.idleWeight).toBe(1);
    expect(idle.talkingWeight).toBe(0);
    expect(idle.walkWeight).toBe(0);
    expect(idle.jogWeight).toBe(0);

    const talking = computeLocomotionBlendState({ normalizedSpeed: 0, preferTalkingIdle: true });
    expect(talking.idleWeight).toBe(0);
    expect(talking.talkingWeight).toBe(1);

    const walk = computeLocomotionBlendState({ normalizedSpeed: WALK_CLIP_NATURAL_SPEED_MPS });
    expect(walk.walkWeight).toBe(1);
    expect(walk.jogWeight).toBe(0);
    expect(walk.walkTimeScale).toBeCloseTo(1, 3);
    expect(walk.syncWalkJogPhase).toBe(false);

    const transition = computeLocomotionBlendState({ normalizedSpeed: 2.08 });
    expect(transition.syncWalkJogPhase).toBe(true);
    expect(transition.walkWeight).toBeGreaterThan(0.1);
    expect(transition.jogWeight).toBeGreaterThan(0.1);
    expect(transition.walkWeight + transition.jogWeight).toBeCloseTo(1, 5);

    const jog = computeLocomotionBlendState({ normalizedSpeed: JOG_CLIP_NATURAL_SPEED_MPS });
    expect(jog.jogWeight).toBe(1);
    expect(jog.walkWeight).toBe(0);
    expect(jog.jogTimeScale).toBeCloseTo(1, 3);
  });

  it("applies smooth start/stop inertia and throttles ground travel on 180-degree pivots", () => {
    // First frame starting forward from rest ramps smoothly instead of teleporting to full speed
    const start = computeTurnAlignedVelocityStep({
      velX: 0,
      velZ: 0,
      desiredDirX: 0,
      desiredDirZ: 1,
      targetSpeed: 1.5,
      currentYaw: 0,
      dt: 0.016,
    });
    expect(start.speed).toBeGreaterThan(0.1);
    expect(start.speed).toBeLessThan(0.6);

    // Sharp 180-degree reversal throttles speed so character pivots cleanly instead of moonwalking backward
    let velX = 0;
    let velZ = 0;
    for (let i = 0; i < 6; i++) {
      const rev = computeTurnAlignedVelocityStep({
        velX,
        velZ,
        desiredDirX: 0,
        desiredDirZ: -1,
        targetSpeed: 1.5,
        currentYaw: 0, // still facing +Z while wanting to go -Z
        dt: 0.016,
      });
      velX = rev.velX;
      velZ = rev.velZ;
    }
    expect(Math.hypot(velX, velZ)).toBeLessThan(0.45);

    // Braking with zero input smoothly decays to 0
    let bx = 0;
    let bz = 1.4;
    for (let i = 0; i < 40; i++) {
      const stop = computeTurnAlignedVelocityStep({
        velX: bx,
        velZ: bz,
        desiredDirX: 0,
        desiredDirZ: 0,
        targetSpeed: 0,
        currentYaw: 0,
        dt: 0.016,
      });
      bx = stop.velX;
      bz = stop.velZ;
    }
    expect(Math.hypot(bx, bz)).toBe(0);
  });

  it("prevents floor penetration immediately and seats floating stance soles without breaking jog flight", () => {
    // Hard upward lift when shoe penetrates below floor
    const lift = computeDualSidedFloorCorrection({
      minSoleY: -0.04,
      targetFloorY: 0.002,
      jogWeight: 0,
      heightRatio: 1,
      dt: 0.016,
    });
    expect(lift).toBeCloseTo(0.042, 4);

    // Smooth downward pull during walk when stance foot hovers above floor
    const seat = computeDualSidedFloorCorrection({
      minSoleY: 0.052,
      targetFloorY: 0.002,
      jogWeight: 0,
      heightRatio: 1,
      dt: 0.016,
    });
    expect(seat).toBeLessThan(0);
    expect(Math.abs(seat)).toBeGreaterThan(0.01);

    // Preserves brief natural airborne flight (~3cm) during full jog
    const jogAir = computeDualSidedFloorCorrection({
      minSoleY: 0.032,
      targetFloorY: 0.002,
      jogWeight: 1,
      heightRatio: 1,
      dt: 0.016,
    });
    expect(jogAir).toBe(0);

    // Still pulls down excessive float even while jogging
    const jogExcess = computeDualSidedFloorCorrection({
      minSoleY: 0.16,
      targetFloorY: 0.002,
      jogWeight: 1,
      heightRatio: 1,
      dt: 0.016,
    });
    expect(jogExcess).toBeLessThan(0);
  });

  it("never accumulates spine or head roll across 100 consecutive turning frames on static tracks", async () => {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
    const animDir = path.resolve(process.cwd(), "public/animations");
    const load = async (file: string): Promise<VRMAnimation> => {
      const buf = fs.readFileSync(path.join(animDir, file));
      const gltf = await loader.parseAsync(
        buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
        "",
      );
      return (gltf.userData.vrmAnimations as VRMAnimation[])[0]!;
    };
    const [idle, walk, jog, idleTalking] = await Promise.all([
      load("idle.vrma"),
      load("walk.vrma"),
      load("jog.vrma"),
      load("idle_talking.vrma"),
    ]);

    // Build minimal normalized humanoid skeleton matching VRM 0.x
    const scene = new THREE.Group();
    const boneMap = new Map<VRMHumanBoneName, THREE.Object3D>();
    const chain: VRMHumanBoneName[] = ["hips", "spine", "chest", "upperChest", "neck", "head"];
    let parent: THREE.Object3D = scene;
    for (const name of chain) {
      const node = new THREE.Object3D();
      node.name = `Normalized_${name}`;
      if (name === "hips") node.position.set(0, 0.92, 0);
      parent.add(node);
      boneMap.set(name, node);
      parent = node;
    }

    const fakeVrm = {
      scene,
      meta: { metaVersion: "0" },
      lookAt: null,
      humanoid: {
        normalizedRestPose: { hips: { position: [0, 0.92, 0] } },
        getNormalizedBoneNode: (n: VRMHumanBoneName) => boneMap.get(n) ?? null,
      },
    } as unknown as VRM;

    const mixer = new VrmLocomotionMixer(fakeVrm, { idle, walk, jog, idleTalking }, 1.0);
    mixer.activate();

    // Simulate 100 consecutive frames of hard right turn while walking and count synced footsteps
    let footsteps = 0;
    for (let i = 0; i < 100; i++) {
      mixer.update(0.016, {
        worldSpeed: 1.5,
        turnRateRadPerSec: 4.5,
        onFootstep: () => {
          footsteps++;
        },
      });
    }
    expect(footsteps).toBeGreaterThanOrEqual(2);
    expect(footsteps).toBeLessThanOrEqual(5);
    const spineEuler = new THREE.Euler().setFromQuaternion(boneMap.get("spine")!.quaternion, "YXZ");
    const headEuler = new THREE.Euler().setFromQuaternion(boneMap.get("head")!.quaternion, "YXZ");
    // Real optical mocap spine counter-tilts ~±7° (0.12 rad) to balance pelvis; must NEVER accumulate toward 90°
    expect(Math.abs(spineEuler.z)).toBeLessThan(0.24);
    expect(Math.abs(headEuler.z)).toBeLessThan(0.18);

    // Walking straight for 30 frames keeps spine naturally bounded (~±8°) with zero stuck turn bank
    for (let i = 0; i < 30; i++) {
      mixer.update(0.016, { worldSpeed: 1.5, turnRateRadPerSec: 0 });
    }
    const straightSpine = new THREE.Euler().setFromQuaternion(boneMap.get("spine")!.quaternion, "YXZ");
    expect(Math.abs(straightSpine.z)).toBeLessThan(0.16);

    // Idle must not emit any footsteps
    for (let i = 0; i < 40; i++) {
      mixer.update(0.016, { worldSpeed: 0, turnRateRadPerSec: 0 });
    }
    let idleFootsteps = 0;
    for (let i = 0; i < 60; i++) {
      mixer.update(0.016, {
        worldSpeed: 0,
        turnRateRadPerSec: 0,
        onFootstep: () => {
          idleFootsteps++;
        },
      });
    }
    expect(idleFootsteps).toBe(0);

    mixer.dispose();
  });

  it("enforces exact L/R half-cycle symmetry, zero Z-surge, and C1 wrap smoothness on walk.vrma and jog.vrma", async () => {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMAnimationLoaderPlugin(parser));
    const animDir = path.resolve(process.cwd(), "public/animations");

    const mirrorYZ = (q: THREE.Quaternion) => new THREE.Quaternion(q.x, -q.y, -q.z, q.w).normalize();
    const readQuat = (arr: Float32Array | ArrayLike<number>, i: number) =>
      new THREE.Quaternion(arr[i * 4]!, arr[i * 4 + 1]!, arr[i * 4 + 2]!, arr[i * 4 + 3]!).normalize();

    for (const file of ["walk.vrma", "jog.vrma"]) {
      const buf = fs.readFileSync(path.join(animDir, file));
      const gltf = await loader.parseAsync(
        buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
        "",
      );
      const anim = (gltf.userData.vrmAnimations as VRMAnimation[])[0]!;
      const hipsPos = anim.humanoidTracks.translation.get("hips")!;
      const count = hipsPos.times.length;
      const M = count - 1;
      const half = M / 2;
      expect(M % 2).toBe(0);

      // Zero forward/backward hips Z-surge during continuous in-place walking/jogging
      for (let i = 0; i < count; i++) {
        expect(Math.abs(hipsPos.values[i * 3 + 2]!), `${file} hips Z surge`).toBeLessThan(0.002);
      }

      // Exact L/R half-cycle mirror symmetry on arms & legs
      for (const [lBone, rBone] of [
        ["leftUpperArm", "rightUpperArm"],
        ["leftUpperLeg", "rightUpperLeg"],
        ["leftLowerLeg", "rightLowerLeg"],
      ] as const) {
        const lTrack = anim.humanoidTracks.rotation.get(lBone)!;
        const rTrack = anim.humanoidTracks.rotation.get(rBone)!;
        for (let i = 0; i < M; i++) {
          const qL = readQuat(lTrack.values, i);
          const qRShifted = mirrorYZ(readQuat(rTrack.values, (i + half) % M));
          expect(qL.angleTo(qRShifted), `${file}:${lBone}/${rBone}@${i}`).toBeLessThan(0.005);
        }
      }

      // C1 angular-velocity continuity across the loop wrap boundary (prevents 1Hz hitch!)
      const dt = anim.duration / M;
      for (const bone of ["hips", "leftUpperLeg", "rightUpperLeg"] as const) {
        const tr = anim.humanoidTracks.rotation.get(bone)!;
        const vBefore = readQuat(tr.values, M - 1).angleTo(readQuat(tr.values, 0)) / dt;
        const vAfter = readQuat(tr.values, 0).angleTo(readQuat(tr.values, 1)) / dt;
        expect(Math.abs(vAfter - vBefore), `${file}:${bone} C1 seam jump`).toBeLessThan(0.45);
      }
    }

    // Pure-pursuit lookahead + corner advancement always converges cleanly through sharp 90-deg turns (zero orbiting!)
    const aim = samplePurePursuitLookahead(
      0,
      0,
      [
        { x: 0, z: 0.3 },
        { x: 0.6, z: 0.3 },
      ],
      0.5,
    );
    expect(aim).not.toBeNull();
    expect(aim!.x).toBeCloseTo(0.2, 4);
    expect(aim!.z).toBeCloseTo(0.3, 4);

    // Simulate a sharp 90-deg Study Room path where lookahead (0.65) > popRadius (0.38)
    const simPath = [
      { x: 0, z: 0.8 },
      { x: 1.4, z: 0.8 },
      { x: 1.4, z: -0.6 },
    ];
    let sx = 0;
    let sz = 0;
    let vx = 0;
    let vz = 0;
    let yaw = 0;
    let arrived = false;
    for (let step = 0; step < 240; step++) {
      advancePurePursuitPath(sx, sz, simPath, 0.38, 0.65);
      const next = simPath[0]!;
      const dx = next.x - sx;
      const dz = next.z - sz;
      const dist = Math.hypot(dx, dz);
      if (simPath.length === 1 && dist <= 0.1) {
        arrived = true;
        break;
      }
      const target =
        simPath.length > 1 ? samplePurePursuitLookahead(sx, sz, simPath, 0.65) ?? next : next;
      const st = computeTurnAlignedVelocityStep({
        velX: vx,
        velZ: vz,
        desiredDirX: target.x - sx,
        desiredDirZ: target.z - sz,
        targetSpeed: 2.45,
        currentYaw: yaw,
        dt: 0.016,
      });
      vx = st.velX;
      vz = st.velZ;
      if (st.targetYaw !== null) yaw = st.targetYaw;
      if (simPath.length === 1 && dist < 0.48) {
        const dStep = Math.min(dist, st.speed * 0.016);
        sx += (dx / dist) * dStep;
        sz += (dz / dist) * dStep;
      } else {
        sx += vx * 0.016;
        sz += vz * 0.016;
      }
    }
    expect(arrived).toBe(true);
    expect(simPath.length).toBe(1);
  });
});
