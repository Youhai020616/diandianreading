import { describe, expect, it } from "vitest";
import {
  autoArrangeIconPositions,
  computeMaxGridCols,
  computeMaxGridRows,
  gridCellToPixels,
  moveIconToGridCell,
  pixelsToGridCell,
  reconcileIconPositions,
} from "../src/components/desktop/win10DesktopState";

describe("Windows 10 desktop icon grid layout & drag snapping", () => {
  it("reconciles icon positions without collisions and keeps valid saved cells", () => {
    const ids = ["this-pc", "recycle-bin", "browser", "flash"];
    const reconciled = reconcileIconPositions(
      ids,
      {
        "this-pc": { col: 0, row: 0 },
        "recycle-bin": { col: 0, row: 0 }, // collision must resolve cleanly
        browser: { col: 3, row: 2 },
        flash: { col: 99, row: 99 }, // out-of-bounds must wrap into free cell
      },
      6,
      10,
    );

    expect(reconciled["this-pc"]).toEqual({ col: 0, row: 0 });
    expect(reconciled["recycle-bin"]).toEqual({ col: 0, row: 1 });
    expect(reconciled.browser).toEqual({ col: 3, row: 2 });
    expect(reconciled.flash).toEqual({ col: 0, row: 2 });

    const uniqueCells = new Set(Object.values(reconciled).map((c) => `${c.col}:${c.row}`));
    expect(uniqueCells.size).toBe(ids.length);
  });

  it("snaps pixel coordinates to grid cells and swaps cleanly on occupied drop targets", () => {
    const maxRows = computeMaxGridRows(600, "medium");
    const maxCols = computeMaxGridCols(1024, "medium");
    expect(maxRows).toBeGreaterThanOrEqual(5);
    expect(maxCols).toBeGreaterThanOrEqual(8);

    const px = gridCellToPixels({ col: 2, row: 3 }, "medium");
    expect(pixelsToGridCell(px.x + 12, px.y - 8, "medium", maxCols, maxRows)).toEqual({
      col: 2,
      row: 3,
    });

    const initial = {
      a: { col: 0, row: 0 },
      b: { col: 1, row: 2 },
    };
    const swapped = moveIconToGridCell(initial, "a", { col: 1, row: 2 });
    expect(swapped.a).toEqual({ col: 1, row: 2 });
    expect(swapped.b).toEqual({ col: 0, row: 0 });
  });

  it("auto-arranges desktop icons in column-major order for default and name sorting", () => {
    const items = [
      { id: "c", label: "设置" },
      { id: "a", label: "此电脑" },
      { id: "b", label: "回收站" },
    ];
    const byDefault = autoArrangeIconPositions(items, "default", 2);
    expect(byDefault).toEqual({
      c: { col: 0, row: 0 },
      a: { col: 0, row: 1 },
      b: { col: 1, row: 0 },
    });

    const byName = autoArrangeIconPositions(items, "name", 5);
    expect(byName.a).toEqual({ col: 0, row: 0 });
    expect(byName.b).toEqual({ col: 0, row: 1 });
    expect(byName.c).toEqual({ col: 0, row: 2 });
  });
});
