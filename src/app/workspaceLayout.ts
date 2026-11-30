/**
 * Pure modular tiling layout math: pane ordering, macOS-Dock minimize/restore,
 * proportional resize weights, scene presets, and safe localStorage persistence.
 */

export type ModulePaneId = "workspace" | "browser" | "ai";

export interface PaneOpenState {
  workspace: boolean;
  browser: boolean;
  ai: boolean;
}

export interface PaneWeights {
  workspace: number;
  browser: number;
  ai: number;
}

export interface PersistedWorkspaceLayout {
  order: ModulePaneId[];
  open: PaneOpenState;
  weights: PaneWeights;
  railOpen: boolean;
  railWidth: number;
}

export const MODULE_PANE_IDS: readonly ModulePaneId[] = ["workspace", "browser", "ai"];
export const DEFAULT_PANE_ORDER: ModulePaneId[] = ["workspace", "browser", "ai"];
export const DEFAULT_PANE_WEIGHTS: PaneWeights = {
  workspace: 1.15,
  browser: 1.0,
  ai: 0.85,
};

export const PANE_MIN_WIDTH: Record<ModulePaneId, number> = {
  workspace: 340,
  browser: 290,
  ai: 310,
};

export const PANE_COLLAPSE_THRESHOLD: Record<ModulePaneId, number> = {
  workspace: 185,
  browser: 165,
  ai: 185,
};

export const PANE_LABELS: Record<ModulePaneId, string> = {
  workspace: "工作台",
  browser: "阅读窗",
  ai: "问点点",
};

export const LAYOUT_STORAGE_KEY = "diandian.modularLayout.v1";

/** Normalize any untrusted order array into a strict permutation of the 3 modules. */
export function normalizePaneOrder(raw: unknown): ModulePaneId[] {
  const valid = new Set<ModulePaneId>(MODULE_PANE_IDS);
  const seen = new Set<ModulePaneId>();
  const next: ModulePaneId[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && valid.has(item as ModulePaneId) && !seen.has(item as ModulePaneId)) {
        seen.add(item as ModulePaneId);
        next.push(item as ModulePaneId);
      }
    }
  }
  for (const id of DEFAULT_PANE_ORDER) {
    if (!seen.has(id)) next.push(id);
  }
  return next;
}

export function normalizePaneWeights(raw: unknown): PaneWeights {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const clamp = (val: unknown, fallback: number): number => {
    const n = typeof val === "number" && Number.isFinite(val) ? val : fallback;
    return Math.max(0.35, Math.min(4, n));
  };
  return {
    workspace: clamp(obj.workspace, DEFAULT_PANE_WEIGHTS.workspace),
    browser: clamp(obj.browser, DEFAULT_PANE_WEIGHTS.browser),
    ai: clamp(obj.ai, DEFAULT_PANE_WEIGHTS.ai),
  };
}

/** Return open state as-is; all panes may be minimized to reveal the 3D Study Desktop. */
export function normalizePaneOpen(raw: unknown, fallback: PaneOpenState): PaneOpenState {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    workspace: typeof obj.workspace === "boolean" ? obj.workspace : fallback.workspace,
    browser: typeof obj.browser === "boolean" ? obj.browser : fallback.browser,
    ai: typeof obj.ai === "boolean" ? obj.ai : fallback.ai,
  };
}

/** Check whether all main modular panes are currently minimized to reveal the 3D Study Desktop. */
export function isAllPanesMinimized(open: PaneOpenState): boolean {
  return !open.workspace && !open.browser && !open.ai;
}

/** Return currently open panes in their visual left-to-right order. */
export function getVisiblePanes(order: readonly ModulePaneId[], open: PaneOpenState): ModulePaneId[] {
  return order.filter((id) => open[id]);
}

/**
 * Swap a module with its nearest visible neighbor on the left (`-1`) or right (`+1`),
 * so clicking left/right always produces an immediate visual swap even when a middle module is minimized.
 */
export function movePaneByStep(
  order: readonly ModulePaneId[],
  id: ModulePaneId,
  delta: -1 | 1,
  open: PaneOpenState,
): ModulePaneId[] {
  const visible = getVisiblePanes(order, open);
  const visIdx = visible.indexOf(id);
  if (visIdx === -1) return [...order];
  const neighbor = visible[visIdx + delta];
  if (!neighbor) return [...order];

  const next = [...order];
  const idxA = next.indexOf(id);
  const idxB = next.indexOf(neighbor);
  if (idxA === -1 || idxB === -1) return next;
  next[idxA] = neighbor;
  next[idxB] = id;
  return next;
}

export function canMovePane(
  order: readonly ModulePaneId[],
  id: ModulePaneId,
  delta: -1 | 1,
  open: PaneOpenState,
): boolean {
  const visible = getVisiblePanes(order, open);
  const visIdx = visible.indexOf(id);
  if (visIdx === -1) return false;
  return Boolean(visible[visIdx + delta]);
}

/** Reorder `draggedId` relative to `targetId` (works for both topbar drag and Dock icon drag). */
export function reorderPaneToTarget(
  order: readonly ModulePaneId[],
  draggedId: ModulePaneId,
  targetId: ModulePaneId,
  placement: "before" | "after" = "before",
): ModulePaneId[] {
  if (draggedId === targetId) return [...order];
  const without = order.filter((id) => id !== draggedId);
  const targetIdx = without.indexOf(targetId);
  if (targetIdx === -1) return [...order];
  const insertAt = placement === "before" ? targetIdx : targetIdx + 1;
  without.splice(insertAt, 0, draggedId);
  return without;
}

/**
 * Compute concrete pixel widths for the visible panes in a stage of `stageWidth` px
 * (excluding split handles), honoring per-pane minimum widths proportionally.
 */
export function computePanePixelWidths(
  visiblePanes: readonly ModulePaneId[],
  weights: PaneWeights,
  stageWidth: number,
  handleWidth: number,
): Record<ModulePaneId, number> {
  const result: Record<ModulePaneId, number> = { workspace: 0, browser: 0, ai: 0 };
  if (visiblePanes.length === 0) return result;
  const usable = Math.max(240, stageWidth - Math.max(0, visiblePanes.length - 1) * handleWidth);
  if (visiblePanes.length === 1) {
    result[visiblePanes[0]!] = Math.round(usable);
    return result;
  }

  const totalMin = visiblePanes.reduce((sum, id) => sum + PANE_MIN_WIDTH[id], 0);
  if (usable <= totalMin) {
    // Gracefully scale minimums down when the window is unusually narrow.
    const ratio = usable / Math.max(1, totalMin);
    let assigned = 0;
    visiblePanes.forEach((id, idx) => {
      if (idx === visiblePanes.length - 1) {
        result[id] = Math.max(120, Math.round(usable - assigned));
      } else {
        const w = Math.max(120, Math.round(PANE_MIN_WIDTH[id] * ratio));
        result[id] = w;
        assigned += w;
      }
    });
    return result;
  }

  const totalWeight = visiblePanes.reduce((sum, id) => sum + Math.max(0.1, weights[id]), 0);
  const raw = new Map<ModulePaneId, number>();
  const locked = new Set<ModulePaneId>();
  let remainingWidth = usable;
  let remainingWeight = totalWeight;

  // Iteratively clamp panes that fall below their minimum width so other panes absorb the slack.
  for (let pass = 0; pass < visiblePanes.length; pass++) {
    let clampedAny = false;
    for (const id of visiblePanes) {
      if (locked.has(id)) continue;
      const share = (Math.max(0.1, weights[id]) / Math.max(0.01, remainingWeight)) * remainingWidth;
      if (share < PANE_MIN_WIDTH[id]) {
        raw.set(id, PANE_MIN_WIDTH[id]);
        locked.add(id);
        remainingWidth -= PANE_MIN_WIDTH[id];
        remainingWeight -= Math.max(0.1, weights[id]);
        clampedAny = true;
      }
    }
    if (!clampedAny) break;
  }

  let assigned = 0;
  visiblePanes.forEach((id, idx) => {
    if (idx === visiblePanes.length - 1) {
      result[id] = Math.max(120, Math.round(usable - assigned));
      return;
    }
    const w = locked.has(id)
      ? raw.get(id)!
      : (Math.max(0.1, weights[id]) / Math.max(0.01, remainingWeight)) * remainingWidth;
    const rounded = Math.round(w);
    result[id] = rounded;
    assigned += rounded;
  });

  return result;
}

/**
 * Update weights of an adjacent pair `(leftId, rightId)` when dragging their shared split handle by `deltaX`.
 * Returns either updated weights or a collapse signal if dragged past the edge collapse threshold.
 */
export function resizeAdjacentPanePair(input: {
  weights: PaneWeights;
  leftId: ModulePaneId;
  rightId: ModulePaneId;
  startLeftPx: number;
  startRightPx: number;
  deltaX: number;
}): { collapse?: ModulePaneId; weights: PaneWeights } {
  const { weights, leftId, rightId, startLeftPx, startRightPx, deltaX } = input;
  const pairPx = Math.max(1, startLeftPx + startRightPx);
  const desiredLeftPx = startLeftPx + deltaX;
  const desiredRightPx = pairPx - desiredLeftPx;

  if (desiredLeftPx < PANE_COLLAPSE_THRESHOLD[leftId]) {
    return { collapse: leftId, weights };
  }
  if (desiredRightPx < PANE_COLLAPSE_THRESHOLD[rightId]) {
    return { collapse: rightId, weights };
  }

  const minL = PANE_MIN_WIDTH[leftId];
  const minR = PANE_MIN_WIDTH[rightId];
  const clampedLeftPx =
    pairPx >= minL + minR
      ? Math.max(minL, Math.min(pairPx - minR, desiredLeftPx))
      : Math.max(120, Math.min(pairPx - 120, desiredLeftPx));
  const clampedRightPx = pairPx - clampedLeftPx;

  const pairWeight = Math.max(0.4, weights[leftId] + weights[rightId]);
  const nextLeftWeight = Number(((pairWeight * clampedLeftPx) / pairPx).toFixed(4));
  const nextRightWeight = Number(Math.max(0.1, pairWeight - nextLeftWeight).toFixed(4));

  return {
    weights: {
      ...weights,
      [leftId]: nextLeftWeight,
      [rightId]: nextRightWeight,
    },
  };
}

export function loadPersistedLayout(defaultRailWidth: number): PersistedWorkspaceLayout {
  const fallback: PersistedWorkspaceLayout = {
    order: [...DEFAULT_PANE_ORDER],
    open: { workspace: true, browser: true, ai: false },
    weights: { ...DEFAULT_PANE_WEIGHTS },
    railOpen: true,
    railWidth: defaultRailWidth,
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspaceLayout>;
    const open = normalizePaneOpen(parsed.open, fallback.open);
    const railWidth =
      typeof parsed.railWidth === "number" && Number.isFinite(parsed.railWidth)
        ? Math.max(160, Math.min(340, Math.round(parsed.railWidth)))
        : defaultRailWidth;
    return {
      order: normalizePaneOrder(parsed.order),
      open,
      weights: normalizePaneWeights(parsed.weights),
      railOpen: typeof parsed.railOpen === "boolean" ? parsed.railOpen : true,
      railWidth,
    };
  } catch {
    return fallback;
  }
}

export function savePersistedLayout(layout: PersistedWorkspaceLayout): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}
