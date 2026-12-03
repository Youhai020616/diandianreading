import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildAvatarGreeting,
  computeAvatarChairScale,
  computeSeatedChairPlacement,
  DEFAULT_STUDY_AVATAR_CONFIG,
  isValidVrmGlbBuffer,
  mapCanonicalVrmEuler,
  resolveActiveAvatarPose,
  sanitizeStudyAvatarConfig,
  STUDY_AVATAR_PRESETS,
} from "../src/components/desktop/studyAvatarModel";

describe("studyAvatarModel", () => {
  it("sanitizes invalid or partial avatar config safely", () => {
    expect(sanitizeStudyAvatarConfig(null)).toEqual(DEFAULT_STUDY_AVATAR_CONFIG);
    expect(
      sanitizeStudyAvatarConfig({
        presetId: "shibu",
        poseMode: "music",
        accessories: { headphones: true, glasses: true },
        customFileName: "  my-reader.vrm  ",
      }),
    ).toEqual({
      presetId: "shibu",
      poseMode: "music",
      accessories: { headphones: true, glasses: true },
      customFileName: "my-reader.vrm",
    });

    expect(
      sanitizeStudyAvatarConfig({
        presetId: "haru",
        poseMode: "typing",
        accessories: { headphones: false, glasses: true },
      }),
    ).toEqual({
      presetId: "haru",
      poseMode: "typing",
      accessories: { headphones: false, glasses: true },
    });

    expect(
      sanitizeStudyAvatarConfig({
        presetId: "fumiriya",
        poseMode: "reading",
      }),
    ).toEqual({
      presetId: "fumiriya",
      poseMode: "reading",
      accessories: { headphones: false, glasses: false },
    });

    expect(
      sanitizeStudyAvatarConfig({
        presetId: "invalid-id",
        poseMode: "dancing",
      }),
    ).toEqual(DEFAULT_STUDY_AVATAR_CONFIG);
  });

  it("resolves active pose from study room context when set to auto", () => {
    expect(resolveActiveAvatarPose("auto", { musicPlaying: false, cameraView: "overview" })).toBe("reading");
    expect(resolveActiveAvatarPose("auto", { musicPlaying: true, cameraView: "overview" })).toBe("music");
    expect(resolveActiveAvatarPose("auto", { musicPlaying: false, cameraView: "laptop" })).toBe("music");
    expect(resolveActiveAvatarPose("auto", { musicPlaying: true, cameraView: "monitor" })).toBe("typing");
    expect(resolveActiveAvatarPose("auto", { musicPlaying: false, cameraView: "pinboard" })).toBe("typing");
    expect(resolveActiveAvatarPose("auto", { musicPlaying: false, cameraView: "tv" })).toBe("relax");
    // Explicit manual mode always overrides auto context
    expect(resolveActiveAvatarPose("relax", { musicPlaying: true, cameraView: "monitor" })).toBe("relax");
  });

  it("normalizes VRM scale and seated placement to clear both chair cushion and wood floor", () => {
    expect(computeAvatarChairScale(0.483, 0.571)).toBeCloseTo(2.02, 2);
    expect(computeAvatarChairScale(0.32, 0.45)).toBeLessThanOrEqual(2.45);
    expect(computeAvatarChairScale(0.95, 0.9)).toBeGreaterThanOrEqual(1.5);
    expect(computeAvatarChairScale(Number.NaN)).toBeCloseTo(2.02, 2);

    const vitaFit = computeSeatedChairPlacement({
      torsoHeightMeters: 0.483,
      thighLengthMeters: 0.372,
      lowerLegHeightMeters: 0.571,
    });
    // Knees cleanly clear chair front edge (Z=+0.845)
    expect(vitaFit.hipZ + 0.372 * vitaFit.scale).toBeGreaterThan(0.92);
    // Shoe soles stay cleanly above oak wood floor (Y=-0.776)
    const kneeY = vitaFit.hipY - 0.08;
    expect(kneeY - 0.571 * vitaFit.scale).toBeGreaterThan(-0.76);
  });

  it("maps canonical VRM 1.0 bone Euler angles cleanly to VRM 0.0 coordinates", () => {
    expect(mapCanonicalVrmEuler(-1.46, 0.1, -1.06, false)).toEqual([-1.46, 0.1, -1.06]);
    expect(mapCanonicalVrmEuler(-1.46, 0.1, -1.06, true)).toEqual([1.46, 0.1, 1.06]);
  });

  it("validates GLB/VRM binary headers and rejects malformed or empty buffers", () => {
    const valid = new Uint8Array(64);
    valid[0] = 0x67; // g
    valid[1] = 0x6c; // l
    valid[2] = 0x54; // T
    valid[3] = 0x46; // F
    expect(isValidVrmGlbBuffer(valid.buffer)).toBe(true);

    const invalid = new Uint8Array(64);
    invalid[0] = 0x50;
    expect(isValidVrmGlbBuffer(invalid.buffer)).toBe(false);
    expect(isValidVrmGlbBuffer(new ArrayBuffer(8))).toBe(false);
  });

  it("builds contextual greetings referencing active book or music", () => {
    const line = buildAvatarGreeting(
      { ...DEFAULT_STUDY_AVATAR_CONFIG, poseMode: "auto" },
      {
        musicPlaying: true,
        cameraView: "overview",
        recentBookTitle: "局外人",
        musicTitle: "落了白",
      },
      0,
    );
    expect(line).toContain("落了白");
  });

  it("ships valid CC0 VRM binaries for every built-in preset", () => {
    expect(STUDY_AVATAR_PRESETS).toHaveLength(4);
    const rootDir = path.resolve(__dirname, "..");
    for (const preset of STUDY_AVATAR_PRESETS) {
      const rel = preset.assetPath.replace(/^\.\//, "");
      const absPath = path.join(rootDir, "public", rel);
      expect(fs.existsSync(absPath), `Missing bundled VRM: ${absPath}`).toBe(true);

      const buf = fs.readFileSync(absPath);
      expect(buf.toString("ascii", 0, 4)).toBe("glTF");
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as {
        extensions?: { VRM?: { meta?: { licenseName?: string; commercialUssageName?: string } } };
      };
      expect(gltf.extensions?.VRM?.meta?.licenseName).toBe("CC0");
      expect(gltf.extensions?.VRM?.meta?.commercialUssageName).toBe("Allow");
    }
  });
});
