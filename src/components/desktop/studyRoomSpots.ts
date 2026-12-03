export type StudyRoomSpotId =
  | "chair"
  | "beanbag"
  | "bed"
  | "chess_table"
  | "pinboard"
  | "tv_spot"
  | "library_door"
  | "dog";

export interface StudyRoomSpotDef {
  id: Exclude<StudyRoomSpotId, "dog">;
  label: string;
  actionPrompt: string;
  shortTag: string;
  /** Target anchor in `roomRoot` local space where the avatar sits or stands during interaction */
  anchorLocal: readonly [number, number, number];
  /** Open oak floor coordinate (`roomRoot` local) used to approach & dismount without clipping */
  approachLocal: readonly [number, number, number];
  /** Target Y yaw (radians, 0 = +Z toward desk, PI = -Z toward TV, +PI/2 = +X, -PI/2 = -X) */
  yaw: number;
  /** Proximity radius (in room units) for showing the `按 E` interactive prompt */
  interactRadius: number;
  linkedStation?: "monitor" | "laptop" | "tv" | "pinboard" | "boardgame" | "library";
}

export const STUDY_ROOM_SPOTS: readonly StudyRoomSpotDef[] = [
  {
    id: "chair",
    label: "书桌",
    actionPrompt: "坐回书桌",
    shortTag: "书桌",
    anchorLocal: [2.321, 0.776, 1.492],
    approachLocal: [0.95, 0.14, 0.55],
    yaw: 0,
    interactRadius: 1.75,
  },
  {
    id: "beanbag",
    label: "豆袋",
    actionPrompt: "窝进豆袋",
    shortTag: "豆袋",
    anchorLocal: [3.94, 0.52, 0.44],
    approachLocal: [3.16, 0.14, 0.22],
    yaw: -Math.PI * 0.52,
    interactRadius: 1.75,
  },
  {
    id: "bed",
    label: "床边",
    actionPrompt: "坐到床边",
    shortTag: "床边",
    anchorLocal: [-1.56, 1.55, 0.45],
    approachLocal: [-0.72, 0.14, 0.45],
    yaw: Math.PI * 0.5,
    interactRadius: 1.8,
  },
  {
    id: "chess_table",
    label: "茶几棋盘",
    actionPrompt: "下棋对弈",
    shortTag: "棋盘",
    anchorLocal: [2.74, 0.14, -0.16],
    approachLocal: [2.74, 0.14, 0.08],
    yaw: Math.PI,
    interactRadius: 1.85,
    linkedStation: "boardgame",
  },
  {
    id: "pinboard",
    label: "灵感板",
    actionPrompt: "看灵感板",
    shortTag: "灵感板",
    anchorLocal: [-4.05, 0.14, -1.94],
    approachLocal: [-4.05, 0.14, -1.94],
    yaw: -Math.PI * 0.5,
    interactRadius: 1.8,
    linkedStation: "pinboard",
  },
  {
    id: "tv_spot",
    label: "客厅电视",
    actionPrompt: "打开电视",
    shortTag: "电视",
    anchorLocal: [2.3, 0.14, -2.55],
    approachLocal: [2.3, 0.14, -2.55],
    yaw: Math.PI,
    interactRadius: 1.7,
    linkedStation: "tv",
  },
  {
    id: "library_door",
    label: "图书馆大门",
    actionPrompt: "推门去图书馆",
    shortTag: "图书馆",
    anchorLocal: [6.56, 0.14, 2.95],
    approachLocal: [6.56, 0.14, 2.85],
    yaw: 0,
    interactRadius: 1.95,
    linkedStation: "library",
  },
];

export function getStudyRoomSpot(id: StudyRoomSpotId): StudyRoomSpotDef | null {
  if (id === "dog") return null;
  return STUDY_ROOM_SPOTS.find((s) => s.id === id) ?? null;
}

export interface NearbyInteractHint {
  spotId: StudyRoomSpotId;
  label: string;
  actionPrompt: string;
  keyHint: string;
  distance: number;
}

export function resolveNearbyInteractHint(input: {
  avatarLocalX: number;
  avatarLocalZ: number;
  activeSpot: StudyRoomSpotId | null;
  isWalking: boolean;
  dogLocalX?: number;
  dogLocalZ?: number;
}): NearbyInteractHint | null {
  const { avatarLocalX, avatarLocalZ, activeSpot, isWalking, dogLocalX, dogLocalZ } = input;

  if (!isWalking && activeSpot === "chess_table") {
    return {
      spotId: "chess_table",
      label: "茶几棋盘",
      actionPrompt: "开始下棋",
      keyHint: "E",
      distance: 0,
    };
  }
  if (!isWalking && activeSpot === "pinboard") {
    return {
      spotId: "pinboard",
      label: "灵感板",
      actionPrompt: "编辑便签",
      keyHint: "E",
      distance: 0,
    };
  }
  if (!isWalking && activeSpot === "tv_spot") {
    return {
      spotId: "tv_spot",
      label: "客厅电视",
      actionPrompt: "打开电视",
      keyHint: "E",
      distance: 0,
    };
  }
  if (!isWalking && activeSpot === "library_door") {
    return {
      spotId: "library_door",
      label: "图书馆大门",
      actionPrompt: "推门去图书馆",
      keyHint: "E",
      distance: 0,
    };
  }
  if (!isWalking && (activeSpot === "chair" || activeSpot === "beanbag" || activeSpot === "bed")) {
    return null;
  }

  let best: NearbyInteractHint | null = null;

  if (typeof dogLocalX === "number" && typeof dogLocalZ === "number") {
    const dDog = Math.hypot(avatarLocalX - dogLocalX, avatarLocalZ - dogLocalZ);
    if (dDog <= 1.65) {
      best = {
        spotId: "dog",
        label: "小金毛可乐",
        actionPrompt: "摸摸可乐",
        keyHint: "E",
        distance: dDog,
      };
    }
  }

  for (const spot of STUDY_ROOM_SPOTS) {
    const dist = Math.hypot(
      avatarLocalX - spot.approachLocal[0],
      avatarLocalZ - spot.approachLocal[2],
    );
    const anchorDist = Math.hypot(
      avatarLocalX - spot.anchorLocal[0],
      avatarLocalZ - spot.anchorLocal[2],
    );
    const effDist = Math.min(dist, anchorDist);
    if (effDist <= spot.interactRadius && (!best || effDist < best.distance)) {
      best = {
        spotId: spot.id,
        label: spot.label,
        actionPrompt: spot.actionPrompt,
        keyHint: "E",
        distance: effDist,
      };
    }
  }

  return best;
}
