import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  findNearestWalkableCell,
  findWalkableGridPath,
  lerpAngleShortest,
  resolveDogClipName,
} from "../src/components/desktop/dioramaDogController";

describe("3D Diorama Golden Retriever floor pathfinding", () => {
  it("routes cleanly around furniture obstacles without cutting diagonal corners", () => {
    // 5x5 floor grid with a 3-cell furniture barrier down the center column (col = 2, rows 0..2)
    const cols = 5;
    const rows = 5;
    const walkable = new Array<boolean>(cols * rows).fill(true);
    walkable[0 * cols + 2] = false;
    walkable[1 * cols + 2] = false;
    walkable[2 * cols + 2] = false;

    const path = findWalkableGridPath(walkable, cols, rows, { col: 0, row: 1 }, { col: 4, row: 1 });
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ col: 4, row: 1 });
    // Every waypoint must be walkable and never land inside the furniture barrier
    for (const pt of path) {
      expect(walkable[pt.row * cols + pt.col]).toBe(true);
    }
    // Path must route below row 2 (around the barrier at row 3 or 4)
    expect(path.some((pt) => pt.row >= 3)).toBe(true);
  });

  it("falls back to the nearest open oak floor cell when clicking near furniture", () => {
    const cols = 4;
    const rows = 4;
    const walkable = new Array<boolean>(cols * rows).fill(false);
    walkable[2 * cols + 2] = true;
    walkable[2 * cols + 3] = true;

    expect(findNearestWalkableCell(walkable, cols, rows, 0, 0)).toEqual({ col: 2, row: 2 });
    expect(findNearestWalkableCell(walkable, cols, rows, 3, 2)).toEqual({ col: 3, row: 2 });
  });

  it("interpolates 3D dog yaw along the shortest arc across the ±PI seam", () => {
    const start = Math.PI - 0.1;
    const target = -Math.PI + 0.1;
    const mid = lerpAngleShortest(start, target, 0.5);
    // Should step +0.1 across +PI instead of rotating ~350 deg backward
    expect(mid).toBeCloseTo(Math.PI, 4);
  });

  it("resolves skeletal animation clip names cleanly and bundles valid CC0 3D golden-dog.glb", () => {
    const absPath = path.resolve(__dirname, "..", "public", "models", "golden-dog.glb");
    expect(fs.existsSync(absPath)).toBe(true);

    const buf = fs.readFileSync(absPath);
    expect(buf.toString("ascii", 0, 4)).toBe("glTF");
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8")) as {
      animations?: Array<{ name?: string }>;
    };
    const names = (gltf.animations ?? []).map((a) => a.name ?? "");
    expect(resolveDogClipName("idle", names)).toBe("AnimalArmature|Idle");
    expect(resolveDogClipName("walk", names)).toBe("AnimalArmature|Walk");
    expect(resolveDogClipName("run", names)).toBe("AnimalArmature|Gallop");
    expect(resolveDogClipName("jump", names)).toBe("AnimalArmature|Jump_ToIdle");
  });
});
