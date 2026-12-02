export const VINYL_WINDOW_SIZE = { width: 392, height: 114 } as const;
export const VINYL_DISC_SIZE = 66;
export const VINYL_DISC_EDGE_PAD = 24;
export const VINYL_CAPSULE_WIDTH = 344;

export interface VinylAnchorOffset {
  /** Distance from parent content right edge to the visible vinyl disc right edge. */
  offsetRight: number;
  /** Distance from parent content bottom edge to the visible vinyl disc bottom edge. */
  offsetBottom: number;
}

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VinylGeometryResult extends RectBox {
  expandDir: "left" | "right";
  discBounds: RectBox;
}

/**
 * Computes fixed-size (392x114) transparent window bounds positioned around the user's
 * vinyl disc anchor so the window NEVER resizes on hover (zero macOS frame jump/wobble)
 * and has 24px shadow feather clearance on all sides of the 66px platter.
 */
export function computeVinylWindowGeometry(
  parentContentBounds: RectBox,
  anchor: VinylAnchorOffset,
): VinylGeometryResult {
  const cb = parentContentBounds;
  const minMargin = 10;
  const maxOffsetRight = Math.max(minMargin, cb.width - VINYL_DISC_SIZE - minMargin);
  const maxOffsetBottom = Math.max(minMargin, cb.height - VINYL_DISC_SIZE - minMargin);
  const effRight = Math.max(minMargin, Math.min(maxOffsetRight, anchor.offsetRight));
  const effBottom = Math.max(minMargin, Math.min(maxOffsetBottom, anchor.offsetBottom));

  const discRight = cb.x + cb.width - effRight;
  const discLeft = discRight - VINYL_DISC_SIZE;
  const discBottom = cb.y + cb.height - effBottom;
  const discTop = discBottom - VINYL_DISC_SIZE;

  // Expand leftward unless the capsule would cross the parent window's left edge
  const canExpandLeft = discRight - VINYL_CAPSULE_WIDTH >= cb.x + 8;
  const expandDir: "left" | "right" = canExpandLeft ? "left" : "right";

  const x =
    expandDir === "left"
      ? discRight + VINYL_DISC_EDGE_PAD - VINYL_WINDOW_SIZE.width
      : discLeft - VINYL_DISC_EDGE_PAD;
  const y = discTop - VINYL_DISC_EDGE_PAD;

  return {
    x: Math.round(x),
    y: Math.round(y),
    width: VINYL_WINDOW_SIZE.width,
    height: VINYL_WINDOW_SIZE.height,
    expandDir,
    discBounds: {
      x: Math.round(discLeft),
      y: Math.round(discTop),
      width: VINYL_DISC_SIZE,
      height: VINYL_DISC_SIZE,
    },
  };
}

/**
 * Clamps a dragged window top-left so the visible 66x66 vinyl disc stays comfortably inside
 * the parent window bounds even though the transparent hover tail extends past one side.
 */
export function clampVinylDragPosition(
  parentContentBounds: RectBox,
  expandDir: "left" | "right",
  rawWinX: number,
  rawWinY: number,
): { x: number; y: number } {
  const cb = parentContentBounds;
  const minMargin = 10;
  const discOffsetX =
    expandDir === "left"
      ? VINYL_WINDOW_SIZE.width - VINYL_DISC_EDGE_PAD - VINYL_DISC_SIZE
      : VINYL_DISC_EDGE_PAD;
  const discOffsetY = VINYL_DISC_EDGE_PAD;

  const rawDiscX = rawWinX + discOffsetX;
  const rawDiscY = rawWinY + discOffsetY;

  const clampedDiscX = Math.max(
    cb.x + minMargin,
    Math.min(cb.x + cb.width - VINYL_DISC_SIZE - minMargin, rawDiscX),
  );
  const clampedDiscY = Math.max(
    cb.y + minMargin,
    Math.min(cb.y + cb.height - VINYL_DISC_SIZE - minMargin, rawDiscY),
  );

  return {
    x: Math.round(clampedDiscX - discOffsetX),
    y: Math.round(clampedDiscY - discOffsetY),
  };
}

/** Extracts the saved bottom-right disc anchor offset from a window's current bounds. */
export function extractVinylAnchorFromWindowBounds(
  parentContentBounds: RectBox,
  winBounds: RectBox,
  expandDir: "left" | "right",
): VinylAnchorOffset {
  const cb = parentContentBounds;
  const discRight =
    expandDir === "left"
      ? winBounds.x + winBounds.width - VINYL_DISC_EDGE_PAD
      : winBounds.x + VINYL_DISC_EDGE_PAD + VINYL_DISC_SIZE;
  const discBottom = winBounds.y + VINYL_DISC_EDGE_PAD + VINYL_DISC_SIZE;
  return {
    offsetRight: Math.max(10, Math.round(cb.x + cb.width - discRight)),
    offsetBottom: Math.max(10, Math.round(cb.y + cb.height - discBottom)),
  };
}
