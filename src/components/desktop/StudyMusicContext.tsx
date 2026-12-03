import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type {
  BilibiliPlaylistSummary,
  BilibiliTrackSummary,
  FloatingVinylAction,
  FloatingVinylStatePayload,
  NeteaseAccountProfile,
  NeteasePlaylistSummary,
  NeteaseTrackSummary,
  PublicLocalAudioTrack,
  SpotifyDesktopStatus,
  SpotifyPlaylistSummary,
  SpotifyTrackSummary,
  SyncedLyricLine,
} from "../../types/desktop";
import { DIORAMA_MUSIC_TRACKS } from "./dioramaMusicTracks";
import {
  SOUND_KIND_LABELS,
  StudyAmbientAudioEngine,
  type ResolvedSoundKind,
  type StudySoundMode,
} from "./studyAmbientAudio";
import { VinylCrackleEngine } from "./vinylCrackleAudio";
import { pickDisplayLyricWhisper } from "./vinylHelpers";

export type VinylSourceTab = "curated" | "netease" | "bilibili" | "spotify" | "local";
export type VinylPlayMode = "list" | "single" | "shuffle";
export type SpotifyPlaybackMode = "desktop" | "preview";

export interface VinylTrackItem {
  id: string;
  source: VinylSourceTab;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  audioUrl?: string;
  neteaseSongId?: number;
  biliBvid?: string;
  biliCid?: number;
  biliPage?: number;
  spotifyTrackId?: string;
  spotifyUri?: string;
  spotifyContextUri?: string;
  spotifyWebUrl?: string;
  spotifyPreviewUrl?: string;
  durationSec?: number;
  formatLabel?: string;
  fee?: number;
}

export interface VinylNowPlayingSnapshot {
  track: VinylTrackItem | null;
  playing: boolean;
  sourceLabel: string;
}

export interface NeteaseQrState {
  open: boolean;
  unikey: string;
  qrDataUrl: string;
  message: string;
  expired: boolean;
}

export const SOURCE_LABELS: Record<VinylSourceTab, string> = {
  curated: "书房精选",
  netease: "网易云",
  bilibili: "B 站",
  spotify: "Spotify",
  local: "本地音乐",
};

export const NETEASE_RECOMMEND_ID = "__netease_daily_recommend__";

export const QUICK_NETEASE_PLAYLISTS: ReadonlyArray<{ id: string; name: string }> = [
  { id: "3778678", name: "热歌榜" },
  { id: "19723756", name: "飙升榜" },
  { id: "2884035", name: "原创榜" },
];

export const QUICK_BILIBILI_THEMES: ReadonlyArray<{ id: string; name: string; keyword: string }> = [
  { id: "bili-theme-lofi", name: "Lofi 自习", keyword: "lofi 学习 纯音乐 歌单" },
  { id: "bili-theme-piano", name: "纯音钢琴", keyword: "读书 钢琴 纯音乐 轻音乐" },
  { id: "bili-theme-ghibli", name: "吉卜力 OST", keyword: "久石让 吉卜力 纯音乐 合集" },
  { id: "bili-theme-jazz", name: "爵士咖啡馆", keyword: "爵士 咖啡馆 纯音乐 学习" },
  { id: "bili-theme-classical", name: "古典读书", keyword: "古典音乐 读书 学习 纯音乐" },
];

export const QUICK_SPOTIFY_PLAYLISTS: ReadonlyArray<{ id: string; name: string }> = [
  { id: "37i9dQZF1DWWQRwui0ExPn", name: "lofi beats" },
  { id: "37i9dQZF1DX4sWSpwq3LiO", name: "Peaceful Piano" },
  { id: "37i9dQZF1DWZeKCadgRdKQ", name: "Deep Focus" },
  { id: "37i9dQZF1DXbITWG1ZJKYt", name: "Jazz Classics" },
  { id: "37i9dQZF1DWWEJlAGA9gs0", name: "Classical Essentials" },
];

export function formatAudioTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function buildCuratedTracks(): VinylTrackItem[] {
  const baseHref = typeof window !== "undefined" ? window.location.href : "http://localhost/";
  return DIORAMA_MUSIC_TRACKS.map((t) => ({
    id: `curated:${t.id}`,
    source: "curated",
    title: t.title,
    artist: t.artist,
    audioUrl: new URL(`./themes/neon-diorama/${t.audioPath}`, baseHref).href,
    formatLabel: "精选",
  }));
}

export const CURATED_TRACKS: VinylTrackItem[] = buildCuratedTracks();

function mapLocalToVinyl(t: PublicLocalAudioTrack): VinylTrackItem {
  return {
    id: t.id,
    source: "local",
    title: t.title,
    artist: t.artist,
    album: t.album,
    coverUrl: t.coverDataUrl,
    audioUrl: t.audioUrl,
    formatLabel: t.ext.replace(/^\./, "").toUpperCase() || "AUDIO",
  };
}

function mapNeteaseToVinyl(t: NeteaseTrackSummary): VinylTrackItem {
  return {
    id: t.id,
    source: "netease",
    title: t.title,
    artist: t.artist,
    album: t.album,
    coverUrl: t.coverUrl,
    neteaseSongId: t.songId,
    durationSec: t.durationSec,
    fee: t.fee,
    formatLabel: t.fee === 1 ? "VIP" : "网易云",
  };
}

function mapBilibiliToVinyl(t: BilibiliTrackSummary): VinylTrackItem {
  return {
    id: t.id,
    source: "bilibili",
    title: t.title,
    artist: t.artist,
    album: t.album,
    coverUrl: t.coverUrl,
    biliBvid: t.bvid,
    biliCid: t.cid,
    biliPage: t.page,
    durationSec: t.durationSec,
    formatLabel: t.page && t.page > 0 ? `P${t.page}` : "B 站",
  };
}

function mapSpotifyToVinyl(t: SpotifyTrackSummary, contextUri?: string): VinylTrackItem {
  return {
    id: t.id,
    source: "spotify",
    title: t.title,
    artist: t.artist,
    album: t.album,
    coverUrl: t.coverUrl,
    spotifyTrackId: t.spotifyTrackId,
    spotifyUri: t.spotifyUri,
    spotifyContextUri: contextUri,
    spotifyWebUrl: t.webUrl,
    spotifyPreviewUrl: t.previewUrl,
    durationSec: t.durationSec,
    formatLabel: t.previewUrl ? "30s" : "Spotify",
  };
}

const SOUND_MODE_KEY = "diandian.studySoundMode.v1";
const SOUND_VOLUME_KEY = "diandian.studySoundVolume.v1";
const VINYL_CRACKLE_KEY = "diandian.vinylCrackle.v1";
const SPOTIFY_MODE_KEY = "diandian.spotifyPlaybackMode.v1";

function loadSavedSpotifyMode(): SpotifyPlaybackMode {
  try {
    const raw = window.localStorage.getItem(SPOTIFY_MODE_KEY);
    if (raw === "desktop" || raw === "preview") return raw;
  } catch {
    // Ignore
  }
  return "desktop";
}

function loadSavedVinylCrackle(): boolean {
  try {
    return window.localStorage.getItem(VINYL_CRACKLE_KEY) === "1";
  } catch {
    return false;
  }
}

function loadSavedSoundMode(): StudySoundMode {
  try {
    const raw = window.localStorage.getItem(SOUND_MODE_KEY);
    if (
      raw === "auto" ||
      raw === "rain" ||
      raw === "storm" ||
      raw === "breeze" ||
      raw === "night" ||
      raw === "fireplace"
    ) {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return "rain";
}

function loadSavedSoundVolume(): number {
  try {
    const raw = Number(window.localStorage.getItem(SOUND_VOLUME_KEY));
    if (Number.isFinite(raw) && raw >= 0.05 && raw <= 1) return raw;
  } catch {
    // Ignore storage errors
  }
  return 0.52;
}

export function mapSoundModeToKind(mode: StudySoundMode, isNight: boolean): ResolvedSoundKind {
  if (mode === "auto") return isNight ? "night" : "rain";
  return mode;
}

export interface StudyMusicContextValue {
  // Active source & playback
  activeTab: VinylSourceTab;
  setActiveTab: (tab: VinylSourceTab) => void;
  queue: VinylTrackItem[];
  currentTrack: VinylTrackItem | null;
  isPlaying: boolean;
  isLoadingTrack: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  setVolume: (vol: number) => void;
  playMode: VinylPlayMode;
  cyclePlayMode: () => void;
  vinylCrackle: boolean;
  toggleVinylCrackle: () => void;
  lyrics: SyncedLyricLine[];
  activeLyricIndex: number;
  activeLyricText: string;
  sourceLabel: string;
  nowPlayingSnapshot: VinylNowPlayingSnapshot;
  hasSession: boolean;
  isAnyAudioPlaying: boolean;

  // Transport controls
  playTrack: (track: VinylTrackItem, sourceQueue?: VinylTrackItem[]) => Promise<void>;
  togglePlayPause: () => void;
  stopPlayback: () => void;
  exitSession: () => void;
  stepTrack: (delta: 1 | -1) => void;
  seekTo: (timeSec: number) => void;

  // Persistent ambient study noise mixer
  soundOpen: boolean;
  setSoundOpen: React.Dispatch<React.SetStateAction<boolean>>;
  soundMode: StudySoundMode;
  setSoundMode: (mode: StudySoundMode) => void;
  soundVolume: number;
  setSoundVolume: (vol: number) => void;
  activeSoundKind: ResolvedSoundKind;
  activeSoundLabel: string;

  // Floating corner vinyl disc controls (Option C)
  floatingVisible: boolean;
  showFloatingVinyl: () => void;
  dockFloatingVinyl: () => void;
  toggleFloatingVinyl: () => void;
  openStudyTurntable: () => void;

  // Local audio library
  localTracks: VinylTrackItem[];
  importingLocal: boolean;
  importLocal: (mode: "files" | "directory") => Promise<void>;
  removeLocalTrack: (trackId: string) => Promise<void>;

  // NetEase Cloud Music
  neteaseAccount: NeteaseAccountProfile;
  pinnedPlaylists: NeteasePlaylistSummary[];
  userPlaylists: NeteasePlaylistSummary[];
  activePlaylistName: string;
  activePlaylistId: string | null;
  activePlaylistCoverUrl: string;
  neteaseTracks: VinylTrackItem[];
  neteaseInput: string;
  setNeteaseInput: (value: string) => void;
  neteaseLoading: boolean;
  qrState: NeteaseQrState | null;
  loadNeteaseRecommended: () => Promise<void>;
  loadNeteasePlaylist: (idOrUrl: string, pin?: boolean) => Promise<void>;
  submitNeteaseInput: () => Promise<void>;
  startNeteaseQr: () => Promise<void>;
  cancelNeteaseQr: () => void;
  logoutNetease: () => Promise<void>;
  removePinnedPlaylist: (playlistId: string) => Promise<void>;

  // Bilibili Audio & Study Playlists
  pinnedBilibiliPlaylists: BilibiliPlaylistSummary[];
  activeBiliId: string | null;
  activeBiliName: string;
  biliTracks: VinylTrackItem[];
  biliInput: string;
  setBiliInput: (value: string) => void;
  biliLoading: boolean;
  loadBilibiliTheme: (themeId: string) => Promise<void>;
  loadBilibiliSource: (queryOrUrl: string, pin?: boolean) => Promise<void>;
  submitBilibiliInput: () => Promise<void>;
  removePinnedBilibiliPlaylist: (playlistId: string) => Promise<void>;

  // Spotify Catalog & Native Desktop Bridge
  pinnedSpotifyPlaylists: SpotifyPlaylistSummary[];
  activeSpotifyId: string | null;
  activeSpotifyName: string;
  activeSpotifyWebUrl: string;
  spotifyTracks: VinylTrackItem[];
  spotifyInput: string;
  setSpotifyInput: (value: string) => void;
  spotifyLoading: boolean;
  spotifyDesktopStatus: SpotifyDesktopStatus;
  spotifyPlaybackMode: SpotifyPlaybackMode;
  setSpotifyPlaybackMode: (mode: SpotifyPlaybackMode) => void;
  spotifyUsingDesktop: boolean;
  loadSpotifyPlaylist: (idOrUrl: string, pin?: boolean) => Promise<void>;
  submitSpotifyInput: () => Promise<void>;
  removePinnedSpotifyPlaylist: (playlistId: string) => Promise<void>;
  openSpotifyExternal: (uriOrUrl: string) => Promise<void>;
}

const StudyMusicContext = createContext<StudyMusicContextValue | null>(null);

interface StudyMusicProviderProps {
  theme: "light" | "dark";
  inStudyRoom: boolean;
  onOpenStudyTurntable: () => void;
  onNotify?: (msg: string, tone?: "info" | "success" | "error") => void;
  children: React.ReactNode;
}

/**
 * Persistent App-level Vinyl & Ambient Audio Engine.
 * Mounted once at the root of <App /> so exiting the 3D Study Room never interrupts
 * vinyl playback or rain/fireplace ambient noise, and cleanly synchronizes the 3D Laptop,
 * Left SurfRail mini-bar, Floating Bottom Dock disc, and Native Bottom-Right Floating Vinyl Window.
 */
export const StudyMusicProvider: React.FC<StudyMusicProviderProps> = ({
  theme,
  inStudyRoom,
  onOpenStudyTurntable,
  onNotify,
  children,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ambientEngineRef = useRef<StudyAmbientAudioEngine | null>(null);
  const crackleEngineRef = useRef<VinylCrackleEngine | null>(null);
  const qrPollTimerRef = useRef<number | null>(null);
  const playRequestSeqRef = useRef(0);
  const lastSyncedKeyRef = useRef("");

  const [activeTab, setActiveTab] = useState<VinylSourceTab>("curated");

  // Audio playback state
  const [queue, setQueue] = useState<VinylTrackItem[]>(CURATED_TRACKS);
  const [currentTrack, setCurrentTrack] = useState<VinylTrackItem | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingTrack, setIsLoadingTrack] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.72);
  const [playMode, setPlayMode] = useState<VinylPlayMode>("list");
  const [vinylCrackle, setVinylCrackle] = useState<boolean>(loadSavedVinylCrackle);
  const [lyrics, setLyrics] = useState<SyncedLyricLine[]>([]);

  // Ambient study sound mixer state
  const [soundOpen, setSoundOpen] = useState(false);
  const [soundMode, setSoundMode] = useState<StudySoundMode>(loadSavedSoundMode);
  const [soundVolume, setSoundVolume] = useState<number>(loadSavedSoundVolume);

  // Floating corner vinyl disc visibility state (Option C)
  const [floatingDismissed, setFloatingDismissed] = useState(false);
  const [floatingPinned, setFloatingPinned] = useState(false);

  // Local library state
  const [localTracks, setLocalTracks] = useState<VinylTrackItem[]>([]);
  const [importingLocal, setImportingLocal] = useState(false);

  // NetEase state
  const [neteaseAccount, setNeteaseAccount] = useState<NeteaseAccountProfile>({ loggedIn: false });
  const [pinnedPlaylists, setPinnedPlaylists] = useState<NeteasePlaylistSummary[]>([]);
  const [userPlaylists, setUserPlaylists] = useState<NeteasePlaylistSummary[]>([]);
  const [activePlaylistName, setActivePlaylistName] = useState<string>("");
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [activePlaylistCoverUrl, setActivePlaylistCoverUrl] = useState<string>("");
  const [neteaseTracks, setNeteaseTracks] = useState<VinylTrackItem[]>([]);
  const [neteaseInput, setNeteaseInput] = useState("");
  const [neteaseLoading, setNeteaseLoading] = useState(false);
  const [qrState, setQrState] = useState<NeteaseQrState | null>(null);

  // Bilibili state
  const [pinnedBilibiliPlaylists, setPinnedBilibiliPlaylists] = useState<BilibiliPlaylistSummary[]>([]);
  const [activeBiliId, setActiveBiliId] = useState<string | null>(null);
  const [activeBiliName, setActiveBiliName] = useState<string>("");
  const [biliTracks, setBiliTracks] = useState<VinylTrackItem[]>([]);
  const [biliInput, setBiliInput] = useState("");
  const [biliLoading, setBiliLoading] = useState(false);

  // Spotify state
  const [pinnedSpotifyPlaylists, setPinnedSpotifyPlaylists] = useState<SpotifyPlaylistSummary[]>([]);
  const [activeSpotifyId, setActiveSpotifyId] = useState<string | null>(null);
  const [activeSpotifyName, setActiveSpotifyName] = useState<string>("");
  const [activeSpotifyWebUrl, setActiveSpotifyWebUrl] = useState<string>("https://open.spotify.com/");
  const [spotifyTracks, setSpotifyTracks] = useState<VinylTrackItem[]>([]);
  const [spotifyInput, setSpotifyInput] = useState("");
  const [spotifyLoading, setSpotifyLoading] = useState(false);
  const [spotifyDesktopStatus, setSpotifyDesktopStatus] = useState<SpotifyDesktopStatus>({
    platform: "",
    installed: false,
    running: false,
    canRemoteControl: false,
  });
  const [spotifyPlaybackMode, setSpotifyPlaybackModeState] = useState<SpotifyPlaybackMode>(loadSavedSpotifyMode);
  const [spotifyUsingDesktop, setSpotifyUsingDesktop] = useState(false);
  const spotifyVolTimerRef = useRef<number | null>(null);

  // Latest refs for stable audio callbacks & IPC action dispatch
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const playModeRef = useRef(playMode);
  playModeRef.current = playMode;
  const inStudyRoomRef = useRef(inStudyRoom);
  inStudyRoomRef.current = inStudyRoom;
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;
  const onOpenTurntableRef = useRef(onOpenStudyTurntable);
  onOpenTurntableRef.current = onOpenStudyTurntable;
  const spotifyUsingDesktopRef = useRef(spotifyUsingDesktop);
  spotifyUsingDesktopRef.current = spotifyUsingDesktop;
  const spotifyTracksRef = useRef(spotifyTracks);
  spotifyTracksRef.current = spotifyTracks;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const isNight = theme === "dark";
  const activeSoundKind = mapSoundModeToKind(soundMode, isNight);
  const activeSoundLabel = SOUND_KIND_LABELS[activeSoundKind];

  const stopQrPolling = useCallback(() => {
    if (qrPollTimerRef.current !== null) {
      window.clearInterval(qrPollTimerRef.current);
      qrPollTimerRef.current = null;
    }
  }, []);

  // Load persisted local library + NetEase auth once at app boot
  useEffect(() => {
    let alive = true;
    const musicApi = window.diandian?.music;
    if (!musicApi) return undefined;

    void musicApi
      .getLibrary()
      .then((snap) => {
        if (!alive) return;
        setLocalTracks(snap.localTracks.map(mapLocalToVinyl));
        setNeteaseAccount(snap.neteaseAccount);
        setPinnedPlaylists(snap.pinnedNeteasePlaylists);
        setPinnedBilibiliPlaylists(snap.pinnedBilibiliPlaylists ?? []);
        setPinnedSpotifyPlaylists(snap.pinnedSpotifyPlaylists ?? []);
        if (snap.neteaseAccount.loggedIn) {
          void musicApi
            .getNeteaseUserPlaylists()
            .then((pls) => {
              if (alive) setUserPlaylists(pls);
            })
            .catch(() => undefined);
        }
      })
      .catch(() => undefined);

    if (musicApi.getSpotifyDesktopStatus) {
      void musicApi
        .getSpotifyDesktopStatus()
        .then((status) => {
          if (!alive) return;
          setSpotifyDesktopStatus(status);
          if (!status.canRemoteControl) {
            setSpotifyPlaybackModeState("preview");
          }
        })
        .catch(() => undefined);
    }

    return () => {
      alive = false;
      stopQrPolling();
      if (spotifyVolTimerRef.current !== null) {
        window.clearTimeout(spotifyVolTimerRef.current);
        spotifyVolTimerRef.current = null;
      }
    };
  }, [stopQrPolling]);

  const setSpotifyPlaybackMode = useCallback(
    (mode: SpotifyPlaybackMode) => {
      const effective: SpotifyPlaybackMode =
        mode === "desktop" && !spotifyDesktopStatus.canRemoteControl ? "preview" : mode;
      setSpotifyPlaybackModeState(effective);
      try {
        window.localStorage.setItem(SPOTIFY_MODE_KEY, effective);
      } catch {
        // Ignore
      }
    },
    [spotifyDesktopStatus.canRemoteControl],
  );

  // Persist ambient sound preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(SOUND_MODE_KEY, soundMode);
    } catch {
      // Ignore
    }
  }, [soundMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SOUND_VOLUME_KEY, soundVolume.toFixed(2));
    } catch {
      // Ignore
    }
  }, [soundVolume]);

  // Persistent WebAudio ambient study noise engine (survives entering/exiting 3D Study Room!)
  useEffect(() => {
    if (!ambientEngineRef.current) {
      ambientEngineRef.current = new StudyAmbientAudioEngine();
    }
    if (soundOpen) {
      ambientEngineRef.current.start(activeSoundKind, soundVolume);
      if (inStudyRoomRef.current) {
        setFloatingDismissed(false);
      }
    } else {
      ambientEngineRef.current.stop();
    }
  }, [soundOpen, activeSoundKind, soundVolume]);

  useEffect(
    () => () => {
      ambientEngineRef.current?.dispose();
      ambientEngineRef.current = null;
      crackleEngineRef.current?.dispose();
      crackleEngineRef.current = null;
    },
    [],
  );

  // Persist optional vinyl surface crackle preference
  useEffect(() => {
    try {
      window.localStorage.setItem(VINYL_CRACKLE_KEY, vinylCrackle ? "1" : "0");
    } catch {
      // Ignore
    }
  }, [vinylCrackle]);

  // Sync optional subtle vinyl surface crackle with active playback
  useEffect(() => {
    const shouldPlayCrackle = vinylCrackle && isPlaying && volume > 0.01;
    if (shouldPlayCrackle && !crackleEngineRef.current) {
      crackleEngineRef.current = new VinylCrackleEngine();
    }
    crackleEngineRef.current?.setActive(shouldPlayCrackle, volume);
  }, [vinylCrackle, isPlaying, volume]);

  // Sync HTML5 audio volume (and throttled Spotify Desktop volume when actively controlling it)
  useEffect(() => {
    const clamped = Math.max(0, Math.min(1, volume));
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
    if (spotifyUsingDesktop && window.diandian?.music?.controlSpotifyDesktop) {
      if (spotifyVolTimerRef.current !== null) {
        window.clearTimeout(spotifyVolTimerRef.current);
      }
      spotifyVolTimerRef.current = window.setTimeout(() => {
        spotifyVolTimerRef.current = null;
        void window.diandian.music
          .controlSpotifyDesktop({ action: "volume", value: clamped })
          .catch(() => undefined);
      }, 90);
    }
  }, [spotifyUsingDesktop, volume]);

  // Live playback sync when controlling local Spotify Desktop app (macOS)
  useEffect(() => {
    if (!spotifyUsingDesktop || !window.diandian?.music?.getSpotifyDesktopState) return undefined;
    let alive = true;
    const poll = () => {
      void window.diandian.music
        .getSpotifyDesktopState()
        .then((st) => {
          if (!alive || !spotifyUsingDesktopRef.current) return;
          if (!st.running) {
            setIsPlaying(false);
            setSpotifyUsingDesktop(false);
            return;
          }
          setIsPlaying(st.playing);
          if (typeof st.positionSec === "number") setCurrentTime(st.positionSec);
          if (typeof st.durationSec === "number" && st.durationSec > 0) setDuration(st.durationSec);
          if (st.trackId && currentTrackRef.current?.spotifyTrackId !== st.trackId) {
            const matched = spotifyTracksRef.current.find((t) => t.spotifyTrackId === st.trackId);
            if (matched) {
              setCurrentTrack(matched);
            } else if (st.title) {
              setCurrentTrack({
                id: `spotify:${st.trackId}`,
                source: "spotify",
                title: st.title,
                artist: st.artist || "Spotify",
                album: st.album,
                coverUrl: st.coverUrl,
                spotifyTrackId: st.trackId,
                spotifyUri: st.trackUri || `spotify:track:${st.trackId}`,
                spotifyWebUrl: `https://open.spotify.com/track/${st.trackId}`,
                durationSec: st.durationSec,
                formatLabel: "完整",
              });
            }
          }
        })
        .catch(() => undefined);
    };
    const timer = window.setInterval(poll, 1200);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [spotifyUsingDesktop]);

  const loadLyricsForTrack = useCallback(async (track: VinylTrackItem, seq: number) => {
    setLyrics([]);
    try {
      if (track.source === "local") {
        const res = await window.diandian.music.getLocalLyrics(track.id);
        if (playRequestSeqRef.current === seq) setLyrics(res.lines);
      } else if (track.source === "netease" && track.neteaseSongId) {
        const res = await window.diandian.music.getNeteaseSongLyric(track.neteaseSongId);
        if (playRequestSeqRef.current === seq) setLyrics(res.lines);
      }
    } catch {
      // Lyrics are optional; fail silently.
    }
  }, []);

  const playTrack = useCallback(
    async (track: VinylTrackItem, sourceQueue?: VinylTrackItem[]) => {
      const audio = audioRef.current;
      if (!audio) return;

      if (sourceQueue && sourceQueue.length > 0) {
        setQueue(sourceQueue);
      }

      const useSpotifyDesktop =
        track.source === "spotify" &&
        spotifyPlaybackMode === "desktop" &&
        spotifyDesktopStatus.canRemoteControl &&
        Boolean(track.spotifyUri);

      // Clicking the currently loaded track toggles play/pause smoothly
      if (currentTrackRef.current?.id === track.id) {
        if (useSpotifyDesktop && spotifyUsingDesktopRef.current) {
          const nextAction = isPlayingRef.current ? "pause" : "play";
          if (nextAction === "play" && inStudyRoomRef.current) {
            setFloatingDismissed(false);
          }
          setIsPlaying(nextAction === "play");
          void window.diandian.music
            .controlSpotifyDesktop({ action: nextAction })
            .then((st) => {
              setIsPlaying(st.playing);
              if (typeof st.positionSec === "number") setCurrentTime(st.positionSec);
            })
            .catch(() => undefined);
          return;
        }
        if (!useSpotifyDesktop && !spotifyUsingDesktopRef.current && audio.src) {
          if (audio.paused) {
            if (inStudyRoomRef.current) {
              setFloatingDismissed(false);
            }
            void audio.play().catch(() => undefined);
          } else {
            audio.pause();
          }
          return;
        }
      }

      const seq = ++playRequestSeqRef.current;
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSec ?? 0);
      setIsLoadingTrack(true);
      if (inStudyRoomRef.current) {
        setFloatingDismissed(false);
      }
      audio.pause();

      // Spotify Desktop Full-Track Control (macOS zero-config AppleScript bridge)
      if (useSpotifyDesktop && track.spotifyUri) {
        setLyrics([]);
        try {
          const st = await window.diandian.music.playSpotifyDesktopTrack({
            trackUri: track.spotifyUri,
            contextUri: track.spotifyContextUri,
          });
          if (playRequestSeqRef.current !== seq) return;
          setSpotifyUsingDesktop(true);
          setSpotifyDesktopStatus((prev) => ({ ...prev, running: true }));
          setIsLoadingTrack(false);
          setIsPlaying(st.playing ?? true);
          if (typeof st.positionSec === "number") setCurrentTime(st.positionSec);
          if (typeof st.durationSec === "number" && st.durationSec > 0) setDuration(st.durationSec);
          return;
        } catch {
          if (playRequestSeqRef.current !== seq) return;
          setSpotifyUsingDesktop(false);
          // Gracefully fall back to built-in 30s preview if Spotify desktop fails
          if (!track.spotifyPreviewUrl) {
            setIsLoadingTrack(false);
            setIsPlaying(false);
            onNotifyRef.current?.(`无法唤起本机 Spotify 播放《${track.title}》`, "error");
            return;
          }
        }
      }

      // Pause local Spotify Desktop when switching to any in-app <audio> source
      if (spotifyUsingDesktopRef.current) {
        setSpotifyUsingDesktop(false);
        void window.diandian.music
          .controlSpotifyDesktop({ action: "pause" })
          .catch(() => undefined);
      }

      void loadLyricsForTrack(track, seq);

      try {
        let resolvedUrl = track.audioUrl ?? "";
        if (track.source === "netease" && track.neteaseSongId) {
          const urlRes = await window.diandian.music.getNeteaseSongUrl(track.neteaseSongId);
          if (playRequestSeqRef.current !== seq) return;
          if (!urlRes.url) {
            setIsLoadingTrack(false);
            setIsPlaying(false);
            onNotifyRef.current?.(
              neteaseAccount.loggedIn
                ? `《${track.title}》暂无可用播放源（可能受版权或 VIP 限制）`
                : `《${track.title}》受限于版权/VIP，扫码登录网易云账号可尝试解锁`,
              "error",
            );
            return;
          }
          resolvedUrl = urlRes.url;
          if (urlRes.isTrial) {
            onNotifyRef.current?.(
              neteaseAccount.loggedIn
                ? `《${track.title}》当前为试听片段`
                : `《${track.title}》为 VIP 试听片段，扫码登录网易云会员可听完整版`,
              "info",
            );
          }
        } else if (track.source === "bilibili" && track.biliBvid) {
          const biliRes = await window.diandian.music.getBilibiliAudioUrl({
            bvid: track.biliBvid,
            cid: track.biliCid,
          });
          if (playRequestSeqRef.current !== seq) return;
          resolvedUrl = biliRes.url;
        } else if (track.source === "spotify") {
          if (!track.spotifyPreviewUrl) {
            setIsLoadingTrack(false);
            setIsPlaying(false);
            onNotifyRef.current?.(
              `《${track.title}》未提供 30s 试听，可点击右侧按钮在 Spotify 客户端听完整版`,
              "info",
            );
            return;
          }
          resolvedUrl = track.spotifyPreviewUrl;
          setDuration(30);
        }

        if (!resolvedUrl || playRequestSeqRef.current !== seq) {
          setIsLoadingTrack(false);
          return;
        }

        audio.src = resolvedUrl;
        audio.volume = Math.max(0, Math.min(1, volume));
        await audio.play();
        if (playRequestSeqRef.current === seq) {
          setIsLoadingTrack(false);
          setIsPlaying(true);
        }
      } catch {
        if (playRequestSeqRef.current === seq) {
          setIsLoadingTrack(false);
          setIsPlaying(false);
          onNotifyRef.current?.(`无法播放《${track.title}》，请检查音频文件或网络`, "error");
        }
      }
    },
    [
      loadLyricsForTrack,
      neteaseAccount.loggedIn,
      spotifyDesktopStatus.canRemoteControl,
      spotifyPlaybackMode,
      volume,
    ],
  );

  const stepTrack = useCallback(
    (delta: 1 | -1) => {
      const list = queueRef.current;
      if (list.length === 0) return;
      const cur = currentTrackRef.current;
      const idx = cur ? list.findIndex((item) => item.id === cur.id) : -1;
      let nextIdx: number;
      if (playModeRef.current === "shuffle" && list.length > 1) {
        do {
          nextIdx = Math.floor(Math.random() * list.length);
        } while (nextIdx === idx);
      } else if (idx < 0) {
        nextIdx = 0;
      } else {
        nextIdx = (idx + delta + list.length) % list.length;
      }
      const nextTrack = list[nextIdx];
      if (nextTrack) {
        void playTrack(nextTrack);
      }
    },
    [playTrack],
  );

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!currentTrackRef.current) {
      const first =
        activeTab === "local"
          ? localTracks[0] ?? CURATED_TRACKS[0]
          : activeTab === "netease"
            ? neteaseTracks[0] ?? CURATED_TRACKS[0]
            : activeTab === "bilibili"
              ? biliTracks[0] ?? CURATED_TRACKS[0]
              : activeTab === "spotify"
                ? spotifyTracks[0] ?? CURATED_TRACKS[0]
                : CURATED_TRACKS[0];
      const list =
        activeTab === "local" && localTracks.length > 0
          ? localTracks
          : activeTab === "netease" && neteaseTracks.length > 0
            ? neteaseTracks
            : activeTab === "bilibili" && biliTracks.length > 0
              ? biliTracks
              : activeTab === "spotify" && spotifyTracks.length > 0
                ? spotifyTracks
                : CURATED_TRACKS;
      if (first) {
        void playTrack(first, list);
      }
      return;
    }
    if (spotifyUsingDesktopRef.current) {
      const nextAction = isPlayingRef.current ? "pause" : "play";
      if (nextAction === "play" && inStudyRoomRef.current) {
        setFloatingDismissed(false);
      }
      setIsPlaying(nextAction === "play");
      void window.diandian.music
        .controlSpotifyDesktop({ action: nextAction })
        .then((st) => {
          setIsPlaying(st.playing);
          if (typeof st.positionSec === "number") setCurrentTime(st.positionSec);
        })
        .catch(() => undefined);
      return;
    }
    if (audio.paused) {
      if (inStudyRoomRef.current) {
        setFloatingDismissed(false);
      }
      void audio.play().catch(() => undefined);
    } else {
      audio.pause();
    }
  }, [activeTab, biliTracks, localTracks, neteaseTracks, playTrack, spotifyTracks]);

  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    playRequestSeqRef.current += 1;
    if (spotifyUsingDesktopRef.current) {
      setSpotifyUsingDesktop(false);
      void window.diandian.music
        .controlSpotifyDesktop({ action: "pause" })
        .catch(() => undefined);
    }
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setIsPlaying(false);
    setIsLoadingTrack(false);
    setCurrentTime(0);
  }, []);

  /** Completely exits the vinyl player session (stops music & ambient audio, clears track, hides floating disc & Dock tile). */
  const exitSession = useCallback(() => {
    const audio = audioRef.current;
    playRequestSeqRef.current += 1;
    if (spotifyUsingDesktopRef.current) {
      setSpotifyUsingDesktop(false);
      void window.diandian.music
        .controlSpotifyDesktop({ action: "pause" })
        .catch(() => undefined);
    }
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    setCurrentTrack(null);
    setIsPlaying(false);
    setIsLoadingTrack(false);
    setCurrentTime(0);
    setDuration(0);
    setLyrics([]);
    setSoundOpen(false);
    setFloatingPinned(false);
    setFloatingDismissed(false);
  }, []);

  const seekTo = useCallback((timeSec: number) => {
    if (!Number.isFinite(timeSec)) return;
    const clamped = Math.max(0, timeSec);
    setCurrentTime(clamped);
    if (spotifyUsingDesktopRef.current) {
      void window.diandian.music
        .controlSpotifyDesktop({ action: "seek", value: clamped })
        .catch(() => undefined);
      return;
    }
    if (audioRef.current) {
      audioRef.current.currentTime = clamped;
    }
  }, []);

  const cyclePlayMode = useCallback(() => {
    setPlayMode((prev) => (prev === "list" ? "single" : prev === "single" ? "shuffle" : "list"));
  }, []);

  const toggleVinylCrackle = useCallback(() => {
    setVinylCrackle((prev) => !prev);
  }, []);

  // Active lyric index
  const activeLyricIndex = useMemo(() => {
    if (lyrics.length === 0) return -1;
    let found = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i]!.timeSec <= currentTime + 0.15) {
        found = i;
      } else {
        break;
      }
    }
    return found;
  }, [currentTime, lyrics]);

  const activeLyricText = useMemo(
    () => pickDisplayLyricWhisper(lyrics, activeLyricIndex),
    [lyrics, activeLyricIndex],
  );

  const sourceLabel = currentTrack
    ? SOURCE_LABELS[currentTrack.source]
    : soundOpen
      ? "环境音"
      : "黑胶唱机";

  const nowPlayingSnapshot = useMemo<VinylNowPlayingSnapshot>(
    () => ({
      track: currentTrack,
      playing: isPlaying,
      sourceLabel,
    }),
    [currentTrack, isPlaying, sourceLabel],
  );

  // ---------- Local Library Actions ----------

  const importLocal = useCallback(async (mode: "files" | "directory") => {
    setImportingLocal(true);
    try {
      const res = await window.diandian.music.importLocal(mode);
      if (!res.canceled) {
        const mapped = res.tracks.map(mapLocalToVinyl);
        setLocalTracks(mapped);
        onNotifyRef.current?.(
          res.addedCount > 0 ? `已导入 ${res.addedCount} 首本地音频到黑胶库` : "未发现新的音频文件",
          res.addedCount > 0 ? "success" : "info",
        );
      }
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "导入本地音乐失败", "error");
    } finally {
      setImportingLocal(false);
    }
  }, []);

  const removeLocalTrack = useCallback(async (trackId: string) => {
    try {
      const res = await window.diandian.music.removeLocalTrack(trackId);
      setLocalTracks(res.tracks.map(mapLocalToVinyl));
    } catch {
      // Ignore
    }
  }, []);

  // ---------- NetEase Actions ----------

  const loadNeteasePlaylist = useCallback(async (idOrUrl: string, pin = false) => {
    setNeteaseLoading(true);
    try {
      const detail = await window.diandian.music.getNeteasePlaylistDetail({ idOrUrl, pin });
      const mapped = detail.tracks.map(mapNeteaseToVinyl);
      setNeteaseTracks(mapped);
      setActivePlaylistId(detail.id);
      setActivePlaylistName(detail.name);
      setActivePlaylistCoverUrl(detail.coverUrl ?? "");
      if (pin) {
        const snap = await window.diandian.music.getLibrary();
        setPinnedPlaylists(snap.pinnedNeteasePlaylists);
        onNotifyRef.current?.(`已收藏网易云歌单「${detail.name}」（${mapped.length} 首）`, "success");
      }
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "加载网易云歌单失败", "error");
    } finally {
      setNeteaseLoading(false);
    }
  }, []);

  const loadNeteaseRecommended = useCallback(async () => {
    setNeteaseLoading(true);
    try {
      const getRec = window.diandian?.music?.getNeteaseRecommendedSongs;
      if (typeof getRec === "function") {
        const res = await getRec();
        const mapped = res.tracks.map(mapNeteaseToVinyl);
        setNeteaseTracks(mapped);
        setActivePlaylistId(res.id || NETEASE_RECOMMEND_ID);
        setActivePlaylistName(res.name || "推荐音乐");
        setActivePlaylistCoverUrl("");
      } else {
        const firstQuick = QUICK_NETEASE_PLAYLISTS[0];
        if (firstQuick) {
          await loadNeteasePlaylist(firstQuick.id, false);
        }
      }
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "加载网易云推荐音乐失败", "error");
    } finally {
      setNeteaseLoading(false);
    }
  }, [loadNeteasePlaylist]);

  const submitNeteaseInput = useCallback(async () => {
    const raw = neteaseInput.trim();
    if (!raw) return;
    const looksLikePlaylist =
      /music\.163\.com/i.test(raw) || /playlist/i.test(raw) || /^\d{5,16}$/.test(raw);
    if (looksLikePlaylist) {
      await loadNeteasePlaylist(raw, true);
      return;
    }
    setNeteaseLoading(true);
    try {
      const songs = await window.diandian.music.searchNeteaseSongs(raw);
      const mapped = songs.map(mapNeteaseToVinyl);
      setNeteaseTracks(mapped);
      setActivePlaylistId(null);
      setActivePlaylistName(`搜索「${raw}」`);
      setActivePlaylistCoverUrl("");
      if (mapped.length === 0) {
        onNotifyRef.current?.(`未搜到「${raw}」相关曲目`, "info");
      }
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "网易云搜索失败", "error");
    } finally {
      setNeteaseLoading(false);
    }
  }, [loadNeteasePlaylist, neteaseInput]);

  const startNeteaseQr = useCallback(async () => {
    stopQrPolling();
    try {
      const started = await window.diandian.music.startNeteaseQr();
      setQrState({
        open: true,
        unikey: started.unikey,
        qrDataUrl: started.qrDataUrl,
        message: "请打开手机网易云音乐 App 扫一扫",
        expired: false,
      });

      qrPollTimerRef.current = window.setInterval(() => {
        void window.diandian.music
          .pollNeteaseQr(started.unikey)
          .then(async (poll) => {
            if (poll.status === "expired") {
              stopQrPolling();
              setQrState((prev) => (prev ? { ...prev, expired: true, message: poll.message } : null));
              return;
            }
            if (poll.status === "confirmed") {
              stopQrPolling();
              setQrState(null);
              const account = poll.account ?? { loggedIn: true };
              setNeteaseAccount(account);
              onNotifyRef.current?.(`已登录网易云音乐（${account.nickname || "已连接"}）`, "success");
              const pls = await window.diandian.music.getNeteaseUserPlaylists().catch(() => []);
              setUserPlaylists(pls);
              void loadNeteaseRecommended();
              return;
            }
            setQrState((prev) => (prev ? { ...prev, message: poll.message } : null));
          })
          .catch(() => undefined);
      }, 2000);
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "生成网易云二维码失败", "error");
    }
  }, [loadNeteaseRecommended, stopQrPolling]);

  const cancelNeteaseQr = useCallback(() => {
    stopQrPolling();
    setQrState(null);
  }, [stopQrPolling]);

  const logoutNetease = useCallback(async () => {
    stopQrPolling();
    setQrState(null);
    const next = await window.diandian.music.logoutNetease().catch(() => ({ loggedIn: false }));
    setNeteaseAccount(next);
    setUserPlaylists([]);
    onNotifyRef.current?.("已退出网易云账号", "info");
    void loadNeteaseRecommended();
  }, [loadNeteaseRecommended, stopQrPolling]);

  const removePinnedPlaylist = useCallback(async (playlistId: string) => {
    const res = await window.diandian.music.removePinnedNeteasePlaylist(playlistId).catch(() => null);
    if (res) setPinnedPlaylists(res.playlists);
  }, []);

  // ---------- Bilibili Audio & Study Playlist Actions ----------

  const loadBilibiliSource = useCallback(async (queryOrUrl: string, pin = false) => {
    const raw = queryOrUrl.trim();
    if (!raw) return;
    setBiliLoading(true);
    try {
      const detail = await window.diandian.music.resolveBilibiliInput({ queryOrUrl: raw, pin });
      const mapped = detail.tracks.map(mapBilibiliToVinyl);
      setBiliTracks(mapped);
      setActiveBiliId(detail.id);
      setActiveBiliName(detail.name);
      if (pin && detail.kind !== "search") {
        const snap = await window.diandian.music.getLibrary();
        setPinnedBilibiliPlaylists(snap.pinnedBilibiliPlaylists ?? []);
        onNotifyRef.current?.(`已收藏 B 站歌单「${detail.name}」（${mapped.length} 首）`, "success");
      } else if (mapped.length === 0) {
        onNotifyRef.current?.(`未在 B 站找到「${raw}」相关音频`, "info");
      }
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "加载 B 站音频失败", "error");
    } finally {
      setBiliLoading(false);
    }
  }, []);

  const loadBilibiliTheme = useCallback(async (themeId: string) => {
    const themePreset = QUICK_BILIBILI_THEMES.find((t) => t.id === themeId);
    if (!themePreset) return;
    setBiliLoading(true);
    try {
      const tracks = await window.diandian.music.searchBilibili(themePreset.keyword);
      const mapped = tracks.map(mapBilibiliToVinyl);
      setBiliTracks(mapped);
      setActiveBiliId(themePreset.id);
      setActiveBiliName(`B 站 · ${themePreset.name}`);
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "加载 B 站学习主题失败", "error");
    } finally {
      setBiliLoading(false);
    }
  }, []);

  const submitBilibiliInput = useCallback(async () => {
    const raw = biliInput.trim();
    if (!raw) return;
    const looksLikeLinkOrId =
      /bilibili\.com|b23\.tv|bili2233\.cn/i.test(raw) ||
      /\bBV1[0-9A-Za-z]{9}\b/.test(raw) ||
      /\bav\d{3,16}\b/i.test(raw) ||
      /^ml\d{4,16}$/i.test(raw);
    await loadBilibiliSource(raw, looksLikeLinkOrId);
  }, [biliInput, loadBilibiliSource]);

  const removePinnedBilibiliPlaylist = useCallback(async (playlistId: string) => {
    const res = await window.diandian.music.removePinnedBilibiliPlaylist(playlistId).catch(() => null);
    if (res) setPinnedBilibiliPlaylists(res.playlists);
  }, []);

  // ---------- Spotify Catalog & Desktop Control Actions ----------

  const loadSpotifyPlaylist = useCallback(async (idOrUrl: string, pin = false) => {
    const raw = idOrUrl.trim();
    if (!raw) return;
    setSpotifyLoading(true);
    try {
      const detail = await window.diandian.music.getSpotifyPlaylistDetail({ idOrUrl: raw, pin });
      const mapped = detail.tracks.map((t) => mapSpotifyToVinyl(t, detail.spotifyUri));
      setSpotifyTracks(mapped);
      setActiveSpotifyId(detail.spotifyId);
      setActiveSpotifyName(detail.name);
      setActiveSpotifyWebUrl(detail.webUrl);
      if (pin) {
        const snap = await window.diandian.music.getLibrary();
        setPinnedSpotifyPlaylists(snap.pinnedSpotifyPlaylists ?? []);
        onNotifyRef.current?.(`已收藏 Spotify 歌单「${detail.name}」（${mapped.length} 首）`, "success");
      }
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "加载 Spotify 歌单失败", "error");
    } finally {
      setSpotifyLoading(false);
    }
  }, []);

  const submitSpotifyInput = useCallback(async () => {
    const raw = spotifyInput.trim();
    if (!raw) return;
    await loadSpotifyPlaylist(raw, true);
  }, [loadSpotifyPlaylist, spotifyInput]);

  const removePinnedSpotifyPlaylist = useCallback(async (playlistId: string) => {
    const res = await window.diandian.music.removePinnedSpotifyPlaylist(playlistId).catch(() => null);
    if (res) setPinnedSpotifyPlaylists(res.playlists);
  }, []);

  const openSpotifyExternal = useCallback(async (uriOrUrl: string) => {
    try {
      await window.diandian.music.openSpotifyExternal(uriOrUrl);
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "无法打开 Spotify", "error");
    }
  }, []);

  // ---------- Option C: Floating Bottom-Right Vinyl Disc Orchestration ----------

  const hasSession = Boolean(currentTrack);
  const isAnyAudioPlaying = isPlaying;

  const floatingVisible = !inStudyRoom && (floatingPinned || (!floatingDismissed && hasSession));

  const showFloatingVinyl = useCallback(() => {
    setFloatingDismissed(false);
    setFloatingPinned(true);
  }, []);

  const dockFloatingVinyl = useCallback(() => {
    setFloatingPinned(false);
    setFloatingDismissed(true);
  }, []);

  const toggleFloatingVinyl = useCallback(() => {
    if (floatingVisible) {
      dockFloatingVinyl();
    } else {
      showFloatingVinyl();
    }
  }, [dockFloatingVinyl, floatingVisible, showFloatingVinyl]);

  const openStudyTurntable = useCallback(() => {
    onOpenTurntableRef.current();
  }, []);

  // Sync quantized playback state to native transparent floating vinyl child window
  const quantizedProgress = duration > 0 ? Math.round((Math.min(currentTime, duration) / duration) * 200) / 200 : 0;
  const quantizedTimeSec = Math.floor(currentTime);
  const quantizedDurationSec = Math.floor(duration);

  useEffect(() => {
    const musicApi = window.diandian?.music;
    if (!musicApi?.syncFloatingState) return;

    const payload: FloatingVinylStatePayload = {
      visible: floatingVisible,
      theme,
      title: currentTrack?.title ?? (soundOpen ? activeSoundLabel : "点点黑胶台"),
      artist: currentTrack?.artist ?? (soundOpen ? "书房环境白噪音" : "点击播放书房精选"),
      coverUrl: currentTrack?.coverUrl,
      sourceLabel,
      playing: isPlaying,
      isLoading: isLoadingTrack,
      progress: quantizedProgress,
      currentTimeSec: quantizedTimeSec,
      durationSec: quantizedDurationSec,
      lyric: activeLyricText,
      soundOpen,
      soundLabel: activeSoundLabel,
      hasTrack: Boolean(currentTrack),
    };

    const dedupeKey = JSON.stringify(payload);
    if (dedupeKey === lastSyncedKeyRef.current) return;
    lastSyncedKeyRef.current = dedupeKey;

    void musicApi.syncFloatingState(payload).catch(() => undefined);
  }, [
    activeLyricText,
    activeSoundLabel,
    currentTrack,
    floatingVisible,
    isLoadingTrack,
    isPlaying,
    quantizedDurationSec,
    quantizedProgress,
    quantizedTimeSec,
    soundOpen,
    sourceLabel,
    theme,
  ]);

  // Ensure floating vinyl hides if App unmounts
  useEffect(() => {
    return () => {
      const musicApi = window.diandian?.music;
      if (musicApi?.syncFloatingState) {
        void musicApi
          .syncFloatingState({
            visible: false,
            theme: "light",
            title: "点点黑胶台",
            artist: "",
            sourceLabel: "黑胶台",
            playing: false,
            isLoading: false,
            progress: 0,
            currentTimeSec: 0,
            durationSec: 0,
            lyric: "",
            soundOpen: false,
            soundLabel: "雨声",
            hasTrack: false,
          })
          .catch(() => undefined);
      }
    };
  }, []);

  // Listen for actions dispatched from the native floating vinyl child window
  const actionHandlersRef = useRef({
    togglePlayPause,
    stepTrack,
    toggleAmbient: () => setSoundOpen((v) => !v),
    openStudyTurntable,
    dockFloatingVinyl,
    exitSession,
  });
  actionHandlersRef.current = {
    togglePlayPause,
    stepTrack,
    toggleAmbient: () => setSoundOpen((v) => !v),
    openStudyTurntable,
    dockFloatingVinyl,
    exitSession,
  };

  useEffect(() => {
    const musicApi = window.diandian?.music;
    if (!musicApi?.onFloatingAction) return undefined;
    return musicApi.onFloatingAction((action: FloatingVinylAction) => {
      const h = actionHandlersRef.current;
      if (action.kind === "toggle-play") {
        h.togglePlayPause();
      } else if (action.kind === "prev") {
        h.stepTrack(-1);
      } else if (action.kind === "next") {
        h.stepTrack(1);
      } else if (action.kind === "toggle-ambient") {
        h.toggleAmbient();
      } else if (action.kind === "open-turntable") {
        h.openStudyTurntable();
      } else if (action.kind === "dock") {
        h.dockFloatingVinyl();
      } else if (action.kind === "quit") {
        h.exitSession();
      }
    });
  }, []);

  const contextValue = useMemo<StudyMusicContextValue>(
    () => ({
      activeTab,
      setActiveTab,
      queue,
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
      sourceLabel,
      nowPlayingSnapshot,
      hasSession,
      isAnyAudioPlaying,
      playTrack,
      togglePlayPause,
      stopPlayback,
      exitSession,
      stepTrack,
      seekTo,
      soundOpen,
      setSoundOpen,
      soundMode,
      setSoundMode,
      soundVolume,
      setSoundVolume,
      activeSoundKind,
      activeSoundLabel,
      floatingVisible,
      showFloatingVinyl,
      dockFloatingVinyl,
      toggleFloatingVinyl,
      openStudyTurntable,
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
    }),
    [
      activeBiliId,
      activeBiliName,
      activeLyricIndex,
      activeLyricText,
      activePlaylistCoverUrl,
      activePlaylistId,
      activePlaylistName,
      activeSoundKind,
      activeSoundLabel,
      activeSpotifyId,
      activeSpotifyName,
      activeSpotifyWebUrl,
      activeTab,
      biliInput,
      biliLoading,
      biliTracks,
      cancelNeteaseQr,
      currentTime,
      currentTrack,
      cyclePlayMode,
      dockFloatingVinyl,
      duration,
      exitSession,
      floatingVisible,
      hasSession,
      importLocal,
      importingLocal,
      isAnyAudioPlaying,
      isLoadingTrack,
      isPlaying,
      loadBilibiliSource,
      loadBilibiliTheme,
      loadNeteasePlaylist,
      loadNeteaseRecommended,
      loadSpotifyPlaylist,
      localTracks,
      logoutNetease,
      lyrics,
      neteaseAccount,
      neteaseInput,
      neteaseLoading,
      neteaseTracks,
      nowPlayingSnapshot,
      openSpotifyExternal,
      openStudyTurntable,
      pinnedBilibiliPlaylists,
      pinnedPlaylists,
      pinnedSpotifyPlaylists,
      playMode,
      playTrack,
      qrState,
      queue,
      removeLocalTrack,
      removePinnedBilibiliPlaylist,
      removePinnedPlaylist,
      removePinnedSpotifyPlaylist,
      seekTo,
      setSpotifyPlaybackMode,
      showFloatingVinyl,
      soundMode,
      soundOpen,
      soundVolume,
      sourceLabel,
      spotifyDesktopStatus,
      spotifyInput,
      spotifyLoading,
      spotifyPlaybackMode,
      spotifyTracks,
      spotifyUsingDesktop,
      startNeteaseQr,
      stepTrack,
      stopPlayback,
      submitBilibiliInput,
      submitNeteaseInput,
      submitSpotifyInput,
      toggleFloatingVinyl,
      togglePlayPause,
      toggleVinylCrackle,
      userPlaylists,
      vinylCrackle,
      volume,
    ],
  );

  return (
    <StudyMusicContext.Provider value={contextValue}>
      {/* Single persistent HTML5 audio element mounted at App root so exiting 3D Study Room never stops music */}
      <audio
        ref={audioRef}
        preload="metadata"
        style={{ display: "none" }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const dur = e.currentTarget.duration;
          if (Number.isFinite(dur) && dur > 0) setDuration(dur);
        }}
        onEnded={() => {
          if (playModeRef.current === "single" && audioRef.current) {
            audioRef.current.currentTime = 0;
            void audioRef.current.play().catch(() => undefined);
          } else {
            stepTrack(1);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setIsLoadingTrack(false);
        }}
      />
      {children}
    </StudyMusicContext.Provider>
  );
};

export function useOptionalStudyMusic(): StudyMusicContextValue | null {
  return useContext(StudyMusicContext);
}

export function useStudyMusic(): StudyMusicContextValue {
  const ctx = useContext(StudyMusicContext);
  if (!ctx) {
    throw new Error("useStudyMusic must be used inside <StudyMusicProvider>");
  }
  return ctx;
}
