// @refresh reset
import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  BookRecord,
  BrowserTabSummary,
  DownloadedBookFile,
  DraftRecord,
  NotebookItemKind,
  NotebookRecord,
  StudyTvStateSnapshot,
} from "../../types/desktop";
import { IconChevronDown, IconClose, IconRefresh } from "../Icons";
import type { WeReadAuthRequest } from "../../lib/wereadAuth";
import {
  DEFAULT_DIORAMA_NEON_CONFIG,
  getCachedNeonDioramaPoster,
  isNeonDioramaAssetCacheWarm,
  NeonDioramaEngine,
  type DioramaCameraView,
  type DioramaHotspotId,
  type DioramaHoverInfo,
  type DioramaLoadState,
  type DioramaMusicTrackInfo,
  type DioramaNeonConfig,
  type DioramaPhotoFramesConfig,
  type DogScreenAnchor,
  type MonitorScreenRect,
} from "./neonDioramaScene";
import { MonitorWinDesktop } from "./MonitorWinDesktop";
import { PinboardStudioOverlay } from "./PinboardStudioOverlay";
import { SmartTvOverlay } from "./SmartTvOverlay";
import { VinylTurntableOverlay } from "./VinylTurntableOverlay";
import { useStudyMusic } from "./StudyMusicContext";
import {
  loadSavedPinboardItems,
  savePinboardItems,
  type PinboardItem,
} from "./pinboardModel";
import { playWindowToggleSfx } from "./studyAmbientAudio";
import {
  saveStudyRoomThemeId,
  STUDY_ROOM_THEMES,
} from "./studyThemes";
import { StudyBookcaseDrawer } from "./StudyBookcaseDrawer";
import { StudyRoomArrivalBanner, StudyRoomMapLoader } from "./StudyRoomMapTransition";

export interface NeonDioramaDesktopProps {
  theme: "light" | "dark";
  railOpen: boolean;
  dockVisible?: boolean;
  genieActive?: boolean;
  focusRequest?: { view: "laptop"; seq: number } | null;
  onConsumeFocusRequest?: () => void;
  books: BookRecord[];
  downloadFiles: DownloadedBookFile[];
  drafts: DraftRecord[];
  notebooks: NotebookRecord[];
  activeBrowserTab: BrowserTabSummary | null;
  onToggleTheme(nextOn: boolean, originEl?: HTMLElement | null): void;
  onReadLocalBook(file: DownloadedBookFile): void;
  onOpenNotesBook(bookId: string): void;
  onAskBook(title: string, author?: string): void;
  onOpenNotebook(notebookId: string): void;
  onCreateNotebook(input: { name: string; icon?: string; description?: string }): Promise<boolean>;
  onAddNotebookItem(
    notebookId: string,
    item: { itemKind: NotebookItemKind; itemRef: string; title: string; meta?: string },
  ): Promise<void>;
  onRemoveNotebookItem(notebookId: string, itemId: string): Promise<void>;
  onDeleteNotebook(notebookId: string): Promise<void>;
  onOpenDraftById(draftId: string): void;
  onOpenWebUrl(url: string): void;
  onAskNotebook(notebook: NotebookRecord): void;
  onOpenDiscover(): void;
  onOpenBrowser(): void;
  onOpenDrafts(): void;
  onOpenNotes(): void;
  onOpenAi(): void;
  onRefreshDownloads?: () => void;
  onBookMetadataChanged?: (previousPath: string, updatedPath: string, title: string) => void;
  onSendToChat?: (prompt: string, autoSend?: boolean) => void;
  onOpenSiteUrl?: (url: string) => void;
  onOpenRouterSettings?: () => void;
  onRequestWeReadAuth?: (req: WeReadAuthRequest) => void;
  onNotify?: (msg: string, tone?: "info" | "success" | "error") => void;
}

const NEON_CONFIG_STORAGE_KEY = "diandian.neonDioramaConfig.v1";
const PHOTO_FRAMES_STORAGE_KEY = "diandian.neonDioramaFrames.v1";

function loadSavedPhotoFrames(): DioramaPhotoFramesConfig {
  try {
    const raw = window.localStorage.getItem(PHOTO_FRAMES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<DioramaPhotoFramesConfig>;
    return {
      large: typeof parsed.large === "string" ? parsed.large : null,
      small: typeof parsed.small === "string" ? parsed.small : null,
      upper: typeof parsed.upper === "string" ? parsed.upper : null,
    };
  } catch {
    return {};
  }
}

/** Downscale an uploaded photo to <= 512px data URL so localStorage stays lightweight and fast. */
function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("不支持的图片格式"));
      img.onload = () => {
        const maxDim = 512;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const NEON_PRESETS: ReadonlyArray<{ id: string; label: string; config: DioramaNeonConfig }> = [
  {
    id: "diandian-blue",
    label: "点点云蓝",
    config: {
      boardColor: "#38bdf8",
      boardStrength: 1.15,
      pcColor: "#3b76f6",
      pcStrength: 1.25,
      deskColor: "#f59e0b",
      deskStrength: 1.15,
    },
  },
  {
    id: "cyber-cozy",
    label: "赛博暖夜",
    config: DEFAULT_DIORAMA_NEON_CONFIG,
  },
  {
    id: "sunset-amber",
    label: "落日琥珀",
    config: {
      boardColor: "#ff6b4a",
      boardStrength: 1.25,
      pcColor: "#f59e0b",
      pcStrength: 1.15,
      deskColor: "#ff8c42",
      deskStrength: 1.45,
    },
  },
  {
    id: "kyoto-cyan",
    label: "京都青岚",
    config: {
      boardColor: "#2dd4bf",
      boardStrength: 1.25,
      pcColor: "#38bdf8",
      pcStrength: 1.3,
      deskColor: "#818cf8",
      deskStrength: 1.35,
    },
  },
];

function loadSavedNeonConfig(): DioramaNeonConfig {
  try {
    const raw = window.localStorage.getItem(NEON_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DIORAMA_NEON_CONFIG };
    const parsed = JSON.parse(raw) as Partial<DioramaNeonConfig>;
    return {
      boardColor: typeof parsed.boardColor === "string" ? parsed.boardColor : DEFAULT_DIORAMA_NEON_CONFIG.boardColor,
      boardStrength:
        typeof parsed.boardStrength === "number" && Number.isFinite(parsed.boardStrength)
          ? Math.max(0, Math.min(3, parsed.boardStrength))
          : DEFAULT_DIORAMA_NEON_CONFIG.boardStrength,
      pcColor: typeof parsed.pcColor === "string" ? parsed.pcColor : DEFAULT_DIORAMA_NEON_CONFIG.pcColor,
      pcStrength:
        typeof parsed.pcStrength === "number" && Number.isFinite(parsed.pcStrength)
          ? Math.max(0, Math.min(3, parsed.pcStrength))
          : DEFAULT_DIORAMA_NEON_CONFIG.pcStrength,
      deskColor: typeof parsed.deskColor === "string" ? parsed.deskColor : DEFAULT_DIORAMA_NEON_CONFIG.deskColor,
      deskStrength:
        typeof parsed.deskStrength === "number" && Number.isFinite(parsed.deskStrength)
          ? Math.max(0, Math.min(3, parsed.deskStrength))
          : DEFAULT_DIORAMA_NEON_CONFIG.deskStrength,
    };
  } catch {
    return { ...DEFAULT_DIORAMA_NEON_CONFIG };
  }
}

export const NeonDioramaDesktop: React.FC<NeonDioramaDesktopProps> = ({
  theme,
  railOpen,
  dockVisible = false,
  genieActive = false,
  focusRequest = null,
  onConsumeFocusRequest,
  books,
  downloadFiles,
  drafts,
  notebooks,
  activeBrowserTab,
  onToggleTheme,
  onReadLocalBook,
  onOpenNotesBook,
  onAskBook,
  onOpenNotebook,
  onCreateNotebook,
  onAddNotebookItem,
  onRemoveNotebookItem,
  onDeleteNotebook,
  onOpenDraftById,
  onOpenWebUrl,
  onAskNotebook,
  onOpenDiscover,
  onOpenBrowser,
  onOpenDrafts,
  onOpenNotes,
  onOpenAi,
  onRefreshDownloads,
  onBookMetadataChanged,
  onSendToChat,
  onOpenSiteUrl,
  onOpenRouterSettings,
  onRequestWeReadAuth,
  onNotify,
}) => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const monitorOverlayRef = useRef<HTMLDivElement | null>(null);
  const laptopOverlayRef = useRef<HTMLDivElement | null>(null);
  const tvOverlayRef = useRef<HTMLDivElement | null>(null);
  const pinboardOverlayRef = useRef<HTMLDivElement | null>(null);
  const dogAnchorRef = useRef<HTMLDivElement | null>(null);
  const dogBubbleTimerRef = useRef<number | null>(null);
  const dogHeartSeqRef = useRef(0);
  const dogPetSeqRef = useRef(0);
  const dogWelcomeShownRef = useRef(false);
  const engineRef = useRef<NeonDioramaEngine | null>(null);
  const dayNightPillRef = useRef<HTMLButtonElement | null>(null);
  const consumedFocusSeqRef = useRef<number>(0);

  const {
    nowPlayingSnapshot: vinylNowPlaying,
    togglePlayPause: toggleVinylPlayPause,
    stopPlayback: stopVinylPlayback,
  } = useStudyMusic();

  const [neonConfig, setNeonConfig] = useState<DioramaNeonConfig>(loadSavedNeonConfig);
  const [photoFrames, setPhotoFrames] = useState<DioramaPhotoFramesConfig>(loadSavedPhotoFrames);
  const [pinboardItems, setPinboardItems] = useState<PinboardItem[]>(loadSavedPinboardItems);
  const [levaOpen, setLevaOpen] = useState(false);
  const [bookcaseOpen, setBookcaseOpen] = useState(false);
  const [playingTrack, setPlayingTrack] = useState<DioramaMusicTrackInfo | null>(null);
  const [hoverInfo, setHoverInfo] = useState<DioramaHoverInfo | null>(null);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [cameraView, setCameraView] = useState<DioramaCameraView>("overview");
  const [monitorHasOpened, setMonitorHasOpened] = useState(false);
  const [monitorOsVisible, setMonitorOsVisible] = useState(false);
  const [laptopHasOpened, setLaptopHasOpened] = useState(false);
  const [laptopOsVisible, setLaptopOsVisible] = useState(false);
  const [tvOsVisible, setTvOsVisible] = useState(false);
  const [pinboardOsVisible, setPinboardOsVisible] = useState(false);
  const [tvState, setTvState] = useState<StudyTvStateSnapshot | null>(null);
  const [dogAnchorVisible, setDogAnchorVisible] = useState(false);
  const [dogBubble, setDogBubble] = useState<{ text: string; showAiAction?: boolean } | null>(null);
  const [dogHearts, setDogHearts] = useState<Array<{ id: number; dx: number; delay: number }>>([]);

  useEffect(() => {
    let alive = true;
    const tvApi = window.diandian?.tv;
    if (!tvApi) return undefined;
    void tvApi.getState().then((snap) => {
      if (alive) setTvState(snap);
    }).catch(() => undefined);
    const off = tvApi.onStateChanged((snap) => {
      if (alive) setTvState(snap);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  useEffect(() => {
    if (cameraView === "monitor" && !monitorHasOpened) {
      setMonitorHasOpened(true);
    }
    if (cameraView === "laptop" && !laptopHasOpened) {
      setLaptopHasOpened(true);
    }
  }, [cameraView, laptopHasOpened, monitorHasOpened]);

  const warmStart = isNeonDioramaAssetCacheWarm();
  const [loadState, setLoadState] = useState<DioramaLoadState>("loading");
  const [entryDestination] = useState<"overview" | "laptop">(() =>
    focusRequest?.view === "laptop" ? "laptop" : "overview",
  );
  const [loadProgress, setLoadProgress] = useState<number>(warmStart ? 92 : 14);
  const [loadStageText, setLoadStageText] = useState<string>("正在推开书房木门…");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaderMounted, setLoaderMounted] = useState<boolean>(() => !warmStart);
  const [loaderExiting, setLoaderExiting] = useState<boolean>(false);
  const [retrySeq, setRetrySeq] = useState<number>(0);
  // Strictly defer synchronous WebGLRenderer + shader/texture upload until any active Genie warp completes!
  const [webglReadyToBoot, setWebglReadyToBoot] = useState(() => !genieActive);
  const [warmPosterUrl] = useState<string | null>(() => getCachedNeonDioramaPoster(theme === "dark"));
  const [now, setNow] = useState(() => new Date());

  // Gracefully dissolve the game-map loading screen once WebGL finishes mounting
  useEffect(() => {
    if (loadState === "ready") {
      setLoadProgress(100);
      setLoaderExiting(true);
      const t = window.setTimeout(() => setLoaderMounted(false), warmStart ? 120 : 340);
      return () => window.clearTimeout(t);
    }
    if (!warmStart || loadState === "error") {
      setLoaderMounted(true);
      setLoaderExiting(false);
    }
    return undefined;
  }, [loadState, warmStart]);

  // Sync live 3D laptop vinyl screen both on playback changes and right after WebGL finishes booting
  useEffect(() => {
    engineRef.current?.updateVinylScreen({
      title: vinylNowPlaying.track?.title,
      artist: vinylNowPlaying.track?.artist,
      sourceLabel: vinylNowPlaying.sourceLabel,
      playing: vinylNowPlaying.playing,
    });
  }, [vinylNowPlaying, loadState]);

  // Sync live 3D TV screen mesh with captured Smart TV video frame / active show title
  useEffect(() => {
    engineRef.current?.updateTvScreen({
      active: Boolean(tvState?.active),
      title: tvState?.title,
      previewDataUrl: tvState?.previewDataUrl ?? null,
    });
  }, [tvState?.active, tvState?.title, tvState?.previewDataUrl, loadState]);

  // Smoothly focus the 3D laptop vinyl deck when user explicitly jumps back from the floating mini-vinyl or sidebar
  useEffect(() => {
    if (!focusRequest || loadState !== "ready") return;
    if (consumedFocusSeqRef.current === focusRequest.seq) return;
    consumedFocusSeqRef.current = focusRequest.seq;
    setBookcaseOpen(false);
    engineRef.current?.focusView(focusRequest.view);
    onConsumeFocusRequest?.();
  }, [focusRequest, loadState, onConsumeFocusRequest]);

  // Defer synchronous WebGLRenderer creation until any active Genie minimize warp finishes
  // so the 560ms Genie animation stays locked at 60fps with zero main-thread hitch.
  useEffect(() => {
    if (!genieActive && !webglReadyToBoot) {
      setWebglReadyToBoot(true);
    }
  }, [genieActive, webglReadyToBoot]);

  const isNight = theme === "dark";

  const recentBookTitle = useMemo(() => {
    const firstDownload = downloadFiles[0]?.fileName.replace(/\.(epub|pdf|mobi|azw3|txt)$/i, "").trim();
    return firstDownload || books[0]?.title?.trim() || undefined;
  }, [books, downloadFiles]);

  const draftTitles = useMemo(
    () => drafts.slice(0, 3).map((d) => d.title.trim()).filter(Boolean),
    [drafts],
  );

  const uniqueBookCount = Math.max(books.length, downloadFiles.length);

  // Latest callbacks ref so WebGL engine never re-mounts when parent props change
  const handlersRef = useRef({
    onToggleTheme,
    onOpenBrowser,
    onOpenDrafts,
    onOpenNotes,
    onOpenDiscover,
    onOpenAi,
    isNight,
    recentBookTitle,
    vinylPlaying: vinylNowPlaying.playing,
    vinylTitle: vinylNowPlaying.track?.title,
    tvActive: Boolean(tvState?.active),
  });
  handlersRef.current = {
    onToggleTheme,
    onOpenBrowser,
    onOpenDrafts,
    onOpenNotes,
    onOpenDiscover,
    onOpenAi,
    isNight,
    recentBookTitle,
    vinylPlaying: vinylNowPlaying.playing,
    vinylTitle: vinylNowPlaying.track?.title,
    tvActive: Boolean(tvState?.active),
  };

  const showDogBubble = (text: string, showAiAction: boolean, durationMs = 5400) => {
    if (dogBubbleTimerRef.current !== null) {
      window.clearTimeout(dogBubbleTimerRef.current);
    }
    setDogBubble({ text, showAiAction });
    dogBubbleTimerRef.current = window.setTimeout(() => {
      dogBubbleTimerRef.current = null;
      setDogBubble(null);
    }, durationMs);
  };

  const spawnDogHearts = () => {
    const base = ++dogHeartSeqRef.current * 10;
    const batch = [
      { id: base + 1, dx: -16, delay: 0 },
      { id: base + 2, dx: 2, delay: 110 },
      { id: base + 3, dx: 18, delay: 220 },
    ];
    setDogHearts((prev) => [...prev, ...batch]);
    window.setTimeout(() => {
      const ids = new Set(batch.map((item) => item.id));
      setDogHearts((prev) => prev.filter((item) => !ids.has(item.id)));
    }, 1350);
  };

  useEffect(() => {
    return () => {
      if (dogBubbleTimerRef.current !== null) {
        window.clearTimeout(dogBubbleTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (cameraView !== "overview" || bookcaseOpen) {
      setDogBubble(null);
    }
  }, [bookcaseOpen, cameraView]);

  useEffect(() => {
    if (loadState !== "ready" || entryDestination !== "overview" || dogWelcomeShownRef.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      if (dogWelcomeShownRef.current) return;
      dogWelcomeShownRef.current = true;
      showDogBubble("汪！我来书房陪你啦，点空地板可以叫我跑过去～", true, 4600);
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [entryDestination, loadState]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(NEON_CONFIG_STORAGE_KEY, JSON.stringify(neonConfig));
    } catch {
      // Ignore storage errors
    }
    engineRef.current?.setNeonConfig(neonConfig);
  }, [neonConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PHOTO_FRAMES_STORAGE_KEY, JSON.stringify(photoFrames));
    } catch {
      // Ignore storage quota errors
    }
    engineRef.current?.setCustomPhotoFrames(photoFrames);
  }, [photoFrames]);

  useEffect(() => {
    savePinboardItems(pinboardItems);
    engineRef.current?.setPinboardItems(pinboardItems);
  }, [pinboardItems]);

  const handleUploadFramePhoto = (slot: keyof DioramaPhotoFramesConfig, file: File | undefined) => {
    if (!file) return;
    void compressImageFileToDataUrl(file)
      .then((dataUrl) => {
        setPhotoFrames((prev) => ({ ...prev, [slot]: dataUrl }));
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    engineRef.current?.setNightMode(isNight);
  }, [isNight]);

  useEffect(() => {
    engineRef.current?.updateLiveContent({
      recentBookTitle,
      bookCount: uniqueBookCount,
      draftTitles,
      soundLabel: vinylNowPlaying.sourceLabel,
      soundPlaying: vinylNowPlaying.playing,
    });
  }, [recentBookTitle, uniqueBookCount, draftTitles, vinylNowPlaying.playing, vinylNowPlaying.sourceLabel]);

  // Mount Three.js 3D isometric diorama once (after any incoming Genie minimize finishes)
  useEffect(() => {
    if (!webglReadyToBoot) return;
    const host = canvasHostRef.current;
    if (!host) return;

    const handleHotspot = (id: DioramaHotspotId) => {
      const h = handlersRef.current;
      if (id === "bookshelf") {
        setBookcaseOpen(true);
      } else if (id === "monitor") {
        h.onOpenBrowser();
      } else if (id === "laptop") {
        engineRef.current?.focusView("laptop");
      } else if (id === "pinboard") {
        h.onOpenDrafts();
      } else if (id === "window" || id === "themeSwitch") {
        playWindowToggleSfx(!h.isNight);
        h.onToggleTheme(h.isNight, dayNightPillRef.current);
      } else if (id === "ai") {
        h.onOpenAi();
      } else if (id === "tv") {
        h.onOpenDiscover();
      }
    };

    const engine = new NeonDioramaEngine(
      host,
      isNight,
      neonConfig,
      {
        recentBookTitle,
        bookCount: uniqueBookCount,
        draftTitles,
        soundLabel: vinylNowPlaying.sourceLabel,
        soundPlaying: vinylNowPlaying.playing,
      },
      {
        onHoverChange: setHoverInfo,
        onHotspotClick: handleHotspot,
        onCameraViewChange: (nextView) => {
          setCameraView(nextView);
        },
        onZoomChange: setZoomPercent,
        onMusicTrackChange: (track) => {
          setPlayingTrack(track);
        },
        onMonitorScreenRect: (rect: MonitorScreenRect | null) => {
          const el = monitorOverlayRef.current;
          if (el && rect) {
            el.style.left = `${rect.left}px`;
            el.style.top = `${rect.top}px`;
            el.style.width = `${rect.width}px`;
            el.style.height = `${rect.height}px`;
          }
          setMonitorOsVisible((prev) => {
            const next = Boolean(rect?.visible);
            return prev === next ? prev : next;
          });
        },
        onLaptopScreenRect: (rect: MonitorScreenRect | null) => {
          const el = laptopOverlayRef.current;
          if (el && rect) {
            el.style.left = `${rect.left}px`;
            el.style.top = `${rect.top}px`;
            el.style.width = `${rect.width}px`;
            el.style.height = `${rect.height}px`;
          }
          setLaptopOsVisible((prev) => {
            const next = Boolean(rect?.visible);
            return prev === next ? prev : next;
          });
        },
        onTvScreenRect: (rect: MonitorScreenRect | null) => {
          const el = tvOverlayRef.current;
          if (el && rect) {
            el.style.left = `${rect.left}px`;
            el.style.top = `${rect.top}px`;
            el.style.width = `${rect.width}px`;
            el.style.height = `${rect.height}px`;
          }
          setTvOsVisible((prev) => {
            const next = Boolean(rect?.visible);
            return prev === next ? prev : next;
          });
        },
        onPinboardScreenRect: (rect: MonitorScreenRect | null) => {
          const el = pinboardOverlayRef.current;
          if (el && rect) {
            el.style.left = `${rect.left}px`;
            el.style.top = `${rect.top}px`;
            el.style.width = `${rect.width}px`;
            el.style.height = `${rect.height}px`;
          }
          setPinboardOsVisible((prev) => {
            const next = Boolean(rect?.visible);
            return prev === next ? prev : next;
          });
        },
        onDogScreenAnchor: (anchor: DogScreenAnchor | null) => {
          const el = dogAnchorRef.current;
          if (el && anchor) {
            const clampedX = Math.max(116, Math.min(window.innerWidth - 116, anchor.x));
            const clampedY = Math.max(88, Math.min(window.innerHeight - 64, anchor.y));
            el.style.left = `${clampedX}px`;
            el.style.top = `${clampedY}px`;
          }
          setDogAnchorVisible((prev) => {
            const next = Boolean(anchor?.visible);
            return prev === next ? prev : next;
          });
        },
        onDogPetted: () => {
          spawnDogHearts();
          const h = handlersRef.current;
          const seq = ++dogPetSeqRef.current;
          let line: string;
          if (h.vinylPlaying && h.vinylTitle && seq % 2 === 1) {
            const shortTitle = h.vinylTitle.length > 14 ? `${h.vinylTitle.slice(0, 14)}…` : h.vinylTitle;
            line = `《${shortTitle}》好好听，我跟着节拍摇尾巴～`;
          } else if (h.tvActive && seq % 2 === 1) {
            line = "客厅大屏在放节目呢，我也凑过来一起看！";
          } else {
            const lines = [
              h.recentBookTitle
                ? `汪！今天想继续翻《${h.recentBookTitle.slice(0, 14)}${h.recentBookTitle.length > 14 ? "…" : ""}》吗？`
                : "汪！今天想读哪本书？我可以一直陪着你～",
              "摸摸头～点书房空地板我就会哒哒哒跑过去！",
              h.isNight
                ? "夜深啦，喝口热茶，我在这儿陪你守着书桌～"
                : "阳光照在木地板上暖洋洋的，读两页书刚刚好～",
              "有读书灵感随时叫我，点这里就能和点点聊书！",
            ];
            line = lines[seq % lines.length]!;
          }
          showDogBubble(line, true, 5600);
        },
        onDogSummoned: () => {
          showDogBubble("哒哒哒，来啦～", false, 2000);
        },
        onLoadStateChange: (nextState, errMsg) => {
          setLoadState(nextState);
          setLoadError(errMsg ?? null);
        },
        onLoadProgress: (pct, stage) => {
          setLoadProgress(pct);
          setLoadStageText(stage);
        },
      },
      photoFrames,
      pinboardItems,
    );
    engineRef.current = engine;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") {
        engine.returnToOverview();
        return;
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key.toLowerCase() === "r") {
          engine.resetCamera();
          return;
        }
        if (e.key === "+" || e.key === "=") {
          e.preventDefault();
          engine.zoomBy(1.22);
          return;
        }
        if (e.key === "-" || e.key === "_") {
          e.preventDefault();
          engine.zoomBy(1 / 1.22);
          return;
        }
        if (e.key === "0") {
          e.preventDefault();
          engine.resetZoom();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      engine.dispose();
      engineRef.current = null;
    };
    // Remount WebGL scene whenever NeonDioramaEngine hot-reloads in dev so backdrop/camera edits apply live.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [NeonDioramaEngine, webglReadyToBoot, retrySeq]);

  const clockLine = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const dateLine = `${now.getMonth() + 1}月${now.getDate()}日 ${weekdays[now.getDay()] ?? ""}`;

  return (
    <div
      className={`neon-diorama-desktop ${isNight ? "is-night" : "is-day"} ${railOpen ? "rail-open" : "rail-collapsed"}`}
    >
      {/* Frameless macOS window drag bar */}
      <div className="study-wall-dragbar" aria-hidden="true" />

      {/* Full-viewport interactive Three.js 3D Isometric Room Canvas (backdrop spotlight rendered inside WebGL) */}
      <div ref={canvasHostRef} className="neon-diorama-canvas-host" />

      {/* Crisp cached room snapshot displayed behind the 60fps Genie minimize warp & fades seamlessly when live WebGL is ready */}
      {warmPosterUrl && (
        <img
          src={warmPosterUrl}
          alt=""
          aria-hidden="true"
          className={`neon-diorama-warm-poster ${loadState === "ready" ? "is-hidden" : ""}`}
        />
      )}

      {/* Pixel-locked Built-in Windows 10 Desktop OS appearing seamlessly inside the 3D monitor bezel */}
      <div
        ref={monitorOverlayRef}
        className={`neon-monitor-os-frame ${monitorOsVisible && !bookcaseOpen ? "is-visible" : ""}`}
        aria-hidden={!monitorOsVisible || bookcaseOpen}
      >
        {monitorHasOpened && (
          <MonitorWinDesktop
            osVisible={cameraView === "monitor" && monitorOsVisible && !bookcaseOpen}
            books={books}
            downloadFiles={downloadFiles}
            drafts={drafts}
            notebooks={notebooks}
            recentBookTitle={recentBookTitle}
            isNight={isNight}
            playingTrack={playingTrack}
            onExitMonitor={() => engineRef.current?.returnToOverview()}
            onToggleTheme={() => {
              playWindowToggleSfx(isNight);
              onToggleTheme(isNight, dayNightPillRef.current);
            }}
            onStopMusic={() => {
              stopVinylPlayback();
              engineRef.current?.stopMusic();
            }}
            onFocusLaptop={() => engineRef.current?.focusView("laptop")}
            onOpenBookcase={() => setBookcaseOpen(true)}
            onOpenBrowser={onOpenBrowser}
            onOpenNotes={onOpenNotes}
            onOpenNotesBook={onOpenNotesBook}
            onOpenDrafts={onOpenDrafts}
            onOpenDraftById={onOpenDraftById}
            onReadLocalBook={onReadLocalBook}
            onOpenDiscover={onOpenDiscover}
            onOpenAi={onOpenAi}
          />
        )}
      </div>

      {/* Pixel-locked Interactive Vinyl Turntable Music Box inside the 3D Laptop Bezel */}
      <div
        ref={laptopOverlayRef}
        className={`neon-laptop-os-frame ${laptopOsVisible && !bookcaseOpen ? "is-visible" : ""}`}
        aria-hidden={!laptopOsVisible || bookcaseOpen}
      >
        {laptopHasOpened && (
          <VinylTurntableOverlay
            visible={cameraView === "laptop" && laptopOsVisible && !bookcaseOpen}
            onExit={() => engineRef.current?.returnToOverview()}
          />
        )}
      </div>

      {/* Pixel-locked Interactive Smart TV (Live Web Video + Custom Channels) inside 3D TV bezel */}
      <div
        ref={tvOverlayRef}
        className={`neon-tv-os-frame ${tvOsVisible && !bookcaseOpen ? "is-visible" : ""}`}
        aria-hidden={!tvOsVisible || bookcaseOpen}
      >
        {cameraView === "tv" && (
          <SmartTvOverlay
            visible={cameraView === "tv" && tvOsVisible && !bookcaseOpen}
            dockVisible={dockVisible}
            tvState={tvState}
            onExit={() => engineRef.current?.returnToOverview()}
            onNotify={(msg, tone) => onNotify?.(msg, tone)}
          />
        )}
      </div>

      {/* Pixel-locked Interactive Pinboard Studio directly inside the 3D wooden wall frame */}
      <div
        ref={pinboardOverlayRef}
        className={`neon-pinboard-os-frame ${pinboardOsVisible && !bookcaseOpen ? "is-visible" : ""}`}
        aria-hidden={!pinboardOsVisible || bookcaseOpen}
      >
        {cameraView === "pinboard" && (
          <PinboardStudioOverlay
            items={pinboardItems}
            books={books}
            onChangeItems={setPinboardItems}
            onExit={() => engineRef.current?.returnToOverview()}
            onNotify={onNotify}
          />
        )}
      </div>

      {webglReadyToBoot && loaderMounted && (
        <StudyRoomMapLoader
          theme={theme}
          progress={loadProgress}
          stageText={loadStageText}
          destination={entryDestination}
          bookCount={uniqueBookCount}
          draftCount={drafts.length}
          notebookCount={notebooks.length}
          recentBookTitle={recentBookTitle}
          exiting={loaderExiting}
          errorMessage={loadState === "error" ? loadError || "未知错误" : null}
          onRetry={() => {
            setLoadState("loading");
            setLoadError(null);
            setLoadProgress(14);
            setLoadStageText("正在重新推开书房木门…");
            setRetrySeq((s) => s + 1);
          }}
        />
      )}

      {/* Non-blocking RPG Area Arrival Banner right after the 3D Study Room reveals itself */}
      <StudyRoomArrivalBanner
        visible={loadState === "ready"}
        theme={theme}
        destination={entryDestination}
        bookCount={uniqueBookCount}
        playingTitle={vinylNowPlaying.playing ? vinylNowPlaying.track?.title : undefined}
      />

      {/* Minimal Top-Left Dark Glass HUD */}
      <div className="neon-hud-topleft">
        <div className="neon-hud-clock" aria-label={`当前时间 ${clockLine}`}>
          <span className="neon-hud-clock-time">{clockLine}</span>
          <span className="neon-hud-clock-date">{dateLine}</span>
        </div>

        <button
          ref={dayNightPillRef}
          type="button"
          className={`neon-hud-chip neon-hud-daynight ${isNight ? "is-night" : "is-day"}`}
          onClick={() => {
            playWindowToggleSfx(isNight);
            onToggleTheme(isNight, dayNightPillRef.current);
          }}
          aria-pressed={isNight}
          title={isNight ? "切换晴蓝白昼光影" : "切换午夜静夜光影"}
        >
          <span className="neon-hud-daynight-dot" aria-hidden="true" />
          <span>{isNight ? "静夜书房" : "晴蓝白昼"}</span>
        </button>

        <button
          type="button"
          className="neon-hud-chip"
          onClick={() => engineRef.current?.resetCamera()}
          title="重置 3D 视角（也可双击空白处或按 R）"
        >
          <IconRefresh size={11} />
          <span>{cameraView === "overview" ? "重置视角" : "返回全景"}</span>
        </button>

        {(vinylNowPlaying.track || playingTrack) && (
          <div className="neon-hud-nowplaying" role="status" aria-live="polite">
            <button
              type="button"
              className="neon-hud-nowplaying-main"
              onClick={() => engineRef.current?.focusView("laptop")}
              title={
                vinylNowPlaying.track
                  ? `${vinylNowPlaying.playing ? "正在播放" : "已暂停"}：${vinylNowPlaying.track.title} - ${vinylNowPlaying.track.artist}（点击打开黑胶台）`
                  : `正在播放：${playingTrack?.title} - ${playingTrack?.artist}（点击拉近笔记本）`
              }
            >
              <span className={`study-sound-eq ${vinylNowPlaying.track && !vinylNowPlaying.playing ? "is-paused" : ""}`} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="neon-hud-nowplaying-title">
                {vinylNowPlaying.track ? vinylNowPlaying.track.title : playingTrack?.title}
              </span>
            </button>
            <button
              type="button"
              className="neon-hud-nowplaying-stop"
              onClick={() => {
                if (vinylNowPlaying.track) {
                  toggleVinylPlayPause();
                } else {
                  engineRef.current?.stopMusic();
                }
              }}
              aria-label={vinylNowPlaying.playing ? "暂停音乐" : "继续播放"}
              title={vinylNowPlaying.playing ? "暂停音乐" : "继续播放"}
            >
              {vinylNowPlaying.track ? (vinylNowPlaying.playing ? "❚❚" : "▶") : <IconClose size={11} />}
            </button>
          </div>
        )}

        <span className="neon-hud-hint">
          {cameraView === "overview"
            ? "左键旋转 · 捏合/滚轮缩放（跟随鼠标）· 右键平移 · 点击屏幕拉近查看"
            : cameraView === "monitor"
              ? "已进入点点 Win10 书房桌面 · 点击屏幕外侧或按 Esc 退回 3D 全景"
              : cameraView === "tv"
                ? "已进入点点智能电视 · 可直接看精选视频或固定自选视频网址 · 按 Esc 返回全景"
                : cameraView === "pinboard"
                  ? "已进入灵感照片墙 · 可上传拍立得、贴照片、导入书架划线并自由拖拽排版 · 按 Esc 返回全景"
                  : cameraView === "laptop"
                  ? "已进入点点黑胶音乐台 · 支持书房精选、本地无损导入与网易云歌单 · 按 Esc 返回全景"
                  : "滚轮微调远近 · 再次点击屏幕进入功能 · 点击空白处或按 Esc 返回全景"}
        </span>
      </div>

      {/* Top-Right Collapsible Leva-Inspired RGB Lighting Controller */}
      <div className={`neon-leva-shell ${levaOpen ? "is-open" : ""}`}>
        <button
          type="button"
          className="neon-leva-bar"
          onClick={() => setLevaOpen((v) => !v)}
          aria-expanded={levaOpen}
          title="展开 / 收起霓虹氛围灯光调色面板"
        >
          <IconChevronDown size={12} className={`neon-leva-caret ${levaOpen ? "open" : ""}`} />
          <span className="neon-leva-dots" aria-hidden="true">⋮⋮</span>
          <span className="neon-leva-title">灯光与相框</span>
        </button>

        {levaOpen && (
          <div className="neon-leva-body" role="region" aria-label="书房霓虹灯光控制">
            <div className="neon-leva-presets">
              {NEON_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="neon-leva-preset-btn"
                  onClick={() => setNeonConfig({ ...preset.config })}
                >
                  <span
                    className="neon-leva-preset-dot"
                    style={{
                      background: `linear-gradient(135deg, ${preset.config.boardColor}, ${preset.config.pcColor})`,
                    }}
                  />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>

            <div className="neon-leva-rows">
              <div className="neon-leva-row">
                <span className="neon-leva-label">灵感板灯带</span>
                <label className="neon-leva-color-wrap">
                  <input
                    type="color"
                    value={neonConfig.boardColor}
                    onChange={(e) => setNeonConfig((prev) => ({ ...prev, boardColor: e.target.value }))}
                  />
                  <span className="neon-leva-hex">{neonConfig.boardColor.toUpperCase()}</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.05}
                  value={neonConfig.boardStrength}
                  onChange={(e) =>
                    setNeonConfig((prev) => ({ ...prev, boardStrength: Number(e.target.value) }))
                  }
                  className="neon-leva-slider"
                  aria-label="灵感板灯带亮度"
                />
              </div>

              <div className="neon-leva-row">
                <span className="neon-leva-label">屏幕背光</span>
                <label className="neon-leva-color-wrap">
                  <input
                    type="color"
                    value={neonConfig.pcColor}
                    onChange={(e) => setNeonConfig((prev) => ({ ...prev, pcColor: e.target.value }))}
                  />
                  <span className="neon-leva-hex">{neonConfig.pcColor.toUpperCase()}</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.05}
                  value={neonConfig.pcStrength}
                  onChange={(e) =>
                    setNeonConfig((prev) => ({ ...prev, pcStrength: Number(e.target.value) }))
                  }
                  className="neon-leva-slider"
                  aria-label="屏幕背光亮度"
                />
              </div>

              <div className="neon-leva-row">
                <span className="neon-leva-label">书桌灯带</span>
                <label className="neon-leva-color-wrap">
                  <input
                    type="color"
                    value={neonConfig.deskColor}
                    onChange={(e) => setNeonConfig((prev) => ({ ...prev, deskColor: e.target.value }))}
                  />
                  <span className="neon-leva-hex">{neonConfig.deskColor.toUpperCase()}</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={3}
                  step={0.05}
                  value={neonConfig.deskStrength}
                  onChange={(e) =>
                    setNeonConfig((prev) => ({ ...prev, deskStrength: Number(e.target.value) }))
                  }
                  className="neon-leva-slider"
                  aria-label="书桌灯带亮度"
                />
              </div>
            </div>

            <div className="neon-leva-frames">
              <div className="neon-leva-frames-head">
                <span>书架相框照片</span>
                {(photoFrames.large || photoFrames.small || photoFrames.upper) && (
                  <button
                    type="button"
                    className="neon-leva-reset"
                    onClick={() => setPhotoFrames({})}
                  >
                    恢复默认插画
                  </button>
                )}
              </div>
              <div className="neon-leva-frame-slots">
                {(
                  [
                    { key: "large", label: "大相框" },
                    { key: "small", label: "小相框" },
                    { key: "upper", label: "高处相框" },
                  ] as const
                ).map((slot) => (
                  <label key={slot.key} className="neon-leva-frame-btn">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        handleUploadFramePhoto(slot.key, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <span>{photoFrames[slot.key] ? `${slot.label} ✓` : `换${slot.label}`}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="neon-leva-frames">
              <div className="neon-leva-frames-head">
                <span>切换内置书房主题</span>
              </div>
              <div className="neon-leva-theme-slots">
                {STUDY_ROOM_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`neon-leva-frame-btn ${t.id === "neon-diorama" ? "is-active" : ""}`}
                    disabled={t.id === "neon-diorama"}
                    onClick={() => {
                      saveStudyRoomThemeId(t.id);
                      onNotify?.(`已切换书房主题为「${t.name}」`, "success");
                    }}
                  >
                    <span>{t.id === "neon-diorama" ? `${t.name} ✓` : t.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="neon-leva-footer">
              <button
                type="button"
                className="neon-leva-reset"
                onClick={() => setNeonConfig({ ...DEFAULT_DIORAMA_NEON_CONFIG })}
              >
                恢复默认赛博配色
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 60fps Projected Companion Overlay for the 3D Golden Retriever living on the wooden floor */}
      <div
        ref={dogAnchorRef}
        className={`neon-dog-anchor ${dogAnchorVisible && cameraView === "overview" && !bookcaseOpen ? "is-visible" : ""}`}
        aria-live="polite"
      >
        {dogHearts.length > 0 && (
          <div className="neon-dog-hearts" aria-hidden="true">
            {dogHearts.map((heart) => (
              <span
                key={heart.id}
                className="neon-dog-heart"
                style={{
                  left: `${heart.dx}px`,
                  animationDelay: `${heart.delay}ms`,
                }}
              >
                ♥
              </span>
            ))}
          </div>
        )}

        {dogBubble && (
          <div className="neon-dog-bubble" role="status">
            <span className="neon-dog-bubble-text">{dogBubble.text}</span>
            {dogBubble.showAiAction && (
              <button
                type="button"
                className="neon-dog-chat-btn"
                onClick={() => {
                  setDogBubble(null);
                  onOpenAi();
                }}
              >
                和点点聊书
              </button>
            )}
          </div>
        )}
      </div>

      {/* Floating Cursor Tooltip when hovering 3D interactive furniture */}
      {hoverInfo &&
        !bookcaseOpen &&
        !(hoverInfo.id === "dog" && dogBubble !== null) &&
        !(cameraView === "monitor" && monitorOsVisible) &&
        !(cameraView === "laptop" && laptopOsVisible) &&
        !(cameraView === "tv" && tvOsVisible) &&
        !(cameraView === "pinboard" && pinboardOsVisible) && (
        <div
          className="neon-hover-pill"
          style={{
            left: `${Math.max(120, Math.min(window.innerWidth - 140, hoverInfo.x))}px`,
            top: `${Math.max(58, hoverInfo.y - 18)}px`,
          }}
        >
          <strong>{hoverInfo.label}</strong>
          <span>{hoverInfo.sub}</span>
        </div>
      )}

      {/* Contextual Floating Bar when smoothly focused right in front of a 3D station */}
      {cameraView !== "overview" &&
        cameraView !== "monitor" &&
        cameraView !== "laptop" &&
        cameraView !== "tv" &&
        cameraView !== "pinboard" &&
        !bookcaseOpen && (
        <div
          className="neon-focus-bar"
          role="region"
          aria-label="当前特写视角操作"
        >
          <button
            type="button"
            className="neon-focus-btn ghost"
            onClick={() => engineRef.current?.returnToOverview()}
          >
            ← 返回书房全景
          </button>

          {cameraView === "ai" && (
            <button
              type="button"
              className="neon-focus-btn primary"
              onClick={onOpenAi}
            >
              打开「问点点」AI
            </button>
          )}
        </div>
      )}

      {/* Non-blocking subtle hint caption leaving the real 3D floating switch orb unobstructed */}
      {cameraView === "overview" && (
        <div className="neon-bottom-whisper" aria-hidden="true">
          <span>双指捏合 / 滚轮缩放 · 右键平移 · 点空地板招呼小金毛 · 双击或按 R 重置</span>
        </div>
      )}

      {/* Sleek Bottom-Right Glass Zoom Pill */}
      {cameraView === "overview" && !bookcaseOpen && (
        <div className="neon-zoom-pill" role="group" aria-label="书房视角缩放">
          <button
            type="button"
            className="neon-zoom-btn"
            disabled={zoomPercent <= 72}
            onClick={() => engineRef.current?.zoomBy(1 / 1.22)}
            aria-label="缩小书房视角"
            title="缩小视角 (-)"
          >
            −
          </button>
          <button
            type="button"
            className={`neon-zoom-readout ${zoomPercent !== 100 ? "is-modified" : ""}`}
            onClick={() => engineRef.current?.resetZoom()}
            title="点击恢复 100% 默认比例 (0)"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            className="neon-zoom-btn"
            disabled={zoomPercent >= 280}
            onClick={() => engineRef.current?.zoomBy(1.22)}
            aria-label="放大书房视角"
            title="放大视角 (+)"
          >
            +
          </button>
        </div>
      )}

      {/* Shared 60fps 3D White-Oak Bookcase Drawer (launched by clicking floating wall shelves) */}
      <StudyBookcaseDrawer
        open={bookcaseOpen}
        theme={theme}
        books={books}
        downloadFiles={downloadFiles}
        drafts={drafts}
        notebooks={notebooks}
        activeBrowserTab={activeBrowserTab}
        onClose={() => setBookcaseOpen(false)}
        onReadLocalBook={onReadLocalBook}
        onOpenNotesBook={onOpenNotesBook}
        onAskBook={onAskBook}
        onOpenNotebook={onOpenNotebook}
        onCreateNotebook={onCreateNotebook}
        onAddNotebookItem={onAddNotebookItem}
        onRemoveNotebookItem={onRemoveNotebookItem}
        onDeleteNotebook={onDeleteNotebook}
        onOpenDraftById={onOpenDraftById}
        onOpenWebUrl={onOpenWebUrl}
        onAskNotebook={onAskNotebook}
        onOpenDiscover={onOpenDiscover}
        onOpenBrowser={onOpenBrowser}
        onOpenAi={onOpenAi}
      />
    </div>
  );
};
