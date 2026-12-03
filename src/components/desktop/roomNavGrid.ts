import * as THREE from "three";

export interface GridCell {
  col: number;
  row: number;
}

export interface RoomNavGrid {
  readonly cols: number;
  readonly rows: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly floorY: number;
  readonly cellHeights: Float32Array;
  readonly rawOpenMask: boolean[];
  readonly dogWalkable: boolean[];
  readonly dogWalkableCells: GridCell[];
  readonly avatarWalkable: boolean[];
  readonly avatarWalkableCells: GridCell[];
  readonly spawnX: number;
  readonly spawnY: number;
  readonly spawnZ: number;
}

let cachedRoomNavGrid: RoomNavGrid | null = null;

export function lerpAngleShortest(current: number, target: number, alpha: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.max(0, Math.min(1, alpha));
}

export function findNearestWalkableCell(
  walkable: readonly boolean[],
  cols: number,
  rows: number,
  targetCol: number,
  targetRow: number,
): GridCell | null {
  const clampC = Math.max(0, Math.min(cols - 1, targetCol));
  const clampR = Math.max(0, Math.min(rows - 1, targetRow));
  if (walkable[clampR * cols + clampC]) {
    return { col: clampC, row: clampR };
  }
  let best: GridCell | null = null;
  let bestDistSq = Infinity;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!walkable[r * cols + c]) continue;
      const dSq = (c - clampC) * (c - clampC) + (r - clampR) * (r - clampR);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = { col: c, row: r };
      }
    }
  }
  return best;
}

export function findWalkableGridPath(
  walkable: readonly boolean[],
  cols: number,
  rows: number,
  start: GridCell,
  goal: GridCell,
): GridCell[] {
  const safeStart = findNearestWalkableCell(walkable, cols, rows, start.col, start.row);
  const safeGoal = findNearestWalkableCell(walkable, cols, rows, goal.col, goal.row);
  if (!safeStart || !safeGoal) return [];
  if (safeStart.col === safeGoal.col && safeStart.row === safeGoal.row) return [safeGoal];

  const total = cols * rows;
  const visited = new Uint8Array(total);
  const parent = new Int32Array(total).fill(-1);
  const startIdx = safeStart.row * cols + safeStart.col;
  const goalIdx = safeGoal.row * cols + safeGoal.col;

  const queue: number[] = [startIdx];
  visited[startIdx] = 1;
  let head = 0;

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
  while (head < queue.length) {
    const cur = queue[head++]!;
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cc = cur % cols;
    const cr = (cur - cc) / cols;
    for (const [dc, dr] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (visited[nIdx] || !walkable[nIdx]) continue;
      if (dc !== 0 && dr !== 0) {
        if (!walkable[cr * cols + nc] || !walkable[nr * cols + cc]) continue;
      }
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue.push(nIdx);
    }
  }

  if (!found) return [];
  const raw: GridCell[] = [];
  let trace = goalIdx;
  while (trace !== -1 && trace !== startIdx) {
    const c = trace % cols;
    const r = (trace - c) / cols;
    raw.push({ col: c, row: r });
    trace = parent[trace]!;
  }
  raw.reverse();

  if (raw.length <= 2) return raw;
  const simplified: GridCell[] = [];
  let prev = safeStart;
  for (let i = 0; i < raw.length; i++) {
    const curr = raw[i]!;
    const next = raw[i + 1];
    if (!next) {
      simplified.push(curr);
      break;
    }
    const d1c = Math.sign(curr.col - prev.col);
    const d1r = Math.sign(curr.row - prev.row);
    const d2c = Math.sign(next.col - curr.col);
    const d2r = Math.sign(next.row - curr.row);
    if (d1c !== d2c || d1r !== d2r) {
      simplified.push(curr);
    }
    prev = curr;
  }
  return simplified;
}

export function erodeWalkableMask(
  source: readonly boolean[],
  cols: number,
  rows: number,
  radius: number,
): boolean[] {
  const out = new Array<boolean>(cols * rows).fill(false);
  if (radius <= 0) {
    for (let i = 0; i < source.length; i++) out[i] = Boolean(source[i]);
    return out;
  }
  for (let r = radius; r < rows - radius; r++) {
    for (let c = radius; c < cols - radius; c++) {
      let ok = true;
      for (let dr = -radius; dr <= radius && ok; dr++) {
        for (let dc = -radius; dc <= radius; dc++) {
          if (!source[(r + dr) * cols + (c + dc)]) {
            ok = false;
            break;
          }
        }
      }
      if (ok) out[r * cols + c] = true;
    }
  }
  return out;
}

export function keepLargestWalkableComponent(
  mask: readonly boolean[],
  cols: number,
  rows: number,
): { grid: boolean[]; cells: GridCell[] } {
  const total = cols * rows;
  const visited = new Uint8Array(total);
  let largest: GridCell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const startIdx = r * cols + c;
      if (!mask[startIdx] || visited[startIdx]) continue;
      const comp: GridCell[] = [];
      const q = [startIdx];
      visited[startIdx] = 1;
      for (let head = 0; head < q.length; head++) {
        const cur = q[head]!;
        const cc = cur % cols;
        const cr = (cur - cc) / cols;
        comp.push({ col: cc, row: cr });
        for (const [dc, dr] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nc = cc + dc;
          const nr = cr + dr;
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          const ni = nr * cols + nc;
          if (mask[ni] && !visited[ni]) {
            visited[ni] = 1;
            q.push(ni);
          }
        }
      }
      if (comp.length > largest.length) {
        largest = comp;
      }
    }
  }
  const grid = new Array<boolean>(total).fill(false);
  for (const cell of largest) {
    grid[cell.row * cols + cell.col] = true;
  }
  return { grid, cells: largest };
}

export function worldToGridCell(
  grid: Pick<RoomNavGrid, "cols" | "rows" | "minX" | "maxX" | "minZ" | "maxZ">,
  x: number,
  z: number,
): GridCell {
  const nx = (x - grid.minX) / Math.max(0.001, grid.maxX - grid.minX);
  const nz = (z - grid.minZ) / Math.max(0.001, grid.maxZ - grid.minZ);
  return {
    col: Math.max(0, Math.min(grid.cols - 1, Math.floor(nx * grid.cols))),
    row: Math.max(0, Math.min(grid.rows - 1, Math.floor(nz * grid.rows))),
  };
}

export function gridCellToWorld(
  grid: Pick<RoomNavGrid, "cols" | "rows" | "minX" | "maxX" | "minZ" | "maxZ">,
  col: number,
  row: number,
): { x: number; z: number } {
  return {
    x: grid.minX + ((col + 0.5) / grid.cols) * (grid.maxX - grid.minX),
    z: grid.minZ + ((row + 0.5) / grid.rows) * (grid.maxZ - grid.minZ),
  };
}

export function sampleNavGridHeight(grid: RoomNavGrid, x: number, z: number): number {
  const cell = worldToGridCell(grid, x, z);
  const h = grid.cellHeights[cell.row * grid.cols + cell.col];
  return typeof h === "number" && Number.isFinite(h) && Math.abs(h - grid.floorY) <= 0.14
    ? Math.max(grid.floorY, h)
    : grid.floorY;
}

export function isWorldPointWalkable(
  grid: Pick<RoomNavGrid, "cols" | "rows" | "minX" | "maxX" | "minZ" | "maxZ">,
  mask: readonly boolean[],
  x: number,
  z: number,
): boolean {
  if (x < grid.minX || x > grid.maxX || z < grid.minZ || z > grid.maxZ) return false;
  const cell = worldToGridCell(grid, x, z);
  return Boolean(mask[cell.row * grid.cols + cell.col]);
}

export function stepWithWallSlide(
  grid: Pick<RoomNavGrid, "cols" | "rows" | "minX" | "maxX" | "minZ" | "maxZ">,
  mask: readonly boolean[],
  curX: number,
  curZ: number,
  dx: number,
  dz: number,
): { x: number; z: number; moved: boolean } {
  const nextX = curX + dx;
  const nextZ = curZ + dz;
  if (isWorldPointWalkable(grid, mask, nextX, nextZ)) {
    return { x: nextX, z: nextZ, moved: Math.hypot(dx, dz) > 1e-5 };
  }
  if (Math.abs(dx) > 1e-5 && isWorldPointWalkable(grid, mask, nextX, curZ)) {
    return { x: nextX, z: curZ, moved: true };
  }
  if (Math.abs(dz) > 1e-5 && isWorldPointWalkable(grid, mask, curX, nextZ)) {
    return { x: curX, z: nextZ, moved: true };
  }
  if (!isWorldPointWalkable(grid, mask, curX, curZ)) {
    const startCell = worldToGridCell(grid, curX, curZ);
    const nearest = findNearestWalkableCell(mask, grid.cols, grid.rows, startCell.col, startCell.row);
    if (nearest) {
      const target = gridCellToWorld(grid, nearest.col, nearest.row);
      const toX = target.x - curX;
      const toZ = target.z - curZ;
      const dist = Math.hypot(toX, toZ);
      const stepLen = Math.min(dist, Math.max(0.05, Math.hypot(dx, dz)));
      if (dist > 1e-4) {
        return {
          x: curX + (toX / dist) * stepLen,
          z: curZ + (toZ / dist) * stepLen,
          moved: true,
        };
      }
    }
  }
  return { x: curX, z: curZ, moved: false };
}

export function buildSharedRoomNavGrid(
  meshes: THREE.Object3D[],
  bounds: THREE.Box3,
): RoomNavGrid {
  const spanBoundsX = bounds.max.x - bounds.min.x;
  if (
    cachedRoomNavGrid &&
    Math.abs((cachedRoomNavGrid.maxX - cachedRoomNavGrid.minX) - spanBoundsX * 0.88) < 0.25
  ) {
    return cachedRoomNavGrid;
  }

  const cols = 34;
  const rows = 34;
  const padX = (bounds.max.x - bounds.min.x) * 0.06;
  const padZ = (bounds.max.z - bounds.min.z) * 0.06;
  const minX = bounds.min.x + padX;
  const maxX = bounds.max.x - padX;
  const minZ = bounds.min.z + padZ;
  const maxZ = bounds.max.z - padZ;

  const total = cols * rows;
  const hitHeights = new Float32Array(total).fill(-Infinity);
  const spanX = Math.max(0.001, maxX - minX);
  const spanZ = Math.max(0.001, maxZ - minZ);
  const invSpanX = cols / spanX;
  const invSpanZ = rows / spanZ;

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  const rasterizeMesh = (obj: THREE.Object3D) => {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      const posAttr = mesh.geometry.attributes.position;
      if (!posAttr) return;
      mesh.updateWorldMatrix(true, false);
      const mat = mesh.matrixWorld;
      const idxAttr = mesh.geometry.index;
      const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);

      for (let t = 0; t < triCount; t++) {
        const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
        const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

        v0.fromBufferAttribute(posAttr, i0).applyMatrix4(mat);
        v1.fromBufferAttribute(posAttr, i1).applyMatrix4(mat);
        v2.fromBufferAttribute(posAttr, i2).applyMatrix4(mat);

        const tMinX = Math.min(v0.x, v1.x, v2.x);
        const tMaxX = Math.max(v0.x, v1.x, v2.x);
        if (tMaxX < minX || tMinX > maxX) continue;
        const tMinZ = Math.min(v0.z, v1.z, v2.z);
        const tMaxZ = Math.max(v0.z, v1.z, v2.z);
        if (tMaxZ < minZ || tMinZ > maxZ) continue;

        const denom = (v1.z - v2.z) * (v0.x - v2.x) + (v2.x - v1.x) * (v0.z - v2.z);
        if (Math.abs(denom) < 1e-7) continue;
        const invDenom = 1 / denom;

        const c0 = Math.max(0, Math.floor((tMinX - minX) * invSpanX));
        const c1 = Math.min(cols - 1, Math.floor((tMaxX - minX) * invSpanX));
        const r0 = Math.max(0, Math.floor((tMinZ - minZ) * invSpanZ));
        const r1 = Math.min(rows - 1, Math.floor((tMaxZ - minZ) * invSpanZ));

        for (let r = r0; r <= r1; r++) {
          const pz = minZ + ((r + 0.5) / rows) * spanZ;
          for (let c = c0; c <= c1; c++) {
            const px = minX + ((c + 0.5) / cols) * spanX;
            const w0 = ((v1.z - v2.z) * (px - v2.x) + (v2.x - v1.x) * (pz - v2.z)) * invDenom;
            if (w0 < -1e-4) continue;
            const w1 = ((v2.z - v0.z) * (px - v2.x) + (v0.x - v2.x) * (pz - v2.z)) * invDenom;
            if (w1 < -1e-4) continue;
            const w2 = 1 - w0 - w1;
            if (w2 < -1e-4) continue;

            const y = w0 * v0.y + w1 * v1.y + w2 * v2.y;
            const cellIdx = r * cols + c;
            if (y > hitHeights[cellIdx]!) {
              hitHeights[cellIdx] = y;
            }
          }
        }
      }
    });
  };

  for (const m of meshes) {
    rasterizeMesh(m);
  }

  const heightBins = new Map<number, { sum: number; count: number }>();
  const lowCutoff = bounds.min.y + (bounds.max.y - bounds.min.y) * 0.32;
  for (let i = 0; i < total; i++) {
    const y = hitHeights[i]!;
    if (!Number.isFinite(y)) {
      hitHeights[i] = NaN;
      continue;
    }
    if (y < lowCutoff) {
      const bin = Math.round(y / 0.08);
      const entry = heightBins.get(bin);
      if (entry) {
        entry.sum += y;
        entry.count += 1;
      } else {
        heightBins.set(bin, { sum: y, count: 1 });
      }
    }
  }

  let bestBin: { sum: number; count: number } | null = null;
  for (const entry of heightBins.values()) {
    if (!bestBin || entry.count > bestBin.count) {
      bestBin = entry;
    }
  }
  const floorY = bestBin && bestBin.count > 0 ? bestBin.sum / bestBin.count : bounds.min.y + 0.28;

  const rawOpenMask = new Array<boolean>(total).fill(false);
  for (let i = 0; i < total; i++) {
    const h = hitHeights[i]!;
    if (Number.isFinite(h) && Math.abs(h - floorY) <= 0.11) {
      rawOpenMask[i] = true;
    }
  }

  const eroded2 = erodeWalkableMask(rawOpenMask, cols, rows, 2);
  const eroded1 = erodeWalkableMask(rawOpenMask, cols, rows, 1);
  const dogMaskCandidate = eroded2.filter(Boolean).length >= 30 ? eroded2 : eroded1;
  const dogComp = keepLargestWalkableComponent(
    dogMaskCandidate.some(Boolean) ? dogMaskCandidate : rawOpenMask,
    cols,
    rows,
  );
  const avatarMaskCandidate = eroded1.filter(Boolean).length >= 36 ? eroded1 : rawOpenMask;
  const avatarComp = keepLargestWalkableComponent(avatarMaskCandidate, cols, rows);

  let spawnX = (minX + maxX) * 0.5;
  let spawnY = floorY;
  let spawnZ = (minZ + maxZ) * 0.5;
  if (dogComp.cells.length > 0) {
    let sumC = 0;
    let sumR = 0;
    for (const cell of dogComp.cells) {
      sumC += cell.col;
      sumR += cell.row;
    }
    const spawnCell =
      findNearestWalkableCell(
        dogComp.grid,
        cols,
        rows,
        Math.round(sumC / dogComp.cells.length),
        Math.round(sumR / dogComp.cells.length),
      ) ?? dogComp.cells[0]!;
    const pt = gridCellToWorld({ cols, rows, minX, maxX, minZ, maxZ }, spawnCell.col, spawnCell.row);
    spawnX = pt.x;
    spawnZ = pt.z;
    spawnY = floorY;
  }

  const gridData: RoomNavGrid = {
    cols,
    rows,
    minX,
    maxX,
    minZ,
    maxZ,
    floorY,
    cellHeights: hitHeights,
    rawOpenMask,
    dogWalkable: dogComp.grid,
    dogWalkableCells: dogComp.cells,
    avatarWalkable: avatarComp.grid,
    avatarWalkableCells: avatarComp.cells,
    spawnX,
    spawnY,
    spawnZ,
  };

  cachedRoomNavGrid = gridData;
  return gridData;
}
