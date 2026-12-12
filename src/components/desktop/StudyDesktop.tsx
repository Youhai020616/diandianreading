import React, { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  BookRecord,
  BrowserTabSummary,
  DownloadedBookFile,
  DraftRecord,
  LocalWeatherSnapshot,
  NotebookItemKind,
  NotebookRecord,
} from "../../types/desktop";
import type { WeReadAuthRequest } from "../../lib/wereadAuth";
import { IconBookOpen, IconClose, IconRefresh } from "../Icons";
import { RoomStoreButton } from "../roomMarket/RoomStoreButton";
import { fromDownload, rectStyle } from "../roomMarket/renderRoom";
import { PullCordLamp } from "../ui/pull-cord-lamp";
import {
  playWindowToggleSfx,
  resolveSoundKind,
  SOUND_KIND_LABELS,
  SOUND_MODE_OPTIONS,
} from "./studyAmbientAudio";
import { useStudyMusic } from "./StudyMusicContext";
import { StudyBookcaseDrawer } from "./StudyBookcaseDrawer";
import { StudyRoamingDog } from "./StudyRoamingDog";
import {
  clampToThemeWalkableFloor,
  getStudyRoomTheme,
  loadSavedStudyRoomThemeId,
  DEFAULT_STUDY_ROOM_THEME_ID,
  saveStudyRoomThemeId,
  type StudyRoomThemeConfig,
  subscribeStudyRoomTheme,
  type StudyRoomThemeId,
} from "./studyThemes";
import {
  getWeatherGlyph,
  resolveVisualWeather,
  WEATHER_MODE_OPTIONS,
  type DogSummonTarget,
  type RoomLightingState,
  type StudyAtmosphereOverride,
} from "./studyWeather";
import { StudyWindowSkyCanvas } from "./StudyWindowSkyCanvas";
import { StudyRoomArrivalBanner, StudyRoomMapLoader } from "./StudyRoomMapTransition";

const LazyNeonDioramaDesktop = React.lazy(() =>
  import("./NeonDioramaDesktop").then((mod) => ({ default: mod.NeonDioramaDesktop })),
);

interface StudyDesktopProps {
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
  onLibraryPortalTransition?: (phase: "idle" | "walking" | "opening" | "entering") => void;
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

const WEATHER_OVERRIDE_KEY = "diandian.studyWeatherOverride.v2";
const WEATHER_CITY_KEY = "diandian.studyWeatherCity.v1";
const DESK_LAMP_KEY = "diandian.studyDeskLamp.v1";

function loadSavedOverride(): StudyAtmosphereOverride {
  try {
    const raw = window.localStorage.getItem(WEATHER_OVERRIDE_KEY);
    if (
      raw === "auto" ||
      raw === "clear" ||
      raw === "rain" ||
      raw === "storm" ||
      raw === "snow" ||
      raw === "sunset" ||
      raw === "night"
    ) {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return "auto";
}

function loadSavedCity(): string {
  try {
    return window.localStorage.getItem(WEATHER_CITY_KEY) || "";
  } catch {
    return "";
  }
}

function loadSavedDeskLamp(theme: "light" | "dark"): boolean {
  try {
    const raw = window.localStorage.getItem(DESK_LAMP_KEY);
    if (raw === "on") return true;
    if (raw === "off") return false;
  } catch {
    // Ignore storage access errors
  }
  return theme === "dark";
}

function playDeskLampClick(turningOn: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(turningOn ? 640 : 440, now);
    osc.frequency.exponentialRampToValueAtTime(turningOn ? 180 : 120, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 120);
  } catch {
    // Optional audio
  }
}

function formatClock(date: Date): { clock: string; dateLine: string } {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const days = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return {
    clock: `${hh}:${mm}`,
    dateLine: `${date.getMonth() + 1}月${date.getDate()}日 ${days[date.getDay()] ?? ""}`,
  };
}

/**
 * Cinematic Layered Nordic Study Room ("点点书房"):
 * - Coordinate-locked 16:9 studio-illustrated room with 4 pixel-locked global illumination states
 *   (Daylight, Golden Sunset, Night Lamp-On, Night Moonlit Lamp-Off)
 * - Alpha-punched 4-pane oak window backed by 60fps real-location live weather canvas
 * - Tactile interactive hotspots (Desk Lamp, Coffee Mug with live steam, Silver Laptop with live screen,
 *   Open Notebook, Tall Oak Bookcase launching our 60fps 3D BookRailShelf drawer)
 * - Autonomous roaming Golden Retriever walking across the painted oak planks & woven wool rug
 */
const NordicStorybookDesktop: React.FC<StudyDesktopProps & { roomTheme: StudyRoomThemeConfig }> = ({
  roomTheme,
  theme,
  railOpen,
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
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const studyLampRef = useRef<HTMLDivElement | null>(null);
  const weatherPopRef = useRef<HTMLDivElement | null>(null);
  const soundBarRef = useRef<HTMLDivElement | null>(null);
  const summonSeqRef = useRef(1);
  const rippleTimerRef = useRef<number | null>(null);
  const puffTimerRef = useRef<number | null>(null);

  const {
    soundOpen: windowSoundOpen,
    setSoundOpen: setWindowSoundOpen,
    soundMode,
    setSoundMode,
    soundVolume,
    setSoundVolume,
  } = useStudyMusic();

  const layout = roomTheme.layout;
  const box = (name: keyof NonNullable<typeof layout>["hotspots"]) =>
    layout ? rectStyle(layout,layout.hotspots[name]) : undefined;
  const effect = (name: keyof NonNullable<typeof layout>["anchors"]) =>
    layout ? rectStyle(layout,layout.anchors[name]) : undefined;
  const windowRect = layout?.sky.rect;
  const lastStageBoxRef = useRef<{ width: number; height: number; left: number; top: number } | null>(null);
  const [weatherOverride, setWeatherOverride] = useState<StudyAtmosphereOverride>(loadSavedOverride);
  const [customCity, setCustomCity] = useState<string>(loadSavedCity);
  const [cityDraft, setCityDraft] = useState<string>(loadSavedCity);
  const [liveWeather, setLiveWeather] = useState<LocalWeatherSnapshot | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [weatherPopOpen, setWeatherPopOpen] = useState(false);
  const [soundPickerOpen, setSoundPickerOpen] = useState(false);
  const [deskLampOn, setDeskLampOn] = useState<boolean>(() => loadSavedDeskLamp(theme));
  const [bookcaseOpen, setBookcaseOpen] = useState(false);
  const [coffeePuff, setCoffeePuff] = useState(false);
  const [summonTarget, setSummonTarget] = useState<DogSummonTarget | null>(null);
  const [floorRipple, setFloorRipple] = useState<{ xPct: number; yPct: number; id: number } | null>(null);
  const [now, setNow] = useState(() => new Date());

  // Keep the illustrated stage pixel-locked to cover the viewport while preserving both the left desk lamp
  // & full right bookcase — written directly to stageRef.style for zero React re-renders during window resize.
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const stage = stageRef.current;
    if (!vp || !stage) return;
    const update = () => {
      const rect = vp.getBoundingClientRect();
      const cw = Math.max(320, rect.width);
      const ch = Math.max(240, rect.height);
      const { sceneWidth, sceneHeight, essentialSpanX } = roomTheme;
      const essentialFrac = Math.max(0.5, essentialSpanX.right - essentialSpanX.left);
      const essentialMid = (essentialSpanX.left + essentialSpanX.right) * 0.5;

      const scaleCover = Math.max(cw / sceneWidth, ch / sceneHeight);
      const scaleFitEssentialW = cw / (sceneWidth * essentialFrac);

      let width = sceneWidth * scaleCover;
      let height = sceneHeight * scaleCover;

      // When sidebar opens or window narrows, shrink width down to fit the full lamp..bookcase span
      // (with subtle capped vertical fill so zero black bars appear and bookcase is never cut off).
      if (scaleFitEssentialW < scaleCover) {
        const minScaleForHeight = ch / (sceneHeight * 1.18);
        const targetScaleW = Math.max(scaleFitEssentialW, minScaleForHeight);
        width = Math.max(cw, sceneWidth * targetScaleW);
        height = Math.max(ch, sceneHeight * targetScaleW);
      }

      // Community authors place controls anywhere within the stage.
      // Keep all of their coordinates reachable, including in split windows.
      if (roomTheme.layout) { width = cw; height = ch; }
      const rawLeft = cw * 0.5 - width * essentialMid;
      const left = Math.round(Math.min(0, Math.max(cw - width, rawLeft)));
      const top = Math.round((ch - height) * 0.5);
      const nextW = Math.round(width);
      const nextH = Math.round(height);
      const prev = lastStageBoxRef.current;
      if (prev && prev.width === nextW && prev.height === nextH && prev.left === left && prev.top === top) {
        return;
      }
      lastStageBoxRef.current = { width: nextW, height: nextH, left, top };
      stage.style.width = `${nextW}px`;
      stage.style.height = `${nextH}px`;
      stage.style.left = `${left}px`;
      stage.style.top = `${top}px`;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(vp);
    return () => ro.disconnect();
  }, [roomTheme]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setCityDraft(customCity);
  }, [customCity]);

  useEffect(() => {
    if (!weatherPopOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (weatherPopRef.current && !weatherPopRef.current.contains(e.target as Node)) {
        setWeatherPopOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [weatherPopOpen]);

  const fetchWeather = useCallback(async (city: string, forceRefresh = false) => {
    setLoadingWeather(true);
    try {
      const snap = await window.diandian.app.getLocalWeather({
        city: city || undefined,
        forceRefresh,
      });
      setLiveWeather(snap);
    } catch {
      // Non-fatal
    } finally {
      setLoadingWeather(false);
    }
  }, []);

  useEffect(() => {
    void fetchWeather(customCity, false);
    const interval = window.setInterval(() => {
      void fetchWeather(customCity, false);
    }, 15 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [customCity, fetchWeather]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WEATHER_OVERRIDE_KEY, weatherOverride);
    } catch {
      // Ignore
    }
  }, [weatherOverride]);

  useEffect(() => {
    try {
      if (customCity) window.localStorage.setItem(WEATHER_CITY_KEY, customCity);
      else window.localStorage.removeItem(WEATHER_CITY_KEY);
    } catch {
      // Ignore
    }
  }, [customCity]);

  useEffect(() => {
    if (theme === "dark") {
      setDeskLampOn(true);
    } else if (weatherOverride === "night") {
      setWeatherOverride("auto");
    }
  }, [theme, weatherOverride]);

  useEffect(
    () => () => {
      if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
      if (puffTimerRef.current) window.clearTimeout(puffTimerRef.current);
    },
    [],
  );

  const handleToggleDeskLamp = () => {
    setDeskLampOn((prev) => {
      const next = !prev;
      playDeskLampClick(next);
      try {
        window.localStorage.setItem(DESK_LAMP_KEY, next ? "on" : "off");
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const resolvedWeather = useMemo(
    () => resolveVisualWeather(liveWeather, weatherOverride, theme),
    [liveWeather, weatherOverride, theme],
  );

  const activeSoundKind = useMemo(
    () => resolveSoundKind(soundMode, resolvedWeather),
    [soundMode, resolvedWeather],
  );
  const activeSoundLabel = SOUND_KIND_LABELS[activeSoundKind];

  useEffect(() => {
    if (!soundPickerOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (soundBarRef.current && !soundBarRef.current.contains(e.target as Node)) {
        setSoundPickerOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [soundPickerOpen]);

  const handleToggleWindowSound = () => {
    setWindowSoundOpen((prev) => {
      const next = !prev;
      playWindowToggleSfx(next);
      if (!next) setSoundPickerOpen(false);
      return next;
    });
  };

  const isNightRoom = theme === "dark" || weatherOverride === "night";
  const isSunsetRoom =
    !isNightRoom &&
    (resolvedWeather.solarPhase === "sunset" || resolvedWeather.solarPhase === "dawn");
  const isOvercastDay =
    !isNightRoom &&
    (resolvedWeather.condition === "rain" ||
      resolvedWeather.condition === "storm" ||
      resolvedWeather.condition === "snow" ||
      resolvedWeather.condition === "overcast");

  const lightingState: RoomLightingState = isNightRoom
    ? deskLampOn
      ? "night-on"
      : "night-off"
    : isSunsetRoom
      ? "sunset"
      : "day";

  const uniqueBookCount = Math.max(books.length, downloadFiles.length);

  const bookTitles = useMemo(() => {
    const out: string[] = [];
    for (const f of downloadFiles) {
      const t = f.fileName.replace(/\.(epub|pdf|mobi|azw3|txt)$/i, "").trim();
      if (t) out.push(t);
    }
    for (const b of books) {
      if (b.title.trim()) out.push(b.title.trim());
    }
    return out.slice(0, 18);
  }, [books, downloadFiles]);

  const recentBookTitle = bookTitles[0];

  const handleFloorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawNx = (e.clientX - rect.left) / rect.width;
    const rawNy = (e.clientY - rect.top) / rect.height;
    const clamped = clampToThemeWalkableFloor(roomTheme, rawNx, rawNy);
    const seq = summonSeqRef.current++;
    setSummonTarget({ nx: clamped.nx, ny: clamped.ny, seq });
    setFloorRipple({ xPct: clamped.nx * 100, yPct: clamped.ny * 100, id: seq });
    if (rippleTimerRef.current) window.clearTimeout(rippleTimerRef.current);
    rippleTimerRef.current = window.setTimeout(() => setFloorRipple(null), 900);
  };

  const handleCoffeeClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setCoffeePuff(true);
    const seq = summonSeqRef.current++;
    const spot = roomTheme.walkableFloor.deskVisitSpot;
    setSummonTarget({
      nx: spot.nx,
      ny: spot.ny,
      seq,
      note: "闻到热咖啡香啦，我来地毯边陪你看书 ☕",
    });
    if (puffTimerRef.current) window.clearTimeout(puffTimerRef.current);
    puffTimerRef.current = window.setTimeout(() => setCoffeePuff(false), 1800);
  };

  const handleCitySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setWeatherOverride("auto");
    setCustomCity(cityDraft.trim());
    setWeatherPopOpen(false);
  };

  const { clock, dateLine } = formatClock(now);
  const weatherGlyph = getWeatherGlyph(resolvedWeather.condition, resolvedWeather.solarPhase);

  return (
    <div
      ref={viewportRef}
      className={`study-desktop ${roomTheme.cssClass} theme-${theme} lit-${lightingState} ${isOvercastDay ? "is-overcast-day" : ""} ${deskLampOn ? "desk-lamp-on" : ""} ${railOpen ? "" : "rail-collapsed"}`}
      data-room-theme={roomTheme.id}
      aria-label={`点点书房 · ${roomTheme.name}`}
    >
      {/* Frameless macOS window drag bar across top */}
      <div className="study-wall-dragbar" aria-hidden="true" />

      {/* Unified minimal top-left HUD tucked cleanly in ceiling strip above curtain rod */}
      <div className="study-hud-topleft">
        <div className="study-hud-clock" aria-hidden="true">
          <span className="study-hud-clock-time">{clock}</span>
          <span className="study-hud-clock-date">{dateLine}</span>
        </div>

        <RoomStoreButton />
        <div ref={weatherPopRef} className="study-weather-anchor">
          <button
            type="button"
            className="study-weather-chip"
            onClick={() => setWeatherPopOpen((v) => !v)}
            title="点击修改所在城市或切换窗外天气"
          >
            <span className="study-weather-glyph" aria-hidden="true">{weatherGlyph}</span>
            <span className="study-weather-city">{resolvedWeather.city}</span>
            {resolvedWeather.temperatureC !== null && (
              <span className="study-weather-temp">{resolvedWeather.temperatureC}°</span>
            )}
            <span className="study-weather-label">{resolvedWeather.label}</span>
            {weatherOverride === "auto" && resolvedWeather.isLive && (
              <span className="study-weather-live-dot" title="实时当地天气" />
            )}
          </button>

          {weatherPopOpen && (
            <div className="study-weather-popover" role="dialog" aria-label="窗外城市与天气设置">
              <div className="study-weather-pop-head">
                <strong>窗外天气</strong>
                <button
                  type="button"
                  className="study-weather-pop-refresh"
                  onClick={() => {
                    setWeatherOverride("auto");
                    void fetchWeather(customCity, true);
                  }}
                  disabled={loadingWeather}
                  title="刷新实时天气"
                >
                  <IconRefresh size={11} className={loadingWeather ? "spin" : undefined} />
                  <span>{loadingWeather ? "更新中" : "刷新"}</span>
                </button>
              </div>

              <form className="study-weather-city-form" onSubmit={handleCitySubmit}>
                <input
                  type="text"
                  value={cityDraft}
                  onChange={(e) => setCityDraft(e.target.value)}
                  placeholder="留空自动定位，或输入城市如 上海/北京"
                />
                <button type="submit">确定</button>
              </form>

              {customCity && (
                <button
                  type="button"
                  className="study-weather-auto-btn"
                  onClick={() => {
                    setCityDraft("");
                    setWeatherOverride("auto");
                    setCustomCity("");
                    setWeatherPopOpen(false);
                  }}
                >
                  恢复自动识别所在城市
                </button>
              )}

              <div className="study-weather-mode-grid" role="group" aria-label="天气模式">
                {WEATHER_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`study-weather-mode-btn ${weatherOverride === opt.id ? "active" : ""}`}
                    onClick={() => setWeatherOverride(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Unified Coordinate-Locked 16:9 Illustrated Study Room Stage */}
      <div
        ref={stageRef}
        className="study-scene-stage"
      >
        {/* Tactile Ceiling Pull-Cord Lamp hanging cleanly in the open wall space between right curtain & oak bookcase */}
        <div
          ref={studyLampRef}
          className="study-stage-lamp-mount" style={effect("ceilingLamp")}
          title={theme === "light" ? "拉绳关灯 · 切换夜读书房" : "拉绳开灯 · 切换白昼书房"}
        >
          <PullCordLamp
            size="fill"
            shade="dome"
            bulb="clear"
            finish="theme"
            cord={0.85}
            warmth={2650}
            sound
            on={theme === "light"}
            onChange={(nextOn) => onToggleTheme(nextOn, studyLampRef.current)}
            label={theme === "light" ? "拉绳切换夜读书房" : "拉绳切换白昼书房"}
          />
        </div>
        {/* Layer 0: 60fps Live Real-Location Weather Canvas + 3D Swinging Glass Casement Sashes */}
        <div style={box("window")} className={`study-window-sky-slot ${windowSoundOpen ? "is-open" : ""}`}>
          <StudyWindowSkyCanvas weather={resolvedWeather} windowOpen={windowSoundOpen} pixelated={layout?.sky.preset === "pixel-v1"} />
          <div className="study-window-closed-glare" aria-hidden="true" />
          <div className="study-window-casements" aria-hidden="true">
            <div className="study-casement-leaf is-left">
              <span className="study-casement-pane" />
              <span className="study-casement-pane" />
            </div>
            <div className="study-casement-leaf is-right">
              <span className="study-casement-pane" />
              <span className="study-casement-pane" />
            </div>
          </div>
        </div>

        {/* Layer 1: 4 Pixel-Locked Global Illumination Room Layers (smooth crossfade, zero jitter) */}
        <img
          src={roomTheme.assets.day}
          alt=""
          loading="eager"
          decoding="sync"
          draggable={false}
          className={`study-room-layer ${lightingState === "day" ? "is-active" : ""}`}
        />
        <img
          src={roomTheme.assets.sunset}
          alt=""
          loading="eager"
          decoding="sync"
          draggable={false}
          className={`study-room-layer ${lightingState === "sunset" ? "is-active" : ""}`}
        />
        <img
          src={roomTheme.assets.nightOn}
          alt=""
          loading="eager"
          decoding="sync"
          draggable={false}
          className={`study-room-layer ${lightingState === "night-on" ? "is-active" : ""}`}
        />
        <img
          src={roomTheme.assets.nightOff}
          alt=""
          loading="eager"
          decoding="sync"
          draggable={false}
          className={`study-room-layer ${lightingState === "night-off" ? "is-active" : ""}`}
        />

        {/* Soft atmospheric mood wash for daytime rain / storm / snow */}
        <div className="study-room-weather-tint" aria-hidden="true" />

        {/* Subtle warm bulb & tabletop glow when desk lamp is turned ON during daytime or sunset */}
        {!isNightRoom && deskLampOn && (
          <div className="study-day-lamp-glow" style={layout ? {background: `radial-gradient(ellipse 13% 18% at ${effect("bulb")?.left} ${effect("bulb")?.top}, #ffe4a3a3, transparent)`} : undefined} aria-hidden="true" />
        )}

        {/* Layer 2: Ambient micro-life details anchored to exact painted objects */}
        {/* Rising steam wisps directly above the painted coffee mug */}
        <div style={effect("steam")} className={`study-mug-steam-anchor ${coffeePuff ? "is-puffed" : ""}`} aria-hidden="true">
          <span />
          <span />
          <span />
        </div>

        {/* Perspective-matched illustrated reading layout inside the painted MacBook screen (crisp at all sizes) */}
        <div className="study-laptop-screen-overlay" style={effect("screen")} aria-hidden="true">
          <div className="study-mini-os-bar">
            <span className="study-mini-os-dots">
              <i />
              <i />
              <i />
            </span>
          </div>
          <div className="study-mini-os-canvas">
            <span className="study-mini-os-sidebar">
              <i />
              <i />
              <i />
            </span>
            <span className="study-mini-os-page">
              <b className="study-mini-os-accent" />
              <i style={{ width: "84%" }} />
              <i style={{ width: "92%" }} />
              <i style={{ width: "68%" }} />
              <i style={{ width: "78%" }} />
            </span>
          </div>
        </div>

        {/* Layer 3: Interactive Room Hotspots (exact measured 16:9 bounding boxes) */}
        {/* 3a. Clickable Open Floor & Woven Wool Rug to summon Golden Retriever */}
        <div
          className="study-hotspot-floor" style={layout ? rectStyle(layout, layout.pet.floor) : undefined}
          onClick={handleFloorClick}
          title="点击木地板或地毯招呼小金毛跑过来"
        />

        {floorRipple && (
          <span
            key={floorRipple.id}
            className="study-floor-ripple"
            style={{ left: `${floorRipple.xPct}%`, top: `${floorRipple.yPct}%` }}
            aria-hidden="true"
          />
        )}

        {/* 3b. Interactive Window: click to "推窗听声" (3D casement swing + indoor breeze + ambient audio) */}
        {windowSoundOpen && (
          <>
            <div className="study-window-indoor-glow" style={box("window")} aria-hidden="true" />
            <div className="study-window-breeze-ribbons" style={box("window")} aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <i className="study-breeze-mote m1" />
              <i className="study-breeze-mote m2" />
              <i className="study-breeze-mote m3" />
              <i className="study-breeze-mote m4" />
              <i className="study-breeze-mote m5" />
            </div>
          </>
        )}

        <button
          type="button"
          style={box("window")} className={`study-hotspot study-hotspot-window ${windowSoundOpen ? "is-open" : ""}`}
          onClick={handleToggleWindowSound}
          aria-pressed={windowSoundOpen}
          aria-label={windowSoundOpen ? `关上窗（停止${activeSoundLabel}）` : `推开窗听${activeSoundLabel}`}
        >
          {!weatherPopOpen && (
            <span className="study-hotspot-tip">
              {windowSoundOpen ? `轻点关窗 · 静音` : `推开窗 · 听窗外${activeSoundLabel}`}
            </span>
          )}
        </button>

        {/* Sleek Windowsill Acoustic Control Pill (appears cleanly ONLY while the window is open) */}
        {windowSoundOpen && (
          <div
            ref={soundBarRef}
            className="study-window-soundbar" style={layout && windowRect ? rectStyle(layout,[windowRect[0]+windowRect[2]/2, windowRect[1]+windowRect[3]]) : undefined}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className={`study-soundbar-mode ${soundPickerOpen ? "active" : ""}`}
              onClick={() => setSoundPickerOpen((v) => !v)}
              title="切换窗外白噪音音效"
            >
              <span className="study-eq-bars" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>{soundMode === "auto" ? `随天气 · ${activeSoundLabel}` : activeSoundLabel}</span>
            </button>

            <input
              type="range"
              className="study-soundbar-slider"
              min={0.08}
              max={1}
              step={0.02}
              value={soundVolume}
              onChange={(e) => setSoundVolume(Number(e.target.value))}
              aria-label="窗外白噪音音量"
              title={`音量 ${Math.round(soundVolume * 100)}%`}
            />

            <button
              type="button"
              className="study-soundbar-close"
              onClick={handleToggleWindowSound}
              title="关上窗户"
              aria-label="关上窗户"
            >
              <IconClose size={11} />
            </button>

            {soundPickerOpen && (
              <div className="study-sound-picker" role="group" aria-label="选择伴读白噪音">
                {SOUND_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`study-sound-opt ${soundMode === opt.id ? "active" : ""}`}
                    onClick={() => {
                      setSoundMode(opt.id);
                      setSoundPickerOpen(false);
                    }}
                  >
                    <span aria-hidden="true">{opt.glyph}</span>
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3c. Articulated Brass Desk Lamp Hotspot */}
        <button
          type="button"
          className="study-hotspot study-hotspot-lamp" style={box("lamp")}
          onClick={handleToggleDeskLamp}
          aria-pressed={deskLampOn}
          aria-label={deskLampOn ? "关闭书桌台灯" : "打开书桌台灯"}
        >
          <span className="study-hotspot-tip">
            {deskLampOn ? "轻点关台灯" : "轻点开台灯 · 暖光"}
          </span>
        </button>

        {/* 3d. Ceramic Coffee Mug Hotspot */}
        <button
          type="button"
          className="study-hotspot study-hotspot-mug" style={box("mug")}
          onClick={handleCoffeeClick}
          aria-label="喝口热咖啡并叫小金毛过来"
        >
          <span className="study-hotspot-tip">
            {coffeePuff ? "热咖啡续杯啦 ☕" : "热咖啡 · 叫小金毛过来"}
          </span>
        </button>

        {/* 3e. Silver MacBook Laptop Hotspot + Hover Quick Actions */}
        <div className="study-hotspot-laptop-group" style={box("laptop")}>
          <button
            type="button"
            className="study-hotspot study-hotspot-laptop"
            onClick={onOpenBrowser}
            aria-label="点击电脑打开阅读窗"
          >
            <span className="study-hotspot-tip">
              {recentBookTitle ? `打开阅读窗 · 《${recentBookTitle.slice(0, 12)}》` : "打开阅读窗 · 继续阅读"}
            </span>
          </button>
          <div className="study-laptop-quickpills">
            <button type="button" onClick={onOpenDiscover}>搜书</button>
            <button type="button" onClick={onOpenNotes}>笔记</button>
          </div>
        </div>

        {/* 3f. Open Cream Notebook & Brass Pen Hotspot */}
        <button
          type="button"
          className="study-hotspot study-hotspot-notebook" style={box("notebook")}
          onClick={onOpenDrafts}
          aria-label="打开创作草稿"
        >
          <span className="study-hotspot-tip">
            {drafts.length > 0 ? `创作草稿 · ${drafts.length} 篇` : "打开笔记本写草稿"}
          </span>
        </button>

        {/* 3g. Tall Built-In White-Oak Bookcase Hotspot -> Launches Interactive 60fps 3D Shelf Drawer */}
        <button
          type="button"
          className="study-hotspot study-hotspot-bookcase" style={box("bookcase")}
          onClick={() => setBookcaseOpen(true)}
          aria-label={`打开我的 3D 书柜（共 ${uniqueBookCount} 本书）`}
        >
          <span className="study-bookcase-pill">
            <IconBookOpen size={12} />
            <span>我的书架 · {uniqueBookCount} 本</span>
          </span>
          <span className="study-hotspot-tip">点开 3D 实体翻书架与主题文件夹</span>
        </button>

        {/* Layer 4: Autonomous Roaming Golden Retriever on the painted floor & woven wool rug */}
        <StudyRoamingDog
          roomTheme={roomTheme}
          weather={resolvedWeather}
          lightingState={lightingState}
          bookTitles={bookTitles}
          summonTarget={summonTarget}
          onOpenAi={onOpenAi}
        />
      </div>

      {/* Non-blocking RPG Area Arrival Banner on entering Nordic Illustrated Study Room */}
      <StudyRoomArrivalBanner
        visible={true}
        theme={theme}
        destination="overview"
        bookCount={uniqueBookCount}
      />

      {/* Layer 5: Interactive Full-Size 60fps 3D Oak Bookcase Focus Drawer */}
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

/**
 * Study Room Theme Host: routes between registered desktop room themes
 * (Theme #1 "暖木绘本" illustrated 2.5D room vs Theme #2 "霓虹微缩书房" Three.js 3D isometric diorama)
 * and reacts live to theme switches from 「连接与偏好 → 书房主题」.
 */
export const StudyDesktop: React.FC<StudyDesktopProps> = (props) => {
  const [roomThemeId, setRoomThemeId] = useState<StudyRoomThemeId>(loadSavedStudyRoomThemeId);

  const [download, setDownload] = useState<StudyRoomThemeConfig | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => subscribeStudyRoomTheme(id => {
    setRoomThemeId(id);
    setRevision(n=>n+1);
  }), []);
  useEffect(() => {
    if (!roomThemeId.startsWith("market:")) { setDownload(null); return; }
    let closed = false;
    let loaded: StudyRoomThemeConfig | undefined;
    const id = roomThemeId.slice(7);
    let sha256: string | undefined;
    const unsubscribe = window.diandian.roomMarket.onDisabled(disabled => {
      if (disabled.some(item => item.id === id &&
        (!loaded || item.version === loaded.layout?.version && item.sha256 === sha256))) {
        setDownload(null);
        setRevision(n => n + 1);
      }
    });
    void window.diandian.roomMarket.load(id).then(data => {
      if (closed) return;
      sha256 = data.sha256;
      loaded = fromDownload(data);
      setDownload(loaded);
      if (data.notice) props.onNotify?.(data.notice, "info");
    }).catch((e: unknown) => {
      if (closed) return;
      setDownload(null);
      if (e instanceof Error && e.message.includes("[ROOM_DISABLED]")) {
        saveStudyRoomThemeId(DEFAULT_STUDY_ROOM_THEME_ID);
        props.onNotify?.("此书房版本已紧急停用，已切换到暖木绘本。可在商店查看其他版本。", "error");
      } else {
        props.onNotify?.("未能恢复下载的书房，已临时切换到暖木绘本，请在商店重新下载", "error");
      }
    });
    return () => {
      unsubscribe();
      closed = true;
      if (loaded) Object.values(loaded.assets).forEach(url => URL.revokeObjectURL(url));
    };
  }, [roomThemeId, revision]);

  if (roomThemeId === "neon-diorama") {
    const fallbackBookCount = Math.max(props.books.length, props.downloadFiles.length);
    const fallbackRecentTitle =
      props.downloadFiles[0]?.fileName.replace(/\.(epub|pdf|mobi|azw3|txt)$/i, "").trim() ||
      props.books[0]?.title?.trim() ||
      undefined;
    return (
      <Suspense
        fallback={
          <div className="neon-diorama-loading" aria-busy="true">
            <StudyRoomMapLoader
              theme={props.theme}
              progress={12}
              stageText="正在推开书房木门…"
              destination={props.focusRequest?.view === "laptop" ? "laptop" : "overview"}
              bookCount={fallbackBookCount}
              draftCount={props.drafts.length}
              notebookCount={props.notebooks.length}
              recentBookTitle={fallbackRecentTitle}
            />
          </div>
        }
      >
        <LazyNeonDioramaDesktop {...props} />
      </Suspense>
    );
  }

  const room = download?.id === roomThemeId ? download : getStudyRoomTheme(roomThemeId);
  return <NordicStorybookDesktop key={room.id} {...props} roomTheme={room} />;
};
