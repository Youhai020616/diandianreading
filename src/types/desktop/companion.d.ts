export type CompanionPersonaId = "shibu" | "haru" | "fumiriya" | "vita" | "custom";

export type CompanionRoomSpotId =
  | "chair"
  | "beanbag"
  | "bed"
  | "chess_table"
  | "pinboard"
  | "tv_spot"
  | "dog";

export type CompanionExpressionMood =
  | "neutral"
  | "happy"
  | "relaxed"
  | "thinking"
  | "surprised"
  | "playful";

export type CompanionBoardGameType = "gomoku" | "xiangqi" | "chess";
export type CompanionBoardGameDifficulty = "casual" | "normal" | "sharp";
export type CompanionArcadeMount = "monitor" | "tabletop";
export type CompanionArcadeCategory = "game" | "scene" | "tool";
export type CompanionMemoryKind = "preference" | "shared_moment" | "game_rivalry" | "note";

export interface CompanionMemoryRecord {
  id: string;
  avatarId: string;
  kind: CompanionMemoryKind;
  fact: string;
  salience: number;
  createdAt: string;
  updatedAt: string;
}

export interface CompanionArcadeAppRecord {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: CompanionArcadeCategory;
  mountTarget: CompanionArcadeMount;
  htmlCode: string;
  version: number;
  createdByAvatar: string;
  playCount: number;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CompanionGameStatsRecord {
  gameType: CompanionBoardGameType;
  avatarId: string;
  userWins: number;
  companionWins: number;
  draws: number;
  lastPlayedAt: string;
}

export interface CompanionLibraryCatalogItem {
  id: string;
  title: string;
  author?: string;
  department?: string;
  owned?: boolean;
}

export interface CompanionLibraryContext {
  totalBooks: number;
  heldBookTitle?: string;
  catalogSample: CompanionLibraryCatalogItem[];
}

export type CompanionEmbodiedAction =
  | {
      type: "move_and_act";
      spot: CompanionRoomSpotId;
      mood?: CompanionExpressionMood;
      speech?: string;
    }
  | {
      type: "control_study_room";
      nightMode?: boolean;
      neonPreset?: "cyber" | "warm" | "matcha" | "aurora";
      musicAction?: "play" | "pause" | "toggle";
    }
  | {
      type: "open_board_game";
      game: CompanionBoardGameType;
      difficulty?: CompanionBoardGameDifficulty;
      openingLine?: string;
    }
  | {
      type: "launch_arcade_app";
      appId: string;
      mount?: CompanionArcadeMount;
    }
  | {
      type: "arcade_app_saved";
      app: CompanionArcadeAppRecord;
      autoLaunch?: boolean;
      mount?: CompanionArcadeMount;
    }
  | {
      type: "memory_saved";
      memory: CompanionMemoryRecord;
    }
  | {
      type: "guide_to_library_book";
      bookId: string;
      bookTitle: string;
      author?: string;
      reason?: string;
      mood?: CompanionExpressionMood;
      speech?: string;
    };

export interface CompanionMessageRecord {
  id: string;
  avatarId: string;
  role: "user" | "assistant";
  content: string;
  actions: CompanionEmbodiedAction[];
  createdAt: string;
}

export interface CompanionRoomContext {
  scene?: "study_room" | "library";
  avatarId: string;
  avatarName: string;
  currentSpot: CompanionRoomSpotId | null;
  isWalking: boolean;
  isNight: boolean;
  musicPlaying: boolean;
  musicTitle?: string;
  recentBookTitle?: string;
  libraryContext?: CompanionLibraryContext | null;
  activeBoardGame?: {
    game: CompanionBoardGameType;
    turn: "user" | "companion";
    moveCount: number;
    status: string;
  } | null;
  activeArcadeApp?: {
    id: string;
    title: string;
    version: number;
  } | null;
}

export interface CompanionSendInput {
  avatarId: string;
  text: string;
  roomContext: CompanionRoomContext;
}

export interface CompanionRepairArcadeInput {
  appId: string;
  avatarId: string;
  errorMessage: string;
  roomContext: CompanionRoomContext;
}

export interface CompanionPersonaInfo {
  id: string;
  name: string;
  tagline: string;
  starterPrompts: string[];
}

export interface CompanionModelOverride {
  enabled: boolean;
  model: string;
  baseUrl: string;
  hasCustomApiKey: boolean;
  inheritedModel: string;
}

export interface CompanionModelOverrideInput {
  enabled: boolean;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  clearCustomApiKey?: boolean;
}

export interface CompanionHistorySnapshot {
  avatarId: string;
  persona: CompanionPersonaInfo;
  messages: CompanionMessageRecord[];
  memories: CompanionMemoryRecord[];
  gameStats: CompanionGameStatsRecord[];
  hasModelConfigured: boolean;
}

export type CompanionStreamEvent =
  | { type: "turn-start"; turnId: string; avatarId: string }
  | { type: "delta"; turnId: string; text: string }
  | {
      type: "tool-status";
      turnId: string;
      toolName: string;
      label: string;
      status: "running" | "done" | "error";
    }
  | { type: "action"; turnId: string; action: CompanionEmbodiedAction }
  | { type: "turn-done"; turnId: string; message: CompanionMessageRecord }
  | { type: "turn-error"; turnId: string; message: string };
