export type StudyAvatarPresetId = "shibu" | "haru" | "fumiriya" | "vita" | "custom" | "none";

export type StudyAvatarPoseMode = "auto" | "reading" | "typing" | "music" | "relax";

export type StudyAvatarActivePose = Exclude<StudyAvatarPoseMode, "auto">;

export type StudyAvatarLocomotionMode =
  | "seated_chair"
  | "standing_idle"
  | "walking"
  | "seated_beanbag"
  | "seated_bed"
  | "seated_floor_chess"
  | "standing_inspect"
  | "crouching_pet_dog";

export type StudyAvatarExpressionMood =
  | "neutral"
  | "happy"
  | "relaxed"
  | "surprised"
  | "thinking"
  | "excited"
  | "playful";

export interface StudyAvatarAccessories {
  headphones: boolean;
  glasses: boolean;
}

export interface StudyAvatarConfig {
  presetId: StudyAvatarPresetId;
  poseMode: StudyAvatarPoseMode;
  accessories: StudyAvatarAccessories;
  customFileName?: string;
}

export interface StudyAvatarPresetMeta {
  id: Exclude<StudyAvatarPresetId, "custom" | "none">;
  name: string;
  subtitle: string;
  assetPath: string;
  accentColor: string;
  greetingPool: readonly string[];
}

export interface StudyAvatarActivityContext {
  musicPlaying: boolean;
  cameraView: "overview" | "monitor" | "laptop" | "pinboard" | "ai" | "tv" | "avatar";
  recentBookTitle?: string;
  musicTitle?: string;
}

export const STUDY_AVATAR_STORAGE_KEY = "diandian.studyAvatarConfig.v1";
const CUSTOM_VRM_DB_NAME = "diandian-study-avatar-db";
const CUSTOM_VRM_STORE_NAME = "vrm-files";
const CUSTOM_VRM_KEY = "custom-avatar-v1";
export const MAX_CUSTOM_VRM_BYTES = 48 * 1024 * 1024;

export const STUDY_AVATAR_PRESETS: readonly StudyAvatarPresetMeta[] = [
  {
    id: "shibu",
    name: "点点",
    subtitle: "书房少女 · CC0",
    assetPath: "./avatars/shibu.vrm",
    accentColor: "#f59e0b",
    greetingPool: [
      "书桌灯光刚刚好，今天也在书房陪你安静看书呀～",
      "刚翻到很有意思的一页，要不要一起读会儿？",
      "听着黑胶看书特别解压，点右上角可以给我换姿势或戴眼镜哦～",
      "也支持导入你自己用 VRoid 做的 .vrm 形象坐进书房！",
    ],
  },
  {
    id: "haru",
    name: "阿晴",
    subtitle: "卫衣少年 · CC0",
    assetPath: "./avatars/haru.vrm",
    accentColor: "#60a5fa",
    greetingPool: [
      "戴上耳机写点笔记，书房的节奏刚刚好。",
      "今天想先攻克哪一本书？我陪你一起专注一会儿。",
      "看书累了就泡杯热咖啡歇歇，别一直盯着屏幕哦。",
      "右上角「书房人物」可以随时切换姿态、戴眼镜或导入自定义 .vrm。",
    ],
  },
  {
    id: "fumiriya",
    name: "文弥",
    subtitle: "学院少年 · CC0",
    assetPath: "./avatars/fumiriya.vrm",
    accentColor: "#a78bfa",
    greetingPool: [
      "午后阳光照在书页上很安静，一起静静读几章吧。",
      "遇到喜欢的句子随时记进笔记，我就在书桌旁陪着你。",
      "换一首舒缓的黑胶曲子配阅读，效率会高很多。",
      "也可以随时导入你自己定制的 .vrm 形象坐进书房。",
    ],
  },
  {
    id: "vita",
    name: "维塔",
    subtitle: "赛博少女 · CC0",
    assetPath: "./avatars/vita.vrm",
    accentColor: "#38bdf8",
    greetingPool: [
      "霓虹灯带亮起来了，一起进入沉浸阅读模式吧～",
      "看久了记得歇歇眼睛，伸个懒腰再继续。",
      "点右上角「书房人物」可以切换姿态、配饰，或者导入本地 .vrm 哦！",
      "今晚想先翻哪一本书？我陪你一起记笔记。",
    ],
  },
];

export const STUDY_AVATAR_POSE_OPTIONS: ReadonlyArray<{
  id: StudyAvatarPoseMode;
  label: string;
  shortLabel: string;
}> = [
  { id: "auto", label: "智能联动", shortLabel: "自动" },
  { id: "reading", label: "捧书阅读", shortLabel: "看书" },
  { id: "typing", label: "伏案敲键盘", shortLabel: "敲键盘" },
  { id: "music", label: "听歌摇摆", shortLabel: "听歌" },
  { id: "relax", label: "小憩喝茶", shortLabel: "小憩" },
];

export const DEFAULT_STUDY_AVATAR_CONFIG: StudyAvatarConfig = {
  presetId: "shibu",
  poseMode: "auto",
  accessories: {
    headphones: false,
    glasses: false,
  },
};

export function getStudyAvatarPreset(id: StudyAvatarPresetId): StudyAvatarPresetMeta | null {
  return STUDY_AVATAR_PRESETS.find((item) => item.id === id) ?? null;
}

export function sanitizeStudyAvatarConfig(raw: unknown): StudyAvatarConfig {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_STUDY_AVATAR_CONFIG,
      accessories: { ...DEFAULT_STUDY_AVATAR_CONFIG.accessories },
    };
  }
  const obj = raw as Partial<StudyAvatarConfig>;
  const presetId: StudyAvatarPresetId =
    obj.presetId === "shibu" ||
    obj.presetId === "haru" ||
    obj.presetId === "fumiriya" ||
    obj.presetId === "vita" ||
    obj.presetId === "custom" ||
    obj.presetId === "none"
      ? obj.presetId
      : DEFAULT_STUDY_AVATAR_CONFIG.presetId;
  const poseMode: StudyAvatarPoseMode =
    obj.poseMode === "auto" ||
    obj.poseMode === "reading" ||
    obj.poseMode === "typing" ||
    obj.poseMode === "music" ||
    obj.poseMode === "relax"
      ? obj.poseMode
      : DEFAULT_STUDY_AVATAR_CONFIG.poseMode;
  const acc = obj.accessories && typeof obj.accessories === "object" ? obj.accessories : undefined;
  const customFileName =
    typeof obj.customFileName === "string" && obj.customFileName.trim().length > 0
      ? obj.customFileName.trim().slice(0, 80)
      : undefined;

  return {
    presetId,
    poseMode,
    accessories: {
      headphones: Boolean(acc?.headphones),
      glasses: Boolean(acc?.glasses),
    },
    ...(customFileName ? { customFileName } : {}),
  };
}

export function loadSavedStudyAvatarConfig(): StudyAvatarConfig {
  try {
    const raw = window.localStorage.getItem(STUDY_AVATAR_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_STUDY_AVATAR_CONFIG,
        accessories: { ...DEFAULT_STUDY_AVATAR_CONFIG.accessories },
      };
    }
    return sanitizeStudyAvatarConfig(JSON.parse(raw));
  } catch {
    return {
      ...DEFAULT_STUDY_AVATAR_CONFIG,
      accessories: { ...DEFAULT_STUDY_AVATAR_CONFIG.accessories },
    };
  }
}

export function saveStudyAvatarConfig(config: StudyAvatarConfig): void {
  try {
    window.localStorage.setItem(STUDY_AVATAR_STORAGE_KEY, JSON.stringify(sanitizeStudyAvatarConfig(config)));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Resolves the effective animated pose based on user preference and live study-room activity.
 */
export function resolveActiveAvatarPose(
  poseMode: StudyAvatarPoseMode,
  activity: StudyAvatarActivityContext,
): StudyAvatarActivePose {
  if (poseMode !== "auto") return poseMode;
  if (activity.cameraView === "monitor" || activity.cameraView === "pinboard") {
    return "typing";
  }
  if (activity.musicPlaying || activity.cameraView === "laptop") {
    return "music";
  }
  if (activity.cameraView === "tv") {
    return "relax";
  }
  return "reading";
}

/**
 * Computes a normalized scale factor so any VRM (tall, petite, or chibi) fits cleanly onto
 * the 3D Neon Diorama gaming chair (`chairTop` seat top at Y=0.43, floor at Y=-0.776,
 * backrest top at Y=2.07) without thighs sinking into the cushion or feet clipping the floor.
 */
export function computeAvatarChairScale(
  torsoHeightMeters: number,
  lowerLegHeightMeters = 0.571,
): number {
  const safeTorso = Number.isFinite(torsoHeightMeters) && torsoHeightMeters > 0.15 ? torsoHeightMeters : 0.483;
  const safeShin = Number.isFinite(lowerLegHeightMeters) && lowerLegHeightMeters > 0.18 ? lowerLegHeightMeters : 0.571;
  // Reference VRoid torso (`headY - hipsY = 0.483m`) fits naturally at ~2.00;
  // additionally cap scale so `shin + foot` never descends below the oak floor (`Y = -0.776`, seat knee `Y ≈ +0.52`).
  const torsoFit = (0.483 / safeTorso) * 2.02;
  const floorSafeMax = 1.2 / safeShin;
  const raw = Math.min(torsoFit, floorSafeMax);
  return Math.max(1.5, Math.min(2.45, raw));
}

export interface SeatedChairPlacement {
  scale: number;
  hipY: number;
  hipZ: number;
}

/**
 * Computes exact `chairTop`-local hip placement so:
 * - Thigh bottoms rest cleanly on top of the seat cushion (`Y = 0.43`)
 * - Knees & calves clear the rounded front cushion bolster (`Z = +0.845`)
 * - Shoe soles rest cleanly above the oak wooden floor (`Y = -0.776`)
 */
export function computeSeatedChairPlacement(metrics: {
  torsoHeightMeters: number;
  thighLengthMeters: number;
  lowerLegHeightMeters: number;
}): SeatedChairPlacement {
  const scale = computeAvatarChairScale(metrics.torsoHeightMeters, metrics.lowerLegHeightMeters);
  const safeThigh = Number.isFinite(metrics.thighLengthMeters) && metrics.thighLengthMeters > 0.12
    ? metrics.thighLengthMeters
    : 0.372;
  const thighUnits = safeThigh * scale;
  // Seat cushion top is at Y=0.43; keeping hips at Y=0.64 places upper-leg joints around Y=0.56
  // so thigh volume (~0.12 radius) rests flush on the cushion surface.
  const hipY = 0.64;
  // Seat front bolster reaches Z=+0.845; place knees around Z=+0.97 so calves hang cleanly in front
  // while keeping tall/long-legged avatars (like Fumiriya) centered on the cushion instead of sinking into the lumbar pillow.
  const hipZ = Math.max(0.21, Math.min(0.34, 0.97 - thighUnits));
  return { scale, hipY, hipZ };
}

/**
 * Computes the vertical offset for `vrm.scene.position.y` when standing/walking on the oak floor
 * so shoe soles (`soleMinY` in unscaled meters) sit squarely flush on `floorY` without floating or sinking.
 */
export function computeStandingFloorOffset(soleMinYMeters: number, scale: number): number {
  const safeSole = Number.isFinite(soleMinYMeters) ? soleMinYMeters : 0;
  return -safeSole * scale;
}

/**
 * Converts a canonical VRM 1.0 Euler angle `[rx, ry, rz]` (`+Z` forward, `+X` left, `+Y` up)
 * into either VRM 0.0 or VRM 1.0 normalized bone Euler coordinates (`YXZ` order).
 * Because VRM 0.0 faces `-Z` inside `vrm.scene`, conjugating by `Ry(pi)` negates X and Z while preserving Y.
 */
export function mapCanonicalVrmEuler(
  rx: number,
  ry: number,
  rz: number,
  isVrm0: boolean,
): [number, number, number] {
  const sign = isVrm0 ? -1 : 1;
  return [sign * rx, ry, sign * rz];
}

export function buildAvatarGreeting(
  config: StudyAvatarConfig,
  activity: StudyAvatarActivityContext,
  seq: number,
): string {
  const activePose = resolveActiveAvatarPose(config.poseMode, activity);
  const shortBook = activity.recentBookTitle
    ? activity.recentBookTitle.length > 16
      ? `${activity.recentBookTitle.slice(0, 16)}…`
      : activity.recentBookTitle
    : null;
  const shortSong = activity.musicTitle
    ? activity.musicTitle.length > 16
      ? `${activity.musicTitle.slice(0, 16)}…`
      : activity.musicTitle
    : null;

  const contextual: string[] = [];
  if (activePose === "music" && shortSong) {
    contextual.push(`正戴着耳机听《${shortSong}》，节奏刚好适合看书～`);
  }
  if (shortBook) {
    contextual.push(`正在书桌前陪你读《${shortBook}》，要继续翻几页吗？`);
  }
  if (activePose === "relax") {
    contextual.push("刚泡好一杯热茶，在书房发会儿呆也很惬意呢。");
  } else if (activePose === "typing") {
    contextual.push("刚把灵感记下来，随时可以打开笔记或问点点聊书。");
  }

  const preset = getStudyAvatarPreset(config.presetId);
  const basePool = preset?.greetingPool ?? [
    "欢迎回到自己的书房，今天也一起安静阅读吧～",
    "点击右上角「书房人物」可以随时切换姿势或更换 .vrm 形象。",
  ];
  const merged = [...contextual, ...basePool];
  return merged[Math.abs(seq) % merged.length] ?? basePool[0]!;
}

/** Validates a local binary buffer starts with the standard glTF/VRM magic header (`glTF`). */
export function isValidVrmGlbBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 20 || buffer.byteLength > MAX_CUSTOM_VRM_BYTES) {
    return false;
  }
  const view = new Uint8Array(buffer, 0, 4);
  return view[0] === 0x67 && view[1] === 0x6c && view[2] === 0x54 && view[3] === 0x46;
}

function openCustomVrmDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(CUSTOM_VRM_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CUSTOM_VRM_STORE_NAME)) {
        db.createObjectStore(CUSTOM_VRM_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open avatar storage"));
  });
}

export async function saveCustomVrmBinary(buffer: ArrayBuffer): Promise<void> {
  if (!isValidVrmGlbBuffer(buffer)) {
    throw new Error("所选文件不是有效的 .vrm 模型（或文件超过 48MB 限制）");
  }
  const db = await openCustomVrmDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CUSTOM_VRM_STORE_NAME, "readwrite");
    tx.objectStore(CUSTOM_VRM_STORE_NAME).put(buffer.slice(0), CUSTOM_VRM_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("保存自定义 VRM 失败"));
  });
  db.close();
}

export async function loadCustomVrmBinary(): Promise<ArrayBuffer | null> {
  try {
    const db = await openCustomVrmDb();
    const result = await new Promise<ArrayBuffer | null>((resolve, reject) => {
      const tx = db.transaction(CUSTOM_VRM_STORE_NAME, "readonly");
      const req = tx.objectStore(CUSTOM_VRM_STORE_NAME).get(CUSTOM_VRM_KEY);
      req.onsuccess = () => {
        const val = req.result;
        resolve(val instanceof ArrayBuffer ? val : null);
      };
      req.onerror = () => reject(req.error ?? new Error("读取自定义 VRM 失败"));
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearCustomVrmBinary(): Promise<void> {
  try {
    const db = await openCustomVrmDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CUSTOM_VRM_STORE_NAME, "readwrite");
      tx.objectStore(CUSTOM_VRM_STORE_NAME).delete(CUSTOM_VRM_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("清除自定义 VRM 失败"));
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}
