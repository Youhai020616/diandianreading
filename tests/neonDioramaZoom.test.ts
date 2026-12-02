import { describe, expect, it } from "vitest";
import {
  clampZoomScale,
  computeFocusZoomStep,
  computeNextOverviewTarget,
  computeWheelZoomFactor,
  DIORAMA_MAX_ZOOM_SCALE,
  DIORAMA_MIN_ZOOM_SCALE,
  zoomScaleToPercent,
  type RoomPanBounds,
} from "../src/components/desktop/dioramaZoomMath";

const SAMPLE_BOUNDS: RoomPanBounds = {
  minX: -3,
  maxX: 3,
  minY: -2,
  maxY: 1.5,
  minZ: -3,
  maxZ: 3,
};

describe("3D Study Room zoom math", () => {
  it("clamps zoom scale cleanly and formats integer percentages", () => {
    expect(clampZoomScale(0.1)).toBe(DIORAMA_MIN_ZOOM_SCALE);
    expect(clampZoomScale(9)).toBe(DIORAMA_MAX_ZOOM_SCALE);
    expect(clampZoomScale(Number.NaN)).toBe(1);
    expect(zoomScaleToPercent(1)).toBe(100);
    expect(zoomScaleToPercent(1.456)).toBe(146);
  });

  it("responds briskly to macOS trackpad pinch (ctrlKey=true) while staying bounded on momentum scrolls", () => {
    const pinchIn = computeWheelZoomFactor({ deltaY: -8, deltaMode: 0, ctrlKey: true });
    const pinchOut = computeWheelZoomFactor({ deltaY: 8, deltaMode: 0, ctrlKey: true });
    expect(pinchIn).toBeGreaterThan(1.08);
    expect(pinchOut).toBeLessThan(0.93);
    expect(pinchIn * pinchOut).toBeCloseTo(1, 5);

    const smoothScroll = computeWheelZoomFactor({ deltaY: -24, deltaMode: 0, ctrlKey: false });
    expect(smoothScroll).toBeGreaterThan(1.02);
    expect(smoothScroll).toBeLessThan(1.08);

    // Huge momentum burst should stay softly bounded per event instead of slamming into walls
    const burst = computeWheelZoomFactor({ deltaY: -500, deltaMode: 0, ctrlKey: false });
    expect(burst).toBeLessThanOrEqual(1.17);

    // Discrete line-mode mouse wheel notch (deltaMode=1, deltaY=-3) should step cleanly
    const mouseNotch = computeWheelZoomFactor({ deltaY: -3, deltaMode: 1, ctrlKey: false });
    expect(mouseNotch).toBeGreaterThan(1.08);
    expect(mouseNotch).toBeLessThan(1.16);
  });

  it("computes signed close-up focus zoom steps consistently", () => {
    expect(computeFocusZoomStep({ deltaY: -10, deltaMode: 0, ctrlKey: true })).toBeLessThan(0);
    expect(computeFocusZoomStep({ deltaY: 10, deltaMode: 0, ctrlKey: true })).toBeGreaterThan(0);
  });

  it("pulls look-at target toward cursor on zoom-in (clamped to room) and smoothly recenters on zoom-out", () => {
    const defaultTarget = { x: 0, y: -1, z: 0 };

    // Zoom in while pointing far past room wall -> pulls toward corner, never outside roomPanBounds
    const zoomedIn = computeNextOverviewTarget({
      currentTarget: defaultTarget,
      defaultTarget,
      cursorWorldPoint: { x: 9, y: 0.5, z: -8 },
      prevZoom: 1.0,
      nextZoom: 1.8,
      bounds: SAMPLE_BOUNDS,
    });
    expect(zoomedIn.x).toBeGreaterThan(0.8);
    expect(zoomedIn.x).toBeLessThanOrEqual(SAMPLE_BOUNDS.maxX);
    expect(zoomedIn.z).toBeLessThan(-0.8);
    expect(zoomedIn.z).toBeGreaterThanOrEqual(SAMPLE_BOUNDS.minZ);

    // Zoom partially back out -> moves halfway back toward room center
    const partialOut = computeNextOverviewTarget({
      currentTarget: zoomedIn,
      defaultTarget,
      cursorWorldPoint: null,
      prevZoom: 1.8,
      nextZoom: 1.4,
      bounds: SAMPLE_BOUNDS,
    });
    expect(partialOut.x).toBeCloseTo(zoomedIn.x * 0.5, 4);
    expect(partialOut.z).toBeCloseTo(zoomedIn.z * 0.5, 4);

    // Zoom back to 100% overview -> fully recentered
    const fullOut = computeNextOverviewTarget({
      currentTarget: partialOut,
      defaultTarget,
      cursorWorldPoint: null,
      prevZoom: 1.4,
      nextZoom: 1.0,
      bounds: SAMPLE_BOUNDS,
    });
    expect(fullOut).toEqual(defaultTarget);
  });
});
