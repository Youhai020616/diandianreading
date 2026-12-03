import { describe, expect, it } from "vitest";
import { computeLibraryHallLayout } from "../src/components/library3d/libraryBookModel";
import {
  buildLibraryNavGrid,
  clampToNearestWalkablePoint,
  findLibraryPath,
  isLibraryPointWalkable,
  isNearLibraryNorthDoor,
  LIBRARY_AVATAR_SPAWN,
  LIBRARY_NORTH_DOOR_APPROACH,
  stepLibraryWithWallSlide,
} from "../src/components/library3d/libraryNavGrid";

describe("libraryNavGrid", () => {
  const layout = computeLibraryHallLayout([]);
  const grid = buildLibraryNavGrid(layout);

  it("marks spawn and North Door approach walkable while blocking tables, lectern, counter, and cafe tables", () => {
    expect(isLibraryPointWalkable(grid, LIBRARY_AVATAR_SPAWN[0], LIBRARY_AVATAR_SPAWN[1])).toBe(true);
    expect(
      isLibraryPointWalkable(grid, LIBRARY_NORTH_DOOR_APPROACH[0], LIBRARY_NORTH_DOOR_APPROACH[1]),
    ).toBe(true);

    // Blocked furniture footprints
    expect(isLibraryPointWalkable(grid, 1.95, -2.25)).toBe(false); // Central 6-legged gallery table
    expect(isLibraryPointWalkable(grid, -1.95, 1.65)).toBe(false); // Foreground 4-stack table
    expect(isLibraryPointWalkable(grid, 0.24, 3.16)).toBe(false); // Foreground lectern
    expect(isLibraryPointWalkable(grid, 4.8, 5.95)).toBe(false); // Checkout counter
    expect(isLibraryPointWalkable(grid, -5.25, 1.4)).toBe(false); // West cafe table
    expect(isLibraryPointWalkable(grid, 7.7, -1.15)).toBe(false); // East wall bookcase
  });

  it("routes around central gallery table cleanly via BFS without cutting through furniture", () => {
    // West side of central table -> East side of central table
    const path = findLibraryPath(grid, 0.5, -2.2, 3.5, -2.2);
    expect(path.length).toBeGreaterThan(1);
    for (const pt of path) {
      expect(isLibraryPointWalkable(grid, pt.x, pt.z)).toBe(true);
    }
    const end = path[path.length - 1]!;
    expect(Math.hypot(end.x - 3.5, end.z - -2.2)).toBeLessThan(0.35);
  });

  it("slides cleanly along furniture boundaries during WASD movement and detects North Door proximity", () => {
    const start = clampToNearestWalkablePoint(grid, -1.95, 2.55);
    const step = stepLibraryWithWallSlide(grid, start.x, start.z, 0.15, -0.35);
    expect(isLibraryPointWalkable(grid, step.x, step.z)).toBe(true);

    expect(isNearLibraryNorthDoor(LIBRARY_NORTH_DOOR_APPROACH[0], LIBRARY_NORTH_DOOR_APPROACH[1])).toBe(true);
    expect(isNearLibraryNorthDoor(LIBRARY_AVATAR_SPAWN[0], LIBRARY_AVATAR_SPAWN[1])).toBe(false);
  });
});
