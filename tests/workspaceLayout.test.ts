import { describe, expect, it } from "vitest";
import {
  canMovePane,
  computePanePixelWidths,
  DEFAULT_PANE_ORDER,
  DEFAULT_PANE_WEIGHTS,
  getVisiblePanes,
  isAllPanesMinimized,
  movePaneByStep,
  normalizePaneOpen,
  normalizePaneOrder,
  normalizePaneWeights,
  PANE_MIN_WIDTH,
  reorderPaneToTarget,
  resizeAdjacentPanePair,
} from "../src/app/workspaceLayout";

describe("workspaceLayout modular engine", () => {
  it("normalizes corrupted or partial pane orders into a valid 3-pane permutation", () => {
    expect(normalizePaneOrder(null)).toEqual(DEFAULT_PANE_ORDER);
    expect(normalizePaneOrder(["ai", "ai", "bogus"])).toEqual(["ai", "workspace", "browser"]);
    expect(normalizePaneOrder(["browser", "ai", "workspace"])).toEqual(["browser", "ai", "workspace"]);
  });

  it("clamps invalid or out-of-range pane weights safely", () => {
    const weights = normalizePaneWeights({ workspace: -5, browser: 99, ai: Number.NaN });
    expect(weights.workspace).toBe(0.35);
    expect(weights.browser).toBe(4);
    expect(weights.ai).toBe(DEFAULT_PANE_WEIGHTS.ai);
  });

  it("allows minimizing all three modular panes to reveal the 3D Study Desktop", () => {
    const allClosed = { workspace: false, browser: false, ai: false };
    expect(isAllPanesMinimized(allClosed)).toBe(true);
    expect(getVisiblePanes(DEFAULT_PANE_ORDER, allClosed)).toEqual([]);
    expect(normalizePaneOpen(allClosed, { workspace: true, browser: true, ai: false })).toEqual(allClosed);
    expect(isAllPanesMinimized({ workspace: false, browser: true, ai: false })).toBe(false);
  });

  it("moves panes visually left/right even when a middle module is minimized to Dock", () => {
    const order = ["workspace", "browser", "ai"] as const;
    const onlyEndsOpen = { workspace: true, browser: false, ai: true };

    expect(getVisiblePanes(order, onlyEndsOpen)).toEqual(["workspace", "ai"]);
    expect(canMovePane(order, "workspace", -1, onlyEndsOpen)).toBe(false);
    expect(canMovePane(order, "workspace", 1, onlyEndsOpen)).toBe(true);
    expect(canMovePane(order, "ai", -1, onlyEndsOpen)).toBe(true);
    expect(canMovePane(order, "ai", 1, onlyEndsOpen)).toBe(false);

    // Clicking "move right" on workspace skips minimized browser and visibly swaps with AI
    const swapped = movePaneByStep(order, "workspace", 1, onlyEndsOpen);
    expect(swapped).toEqual(["ai", "browser", "workspace"]);
    expect(getVisiblePanes(swapped, onlyEndsOpen)).toEqual(["ai", "workspace"]);
  });

  it("reorders panes accurately for before/after drag-and-drop placements", () => {
    expect(reorderPaneToTarget(["workspace", "browser", "ai"], "ai", "workspace", "before")).toEqual([
      "ai",
      "workspace",
      "browser",
    ]);
    expect(reorderPaneToTarget(["workspace", "browser", "ai"], "workspace", "browser", "after")).toEqual([
      "browser",
      "workspace",
      "ai",
    ]);
    expect(reorderPaneToTarget(["workspace", "browser", "ai"], "browser", "browser", "before")).toEqual([
      "workspace",
      "browser",
      "ai",
    ]);
  });

  it("computes pixel widths honoring per-pane minimums and narrow viewport scaling", () => {
    const single = computePanePixelWidths(["browser"], DEFAULT_PANE_WEIGHTS, 1200, 7);
    expect(single.browser).toBe(1200);

    const triple = computePanePixelWidths(
      ["workspace", "browser", "ai"],
      { workspace: 3.5, browser: 0.4, ai: 0.4 },
      1200,
      7,
    );
    expect(triple.browser).toBeGreaterThanOrEqual(PANE_MIN_WIDTH.browser);
    expect(triple.ai).toBeGreaterThanOrEqual(PANE_MIN_WIDTH.ai);
    expect(triple.workspace + triple.browser + triple.ai).toBe(1200 - 14);

    // Narrow viewport below sum of minimums still distributes cleanly without overflow
    const narrow = computePanePixelWidths(["workspace", "browser", "ai"], DEFAULT_PANE_WEIGHTS, 700, 7);
    expect(narrow.workspace + narrow.browser + narrow.ai).toBe(700 - 14);
  });

  it("resizes adjacent pane pairs proportionally and signals collapse past edge thresholds", () => {
    const resized = resizeAdjacentPanePair({
      weights: { workspace: 1, browser: 1, ai: 1 },
      leftId: "workspace",
      rightId: "browser",
      startLeftPx: 500,
      startRightPx: 500,
      deltaX: 100,
    });
    expect(resized.collapse).toBeUndefined();
    expect(resized.weights.workspace).toBeCloseTo(1.2, 2);
    expect(resized.weights.browser).toBeCloseTo(0.8, 2);
    expect(resized.weights.ai).toBe(1);

    const collapseLeft = resizeAdjacentPanePair({
      weights: DEFAULT_PANE_WEIGHTS,
      leftId: "workspace",
      rightId: "browser",
      startLeftPx: 500,
      startRightPx: 500,
      deltaX: -360,
    });
    expect(collapseLeft.collapse).toBe("workspace");

    const collapseRight = resizeAdjacentPanePair({
      weights: DEFAULT_PANE_WEIGHTS,
      leftId: "workspace",
      rightId: "browser",
      startLeftPx: 500,
      startRightPx: 500,
      deltaX: 380,
    });
    expect(collapseRight.collapse).toBe("browser");
  });
});
