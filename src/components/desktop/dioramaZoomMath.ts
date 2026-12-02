export const DIORAMA_MIN_ZOOM_SCALE = 0.72;
export const DIORAMA_DEFAULT_ZOOM_SCALE = 1.0;
export const DIORAMA_MAX_ZOOM_SCALE = 2.8;

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface RoomPanBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface WheelZoomInput {
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
}

export function clampZoomScale(scale: number): number {
  if (!Number.isFinite(scale)) return DIORAMA_DEFAULT_ZOOM_SCALE;
  return Math.max(DIORAMA_MIN_ZOOM_SCALE, Math.min(DIORAMA_MAX_ZOOM_SCALE, scale));
}

export function zoomScaleToPercent(scale: number): number {
  return Math.round(clampZoomScale(scale) * 100);
}

/**
 * Converts WheelEvent deltas from macOS trackpad pinch (ctrlKey=true), smooth trackpad scroll,
 * and discrete mouse scroll wheels into a smooth multiplicative zoom factor (>1 zooms in, <1 zooms out).
 */
export function computeWheelZoomFactor(input: WheelZoomInput): number {
  const { deltaY, deltaMode, ctrlKey } = input;
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1;

  if (ctrlKey) {
    // macOS / Chromium trackpad pinch-to-zoom emits small deltaY values with ctrlKey=true.
    const clampedPinch = Math.max(-42, Math.min(42, deltaY));
    return Math.exp(-clampedPinch * 0.0115);
  }

  let pixelDelta = deltaY;
  if (deltaMode === 1) {
    // DOM_DELTA_LINE (discrete mouse wheel on Firefox/Windows/Linux)
    pixelDelta = deltaY * 18;
  } else if (deltaMode === 2) {
    // DOM_DELTA_PAGE
    pixelDelta = deltaY * 220;
  }

  // Softly compress high-velocity trackpad momentum bursts while keeping discrete wheel clicks snappy.
  const clampedPixels = Math.max(-110, Math.min(110, pixelDelta));
  const absPx = Math.abs(clampedPixels);
  const logStep =
    absPx >= 85
      ? Math.sign(clampedPixels) * Math.min(0.145, absPx * 0.00145)
      : clampedPixels * 0.0019;

  return Math.exp(-logStep);
}

/**
 * Converts a wheel event into a gentle additive offset for close-up station views (monitor/laptop/tv/ai).
 */
export function computeFocusZoomStep(input: WheelZoomInput): number {
  const factor = computeWheelZoomFactor(input);
  // Zoom in (factor > 1) reduces distance (negative step); zoom out increases distance.
  return -Math.log(factor) * 1.15;
}

export function clampTargetToRoomBounds(target: Vec3Like, bounds: RoomPanBounds): Vec3Like {
  return {
    x: Math.max(bounds.minX, Math.min(bounds.maxX, target.x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, target.y)),
    z: Math.max(bounds.minZ, Math.min(bounds.maxZ, target.z)),
  };
}

/**
 * Updates the overview look-at target when zooming:
 * - Zooming IN gently pulls the target toward the 3D point under the user's cursor (clamped inside room bounds).
 * - Zooming OUT smoothly recenter-blends the target back toward the default room center so zooming out never drifts.
 */
export function computeNextOverviewTarget(params: {
  currentTarget: Vec3Like;
  defaultTarget: Vec3Like;
  cursorWorldPoint: Vec3Like | null;
  prevZoom: number;
  nextZoom: number;
  bounds: RoomPanBounds;
}): Vec3Like {
  const { currentTarget, defaultTarget, cursorWorldPoint, prevZoom, nextZoom, bounds } = params;

  if (nextZoom > prevZoom && cursorWorldPoint && nextZoom > 1.02) {
    const zoomStepRatio = Math.max(0, 1 - prevZoom / nextZoom);
    const pull = Math.min(0.45, zoomStepRatio * 0.92);
    const clampedCursor = clampTargetToRoomBounds(cursorWorldPoint, bounds);
    return clampTargetToRoomBounds(
      {
        x: currentTarget.x + (clampedCursor.x - currentTarget.x) * pull,
        y: currentTarget.y + (clampedCursor.y - currentTarget.y) * pull,
        z: currentTarget.z + (clampedCursor.z - currentTarget.z) * pull,
      },
      bounds,
    );
  }

  if (nextZoom < prevZoom) {
    if (nextZoom <= 1.03) {
      return { ...defaultTarget };
    }
    const prevAbove = Math.max(0.001, prevZoom - 1.0);
    const nextAbove = Math.max(0, nextZoom - 1.0);
    const keepRatio = Math.max(0, Math.min(1, nextAbove / prevAbove));
    return clampTargetToRoomBounds(
      {
        x: defaultTarget.x + (currentTarget.x - defaultTarget.x) * keepRatio,
        y: defaultTarget.y + (currentTarget.y - defaultTarget.y) * keepRatio,
        z: defaultTarget.z + (currentTarget.z - defaultTarget.z) * keepRatio,
      },
      bounds,
    );
  }

  return clampTargetToRoomBounds(currentTarget, bounds);
}
