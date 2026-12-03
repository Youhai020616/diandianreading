import { describe, expect, it } from "vitest";
import { STUDY_LIBRARY_DOOR_SPEC } from "../src/components/desktop/studyLibraryDoor";
import {
  getStudyRoomSpot,
  resolveNearbyInteractHint,
  STUDY_ROOM_SPOTS,
} from "../src/components/desktop/studyRoomSpots";

describe("studyRoomSpots definitions and proximity prompt resolution", () => {
  it("defines all 7 static room spots including the physical library doorway inside room bounds", () => {
    expect(STUDY_ROOM_SPOTS.map((s) => s.id)).toEqual([
      "chair",
      "beanbag",
      "bed",
      "chess_table",
      "pinboard",
      "tv_spot",
      "library_door",
    ]);

    for (const spot of STUDY_ROOM_SPOTS) {
      expect(getStudyRoomSpot(spot.id)?.id).toBe(spot.id);
      expect(spot.approachLocal[1]).toBeCloseTo(0.14, 2);
      expect(Math.abs(spot.anchorLocal[0])).toBeLessThanOrEqual(7.4);
      expect(Math.abs(spot.anchorLocal[2])).toBeLessThanOrEqual(4.6);
      expect(spot.interactRadius).toBeGreaterThan(1.0);
    }
    expect(getStudyRoomSpot("dog")).toBeNull();
  });

  it("places the 3D walnut Library Door cleanly beyond the potted Alocasia with unobstructed outward swing", () => {
    // Potted plant in RoomModel.glb reaches X = 5.51; doorway casing starts cleanly past X = 5.80
    expect(STUDY_LIBRARY_DOOR_SPEC.doorMinX).toBeGreaterThan(5.8);
    expect(STUDY_LIBRARY_DOOR_SPEC.bayMinX).toBeLessThanOrEqual(5.271);
    expect(STUDY_LIBRARY_DOOR_SPEC.doorMaxX).toBeLessThan(STUDY_LIBRARY_DOOR_SPEC.bayMaxX);
    expect(STUDY_LIBRARY_DOOR_SPEC.doorHeight).toBeGreaterThanOrEqual(2.9);

    const doorSpot = getStudyRoomSpot("library_door")!;
    expect(doorSpot.linkedStation).toBe("library");
    expect(doorSpot.yaw).toBe(0); // faces +Z straight toward the walnut door

    const nearDoor = resolveNearbyInteractHint({
      avatarLocalX: doorSpot.anchorLocal[0],
      avatarLocalZ: doorSpot.anchorLocal[2],
      activeSpot: "library_door",
      isWalking: false,
    });
    expect(nearDoor?.spotId).toBe("library_door");
    expect(nearDoor?.actionPrompt).toBe("推门去图书馆");
    expect(nearDoor?.keyHint).toBe("E");
  });

  it("shows interactive E prompt when seated at chess_table, pinboard, or tv_spot, and hides while relaxing on chair/beanbag/bed", () => {
    const chessHint = resolveNearbyInteractHint({
      avatarLocalX: 2.84,
      avatarLocalZ: 0.04,
      activeSpot: "chess_table",
      isWalking: false,
    });
    expect(chessHint?.spotId).toBe("chess_table");
    expect(chessHint?.keyHint).toBe("E");

    const pinHint = resolveNearbyInteractHint({
      avatarLocalX: -4.05,
      avatarLocalZ: -1.94,
      activeSpot: "pinboard",
      isWalking: false,
    });
    expect(pinHint?.spotId).toBe("pinboard");

    const chairHint = resolveNearbyInteractHint({
      avatarLocalX: 2.32,
      avatarLocalZ: 1.49,
      activeSpot: "chair",
      isWalking: false,
    });
    expect(chairHint).toBeNull();

    const bedHint = resolveNearbyInteractHint({
      avatarLocalX: -1.42,
      avatarLocalZ: 0.45,
      activeSpot: "bed",
      isWalking: false,
    });
    expect(bedHint).toBeNull();
  });

  it("prioritizes the closest interactive target including dynamic Golden Retriever position", () => {
    const nearDog = resolveNearbyInteractHint({
      avatarLocalX: 0.2,
      avatarLocalZ: -0.5,
      activeSpot: null,
      isWalking: false,
      dogLocalX: 0.6,
      dogLocalZ: -0.8,
    });
    expect(nearDog?.spotId).toBe("dog");
    expect(nearDog?.label).toBe("小金毛可乐");

    const nearBeanbag = resolveNearbyInteractHint({
      avatarLocalX: 3.35,
      avatarLocalZ: 0.28,
      activeSpot: null,
      isWalking: true,
      dogLocalX: -3.0,
      dogLocalZ: -2.5,
    });
    expect(nearBeanbag?.spotId).toBe("beanbag");
  });
});
