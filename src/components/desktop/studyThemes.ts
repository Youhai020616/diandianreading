import roomDayUrl from "../../assets/study-room/room-day.webp";
import roomNightOffUrl from "../../assets/study-room/room-night-off.webp";
import roomNightOnUrl from "../../assets/study-room/room-night-on.webp";
import roomSunsetUrl from "../../assets/study-room/room-sunset.webp";
import neonDioramaPreviewUrl from "../../assets/study-room/neon-diorama-preview.webp";

export type StudyRoomThemeId = "nordic-storybook" | "neon-diorama" | "pixel-retro";
export type StudyRoomRendererKind = "illustrated" | "three-diorama" | "pixel-canvas";

export interface StudyRoomThemeConfig {
  id: StudyRoomThemeId;
  /** Rendering engine used by this room theme. */
  renderer: StudyRoomRendererKind;
  /** Short Chinese display name shown in theme picker. */
  name: string;
  /** One-line subtitle describing the room atmosphere. */
  subtitle: string;
  /** Optional status/archive pill shown in Preferences theme gallery. */
  badge?: string;
  /** Short feature tags displayed on the theme card in Preferences. */
  tags: readonly string[];
  /** Optional static preview image URL shown in Preferences theme gallery (used by 3D themes). */
  previewImage?: string;
  /** CSS modifier class applied on `.study-desktop` for theme-specific fine tuning. */
  cssClass: string;
  /** Native pixel dimensions of the unified illustrated room stage. */
  sceneWidth: number;
  sceneHeight: number;
  /** Essential horizontal content span [left, right] (0..1) that must stay visible even when sidebar is open. */
  essentialSpanX: { left: number; right: number };
  /** Pixel-locked 4-state global illumination room artworks (with alpha-punched window glass). */
  assets: {
    day: string;
    sunset: string;
    nightOn: string;
    nightOff: string;
  };
  /** Walkable floor & rug bounds (normalized 0..1 on the unified stage) for the roaming Golden Retriever. */
  walkableFloor: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    deskVisitSpot: { nx: number; ny: number };
    initialSpot: { nx: number; ny: number };
  };
}

export const DEFAULT_STUDY_ROOM_THEME_ID: StudyRoomThemeId = "nordic-storybook";

const ROOM_THEME_STORAGE_KEY = "diandian.studyRoomTheme.v1";
const ROOM_THEME_CHANGE_EVENT = "diandian:study-room-theme-changed";

/**
 * First-class Study Room Theme Registry.
 * Preserves the approved "暖木绘本" (Nordic Ghibli White-Oak Study) intact while making it
 * trivial to register additional illustrated or 3D room themes side-by-side later.
 */
export const STUDY_ROOM_THEMES: ReadonlyArray<StudyRoomThemeConfig> = [
  {
    id: "nordic-storybook",
    renderer: "illustrated",
    name: "暖木绘本",
    subtitle: "北欧白橡木书房 · 四光照实景、实时天气窗与推窗白噪音",
    badge: "内置主题",
    tags: ["四光照实景", "实时天气窗", "推窗听声", "多层白橡木书柜", "陪伴小金毛"],
    cssClass: "room-theme-nordic-storybook",
    sceneWidth: 1920,
    sceneHeight: 1080,
    essentialSpanX: { left: 0.032, right: 0.935 },
    assets: {
      day: roomDayUrl,
      sunset: roomSunsetUrl,
      nightOn: roomNightOnUrl,
      nightOff: roomNightOffUrl,
    },
    walkableFloor: {
      minX: 0.545,
      maxX: 0.915,
      minY: 0.765,
      maxY: 0.935,
      deskVisitSpot: { nx: 0.56, ny: 0.85 },
      initialSpot: { nx: 0.72, ny: 0.86 },
    },
  },
  {
    id: "neon-diorama",
    renderer: "three-diorama",
    name: "霓虹微缩书房",
    subtitle: "3D 沉浸式微缩书房 · 内置 Win10 书房电脑、大屏搜书、拍立得灵感墙、笔记本音乐与自定义灯带相框",
    badge: "内置 3D 主题",
    tags: ["内置 Win10 桌面", "大屏点点搜书", "拍立得灵感墙", "笔记本点歌", "3D 白橡木书柜", "RGB 灯带与相框"],
    previewImage: neonDioramaPreviewUrl,
    cssClass: "room-theme-neon-diorama",
    sceneWidth: 1920,
    sceneHeight: 1080,
    essentialSpanX: { left: 0.05, right: 0.95 },
    assets: {
      day: roomDayUrl,
      sunset: roomSunsetUrl,
      nightOn: roomNightOnUrl,
      nightOff: roomNightOffUrl,
    },
    walkableFloor: {
      minX: 0.545,
      maxX: 0.915,
      minY: 0.765,
      maxY: 0.935,
      deskVisitSpot: { nx: 0.56, ny: 0.85 },
      initialSpot: { nx: 0.72, ny: 0.86 },
    },
  },
  {
    // Procedurally drawn on a 480x270 pixel grid (see PixelRoomCanvas); `assets` is only a fallback
    // for callers that still expect an illustrated preview image.
    id: "pixel-retro",
    renderer: "pixel-canvas",
    name: "像素书房",
    subtitle: "复古像素风书房 · 程序化绘制、像素窗外天气与四态光照，无需任何图片素材",
    badge: "内置像素主题",
    tags: ["程序化像素绘制", "像素窗外天气", "四态光照", "像素书柜与书脊", "陪伴小金毛"],
    cssClass: "room-theme-pixel-retro",
    sceneWidth: 1920,
    sceneHeight: 1080,
    essentialSpanX: { left: 0.032, right: 0.935 },
    assets: {
      day: roomDayUrl,
      sunset: roomSunsetUrl,
      nightOn: roomNightOnUrl,
      nightOff: roomNightOffUrl,
    },
    walkableFloor: {
      minX: 0.545,
      maxX: 0.915,
      minY: 0.765,
      maxY: 0.935,
      deskVisitSpot: { nx: 0.56, ny: 0.85 },
      initialSpot: { nx: 0.72, ny: 0.86 },
    },
  },
];

export function getStudyRoomTheme(id?: string | null): StudyRoomThemeConfig {
  return (
    STUDY_ROOM_THEMES.find((theme) => theme.id === id) ??
    STUDY_ROOM_THEMES[0]!
  );
}

export function loadSavedStudyRoomThemeId(): StudyRoomThemeId {
  try {
    const saved = window.localStorage.getItem(ROOM_THEME_STORAGE_KEY);
    if (saved && STUDY_ROOM_THEMES.some((theme) => theme.id === saved)) {
      return saved as StudyRoomThemeId;
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_STUDY_ROOM_THEME_ID;
}

export function saveStudyRoomThemeId(id: StudyRoomThemeId): void {
  try {
    window.localStorage.setItem(ROOM_THEME_STORAGE_KEY, id);
  } catch {
    // Ignore storage access errors
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<StudyRoomThemeId>(ROOM_THEME_CHANGE_EVENT, { detail: id }));
  }
}

export function subscribeStudyRoomTheme(
  listener: (id: StudyRoomThemeId) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onChange = (event: Event) => {
    const custom = event as CustomEvent<StudyRoomThemeId>;
    if (custom.detail && STUDY_ROOM_THEMES.some((theme) => theme.id === custom.detail)) {
      listener(custom.detail);
    }
  };
  window.addEventListener(ROOM_THEME_CHANGE_EVENT, onChange);
  return () => window.removeEventListener(ROOM_THEME_CHANGE_EVENT, onChange);
}

export function clampToThemeWalkableFloor(
  roomTheme: StudyRoomThemeConfig,
  rawNx: number,
  rawNy: number,
): { nx: number; ny: number } {
  const { minX, maxX, minY, maxY } = roomTheme.walkableFloor;
  return {
    nx: Math.max(minX, Math.min(maxX, rawNx)),
    ny: Math.max(minY, Math.min(maxY, rawNy)),
  };
}
