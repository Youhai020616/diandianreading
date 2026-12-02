import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type {
  FloatingVinylAction,
  FloatingVinylStatePayload,
  NeteaseAccountProfile,
  NeteasePlaylistSummary,
  NeteaseTrackSummary,
  PublicLocalAudioTrack,
  SyncedLyricLine,
} from "../../types/desktop";
import { DIORAMA_MUSIC_TRACKS } from "./dioramaMusicTracks";
import {
  SOUND_KIND_LABELS,
  StudyAmbientAudioEngine,
  type ResolvedSoundKind,
  type StudySoundMode,
} from "./studyAmbientAudio";

export type VinylSourceTab = "curated" | "local" | "netease";
export type VinylPlayMode = "list" | "single" | "shuffle";

export interface VinylTrackItem {
  id: string;
  source: VinylSourceTab;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  audioUrl?: string;
  neteaseSongId?: number;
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
  local: "本地音乐",
  netease: "网易云",
};

export const QUICK_NETEASE_PLAYLISTS: ReadonlyArray<{ id: string; name: string }> = [
  { id: "3778678", name: "热歌榜" },
  { id: "19723756", name: "飙升榜" },
  { id: "2884035", name: "原创榜" },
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

const SOUND_MODE_KEY = "diandian.studySoundMode.v1";
const SOUND_VOLUME_KEY = "diandian.studySoundVolume.v1";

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
  neteaseTracks: VinylTrackItem[];
  neteaseInput: string;
  setNeteaseInput: (value: string) => void;
  neteaseLoading: boolean;
  qrState: NeteaseQrState | null;
  loadNeteasePlaylist: (idOrUrl: string, pin?: boolean) => Promise<void>;
  submitNeteaseInput: () => Promise<void>;
  startNeteaseQr: () => Promise<void>;
  cancelNeteaseQr: () => void;
  logoutNetease: () => Promise<void>;
  removePinnedPlaylist: (playlistId: string) => Promise<void>;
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
  const [neteaseTracks, setNeteaseTracks] = useState<VinylTrackItem[]>([]);
  const [neteaseInput, setNeteaseInput] = useState("");
  const [neteaseLoading, setNeteaseLoading] = useState(false);
  const [qrState, setQrState] = useState<NeteaseQrState | null>(null);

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

    return () => {
      alive = false;
      stopQrPolling();
    };
  }, [stopQrPolling]);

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
    },
    [],
  );

  // Sync HTML5 audio volume
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume]);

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

      // Clicking the currently loaded track toggles play/pause smoothly
      if (currentTrackRef.current?.id === track.id && audio.src) {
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

      const seq = ++playRequestSeqRef.current;
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.durationSec ?? 0);
      setIsLoadingTrack(true);
      if (inStudyRoomRef.current) {
        setFloatingDismissed(false);
      }
      audio.pause();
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
    [loadLyricsForTrack, neteaseAccount.loggedIn, volume],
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
            : CURATED_TRACKS[0];
      const list =
        activeTab === "local" && localTracks.length > 0
          ? localTracks
          : activeTab === "netease" && neteaseTracks.length > 0
            ? neteaseTracks
            : CURATED_TRACKS;
      if (first) {
        void playTrack(first, list);
      }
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
  }, [activeTab, localTracks, neteaseTracks, playTrack]);

  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    playRequestSeqRef.current += 1;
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
    if (audioRef.current) {
      audioRef.current.currentTime = clamped;
    }
  }, []);

  const cyclePlayMode = useCallback(() => {
    setPlayMode((prev) => (prev === "list" ? "single" : prev === "single" ? "shuffle" : "list"));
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

  const activeLyricText =
    activeLyricIndex >= 0 && lyrics[activeLyricIndex] ? lyrics[activeLyricIndex]!.text : "";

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
              if (pls[0]) {
                void loadNeteasePlaylist(pls[0].id, false);
              }
              return;
            }
            setQrState((prev) => (prev ? { ...prev, message: poll.message } : null));
          })
          .catch(() => undefined);
      }, 2000);
    } catch (error) {
      onNotifyRef.current?.(error instanceof Error ? error.message : "生成网易云二维码失败", "error");
    }
  }, [loadNeteasePlaylist, stopQrPolling]);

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
  }, [stopQrPolling]);

  const removePinnedPlaylist = useCallback(async (playlistId: string) => {
    const res = await window.diandian.music.removePinnedNeteasePlaylist(playlistId).catch(() => null);
    if (res) setPinnedPlaylists(res.playlists);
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
      neteaseTracks,
      neteaseInput,
      setNeteaseInput,
      neteaseLoading,
      qrState,
      loadNeteasePlaylist,
      submitNeteaseInput,
      startNeteaseQr,
      cancelNeteaseQr,
      logoutNetease,
      removePinnedPlaylist,
    }),
    [
      activeLyricIndex,
      activeLyricText,
      activePlaylistId,
      activePlaylistName,
      activeSoundKind,
      activeSoundLabel,
      activeTab,
      cancelNeteaseQr,
      currentTime,
      currentTrack,
      cyclePlayMode,
      dockFloatingVinyl,
      duration,
      floatingVisible,
      hasSession,
      importLocal,
      importingLocal,
      isAnyAudioPlaying,
      isLoadingTrack,
      isPlaying,
      loadNeteasePlaylist,
      localTracks,
      logoutNetease,
      lyrics,
      neteaseAccount,
      neteaseInput,
      neteaseLoading,
      neteaseTracks,
      nowPlayingSnapshot,
      openStudyTurntable,
      pinnedPlaylists,
      playMode,
      playTrack,
      qrState,
      queue,
      removeLocalTrack,
      removePinnedPlaylist,
      seekTo,
      showFloatingVinyl,
      soundMode,
      soundOpen,
      soundVolume,
      sourceLabel,
      startNeteaseQr,
      stepTrack,
      stopPlayback,
      exitSession,
      submitNeteaseInput,
      toggleFloatingVinyl,
      togglePlayPause,
      userPlaylists,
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
