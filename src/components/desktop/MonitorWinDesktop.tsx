import React, { useEffect, useMemo, useRef, useState } from "react";
import win10HeroWallpaperUrl from "../../assets/study-room/win10-hero-wallpaper.webp";
import type {
  BookRecord,
  DownloadedBookFile,
  DraftRecord,
  NotebookRecord,
} from "../../types/desktop";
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
  WinSearchGlyph,
  WinStartLogo,
  WinVolumeGlyph,
  WinWifiGlyph,
  type Win10IconId,
} from "./Win10Icons";
import type { DioramaMusicTrackInfo } from "./neonDioramaScene";

type WinAppId =
  | "explorer"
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
  | "settings";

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
  explorer: { icon: "library", title: "文件资源管理器", width: 660, height: 410, minW: 420, minH: 280 },
  browser: { icon: "browser", title: "Microsoft Edge · 点点阅读", width: 760, height: 430, defaultMaximized: true },
  reader: { icon: "reader", title: "点点精读器", width: 740, height: 430, defaultMaximized: true },
  notes: { icon: "notes", title: "阅读笔记 · 藏书摘录", width: 660, height: 400, defaultMaximized: true },
  drafts: { icon: "drafts", title: "记事本 · 创作草稿箱", width: 660, height: 400, defaultMaximized: true },
  ai: { icon: "ai", title: "问点点 AI · 书房共读", width: 640, height: 420, minW: 380, minH: 300 },
  discover: { icon: "discover", title: "Microsoft Store · 搜书发现", width: 650, height: 410, minW: 420, minH: 280 },
  pomodoro: { icon: "pomodoro", title: "闹钟和时钟 · 番茄专注", width: 356, height: 320, minW: 300, minH: 260 },
  sticky: { icon: "sticky", title: "便笺 · Sticky Notes", width: 430, height: 324, minW: 320, minH: 240 },
  calculator: { icon: "calculator", title: "计算器", width: 300, height: 420, minW: 270, minH: 360 },
  minesweeper: { icon: "minesweeper", title: "扫雷", width: 344, height: 408, minW: 310, minH: 360 },
  paint: { icon: "paint", title: "画图", width: 680, height: 430, minW: 440, minH: 310 },
  terminal: { icon: "terminal", title: "命令提示符", width: 610, height: 380, minW: 360, minH: 240 },
  settings: { icon: "settings", title: "设置", width: 640, height: 410, minW: 440, minH: 300 },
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
}) => {
  const desktopRef = useRef<HTMLDivElement | null>(null);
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
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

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

  const closeAllFlyouts = () => {
    setStartOpen(false);
    setPowerMenuOpen(false);
    setSearchOpen(false);
    setCalendarOpen(false);
    setActionCenterOpen(false);
    setTrayFlyout(null);
    setContextMenu(null);
  };

  const updatePersonalization = (patch: Partial<Win10Personalization>) => {
    setPersonalization((prev) => ({ ...prev, ...patch }));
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
      const maxW = host ? Math.max(300, host.clientWidth - 20) : 720;
      const maxH = host ? Math.max(240, host.clientHeight - 56) : 420;
      const w = Math.min(spec.width, maxW);
      const h = Math.min(spec.height, maxH);
      const offset = (prev.length % 5) * 20;
      const x = Math.max(12, Math.min(maxW - w + 8, Math.round((maxW - w) * 0.45) + offset));
      const y = Math.max(12, Math.min(maxH - h + 8, Math.round((maxH - h) * 0.28) + offset));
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
    if ((ev.target as HTMLElement).closest(".win10-window, .win10-taskbar, .win10-start-menu, .win10-flyout")) {
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    closeAllFlyouts();
    const host = desktopRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const menuW = 192;
    const menuH = 266;
    const x = Math.max(6, Math.min(rect.width - menuW - 6, ev.clientX - rect.left));
    const y = Math.max(6, Math.min(rect.height - 40 - menuH - 6, ev.clientY - rect.top));
    setContextMenu({ x, y });
  };

  // App catalog for desktop, Start Menu, and Search
  const desktopIcons = useMemo(
    () => [
      { id: "this-pc", icon: "this-pc" as Win10IconId, label: "此电脑", onLaunch: () => openExplorerAt("this-pc") },
      { id: "library", icon: "library" as Win10IconId, label: "本地书库", onLaunch: () => openExplorerAt("library") },
      { id: "browser", icon: "browser" as Win10IconId, label: "Microsoft Edge", onLaunch: () => openWindow("browser") },
      { id: "ai", icon: "ai" as Win10IconId, label: "问点点 AI", onLaunch: () => openWindow("ai") },
      { id: "notes", icon: "notes" as Win10IconId, label: "阅读笔记", onLaunch: () => openNotesInMonitor() },
      { id: "drafts", icon: "drafts" as Win10IconId, label: "创作草稿", onLaunch: () => openWindow("drafts") },
      { id: "discover", icon: "discover" as Win10IconId, label: "搜书发现", onLaunch: () => openWindow("discover") },
      { id: "calculator", icon: "calculator" as Win10IconId, label: "计算器", onLaunch: () => openWindow("calculator") },
      { id: "minesweeper", icon: "minesweeper" as Win10IconId, label: "扫雷", onLaunch: () => openWindow("minesweeper") },
      { id: "paint", icon: "paint" as Win10IconId, label: "画图", onLaunch: () => openWindow("paint") },
      { id: "terminal", icon: "terminal" as Win10IconId, label: "命令提示符", onLaunch: () => openWindow("terminal") },
      { id: "settings", icon: "settings" as Win10IconId, label: "设置", onLaunch: () => openSettingsAt("personalize") },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const allAppsCatalog = useMemo(
    () => [
      ...desktopIcons,
      { id: "pomodoro", icon: "pomodoro" as Win10IconId, label: "番茄专注钟", onLaunch: () => openWindow("pomodoro") },
      { id: "sticky", icon: "sticky" as Win10IconId, label: "便笺", onLaunch: () => openWindow("sticky") },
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
    setStickies((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (activeStickyId === id) {
        setActiveStickyId(next[0]?.id ?? "");
      }
      return next;
    });
  };

  const anyFlyoutOpen =
    startOpen || searchOpen || calendarOpen || actionCenterOpen || trayFlyout !== null || contextMenu !== null || locked;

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
    if (id === "paint") return <WinPaintApp />;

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

  const pinnedTaskbarApps: ReadonlyArray<{ id: WinAppId; icon: Win10IconId; title: string; onOpen(): void }> = [
    { id: "explorer", icon: "library", title: "文件资源管理器", onOpen: () => openExplorerAt("library") },
    { id: "browser", icon: "browser", title: "Microsoft Edge · 阅读浏览器", onOpen: () => openWindow("browser") },
    { id: "ai", icon: "ai", title: "问点点 AI", onOpen: () => openWindow("ai") },
    { id: "discover", icon: "discover", title: "搜书发现", onOpen: () => openWindow("discover") },
    { id: "terminal", icon: "terminal", title: "命令提示符", onOpen: () => openWindow("terminal") },
    { id: "calculator", icon: "calculator", title: "计算器", onOpen: () => openWindow("calculator") },
  ];
  const pinnedIdSet = new Set<WinAppId>(pinnedTaskbarApps.map((p) => p.id));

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
        if (e.key === "Enter" && selectedIcons.length === 1 && !anyFlyoutOpen) {
          const match = desktopIcons.find((ic) => ic.id === selectedIcons[0]);
          if (match) match.onLaunch();
        }
      }}
      tabIndex={-1}
    >
      {/* Authentic Windows 10 Desktop Icon Grid */}
      {showDesktopIcons && (
        <div
          className={`win10-desktop-icons ${refreshBlink ? "is-refreshing" : ""}`}
          role="list"
          aria-label="Windows 10 桌面图标"
        >
          {desktopIcons.map((item) => {
            const isSelected = selectedIcons.includes(item.id);
            return (
              <button
                key={item.id}
                ref={(el) => {
                  iconButtonRefs.current[item.id] = el;
                }}
                type="button"
                className={`win10-desktop-icon ${isSelected ? "selected" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closeAllFlyouts();
                  setSelectedIcons([item.id]);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  item.onLaunch();
                }}
                title={`双击打开 ${item.label}`}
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
                👤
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
                <Win10AppIcon id="settings" size={16} />
              </button>
              <button
                type="button"
                className={`win10-rail-btn is-exit ${powerMenuOpen ? "active" : ""}`}
                onClick={() => setPowerMenuOpen((v) => !v)}
                title="电源"
              >
                ⏻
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
                onClick={() => openWindow("minesweeper")}
              >
                <Win10AppIcon id="minesweeper" size={24} />
                <span className="win10-tile-label">扫雷小憩</span>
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
              <div className="win10-tray-flyout-title">书房音频</div>
              <div className="win10-tray-vol-row">
                <WinVolumeGlyph size={16} muted={!playingTrack} />
                <span>{playingTrack ? `正在播放：${playingTrack.title}` : "笔记本音乐未播放"}</span>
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
            <button type="button" className="win10-ac-clear" onClick={() => setActionCenterOpen(false)}>
              收起
            </button>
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
          </div>

          <div className="win10-ac-quick-grid">
            <button
              type="button"
              className={`win10-ac-tile ${isNight ? "is-active" : ""}`}
              onClick={onToggleTheme}
            >
              <span>{isNight ? "☽" : "☀"}</span>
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
              <span>◐</span>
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
              <span>📚</span>
              <em>3D 书柜</em>
            </button>
            <button
              type="button"
              className="win10-ac-tile"
              onClick={() => openSettingsAt("personalize")}
            >
              <span>⚙</span>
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
              <span>🔒</span>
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
              <span>⏻</span>
              <em>返回书房</em>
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
            placeholder="在这里输入你要搜索的内容"
            className="win10-search-input"
          />
        </div>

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
                title={pin.title}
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
                  title={w.title}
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
            title={playingTrack ? `书房音乐：${playingTrack.title}` : "扬声器：书房音频"}
          >
            <WinVolumeGlyph size={14} muted={!playingTrack} />
          </button>

          <button
            type="button"
            className="win10-tray-ime-btn"
            onClick={() => setImeMode((m) => (m === "中" ? "ENG" : "中"))}
            title="切换输入法显示"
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
            className={`win10-tray-icon-btn ${actionCenterOpen ? "active" : ""}`}
            onClick={() => {
              const next = !actionCenterOpen;
              closeAllFlyouts();
              setActionCenterOpen(next);
            }}
            title="操作中心"
          >
            <WinActionCenterGlyph size={14} />
          </button>

          <button
            type="button"
            className="win10-tray-exit"
            onClick={onExitMonitor}
            title="离开电脑返回 3D 书房全景 (Esc)"
          >
            返回书房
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
