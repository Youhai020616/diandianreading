import { SHELF_BAY_WIDTH, type LibraryHallLayout } from "./libraryBookModel";

export interface LibraryObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface LibraryObstacleCircle {
  cx: number;
  cz: number;
  radius: number;
}

export interface LibraryNavGrid {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cellSize: number;
  cols: number;
  rows: number;
  walkable: Uint8Array;
  obstacles: readonly LibraryObstacleBox[];
  circles: readonly LibraryObstacleCircle[];
  northDoorCenter: readonly [number, number];
}

export interface LibraryPoint2D {
  x: number;
  z: number;
}

export const LIBRARY_NORTH_DOOR_POS: readonly [number, number] = [-5.3, -8.0];
export const LIBRARY_NORTH_DOOR_APPROACH: readonly [number, number] = [-5.3, -6.75];
export const LIBRARY_AVATAR_SPAWN: readonly [number, number] = [-1.45, 4.45];

const AVATAR_BODY_RADIUS = 0.34;
const CELL_SIZE = 0.25;

/**
 * Builds an analytical, deterministic 2D obstacle & BFS navigation grid matching the exact
 * 15.6m × 16.0m architectural layout of `BookshopLibraryEngine` (`bookshopScene.ts`).
 */
export function buildLibraryNavGrid(layout: LibraryHallLayout): LibraryNavGrid {
  const pad = AVATAR_BODY_RADIUS;
  const minX = layout.westWallX + 0.42;
  const maxX = layout.eastWallX - 0.42;
  const minZ = layout.northWallZ + 0.48;
  const maxZ = layout.southWallZ - 0.42;

  const obstacles: LibraryObstacleBox[] = [
    // North window-sill 2-tier low slanted display rack (center x=1.25, len=10.3, z in [-8.0, -7.12])
    {
      minX: -3.95 - pad * 0.6,
      maxX: 6.45 + pad * 0.6,
      minZ: layout.northWallZ,
      maxZ: layout.northWallZ + 0.88 + pad,
    },
    // Foreground right wooden slanted lectern (center (0.24, 3.16), rot -0.24)
    {
      minX: 0.24 - 0.46 - pad,
      maxX: 0.24 + 0.46 + pad,
      minZ: 3.16 - 0.38 - pad,
      maxZ: 3.16 + 0.38 + pad,
    },
    // Foreground 4-stack table (center (-1.95, 1.65), 1.56 × 0.90)
    {
      minX: -1.95 - 0.78 - pad,
      maxX: -1.95 + 0.78 + pad,
      minZ: 1.65 - 0.45 - pad,
      maxZ: 1.65 + 0.45 + pad,
    },
    // Long Central 6-legged Gallery Table (center (1.95, -2.25), 0.92 × 5.40)
    {
      minX: 1.95 - 0.46 - pad,
      maxX: 1.95 + 0.46 + pad,
      minZ: -2.25 - 2.7 - pad,
      maxZ: -2.25 + 2.7 + pad,
    },
    // Boutique Checkout Counter (South-East, center (4.8, 5.95), 2.06 × 0.76, rot -0.35)
    {
      minX: 4.8 - 1.06 - pad,
      maxX: 4.8 + 1.06 + pad,
      minZ: 5.95 - 0.62 - pad,
      maxZ: 5.95 + 0.62 + pad,
    },
  ];

  // All 10 tall walnut wall bookcases (depth = 0.36m protruding inward from each wall)
  const bayHalfW = SHELF_BAY_WIDTH * 0.5;
  for (const bay of layout.bays) {
    if (bay.wall === "east") {
      obstacles.push({
        minX: layout.eastWallX - 0.38 - pad,
        maxX: layout.eastWallX,
        minZ: bay.centerZ - bayHalfW - pad * 0.4,
        maxZ: bay.centerZ + bayHalfW + pad * 0.4,
      });
    } else if (bay.wall === "west") {
      obstacles.push({
        minX: layout.westWallX,
        maxX: layout.westWallX + 0.38 + pad,
        minZ: bay.centerZ - bayHalfW - pad * 0.4,
        maxZ: bay.centerZ + bayHalfW + pad * 0.4,
      });
    } else if (bay.wall === "south") {
      obstacles.push({
        minX: bay.centerX - bayHalfW - pad * 0.4,
        maxX: bay.centerX + bayHalfW + pad * 0.4,
        minZ: layout.southWallZ - 0.38 - pad,
        maxZ: layout.southWallZ,
      });
    }
  }

  // 2 sunlit West cafe reading round tables (r=0.46m + body clearance)
  const circles: LibraryObstacleCircle[] = [
    { cx: -5.25, cz: 1.4, radius: 0.48 + pad },
    { cx: -5.25, cz: 4.35, radius: 0.48 + pad },
  ];

  const cols = Math.max(12, Math.ceil((maxX - minX) / CELL_SIZE));
  const rows = Math.max(12, Math.ceil((maxZ - minZ) / CELL_SIZE));
  const walkable = new Uint8Array(cols * rows);

  const isFree = (x: number, z: number): boolean => {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
    for (const box of obstacles) {
      if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) {
        return false;
      }
    }
    for (const c of circles) {
      const dx = x - c.cx;
      const dz = z - c.cz;
      if (dx * dx + dz * dz <= c.radius * c.radius) {
        return false;
      }
    }
    return true;
  };

  for (let row = 0; row < rows; row++) {
    const z = minZ + (row + 0.5) * CELL_SIZE;
    for (let col = 0; col < cols; col++) {
      const x = minX + (col + 0.5) * CELL_SIZE;
      walkable[row * cols + col] = isFree(x, z) ? 1 : 0;
    }
  }

  return {
    minX,
    maxX,
    minZ,
    maxZ,
    cellSize: CELL_SIZE,
    cols,
    rows,
    walkable,
    obstacles,
    circles,
    northDoorCenter: LIBRARY_NORTH_DOOR_POS,
  };
}

export function isLibraryPointWalkable(grid: LibraryNavGrid, x: number, z: number): boolean {
  if (x < grid.minX || x > grid.maxX || z < grid.minZ || z > grid.maxZ) return false;
  for (const box of grid.obstacles) {
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) return false;
  }
  for (const c of grid.circles) {
    const dx = x - c.cx;
    const dz = z - c.cz;
    if (dx * dx + dz * dz <= c.radius * c.radius) return false;
  }
  return true;
}

export function clampToNearestWalkablePoint(
  grid: LibraryNavGrid,
  x: number,
  z: number,
): LibraryPoint2D {
  if (isLibraryPointWalkable(grid, x, z)) return { x, z };
  const startCol = Math.max(0, Math.min(grid.cols - 1, Math.floor((x - grid.minX) / grid.cellSize)));
  const startRow = Math.max(0, Math.min(grid.rows - 1, Math.floor((z - grid.minZ) / grid.cellSize)));
  let bestCol = startCol;
  let bestRow = startRow;
  let bestDistSq = Infinity;

  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      if (grid.walkable[r * grid.cols + c] !== 1) continue;
      const cx = grid.minX + (c + 0.5) * grid.cellSize;
      const cz = grid.minZ + (r + 0.5) * grid.cellSize;
      const dSq = (cx - x) * (cx - x) + (cz - z) * (cz - z);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestCol = c;
        bestRow = r;
      }
    }
  }
  return {
    x: grid.minX + (bestCol + 0.5) * grid.cellSize,
    z: grid.minZ + (bestRow + 0.5) * grid.cellSize,
  };
}

/**
 * Smooth wall- and table-sliding step for continuous WASD / Arrow movement inside the 3D Library.
 */
export function stepLibraryWithWallSlide(
  grid: LibraryNavGrid,
  x: number,
  z: number,
  dx: number,
  dz: number,
): { x: number; z: number; moved: boolean } {
  const nx = x + dx;
  const nz = z + dz;
  if (isLibraryPointWalkable(grid, nx, nz)) {
    return { x: nx, z: nz, moved: Math.hypot(dx, dz) > 1e-5 };
  }
  if (Math.abs(dx) > 1e-5 && isLibraryPointWalkable(grid, nx, z)) {
    return { x: nx, z, moved: true };
  }
  if (Math.abs(dz) > 1e-5 && isLibraryPointWalkable(grid, x, nz)) {
    return { x, z: nz, moved: true };
  }
  return { x, z, moved: false };
}

function hasLineOfSight(
  grid: LibraryNavGrid,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(dist / (grid.cellSize * 0.45)));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!isLibraryPointWalkable(grid, ax + (bx - ax) * t, az + (bz - az) * t)) {
      return false;
    }
  }
  return true;
}

/**
 * 8-connected Dijkstra/BFS pathfinding across the 3D Library floor with line-of-sight smoothing
 * so clicking the oak floor or guiding the avatar to a book never walks through tables or shelves.
 */
export function findLibraryPath(
  grid: LibraryNavGrid,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
): LibraryPoint2D[] {
  const safeStart = clampToNearestWalkablePoint(grid, startX, startZ);
  const safeGoal = clampToNearestWalkablePoint(grid, goalX, goalZ);

  if (Math.hypot(safeGoal.x - safeStart.x, safeGoal.z - safeStart.z) < 0.14) {
    return [safeGoal];
  }
  if (hasLineOfSight(grid, safeStart.x, safeStart.z, safeGoal.x, safeGoal.z)) {
    return [safeGoal];
  }

  const toCell = (x: number, z: number) => ({
    col: Math.max(0, Math.min(grid.cols - 1, Math.floor((x - grid.minX) / grid.cellSize))),
    row: Math.max(0, Math.min(grid.rows - 1, Math.floor((z - grid.minZ) / grid.cellSize))),
  });
  const s = toCell(safeStart.x, safeStart.z);
  const g = toCell(safeGoal.x, safeGoal.z);
  const total = grid.cols * grid.rows;
  const startIdx = s.row * grid.cols + s.col;
  const goalIdx = g.row * grid.cols + g.col;

  const parent = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  const dirs: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  let found = false;
  while (head < tail) {
    const cur = queue[head++]!;
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const r = Math.floor(cur / grid.cols);
    const c = cur - r * grid.cols;

    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      const nIdx = nr * grid.cols + nc;
      if (visited[nIdx] || grid.walkable[nIdx] !== 1) continue;
      // Avoid corner-cutting tightly diagonally into table corners
      if (dc !== 0 && dr !== 0) {
        if (grid.walkable[r * grid.cols + nc] !== 1 || grid.walkable[nr * grid.cols + c] !== 1) {
          continue;
        }
      }
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue[tail++] = nIdx;
    }
  }

  if (!found) {
    return [safeGoal];
  }

  const rawPoints: LibraryPoint2D[] = [];
  let cursor = goalIdx;
  while (cursor !== -1 && cursor !== startIdx) {
    const r = Math.floor(cursor / grid.cols);
    const c = cursor - r * grid.cols;
    rawPoints.push({
      x: grid.minX + (c + 0.5) * grid.cellSize,
      z: grid.minZ + (r + 0.5) * grid.cellSize,
    });
    cursor = parent[cursor]!;
  }
  rawPoints.reverse();
  if (rawPoints.length > 0) {
    rawPoints[rawPoints.length - 1] = safeGoal;
  } else {
    rawPoints.push(safeGoal);
  }

  // Greedy line-of-sight string-pulling so movement is fluid instead of stair-stepping
  const smoothed: LibraryPoint2D[] = [];
  let anchor: LibraryPoint2D = safeStart;
  let i = 0;
  while (i < rawPoints.length) {
    let farthest = i;
    for (let j = rawPoints.length - 1; j > i; j--) {
      if (hasLineOfSight(grid, anchor.x, anchor.z, rawPoints[j]!.x, rawPoints[j]!.z)) {
        farthest = j;
        break;
      }
    }
    const chosen = rawPoints[farthest]!;
    smoothed.push(chosen);
    anchor = chosen;
    i = farthest + 1;
  }

  return smoothed;
}

export function isNearLibraryNorthDoor(x: number, z: number, thresholdMeters = 2.25): boolean {
  const dx = x - LIBRARY_NORTH_DOOR_POS[0];
  const dz = z - LIBRARY_NORTH_DOOR_POS[1];
  return Math.hypot(dx, dz) <= thresholdMeters;
}
