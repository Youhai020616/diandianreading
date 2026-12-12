import { RoomStoreButton } from "../roomMarket/RoomStoreButton";
// @refresh reset
import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  BookRecord,
  BrowserTabSummary,
  CompanionArcadeAppRecord,
  CompanionArcadeMount,
  CompanionBoardGameDifficulty,
  CompanionBoardGameType,
  CompanionEmbodiedAction,
  CompanionGameStatsRecord,
  CompanionMemoryRecord,
  CompanionMessageRecord,
  CompanionModelOverride,
  CompanionModelOverrideInput,
  CompanionPersonaInfo,
  CompanionRoomContext,
  CompanionStreamEvent,
  DownloadedBookFile,
  DraftRecord,
  NotebookItemKind,
  NotebookRecord,
  StudyTvStateSnapshot,
} from "../../types/desktop";
import { ArcadeCabinetView } from "./companion/ArcadeCabinetView";
import {
  BoardGameOverlay,
  type BoardGameLiveSummary,
  type BoardGameReaction,
} from "./companion/BoardGameOverlay";
import {
  CompanionChatHud,
  type CompanionToolBanner,
} from "./companion/CompanionChatHud";
import type { ArcadeGameEventKind } from "./companion/arcadeSandboxProtocol";
import { IconChevronDown, IconClose, IconRefresh } from "../Icons";
import type { WeReadAuthRequest } from "../../lib/wereadAuth";
import {
  DEFAULT_DIORAMA_NEON_CONFIG,
  getCachedNeonDioramaPoster,
  isNeonDioramaAssetCacheWarm,
  NeonDioramaEngine,
  type AvatarLoadStatus,
  type AvatarRuntimeState,
  type AvatarScreenAnchor,
  type DioramaCameraView,
  type DioramaHotspotId,
  type DioramaHoverInfo,
  type DioramaLoadState,
  type DioramaMusicTrackInfo,
  type DioramaNeonConfig,
  type DioramaPhotoFramesConfig,
  type DogScreenAnchor,
  type LibraryPortalPhase,
  type MonitorScreenRect,
  type NearbyInteractHint,
  type StudyRoomSpotId,
} from "./neonDioramaScene";
import { STUDY_ROOM_SPOTS } from "./studyRoomSpots";
import {
  buildAvatarGreeting,
  clearCustomVrmBinary,
  getStudyAvatarPreset,
  loadSavedStudyAvatarConfig,
  MAX_CUSTOM_VRM_BYTES,
  resolveActiveAvatarPose,
  saveCustomVrmBinary,
  saveStudyAvatarConfig,
  STUDY_AVATAR_POSE_OPTIONS,
  STUDY_AVATAR_PRESETS,
  type StudyAvatarConfig,
  type StudyAvatarPoseMode,
  type StudyAvatarPresetId,
} from "./studyAvatarModel";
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
import { playLibraryDoorSfx, playWindowToggleSfx } from "./studyAmbientAudio";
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
  onOpenLibrary?: () => void;
  onLibraryPortalTransition?: (phase: LibraryPortalPhase) => void;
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
  onOpenLibrary,
  onLibraryPortalTransition,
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
  const dogHeartSeqRef = useRef(0);
  const avatarAnchorRef = useRef<HTMLDivElement | null>(null);
  const avatarBubbleTimerRef = useRef<number | null>(null);
  const avatarGreetSeqRef = useRef(0);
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
  const [avatarConfig, setAvatarConfig] = useState<StudyAvatarConfig>(loadSavedStudyAvatarConfig);
  const [avatarPanelOpen, setAvatarPanelOpen] = useState(false);
  const [avatarLoadStatus, setAvatarLoadStatus] = useState<AvatarLoadStatus>({ loading: false });
  const [avatarAnchorVisible, setAvatarAnchorVisible] = useState(false);
  const [avatarBubble, setAvatarBubble] = useState<string | null>(null);
  const [avatarRuntimeState, setAvatarRuntimeState] = useState<AvatarRuntimeState | null>(null);
  const [nearbyInteractHint, setNearbyInteractHint] = useState<NearbyInteractHint | null>(null);
  const [cameraFollowAvatar, setCameraFollowAvatar] = useState(false);
  const [companionChatOpen, setCompanionChatOpen] = useState(false);
  const [companionQuietMode, setCompanionQuietMode] = useState(false);
  const [companionPersona, setCompanionPersona] = useState<CompanionPersonaInfo | null>(null);
  const [companionMessages, setCompanionMessages] = useState<CompanionMessageRecord[]>([]);
  const [companionMemories, setCompanionMemories] = useState<CompanionMemoryRecord[]>([]);
  const [companionGameStats, setCompanionGameStats] = useState<CompanionGameStatsRecord[]>([]);
  const [companionHasModel, setCompanionHasModel] = useState(true);
  const [companionModelOverride, setCompanionModelOverride] = useState<CompanionModelOverride | null>(null);
  const [companionStreaming, setCompanionStreaming] = useState(false);
  const [companionStreamingText, setCompanionStreamingText] = useState("");
  const [companionActiveTool, setCompanionActiveTool] = useState<CompanionToolBanner | null>(null);
  const [companionDraftPrefill, setCompanionDraftPrefill] = useState<{ text: string; seq: number } | null>(null);
  const [boardGameOpen, setBoardGameOpen] = useState(false);
  const [boardGameType, setBoardGameType] = useState<CompanionBoardGameType>("gomoku");
  const [boardGameDifficulty, setBoardGameDifficulty] = useState<CompanionBoardGameDifficulty>("normal");
  const [boardGameOpeningLine, setBoardGameOpeningLine] = useState<string | undefined>(undefined);
  const [boardGameLiveSummary, setBoardGameLiveSummary] = useState<BoardGameLiveSummary | null>(null);
  const [arcadeApps, setArcadeApps] = useState<CompanionArcadeAppRecord[]>([]);
  const [activeArcadeAppId, setActiveArcadeAppId] = useState<string | null>(null);
  const [floatingArcadeOpen, setFloatingArcadeOpen] = useState(false);
  const [monitorArcadeLaunchSeq, setMonitorArcadeLaunchSeq] = useState(0);
  const activeCompanionTurnIdRef = useRef<string | null>(null);
  const [levaOpen, setLevaOpen] = useState(false);
  const [bookcaseOpen, setBookcaseOpen] = useState(false);
  const [libraryPortalPhase, setLibraryPortalPhase] = useState<LibraryPortalPhase>("idle");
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
    onOpenLibrary,
    onLibraryPortalTransition,
    onOpenAi,
    isNight,
    recentBookTitle,
    vinylPlaying: vinylNowPlaying.playing,
    vinylTitle: vinylNowPlaying.track?.title,
    tvActive: Boolean(tvState?.active),
    avatarConfig,
    cameraView,
  });
  handlersRef.current = {
    onToggleTheme,
    onOpenBrowser,
    onOpenDrafts,
    onOpenNotes,
    onOpenDiscover,
    onOpenLibrary,
    onLibraryPortalTransition,
    onOpenAi,
    isNight,
    recentBookTitle,
    vinylPlaying: vinylNowPlaying.playing,
    vinylTitle: vinylNowPlaying.track?.title,
    tvActive: Boolean(tvState?.active),
    avatarConfig,
    cameraView,
  };

  const showAvatarBubble = (text: string, durationMs = 5200) => {
    if (avatarBubbleTimerRef.current !== null) {
      window.clearTimeout(avatarBubbleTimerRef.current);
    }
    setAvatarBubble(text);
    avatarBubbleTimerRef.current = window.setTimeout(() => {
      avatarBubbleTimerRef.current = null;
      setAvatarBubble(null);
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
      if (avatarBubbleTimerRef.current !== null) {
        window.clearTimeout(avatarBubbleTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if ((cameraView !== "overview" && cameraView !== "avatar") || bookcaseOpen) {
      setAvatarBubble(null);
    }
  }, [bookcaseOpen, cameraView]);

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

  useEffect(() => {
    saveStudyAvatarConfig(avatarConfig);
    engineRef.current?.setAvatarConfig(avatarConfig);
  }, [avatarConfig]);

  useEffect(() => {
    engineRef.current?.setCameraFollowAvatar(cameraFollowAvatar);
  }, [cameraFollowAvatar]);

  useEffect(() => {
    engineRef.current?.setKeyboardRoamEnabled(!bookcaseOpen && !floatingArcadeOpen);
  }, [bookcaseOpen, floatingArcadeOpen]);

  const activeCompanionAvatarId =
    avatarConfig.presetId === "none" ? "shibu" : avatarConfig.presetId;
  const activeCompanionPreset = getStudyAvatarPreset(avatarConfig.presetId);
  const activeCompanionName =
    activeCompanionPreset?.name ?? (avatarConfig.customFileName ? "书房伙伴" : "点点");
  const activeCompanionAccent = activeCompanionPreset?.accentColor ?? "#a78bfa";

  const loadCompanionState = async (avatarId: string) => {
    const api = window.diandian?.companion;
    if (!api) return;
    try {
      const [hist, apps, modelOv] = await Promise.all([
        api.getHistory(avatarId),
        api.listArcadeApps(),
        typeof api.getModelOverride === "function"
          ? api.getModelOverride().catch(() => null)
          : Promise.resolve(null),
      ]);
      setCompanionPersona(hist.persona);
      setCompanionMessages(hist.messages);
      setCompanionMemories(hist.memories);
      setCompanionGameStats(hist.gameStats);
      setCompanionHasModel(hist.hasModelConfigured);
      setArcadeApps(apps);
      if (modelOv) setCompanionModelOverride(modelOv);
    } catch {
      // Ignore bridge errors in pure browser test harness
    }
  };

  useEffect(() => {
    void loadCompanionState(activeCompanionAvatarId);
  }, [activeCompanionAvatarId]);

  const buildRoomContext = (): CompanionRoomContext => {
    const activeApp = activeArcadeAppId
      ? arcadeApps.find((a) => a.id === activeArcadeAppId) ?? null
      : null;
    const activeSpot = avatarRuntimeState?.activeSpot;
    return {
      avatarId: activeCompanionAvatarId,
      avatarName: activeCompanionName,
      currentSpot: activeSpot && activeSpot !== "library_door" ? activeSpot : "chair",
      isWalking: Boolean(avatarRuntimeState?.isWalking),
      isNight,
      musicPlaying: vinylNowPlaying.playing,
      musicTitle: vinylNowPlaying.track?.title,
      recentBookTitle,
      activeBoardGame: boardGameOpen ? boardGameLiveSummary : null,
      activeArcadeApp: activeApp
        ? { id: activeApp.id, title: activeApp.title, version: activeApp.version }
        : null,
    };
  };

  const launchArcadeAppById = (appId: string, mount: CompanionArcadeMount = "monitor") => {
    setActiveArcadeAppId(appId);
    void window.diandian?.companion?.markArcadePlayed(appId).catch(() => undefined);
    if (mount === "monitor") {
      setFloatingArcadeOpen(false);
      setBoardGameOpen(false);
      setMonitorHasOpened(true);
      setMonitorArcadeLaunchSeq((s) => s + 1);
      engineRef.current?.focusView("monitor");
    } else {
      setBoardGameOpen(false);
      setFloatingArcadeOpen(true);
    }
  };

  const executeEmbodiedActionRef = useRef<(action: CompanionEmbodiedAction) => void>(() => {});
  executeEmbodiedActionRef.current = (action: CompanionEmbodiedAction) => {
    if (action.type === "move_and_act") {
      if (cameraView !== "overview" && cameraView !== "avatar") {
        engineRef.current?.returnToOverview();
      }
      engineRef.current?.walkAvatarToSpot(action.spot);
      if (action.mood) {
        engineRef.current?.setAvatarExpression(action.mood, 4.6);
      }
      if (action.speech) {
        showAvatarBubble(action.speech, 5000);
      }
      return;
    }

    if (action.type === "control_study_room") {
      if (typeof action.nightMode === "boolean" && action.nightMode !== isNight) {
        playWindowToggleSfx(isNight);
        onToggleTheme(isNight, dayNightPillRef.current);
      }
      if (action.neonPreset) {
        if (action.neonPreset === "cyber") {
          setNeonConfig({ ...DEFAULT_DIORAMA_NEON_CONFIG });
        } else if (action.neonPreset === "warm" && NEON_PRESETS[2]) {
          setNeonConfig({ ...NEON_PRESETS[2].config });
        } else if (action.neonPreset === "aurora" && NEON_PRESETS[3]) {
          setNeonConfig({ ...NEON_PRESETS[3].config });
        } else if (action.neonPreset === "matcha") {
          setNeonConfig({
            boardColor: "#34d399",
            boardStrength: 1.25,
            pcColor: "#2dd4bf",
            pcStrength: 1.2,
            deskColor: "#a3e635",
            deskStrength: 1.15,
          });
        }
      }
      if (action.musicAction === "toggle") {
        toggleVinylPlayPause();
      } else if (action.musicAction === "play" && !vinylNowPlaying.playing) {
        toggleVinylPlayPause();
      } else if (action.musicAction === "pause" && vinylNowPlaying.playing) {
        stopVinylPlayback();
      }
      return;
    }

    if (action.type === "open_board_game") {
      if (cameraView !== "overview") {
        engineRef.current?.returnToOverview();
      }
      setFloatingArcadeOpen(false);
      engineRef.current?.walkAvatarToSpot("chess_table");
      engineRef.current?.setAvatarExpression("playful", 4.5);
      setBoardGameType(action.game);
      if (action.difficulty) setBoardGameDifficulty(action.difficulty);
      setBoardGameOpeningLine(action.openingLine);
      setBoardGameOpen(true);
      if (action.openingLine) {
        showAvatarBubble(action.openingLine, 4800);
      }
      return;
    }

    if (action.type === "arcade_app_saved") {
      setArcadeApps((prev) => {
        const filtered = prev.filter((a) => a.id !== action.app.id);
        return [action.app, ...filtered];
      });
      if (action.autoLaunch !== false) {
        launchArcadeAppById(action.app.id, action.mount ?? action.app.mountTarget);
      }
      engineRef.current?.setAvatarExpression("happy", 4.8);
      showAvatarBubble(`《${action.app.title}》v${action.app.version} 写好装进游戏柜啦！`, 5200);
      return;
    }

    if (action.type === "launch_arcade_app") {
      launchArcadeAppById(action.appId, action.mount ?? "monitor");
      return;
    }

    if (action.type === "memory_saved") {
      setCompanionMemories((prev) => {
        const filtered = prev.filter((m) => m.id !== action.memory.id);
        return [action.memory, ...filtered];
      });
    }
  };

  useEffect(() => {
    const api = window.diandian?.companion;
    if (!api) return undefined;
    return api.onEvent((ev: CompanionStreamEvent) => {
      if (ev.type === "turn-start") {
        activeCompanionTurnIdRef.current = ev.turnId;
        setCompanionStreaming(true);
        setCompanionStreamingText("");
        setCompanionActiveTool(null);
        return;
      }
      if (activeCompanionTurnIdRef.current && ev.turnId !== activeCompanionTurnIdRef.current) {
        return;
      }
      if (ev.type === "delta") {
        setCompanionStreamingText((prev) => prev + ev.text);
      } else if (ev.type === "tool-status") {
        setCompanionActiveTool(
          ev.status === "running"
            ? { toolName: ev.toolName, label: ev.label, status: ev.status }
            : null,
        );
      } else if (ev.type === "action") {
        executeEmbodiedActionRef.current(ev.action);
      } else if (ev.type === "turn-done") {
        activeCompanionTurnIdRef.current = null;
        setCompanionStreaming(false);
        setCompanionStreamingText("");
        setCompanionActiveTool(null);
        setCompanionMessages((prev) => [...prev, ev.message]);
        if (ev.message.content) {
          showAvatarBubble(
            ev.message.content.length > 42
              ? `${ev.message.content.slice(0, 40)}…`
              : ev.message.content,
            5000,
          );
        }
      } else if (ev.type === "turn-error") {
        activeCompanionTurnIdRef.current = null;
        setCompanionStreaming(false);
        setCompanionStreamingText("");
        setCompanionActiveTool(null);
        onNotify?.(ev.message, "error");
      }
    });
  }, [onNotify]);

  const handleSendCompanionMessage = (text: string) => {
    const clean = text.trim();
    if (!clean || companionStreaming) return;
    const api = window.diandian?.companion;
    if (!api) {
      onNotify?.("书房伙伴桥接尚未就绪", "error");
      return;
    }
    setCompanionChatOpen(true);
    setCompanionMessages((prev) => [
      ...prev,
      {
        id: `local_${Date.now()}`,
        avatarId: activeCompanionAvatarId,
        role: "user",
        content: clean,
        actions: [],
        createdAt: new Date().toISOString(),
      },
    ]);
    void api
      .send({
        avatarId: activeCompanionAvatarId,
        text: clean,
        roomContext: buildRoomContext(),
      })
      .catch((err) => {
        setCompanionStreaming(false);
        onNotify?.(err instanceof Error ? err.message : "发送消息失败", "error");
      });
  };

  const handleBoardGameReaction = (reaction: BoardGameReaction) => {
    engineRef.current?.setAvatarExpression(reaction.mood, 4.0);
    showAvatarBubble(reaction.speech, 4200);
  };

  const handleBoardGameFinished = (
    game: CompanionBoardGameType,
    winner: "user" | "companion" | "draw",
    moveCount: number,
  ) => {
    const api = window.diandian?.companion;
    if (!api) return;
    void api
      .recordGameResult({ gameType: game, avatarId: activeCompanionAvatarId, winner })
      .then((updated) => {
        setCompanionGameStats((prev) => {
          const rest = prev.filter((s) => s.gameType !== updated.gameType);
          return [updated, ...rest];
        });
      })
      .catch(() => undefined);

    const gLabel = game === "gomoku" ? "五子棋" : game === "xiangqi" ? "中国象棋" : "国际象棋";
    const outcomeText =
      winner === "user"
        ? `你第 ${moveCount} 手赢了我`
        : winner === "companion"
          ? `我第 ${moveCount} 手赢了你`
          : `第 ${moveCount} 手双方和棋`;
    void api
      .addMemory({
        avatarId: activeCompanionAvatarId,
        kind: "game_rivalry",
        fact: `在茶几下了一盘${gLabel}：${outcomeText}`,
        salience: 6,
      })
      .then((mem) => {
        setCompanionMemories((prev) => [mem, ...prev.filter((m) => m.id !== mem.id)]);
      })
      .catch(() => undefined);
  };

  const handleSaveCompanionModelOverride = async (input: CompanionModelOverrideInput) => {
    const api = window.diandian?.companion;
    if (!api) return;
    const saved = await api.saveModelOverride(input);
    setCompanionModelOverride(saved);
    const hist = await api.getHistory(activeCompanionAvatarId);
    setCompanionHasModel(hist.hasModelConfigured);
    onNotify?.(
      saved.enabled
        ? `书房伙伴独立模型已切换为 ${saved.model || saved.inheritedModel}`
        : "书房伙伴已恢复复用全局模型配置",
      "success",
    );
  };

  const handleAutoRepairArcadeApp = async (
    app: CompanionArcadeAppRecord,
    errorMessage: string,
  ): Promise<CompanionArcadeAppRecord | null> => {
    const api = window.diandian?.companion;
    if (!api) return null;
    try {
      const fixed = await api.repairArcadeApp({
        appId: app.id,
        avatarId: activeCompanionAvatarId,
        errorMessage,
        roomContext: buildRoomContext(),
      });
      setArcadeApps((prev) => [fixed, ...prev.filter((a) => a.id !== fixed.id)]);
      showAvatarBubble(`修好一个小 Bug，已热更新到 v${fixed.version} 啦！`, 4600);
      return fixed;
    } catch {
      return null;
    }
  };

  const handleArcadeGameEvent = (ev: {
    app: CompanionArcadeAppRecord;
    kind: ArcadeGameEventKind;
    score?: number;
    detail?: string;
  }) => {
    if (ev.kind === "win" || ev.kind === "milestone") {
      engineRef.current?.setAvatarExpression("happy", 4.2);
      showAvatarBubble(
        ev.detail || `哇《${ev.app.title}》拿了 ${ev.score ?? ""} 分，太厉害了吧！`,
        4200,
      );
    } else if (ev.kind === "lose") {
      engineRef.current?.setAvatarExpression("surprised", 3.6);
      showAvatarBubble(
        ev.detail || "差一点点！要不要再开一局，或者让我调低一点难度？",
        4200,
      );
    }
  };

  // Autonomous Living Loop: every ~55s when idle in overview (and not in quiet mode),
  // companion naturally strolls around the study room so they feel genuinely alive!
  useEffect(() => {
    if (
      companionQuietMode ||
      cameraView !== "overview" ||
      bookcaseOpen ||
      boardGameOpen ||
      floatingArcadeOpen ||
      companionStreaming ||
      loadState !== "ready" ||
      avatarConfig.presetId === "none"
    ) {
      return undefined;
    }

    const spots: StudyRoomSpotId[] = ["dog", "beanbag", "bed", "pinboard", "chair"];
    const idleTimer = window.setInterval(() => {
      const engine = engineRef.current;
      if (!engine) return;
      const st = engine.getAvatarState();
      if (!st || st.isWalking) return;
      const candidates = spots.filter((s) => s !== st.activeSpot);
      const nextSpot = candidates[Math.floor(Math.random() * candidates.length)] ?? "chair";
      engine.walkAvatarToSpot(nextSpot);
    }, 58_000);

    return () => window.clearInterval(idleTimer);
  }, [
    companionQuietMode,
    cameraView,
    bookcaseOpen,
    boardGameOpen,
    floatingArcadeOpen,
    companionStreaming,
    loadState,
    avatarConfig.presetId,
  ]);

  const handleSelectAvatarPreset = (presetId: StudyAvatarPresetId) => {
    setAvatarConfig((prev) => ({ ...prev, presetId }));
    if (presetId === "none" && cameraView === "avatar") {
      engineRef.current?.returnToOverview();
    }
  };

  const handleSelectAvatarPose = (poseMode: StudyAvatarPoseMode) => {
    setAvatarConfig((prev) => ({ ...prev, poseMode }));
  };

  const handleImportCustomVrm = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_CUSTOM_VRM_BYTES) {
      onNotify?.("VRM 文件超过 48MB，建议压缩贴图后再导入", "error");
      return;
    }
    void file
      .arrayBuffer()
      .then(async (buf) => {
        await saveCustomVrmBinary(buf);
        const next: StudyAvatarConfig = {
          ...avatarConfig,
          presetId: "custom",
          customFileName: file.name,
        };
        setAvatarConfig(next);
        engineRef.current?.setAvatarConfig(next, true);
        onNotify?.(`已导入自定义书房人物「${file.name}」`, "success");
      })
      .catch((err) => {
        onNotify?.(err instanceof Error ? err.message : "导入 .vrm 模型失败", "error");
      });
  };

  const handleClearCustomVrm = () => {
    void clearCustomVrmBinary().finally(() => {
      setAvatarConfig((prev) => ({
        ...prev,
        presetId: prev.presetId === "custom" ? "shibu" : prev.presetId,
        customFileName: undefined,
      }));
      onNotify?.("已清除自定义 .vrm 并恢复默认书房人物", "info");
    });
  };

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

  const handleEnterLibraryViaDoor = () => {
    if (!handlersRef.current.onOpenLibrary) {
      setBookcaseOpen(true);
      return;
    }
    setLevaOpen(false);
    setAvatarPanelOpen(false);
    setCompanionChatOpen(false);
    setBoardGameOpen(false);
    setFloatingArcadeOpen(false);
    setBookcaseOpen(false);
    if (engineRef.current) {
      engineRef.current.enterLibraryThroughDoor(() => {
        handlersRef.current.onOpenLibrary?.();
      });
    } else {
      handlersRef.current.onOpenLibrary();
    }
  };

  // Mount Three.js 3D isometric diorama once (after any incoming Genie minimize finishes)
  useEffect(() => {
    if (!webglReadyToBoot) return;
    const host = canvasHostRef.current;
    if (!host) return;

    const handleHotspot = (id: DioramaHotspotId) => {
      const h = handlersRef.current;
      if (id === "bookshelf") {
        // Floating desk wall shelves open the cozy in-room 3D bookcase drawer
        setLevaOpen(false);
        setAvatarPanelOpen(false);
        setCompanionChatOpen(false);
        setBookcaseOpen(true);
      } else if (id === "libraryDoor") {
        // Physical walnut doorway walks the companion over, swings the door open & glides into the 3D Library
        handleEnterLibraryViaDoor();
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
        },
        onAvatarScreenAnchor: (anchor: AvatarScreenAnchor | null) => {
          const el = avatarAnchorRef.current;
          if (el && anchor) {
            const clampedX = Math.max(128, Math.min(window.innerWidth - 128, anchor.x));
            const clampedY = Math.max(92, Math.min(window.innerHeight - 64, anchor.y));
            el.style.left = `${clampedX}px`;
            el.style.top = `${clampedY}px`;
          }
          setAvatarAnchorVisible((prev) => {
            const next = Boolean(anchor?.visible);
            return prev === next ? prev : next;
          });
        },
        onAvatarClicked: () => {
          const h = handlersRef.current;
          const seq = ++avatarGreetSeqRef.current;
          const greeting = buildAvatarGreeting(
            h.avatarConfig,
            {
              musicPlaying: h.vinylPlaying,
              cameraView: h.cameraView,
              recentBookTitle: h.recentBookTitle,
              musicTitle: h.vinylTitle,
            },
            seq,
          );
          showAvatarBubble(greeting, 5400);
        },
        onAvatarLoadStatus: (status) => {
          setAvatarLoadStatus(status);
          if (status.error) {
            onNotify?.(status.error, "error");
          }
        },
        onAvatarStateChange: (state) => {
          setAvatarRuntimeState(state);
        },
        onNearbyInteractChange: (hint) => {
          setNearbyInteractHint(hint);
        },
        onAvatarSpotArrived: (spotId: StudyRoomSpotId) => {
          const spotLines: Record<StudyRoomSpotId, { text: string; mood: "happy" | "relaxed" | "thinking" | "neutral" }> = {
            chair: { text: "坐回书桌啦", mood: "neutral" },
            beanbag: { text: "豆袋软乎乎的～", mood: "relaxed" },
            bed: { text: "在床边歇会儿～", mood: "relaxed" },
            chess_table: { text: "来下盘棋吧！", mood: "thinking" },
            pinboard: { text: "看看墙上的便签", mood: "thinking" },
            tv_spot: { text: "一起看会儿电视？", mood: "happy" },
            library_door: { text: "推开这扇门就是图书馆啦～", mood: "happy" },
            dog: { text: "乖可乐～", mood: "happy" },
          };
          const reaction = spotLines[spotId];
          if (reaction) {
            engineRef.current?.setAvatarExpression(reaction.mood, 4.0);
            showAvatarBubble(reaction.text, 3000);
          }
          if (spotId === "chess_table") {
            setBoardGameOpen(true);
          }
        },
        onLibraryPortalPhase: (phase) => {
          setLibraryPortalPhase(phase);
          if (phase === "walking") {
            showAvatarBubble("走，推门去图书馆逛逛～", 2400);
          } else if (phase === "opening") {
            playLibraryDoorSfx();
          }
          handlersRef.current.onLibraryPortalTransition?.(phase);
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
      avatarConfig,
    );
    engineRef.current = engine;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "IFRAME") return;
      if (e.key === "Escape") {
        engine.returnToOverview();
        return;
      }
      if (handlersRef.current.cameraView === "monitor") return;
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key.toLowerCase() === "t" && (handlersRef.current.cameraView === "overview" || handlersRef.current.cameraView === "avatar")) {
          e.preventDefault();
          setLevaOpen(false);
          setAvatarPanelOpen(false);
          setCompanionChatOpen((v) => !v);
          return;
        }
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
      setCameraView("overview");
      setMonitorOsVisible(false);
      setLaptopOsVisible(false);
      setTvOsVisible(false);
      setPinboardOsVisible(false);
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
        className={`neon-monitor-os-frame ${cameraView === "monitor" && monitorOsVisible && !bookcaseOpen ? "is-visible" : ""}`}
        aria-hidden={cameraView !== "monitor" || !monitorOsVisible || bookcaseOpen}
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
            arcadeApps={arcadeApps}
            activeArcadeAppId={activeArcadeAppId}
            arcadeLaunchSeq={monitorArcadeLaunchSeq}
            companionAvatarName={activeCompanionName}
            onSelectArcadeApp={(id) => {
              setActiveArcadeAppId(id);
              if (id) void window.diandian?.companion?.markArcadePlayed(id).catch(() => undefined);
            }}
            onDeleteArcadeApp={(id) => {
              void window.diandian?.companion?.deleteArcadeApp(id).then(() => {
                setArcadeApps((prev) => prev.filter((a) => a.id !== id));
                if (activeArcadeAppId === id) setActiveArcadeAppId(null);
              });
            }}
            onToggleArcadePin={(id) => {
              void window.diandian?.companion?.toggleArcadePin({ id }).then((updated) => {
                if (updated) {
                  setArcadeApps((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
                }
              });
            }}
            onRequestNewArcadeGame={(prompt) => {
              engineRef.current?.returnToOverview();
              setCompanionChatOpen(true);
              handleSendCompanionMessage(prompt);
            }}
            onIterateArcadeApp={(app, instruction) => {
              setActiveArcadeAppId(app.id);
              setCompanionChatOpen(true);
              handleSendCompanionMessage(`请帮我魔改升级当前游戏《${app.title}》(app_id=${app.id})：${instruction}`);
            }}
            onAutoRepairArcadeApp={handleAutoRepairArcadeApp}
            onOpenBoardGameFromMonitor={(game) => {
              engineRef.current?.returnToOverview();
              engineRef.current?.walkAvatarToSpot("chess_table");
              setBoardGameType(game);
              setBoardGameOpen(true);
            }}
            onArcadeGameEvent={handleArcadeGameEvent}
          />
        )}
      </div>

      {/* Pixel-locked Interactive Vinyl Turntable Music Box inside the 3D Laptop Bezel */}
      <div
        ref={laptopOverlayRef}
        className={`neon-laptop-os-frame ${cameraView === "laptop" && laptopOsVisible && !bookcaseOpen ? "is-visible" : ""}`}
        aria-hidden={cameraView !== "laptop" || !laptopOsVisible || bookcaseOpen}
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
        className={`neon-tv-os-frame ${cameraView === "tv" && tvOsVisible && !bookcaseOpen ? "is-visible" : ""}`}
        aria-hidden={cameraView !== "tv" || !tvOsVisible || bookcaseOpen}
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
        className={`neon-pinboard-os-frame ${cameraView === "pinboard" && pinboardOsVisible && !bookcaseOpen ? "is-visible" : ""}`}
        aria-hidden={cameraView !== "pinboard" || !pinboardOsVisible || bookcaseOpen}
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

        {cameraView !== "overview" && (
          <span className="neon-hud-hint">按 Esc 返回书房</span>
        )}
      </div>

      {/* Top-Right Unified Controls: Study Avatar Customizer + Lighting & Frames */}
      <div className="neon-top-right-dock">
        <div className={`neon-leva-shell neon-avatar-shell ${avatarPanelOpen ? "is-open" : ""}`}>
          <button
            type="button"
            className="neon-leva-bar"
            onClick={() => {
              setAvatarPanelOpen((v) => {
                const next = !v;
                if (next) setLevaOpen(false);
                return next;
              });
            }}
            aria-expanded={avatarPanelOpen}
            title="展开 / 收起 3D 书房人物换装与姿态控制"
          >
            <IconChevronDown size={12} className={`neon-leva-caret ${avatarPanelOpen ? "open" : ""}`} />
            <span
              className="neon-avatar-status-dot"
              style={{
                background:
                  avatarConfig.presetId === "none"
                    ? "#94a3b8"
                    : getStudyAvatarPreset(avatarConfig.presetId)?.accentColor ?? "#a78bfa",
              }}
              aria-hidden="true"
            />
            <span className="neon-leva-title">
              {avatarLoadStatus.loading
                ? "人物加载中…"
                : avatarConfig.presetId === "none"
                  ? "书房人物 (隐藏)"
                  : `书房人物 · ${
                      getStudyAvatarPreset(avatarConfig.presetId)?.name ??
                      (avatarConfig.customFileName ? "自定义" : "点点")
                    }`}
            </span>
          </button>

          {avatarPanelOpen && (
            <div className="neon-leva-body neon-avatar-body" role="region" aria-label="3D 书房人物控制">
              <div className="neon-leva-frames-head">
                <span>选择伴读人物 (VRM)</span>
                {avatarConfig.presetId !== "none" && (
                  <button
                    type="button"
                    className="neon-leva-reset"
                    onClick={() => {
                      if (cameraView === "avatar") {
                        engineRef.current?.returnToOverview();
                      } else {
                        engineRef.current?.focusView("avatar");
                      }
                    }}
                  >
                    {cameraView === "avatar" ? "返回全景" : "拉近特写"}
                  </button>
                )}
              </div>

              <div className="neon-avatar-preset-grid">
                {STUDY_AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`neon-leva-frame-btn neon-avatar-choice ${avatarConfig.presetId === preset.id ? "is-active" : ""}`}
                    onClick={() => handleSelectAvatarPreset(preset.id)}
                  >
                    <span className="neon-avatar-choice-name">{preset.name}</span>
                    <span className="neon-avatar-choice-sub">{preset.subtitle}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className={`neon-leva-frame-btn neon-avatar-choice ${avatarConfig.presetId === "none" ? "is-active" : ""}`}
                  onClick={() => handleSelectAvatarPreset("none")}
                >
                  <span className="neon-avatar-choice-name">暂不显示</span>
                  <span className="neon-avatar-choice-sub">纯净空书房</span>
                </button>
                <label className={`neon-leva-frame-btn neon-avatar-choice ${avatarConfig.presetId === "custom" ? "is-active" : ""}`}>
                  <input
                    type="file"
                    accept=".vrm"
                    onChange={(e) => {
                      handleImportCustomVrm(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <span className="neon-avatar-choice-name">
                    {avatarConfig.customFileName ? "更换 .vrm" : "导入 .vrm"}
                  </span>
                  <span className="neon-avatar-choice-sub">
                    {avatarConfig.customFileName ? avatarConfig.customFileName.slice(0, 12) : "支持 VRoid 形象"}
                  </span>
                </label>
              </div>

              {avatarConfig.customFileName && (
                <div className="neon-avatar-custom-bar">
                  <span title={avatarConfig.customFileName}>已导入：{avatarConfig.customFileName}</span>
                  <button type="button" className="neon-leva-reset" onClick={handleClearCustomVrm}>
                    移除
                  </button>
                </div>
              )}

              {avatarConfig.presetId !== "none" && (
                <>
                  <div className="neon-leva-frames">
                    <div className="neon-leva-frames-head">
                      <span>伴读姿态</span>
                      <span className="neon-avatar-pose-badge">
                        当前：
                        {STUDY_AVATAR_POSE_OPTIONS.find(
                          (p) =>
                            p.id ===
                            resolveActiveAvatarPose(avatarConfig.poseMode, {
                              musicPlaying: vinylNowPlaying.playing,
                              cameraView,
                              recentBookTitle,
                              musicTitle: vinylNowPlaying.track?.title,
                            }),
                        )?.shortLabel ?? "看书"}
                      </span>
                    </div>
                    <div className="neon-avatar-pose-grid">
                      {STUDY_AVATAR_POSE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`neon-leva-frame-btn ${avatarConfig.poseMode === opt.id ? "is-active" : ""}`}
                          onClick={() => handleSelectAvatarPose(opt.id)}
                          title={opt.label}
                        >
                          <span>{opt.shortLabel}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="neon-leva-frames">
                    <div className="neon-leva-frames-head">
                      <span>书房配饰</span>
                      <button
                        type="button"
                        className="neon-leva-reset"
                        onClick={() => {
                          engineRef.current?.greetAvatar();
                          const seq = ++avatarGreetSeqRef.current;
                          showAvatarBubble(
                            buildAvatarGreeting(
                              avatarConfig,
                              {
                                musicPlaying: vinylNowPlaying.playing,
                                cameraView,
                                recentBookTitle,
                                musicTitle: vinylNowPlaying.track?.title,
                              },
                              seq,
                            ),
                            5000,
                          );
                        }}
                      >
                        挥手打招呼
                      </button>
                    </div>
                    <div className="neon-leva-theme-slots">
                      <button
                        type="button"
                        className={`neon-leva-frame-btn ${avatarConfig.accessories.headphones ? "is-active" : ""}`}
                        onClick={() =>
                          setAvatarConfig((prev) => ({
                            ...prev,
                            accessories: { ...prev.accessories, headphones: !prev.accessories.headphones },
                          }))
                        }
                      >
                        <span>{avatarConfig.accessories.headphones ? "复古耳机 ✓" : "戴上耳机"}</span>
                      </button>
                      <button
                        type="button"
                        className={`neon-leva-frame-btn ${avatarConfig.accessories.glasses ? "is-active" : ""}`}
                        onClick={() =>
                          setAvatarConfig((prev) => ({
                            ...prev,
                            accessories: { ...prev.accessories, glasses: !prev.accessories.glasses },
                          }))
                        }
                      >
                        <span>{avatarConfig.accessories.glasses ? "圆框眼镜 ✓" : "戴上眼镜"}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Collapsible Leva-Inspired RGB Lighting Controller */}
        <div className={`neon-leva-shell ${levaOpen ? "is-open" : ""}`}>
          <button
            type="button"
            className="neon-leva-bar"
            onClick={() => {
              setLevaOpen((v) => {
                const next = !v;
                if (next) setAvatarPanelOpen(false);
                return next;
              });
            }}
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
                <span>切换书房主题</span>
                <RoomStoreButton />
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
      </div>

      {/* 60fps Projected Companion Overlay for the 3D VRM Avatar seated at the desk */}
      <div
        ref={avatarAnchorRef}
        className={`neon-dog-anchor neon-avatar-anchor ${avatarAnchorVisible && (cameraView === "overview" || cameraView === "avatar") && !bookcaseOpen ? "is-visible" : ""}`}
        aria-live="polite"
      >
        {avatarBubble && !avatarPanelOpen && (
          <div className="neon-dog-bubble neon-avatar-bubble" role="status">
            <span className="neon-dog-bubble-text">{avatarBubble}</span>
            <button
              type="button"
              className="neon-dog-chat-btn neon-avatar-action-btn"
              onClick={() => {
                setAvatarBubble(null);
                setLevaOpen(false);
                setAvatarPanelOpen(false);
                setCompanionChatOpen(true);
              }}
            >
              和 {activeCompanionName} 聊聊
            </button>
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
      </div>

      {/* Floating Cursor Tooltip when hovering 3D interactive furniture */}
      {hoverInfo &&
        libraryPortalPhase === "idle" &&
        !bookcaseOpen &&
        !(hoverInfo.id === "avatar" && avatarBubble !== null) &&
        !(cameraView === "monitor" && monitorOsVisible) &&
        !(cameraView === "laptop" && laptopOsVisible) &&
        !(cameraView === "tv" && tvOsVisible) &&
        !(cameraView === "pinboard" && pinboardOsVisible) && (
        <div
          className="neon-hover-pill"
          style={{
            left: `${Math.max(84, Math.min(window.innerWidth - 84, hoverInfo.x))}px`,
            top: `${Math.max(52, hoverInfo.y - 16)}px`,
          }}
        >
          <strong>{hoverInfo.id === "avatar" ? activeCompanionName : hoverInfo.label}</strong>
          {hoverInfo.sub && <span>{hoverInfo.sub}</span>}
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

          {cameraView === "avatar" && (
            <button
              type="button"
              className="neon-focus-btn primary"
              onClick={() => {
                setLevaOpen(false);
                setAvatarPanelOpen((v) => !v);
              }}
            >
              {avatarPanelOpen ? "收起人物面板" : "换装 / 切换姿态"}
            </button>
          )}
        </div>
      )}

      {/* Proximity [E] Interactive Prompt when avatar approaches furniture, library door, or the dog */}
      {nearbyInteractHint &&
        libraryPortalPhase === "idle" &&
        (cameraView === "overview" || cameraView === "avatar") &&
        !bookcaseOpen &&
        !boardGameOpen &&
        !floatingArcadeOpen &&
        avatarConfig.presetId !== "none" && (
          <button
            type="button"
            className={`neon-interact-prompt ${dockVisible ? "with-dock" : ""}`}
            onClick={() => engineRef.current?.triggerNearbyInteract()}
            title={`按 ${nearbyInteractHint.keyHint} 互动`}
          >
            <kbd className="neon-interact-key">{nearbyInteractHint.keyHint}</kbd>
            <span className="neon-interact-label">{nearbyInteractHint.actionPrompt}</span>
          </button>
        )}

      {/* Study Room Roam Bar: 1-click room spot navigation, summon dog, camera follow */}
      {cameraView === "overview" &&
        libraryPortalPhase === "idle" &&
        !bookcaseOpen &&
        loadState === "ready" &&
        avatarConfig.presetId !== "none" && (
          <div
            className={`neon-roam-bar ${dockVisible ? "with-dock" : ""}`}
            role="toolbar"
            aria-label="书房自由漫游与互动"
          >
            <div className="neon-roam-spots">
              {STUDY_ROOM_SPOTS.filter((s) => s.id !== "pinboard" && s.id !== "tv_spot" && s.id !== "library_door").map((spot) => {
                const isActive =
                  avatarRuntimeState?.activeSpot === spot.id && !avatarRuntimeState.isWalking;
                return (
                  <button
                    key={spot.id}
                    type="button"
                    className={`neon-roam-btn ${isActive ? "is-active" : ""}`}
                    onClick={() => engineRef.current?.walkAvatarToSpot(spot.id)}
                    title={spot.actionPrompt}
                  >
                    {spot.shortTag}
                  </button>
                );
              })}
              <button
                type="button"
                className={`neon-roam-btn ${avatarRuntimeState?.activeSpot === "dog" && !avatarRuntimeState.isWalking ? "is-active" : ""}`}
                onClick={() => engineRef.current?.walkAvatarToSpot("dog")}
                title="摸摸小金毛"
              >
                摸金毛
              </button>
            </div>
            <span className="neon-roam-divider" aria-hidden="true" />
            <div className="neon-roam-utils">
              <button
                type="button"
                className="neon-roam-btn subtle"
                onClick={() => {
                  const ok = engineRef.current?.summonDogToAvatar();
                  if (ok) {
                    showAvatarBubble("可乐，过来～", 2600);
                  }
                }}
                title="呼唤小金毛"
              >
                唤金毛
              </button>
              <button
                type="button"
                className={`neon-roam-btn subtle ${cameraFollowAvatar ? "is-active" : ""}`}
                aria-pressed={cameraFollowAvatar}
                onClick={() => setCameraFollowAvatar((v) => !v)}
                title="镜头跟随"
              >
                {cameraFollowAvatar ? "跟随中" : "跟随"}
              </button>
              <button
                type="button"
                className={`neon-roam-btn subtle ${floatingArcadeOpen ? "is-active" : ""}`}
                onClick={() => {
                  setBoardGameOpen(false);
                  setFloatingArcadeOpen((v) => !v);
                }}
                title="书房游戏柜"
              >
                游戏柜
              </button>
              {onOpenLibrary && (
                <button
                  type="button"
                  className="neon-roam-btn subtle"
                  onClick={handleEnterLibraryViaDoor}
                  title={`带着${activeCompanionName}推开左侧大门去 3D 阳光图书馆`}
                >
                  去图书馆
                </button>
              )}
              <button
                type="button"
                className="neon-roam-btn companion-cta"
                onClick={() => {
                  setLevaOpen(false);
                  setAvatarPanelOpen(false);
                  setCompanionChatOpen((v) => !v);
                }}
              >
                {companionChatOpen ? "收起聊天" : `和${activeCompanionName}聊聊`}
              </button>
            </div>
          </div>
        )}

      {/* Living Companion Chat HUD (Completely Isolated from Outside Reading AI) */}
      <CompanionChatHud
        open={
          companionChatOpen &&
          (cameraView === "overview" || cameraView === "avatar") &&
          !bookcaseOpen &&
          avatarConfig.presetId !== "none"
        }
        avatarName={activeCompanionName}
        accentColor={activeCompanionAccent}
        persona={companionPersona}
        messages={companionMessages}
        memories={companionMemories}
        hasModelConfigured={companionHasModel}
        modelOverride={companionModelOverride}
        streaming={companionStreaming}
        streamingText={companionStreamingText}
        activeTool={companionActiveTool}
        quietMode={companionQuietMode}
        draftPrefill={companionDraftPrefill}
        onClose={() => setCompanionChatOpen(false)}
        onSend={handleSendCompanionMessage}
        onAbort={() => void window.diandian?.companion?.abort()}
        onClearHistory={() => {
          void window.diandian?.companion?.clearHistory(activeCompanionAvatarId).then(() => {
            setCompanionMessages([]);
          });
        }}
        onDeleteMemory={(id) => {
          void window.diandian?.companion?.deleteMemory(id).then(() => {
            setCompanionMemories((prev) => prev.filter((m) => m.id !== id));
          });
        }}
        onSaveModelOverride={handleSaveCompanionModelOverride}
        onToggleQuietMode={() => {
          const nextQuiet = !companionQuietMode;
          setCompanionQuietMode(nextQuiet);
          if (nextQuiet) {
            showAvatarBubble("好的，我安静陪你读书～", 2800);
          } else {
            showAvatarBubble("好呀，我在书房里四处转转～", 2800);
            const engine = engineRef.current;
            const st = engine?.getAvatarState();
            if (engine && st && !st.isWalking) {
              const spots: StudyRoomSpotId[] = ["dog", "beanbag", "bed", "pinboard", "chair"];
              const candidates = spots.filter((s) => s !== st.activeSpot);
              const nextSpot = candidates[Math.floor(Math.random() * candidates.length)] ?? "chair";
              engine.walkAvatarToSpot(nextSpot);
            }
          }
        }}
        onOpenCabinet={() => {
          setBoardGameOpen(false);
          setFloatingArcadeOpen(true);
        }}
        onOpenBoardGame={(game) => {
          setFloatingArcadeOpen(false);
          engineRef.current?.walkAvatarToSpot("chess_table");
          setBoardGameType(game);
          setBoardGameOpen(true);
        }}
        onLaunchArcadeApp={(appId, mount) => launchArcadeAppById(appId, mount ?? "monitor")}
      />

      {/* Built-in Tabletop Board Game Overlay (Gomoku / Xiangqi / Chess) */}
      <BoardGameOverlay
        open={boardGameOpen && cameraView === "overview" && !bookcaseOpen}
        gameType={boardGameType}
        difficulty={boardGameDifficulty}
        avatarId={activeCompanionAvatarId}
        avatarName={activeCompanionName}
        openingLine={boardGameOpeningLine}
        stats={companionGameStats}
        onChangeGameType={setBoardGameType}
        onChangeDifficulty={setBoardGameDifficulty}
        onClose={() => setBoardGameOpen(false)}
        onRequestCustomGame={() => {
          setCompanionChatOpen(true);
          setCompanionDraftPrefill({
            text: "帮我现写一个小游戏放到书房电脑里，比如翻牌记忆或霓虹打砖块！",
            seq: Date.now(),
          });
        }}
        onReaction={handleBoardGameReaction}
        onGameFinished={handleBoardGameFinished}
        onLiveSummaryChange={setBoardGameLiveSummary}
      />

      {/* Floating Tabletop Sandboxed Generative Arcade & Game Cabinet */}
      {floatingArcadeOpen && cameraView === "overview" && !bookcaseOpen && (
        <div className="arcade-floating-modal" role="dialog" aria-label="书房游戏柜">
          <ArcadeCabinetView
            apps={arcadeApps}
            activeAppId={activeArcadeAppId}
            avatarName={activeCompanionName}
            onSelectApp={(id) => {
              setActiveArcadeAppId(id);
              if (id) void window.diandian?.companion?.markArcadePlayed(id).catch(() => undefined);
            }}
            onDeleteApp={(id) => {
              void window.diandian?.companion?.deleteArcadeApp(id).then(() => {
                setArcadeApps((prev) => prev.filter((a) => a.id !== id));
                if (activeArcadeAppId === id) setActiveArcadeAppId(null);
              });
            }}
            onTogglePin={(id) => {
              void window.diandian?.companion?.toggleArcadePin({ id }).then((updated) => {
                if (updated) {
                  setArcadeApps((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
                }
              });
            }}
            onRequestNewGame={(prompt) => {
              setCompanionChatOpen(true);
              handleSendCompanionMessage(prompt);
            }}
            onIterateApp={(app, instruction) => {
              setActiveArcadeAppId(app.id);
              setCompanionChatOpen(true);
              handleSendCompanionMessage(`请帮我魔改升级当前游戏《${app.title}》(app_id=${app.id})：${instruction}`);
            }}
            onAutoRepair={handleAutoRepairArcadeApp}
            onOpenBoardGame={(game) => {
              setFloatingArcadeOpen(false);
              engineRef.current?.walkAvatarToSpot("chess_table");
              setBoardGameType(game);
              setBoardGameOpen(true);
            }}
            onGameEvent={handleArcadeGameEvent}
            onClose={() => setFloatingArcadeOpen(false)}
          />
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
