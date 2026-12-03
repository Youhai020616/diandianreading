import { describe, expect, it } from "vitest";
import {
  computeLibraryAvatarMetricScale,
  computeLibraryOpenBookAnchor,
} from "../src/components/library3d/libraryAvatarController";

describe("3D Library companion open-book palm anchor & metric scale", () => {
  it("anchors the open book strictly onto the palm-facing normal side at real 1:1 metric height", () => {
    const anchored = computeLibraryOpenBookAnchor({
      leftPalm: { x: 0.12, y: 1.08, z: 0.32 },
      rightPalm: { x: -0.12, y: 1.08, z: 0.32 },
      bookUpNormal: { x: 0, y: 0.738, z: -0.674 },
      bookRightAxis: { x: 1, y: 0, z: 0 },
      pageLift: 0,
      waveWeight: 0,
      palmClearanceMeters: 0.015,
    });

    // Centered horizontally between both palms, never artificially clamped to diorama 1.36m height!
    expect(anchored.x).toBeCloseTo(0, 4);
    expect(anchored.y).toBeCloseTo(1.08 + 0.738 * 0.015, 4);
    expect(anchored.z).toBeCloseTo(0.32 - 0.674 * 0.015, 4);
  });

  it("smoothly shifts the open book onto the right palm when waving hello with the left hand", () => {
    const cradled = computeLibraryOpenBookAnchor({
      leftPalm: { x: 0.25, y: 1.48, z: 0.12 },
      rightPalm: { x: -0.14, y: 1.06, z: 0.31 },
      bookUpNormal: { x: 0, y: 0.738, z: -0.674 },
      bookRightAxis: { x: 1, y: 0, z: 0 },
      pageLift: 0,
      waveWeight: 1,
      palmClearanceMeters: 0.015,
    });

    // Anchored purely from rightPalm + small right-cover offset, unaffected by raised left waving hand
    expect(cradled.x).toBeCloseTo(-0.14 + 0.048, 4);
    expect(cradled.y).toBeCloseTo(1.06 + 0.738 * 0.025, 4);
    expect(cradled.z).toBeCloseTo(0.31 - 0.674 * 0.025, 4);
  });

  it("keeps metric avatar scale bounded in realistic human proportions", () => {
    expect(computeLibraryAvatarMetricScale(1.62)).toBeCloseTo(1.0, 3);
    expect(computeLibraryAvatarMetricScale(1.2)).toBeGreaterThan(1.2);
    expect(computeLibraryAvatarMetricScale(2.1)).toBeLessThan(0.9);
  });
});
