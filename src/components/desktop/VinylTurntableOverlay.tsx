import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { NeteasePlaylistSummary } from "../../types/desktop";
import { IconClose, IconFolder, IconPlus, IconQrCode, IconRefresh, IconSearch, IconTrash } from "../Icons";
import {
  CURATED_TRACKS,
  formatAudioTime,
  NETEASE_RECOMMEND_ID,
  QUICK_BILIBILI_THEMES,
  QUICK_NETEASE_PLAYLISTS,
  QUICK_SPOTIFY_PLAYLISTS,
  SOURCE_LABELS,
  useStudyMusic,
  type VinylPlayMode,
} from "./StudyMusicContext";
import { playTonearmNeedleSfx } from "./vinylCrackleAudio";
import { computeTonearmAngle, formatSliderPercent, isLyricCreditLine } from "./vinylHelpers";

export type {
  VinylNowPlayingSnapshot,
  VinylPlayMode,
  VinylSourceTab,
  VinylTrackItem,
} from "./StudyMusicContext";

interface VinylTurntableOverlayProps {
  visible: boolean;
  onExit: () => void;
}

const PlayModeIcon: React.FC<{ mode: VinylPlayMode }> = ({ mode }) => {
  if (mode === "shuffle") {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 3h5v5" />
        <path d="M4 20 21 3" />
        <path d="M21 16v5h-5" />
        <path d="m15 15 6 6" />
        <path d="M4 4l5 5" />
      </svg>
    );
  }
  if (mode === "single") {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m17 2 4 4-4 4" />
        <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
        <path d="m7 22-4-4 4-4" />
        <path d="M21 13v1a4 4 0 0 1-4 4H3" />
        <path d="M11.6 10.2 12.6 9.4v5.2" />
      </svg>
    );
  }
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    </svg>
  );
};

const VolumeIcon: React.FC<{ volume: number }> = ({ volume }) => {
  if (volume <= 0.001) {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H2v6h4l5 4V5Z" />
        <path d="m22 9-6 6" />
        <path d="m16 9 6 6" />
      </svg>
    );
  }
  if (volume < 0.5) {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H2v6h4l5 4V5Z" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      </svg>
    );
  }
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.8 5.5a9.5 9.5 0 0 1 0 13" />
    </svg>
  );
};

const VinylEqBars: React.FC<{ playing: boolean }> = ({ playing }) => (
  <span className={`vinyl-eq-bars ${playing ? "is-playing" : ""}`} aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);

const ExternalOpenIcon: React.FC = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 4h6v6" />
    <path d="M10 14 20 4" />
    <path d="M20 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4" />
  </svg>
);

const FadeChipsRibbon: React.FC<{
  depKey: string | number;
  visible: boolean;
  children: React.ReactNode;
}> = ({ depKey, visible, children }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [fade, setFade] = useState<{ left: boolean; right: boolean }>({ left: false, right: false });

  const updateFade = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 2) {
      setFade((prev) => (prev.left || prev.right ? { left: false, right: false } : prev));
      return;
    }
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft < maxScroll - 4;
    setFade((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const raf = window.requestAnimationFrame(updateFade);
    return () => window.cancelAnimationFrame(raf);
  }, [depKey, visible, updateFade]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      const el = ref.current;
      if (!el || el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        el.scrollLeft += e.deltaY * 0.85;
        updateFade();
      }
    },
    [updateFade],
  );

  const maskClass =
    fade.left && fade.right ? "mask-both" : fade.left ? "mask-left" : fade.right ? "mask-right" : "";

  return (
    <div ref={ref} className={`vinyl-ne-chips ${maskClass}`} onScroll={updateFade} onWheel={handleWheel}>
      {children}
    </div>
  );
};

/**
 * Boutique 3D-Laptop Interactive Vinyl Turntable UI.
 * Pure synchronized view over the persistent App-level <StudyMusicProvider>, so leaving
 * the 3D Study Room never interrupts playback, queue, lyrics, NetEase sessions, or ambient audio.
 */
export const VinylTurntableOverlay: React.FC<VinylTurntableOverlayProps> = ({
  visible,
  onExit,
}) => {
  const {
    activeTab,
    setActiveTab,
    currentTrack,
    isPlaying,
    isLoadingTrack,
    currentTime,
    duration,
    volume,
    setVolume,
    playMode,
    cyclePlayMode,
    vinylCrackle,
    toggleVinylCrackle,
    lyrics,
    activeLyricIndex,
    activeLyricText,
    playTrack,
    togglePlayPause,
    stepTrack,
    seekTo,
    localTracks,
    importingLocal,
    importLocal,
    removeLocalTrack,
    neteaseAccount,
    pinnedPlaylists,
    userPlaylists,
    activePlaylistName,
    activePlaylistId,
    activePlaylistCoverUrl,
    neteaseTracks,
    neteaseInput,
    setNeteaseInput,
    neteaseLoading,
    qrState,
    loadNeteaseRecommended,
    loadNeteasePlaylist,
    submitNeteaseInput,
    startNeteaseQr,
    cancelNeteaseQr,
    logoutNetease,
    removePinnedPlaylist,
    pinnedBilibiliPlaylists,
    activeBiliId,
    activeBiliName,
    biliTracks,
    biliInput,
    setBiliInput,
    biliLoading,
    loadBilibiliTheme,
    loadBilibiliSource,
    submitBilibiliInput,
    removePinnedBilibiliPlaylist,
    pinnedSpotifyPlaylists,
    activeSpotifyId,
    activeSpotifyName,
    activeSpotifyWebUrl,
    spotifyTracks,
    spotifyInput,
    setSpotifyInput,
    spotifyLoading,
    spotifyDesktopStatus,
    spotifyPlaybackMode,
    setSpotifyPlaybackMode,
    spotifyUsingDesktop,
    loadSpotifyPlaylist,
    submitSpotifyInput,
    removePinnedSpotifyPlaylist,
    openSpotifyExternal,
  } = useStudyMusic();

  const lyricListRef = useRef<HTMLDivElement | null>(null);
  const lastNonZeroVolRef = useRef<number>(0.72);
  const neteaseAutoLoadedRef = useRef(false);
  const biliAutoLoadedRef = useRef(false);
  const spotifyAutoLoadedRef = useRef(false);
  const [leftView, setLeftView] = useState<"vinyl" | "lyrics">("vinyl");
  const [platterHovered, setPlatterHovered] = useState(false);
  const [neShelfOpen, setNeShelfOpen] = useState(false);

  useEffect(() => {
    if (volume > 0.01) {
      lastNonZeroVolRef.current = volume;
    }
  }, [volume]);

  useEffect(() => {
    if (
      activeTab === "netease" &&
      !neteaseAutoLoadedRef.current &&
      !qrState?.open &&
      neteaseTracks.length === 0 &&
      !neteaseLoading
    ) {
      neteaseAutoLoadedRef.current = true;
      void loadNeteaseRecommended();
    }
  }, [activeTab, loadNeteaseRecommended, neteaseLoading, neteaseTracks.length, qrState?.open]);

  useEffect(() => {
    if (activeTab === "bilibili" && !biliAutoLoadedRef.current && biliTracks.length === 0 && !biliLoading) {
      biliAutoLoadedRef.current = true;
      const firstTheme = QUICK_BILIBILI_THEMES[0];
      if (firstTheme) void loadBilibiliTheme(firstTheme.id);
    }
  }, [activeTab, biliLoading, biliTracks.length, loadBilibiliTheme]);

  useEffect(() => {
    if (
      activeTab === "spotify" &&
      !spotifyAutoLoadedRef.current &&
      spotifyTracks.length === 0 &&
      !spotifyLoading
    ) {
      spotifyAutoLoadedRef.current = true;
      const firstPl = QUICK_SPOTIFY_PLAYLISTS[0];
      if (firstPl) void loadSpotifyPlaylist(firstPl.id, false);
    }
  }, [activeTab, loadSpotifyPlaylist, spotifyLoading, spotifyTracks.length]);

  useEffect(() => {
    if (leftView !== "lyrics" || activeLyricIndex < 0) return;
    const container = lyricListRef.current;
    const target = container?.children[activeLyricIndex] as HTMLElement | undefined;
    if (target && container) {
      const top = target.offsetTop - container.clientHeight * 0.42 + target.clientHeight * 0.5;
      container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }, [activeLyricIndex, leftView]);

  const likedNeteasePlaylist = useMemo(
    () => userPlaylists.find((pl) => pl.isLiked) ?? userPlaylists[0] ?? null,
    [userPlaylists],
  );

  const pinnedOnlyNeteasePlaylists = useMemo(() => {
    const userIds = new Set(userPlaylists.map((u) => u.id));
    return pinnedPlaylists.filter((p) => !userIds.has(p.id));
  }, [pinnedPlaylists, userPlaylists]);

  const totalNeteaseShelfCount = useMemo(
    () => userPlaylists.length + pinnedOnlyNeteasePlaylists.length + QUICK_NETEASE_PLAYLISTS.length,
    [pinnedOnlyNeteasePlaylists.length, userPlaylists.length],
  );

  const activeNeteaseCover = useMemo(() => {
    if (activePlaylistCoverUrl) return activePlaylistCoverUrl;
    if (!activePlaylistId) return "";
    const match =
      userPlaylists.find((p) => p.id === activePlaylistId) ??
      pinnedPlaylists.find((p) => p.id === activePlaylistId);
    return match?.coverUrl ?? "";
  }, [activePlaylistCoverUrl, activePlaylistId, pinnedPlaylists, userPlaylists]);

  const handlePlatterToggle = useCallback(() => {
    playTonearmNeedleSfx(!isPlaying);
    togglePlayPause();
  }, [isPlaying, togglePlayPause]);

  const handleToggleMute = useCallback(() => {
    if (volume > 0.01) {
      lastNonZeroVolRef.current = volume;
      setVolume(0);
    } else {
      setVolume(lastNonZeroVolRef.current > 0.05 ? lastNonZeroVolRef.current : 0.72);
    }
  }, [setVolume, volume]);

  const baseTonearmAngle = computeTonearmAngle(isPlaying, currentTime, duration);
  const tonearmAngle = !isPlaying && platterHovered ? baseTonearmAngle + 2.8 : baseTonearmAngle;
  const maxDuration = Math.max(1, duration);
  const clampedCurrent = Math.min(currentTime, maxDuration);
  const progressPct = formatSliderPercent(clampedCurrent, maxDuration);
  const volumePct = formatSliderPercent(volume, 1);

  const playModeTitle =
    playMode === "list" ? "列表循环" : playMode === "single" ? "单曲循环" : "随机播放";

  const currentSourceBadge = currentTrack
    ? currentTrack.source === "spotify"
      ? spotifyUsingDesktop
        ? "Spotify 完整版"
        : "Spotify 30s 试听"
      : SOURCE_LABELS[currentTrack.source]
    : "";

  const spotifyDesktopModeActive =
    spotifyPlaybackMode === "desktop" && spotifyDesktopStatus.canRemoteControl;

  return (
    <div className={`vinyl-deck-root ${visible ? "is-open" : ""}`}>
      {/* Subtle embedded laptop screen glass sheen & inner vignette */}
      <div className="vinyl-screen-glass" aria-hidden="true" />

      {/* Top Header Bar */}
      <header className="vinyl-topbar">
        <div className="vinyl-brand">
          <span className={`vinyl-brand-badge ${isPlaying ? "is-playing" : ""}`} aria-hidden="true">
            <span className="vinyl-brand-dot" />
          </span>
          <strong>点点黑胶台</strong>
        </div>

        <nav className="vinyl-tabs" role="tablist" aria-label="音乐来源">
          {(
            [
              { id: "curated", label: "书房精选" },
              { id: "netease", label: "网易云" },
              { id: "bilibili", label: "B 站" },
              { id: "spotify", label: "Spotify" },
              { id: "local", label: `本地${localTracks.length > 0 ? ` (${localTracks.length})` : ""}` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`vinyl-tab ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          className="vinyl-exit-btn"
          onClick={onExit}
          title="返回 3D 书房全景（音乐会在后台继续播放 · Esc）"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m12 19-7-7 7-7" />
            <path d="M19 12H5" />
          </svg>
          <span>返回书房</span>
        </button>
      </header>

      {/* Main Split Stage: Left Vinyl Turntable / Lyrics, Right Tracklist */}
      <div className="vinyl-body">
        {/* Left: Spinning Vinyl Turntable & Controls */}
        <section className="vinyl-stage-left">
          {/* Dynamic Cover-Driven Ambient Halo */}
          <div className={`vinyl-cover-ambient ${currentTrack?.coverUrl ? "is-active" : ""}`} aria-hidden="true">
            {currentTrack?.coverUrl && (
              <img
                src={currentTrack.coverUrl}
                alt=""
                className="vinyl-cover-ambient-img"
                referrerPolicy="no-referrer"
                draggable={false}
              />
            )}
          </div>

          <div className="vinyl-stage-top">
            <div className="vinyl-view-toggle">
              <button
                type="button"
                className={`vinyl-mini-pill ${leftView === "vinyl" ? "active" : ""}`}
                onClick={() => setLeftView("vinyl")}
              >
                黑胶唱盘
              </button>
              <button
                type="button"
                className={`vinyl-mini-pill ${leftView === "lyrics" ? "active" : ""}`}
                onClick={() => setLeftView("lyrics")}
              >
                歌词{lyrics.length > 0 ? ` (${lyrics.length})` : ""}
              </button>
            </div>

            <button
              type="button"
              className={`vinyl-crackle-btn ${vinylCrackle ? "is-on" : ""}`}
              onClick={toggleVinylCrackle}
              aria-pressed={vinylCrackle}
              title={vinylCrackle ? "关闭复古黑胶沙沙底噪" : "开启复古黑胶沙沙底噪（播放时轻柔生效）"}
            >
              <span className="vinyl-crackle-dot" aria-hidden="true" />
              <span>底噪</span>
            </button>
          </div>

          {leftView === "vinyl" ? (
            <div
              className={`vinyl-platter-area ${isPlaying ? "is-playing" : ""} ${isLoadingTrack ? "is-loading" : ""}`}
              onClick={handlePlatterToggle}
              onMouseEnter={() => setPlatterHovered(true)}
              onMouseLeave={() => setPlatterHovered(false)}
              role="button"
              tabIndex={0}
              aria-label={isPlaying ? "抬起唱针暂停唱片" : "放下唱针开始播放"}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  handlePlatterToggle();
                }
              }}
            >
              {/* Metallic Platter Base with Stroboscope Rim */}
              <div className={`vinyl-platter-ring ${isPlaying ? "is-playing" : ""}`}>
                <div className="vinyl-platter-strobe" aria-hidden="true" />

                {/* Rotating Vinyl Record */}
                <div className={`vinyl-disc ${isPlaying ? "is-spinning" : ""}`}>
                  <div className="vinyl-grooves" aria-hidden="true" />
                  <div className="vinyl-label">
                    {currentTrack?.coverUrl ? (
                      <img
                        src={currentTrack.coverUrl}
                        alt=""
                        className="vinyl-cover-img"
                        referrerPolicy="no-referrer"
                        draggable={false}
                      />
                    ) : (
                      <div className="vinyl-label-fallback">
                        <span>点点</span>
                        <small>VINYL</small>
                      </div>
                    )}
                    <span className="vinyl-spindle" aria-hidden="true" />
                  </div>
                </div>

                {/* Stationary Anisotropic Light Sheen (physically decoupled from disc rotation) */}
                <div className="vinyl-sheen" aria-hidden="true" />
              </div>

              {/* Precision Articulated Brass SVG Tonearm (tracks playback progress across grooves) */}
              <svg
                className="vinyl-tonearm-svg"
                viewBox="0 0 192 174"
                fill="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="vinylBrassRod" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#926f3c" />
                    <stop offset="45%" stopColor="#f5e0b8" />
                    <stop offset="100%" stopColor="#6c5128" />
                  </linearGradient>
                  <radialGradient id="vinylBrassBase" cx="35%" cy="32%" r="68%">
                    <stop offset="0%" stopColor="#484152" />
                    <stop offset="58%" stopColor="#24202c" />
                    <stop offset="100%" stopColor="#121017" />
                  </radialGradient>
                  <radialGradient id="vinylPivotCap" cx="35%" cy="32%" r="68%">
                    <stop offset="0%" stopColor="#fae7bf" />
                    <stop offset="62%" stopColor="#b1884b" />
                    <stop offset="100%" stopColor="#4a371c" />
                  </radialGradient>
                  <linearGradient id="vinylHeadshell" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#403a4c" />
                    <stop offset="100%" stopColor="#18151f" />
                  </linearGradient>
                  <filter id="vinylArmShadow" x="-30%" y="-20%" width="160%" height="160%">
                    <feDropShadow dx="1.5" dy="3.5" stdDeviation="2.4" floodColor="#000000" floodOpacity="0.62" />
                  </filter>
                </defs>

                {/* Fixed Tonearm Rest Post */}
                <g opacity="0.88">
                  <circle cx="164" cy="123" r="5" fill="#1b1822" stroke="rgba(245, 224, 184, 0.25)" strokeWidth="1" />
                  <path d="M160.5 122h7" stroke="#c89e5d" strokeWidth="1.8" strokeLinecap="round" />
                </g>

                {/* Fixed Gimbal Plinth Base */}
                <circle cx="167" cy="30" r="15.5" fill="url(#vinylBrassBase)" stroke="rgba(245, 224, 184, 0.28)" strokeWidth="1.2" />
                <circle cx="167" cy="30" r="12" fill="none" stroke="rgba(245, 224, 184, 0.14)" strokeWidth="0.8" strokeDasharray="2 2.5" />

                {/* Rotating Tonearm Assembly (pivots around 167, 30) */}
                <g
                  className="vinyl-tonearm-arm"
                  filter="url(#vinylArmShadow)"
                  style={{ transform: `rotate(${tonearmAngle}deg)` }}
                >
                  {/* Rear Counterweight */}
                  <rect x="161.2" y="10.5" width="11.6" height="9.2" rx="2.4" fill="url(#vinylBrassBase)" stroke="#c79e5c" strokeWidth="1" />
                  <line x1="162.5" y1="15.1" x2="171.5" y2="15.1" stroke="rgba(245, 224, 184, 0.45)" strokeWidth="0.9" />
                  <rect x="165.5" y="19.5" width="3" height="5" fill="url(#vinylBrassRod)" />

                  {/* J-Curved Brass Arm Tube */}
                  <path
                    d="M167 30 L167 92 Q167 108 159.5 120.5"
                    stroke="url(#vinylBrassRod)"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />

                  {/* Gimbal Pivot Bearing Cap */}
                  <circle cx="167" cy="30" r="7.2" fill="url(#vinylPivotCap)" stroke="#231c12" strokeWidth="1.2" />
                  <circle cx="167" cy="30" r="2.2" fill="#2d2417" />

                  {/* Angled Cartridge Headshell + Finger Lift + Stylus Indicator */}
                  <g transform="translate(158 122) rotate(22)">
                    {/* Metallic Finger Lift */}
                    <path d="M5.5 3.5 C10 3.5 12 1.2 12.6 -0.8" stroke="#e9cfa0" strokeWidth="1.2" strokeLinecap="round" />
                    {/* Headshell Body */}
                    <rect x="-5.5" y="-1" width="11" height="17.5" rx="2.6" fill="url(#vinylHeadshell)" stroke="rgba(245, 224, 184, 0.56)" strokeWidth="1" />
                    {/* Brass Accent Screws */}
                    <circle cx="-2.2" cy="4.2" r="0.9" fill="#e9cfa0" />
                    <circle cx="2.2" cy="4.2" r="0.9" fill="#e9cfa0" />
                    {/* Stylus Tip Glow */}
                    <circle
                      cx="0"
                      cy="13.2"
                      r="1.5"
                      fill={isPlaying ? "#f59e0b" : "#94a3b8"}
                      opacity={isPlaying ? 0.95 : 0.65}
                    />
                  </g>
                </g>
              </svg>

              {/* Soft In-Stage Hover Pill (replaces harsh native OS gray tooltip) */}
              <span className={`vinyl-platter-hint ${platterHovered ? "is-visible" : ""}`} aria-hidden="true">
                {isPlaying ? "抬起唱针 · 暂停" : "放下唱针 · 播放"}
              </span>
            </div>
          ) : (
            <div className="vinyl-lyrics-stage">
              {currentTrack && (
                <button
                  type="button"
                  className="vinyl-lyrics-mini-bar"
                  onClick={() => setLeftView("vinyl")}
                  title="切回黑胶唱盘视图"
                >
                  <span className={`vinyl-mini-disc ${isPlaying ? "is-spinning" : ""}`}>
                    {currentTrack.coverUrl ? (
                      <img src={currentTrack.coverUrl} alt="" referrerPolicy="no-referrer" draggable={false} />
                    ) : (
                      <span className="vinyl-mini-disc-dot" />
                    )}
                  </span>
                  <span className="vinyl-lyrics-mini-text">
                    <strong>{currentTrack.title}</strong>
                    <small>{currentTrack.artist}</small>
                  </span>
                  <span className="vinyl-lyrics-back">回唱盘</span>
                </button>
              )}
              <div ref={lyricListRef} className="vinyl-lyrics-box">
                {lyrics.length > 0 ? (
                  lyrics.map((line, idx) => {
                    const isCredit = isLyricCreditLine(line.text);
                    return (
                      <button
                        key={`${line.timeSec}-${idx}`}
                        type="button"
                        className={`vinyl-lyric-line ${idx === activeLyricIndex ? "is-active" : ""} ${isCredit ? "is-credit" : ""}`}
                        onClick={() => seekTo(line.timeSec)}
                      >
                        {line.text}
                      </button>
                    );
                  })
                ) : (
                  <div className="vinyl-lyrics-empty">
                    <span>{currentTrack ? "当前曲目暂无同步歌词" : "选择一首曲目开始聆听"}</span>
                    <small>本地音频支持自动读取同名 .lrc 歌词文件</small>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Now Playing Track Info + Filtered Active Lyric Whisper */}
          <div className="vinyl-now-meta">
            <div className="vinyl-now-title" title={currentTrack?.title || "点点书房 · 黑胶音乐台"}>
              {isLoadingTrack ? "正在加载音源…" : currentTrack?.title || "选择一张唱片开始播放"}
            </div>
            <div className="vinyl-now-sub">
              <span>
                {currentTrack
                  ? `${currentTrack.artist} · ${currentSourceBadge}`
                  : "书房精选 · 网易云 · B 站 · Spotify · 本地无损"}
              </span>
            </div>
            {leftView === "vinyl" && (
              <div className={`vinyl-lyric-whisper ${activeLyricText ? "has-text" : ""}`} title={activeLyricText || undefined}>
                {activeLyricText || (currentTrack?.album ? `《${currentTrack.album}》` : "\u00A0")}
              </div>
            )}
          </div>

          {/* Custom Styled Seek Scrubber */}
          <div className="vinyl-progress-row">
            <span className="vinyl-time">{formatAudioTime(currentTime)}</span>
            <input
              type="range"
              className="vinyl-scrubber"
              min={0}
              max={maxDuration}
              step={0.5}
              value={clampedCurrent}
              style={{ "--slider-pct": progressPct } as React.CSSProperties}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="播放进度"
            />
            <span className="vinyl-time">{formatAudioTime(duration)}</span>
          </div>

          {/* Strictly Centered 3-Column Transport Bar */}
          <div className="vinyl-controls">
            <div className="vinyl-ctrl-left">
              <button
                type="button"
                className={`vinyl-ctrl-btn subtle ${playMode !== "list" ? "is-accent" : ""}`}
                onClick={cyclePlayMode}
                title={playModeTitle}
                aria-label={playModeTitle}
              >
                <PlayModeIcon mode={playMode} />
              </button>
            </div>

            <div className="vinyl-ctrl-center">
              <button
                type="button"
                className="vinyl-ctrl-btn"
                onClick={() => stepTrack(-1)}
                title="上一首"
                aria-label="上一首"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="4" y="5" width="2.4" height="14" rx="1.1" />
                  <path d="M18.6 5.6a1.1 1.1 0 0 1 1.6.96v10.88a1.1 1.1 0 0 1-1.6.96L8.8 12.96a1.1 1.1 0 0 1 0-1.92l9.8-5.44Z" />
                </svg>
              </button>

              <button
                type="button"
                className={`vinyl-play-btn ${isLoadingTrack ? "is-loading" : ""}`}
                onClick={togglePlayPause}
                title={isPlaying ? "暂停" : "播放"}
                aria-label={isPlaying ? "暂停" : "播放"}
              >
                {isPlaying ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <rect x="6" y="4.5" width="4.2" height="15" rx="1.4" />
                    <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" />
                  </svg>
                ) : (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    style={{ transform: "translateX(1px)" }}
                    aria-hidden="true"
                  >
                    <path d="M7 5.2a1.3 1.3 0 0 1 1.98-1.1l11.2 6.8a1.3 1.3 0 0 1 0 2.2l-11.2 6.8A1.3 1.3 0 0 1 7 18.8V5.2Z" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                className="vinyl-ctrl-btn"
                onClick={() => stepTrack(1)}
                title="下一首"
                aria-label="下一首"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M5.4 5.6a1.1 1.1 0 0 0-1.6.96v10.88a1.1 1.1 0 0 0 1.6.96l9.8-5.44a1.1 1.1 0 0 0 0-1.92L5.4 5.6Z" />
                  <rect x="17.6" y="5" width="2.4" height="14" rx="1.1" />
                </svg>
              </button>
            </div>

            <div className="vinyl-ctrl-right">
              <div className="vinyl-vol-wrap" title={`唱片音量 ${Math.round(volume * 100)}%`}>
                <button
                  type="button"
                  className={`vinyl-vol-btn ${volume <= 0.001 ? "is-muted" : ""}`}
                  onClick={handleToggleMute}
                  title={volume <= 0.001 ? "取消静音" : "静音"}
                  aria-label={volume <= 0.001 ? "取消静音" : "静音"}
                >
                  <VolumeIcon volume={volume} />
                </button>
                <input
                  type="range"
                  className="vinyl-vol-slider"
                  min={0}
                  max={1}
                  step={0.02}
                  value={volume}
                  style={{ "--slider-pct": volumePct } as React.CSSProperties}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="黑胶音乐音量"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Right: Source Browser & Tracklist */}
        <section className="vinyl-stage-right">
          {activeTab === "curated" && (
            <div className="vinyl-pane">
              <div className="vinyl-pane-head">
                <div>
                  <h3>书房精选唱片</h3>
                  <p>内置 {CURATED_TRACKS.length} 首免联网书房氛围曲目，点击即可播放</p>
                </div>
              </div>
              <div className="vinyl-track-list">
                {CURATED_TRACKS.map((track, idx) => {
                  const isCurrent = currentTrack?.id === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      className={`vinyl-track-row ${isCurrent ? "is-current" : ""}`}
                      onClick={() => void playTrack(track, CURATED_TRACKS)}
                    >
                      <span className="vinyl-track-idx">
                        {isCurrent ? <VinylEqBars playing={isPlaying} /> : String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="vinyl-track-meta">
                        <strong>{track.title}</strong>
                        <span>{track.artist}</span>
                      </span>
                      <span className="vinyl-track-tag">{track.formatLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "netease" && (
            <div className="vinyl-pane">
              {/* Compact NetEase Header Bar (maximizes vertical space for tracklist) */}
              <div className="vinyl-pane-head is-compact">
                <div
                  className="vinyl-netease-account"
                  title={
                    neteaseAccount.loggedIn
                      ? "已同步个人歌单 · Cookie 仅本地加密保存"
                      : "可直接搜歌 / 贴公开歌单链接，或扫码同步「我喜欢的音乐」"
                  }
                >
                  {neteaseAccount.loggedIn ? (
                    <>
                      {neteaseAccount.avatarUrl && (
                        <img src={neteaseAccount.avatarUrl} alt="" className="vinyl-ne-avatar" />
                      )}
                      <div className="vinyl-ne-identity">
                        <h3>{neteaseAccount.nickname || "网易云已登录"}</h3>
                        <span className="vinyl-ne-synced-pill">已同步</span>
                      </div>
                    </>
                  ) : (
                    <div>
                      <h3>网易云音乐</h3>
                      <p>搜歌 / 贴歌单链接，或扫码同步红心歌单</p>
                    </div>
                  )}
                </div>
                <div className="vinyl-head-actions">
                  {neteaseAccount.loggedIn ? (
                    <button
                      type="button"
                      className="vinyl-text-btn"
                      onClick={() => void logoutNetease()}
                      title="退出网易云登录并清除本地加密 Cookie"
                    >
                      退出登录
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="vinyl-action-btn netease"
                      onClick={() => void startNeteaseQr()}
                    >
                      <IconQrCode size={12} />
                      <span>扫码登录</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Search Songs OR Paste Playlist Link */}
              <form
                className="vinyl-ne-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitNeteaseInput();
                }}
              >
                <IconSearch size={13} className="vinyl-ne-search-icon" />
                <input
                  value={neteaseInput}
                  onChange={(e) => setNeteaseInput(e.target.value)}
                  placeholder="搜歌名/歌手，或粘贴网易云歌单链接 / ID…"
                  spellCheck={false}
                />
                {neteaseInput.length > 0 && (
                  <button
                    type="button"
                    className="vinyl-ne-clear"
                    onClick={() => setNeteaseInput("")}
                    aria-label="清空输入"
                    title="清空"
                  >
                    <IconClose size={11} />
                  </button>
                )}
                <button type="submit" className="vinyl-ne-go" disabled={neteaseLoading || !neteaseInput.trim()}>
                  {neteaseLoading ? "…" : "加载"}
                </button>
              </form>

              {/* Clean Quick-Switch Bar + Expandable Visual Playlist Shelf */}
              <div className="vinyl-ne-quickbar">
                <div className="vinyl-ne-quick-left">
                  <button
                    type="button"
                    className={`vinyl-ne-qbtn is-rec ${activePlaylistId === NETEASE_RECOMMEND_ID ? "active" : ""}`}
                    onClick={() => {
                      setNeShelfOpen(false);
                      void loadNeteaseRecommended();
                    }}
                  >
                    <span className="vinyl-ne-qicon" aria-hidden="true">✦</span>
                    <span>{neteaseAccount.loggedIn ? "每日推荐" : "推荐音乐"}</span>
                  </button>
                  {likedNeteasePlaylist ? (
                    <button
                      type="button"
                      className={`vinyl-ne-qbtn is-liked ${activePlaylistId === likedNeteasePlaylist.id ? "active" : ""}`}
                      onClick={() => {
                        setNeShelfOpen(false);
                        void loadNeteasePlaylist(likedNeteasePlaylist.id, false);
                      }}
                      title={likedNeteasePlaylist.name}
                    >
                      <span className="vinyl-ne-qicon" aria-hidden="true">♥</span>
                      <span>我喜欢</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`vinyl-ne-qbtn ${activePlaylistId === QUICK_NETEASE_PLAYLISTS[0]?.id ? "active" : ""}`}
                      onClick={() => {
                        setNeShelfOpen(false);
                        if (QUICK_NETEASE_PLAYLISTS[0]) {
                          void loadNeteasePlaylist(QUICK_NETEASE_PLAYLISTS[0].id, false);
                        }
                      }}
                    >
                      <span>热歌榜</span>
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className={`vinyl-ne-drawer-toggle ${neShelfOpen ? "open" : ""}`}
                  onClick={() => setNeShelfOpen((prev) => !prev)}
                  aria-expanded={neShelfOpen}
                >
                  <span>{neShelfOpen ? "收起歌单" : `歌单 (${totalNeteaseShelfCount})`}</span>
                  <span className="vinyl-ne-chevron" aria-hidden="true">{neShelfOpen ? "▴" : "▾"}</span>
                </button>
              </div>

              {neShelfOpen && !qrState?.open && (
                <div className="vinyl-ne-shelf">
                  {userPlaylists.length > 0 && (
                    <div className="vinyl-ne-shelf-group">
                      <div className="vinyl-ne-shelf-label">我的歌单</div>
                      <div className="vinyl-ne-shelf-grid">
                        {userPlaylists.map((pl) => {
                          const isActive = activePlaylistId === pl.id;
                          return (
                            <button
                              key={pl.id}
                              type="button"
                              className={`vinyl-ne-pl-card ${isActive ? "active" : ""}`}
                              onClick={() => {
                                setNeShelfOpen(false);
                                void loadNeteasePlaylist(pl.id, false);
                              }}
                              title={pl.name}
                            >
                              {pl.coverUrl ? (
                                <img
                                  src={`${pl.coverUrl}?param=96y96`}
                                  alt=""
                                  className="vinyl-ne-pl-cover"
                                  loading="lazy"
                                />
                              ) : (
                                <span className="vinyl-ne-pl-cover is-fallback" aria-hidden="true">
                                  {pl.isLiked ? "♥" : "♪"}
                                </span>
                              )}
                              <span className="vinyl-ne-pl-meta">
                                <strong>{pl.isLiked ? "我喜欢的音乐" : pl.name}</strong>
                                <small>{pl.trackCount > 0 ? `${pl.trackCount} 首` : "个人歌单"}</small>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {pinnedOnlyNeteasePlaylists.length > 0 && (
                    <div className="vinyl-ne-shelf-group">
                      <div className="vinyl-ne-shelf-label">收藏歌单</div>
                      <div className="vinyl-ne-shelf-grid">
                        {pinnedOnlyNeteasePlaylists.map((pl) => {
                          const isActive = activePlaylistId === pl.id;
                          return (
                            <div key={pl.id} className={`vinyl-ne-pl-card-wrap ${isActive ? "active" : ""}`}>
                              <button
                                type="button"
                                className="vinyl-ne-pl-card-btn"
                                onClick={() => {
                                  setNeShelfOpen(false);
                                  void loadNeteasePlaylist(pl.id, false);
                                }}
                                title={pl.name}
                              >
                                {pl.coverUrl ? (
                                  <img
                                    src={`${pl.coverUrl}?param=96y96`}
                                    alt=""
                                    className="vinyl-ne-pl-cover"
                                    loading="lazy"
                                  />
                                ) : (
                                  <span className="vinyl-ne-pl-cover is-fallback" aria-hidden="true">♪</span>
                                )}
                                <span className="vinyl-ne-pl-meta">
                                  <strong>{pl.name}</strong>
                                  <small>{pl.trackCount > 0 ? `${pl.trackCount} 首` : "已收藏"}</small>
                                </span>
                              </button>
                              <button
                                type="button"
                                className="vinyl-ne-pl-remove"
                                onClick={() => void removePinnedPlaylist(pl.id)}
                                aria-label={`移除收藏歌单 ${pl.name}`}
                                title="移除"
                              >
                                <IconClose size={10} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="vinyl-ne-shelf-group">
                    <div className="vinyl-ne-shelf-label">精选榜单</div>
                    <div className="vinyl-ne-chart-row">
                      {QUICK_NETEASE_PLAYLISTS.map((q) => (
                        <button
                          key={q.id}
                          type="button"
                          className={`vinyl-ne-chart-btn ${activePlaylistId === q.id ? "active" : ""}`}
                          onClick={() => {
                            setNeShelfOpen(false);
                            void loadNeteasePlaylist(q.id, false);
                          }}
                        >
                          {q.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* In-Deck QR Login Panel */}
              {qrState?.open ? (
                <div className="vinyl-qr-card">
                  <div className="vinyl-qr-img-wrap">
                    <img src={qrState.qrDataUrl} alt="网易云登录二维码" className="vinyl-qr-img" />
                    {qrState.expired && (
                      <button
                        type="button"
                        className="vinyl-qr-refresh"
                        onClick={() => void startNeteaseQr()}
                      >
                        <IconRefresh size={14} />
                        <span>点击刷新</span>
                      </button>
                    )}
                  </div>
                  <strong>{qrState.message}</strong>
                  <button
                    type="button"
                    className="vinyl-action-btn"
                    onClick={cancelNeteaseQr}
                  >
                    取消扫码
                  </button>
                </div>
              ) : neteaseTracks.length === 0 ? (
                <div className="vinyl-empty-state">
                  <div className="vinyl-empty-disc is-netease" aria-hidden="true">♪</div>
                  <strong>{neteaseLoading ? "正在为你加载网易云推荐音乐…" : "暂无曲目"}</strong>
                  <p>
                    {neteaseLoading
                      ? "稍等片刻，马上为你铺好今日歌单。"
                      : "点击上方「每日推荐」或搜索歌名/歌手开始听。"}
                  </p>
                  {!neteaseLoading && (
                    <button
                      type="button"
                      className="vinyl-action-btn netease"
                      onClick={() => void loadNeteaseRecommended()}
                    >
                      <IconRefresh size={11} />
                      <span>加载推荐音乐</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {activePlaylistName && (
                    <div className="vinyl-ne-subbar is-rich">
                      <div className="vinyl-ne-subbar-lead">
                        {activeNeteaseCover ? (
                          <img src={`${activeNeteaseCover}?param=64y64`} alt="" className="vinyl-ne-sub-cover" />
                        ) : (
                          <span className="vinyl-ne-sub-badge" aria-hidden="true">
                            {activePlaylistId === NETEASE_RECOMMEND_ID ? "✦" : "♪"}
                          </span>
                        )}
                        <span className="vinyl-ne-sub-title" title={activePlaylistName}>
                          {activePlaylistName}
                        </span>
                      </div>
                      <div className="vinyl-ne-subbar-tail">
                        <small>{neteaseTracks.length} 首</small>
                        {activePlaylistId === NETEASE_RECOMMEND_ID && (
                          <button
                            type="button"
                            className="vinyl-ne-sub-act"
                            onClick={() => void loadNeteaseRecommended()}
                            disabled={neteaseLoading}
                            title="刷新推荐"
                          >
                            <IconRefresh size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="vinyl-track-list">
                    {neteaseTracks.map((track, idx) => {
                      const isCurrent = currentTrack?.id === track.id;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          className={`vinyl-track-row ${isCurrent ? "is-current" : ""}`}
                          onClick={() => void playTrack(track, neteaseTracks)}
                        >
                          {track.coverUrl ? (
                            <span className="vinyl-row-cover-wrap">
                              <img src={`${track.coverUrl}?param=72y72`} alt="" className="vinyl-row-cover" />
                              {isCurrent && (
                                <span className="vinyl-row-cover-overlay">
                                  <VinylEqBars playing={isPlaying} />
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="vinyl-track-idx">
                              {isCurrent ? <VinylEqBars playing={isPlaying} /> : String(idx + 1).padStart(2, "0")}
                            </span>
                          )}
                          <span className="vinyl-track-meta">
                            <strong>{track.title}</strong>
                            <span>{track.artist}</span>
                          </span>
                          {track.fee === 1 && <span className="vinyl-track-tag is-vip">VIP</span>}
                          {track.durationSec && (
                            <span className="vinyl-track-dur">{formatAudioTime(track.durationSec)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === "bilibili" && (
            <div className="vinyl-pane">
              <div className="vinyl-pane-head is-compact">
                <div className="vinyl-platform-head">
                  <span className="vinyl-platform-dot is-bili" aria-hidden="true" />
                  <h3>B 站音频台</h3>
                  <span className="vinyl-ne-synced-pill">免登录 · 192k 纯音</span>
                </div>
              </div>

              <form
                className="vinyl-ne-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitBilibiliInput();
                }}
              >
                <IconSearch size={13} className="vinyl-ne-search-icon" />
                <input
                  value={biliInput}
                  onChange={(e) => setBiliInput(e.target.value)}
                  placeholder="搜学习/纯音乐，或贴 BV 号 / 收藏夹 / 合集 / b23 短链…"
                  spellCheck={false}
                />
                {biliInput.length > 0 && (
                  <button
                    type="button"
                    className="vinyl-ne-clear"
                    onClick={() => setBiliInput("")}
                    aria-label="清空输入"
                    title="清空"
                  >
                    <IconClose size={11} />
                  </button>
                )}
                <button type="submit" className="vinyl-ne-go is-bili" disabled={biliLoading || !biliInput.trim()}>
                  {biliLoading ? "…" : "加载"}
                </button>
              </form>

              <FadeChipsRibbon
                depKey={`bili-${pinnedBilibiliPlaylists.length}`}
                visible={visible && activeTab === "bilibili"}
              >
                {pinnedBilibiliPlaylists.map((pl) => (
                  <span key={pl.id} className={`vinyl-ne-chip is-bili ${activeBiliId === pl.id ? "active" : ""}`}>
                    <button
                      type="button"
                      className="vinyl-ne-chip-main"
                      onClick={() => void loadBilibiliSource(pl.sourceRef, false)}
                      title={pl.name}
                    >
                      {pl.name}
                    </button>
                    <button
                      type="button"
                      className="vinyl-ne-chip-x"
                      onClick={() => void removePinnedBilibiliPlaylist(pl.id)}
                      aria-label={`移除收藏 ${pl.name}`}
                    >
                      <IconClose size={10} />
                    </button>
                  </span>
                ))}
                {QUICK_BILIBILI_THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    className={`vinyl-ne-chip vinyl-ne-chip-main is-bili ${activeBiliId === theme.id ? "active" : ""}`}
                    onClick={() => void loadBilibiliTheme(theme.id)}
                  >
                    {theme.name}
                  </button>
                ))}
              </FadeChipsRibbon>

              {biliTracks.length === 0 ? (
                <div className="vinyl-empty-state">
                  <div className="vinyl-empty-disc is-bili" aria-hidden="true">♪</div>
                  <strong>{biliLoading ? "正在从 B 站加载学习歌单…" : "点上方主题或粘贴 B 站链接开始听"}</strong>
                  <p>支持直接搜索学习 BGM、粘贴 BV 号（多 P 自动展开成歌单）、公开收藏夹、UP 主合集与 b23 短链。</p>
                </div>
              ) : (
                <>
                  {activeBiliName && (
                    <div className="vinyl-ne-subbar">
                      <span title={activeBiliName}>{activeBiliName}</span>
                      <small>{biliTracks.length} 首</small>
                    </div>
                  )}
                  <div className="vinyl-track-list">
                    {biliTracks.map((track, idx) => {
                      const isCurrent = currentTrack?.id === track.id;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          className={`vinyl-track-row ${isCurrent ? "is-current" : ""}`}
                          onClick={() => void playTrack(track, biliTracks)}
                        >
                          {track.coverUrl ? (
                            <span className="vinyl-row-cover-wrap">
                              <img
                                src={track.coverUrl}
                                alt=""
                                className="vinyl-row-cover"
                                referrerPolicy="no-referrer"
                              />
                              {isCurrent && (
                                <span className="vinyl-row-cover-overlay">
                                  <VinylEqBars playing={isPlaying} />
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="vinyl-track-idx">
                              {isCurrent ? <VinylEqBars playing={isPlaying} /> : String(idx + 1).padStart(2, "0")}
                            </span>
                          )}
                          <span className="vinyl-track-meta">
                            <strong>{track.title}</strong>
                            <span>{track.artist}</span>
                          </span>
                          {track.biliPage && track.biliPage > 0 && biliTracks.length > 1 && (
                            <span className="vinyl-track-tag is-bili">P{track.biliPage}</span>
                          )}
                          {track.durationSec && (
                            <span className="vinyl-track-dur">{formatAudioTime(track.durationSec)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === "spotify" && (
            <div className="vinyl-pane">
              <div className="vinyl-pane-head is-compact">
                <div className="vinyl-platform-head">
                  <span className="vinyl-platform-dot is-spotify" aria-hidden="true" />
                  <h3>Spotify</h3>
                  {spotifyDesktopStatus.canRemoteControl ? (
                    <div className="vinyl-sp-mode-toggle" role="group" aria-label="Spotify 播放模式">
                      <button
                        type="button"
                        className={`vinyl-sp-mode-btn ${spotifyPlaybackMode === "desktop" ? "active" : ""}`}
                        onClick={() => setSpotifyPlaybackMode("desktop")}
                        title="直接遥控本机 Spotify 客户端播放完整版曲目，并与黑胶盘同步状态"
                      >
                        本机完整版
                      </button>
                      <button
                        type="button"
                        className={`vinyl-sp-mode-btn ${spotifyPlaybackMode === "preview" ? "active" : ""}`}
                        onClick={() => setSpotifyPlaybackMode("preview")}
                        title="在黑胶台内直接播放 30 秒官方试听片段"
                      >
                        30s 试听
                      </button>
                    </div>
                  ) : (
                    <span className="vinyl-ne-synced-pill">30s 试听 · 支持唤起客户端</span>
                  )}
                </div>
                <div className="vinyl-head-actions">
                  <button
                    type="button"
                    className="vinyl-action-btn spotify"
                    onClick={() => void openSpotifyExternal(activeSpotifyWebUrl)}
                    title="在 Spotify 客户端 / 网页打开当前歌单"
                  >
                    <ExternalOpenIcon />
                    <span>打开</span>
                  </button>
                </div>
              </div>

              <form
                className="vinyl-ne-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitSpotifyInput();
                }}
              >
                <IconSearch size={13} className="vinyl-ne-search-icon" />
                <input
                  value={spotifyInput}
                  onChange={(e) => setSpotifyInput(e.target.value)}
                  placeholder="粘贴 Spotify 歌单 / 专辑 / 单曲链接（自动收藏）…"
                  spellCheck={false}
                />
                {spotifyInput.length > 0 && (
                  <button
                    type="button"
                    className="vinyl-ne-clear"
                    onClick={() => setSpotifyInput("")}
                    aria-label="清空输入"
                    title="清空"
                  >
                    <IconClose size={11} />
                  </button>
                )}
                <button
                  type="submit"
                  className="vinyl-ne-go is-spotify"
                  disabled={spotifyLoading || !spotifyInput.trim()}
                >
                  {spotifyLoading ? "…" : "导入"}
                </button>
              </form>

              <FadeChipsRibbon
                depKey={`sp-${pinnedSpotifyPlaylists.length}`}
                visible={visible && activeTab === "spotify"}
              >
                {pinnedSpotifyPlaylists.map((pl) => (
                  <span
                    key={pl.id}
                    className={`vinyl-ne-chip is-spotify ${activeSpotifyId === pl.spotifyId ? "active" : ""}`}
                  >
                    <button
                      type="button"
                      className="vinyl-ne-chip-main"
                      onClick={() => void loadSpotifyPlaylist(pl.webUrl, false)}
                      title={pl.name}
                    >
                      {pl.name}
                    </button>
                    <button
                      type="button"
                      className="vinyl-ne-chip-x"
                      onClick={() => void removePinnedSpotifyPlaylist(pl.id)}
                      aria-label={`移除收藏 ${pl.name}`}
                    >
                      <IconClose size={10} />
                    </button>
                  </span>
                ))}
                {QUICK_SPOTIFY_PLAYLISTS.filter(
                  (q) => !pinnedSpotifyPlaylists.some((p) => p.spotifyId === q.id),
                ).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className={`vinyl-ne-chip vinyl-ne-chip-main is-spotify ${activeSpotifyId === q.id ? "active" : ""}`}
                    onClick={() => void loadSpotifyPlaylist(q.id, false)}
                  >
                    {q.name}
                  </button>
                ))}
              </FadeChipsRibbon>

              {spotifyTracks.length === 0 ? (
                <div className="vinyl-empty-state">
                  <div className="vinyl-empty-disc is-spotify" aria-hidden="true">♪</div>
                  <strong>{spotifyLoading ? "正在从 Spotify 加载歌单…" : "点上方精选歌单或粘贴 Spotify 链接"}</strong>
                  <p>
                    {spotifyDesktopStatus.canRemoteControl
                      ? "已检测到本机 Spotify，可直接遥控播完整版，也可切到 30s 试听。"
                      : "内置 5 个高分书房歌单支持 30s 试听，点击右侧按钮可一键唤起 Spotify 听完整版。"}
                  </p>
                </div>
              ) : (
                <>
                  {activeSpotifyName && (
                    <div className="vinyl-ne-subbar">
                      <span title={activeSpotifyName}>{activeSpotifyName}</span>
                      <small>
                        {spotifyDesktopModeActive ? "本机完整版" : "30s 试听"} · {spotifyTracks.length} 首
                      </small>
                    </div>
                  )}
                  <div className="vinyl-track-list">
                    {spotifyTracks.map((track, idx) => {
                      const isCurrent = currentTrack?.id === track.id;
                      return (
                        <div key={track.id} className={`vinyl-track-row-wrap ${isCurrent ? "is-current" : ""}`}>
                          <button
                            type="button"
                            className={`vinyl-track-row ${isCurrent ? "is-current" : ""}`}
                            onClick={() => void playTrack(track, spotifyTracks)}
                          >
                            {track.coverUrl ? (
                              <span className="vinyl-row-cover-wrap">
                                <img
                                  src={track.coverUrl}
                                  alt=""
                                  className="vinyl-row-cover"
                                  referrerPolicy="no-referrer"
                                />
                                {isCurrent && (
                                  <span className="vinyl-row-cover-overlay">
                                    <VinylEqBars playing={isPlaying} />
                                  </span>
                                )}
                              </span>
                            ) : (
                              <span className="vinyl-track-idx">
                                {isCurrent ? <VinylEqBars playing={isPlaying} /> : String(idx + 1).padStart(2, "0")}
                              </span>
                            )}
                            <span className="vinyl-track-meta">
                              <strong>{track.title}</strong>
                              <span>{track.artist}</span>
                            </span>
                            {spotifyDesktopModeActive ? (
                              <span className="vinyl-track-tag is-spotify">完整</span>
                            ) : (
                              track.spotifyPreviewUrl && <span className="vinyl-track-tag">30s</span>
                            )}
                            {track.durationSec && (
                              <span className="vinyl-track-dur">{formatAudioTime(track.durationSec)}</span>
                            )}
                          </button>
                          {(track.spotifyUri || track.spotifyWebUrl) && (
                            <button
                              type="button"
                              className="vinyl-row-ext"
                              onClick={() => void openSpotifyExternal(track.spotifyUri || track.spotifyWebUrl!)}
                              title={`在 Spotify 打开《${track.title}》完整版`}
                              aria-label={`在 Spotify 打开 ${track.title}`}
                            >
                              <ExternalOpenIcon />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === "local" && (
            <div className="vinyl-pane">
              <div className="vinyl-pane-head">
                <div>
                  <h3>我的本地曲库</h3>
                  <p>支持 MP3 / FLAC / M4A / WAV，自动识别内嵌封面与同名 .lrc 歌词</p>
                </div>
                <div className="vinyl-head-actions">
                  <button
                    type="button"
                    className="vinyl-action-btn primary"
                    disabled={importingLocal}
                    onClick={() => void importLocal("files")}
                  >
                    <IconPlus size={12} />
                    <span>选文件</span>
                  </button>
                  <button
                    type="button"
                    className="vinyl-action-btn"
                    disabled={importingLocal}
                    onClick={() => void importLocal("directory")}
                  >
                    <IconFolder size={12} />
                    <span>选文件夹</span>
                  </button>
                </div>
              </div>

              {localTracks.length === 0 ? (
                <div className="vinyl-empty-state">
                  <div className="vinyl-empty-disc" aria-hidden="true">♫</div>
                  <strong>还没有导入本地唱片</strong>
                  <p>点击右上角导入电脑里的 MP3 / FLAC 无损音频，纯离线保存在本地。</p>
                </div>
              ) : (
                <div className="vinyl-track-list">
                  {localTracks.map((track, idx) => {
                    const isCurrent = currentTrack?.id === track.id;
                    return (
                      <div key={track.id} className={`vinyl-track-row-wrap ${isCurrent ? "is-current" : ""}`}>
                        <button
                          type="button"
                          className={`vinyl-track-row ${isCurrent ? "is-current" : ""}`}
                          onClick={() => void playTrack(track, localTracks)}
                        >
                          {track.coverUrl ? (
                            <span className="vinyl-row-cover-wrap">
                              <img src={track.coverUrl} alt="" className="vinyl-row-cover" />
                              {isCurrent && (
                                <span className="vinyl-row-cover-overlay">
                                  <VinylEqBars playing={isPlaying} />
                                </span>
                              )}
                            </span>
                          ) : (
                            <span className="vinyl-track-idx">
                              {isCurrent ? <VinylEqBars playing={isPlaying} /> : String(idx + 1).padStart(2, "0")}
                            </span>
                          )}
                          <span className="vinyl-track-meta">
                            <strong>{track.title}</strong>
                            <span>{track.artist}</span>
                          </span>
                          <span className="vinyl-track-tag">{track.formatLabel}</span>
                        </button>
                        <button
                          type="button"
                          className="vinyl-row-del"
                          onClick={() => void removeLocalTrack(track.id)}
                          title="从黑胶库移除"
                          aria-label={`移除 ${track.title}`}
                        >
                          <IconTrash size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
