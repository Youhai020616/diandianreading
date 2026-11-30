import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  BookRecord,
  BrowserTabSummary,
  DownloadedBookFile,
  DraftRecord,
  NotebookItemKind,
  NotebookRecord,
} from "../../types/desktop";
import { IconChevronDown, IconClose, IconRefresh } from "../Icons";
import { DiscoverView } from "../DiscoverView";
import type { WeReadAuthRequest } from "../../lib/wereadAuth";
import {
  DEFAULT_DIORAMA_NEON_CONFIG,
  NeonDioramaEngine,
  type DioramaCameraView,
  type DioramaHotspotId,
  type DioramaHoverInfo,
  type DioramaLoadState,
  type DioramaMusicTrackInfo,
  type DioramaNeonConfig,
  type DioramaPhotoFramesConfig,
  type MonitorScreenRect,
} from "./neonDioramaScene";
import { MonitorWinDesktop } from "./MonitorWinDesktop";
import { PinboardStudioOverlay } from "./PinboardStudioOverlay";
import {
  loadSavedPinboardItems,
  savePinboardItems,
  type PinboardItem,
} from "./pinboardModel";
import {
  playWindowToggleSfx,
  SOUND_KIND_LABELS,
  SOUND_MODE_OPTIONS,
  StudyAmbientAudioEngine,
  type ResolvedSoundKind,
  type StudySoundMode,
} from "./studyAmbientAudio";
import {
  saveStudyRoomThemeId,
  STUDY_ROOM_THEMES,
} from "./studyThemes";
import { StudyBookcaseDrawer } from "./StudyBookcaseDrawer";

export interface NeonDioramaDesktopProps {
  theme: "light" | "dark";
  railOpen: boolean;
  genieActive?: boolean;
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
  {
    id: "sakura-lofi",
    label: "樱花微醺",
    config: {
      boardColor: "#f472b6",
      boardStrength: 1.35,
      pcColor: "#a78bfa",
      pcStrength: 1.25,
      deskColor: "#fb7185",
      deskStrength: 1.4,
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

function mapSoundModeToKind(mode: StudySoundMode, isNight: boolean): ResolvedSoundKind {
  if (mode === "auto") return isNight ? "night" : "rain";
  return mode;
}

/**
 * Theme #2: 「霓虹微缩书房」 (`neon-diorama`)
 * Real-time Three.js 3D isometric floating study diorama with Golden Sunset Day <-> Moonlight Neon Night
 * transitions, collapsible Leva-style RGB light controls, live clock & screens, and clickable room hotspots.
 */
export const NeonDioramaDesktop: React.FC<NeonDioramaDesktopProps> = ({
  theme,
  railOpen,
  genieActive = false,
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
  const tvOverlayRef = useRef<HTMLDivElement | null>(null);
  const pinboardOverlayRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<NeonDioramaEngine | null>(null);
  const dayNightPillRef = useRef<HTMLButtonElement | null>(null);
  const audioEngineRef = useRef<StudyAmbientAudioEngine | null>(null);

  const [neonConfig, setNeonConfig] = useState<DioramaNeonConfig>(loadSavedNeonConfig);
  const [photoFrames, setPhotoFrames] = useState<DioramaPhotoFramesConfig>(loadSavedPhotoFrames);
  const [pinboardItems, setPinboardItems] = useState<PinboardItem[]>(loadSavedPinboardItems);
  const [levaOpen, setLevaOpen] = useState(false);
  const [bookcaseOpen, setBookcaseOpen] = useState(false);
  const [soundOpen, setSoundOpen] = useState(false);
  const [soundMode, setSoundMode] = useState<StudySoundMode>("rain");
  const [soundVolume, setSoundVolume] = useState(0.58);
  const [playingTrack, setPlayingTrack] = useState<DioramaMusicTrackInfo | null>(null);
  const [musicVolume, setMusicVolume] = useState(0.65);
  const [hoverInfo, setHoverInfo] = useState<DioramaHoverInfo | null>(null);
  const [cameraView, setCameraView] = useState<DioramaCameraView>("overview");
  const [monitorHasOpened, setMonitorHasOpened] = useState(false);
  const [monitorOsVisible, setMonitorOsVisible] = useState(false);
  const [tvOsVisible, setTvOsVisible] = useState(false);
  const [pinboardOsVisible, setPinboardOsVisible] = useState(false);

  useEffect(() => {
    if (cameraView === "monitor" && !monitorHasOpened) {
      setMonitorHasOpened(true);
    }
  }, [cameraView, monitorHasOpened]);
  const [loadState, setLoadState] = useState<DioramaLoadState>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [webglReadyToBoot, setWebglReadyToBoot] = useState(() => !genieActive);
  const [now, setNow] = useState(() => new Date());

  // Defer synchronous WebGLRenderer creation until any active Genie minimize warp finishes
  // so the 560ms Genie animation stays locked at 60fps with zero main-thread hitch.
  useEffect(() => {
    if (!genieActive && !webglReadyToBoot) {
      setWebglReadyToBoot(true);
    }
  }, [genieActive, webglReadyToBoot]);

  const isNight = theme === "dark";
  const activeSoundKind = mapSoundModeToKind(soundMode, isNight);
  const activeSoundLabel = SOUND_KIND_LABELS[activeSoundKind];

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
  });
  handlersRef.current = {
    onToggleTheme,
    onOpenBrowser,
    onOpenDrafts,
    onOpenNotes,
    onOpenDiscover,
    onOpenAi,
    isNight,
  };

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
      soundLabel: activeSoundLabel,
      soundPlaying: soundOpen,
    });
  }, [recentBookTitle, uniqueBookCount, draftTitles, activeSoundLabel, soundOpen]);

  useEffect(() => {
    engineRef.current?.setMusicVolume(musicVolume);
  }, [musicVolume]);

  // Ambient focus audio engine synced with optional white-noise bar
  useEffect(() => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new StudyAmbientAudioEngine();
    }
    if (soundOpen) {
      engineRef.current?.stopMusic();
      audioEngineRef.current.start(activeSoundKind, soundVolume);
    } else {
      audioEngineRef.current.stop();
    }
  }, [soundOpen, activeSoundKind, soundVolume]);

  useEffect(
    () => () => {
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    },
    [],
  );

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
        playWindowToggleSfx(true);
        setSoundOpen((v) => !v);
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
        soundLabel: activeSoundLabel,
        soundPlaying: soundOpen,
      },
      {
        onHoverChange: setHoverInfo,
        onHotspotClick: handleHotspot,
        onCameraViewChange: (nextView) => {
          setCameraView(nextView);
        },
        onMusicTrackChange: (track) => {
          setPlayingTrack(track);
          if (track) {
            setSoundOpen(false);
          }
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
        onLoadStateChange: (nextState, errMsg) => {
          setLoadState(nextState);
          setLoadError(errMsg ?? null);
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
      if (e.key.toLowerCase() === "r" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        engine.resetCamera();
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      engine.dispose();
      engineRef.current = null;
    };
    // Intentionally mount WebGL scene once when ready; subsequent prop updates flow through engine setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglReadyToBoot]);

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
            onStopMusic={() => engineRef.current?.stopMusic()}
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

      {/* Pixel-locked Built-in Main「点点搜书」DiscoverView directly inside the 3D TV bezel */}
      <div
        ref={tvOverlayRef}
        className={`neon-tv-os-frame ${tvOsVisible && !bookcaseOpen ? "is-visible" : ""}`}
        aria-hidden={!tvOsVisible || bookcaseOpen}
      >
        {cameraView === "tv" && (
          <div className="neon-tv-os-inner">
            <button
              type="button"
              className="neon-tv-exit-pill"
              onClick={() => engineRef.current?.returnToOverview()}
              title="退回 3D 书房全景 (Esc)"
            >
              ← 返回书房
            </button>
            <DiscoverView
              onDownloadComplete={() => onRefreshDownloads?.()}
              onBookMetadataChanged={(prev, next, title) =>
                onBookMetadataChanged?.(prev, next, title)
              }
              onOpenDownloadLibrary={() => setBookcaseOpen(true)}
              onSendToChat={(prompt, autoSend) => onSendToChat?.(prompt, autoSend)}
              onOpenBrowserUrl={(url) => onOpenWebUrl(url)}
              onOpenSiteUrl={(url) => (onOpenSiteUrl ? onOpenSiteUrl(url) : onOpenWebUrl(url))}
              onEnsureBrowserOpen={onOpenBrowser}
              onOpenRouterSettings={() =>
                onOpenRouterSettings ? onOpenRouterSettings() : onOpenDiscover()
              }
              onRequestWeReadAuth={onRequestWeReadAuth}
              onNotify={(msg, tone) => onNotify?.(msg, tone)}
            />
          </div>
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

      {webglReadyToBoot && loadState !== "ready" && (
        <div className="neon-diorama-status-overlay" role="status" aria-live="polite">
          <div className="neon-diorama-status-pill">
            {loadState === "loading" ? (
              <span>正在加载 3D 烘焙书房模型…</span>
            ) : (
              <span>3D 书房加载失败：{loadError || "未知错误"}</span>
            )}
          </div>
        </div>
      )}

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
          title={isNight ? "切换暖金落日白昼光影" : "切换霓虹静夜光影"}
        >
          <span className="neon-hud-daynight-dot" aria-hidden="true" />
          <span>{isNight ? "霓虹静夜" : "暖金落日"}</span>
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

        {playingTrack && (
          <div className="neon-hud-nowplaying" role="status" aria-live="polite">
            <button
              type="button"
              className="neon-hud-nowplaying-main"
              onClick={() => engineRef.current?.focusView("laptop")}
              title={`正在播放：${playingTrack.title} - ${playingTrack.artist}（点击拉近笔记本）`}
            >
              <span className="study-sound-eq" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="neon-hud-nowplaying-title">{playingTrack.title}</span>
            </button>
            <button
              type="button"
              className="neon-hud-nowplaying-stop"
              onClick={() => engineRef.current?.stopMusic()}
              aria-label="暂停音乐"
              title="暂停音乐"
            >
              <IconClose size={11} />
            </button>
          </div>
        )}

        <span className="neon-hud-hint">
          {cameraView === "overview"
            ? "拖动旋转 · 滚轮缩放 · 点击屏幕拉近查看 · 点击墙面书架抽书柜"
            : cameraView === "monitor"
              ? "已进入点点 Win10 书房桌面 · 点击屏幕外侧或按 Esc 退回 3D 全景"
              : cameraView === "tv"
                ? "已在大屏内打开「点点搜书」· 点击电视外空白处或按 Esc 退回 3D 全景"
                : cameraView === "pinboard"
                  ? "已进入灵感照片墙 · 可上传拍立得、贴照片、导入书架划线并自由拖拽排版 · 按 Esc 返回全景"
                  : cameraView === "laptop"
                  ? "直接点击笔记本屏幕上的歌曲即可播放或暂停 · 点击空白处或按 Esc 返回全景"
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

      {/* Floating Cursor Tooltip when hovering 3D interactive furniture */}
      {hoverInfo &&
        !bookcaseOpen &&
        !(cameraView === "monitor" && monitorOsVisible) &&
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

      {/* Compact Focus Audio Pill when clicking the glowing Laptop */}
      {soundOpen && (
        <div className="neon-sound-bar" role="region" aria-label="书房白噪音控制">
          <span className="study-sound-eq" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <div className="neon-sound-modes">
            {SOUND_MODE_OPTIONS.filter((o) => o.id !== "auto").map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`neon-sound-mode-btn ${soundMode === opt.id ? "active" : ""}`}
                onClick={() => setSoundMode(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={soundVolume}
            onChange={(e) => setSoundVolume(Number(e.target.value))}
            className="neon-sound-vol"
            aria-label="音量"
          />
          <button
            type="button"
            className="neon-sound-close"
            onClick={() => setSoundOpen(false)}
            aria-label="关闭白噪音"
          >
            <IconClose size={12} />
          </button>
        </div>
      )}

      {/* Contextual Floating Bar when smoothly focused right in front of a 3D station */}
      {cameraView !== "overview" &&
        cameraView !== "monitor" &&
        cameraView !== "tv" &&
        cameraView !== "pinboard" &&
        !bookcaseOpen && (
        <div
          className={`neon-focus-bar ${soundOpen ? "above-sound" : ""}`}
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
          {cameraView === "laptop" && (
            <>
              {playingTrack ? (
                <>
                  <span className="neon-focus-track-pill" title={`${playingTrack.title} · ${playingTrack.artist}`}>
                    <span className="study-sound-eq" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>{playingTrack.title}</span>
                  </span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={musicVolume}
                    onChange={(e) => setMusicVolume(Number(e.target.value))}
                    className="neon-sound-vol"
                    aria-label="音乐音量"
                  />
                  <button
                    type="button"
                    className="neon-focus-btn ghost"
                    onClick={() => engineRef.current?.stopMusic()}
                  >
                    暂停
                  </button>
                </>
              ) : (
                <span className="neon-focus-hint">点击屏幕上的任意曲目即可播放</span>
              )}
              <button
                type="button"
                className="neon-focus-btn ghost"
                onClick={() => setSoundOpen((v) => !v)}
              >
                {soundOpen ? "收起白噪音" : "白噪音"}
              </button>
            </>
          )}
        </div>
      )}

      {/* Non-blocking subtle hint caption leaving the real 3D floating switch orb unobstructed */}
      {cameraView === "overview" && (
        <div className="neon-bottom-whisper" aria-hidden="true">
          <span>点击房间前方悬浮光球或窗户可切换昼夜 · 点击电脑屏幕可拉近视角 · 按 R 重置</span>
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
