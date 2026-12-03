export interface DesktopGridCell {
  col: number;
  row: number;
}

export type DesktopIconPositionMap = Record<string, DesktopGridCell>;

export type DesktopSortMode = "default" | "name";

export interface Win10ToastNotification {
  id: string;
  app: string;
  title: string;
  body: string;
  createdAt: number;
}

export interface RecycledDesktopNote {
  id: string;
  text: string;
  color: string;
  deletedAt: string;
}

export const ICON_POSITIONS_STORAGE_KEY = "diandian.win10.icon-positions.v1";
export const PINNED_TASKBAR_STORAGE_KEY = "diandian.win10.taskbar-pins.v1";
export const RECYCLE_BIN_STORAGE_KEY = "diandian.win10.recycle-bin.v1";

export const DEFAULT_PINNED_TASKBAR_IDS = [
  "explorer",
  "browser",
  "ai",
  "discover",
  "flash",
  "terminal",
] as const;

export function getDesktopGridMetrics(iconSize: "small" | "medium" | "large"): {
  cellW: number;
  cellH: number;
  gapX: number;
  gapY: number;
  padX: number;
  padY: number;
} {
  if (iconSize === "small") {
    return { cellW: 70, cellH: 66, gapX: 4, gapY: 4, padX: 8, padY: 10 };
  }
  if (iconSize === "large") {
    return { cellW: 90, cellH: 90, gapX: 6, gapY: 6, padX: 10, padY: 10 };
  }
  return { cellW: 80, cellH: 76, gapX: 6, gapY: 4, padX: 8, padY: 10 };
}

export function computeMaxGridRows(
  desktopHeight: number,
  iconSize: "small" | "medium" | "large",
): number {
  const m = getDesktopGridMetrics(iconSize);
  const usable = Math.max(180, desktopHeight - 40 - m.padY * 2);
  return Math.max(3, Math.floor((usable + m.gapY) / (m.cellH + m.gapY)));
}

export function computeMaxGridCols(
  desktopWidth: number,
  iconSize: "small" | "medium" | "large",
): number {
  const m = getDesktopGridMetrics(iconSize);
  const usable = Math.max(240, desktopWidth - m.padX * 2);
  return Math.max(3, Math.floor((usable + m.gapX) / (m.cellW + m.gapX)));
}

export function gridCellToPixels(
  cell: DesktopGridCell,
  iconSize: "small" | "medium" | "large",
): { x: number; y: number } {
  const m = getDesktopGridMetrics(iconSize);
  return {
    x: m.padX + cell.col * (m.cellW + m.gapX),
    y: m.padY + cell.row * (m.cellH + m.gapY),
  };
}

export function pixelsToGridCell(
  x: number,
  y: number,
  iconSize: "small" | "medium" | "large",
  maxCols: number,
  maxRows: number,
): DesktopGridCell {
  const m = getDesktopGridMetrics(iconSize);
  const col = Math.round((x - m.padX) / (m.cellW + m.gapX));
  const row = Math.round((y - m.padY) / (m.cellH + m.gapY));
  return {
    col: Math.max(0, Math.min(Math.max(0, maxCols - 1), col)),
    row: Math.max(0, Math.min(Math.max(0, maxRows - 1), row)),
  };
}

function cellKey(cell: DesktopGridCell): string {
  return `${cell.col}:${cell.row}`;
}

export function findNextFreeCell(
  occupied: ReadonlySet<string>,
  maxRows: number,
  maxCols = 24,
): DesktopGridCell {
  const safeRows = Math.max(1, maxRows);
  for (let col = 0; col < maxCols; col += 1) {
    for (let row = 0; row < safeRows; row += 1) {
      if (!occupied.has(`${col}:${row}`)) {
        return { col, row };
      }
    }
  }
  return { col: maxCols, row: 0 };
}

/**
 * Ensures every icon in `iconIds` has a valid, non-overlapping desktop grid cell.
 */
export function reconcileIconPositions(
  iconIds: readonly string[],
  saved: DesktopIconPositionMap,
  maxRows: number,
  maxCols = 20,
): DesktopIconPositionMap {
  const next: DesktopIconPositionMap = {};
  const occupied = new Set<string>();
  const safeRows = Math.max(1, maxRows);
  const safeCols = Math.max(1, maxCols);

  for (const id of iconIds) {
    const existing = saved[id];
    if (
      existing &&
      Number.isInteger(existing.col) &&
      Number.isInteger(existing.row) &&
      existing.col >= 0 &&
      existing.row >= 0 &&
      existing.row < safeRows &&
      existing.col < safeCols
    ) {
      const key = cellKey(existing);
      if (!occupied.has(key)) {
        next[id] = { col: existing.col, row: existing.row };
        occupied.add(key);
        continue;
      }
    }
    const free = findNextFreeCell(occupied, safeRows, safeCols);
    next[id] = free;
    occupied.add(cellKey(free));
  }
  return next;
}

/**
 * Moves an icon to the requested grid cell. If occupied by another icon, swaps their cells
 * cleanly so icons never stack invisibly on top of each other.
 */
export function moveIconToGridCell(
  positions: DesktopIconPositionMap,
  iconId: string,
  target: DesktopGridCell,
): DesktopIconPositionMap {
  const current = positions[iconId];
  if (!current) return positions;
  if (current.col === target.col && current.row === target.row) return positions;

  const occupantId = Object.keys(positions).find(
    (id) => id !== iconId && positions[id]?.col === target.col && positions[id]?.row === target.row,
  );
  const next: DesktopIconPositionMap = {
    ...positions,
    [iconId]: { col: target.col, row: target.row },
  };
  if (occupantId) {
    next[occupantId] = { col: current.col, row: current.row };
  }
  return next;
}

export function autoArrangeIconPositions(
  items: ReadonlyArray<{ id: string; label: string }>,
  sortMode: DesktopSortMode,
  maxRows: number,
): DesktopIconPositionMap {
  const ordered =
    sortMode === "name"
      ? [...items].sort((a, b) => a.label.localeCompare(b.label, "zh-Hans-CN"))
      : [...items];
  const safeRows = Math.max(1, maxRows);
  const next: DesktopIconPositionMap = {};
  ordered.forEach((item, index) => {
    next[item.id] = {
      col: Math.floor(index / safeRows),
      row: index % safeRows,
    };
  });
  return next;
}

export function loadSavedIconPositions(): DesktopIconPositionMap {
  try {
    const raw = window.localStorage.getItem(ICON_POSITIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: DesktopIconPositionMap = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (
        val &&
        typeof val === "object" &&
        typeof (val as DesktopGridCell).col === "number" &&
        typeof (val as DesktopGridCell).row === "number"
      ) {
        out[id] = {
          col: Math.max(0, Math.floor((val as DesktopGridCell).col)),
          row: Math.max(0, Math.floor((val as DesktopGridCell).row)),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function loadSavedPinnedTaskbarIds<T extends string>(
  validIds: ReadonlySet<T>,
  fallback: readonly T[],
): T[] {
  try {
    const raw = window.localStorage.getItem(PINNED_TASKBAR_STORAGE_KEY);
    if (!raw) return [...fallback];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...fallback];
    const filtered = parsed.filter((id): id is T => typeof id === "string" && validIds.has(id as T));
    return filtered.length > 0 ? Array.from(new Set(filtered)) : [...fallback];
  } catch {
    return [...fallback];
  }
}

export function loadRecycleBinNotes(): RecycledDesktopNote[] {
  try {
    const raw = window.localStorage.getItem(RECYCLE_BIN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (n): n is RecycledDesktopNote =>
        Boolean(n && typeof n.id === "string" && typeof n.text === "string" && typeof n.color === "string"),
    );
  } catch {
    return [];
  }
}
