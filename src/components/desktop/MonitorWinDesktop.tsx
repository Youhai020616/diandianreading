import React, { useEffect, useMemo, useRef, useState } from "react";
import win10HeroWallpaperUrl from "../../assets/study-room/win10-hero-wallpaper.webp";
import type {
  BookRecord,
  CompanionArcadeAppRecord,
  CompanionBoardGameType,
  DownloadedBookFile,
  DraftRecord,
  NotebookRecord,
} from "../../types/desktop";
import { ArcadeCabinetView } from "./companion/ArcadeCabinetView";
import type { ArcadeGameEventKind } from "./companion/arcadeSandboxProtocol";
import { FlashPlayerApp } from "./FlashPlayerApp";
import {
  WinAiApp,
  WinBrowserApp,
  WinDiscoverApp,
  WinDraftsApp,
  WinNotesApp,
  WinReaderApp,
} from "./MonitorWinApps";
import {
  WinCalculatorApp,
  WinFileExplorerApp,
  WinMinesweeperApp,
  WinPaintApp,
  WinSettingsApp,
  WinTerminalApp,
  type Win10Personalization,
} from "./Win10ClassicApps";
import {
  Win10AppIcon,
  WinActionCenterGlyph,
  WinBookcaseGlyph,
  WinExitDesktopGlyph,
  WinLockGlyph,
  WinMoonGlyph,
  WinPowerGlyph,
  WinSearchGlyph,
  WinSettingsGlyph,
  WinStartLogo,
  WinSunGlyph,
  WinTaskViewGlyph,
  WinThemeGlyph,
  WinTrayChevronGlyph,
  WinUserGlyph,
  WinVolumeGlyph,
  WinWifiGlyph,
  type Win10IconId,
} from "./Win10Icons";
import {
  autoArrangeIconPositions,
  computeMaxGridCols,
  computeMaxGridRows,
  DEFAULT_PINNED_TASKBAR_IDS,
  getDesktopGridMetrics,
  gridCellToPixels,
  ICON_POSITIONS_STORAGE_KEY,
  loadRecycleBinNotes,
  loadSavedIconPositions,
  loadSavedPinnedTaskbarIds,
  moveIconToGridCell,
  PINNED_TASKBAR_STORAGE_KEY,
  pixelsToGridCell,
  reconcileIconPositions,
  RECYCLE_BIN_STORAGE_KEY,
  type DesktopIconPositionMap,
  type DesktopSortMode,
  type RecycledDesktopNote,
  type Win10ToastNotification,
} from "./win10DesktopState";
import type { DioramaMusicTrackInfo } from "./neonDioramaScene";

type WinAppId =
  | "explorer"
  | "recycle-bin"
  | "browser"
  | "reader"
  | "notes"
  | "drafts"
  | "ai"
  | "discover"
  | "pomodoro"
  | "sticky"
  | "calculator"
  | "minesweeper"
  | "paint"
  | "terminal"
  | "settings"
  | "arcade"
  | "flash";

const VALID_WIN_APP_IDS = new Set<WinAppId>([
  "explorer",
  "recycle-bin",
  "browser",
  "reader",
  "notes",
  "drafts",
  "ai",
  "discover",
  "pomodoro",
  "sticky",
  "calculator",
  "minesweeper",
  "paint",
  "terminal",
  "settings",
  "arcade",
  "flash",
]);

type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
type SnapZone = "top" | "left" | "right" | null;

interface WinWindowState {
  id: WinAppId;
  icon: Win10IconId;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  minimized: boolean;
  maximized: boolean;
}

interface StickyNoteItem {
  id: string;
  color: string;
  text: string;
}

export interface MonitorWinDesktopProps {
  osVisible: boolean;
  books: BookRecord[];
  downloadFiles: DownloadedBookFile[];
  drafts: DraftRecord[];
  notebooks: NotebookRecord[];
  recentBookTitle?: string;
  isNight: boolean;
  playingTrack: DioramaMusicTrackInfo | null;
  onExitMonitor(): void;
  onToggleTheme(): void;
  onStopMusic(): void;
  onFocusLaptop(): void;
  onOpenBookcase(): void;
  onOpenBrowser(): void;
  onOpenNotes(): void;
  onOpenNotesBook(bookId: string): void;
  onOpenDrafts(): void;
  onOpenDraftById(draftId: string): void;
  onReadLocalBook(file: DownloadedBookFile): void;
  onOpenDiscover(): void;
  onOpenAi(): void;
  arcadeApps?: CompanionArcadeAppRecord[];
  activeArcadeAppId?: string | null;
  arcadeLaunchSeq?: number;
  companionAvatarName?: string;
  onSelectArcadeApp?: (appId: string | null) => void;
  onDeleteArcadeApp?: (appId: string) => void;
  onToggleArcadePin?: (appId: string) => void;
  onRequestNewArcadeGame?: (prompt: string) => void;
  onIterateArcadeApp?: (app: CompanionArcadeAppRecord, instruction: string) => void;
  onAutoRepairArcadeApp?: (
    app: CompanionArcadeAppRecord,
    errorMessage: string,
  ) => Promise<CompanionArcadeAppRecord | null>;
  onOpenBoardGameFromMonitor?: (game: CompanionBoardGameType) => void;
  onArcadeGameEvent?: (event: {
    app: CompanionArcadeAppRecord;
    kind: ArcadeGameEventKind;
    score?: number;
    detail?: string;
  }) => void;
}

const STICKY_STORAGE_KEY = "diandian.win10StickyNotes.v1";
const PERSONALIZATION_STORAGE_KEY = "diandian.win10Personalization.v1";

const DEFAULT_PERSONALIZATION: Win10Personalization = {
  wallpaper: "hero",
  accentColor: "#0078d4",
  taskbarTheme: "dark",
  iconSize: "medium",
};

const DEFAULT_STICKIES: StickyNoteItem[] = [
  {
    id: "welcome-note",
    color: "#fef08a",
    text: "欢迎使用点点 Windows 10 书房终端！\n\n· 双击桌面图标打开应用，拖动窗口边缘可自由缩放，拖到屏幕顶/左/右边缘可自动分屏\n· 右键空白桌面可刷新、切换图标大小或打开「个性化」更换壁纸\n· 终端里输入 neofetch 或 books 试试看",
  },
];

function loadPersonalization(): Win10Personalization {
  try {
    const raw = window.localStorage.getItem(PERSONALIZATION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PERSONALIZATION };
    const parsed = JSON.parse(raw) as Partial<Win10Personalization>;
    return {
      wallpaper:
        parsed.wallpaper === "hero" ||
        parsed.wallpaper === "light-1903" ||
        parsed.wallpaper === "aurora" ||
        parsed.wallpaper === "sunset"
          ? parsed.wallpaper
          : DEFAULT_PERSONALIZATION.wallpaper,
      accentColor:
        typeof parsed.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(parsed.accentColor)
          ? parsed.accentColor
          : DEFAULT_PERSONALIZATION.accentColor,
      taskbarTheme: parsed.taskbarTheme === "light" ? "light" : "dark",
      iconSize:
        parsed.iconSize === "small" || parsed.iconSize === "large" ? parsed.iconSize : "medium",
    };
  } catch {
    return { ...DEFAULT_PERSONALIZATION };
  }
}

function loadStickyNotes(): StickyNoteItem[] {
  try {
    const raw = window.localStorage.getItem(STICKY_STORAGE_KEY);
    if (!raw) return DEFAULT_STICKIES;
    const parsed = JSON.parse(raw) as StickyNoteItem[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // Ignore storage read errors
  }
  return DEFAULT_STICKIES;
}

function cleanFileTitle(fileName: string): string {
  return fileName.replace(/\.(epub|pdf|mobi|azw3|txt)$/i, "").trim();
}

function formatClockTime(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatClockFull(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function formatClockDate(d: Date): string {
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

function formatTimer(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function buildCalendarGrid(year: number, monthIndex: number): Array<{ day: number; outside: boolean; isToday: boolean }> {
  const today = new Date();
  const firstDow = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();
  const cells: Array<{ day: number; outside: boolean; isToday: boolean }> = [];

  for (let i = firstDow - 1; i >= 0; i--) {
    cells.push({ day: prevMonthDays - i, outside: true, isToday: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday =
      today.getFullYear() === year && today.getMonth() === monthIndex && today.getDate() === d;
    cells.push({ day: d, outside: false, isToday });
  }
  while (cells.length < 42) {
    cells.push({ day: cells.length - firstDow - daysInMonth + 1, outside: true, isToday: false });
  }
  return cells;
}

const INITIAL_WINDOW_SPECS: Record<
  WinAppId,
  { icon: Win10IconId; title: string; width: number; height: number; minW?: number; minH?: number; defaultMaximized?: boolean }
> = {
  explorer: { icon: "library", title: "文件资源管理器", width: 700, height: 440, minW: 420, minH: 280 },
  "recycle-bin": { icon: "recycle-bin", title: "回收站", width: 520, height: 340, minW: 360, minH: 240 },
  browser: { icon: "browser", title: "Microsoft Edge · 点点阅读", width: 880, height: 520, minW: 480, minH: 320 },
  reader: { icon: "reader", title: "点点精读器", width: 840, height: 500, minW: 480, minH: 320 },
  notes: { icon: "notes", title: "阅读笔记 · 藏书摘录", width: 760, height: 470, minW: 440, minH: 300 },
  drafts: { icon: "drafts", title: "记事本 · 创作草稿箱", width: 740, height: 460, minW: 420, minH: 280 },
  ai: { icon: "ai", title: "问点点 AI · 书房共读", width: 660, height: 450, minW: 380, minH: 300 },
  discover: { icon: "discover", title: "Microsoft Store · 搜书发现", width: 720, height: 460, minW: 420, minH: 280 },
  pomodoro: { icon: "pomodoro", title: "闹钟和时钟 · 番茄专注", width: 356, height: 324, minW: 300, minH: 260 },
  sticky: { icon: "sticky", title: "便笺 · Sticky Notes", width: 440, height: 332, minW: 320, minH: 240 },
  calculator: { icon: "calculator", title: "计算器", width: 304, height: 426, minW: 270, minH: 360 },
  minesweeper: { icon: "minesweeper", title: "扫雷", width: 348, height: 412, minW: 310, minH: 360 },
  paint: { icon: "paint", title: "画图", width: 720, height: 460, minW: 440, minH: 310 },
  terminal: { icon: "terminal", title: "命令提示符", width: 640, height: 400, minW: 360, minH: 240 },
  settings: { icon: "settings", title: "设置", width: 680, height: 440, minW: 440, minH: 300 },
  arcade: { icon: "arcade", title: "书房游戏柜 · Generative Arcade", width: 860, height: 510, minW: 480, minH: 320 },
  flash: { icon: "flash", title: "Flash 游戏机 · Ruffle", width: 880, height: 530, minW: 480, minH: 320 },
};

const STICKY_COLORS = ["#fef08a", "#bbf7d0", "#fbcfe8", "#bae6fd"] as const;
const WEEKDAY_NAMES = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

/**
 * Authentic Windows 10 Desktop OS rendered pixel-locked inside the 3D monitor bezel.
 * Supports Hero wallpaper, Fluent SVG icons, marquee box selection, double-click launch,
 * right-click context menu, 8-edge window resizing, Aero Snap, live taskbar search,
 * interactive calendar & Action Center flyouts, Lock Screen, classic Win10 apps,
 * and every live 点点读书 workspace module with zero jumping away from the 3D study room.
 */
export const MonitorWinDesktop: React.FC<MonitorWinDesktopProps> = ({
  osVisible,
  books,
  downloadFiles,
  drafts,
  notebooks,
  recentBookTitle,
  isNight,
  playingTrack,
  onExitMonitor,
  onToggleTheme,
  onStopMusic,
  onFocusLaptop,
  onOpenBookcase,
  onOpenBrowser,
  onOpenNotes,
  onOpenDrafts,
  onReadLocalBook,
  onOpenDiscover,
  onOpenAi,
  arcadeApps = [],
  activeArcadeAppId = null,
  arcadeLaunchSeq = 0,
  companionAvatarName = "点点",
  onSelectArcadeApp,
  onDeleteArcadeApp,
  onToggleArcadePin,
  onRequestNewArcadeGame,
  onIterateArcadeApp,
  onAutoRepairArcadeApp,
  onOpenBoardGameFromMonitor,
  onArcadeGameEvent,
}) => {
  const desktopRef = useRef<HTMLDivElement | null>(null);
  const lastArcadeLaunchSeqRef = useRef(0);
  const iconButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const zCounterRef = useRef(20);

  // Personalization & desktop chrome state
  const [personalization, setPersonalization] = useState<Win10Personalization>(loadPersonalization);
  const [showDesktopIcons, setShowDesktopIcons] = useState(true);
  const [refreshBlink, setRefreshBlink] = useState(false);
  const [locked, setLocked] = useState(false);
  const [imeMode, setImeMode] = useState<"中" | "ENG">("中");

  // Flyouts & overlays
  const [startOpen, setStartOpen] = useState(false);
  const [powerMenuOpen, setPowerMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calCursor, setCalCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [actionCenterOpen, setActionCenterOpen] = useState(false);
  const [trayFlyout, setTrayFlyout] = useState<"wifi" | "volume" | null>(null);
  const [trayOverflowOpen, setTrayOverflowOpen] = useState(false);
  const [taskViewOpen, setTaskViewOpen] = useState(false);
  const [systemVolume, setSystemVolume] = useState(78);
  const [systemMuted, setSystemMuted] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [iconContextMenu, setIconContextMenu] = useState<{
    iconId: string;
    appId: WinAppId;
    label: string;
    x: number;
    y: number;
  } | null>(null);
  const [taskbarContextMenu, setTaskbarContextMenu] = useState<{
    appId: WinAppId;
    label: string;
    x: number;
  } | null>(null);
  const [hoveredTaskPreview, setHoveredTaskPreview] = useState<{
    appId: WinAppId;
    anchorX: number;
  } | null>(null);
  const previewCloseTimerRef = useRef<number | null>(null);

  // Desktop viewport size, draggable icon grid, taskbar pins, Recycle Bin, & Toasts
  const [desktopSize, setDesktopSize] = useState({ w: 1024, h: 600 });
  const [rawIconPositions, setRawIconPositions] = useState<DesktopIconPositionMap>(loadSavedIconPositions);
  const [draggingIcon, setDraggingIcon] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    dx: number;
    dy: number;
    moved: boolean;
  } | null>(null);
  const iconDragMovedRef = useRef(false);
  const [pinnedTaskbarIds, setPinnedTaskbarIds] = useState<WinAppId[]>(() =>
    loadSavedPinnedTaskbarIds(VALID_WIN_APP_IDS, DEFAULT_PINNED_TASKBAR_IDS),
  );
  const [recycledNotes, setRecycledNotes] = useState<RecycledDesktopNote[]>(loadRecycleBinNotes);
  const [toasts, setToasts] = useState<Win10ToastNotification[]>([]);
  const [notificationHistory, setNotificationHistory] = useState<Win10ToastNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  // Desktop selection & marquee drag box
  const [selectedIcons, setSelectedIcons] = useState<string[]>([]);
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Window manager state
  const [windows, setWindows] = useState<WinWindowState[]>([]);
  const [isManipulatingWindow, setIsManipulatingWindow] = useState(false);
  const [snapPreview, setSnapPreview] = useState<SnapZone>(null);
  const [now, setNow] = useState(() => new Date());

  // Sub-app target states
  const [explorerSection, setExplorerSection] = useState<"this-pc" | "library" | "notes" | "drafts" | "desktop">("this-pc");
  const [explorerMountKey, setExplorerMountKey] = useState(0);
  const [settingsTab, setSettingsTab] = useState<"personalize" | "system" | "about">("personalize");
  const [settingsMountKey, setSettingsMountKey] = useState(0);
  const [activeReaderFile, setActiveReaderFile] = useState<DownloadedBookFile | null>(
    () => downloadFiles.find((f) => /\.epub$/i.test(f.fileName)) ?? downloadFiles[0] ?? null,
  );
  const [notesFocusBookId, setNotesFocusBookId] = useState<string | null>(null);

  // Pomodoro state
  const [pomoPresetMin, setPomoPresetMin] = useState(25);
  const [pomoRemaining, setPomoRemaining] = useState(25 * 60);
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoCompleted, setPomoCompleted] = useState(0);

  // Sticky Notes state
  const [stickies, setStickies] = useState<StickyNoteItem[]>(loadStickyNotes);
  const [activeStickyId, setActiveStickyId] = useState<string>(() => loadStickyNotes()[0]?.id ?? "");

  // Drag / resize refs
  const dragRef = useRef<{
    id: WinAppId;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const resizeRef = useRef<{
    id: WinAppId;
    edge: ResizeEdge;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    minW: number;
    minH: number;
  } | null>(null);

  const savedMinimizeSnapshotRef = useRef<WinAppId[] | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(PERSONALIZATION_STORAGE_KEY, JSON.stringify(personalization));
    } catch {
      // Ignore storage errors
    }
  }, [personalization]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), calendarOpen || locked ? 1000 : 10_000);
    return () => window.clearInterval(timer);
  }, [calendarOpen, locked]);

  useEffect(() => {
    if (arcadeLaunchSeq > 0 && arcadeLaunchSeq !== lastArcadeLaunchSeqRef.current) {
      lastArcadeLaunchSeqRef.current = arcadeLaunchSeq;
      setLocked(false);
      openWindow("arcade");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arcadeLaunchSeq]);

  useEffect(() => {
    if (!pomoRunning) return;
    const id = window.setInterval(() => {
      setPomoRemaining((prev) => {
        if (prev <= 1) {
          setPomoRunning(false);
          setPomoCompleted((c) => c + 1);
          return pomoPresetMin * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [pomoRunning, pomoPresetMin]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STICKY_STORAGE_KEY, JSON.stringify(stickies));
    } catch {
      // Ignore storage errors
    }
  }, [stickies]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ICON_POSITIONS_STORAGE_KEY, JSON.stringify(rawIconPositions));
    } catch {
      // Ignore storage errors
    }
  }, [rawIconPositions]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PINNED_TASKBAR_STORAGE_KEY, JSON.stringify(pinnedTaskbarIds));
    } catch {
      // Ignore storage errors
    }
  }, [pinnedTaskbarIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECYCLE_BIN_STORAGE_KEY, JSON.stringify(recycledNotes));
    } catch {
      // Ignore storage errors
    }
  }, [recycledNotes]);

  useEffect(() => {
    const host = desktopRef.current;
    if (!host) return undefined;
    const syncSize = () => {
      if (host.clientWidth > 0 && host.clientHeight > 0) {
        setDesktopSize({ w: host.clientWidth, h: host.clientHeight });
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  useEffect(
    () => () => {
      if (previewCloseTimerRef.current !== null) {
        window.clearTimeout(previewCloseTimerRef.current);
      }
    },
    [],
  );

  const pushToast = (app: string, title: string, body: string) => {
    const item: Win10ToastNotification = {
      id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      app,
      title,
      body,
      createdAt: Date.now(),
    };
    setToasts((prev) => [item, ...prev].slice(0, 3));
    setNotificationHistory((prev) => [item, ...prev].slice(0, 12));
    setUnreadNotifications((n) => (actionCenterOpen ? 0 : Math.min(9, n + 1)));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== item.id));
    }, 3600);
  };

  const closeAllFlyouts = () => {
    setStartOpen(false);
    setPowerMenuOpen(false);
    setSearchOpen(false);
    setCalendarOpen(false);
    setActionCenterOpen(false);
    setTrayFlyout(null);
    setTrayOverflowOpen(false);
    setTaskViewOpen(false);
    setContextMenu(null);
    setIconContextMenu(null);
    setTaskbarContextMenu(null);
    setHoveredTaskPreview(null);
  };

  const updatePersonalization = (patch: Partial<Win10Personalization>) => {
    setPersonalization((prev) => ({ ...prev, ...patch }));
  };

  const togglePinTaskbarApp = (appId: WinAppId, label: string) => {
    setPinnedTaskbarIds((prev) => {
      if (prev.includes(appId)) {
        pushToast("任务栏", `已从任务栏取消固定「${label}」`, "可随时在桌面图标右键重新固定");
        return prev.filter((id) => id !== appId);
      }
      pushToast("任务栏", `已将「${label}」固定到任务栏`, "现在可以从底部任务栏一键启动");
      return [...prev, appId];
    });
  };

  const triggerRefresh = () => {
    setContextMenu(null);
    setRefreshBlink(true);
    window.setTimeout(() => setRefreshBlink(false), 90);
  };

  const totalBooks = Math.max(books.length, downloadFiles.length);

  const openWindow = (id: WinAppId, customTitle?: string) => {
    closeAllFlyouts();
    zCounterRef.current += 1;
    const nextZ = zCounterRef.current;

    setWindows((prev) => {
      const existing = prev.find((w) => w.id === id);
      if (existing) {
        return prev.map((w) =>
          w.id === id
            ? { ...w, title: customTitle ?? w.title, minimized: false, zIndex: nextZ }
            : w,
        );
      }
      const spec = INITIAL_WINDOW_SPECS[id];
      const host = desktopRef.current;
      const maxW = host ? Math.max(320, host.clientWidth - 44) : 820;
      const maxH = host ? Math.max(260, host.clientHeight - 62) : 480;
      const w = Math.min(spec.width, maxW);
      const h = Math.min(spec.height, maxH);
      const offset = (prev.length % 5) * 24;
      const baseLeft = Math.max(96, Math.round((maxW - w) * 0.56));
      const x = Math.max(14, Math.min(Math.max(14, (host ? host.clientWidth : 900) - w - 14), baseLeft + offset));
      const y = Math.max(12, Math.min(Math.max(12, maxH - h + 8), Math.round((maxH - h) * 0.36) + offset));
      return [
        ...prev,
        {
          id,
          icon: spec.icon,
          title: customTitle ?? spec.title,
          x,
          y,
          width: w,
          height: h,
          zIndex: nextZ,
          minimized: false,
          maximized: Boolean(spec.defaultMaximized),
        },
      ];
    });
  };

  const openExplorerAt = (section: "this-pc" | "library" | "notes" | "drafts" | "desktop") => {
    setExplorerSection(section);
    setExplorerMountKey((k) => k + 1);
    openWindow("explorer", section === "this-pc" ? "此电脑" : "本地书库 - 文件资源管理器");
  };

  const openSettingsAt = (tab: "personalize" | "system" | "about") => {
    setSettingsTab(tab);
    setSettingsMountKey((k) => k + 1);
    openWindow("settings", "设置");
  };

  const openBookInMonitor = (file: DownloadedBookFile) => {
    setActiveReaderFile(file);
    openWindow("reader", `点点精读 · 《${cleanFileTitle(file.fileName)}》`);
  };

  const openNotesInMonitor = (bookId?: string) => {
    if (bookId) setNotesFocusBookId(bookId);
    openWindow("notes");
  };

  const handleContinueReadingInMonitor = () => {
    const firstEpub = downloadFiles.find((f) => /\.epub$/i.test(f.fileName));
    if (firstEpub) openBookInMonitor(firstEpub);
    else openWindow("browser");
  };

  const focusWindow = (id: WinAppId) => {
    zCounterRef.current += 1;
    const nextZ = zCounterRef.current;
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, minimized: false, zIndex: nextZ } : w)),
    );
  };

  const closeWindow = (id: WinAppId) => {
    setWindows((prev) => prev.filter((w) => w.id !== id));
  };

  const toggleMinimize = (id: WinAppId) => {
    setWindows((prev) =>
      prev.map((w) => (w.id === id ? { ...w, minimized: !w.minimized } : w)),
    );
  };

  const toggleMaximize = (id: WinAppId) => {
    zCounterRef.current += 1;
    const nextZ = zCounterRef.current;
    setWindows((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, maximized: !w.maximized, minimized: false, zIndex: nextZ } : w,
      ),
    );
  };

  const handleShowDesktopSliver = () => {
    closeAllFlyouts();
    const openVisible = windows.filter((w) => !w.minimized);
    if (openVisible.length > 0) {
      savedMinimizeSnapshotRef.current = openVisible.map((w) => w.id);
      setWindows((prev) => prev.map((w) => ({ ...w, minimized: true })));
    } else if (savedMinimizeSnapshotRef.current && savedMinimizeSnapshotRef.current.length > 0) {
      const restoreSet = new Set(savedMinimizeSnapshotRef.current);
      savedMinimizeSnapshotRef.current = null;
      setWindows((prev) => prev.map((w) => (restoreSet.has(w.id) ? { ...w, minimized: false } : w)));
    }
  };

  // Window Titlebar Drag + Aero Snap
  const handleTitlePointerDown = (win: WinWindowState, ev: React.PointerEvent<HTMLDivElement>) => {
    if ((ev.target as HTMLElement).closest("button")) return;
    ev.stopPropagation();
    closeAllFlyouts();
    focusWindow(win.id);

    // Dragging a maximized window restores it cleanly under the cursor (authentic Win10 feel)
    const host = desktopRef.current;
    let origX = win.x;
    let origY = win.y;
    if (win.maximized && host) {
      const rect = host.getBoundingClientRect();
      const relX = ev.clientX - rect.left;
      origX = Math.max(8, Math.min(rect.width - win.width - 8, Math.round(relX - win.width * 0.5)));
      origY = 8;
      setWindows((prev) =>
        prev.map((w) => (w.id === win.id ? { ...w, maximized: false, x: origX, y: origY } : w)),
      );
    }

    setIsManipulatingWindow(true);
    dragRef.current = {
      id: win.id,
      startX: ev.clientX,
      startY: ev.clientY,
      origX,
      origY,
    };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const handleTitlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const host = desktopRef.current;
    const dx = ev.clientX - drag.startX;
    const dy = ev.clientY - drag.startY;
    setWindows((prev) =>
      prev.map((w) => {
        if (w.id !== drag.id) return w;
        const maxX = host ? Math.max(0, host.clientWidth - Math.min(w.width, 160)) : 560;
        const maxY = host ? Math.max(0, host.clientHeight - 72) : 340;
        return {
          ...w,
          x: Math.max(-w.width + 140, Math.min(maxX, drag.origX + dx)),
          y: Math.max(0, Math.min(maxY, drag.origY + dy)),
        };
      }),
    );

    if (host) {
      const rect = host.getBoundingClientRect();
      const rx = ev.clientX - rect.left;
      const ry = ev.clientY - rect.top;
      if (ry <= 10) setSnapPreview("top");
      else if (rx <= 14) setSnapPreview("left");
      else if (rx >= rect.width - 14) setSnapPreview("right");
      else setSnapPreview(null);
    }
  };

  const handleTitlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    setIsManipulatingWindow(false);

    const host = desktopRef.current;
    if (drag && snapPreview && host) {
      const desktopW = host.clientWidth;
      const desktopH = Math.max(240, host.clientHeight - 40);
      if (snapPreview === "top") {
        setWindows((prev) =>
          prev.map((w) => (w.id === drag.id ? { ...w, maximized: true } : w)),
        );
      } else if (snapPreview === "left") {
        setWindows((prev) =>
          prev.map((w) =>
            w.id === drag.id
              ? { ...w, maximized: false, x: 0, y: 0, width: Math.floor(desktopW / 2), height: desktopH }
              : w,
          ),
        );
      } else if (snapPreview === "right") {
        const half = Math.floor(desktopW / 2);
        setWindows((prev) =>
          prev.map((w) =>
            w.id === drag.id
              ? { ...w, maximized: false, x: half, y: 0, width: desktopW - half, height: desktopH }
              : w,
          ),
        );
      }
    }
    setSnapPreview(null);
  };

  // 8-Edge Window Resizing
  const handleResizePointerDown = (
    win: WinWindowState,
    edge: ResizeEdge,
    ev: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (win.maximized) return;
    ev.stopPropagation();
    closeAllFlyouts();
    focusWindow(win.id);
    const spec = INITIAL_WINDOW_SPECS[win.id];
    setIsManipulatingWindow(true);
    resizeRef.current = {
      id: win.id,
      edge,
      startX: ev.clientX,
      startY: ev.clientY,
      origX: win.x,
      origY: win.y,
      origW: win.width,
      origH: win.height,
      minW: spec.minW ?? 300,
      minH: spec.minH ?? 220,
    };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const handleResizePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current;
    if (!r) return;
    const host = desktopRef.current;
    const maxW = host ? host.clientWidth : 1200;
    const maxH = host ? Math.max(240, host.clientHeight - 40) : 700;
    const dx = ev.clientX - r.startX;
    const dy = ev.clientY - r.startY;

    let nextX = r.origX;
    let nextY = r.origY;
    let nextW = r.origW;
    let nextH = r.origH;

    if (r.edge.includes("e")) {
      nextW = Math.max(r.minW, Math.min(maxW - r.origX, r.origW + dx));
    }
    if (r.edge.includes("s")) {
      nextH = Math.max(r.minH, Math.min(maxH - r.origY, r.origH + dy));
    }
    if (r.edge.includes("w")) {
      const clampedW = Math.max(r.minW, Math.min(r.origX + r.origW, r.origW - dx));
      nextX = r.origX + (r.origW - clampedW);
      nextW = clampedW;
    }
    if (r.edge.includes("n")) {
      const clampedH = Math.max(r.minH, Math.min(r.origY + r.origH, r.origH - dy));
      nextY = Math.max(0, r.origY + (r.origH - clampedH));
      nextH = clampedH;
    }

    setWindows((prev) =>
      prev.map((w) =>
        w.id === r.id ? { ...w, x: nextX, y: nextY, width: nextW, height: nextH } : w,
      ),
    );
  };

  const handleResizePointerUp = () => {
    resizeRef.current = null;
    setIsManipulatingWindow(false);
  };

  // Desktop Marquee Selection
  const handleDesktopPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0) return;
    if ((ev.target as HTMLElement).closest(".win10-window, .win10-taskbar, .win10-start-menu, .win10-flyout, .win10-context-menu, .win10-desktop-icon")) {
      return;
    }
    closeAllFlyouts();
    setSelectedIcons([]);
    const host = desktopRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    marqueeStartRef.current = { x, y };
    setMarquee({ x, y, w: 0, h: 0 });
  };

  const handleDesktopPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const start = marqueeStartRef.current;
    const host = desktopRef.current;
    if (!start || !host) return;
    const rect = host.getBoundingClientRect();
    const cx = Math.max(0, Math.min(rect.width, ev.clientX - rect.left));
    const cy = Math.max(0, Math.min(rect.height - 40, ev.clientY - rect.top));
    const box = {
      x: Math.min(start.x, cx),
      y: Math.min(start.y, cy),
      w: Math.abs(cx - start.x),
      h: Math.abs(cy - start.y),
    };
    setMarquee(box);

    if (box.w > 4 || box.h > 4) {
      const hit: string[] = [];
      for (const [id, el] of Object.entries(iconButtonRefs.current)) {
        if (!el) continue;
        const ir = el.getBoundingClientRect();
        const ix = ir.left - rect.left;
        const iy = ir.top - rect.top;
        if (ix < box.x + box.w && ix + ir.width > box.x && iy < box.y + box.h && iy + ir.height > box.y) {
          hit.push(id);
        }
      }
      setSelectedIcons(hit);
    }
  };

  const handleDesktopPointerUp = () => {
    marqueeStartRef.current = null;
    setMarquee(null);
  };

  const handleDesktopContextMenu = (ev: React.MouseEvent<HTMLDivElement>) => {
    if (
      (ev.target as HTMLElement).closest(
        ".win10-window, .win10-taskbar, .win10-start-menu, .win10-flyout, .win10-desktop-icon, .win10-task-view",
      )
    ) {
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    closeAllFlyouts();
    const host = desktopRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const menuW = 198;
    const menuH = 316;
    const x = Math.max(6, Math.min(rect.width - menuW - 6, ev.clientX - rect.left));
    const y = Math.max(6, Math.min(rect.height - 40 - menuH - 6, ev.clientY - rect.top));
    setContextMenu({ x, y });
  };

  // App catalog for desktop, Start Menu, and Search
  const desktopIcons = useMemo(
    () => [
      { id: "this-pc", appId: "explorer" as WinAppId, icon: "this-pc" as Win10IconId, label: "此电脑", onLaunch: () => openExplorerAt("this-pc") },
      {
        id: "recycle-bin",
        appId: "recycle-bin" as WinAppId,
        icon: (recycledNotes.length > 0 ? "recycle-bin-full" : "recycle-bin") as Win10IconId,
        label: "回收站",
        onLaunch: () => openWindow("recycle-bin"),
      },
      { id: "library", appId: "explorer" as WinAppId, icon: "library" as Win10IconId, label: "本地书库", onLaunch: () => openExplorerAt("library") },
      { id: "browser", appId: "browser" as WinAppId, icon: "browser" as Win10IconId, label: "Microsoft Edge", onLaunch: () => openWindow("browser") },
      { id: "ai", appId: "ai" as WinAppId, icon: "ai" as Win10IconId, label: "问点点 AI", onLaunch: () => openWindow("ai") },
      { id: "notes", appId: "notes" as WinAppId, icon: "notes" as Win10IconId, label: "阅读笔记", onLaunch: () => openNotesInMonitor() },
      { id: "drafts", appId: "drafts" as WinAppId, icon: "drafts" as Win10IconId, label: "创作草稿", onLaunch: () => openWindow("drafts") },
      { id: "discover", appId: "discover" as WinAppId, icon: "discover" as Win10IconId, label: "搜书发现", onLaunch: () => openWindow("discover") },
      { id: "flash", appId: "flash" as WinAppId, icon: "flash" as Win10IconId, label: "Flash 游戏机", onLaunch: () => openWindow("flash") },
      { id: "arcade", appId: "arcade" as WinAppId, icon: "arcade" as Win10IconId, label: "书房游戏柜", onLaunch: () => openWindow("arcade") },
      { id: "calculator", appId: "calculator" as WinAppId, icon: "calculator" as Win10IconId, label: "计算器", onLaunch: () => openWindow("calculator") },
      { id: "minesweeper", appId: "minesweeper" as WinAppId, icon: "minesweeper" as Win10IconId, label: "扫雷", onLaunch: () => openWindow("minesweeper") },
      { id: "paint", appId: "paint" as WinAppId, icon: "paint" as Win10IconId, label: "画图", onLaunch: () => openWindow("paint") },
      { id: "terminal", appId: "terminal" as WinAppId, icon: "terminal" as Win10IconId, label: "命令提示符", onLaunch: () => openWindow("terminal") },
      { id: "settings", appId: "settings" as WinAppId, icon: "settings" as Win10IconId, label: "设置", onLaunch: () => openSettingsAt("personalize") },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recycledNotes.length],
  );

  const maxGridRows = useMemo(
    () => computeMaxGridRows(desktopSize.h, personalization.iconSize),
    [desktopSize.h, personalization.iconSize],
  );
  const maxGridCols = useMemo(
    () => computeMaxGridCols(desktopSize.w, personalization.iconSize),
    [desktopSize.w, personalization.iconSize],
  );
  const gridMetrics = useMemo(
    () => getDesktopGridMetrics(personalization.iconSize),
    [personalization.iconSize],
  );
  const iconPositions = useMemo(
    () =>
      reconcileIconPositions(
        desktopIcons.map((ic) => ic.id),
        rawIconPositions,
        maxGridRows,
        maxGridCols,
      ),
    [desktopIcons, maxGridCols, maxGridRows, rawIconPositions],
  );

  const sortDesktopIcons = (mode: DesktopSortMode) => {
    const arranged = autoArrangeIconPositions(desktopIcons, mode, maxGridRows);
    setRawIconPositions(arranged);
    setContextMenu(null);
    triggerRefresh();
  };

  const handleIconPointerDown = (iconId: string, ev: React.PointerEvent<HTMLButtonElement>) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const cell = iconPositions[iconId] ?? { col: 0, row: 0 };
    const origin = gridCellToPixels(cell, personalization.iconSize);
    iconDragMovedRef.current = false;
    setDraggingIcon({
      id: iconId,
      startX: ev.clientX,
      startY: ev.clientY,
      origX: origin.x,
      origY: origin.y,
      dx: 0,
      dy: 0,
      moved: false,
    });
    ev.currentTarget.setPointerCapture(ev.pointerId);
  };

  const handleIconPointerMove = (ev: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingIcon) return;
    const dx = ev.clientX - draggingIcon.startX;
    const dy = ev.clientY - draggingIcon.startY;
    const moved = draggingIcon.moved || Math.hypot(dx, dy) > 6;
    if (moved) {
      iconDragMovedRef.current = true;
    }
    setDraggingIcon((prev) => (prev ? { ...prev, dx, dy, moved } : null));
  };

  const handleIconPointerUp = () => {
    if (!draggingIcon) return;
    if (draggingIcon.moved) {
      const targetCell = pixelsToGridCell(
        draggingIcon.origX + draggingIcon.dx,
        draggingIcon.origY + draggingIcon.dy,
        personalization.iconSize,
        maxGridCols,
        maxGridRows,
      );
      setRawIconPositions(moveIconToGridCell(iconPositions, draggingIcon.id, targetCell));
    }
    setDraggingIcon(null);
  };

  const allAppsCatalog = useMemo(
    () => [
      ...desktopIcons,
      { id: "pomodoro", appId: "pomodoro" as WinAppId, icon: "pomodoro" as Win10IconId, label: "番茄专注钟", onLaunch: () => openWindow("pomodoro") },
      { id: "sticky", appId: "sticky" as WinAppId, icon: "sticky" as Win10IconId, label: "便笺", onLaunch: () => openWindow("sticky") },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [desktopIcons],
  );

  const launchByKeyword = (name: string): boolean => {
    const map: Record<string, () => void> = {
      ai: () => openWindow("ai"),
      browser: () => openWindow("browser"),
      edge: () => openWindow("browser"),
      calc: () => openWindow("calculator"),
      calculator: () => openWindow("calculator"),
      mine: () => openWindow("minesweeper"),
      minesweeper: () => openWindow("minesweeper"),
      arcade: () => openWindow("arcade"),
      games: () => openWindow("arcade"),
      flash: () => openWindow("flash"),
      ruffle: () => openWindow("flash"),
      swf: () => openWindow("flash"),
      paint: () => openWindow("paint"),
      notes: () => openNotesInMonitor(),
      drafts: () => openWindow("drafts"),
      discover: () => openWindow("discover"),
      explorer: () => openExplorerAt("this-pc"),
      books: () => openExplorerAt("library"),
      settings: () => openSettingsAt("personalize"),
      pomodoro: () => openWindow("pomodoro"),
      sticky: () => openWindow("sticky"),
    };
    const fn = map[name];
    if (!fn) return false;
    fn();
    return true;
  };

  const topVisibleWindowId = useMemo(() => {
    const visible = windows.filter((w) => !w.minimized);
    if (visible.length === 0) return null;
    return visible.reduce((a, b) => (a.zIndex >= b.zIndex ? a : b)).id;
  }, [windows]);

  const activeSticky = stickies.find((s) => s.id === activeStickyId) ?? stickies[0] ?? null;

  const addStickyNote = () => {
    const nextColor = STICKY_COLORS[stickies.length % STICKY_COLORS.length]!;
    const item: StickyNoteItem = {
      id: `note-${Date.now()}`,
      color: nextColor,
      text: "",
    };
    setStickies((prev) => [item, ...prev]);
    setActiveStickyId(item.id);
  };

  const updateStickyText = (id: string, text: string) => {
    setStickies((prev) => prev.map((s) => (s.id === id ? { ...s, text } : s)));
  };

  const deleteSticky = (id: string) => {
    const victim = stickies.find((s) => s.id === id);
    if (victim) {
      setRecycledNotes((prev) => [
        {
          id: victim.id,
          text: victim.text || "空白便签",
          color: victim.color,
          deletedAt: formatClockTime(new Date()),
        },
        ...prev,
      ]);
      pushToast("回收站", "便笺已移至回收站", "可在桌面「回收站」中随时还原");
    }
    setStickies((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeStickyId === id) {
        setActiveStickyId(next[0]?.id ?? "");
      }
      return next;
    });
  };

  const restoreRecycledNote = (noteId: string) => {
    const found = recycledNotes.find((n) => n.id === noteId);
    if (!found) return;
    setRecycledNotes((prev) => prev.filter((n) => n.id !== noteId));
    setStickies((prev) => [{ id: found.id, color: found.color, text: found.text }, ...prev]);
    setActiveStickyId(found.id);
    pushToast("回收站", "已还原便笺", "已恢复到「便笺 · Sticky Notes」列表");
  };

  const emptyRecycleBin = () => {
    if (recycledNotes.length === 0) return;
    const count = recycledNotes.length;
    setRecycledNotes([]);
    pushToast("回收站", "已清空回收站", `共永久清理 ${count} 个项目`);
  };

  const anyFlyoutOpen =
    startOpen ||
    searchOpen ||
    calendarOpen ||
    actionCenterOpen ||
    trayFlyout !== null ||
    trayOverflowOpen ||
    taskViewOpen ||
    contextMenu !== null ||
    iconContextMenu !== null ||
    taskbarContextMenu !== null ||
    locked;

  const isNativeBrowserActive =
    osVisible && !anyFlyoutOpen && !isManipulatingWindow && topVisibleWindowId === "browser";

  // Live Taskbar Search results
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedApps = allAppsCatalog.filter((a) => !q || a.label.toLowerCase().includes(q)).slice(0, 6);
    const matchedFiles = q
      ? downloadFiles.filter((f) => f.fileName.toLowerCase().includes(q)).slice(0, 4)
      : [];
    const matchedBooks = q
      ? books.filter((b) => b.title.toLowerCase().includes(q) || (b.author ?? "").toLowerCase().includes(q)).slice(0, 4)
      : [];
    return { matchedApps, matchedFiles, matchedBooks };
  }, [allAppsCatalog, books, downloadFiles, searchQuery]);

  const calendarCells = useMemo(
    () => buildCalendarGrid(calCursor.year, calCursor.month),
    [calCursor.year, calCursor.month],
  );

  const renderWindowBody = (id: WinAppId) => {
    if (id === "explorer") {
      return (
        <WinFileExplorerApp
          key={explorerMountKey}
          initialSection={explorerSection}
          books={books}
          downloadFiles={downloadFiles}
          drafts={drafts}
          desktopShortcuts={desktopIcons}
          onReadBook={(file) => openBookInMonitor(file)}
          onOpenNotesBook={(bookId) => openNotesInMonitor(bookId)}
          onOpenDrafts={() => openWindow("drafts")}
          onOpenBookcase={onOpenBookcase}
          onOpenDiscover={() => openWindow("discover")}
        />
      );
    }

    if (id === "browser") {
      return (
        <WinBrowserApp
          active={isNativeBrowserActive}
          onOpenExternalFull={onOpenBrowser}
        />
      );
    }

    if (id === "reader") {
      if (!activeReaderFile) {
        return <div className="win10-empty">请在「本地书库」选择一本电子书阅读</div>;
      }
      return (
        <WinReaderApp
          file={activeReaderFile}
          appDark={isNight}
          onOpenExternalFull={() => onReadLocalBook(activeReaderFile)}
        />
      );
    }

    if (id === "notes") {
      return (
        <WinNotesApp
          books={books}
          notebooks={notebooks}
          initialBookId={notesFocusBookId}
          onOpenExternalFull={onOpenNotes}
        />
      );
    }

    if (id === "drafts") {
      return <WinDraftsApp drafts={drafts} onOpenExternalFull={onOpenDrafts} />;
    }

    if (id === "ai") {
      return <WinAiApp onOpenExternalFull={onOpenAi} />;
    }

    if (id === "discover") {
      return (
        <WinDiscoverApp
          onReadDownloaded={(file) => openBookInMonitor(file)}
          onOpenExternalFull={onOpenDiscover}
        />
      );
    }

    if (id === "calculator") return <WinCalculatorApp />;
    if (id === "minesweeper") return <WinMinesweeperApp />;
    if (id === "arcade") {
      return (
        <ArcadeCabinetView
          compact
          apps={arcadeApps}
          activeAppId={activeArcadeAppId}
          avatarName={companionAvatarName}
          onSelectApp={(appId) => onSelectArcadeApp?.(appId)}
          onDeleteApp={(appId) => onDeleteArcadeApp?.(appId)}
          onTogglePin={(appId) => onToggleArcadePin?.(appId)}
          onRequestNewGame={(prompt) => onRequestNewArcadeGame?.(prompt)}
          onIterateApp={(app, instruction) => onIterateArcadeApp?.(app, instruction)}
          onAutoRepair={onAutoRepairArcadeApp}
          onOpenBoardGame={onOpenBoardGameFromMonitor}
          onOpenFlashPlayer={() => openWindow("flash")}
          onGameEvent={onArcadeGameEvent}
        />
      );
    }
    if (id === "flash") return <FlashPlayerApp />;
    if (id === "paint") return <WinPaintApp />;

    if (id === "recycle-bin") {
      return (
        <div className="win10-app-pane win10-recycle-pane">
          <div className="win10-app-toolbar">
            <span>回收站 · 共 {recycledNotes.length} 个项目</span>
            <div className="win10-app-toolbar-actions">
              <button
                type="button"
                className="win10-mini-btn"
                disabled={recycledNotes.length === 0}
                onClick={() => {
                  const snapshot = [...recycledNotes];
                  setRecycledNotes([]);
                  setStickies((prev) => [
                    ...snapshot.map((n) => ({ id: n.id, color: n.color, text: n.text })),
                    ...prev,
                  ]);
                  pushToast("回收站", "已还原全部项目", `恢复了 ${snapshot.length} 条便笺`);
                }}
              >
                全部还原
              </button>
              <button
                type="button"
                className="win10-mini-btn primary"
                disabled={recycledNotes.length === 0}
                onClick={emptyRecycleBin}
              >
                清空回收站
              </button>
            </div>
          </div>
          <div className="win10-recycle-list">
            {recycledNotes.length === 0 ? (
              <div className="win10-empty">此文件夹为空。删除便笺后会暂存在这里。</div>
            ) : (
              recycledNotes.map((item) => (
                <div key={item.id} className="win10-recycle-row">
                  <span className="win10-recycle-swatch" style={{ background: item.color }} />
                  <div className="win10-recycle-meta">
                    <strong>{(item.text.split("\n")[0] || "空白便签").slice(0, 32)}</strong>
                    <span>便笺文档 · 删除于 {item.deletedAt}</span>
                  </div>
                  <button
                    type="button"
                    className="win10-mini-btn"
                    onClick={() => restoreRecycledNote(item.id)}
                  >
                    还原
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      );
    }

    if (id === "terminal") {
      return (
        <WinTerminalApp
          books={books}
          downloadFiles={downloadFiles}
          drafts={drafts}
          onLaunchApp={launchByKeyword}
          onCloseSelf={() => closeWindow("terminal")}
        />
      );
    }

    if (id === "settings") {
      return (
        <WinSettingsApp
          key={settingsMountKey}
          initialTab={settingsTab}
          personalization={personalization}
          onChangePersonalization={updatePersonalization}
          isNight={isNight}
          onToggleRoomTheme={onToggleTheme}
          bookCount={totalBooks}
          draftCount={drafts.length}
          heroWallpaperUrl={win10HeroWallpaperUrl}
        />
      );
    }

    if (id === "pomodoro") {
      const totalSec = pomoPresetMin * 60;
      const pct = Math.max(0, Math.min(1, 1 - pomoRemaining / totalSec));
      const radius = 52;
      const circ = 2 * Math.PI * radius;
      return (
        <div className="win10-pomo-pane">
          <div className="win10-pomo-presets">
            {[15, 25, 45].map((mins) => (
              <button
                key={mins}
                type="button"
                className={`win10-mini-btn ${pomoPresetMin === mins ? "primary" : ""}`}
                onClick={() => {
                  setPomoPresetMin(mins);
                  setPomoRemaining(mins * 60);
                  setPomoRunning(false);
                }}
              >
                {mins} 分钟
              </button>
            ))}
          </div>

          <div className="win10-pomo-dial">
            <svg width="128" height="128" viewBox="0 0 128 128">
              <circle cx="64" cy="64" r={radius} className="win10-pomo-track" />
              <circle
                cx="64"
                cy="64"
                r={radius}
                className="win10-pomo-ring"
                strokeDasharray={circ}
                strokeDashoffset={circ * (1 - pct)}
              />
            </svg>
            <div className="win10-pomo-time">
              <strong>{formatTimer(pomoRemaining)}</strong>
              <span>{pomoRunning ? "深度专注中" : `已完成 ${pomoCompleted} 轮`}</span>
            </div>
          </div>

          <div className="win10-pomo-controls">
            <button
              type="button"
              className="win10-mini-btn primary"
              onClick={() => setPomoRunning((v) => !v)}
            >
              {pomoRunning ? "暂停计时" : "开始专注"}
            </button>
            <button
              type="button"
              className="win10-mini-btn"
              onClick={() => {
                setPomoRunning(false);
                setPomoRemaining(pomoPresetMin * 60);
              }}
            >
              重置
            </button>
          </div>
        </div>
      );
    }

    // Sticky Notes
    return (
      <div className="win10-sticky-pane">
        <div className="win10-sticky-sidebar">
          <button type="button" className="win10-mini-btn primary" onClick={addStickyNote}>
            + 新便签
          </button>
          <div className="win10-sticky-list">
            {stickies.map((item) => (
              <div
                key={item.id}
                className={`win10-sticky-chip ${activeSticky?.id === item.id ? "active" : ""}`}
                style={{ borderLeftColor: item.color }}
                onClick={() => setActiveStickyId(item.id)}
              >
                <span>{(item.text.split("\n")[0] || "空白便签").slice(0, 12)}</span>
                {stickies.length > 1 && (
                  <button
                    type="button"
                    className="win10-sticky-del"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSticky(item.id);
                    }}
                    aria-label="删除便签"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="win10-sticky-editor">
          {activeSticky ? (
            <textarea
              value={activeSticky.text}
              onChange={(e) => updateStickyText(activeSticky.id, e.target.value)}
              placeholder="随手记下刚读到的灵感、金句或待办…"
              style={{ borderTopColor: activeSticky.color }}
            />
          ) : (
            <div className="win10-empty">点击左侧「+ 新便签」开始记录</div>
          )}
        </div>
      </div>
    );
  };

  const iconSizePx =
    personalization.iconSize === "small" ? 26 : personalization.iconSize === "large" ? 38 : 32;

  const rootStyle: React.CSSProperties = {
    ["--win10-accent" as string]: personalization.accentColor,
    ...(personalization.wallpaper === "hero"
      ? {
          backgroundImage: `url(${win10HeroWallpaperUrl})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }
      : {}),
  };

  const launchAppById = (appId: WinAppId) => {
    if (appId === "explorer") openExplorerAt("library");
    else if (appId === "notes") openNotesInMonitor();
    else if (appId === "settings") openSettingsAt("personalize");
    else openWindow(appId);
  };

  const pinnedTaskbarApps = useMemo(
    () =>
      pinnedTaskbarIds.map((id) => {
        const spec = INITIAL_WINDOW_SPECS[id];
        return {
          id,
          icon:
            id === "recycle-bin" && recycledNotes.length > 0
              ? ("recycle-bin-full" as Win10IconId)
              : spec.icon,
          title: spec.title,
          onOpen: () => launchAppById(id),
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pinnedTaskbarIds, recycledNotes.length],
  );
  const pinnedIdSet = new Set<WinAppId>(pinnedTaskbarApps.map((p) => p.id));

  const scheduleHideTaskPreview = () => {
    if (previewCloseTimerRef.current !== null) window.clearTimeout(previewCloseTimerRef.current);
    previewCloseTimerRef.current = window.setTimeout(() => {
      setHoveredTaskPreview(null);
    }, 150);
  };

  const showTaskPreview = (appId: WinAppId, el: HTMLElement) => {
    if (previewCloseTimerRef.current !== null) {
      window.clearTimeout(previewCloseTimerRef.current);
      previewCloseTimerRef.current = null;
    }
    const host = desktopRef.current;
    if (!host) return;
    const hostRect = host.getBoundingClientRect();
    const btnRect = el.getBoundingClientRect();
    const center = btnRect.left - hostRect.left + btnRect.width / 2;
    const clamped = Math.max(106, Math.min(hostRect.width - 106, center));
    setHoveredTaskPreview({ appId, anchorX: clamped });
  };

  const openTaskbarJumpMenu = (appId: WinAppId, label: string, ev: React.MouseEvent<HTMLButtonElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    const host = desktopRef.current;
    if (!host) return;
    const hostRect = host.getBoundingClientRect();
    const btnRect = ev.currentTarget.getBoundingClientRect();
    closeAllFlyouts();
    const x = Math.max(8, Math.min(hostRect.width - 188, btnRect.left - hostRect.left));
    setTaskbarContextMenu({ appId, label, x });
  };

  return (
    <div
      ref={desktopRef}
      className={`win10-os-root is-wp-${personalization.wallpaper} is-icons-${personalization.iconSize} ${personalization.taskbarTheme === "light" ? "is-taskbar-light" : ""}`}
      style={rootStyle}
      onPointerDown={handleDesktopPointerDown}
      onPointerMove={handleDesktopPointerMove}
      onPointerUp={handleDesktopPointerUp}
      onPointerCancel={handleDesktopPointerUp}
      onContextMenu={handleDesktopContextMenu}
      onKeyDown={(e) => {
        if (locked && (e.key === " " || e.key === "Enter")) {
          e.preventDefault();
          setLocked(false);
          return;
        }
        if (e.altKey && e.key === "Tab") {
          e.preventDefault();
          setTaskViewOpen((v) => !v);
          return;
        }
        if (e.key === "Escape" && (taskViewOpen || startOpen || searchOpen || actionCenterOpen || calendarOpen || trayFlyout || trayOverflowOpen || contextMenu || iconContextMenu || taskbarContextMenu)) {
          e.preventDefault();
          e.stopPropagation();
          closeAllFlyouts();
          return;
        }
        if (e.key === "Enter" && selectedIcons.length === 1 && !anyFlyoutOpen) {
          const match = desktopIcons.find((ic) => ic.id === selectedIcons[0]);
          if (match) match.onLaunch();
        }
      }}
      tabIndex={-1}
    >
      {/* Authentic Windows 10 Free-Draggable Grid Desktop Icons */}
      {showDesktopIcons && (
        <div
          className={`win10-desktop-icons ${refreshBlink ? "is-refreshing" : ""}`}
          role="list"
          aria-label="Windows 10 桌面图标"
        >
          {draggingIcon?.moved && (() => {
            const snapCell = pixelsToGridCell(
              draggingIcon.origX + draggingIcon.dx,
              draggingIcon.origY + draggingIcon.dy,
              personalization.iconSize,
              maxGridCols,
              maxGridRows,
            );
            const snapPx = gridCellToPixels(snapCell, personalization.iconSize);
            return (
              <div
                className="win10-icon-drop-target"
                style={{
                  left: `${snapPx.x}px`,
                  top: `${snapPx.y}px`,
                  width: `${gridMetrics.cellW}px`,
                  height: `${gridMetrics.cellH}px`,
                }}
                aria-hidden="true"
              />
            );
          })()}

          {desktopIcons.map((item) => {
            const isSelected = selectedIcons.includes(item.id);
            const cell = iconPositions[item.id] ?? { col: 0, row: 0 };
            const pos = gridCellToPixels(cell, personalization.iconSize);
            const isDragging = draggingIcon?.id === item.id && draggingIcon.moved;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  iconButtonRefs.current[item.id] = el;
                }}
                type="button"
                className={`win10-desktop-icon ${isSelected ? "selected" : ""} ${isDragging ? "is-dragging" : ""}`}
                style={{
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  width: `${gridMetrics.cellW}px`,
                  height: `${gridMetrics.cellH}px`,
                  transform: isDragging ? `translate3d(${draggingIcon.dx}px, ${draggingIcon.dy}px, 0)` : undefined,
                }}
                onPointerDown={(e) => handleIconPointerDown(item.id, e)}
                onPointerMove={handleIconPointerMove}
                onPointerUp={handleIconPointerUp}
                onPointerCancel={handleIconPointerUp}
                onClick={(e) => {
                  e.stopPropagation();
                  if (iconDragMovedRef.current) {
                    iconDragMovedRef.current = false;
                    return;
                  }
                  closeAllFlyouts();
                  setSelectedIcons([item.id]);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  item.onLaunch();
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  closeAllFlyouts();
                  setSelectedIcons([item.id]);
                  const host = desktopRef.current;
                  if (!host) return;
                  const rect = host.getBoundingClientRect();
                  const x = Math.max(6, Math.min(rect.width - 190, e.clientX - rect.left));
                  const y = Math.max(6, Math.min(rect.height - 220, e.clientY - rect.top));
                  setIconContextMenu({ iconId: item.id, appId: item.appId, label: item.label, x, y });
                }}
                title={`${item.label}（双击打开 · 拖动可调整位置）`}
              >
                <span className="win10-icon-svg-wrap">
                  <Win10AppIcon id={item.icon} size={iconSizePx} />
                </span>
                <span className="win10-icon-label">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Translucent Blue Desktop Marquee Selection Box */}
      {marquee && (marquee.w > 3 || marquee.h > 3) && (
        <div
          className="win10-marquee-box"
          style={{
            left: `${marquee.x}px`,
            top: `${marquee.y}px`,
            width: `${marquee.w}px`,
            height: `${marquee.h}px`,
          }}
          aria-hidden="true"
        />
      )}

      {/* Aero Snap Ghost Preview */}
      {snapPreview && (
        <div className={`win10-snap-ghost is-snap-${snapPreview}`} aria-hidden="true" />
      )}

      {/* Draggable & 8-Edge Resizable Windows (minimized stay mounted so AI streams & edits survive) */}
      {windows.map((win) => (
        <div
          key={win.id}
          className={`win10-window ${win.maximized ? "is-maximized" : ""} ${win.minimized ? "is-minimized" : ""} ${topVisibleWindowId === win.id ? "is-focused" : ""}`}
          style={
            win.maximized
              ? { zIndex: win.zIndex }
              : {
                  left: `${win.x}px`,
                  top: `${win.y}px`,
                  width: `${win.width}px`,
                  height: `${win.height}px`,
                  zIndex: win.zIndex,
                }
          }
          onMouseDown={() => {
            closeAllFlyouts();
            focusWindow(win.id);
          }}
        >
          {/* 8-Edge Resize Handles (when not maximized) */}
          {!win.maximized &&
            (["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const).map((edge) => (
              <div
                key={edge}
                className={`win10-resize-handle is-edge-${edge}`}
                onPointerDown={(e) => handleResizePointerDown(win, edge, e)}
                onPointerMove={handleResizePointerMove}
                onPointerUp={handleResizePointerUp}
                onPointerCancel={handleResizePointerUp}
              />
            ))}

          <div
            className="win10-window-titlebar"
            onPointerDown={(e) => handleTitlePointerDown(win, e)}
            onPointerMove={handleTitlePointerMove}
            onPointerUp={handleTitlePointerUp}
            onPointerCancel={handleTitlePointerUp}
            onDoubleClick={() => toggleMaximize(win.id)}
          >
            <div className="win10-window-title-left">
              <Win10AppIcon id={win.icon} size={15} />
              <span className="win10-window-title">{win.title}</span>
            </div>
            <div className="win10-window-controls">
              <button
                type="button"
                className="win10-win-btn"
                onClick={() => toggleMinimize(win.id)}
                aria-label="最小化"
                title="最小化"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M1 5.5h8" stroke="currentColor" strokeWidth="1" />
                </svg>
              </button>
              <button
                type="button"
                className="win10-win-btn"
                onClick={() => toggleMaximize(win.id)}
                aria-label={win.maximized ? "向下还原" : "最大化"}
                title={win.maximized ? "向下还原" : "最大化"}
              >
                {win.maximized ? (
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                    <rect x="2.5" y="1" width="6.5" height="6.5" stroke="currentColor" strokeWidth="1" />
                    <path d="M1 2.5v6.5h6.5" stroke="currentColor" strokeWidth="1" />
                  </svg>
                ) : (
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                    <rect x="1.2" y="1.2" width="7.6" height="7.6" stroke="currentColor" strokeWidth="1" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                className="win10-win-btn is-close"
                onClick={() => closeWindow(win.id)}
                aria-label="关闭"
                title="关闭"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.1" />
                </svg>
              </button>
            </div>
          </div>

          <div className="win10-window-content">{renderWindowBody(win.id)}</div>
        </div>
      ))}

      {/* Authentic Windows 10 Desktop Right-Click Context Menu */}
      {contextMenu && (
        <div
          className="win10-context-menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="win10-ctx-group-label">查看</div>
          <div className="win10-ctx-inline-row">
            {(
              [
                { id: "small", label: "小图标" },
                { id: "medium", label: "中等" },
                { id: "large", label: "大图标" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                className={`win10-ctx-pill ${personalization.iconSize === s.id ? "active" : ""}`}
                onClick={() => {
                  updatePersonalization({ iconSize: s.id });
                  setContextMenu(null);
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="win10-ctx-item"
            onClick={() => {
              setShowDesktopIcons((v) => !v);
              setContextMenu(null);
            }}
          >
            <span>{showDesktopIcons ? "✓ 显示桌面图标" : "   显示桌面图标"}</span>
          </button>
          <div className="win10-ctx-group-label">排序方式</div>
          <div className="win10-ctx-inline-row">
            <button type="button" className="win10-ctx-pill" onClick={() => sortDesktopIcons("default")}>
              默认排列
            </button>
            <button type="button" className="win10-ctx-pill" onClick={() => sortDesktopIcons("name")}>
              按名称
            </button>
          </div>
          <button type="button" className="win10-ctx-item" onClick={triggerRefresh}>
            <span>刷新 (E)</span>
          </button>
          <div className="win10-ctx-sep" />
          <button
            type="button"
            className="win10-ctx-item"
            onClick={() => {
              addStickyNote();
              openWindow("sticky");
            }}
          >
            <span>新建便笺</span>
          </button>
          <button
            type="button"
            className="win10-ctx-item"
            onClick={() => openWindow("terminal")}
          >
            <span>在此处打开命令提示符</span>
          </button>
          <div className="win10-ctx-sep" />
          <button
            type="button"
            className="win10-ctx-item"
            onClick={() => openSettingsAt("system")}
          >
            <span>显示设置 (D)</span>
          </button>
          <button
            type="button"
            className="win10-ctx-item"
            onClick={() => openSettingsAt("personalize")}
          >
            <span>个性化 (R)</span>
          </button>
          <div className="win10-ctx-sep" />
          <button
            type="button"
            className="win10-ctx-item"
            onClick={() => {
              setContextMenu(null);
              setLocked(true);
            }}
          >
            <span>锁定电脑 (L)</span>
          </button>
          <button
            type="button"
            className="win10-ctx-item"
            onClick={() => {
              setContextMenu(null);
              onExitMonitor();
            }}
          >
            <span>返回 3D 书房全景</span>
          </button>
        </div>
      )}

      {/* Desktop Icon Right-Click Context Menu */}
      {iconContextMenu && (
        <div
          className="win10-context-menu"
          style={{ left: `${iconContextMenu.x}px`, top: `${iconContextMenu.y}px` }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="win10-ctx-item is-bold"
            onClick={() => {
              const target = desktopIcons.find((ic) => ic.id === iconContextMenu.iconId);
              setIconContextMenu(null);
              target?.onLaunch();
            }}
          >
            <span>打开 (O)</span>
          </button>
          <button
            type="button"
            className="win10-ctx-item"
            onClick={() => {
              const { appId, label } = iconContextMenu;
              setIconContextMenu(null);
              togglePinTaskbarApp(appId, label);
            }}
          >
            <span>
              {pinnedIdSet.has(iconContextMenu.appId) ? "从任务栏取消固定" : "固定到任务栏"}
            </span>
          </button>
          {iconContextMenu.iconId === "recycle-bin" && (
            <>
              <div className="win10-ctx-sep" />
              <button
                type="button"
                className="win10-ctx-item"
                disabled={recycledNotes.length === 0}
                onClick={() => {
                  setIconContextMenu(null);
                  emptyRecycleBin();
                }}
              >
                <span>清空回收站 ({recycledNotes.length})</span>
              </button>
            </>
          )}
          <div className="win10-ctx-sep" />
          <button
            type="button"
            className="win10-ctx-item"
            onClick={() => {
              const { label, appId } = iconContextMenu;
              setIconContextMenu(null);
              const spec = INITIAL_WINDOW_SPECS[appId];
              pushToast(
                "属性",
                label,
                `Windows 10 书房应用 · 默认窗口 ${spec.width}×${spec.height}`,
              );
            }}
          >
            <span>属性 (R)</span>
          </button>
        </div>
      )}

      {/* Classic Windows 10 Start Menu with Fluent Icons & Live Tiles */}
      {startOpen && (
        <div
          className="win10-start-menu win10-flyout"
          role="dialog"
          aria-label="Windows 10 开始菜单"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="win10-start-rail">
            <div className="win10-start-rail-bottom">
              <button
                type="button"
                className="win10-rail-btn"
                onClick={() => {
                  closeAllFlyouts();
                  setLocked(true);
                }}
                title="Reader · 锁定屏幕"
              >
                <WinUserGlyph size={15} />
              </button>
              <button
                type="button"
                className="win10-rail-btn"
                onClick={() => openExplorerAt("library")}
                title="文件资源管理器"
              >
                <Win10AppIcon id="library" size={16} />
              </button>
              <button
                type="button"
                className="win10-rail-btn"
                onClick={() => openSettingsAt("personalize")}
                title="设置"
              >
                <WinSettingsGlyph size={15} />
              </button>
              <button
                type="button"
                className={`win10-rail-btn is-exit ${powerMenuOpen ? "active" : ""}`}
                onClick={() => setPowerMenuOpen((v) => !v)}
                title="电源"
              >
                <WinPowerGlyph size={15} />
              </button>
            </div>

            {powerMenuOpen && (
              <div className="win10-power-popover">
                <button
                  type="button"
                  onClick={() => {
                    closeAllFlyouts();
                    setLocked(true);
                  }}
                >
                  锁定屏幕
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeAllFlyouts();
                    onToggleTheme();
                  }}
                >
                  {isNight ? "切换白昼书房" : "切换夜间书房"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closeAllFlyouts();
                    onExitMonitor();
                  }}
                >
                  退出电脑返回书房
                </button>
              </div>
            )}
          </div>

          <div className="win10-start-apps">
            <div className="win10-start-section">所有应用</div>
            {allAppsCatalog.map((app) => (
              <button
                key={app.id}
                type="button"
                className="win10-start-app-row"
                onClick={() => {
                  closeAllFlyouts();
                  app.onLaunch();
                }}
              >
                <Win10AppIcon id={app.icon} size={18} />
                <span>{app.label}</span>
              </button>
            ))}
          </div>

          <div className="win10-start-tiles">
            <div className="win10-start-section">书房动态磁贴</div>
            <div className="win10-tile-grid">
              <button
                type="button"
                className="win10-tile is-wide is-accent"
                onClick={handleContinueReadingInMonitor}
              >
                <span className="win10-tile-kicker">NOW READING · 点点书房</span>
                <strong>{recentBookTitle || "打开阅读浏览器"}</strong>
                <span className="win10-tile-sub">书架已收录 {totalBooks} 本书目 · 点击直接精读</span>
              </button>

              <button
                type="button"
                className="win10-tile is-amber"
                onClick={() => openExplorerAt("library")}
              >
                <span className="win10-tile-big">{totalBooks}</span>
                <span className="win10-tile-label">本地书库</span>
              </button>

              <button
                type="button"
                className="win10-tile is-violet"
                onClick={() => openWindow("ai")}
              >
                <Win10AppIcon id="ai" size={24} />
                <span className="win10-tile-label">问点点 AI</span>
              </button>

              <button
                type="button"
                className="win10-tile is-rose"
                onClick={() => openWindow("pomodoro")}
              >
                <span className="win10-tile-big">{formatTimer(pomoRemaining)}</span>
                <span className="win10-tile-label">番茄专注</span>
              </button>

              <button
                type="button"
                className="win10-tile is-slate"
                onClick={() => openWindow("flash")}
              >
                <Win10AppIcon id="flash" size={24} />
                <span className="win10-tile-label">Flash 游戏机</span>
              </button>

              <button
                type="button"
                className="win10-tile is-teal is-wide"
                onClick={() => {
                  closeAllFlyouts();
                  onFocusLaptop();
                }}
              >
                <span className="win10-tile-kicker">BOOKSHELF SOUND</span>
                <strong>{playingTrack ? `♫ ${playingTrack.title}` : "去右侧笔记本听一首专注音乐"}</strong>
                <span className="win10-tile-sub">{playingTrack ? playingTrack.artist : "5 首书房精选曲目"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Windows 10 Taskbar Search Flyout */}
      {searchOpen && (
        <div
          className="win10-search-flyout win10-flyout"
          role="dialog"
          aria-label="Windows 搜索"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="win10-search-flyout-head">
            <span>{searchQuery.trim() ? `搜索结果：“${searchQuery.trim()}”` : "常用应用与书房快捷搜索"}</span>
          </div>
          <div className="win10-search-flyout-list">
            {searchMatches.matchedApps.map((app) => (
              <button
                key={app.id}
                type="button"
                className="win10-search-result-row"
                onClick={() => {
                  setSearchQuery("");
                  app.onLaunch();
                }}
              >
                <Win10AppIcon id={app.icon} size={18} />
                <span>{app.label}</span>
                <em>应用</em>
              </button>
            ))}

            {searchMatches.matchedFiles.map((file) => (
              <button
                key={file.filePath}
                type="button"
                className="win10-search-result-row"
                onClick={() => {
                  setSearchQuery("");
                  openBookInMonitor(file);
                }}
              >
                <Win10AppIcon id="reader" size={18} />
                <span>{cleanFileTitle(file.fileName)}</span>
                <em>本地电子书</em>
              </button>
            ))}

            {searchMatches.matchedBooks.map((b) => (
              <button
                key={b.id}
                type="button"
                className="win10-search-result-row"
                onClick={() => {
                  setSearchQuery("");
                  openNotesInMonitor(b.id);
                }}
              >
                <Win10AppIcon id="notes" size={18} />
                <span>{b.title}</span>
                <em>阅读笔记</em>
              </button>
            ))}

            <button
              type="button"
              className="win10-search-result-row is-ai-cta"
              onClick={() => {
                setSearchQuery("");
                openWindow("ai");
              }}
            >
              <Win10AppIcon id="ai" size={18} />
              <span>{searchQuery.trim() ? `在「问点点 AI」中讨论：${searchQuery.trim()}` : "打开「问点点 AI」聊书"}</span>
              <em>AI 助手</em>
            </button>
          </div>
        </div>
      )}

      {/* Authentic Windows 10 Calendar & Clock Flyout */}
      {calendarOpen && (
        <div
          className="win10-calendar-flyout win10-flyout"
          role="dialog"
          aria-label="日期和时间"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="win10-cal-clock-head">
            <div className="win10-cal-time">{formatClockFull(now)}</div>
            <div className="win10-cal-date">
              {now.getFullYear()}年{now.getMonth() + 1}月{now.getDate()}日 {WEEKDAY_NAMES[now.getDay()]}
            </div>
          </div>
          <div className="win10-cal-body">
            <div className="win10-cal-nav">
              <span>{calCursor.year}年 {calCursor.month + 1}月</span>
              <div className="win10-cal-nav-btns">
                <button
                  type="button"
                  onClick={() =>
                    setCalCursor((c) =>
                      c.month === 0 ? { year: c.year - 1, month: 11 } : { year: c.year, month: c.month - 1 },
                    )
                  }
                  aria-label="上个月"
                >
                  ∧
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalCursor((c) =>
                      c.month === 11 ? { year: c.year + 1, month: 0 } : { year: c.year, month: c.month + 1 },
                    )
                  }
                  aria-label="下个月"
                >
                  ∨
                </button>
              </div>
            </div>
            <div className="win10-cal-weekdays">
              {["日", "一", "二", "三", "四", "五", "六"].map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="win10-cal-grid">
              {calendarCells.map((cell, i) => (
                <div
                  key={i}
                  className={`win10-cal-cell ${cell.outside ? "is-outside" : ""} ${cell.isToday ? "is-today" : ""}`}
                >
                  {cell.day}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Windows 10 Task View (Alt+Tab / Multi-Window Overview) */}
      {taskViewOpen && (
        <div
          className="win10-task-view"
          role="dialog"
          aria-label="Windows 10 任务视图"
          onClick={() => setTaskViewOpen(false)}
        >
          <div className="win10-tv-header" onClick={(e) => e.stopPropagation()}>
            <span>桌面 1 · 已打开 {windows.length} 个窗口</span>
            <button type="button" className="win10-mini-btn" onClick={() => setTaskViewOpen(false)}>
              返回桌面 (Esc)
            </button>
          </div>
          {windows.length === 0 ? (
            <div className="win10-tv-empty" onClick={(e) => e.stopPropagation()}>
              <strong>当前没有打开的窗口</strong>
              <span>双击桌面图标，或直接点击下方快速打开常用应用</span>
              <div className="win10-tv-quick-row">
                {(["explorer", "browser", "flash", "ai"] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="win10-mini-btn"
                    onClick={() => {
                      setTaskViewOpen(false);
                      launchAppById(id);
                    }}
                  >
                    <Win10AppIcon id={INITIAL_WINDOW_SPECS[id].icon} size={14} />
                    <span>{INITIAL_WINDOW_SPECS[id].title.split(" · ")[0]}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="win10-tv-grid" onClick={(e) => e.stopPropagation()}>
              {windows.map((win) => (
                <div
                  key={win.id}
                  className={`win10-tv-card ${topVisibleWindowId === win.id && !win.minimized ? "is-current" : ""}`}
                  onClick={() => {
                    setTaskViewOpen(false);
                    focusWindow(win.id);
                  }}
                >
                  <div className="win10-tv-card-head">
                    <Win10AppIcon id={win.icon} size={15} />
                    <span>{win.title}</span>
                    <button
                      type="button"
                      className="win10-tv-close"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeWindow(win.id);
                      }}
                      aria-label={`关闭 ${win.title}`}
                    >
                      ×
                    </button>
                  </div>
                  <div className="win10-tv-card-body">
                    <Win10AppIcon id={win.icon} size={36} />
                    <em>{win.minimized ? "已最小化 · 点击还原" : win.maximized ? "全屏窗口" : `${Math.round(win.width)}×${Math.round(win.height)}`}</em>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Taskbar Hover Aero Peek Window Preview Card */}
      {hoveredTaskPreview && (() => {
        const win = windows.find((w) => w.id === hoveredTaskPreview.appId);
        if (!win) return null;
        return (
          <div
            className="win10-task-preview win10-flyout"
            style={{ left: `${hoveredTaskPreview.anchorX}px` }}
            onMouseEnter={() => {
              if (previewCloseTimerRef.current !== null) {
                window.clearTimeout(previewCloseTimerRef.current);
                previewCloseTimerRef.current = null;
              }
            }}
            onMouseLeave={scheduleHideTaskPreview}
            onClick={(e) => {
              e.stopPropagation();
              setHoveredTaskPreview(null);
              focusWindow(win.id);
            }}
          >
            <div className="win10-task-preview-head">
              <Win10AppIcon id={win.icon} size={13} />
              <span>{win.title}</span>
              <button
                type="button"
                className="win10-task-preview-close"
                onClick={(e) => {
                  e.stopPropagation();
                  setHoveredTaskPreview(null);
                  closeWindow(win.id);
                }}
                aria-label={`关闭 ${win.title}`}
              >
                ×
              </button>
            </div>
            <div className="win10-task-preview-canvas">
              <Win10AppIcon id={win.icon} size={30} />
              <span>{win.minimized ? "已最小化 · 点击恢复窗口" : "运行中 · 点击切到最前"}</span>
            </div>
          </div>
        );
      })()}

      {/* Taskbar Icon Right-Click Jump List Menu */}
      {taskbarContextMenu && (() => {
        const win = windows.find((w) => w.id === taskbarContextMenu.appId);
        const isPinned = pinnedIdSet.has(taskbarContextMenu.appId);
        return (
          <div
            className="win10-context-menu win10-taskbar-jumplist"
            style={{ left: `${taskbarContextMenu.x}px`, bottom: "44px" }}
            role="menu"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="win10-ctx-item is-bold"
              onClick={() => {
                const { appId } = taskbarContextMenu;
                setTaskbarContextMenu(null);
                if (win) focusWindow(appId);
                else launchAppById(appId);
              }}
            >
              <span>{win ? "显示窗口" : `打开 ${taskbarContextMenu.label}`}</span>
            </button>
            <button
              type="button"
              className="win10-ctx-item"
              onClick={() => {
                const { appId, label } = taskbarContextMenu;
                setTaskbarContextMenu(null);
                togglePinTaskbarApp(appId, label);
              }}
            >
              <span>{isPinned ? "从任务栏取消固定" : "固定到任务栏"}</span>
            </button>
            {win && (
              <>
                <div className="win10-ctx-sep" />
                <button
                  type="button"
                  className="win10-ctx-item"
                  onClick={() => {
                    setTaskbarContextMenu(null);
                    toggleMaximize(win.id);
                  }}
                >
                  <span>{win.maximized ? "向下还原" : "最大化"}</span>
                </button>
                <button
                  type="button"
                  className="win10-ctx-item"
                  onClick={() => {
                    setTaskbarContextMenu(null);
                    toggleMinimize(win.id);
                  }}
                >
                  <span>{win.minimized ? "还原窗口" : "最小化"}</span>
                </button>
                <button
                  type="button"
                  className="win10-ctx-item"
                  onClick={() => {
                    setTaskbarContextMenu(null);
                    closeWindow(win.id);
                  }}
                >
                  <span>关闭窗口</span>
                </button>
              </>
            )}
          </div>
        );
      })()}

      {/* Hidden System Tray Overflow Flyout (^) */}
      {trayOverflowOpen && (
        <div
          className="win10-tray-overflow win10-flyout"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="win10-overflow-cell"
            title="Flash 游戏机 · Ruffle WASM 就绪"
            onClick={() => {
              closeAllFlyouts();
              openWindow("flash");
            }}
          >
            <Win10AppIcon id="flash" size={18} />
          </button>
          <button
            type="button"
            className="win10-overflow-cell"
            title="番茄专注钟"
            onClick={() => {
              closeAllFlyouts();
              openWindow("pomodoro");
            }}
          >
            <Win10AppIcon id="pomodoro" size={18} />
          </button>
          <button
            type="button"
            className="win10-overflow-cell"
            title="便笺 · Sticky Notes"
            onClick={() => {
              closeAllFlyouts();
              openWindow("sticky");
            }}
          >
            <Win10AppIcon id="sticky" size={18} />
          </button>
          <button
            type="button"
            className="win10-overflow-cell"
            title="离开电脑返回 3D 书房"
            onClick={() => {
              closeAllFlyouts();
              onExitMonitor();
            }}
          >
            <WinExitDesktopGlyph size={16} />
          </button>
        </div>
      )}

      {/* Windows 10 Bottom-Right Acrylic Toast Notification Stack */}
      {toasts.length > 0 && !actionCenterOpen && (
        <div className="win10-toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="win10-toast-card">
              <div className="win10-toast-head">
                <span>{t.app}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                  aria-label="关闭通知"
                >
                  ×
                </button>
              </div>
              <strong>{t.title}</strong>
              <p>{t.body}</p>
            </div>
          ))}
        </div>
      )}

      {/* Mini System Tray Flyout (Wi-Fi / Volume) */}
      {trayFlyout && (
        <div
          className="win10-tray-flyout win10-flyout"
          onClick={(e) => e.stopPropagation()}
        >
          {trayFlyout === "wifi" ? (
            <>
              <div className="win10-tray-flyout-title">网络和 Internet</div>
              <div className="win10-tray-net-card">
                <WinWifiGlyph size={18} />
                <div>
                  <strong>Diandian-Study-5G</strong>
                  <span>已连接，安全 · 本地离线书库可用</span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="win10-tray-flyout-title">扬声器 (书房音频)</div>
              <div className="win10-tray-slider-row">
                <button
                  type="button"
                  className="win10-tray-mute-btn"
                  onClick={() => setSystemMuted((m) => !m)}
                  aria-label={systemMuted ? "取消静音" : "静音"}
                >
                  <WinVolumeGlyph size={16} muted={systemMuted || systemVolume === 0} />
                </button>
                <input
                  type="range"
                  className="win10-tray-vol-slider"
                  min={0}
                  max={100}
                  value={systemMuted ? 0 : systemVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSystemVolume(v);
                    if (v > 0 && systemMuted) setSystemMuted(false);
                  }}
                  aria-label="主音量"
                />
                <span className="win10-tray-vol-num">{systemMuted ? 0 : systemVolume}</span>
              </div>
              <div className="win10-tray-vol-row">
                <span>{playingTrack ? `♫ ${playingTrack.title}` : "笔记本黑胶音乐未播放"}</span>
              </div>
              <div className="win10-tray-vol-actions">
                {playingTrack ? (
                  <button type="button" className="win10-mini-btn" onClick={onStopMusic}>
                    暂停播放
                  </button>
                ) : (
                  <button
                    type="button"
                    className="win10-mini-btn primary"
                    onClick={() => {
                      closeAllFlyouts();
                      onFocusLaptop();
                    }}
                  >
                    去右侧笔记本选歌
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Authentic Windows 10 Action Center Right Drawer */}
      {actionCenterOpen && (
        <aside
          className="win10-action-center win10-flyout"
          aria-label="Windows 操作中心"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="win10-ac-header">
            <span>操作中心</span>
            {notificationHistory.length > 0 ? (
              <button
                type="button"
                className="win10-ac-clear"
                onClick={() => setNotificationHistory([])}
              >
                全部清除
              </button>
            ) : (
              <button type="button" className="win10-ac-clear" onClick={() => setActionCenterOpen(false)}>
                收起
              </button>
            )}
          </div>

          <div className="win10-ac-notifications">
            <div className="win10-ac-card" onClick={handleContinueReadingInMonitor}>
              <div className="win10-ac-card-kicker">点点读书 · 当前书架</div>
              <strong>{recentBookTitle ? `继续阅读《${recentBookTitle}》` : "开始今日阅读"}</strong>
              <span>本地书库 {totalBooks} 本 · 草稿 {drafts.length} 篇 · 空间 {notebooks.length} 个</span>
            </div>
            {playingTrack && (
              <div className="win10-ac-card" onClick={onStopMusic}>
                <div className="win10-ac-card-kicker">书房音乐 · 正在播放</div>
                <strong>♫ {playingTrack.title}</strong>
                <span>{playingTrack.artist} · 点击暂停</span>
              </div>
            )}
            {notificationHistory.map((item) => (
              <div key={item.id} className="win10-ac-card">
                <div className="win10-ac-card-kicker">{item.app}</div>
                <strong>{item.title}</strong>
                <span>{item.body}</span>
              </div>
            ))}
          </div>

          <div className="win10-ac-quick-grid">
            <button
              type="button"
              className={`win10-ac-tile ${isNight ? "is-active" : ""}`}
              onClick={onToggleTheme}
            >
              <span>{isNight ? <WinMoonGlyph size={15} /> : <WinSunGlyph size={15} />}</span>
              <em>{isNight ? "霓虹夜色" : "暖金落日"}</em>
            </button>
            <button
              type="button"
              className={`win10-ac-tile ${personalization.taskbarTheme === "light" ? "is-active" : ""}`}
              onClick={() =>
                updatePersonalization({
                  taskbarTheme: personalization.taskbarTheme === "dark" ? "light" : "dark",
                })
              }
            >
              <span><WinThemeGlyph size={15} /></span>
              <em>{personalization.taskbarTheme === "light" ? "浅色任务栏" : "深色任务栏"}</em>
            </button>
            <button
              type="button"
              className="win10-ac-tile"
              onClick={() => {
                closeAllFlyouts();
                onOpenBookcase();
              }}
            >
              <span><WinBookcaseGlyph size={15} /></span>
              <em>3D 书柜</em>
            </button>
            <button
              type="button"
              className="win10-ac-tile"
              onClick={() => openSettingsAt("personalize")}
            >
              <span><WinSettingsGlyph size={15} /></span>
              <em>所有设置</em>
            </button>
            <button
              type="button"
              className="win10-ac-tile"
              onClick={() => {
                closeAllFlyouts();
                setLocked(true);
              }}
            >
              <span><WinLockGlyph size={15} /></span>
              <em>锁定屏幕</em>
            </button>
            <button
              type="button"
              className="win10-ac-tile"
              onClick={() => {
                closeAllFlyouts();
                onExitMonitor();
              }}
            >
              <span><WinPowerGlyph size={15} /></span>
              <em>离开电脑</em>
            </button>
          </div>
        </aside>
      )}

      {/* Authentic Windows 10 Lock Screen */}
      {locked && (
        <div
          className="win10-lock-screen"
          style={
            personalization.wallpaper === "hero"
              ? { backgroundImage: `url(${win10HeroWallpaperUrl})` }
              : undefined
          }
          onClick={() => setLocked(false)}
          role="dialog"
          aria-label="Windows 10 锁屏界面"
        >
          <div className="win10-lock-clock">
            <div className="win10-lock-time">{formatClockTime(now)}</div>
            <div className="win10-lock-date">
              {now.getMonth() + 1}月{now.getDate()}日，{WEEKDAY_NAMES[now.getDay()]}
            </div>
          </div>
          <div className="win10-lock-hint">点击任意处或按空格键解锁书房电脑</div>
        </div>
      )}

      {/* Authentic Windows 10 Bottom Taskbar */}
      <div className="win10-taskbar" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`win10-start-btn ${startOpen ? "active" : ""}`}
          onClick={() => {
            const next = !startOpen;
            closeAllFlyouts();
            setStartOpen(next);
          }}
          aria-label="开始"
          title="开始"
        >
          <WinStartLogo size={15} />
        </button>

        {/* Authentic Interactive Windows 10 Search Box */}
        <div className={`win10-search-box ${searchOpen ? "is-open" : ""}`}>
          <span className="win10-search-icon">
            <WinSearchGlyph size={13} />
          </span>
          <input
            type="text"
            value={searchQuery}
            onFocus={() => {
              closeAllFlyouts();
              setSearchOpen(true);
            }}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (!searchOpen) setSearchOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && searchQuery.trim()) {
                e.preventDefault();
                if (searchMatches.matchedApps[0]) {
                  setSearchQuery("");
                  searchMatches.matchedApps[0].onLaunch();
                } else {
                  setSearchQuery("");
                  openWindow("ai");
                }
              } else if (e.key === "Escape") {
                setSearchOpen(false);
              }
            }}
            placeholder="搜索应用、文件或书籍…"
            className="win10-search-input"
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              className="win10-search-clear"
              onClick={() => setSearchQuery("")}
              aria-label="清空搜索"
              title="清空搜索"
            >
              ×
            </button>
          )}
        </div>

        {/* Task View Button (authentic Windows 10 multi-window overview) */}
        <button
          type="button"
          className={`win10-taskview-btn ${taskViewOpen ? "active" : ""}`}
          onClick={() => {
            const next = !taskViewOpen;
            closeAllFlyouts();
            setTaskViewOpen(next);
          }}
          aria-label="任务视图"
          title="任务视图 (Alt+Tab)"
        >
          <WinTaskViewGlyph size={15} />
        </button>

        {/* Pinned & Open Window Icons */}
        <div className="win10-task-items">
          {pinnedTaskbarApps.map((pin) => {
            const win = windows.find((w) => w.id === pin.id);
            const isActive = topVisibleWindowId === pin.id && Boolean(win) && !win?.minimized;
            return (
              <button
                key={pin.id}
                type="button"
                className={`win10-task-pin ${win ? "is-open" : ""} ${isActive ? "is-active" : ""}`}
                onClick={() => {
                  closeAllFlyouts();
                  if (!win) pin.onOpen();
                  else if (isActive) toggleMinimize(pin.id);
                  else focusWindow(pin.id);
                }}
                onMouseEnter={(e) => {
                  if (win) showTaskPreview(pin.id, e.currentTarget);
                }}
                onMouseLeave={scheduleHideTaskPreview}
                onContextMenu={(e) => openTaskbarJumpMenu(pin.id, pin.title.split(" · ")[0] || pin.title, e)}
                title={win ? undefined : pin.title}
              >
                <Win10AppIcon id={pin.icon} size={20} />
              </button>
            );
          })}

          {windows
            .filter((w) => !pinnedIdSet.has(w.id))
            .map((w) => {
              const isActive = topVisibleWindowId === w.id && !w.minimized;
              return (
                <button
                  key={w.id}
                  type="button"
                  className={`win10-task-pin is-open ${isActive ? "is-active" : ""}`}
                  onClick={() => {
                    closeAllFlyouts();
                    if (isActive) toggleMinimize(w.id);
                    else focusWindow(w.id);
                  }}
                  onMouseEnter={(e) => showTaskPreview(w.id, e.currentTarget)}
                  onMouseLeave={scheduleHideTaskPreview}
                  onContextMenu={(e) => openTaskbarJumpMenu(w.id, w.title.split(" · ")[0] || w.title, e)}
                >
                  <Win10AppIcon id={w.icon} size={20} />
                </button>
              );
            })}
        </div>

        {/* Authentic Windows 10 System Tray */}
        <div className="win10-tray">
          <button
            type="button"
            className={`win10-tray-icon-btn is-chevron ${trayOverflowOpen ? "active" : ""}`}
            onClick={() => {
              const next = !trayOverflowOpen;
              closeAllFlyouts();
              setTrayOverflowOpen(next);
            }}
            aria-label="显示隐藏的图标"
            title="显示隐藏的图标"
          >
            <WinTrayChevronGlyph size={11} open={trayOverflowOpen} />
          </button>

          <button
            type="button"
            className={`win10-tray-icon-btn ${trayFlyout === "wifi" ? "active" : ""}`}
            onClick={() => {
              const next = trayFlyout === "wifi" ? null : "wifi";
              closeAllFlyouts();
              setTrayFlyout(next);
            }}
            title="Diandian-Study-5G：Internet 访问"
          >
            <WinWifiGlyph size={14} />
          </button>

          <button
            type="button"
            className={`win10-tray-icon-btn ${trayFlyout === "volume" ? "active" : ""}`}
            onClick={() => {
              const next = trayFlyout === "volume" ? null : "volume";
              closeAllFlyouts();
              setTrayFlyout(next);
            }}
            title={playingTrack ? `扬声器：${systemMuted ? "静音" : `${systemVolume}%`} · ${playingTrack.title}` : `扬声器：${systemMuted ? "静音" : `${systemVolume}%`}`}
          >
            <WinVolumeGlyph size={14} muted={systemMuted || systemVolume === 0} />
          </button>

          <button
            type="button"
            className="win10-tray-ime-btn"
            onClick={() => setImeMode((m) => (m === "中" ? "ENG" : "中"))}
            title="切换输入法模式"
          >
            {imeMode}
          </button>

          <button
            type="button"
            className={`win10-tray-clock-btn ${calendarOpen ? "active" : ""}`}
            onClick={() => {
              const next = !calendarOpen;
              closeAllFlyouts();
              setCalendarOpen(next);
            }}
            title={`${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${WEEKDAY_NAMES[now.getDay()]}`}
          >
            <span>{formatClockTime(now)}</span>
            <span>{formatClockDate(now)}</span>
          </button>

          <button
            type="button"
            className={`win10-tray-icon-btn win10-ac-trigger ${actionCenterOpen ? "active" : ""}`}
            onClick={() => {
              const next = !actionCenterOpen;
              closeAllFlyouts();
              setActionCenterOpen(next);
              if (next) setUnreadNotifications(0);
            }}
            title="操作中心"
          >
            <WinActionCenterGlyph size={14} />
            {unreadNotifications > 0 && (
              <span className="win10-ac-badge">{unreadNotifications}</span>
            )}
          </button>

          <button
            type="button"
            className="win10-tray-icon-btn win10-tray-leave"
            onClick={onExitMonitor}
            aria-label="离开电脑返回 3D 书房"
            title="离开电脑返回 3D 书房 (Esc)"
          >
            <WinExitDesktopGlyph size={13} />
          </button>

          {/* Iconic 5px Windows 10 "Show Desktop" Sliver */}
          <button
            type="button"
            className="win10-show-desktop-sliver"
            onClick={handleShowDesktopSliver}
            title="显示桌面"
            aria-label="显示桌面"
          />
        </div>
      </div>
    </div>
  );
};
