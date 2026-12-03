import { describe, expect, it } from "vitest";
import {
  erodeWalkableMask,
  findWalkableGridPath,
  gridCellToWorld,
  keepLargestWalkableComponent,
  stepWithWallSlide,
  worldToGridCell,
} from "../src/components/desktop/roomNavGrid";
import {
  getStudyRoomSpot,
  resolveNearbyInteractHint,
  STUDY_ROOM_SPOTS,
} from "../src/components/desktop/studyRoomSpots";

describe("roomNavGrid & studyRoomSpots", () => {
  it("erodes obstacles cleanly and retains the largest connected walkable region", () => {
    const cols = 7;
    const rows = 7;
    const raw = new Array<boolean>(cols * rows).fill(true);
    for (let c = 0; c < cols; c++) raw[3 * cols + c] = false;
    raw[0 * cols + 0] = false;

    const eroded = erodeWalkableMask(raw, cols, rows, 1);
    const comp = keepLargestWalkableComponent(eroded, cols, rows);
    expect(comp.cells.length).toBeGreaterThan(0);
    for (const cell of comp.cells) {
      expect(eroded[cell.row * cols + cell.col]).toBe(true);
      expect(cell.row).not.toBe(3);
    }
  });

  it("slides smoothly along blocked furniture walls during WASD movement", () => {
    const grid = { cols: 6, rows: 6, minX: 0, maxX: 6, minZ: 0, maxZ: 6 };
    const mask = new Array<boolean>(36).fill(true);
    for (let r = 0; r < 6; r++) {
      for (let c = 3; c < 6; c++) mask[r * 6 + c] = false;
    }

    const res = stepWithWallSlide(grid, mask, 2.8, 2.5, 0.4, 0.3);
    expect(res.moved).toBe(true);
    expect(res.x).toBeCloseTo(2.8, 5);
    expect(res.z).toBeCloseTo(2.8, 5);

    const cell = worldToGridCell(grid, res.x, res.z);
    const back = gridCellToWorld(grid, cell.col, cell.row);
    expect(Math.abs(back.x - res.x)).toBeLessThanOrEqual(1);
    expect(findWalkableGridPath(mask, 6, 6, { col: 0, row: 0 }, { col: 2, row: 5 }).length).toBeGreaterThan(0);
  });

  it("resolves nearby interactive room spots and prioritizes the dog when standing beside it", () => {
    expect(STUDY_ROOM_SPOTS.length).toBeGreaterThanOrEqual(6);
    expect(getStudyRoomSpot("chess_table")?.linkedStation).toBe("boardgame");

    const chessHint = resolveNearbyInteractHint({
      avatarLocalX: 2.84,
      avatarLocalZ: 0.04,
      activeSpot: null,
      isWalking: false,
    });
    expect(chessHint?.spotId).toBe("chess_table");

    const dogHint = resolveNearbyInteractHint({
      avatarLocalX: 0.2,
      avatarLocalZ: -1.6,
      activeSpot: null,
      isWalking: false,
      dogLocalX: 0.4,
      dogLocalZ: -1.4,
    });
    expect(dogHint?.spotId).toBe("dog");

    const seatedChess = resolveNearbyInteractHint({
      avatarLocalX: 2.38,
      avatarLocalZ: -0.38,
      activeSpot: "chess_table",
      isWalking: false,
    });
    expect(seatedChess?.spotId).toBe("chess_table");
  });
});
