/** Study Room Vinyl Turntable: local audio, NetEase, Bilibili, and Spotify integration. */

export interface SyncedLyricLine {
  timeSec: number;
  text: string;
}

export interface PublicLocalAudioTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverDataUrl?: string;
  audioUrl: string;
  ext: string;
  addedAt: string;
}

export interface NeteaseAccountProfile {
  loggedIn: boolean;
  userId?: number;
  nickname?: string;
  avatarUrl?: string;
}

export interface NeteasePlaylistSummary {
  id: string;
  name: string;
  coverUrl?: string;
  trackCount: number;
  creatorName?: string;
  isLiked?: boolean;
}

export interface NeteaseTrackSummary {
  id: string;
  songId: number;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  durationSec?: number;
  fee?: number;
}

export interface NeteasePlaylistDetail extends NeteasePlaylistSummary {
  description?: string;
  tracks: NeteaseTrackSummary[];
}

export interface NeteaseRecommendResult {
  id: string;
  name: string;
  tracks: NeteaseTrackSummary[];
  isPersonalized: boolean;
}

export type BilibiliPlaylistKind = "video" | "favlist" | "season" | "search";

export interface BilibiliTrackSummary {
  id: string;
  bvid: string;
  cid?: number;
  page?: number;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  durationSec?: number;
}

export interface BilibiliPlaylistSummary {
  id: string;
  kind: BilibiliPlaylistKind;
  sourceRef: string;
  name: string;
  coverUrl?: string;
  creatorName?: string;
  trackCount: number;
}

export interface BilibiliPlaylistDetail extends BilibiliPlaylistSummary {
  tracks: BilibiliTrackSummary[];
}

export type SpotifyEntityKind = "playlist" | "album" | "track";

export interface SpotifyTrackSummary {
  id: string;
  spotifyTrackId: string;
  spotifyUri: string;
  webUrl: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  durationSec?: number;
  previewUrl?: string;
}

export interface SpotifyPlaylistSummary {
  id: string;
  kind: SpotifyEntityKind;
  spotifyId: string;
  spotifyUri: string;
  webUrl: string;
  name: string;
  coverUrl?: string;
  creatorName?: string;
  trackCount: number;
}

export interface SpotifyPlaylistDetail extends SpotifyPlaylistSummary {
  tracks: SpotifyTrackSummary[];
}

export interface SpotifyDesktopStatus {
  platform: string;
  installed: boolean;
  running: boolean;
  canRemoteControl: boolean;
}

export interface SpotifyDesktopPlaybackState {
  running: boolean;
  playing: boolean;
  trackUri?: string;
  trackId?: string;
  title?: string;
  artist?: string;
  album?: string;
  coverUrl?: string;
  positionSec?: number;
  durationSec?: number;
  volume?: number;
}

export type SpotifyDesktopControlAction =
  | "play"
  | "pause"
  | "toggle"
  | "next"
  | "previous"
  | "seek"
  | "volume";

export interface StudyMusicLibrarySnapshot {
  localTracks: PublicLocalAudioTrack[];
  neteaseAccount: NeteaseAccountProfile;
  pinnedNeteasePlaylists: NeteasePlaylistSummary[];
  pinnedBilibiliPlaylists: BilibiliPlaylistSummary[];
  pinnedSpotifyPlaylists: SpotifyPlaylistSummary[];
}

export interface NeteaseQrStartResult {
  unikey: string;
  qrUrl: string;
  qrDataUrl: string;
}

export interface NeteaseQrPollStatus {
  status: "waiting" | "scanned" | "expired" | "confirmed";
  message: string;
  account?: NeteaseAccountProfile;
}

export type FloatingVinylActionKind =
  | "toggle-play"
  | "prev"
  | "next"
  | "toggle-ambient"
  | "open-turntable"
  | "dock"
  | "quit";

export interface FloatingVinylAction {
  kind: FloatingVinylActionKind;
}

export interface FloatingVinylStatePayload {
  visible: boolean;
  theme: "light" | "dark";
  title: string;
  artist: string;
  coverUrl?: string;
  sourceLabel: string;
  playing: boolean;
  isLoading: boolean;
  /** 0..1 quantized playback ratio for outer vinyl ring. */
  progress: number;
  currentTimeSec: number;
  durationSec: number;
  lyric: string;
  soundOpen: boolean;
  soundLabel: string;
  hasTrack: boolean;
  /** Direction the hover capsule should expand toward (computed by VinylWindowController). */
  expandDir?: "left" | "right";
  /** Authoritative hover-expanded state driven by native cursor tracking in VinylWindowController. */
  expanded?: boolean;
}
