import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { protocol, safeStorage, type CustomScheme } from "electron";
import type {
  BilibiliPlaylistDetail,
  BilibiliPlaylistSummary,
  BilibiliTrackSummary,
  SpotifyDesktopControlAction,
  SpotifyDesktopPlaybackState,
  SpotifyDesktopStatus,
  SpotifyPlaylistDetail,
  SpotifyPlaylistSummary,
} from "../../src/types/desktop/music";
import { BilibiliAudioClient } from "./bilibiliClient";
import {
  collectAudioFilesFromPaths,
  extractLocalTrackRecord,
  getAudioMimeType,
  readSiblingLrcFile,
  type LocalAudioTrackRecord,
} from "./localAudioScanner";
import {
  NeteaseMusicClient,
  type NeteaseAccountProfile,
  type NeteasePlaylistDetail,
  type NeteasePlaylistSummary,
  type NeteaseQrPollResult,
  type NeteaseQrStartResult,
  type NeteaseRecommendResult,
  type NeteaseTrackSummary,
  type SyncedLyricLine,
} from "./neteaseClient";
import { SpotifyCatalogClient } from "./spotifyClient";
import { SpotifyDesktopBridge } from "./spotifyDesktopBridge";

export const STUDY_AUDIO_SCHEME = "study-audio";

export const PRIVILEGED_STUDY_AUDIO_SCHEMES: CustomScheme[] = [
  {
    scheme: STUDY_AUDIO_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
];

export function registerStudyAudioPrivilegedSchemes(): void {
  protocol.registerSchemesAsPrivileged(PRIVILEGED_STUDY_AUDIO_SCHEMES);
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

export interface StudyMusicLibrarySnapshot {
  localTracks: PublicLocalAudioTrack[];
  neteaseAccount: NeteaseAccountProfile;
  pinnedNeteasePlaylists: NeteasePlaylistSummary[];
  pinnedBilibiliPlaylists: BilibiliPlaylistSummary[];
  pinnedSpotifyPlaylists: SpotifyPlaylistSummary[];
}

interface BiliStreamEntry {
  bvid: string;
  cid: number;
  urls: string[];
  mimeType: string;
  expiresAt: number;
}

const BILI_STREAM_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

interface StoredNeteaseAuth {
  version: 1;
  encrypted: boolean;
  cookiePayload: string;
  profile?: NeteaseAccountProfile;
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

export class StudyMusicService {
  private readonly userDataDir: string;
  private readonly netease = new NeteaseMusicClient();
  private readonly bilibili = new BilibiliAudioClient();
  private readonly spotify = new SpotifyCatalogClient();
  private readonly spotifyDesktop = new SpotifyDesktopBridge();
  private readonly localTracks = new Map<string, LocalAudioTrackRecord>();
  private readonly biliStreams = new Map<string, BiliStreamEntry>();
  private pinnedNeteasePlaylists: NeteasePlaylistSummary[] = [];
  private pinnedBilibiliPlaylists: BilibiliPlaylistSummary[] = [];
  private pinnedSpotifyPlaylists: SpotifyPlaylistSummary[] = [];
  private neteaseCookie = "";
  private neteaseProfile: NeteaseAccountProfile = { loggedIn: false };
  private loaded = false;
  private protocolRegistered = false;

  constructor(userDataDir: string) {
    this.userDataDir = userDataDir;
  }

  private localLibraryPath(): string {
    return path.join(this.userDataDir, "music", "local-library.json");
  }

  private neteasePlaylistsPath(): string {
    return path.join(this.userDataDir, "music", "netease-playlists.json");
  }

  private bilibiliPlaylistsPath(): string {
    return path.join(this.userDataDir, "music", "bilibili-playlists.json");
  }

  private spotifyPlaylistsPath(): string {
    return path.join(this.userDataDir, "music", "spotify-playlists.json");
  }

  private neteaseAuthPath(): string {
    return path.join(this.userDataDir, "music", "netease-auth.json");
  }

  private async handleBiliStreamProxy(token: string, request: Request): Promise<Response> {
    let entry = this.biliStreams.get(token);
    if (!entry) {
      return new Response("Stream Token Not Found", { status: 404 });
    }

    const fetchWithFallback = async (
      urls: readonly string[],
      bvid: string,
      rangeHeader: string | null,
    ): Promise<Response | null> => {
      for (const upstreamUrl of urls) {
        try {
          const headers: Record<string, string> = {
            "User-Agent": BILI_STREAM_UA,
            Referer: `https://www.bilibili.com/video/${bvid}`,
            Origin: "https://www.bilibili.com",
          };
          if (rangeHeader) {
            headers.Range = rangeHeader;
          }
          const upstream = await fetch(upstreamUrl, {
            method: request.method === "HEAD" ? "HEAD" : "GET",
            headers,
          });
          if (upstream.status === 200 || upstream.status === 206) {
            return upstream;
          }
        } catch {
          // Try next backup CDN URL
        }
      }
      return null;
    };

    const rangeHeader = request.headers.get("range");
    let upstream: Response | null = null;
    if (Date.now() < entry.expiresAt) {
      upstream = await fetchWithFallback(entry.urls, entry.bvid, rangeHeader);
    }

    // Refresh expired / 403 Bilibili CDN URLs seamlessly once
    if (!upstream) {
      try {
        const refreshed = await this.bilibili.getAudioStreamUrl(entry.bvid, entry.cid);
        entry = {
          bvid: refreshed.bvid,
          cid: refreshed.cid,
          urls: refreshed.urls,
          mimeType: refreshed.mimeType,
          expiresAt: Date.now() + 90 * 60 * 1000,
        };
        this.biliStreams.set(token, entry);
        upstream = await fetchWithFallback(entry.urls, entry.bvid, rangeHeader);
      } catch {
        return new Response("Bilibili Stream Refresh Failed", { status: 502 });
      }
    }

    if (!upstream) {
      return new Response("Upstream Bilibili Audio Unavailable", { status: 502 });
    }

    const outHeaders = new Headers();
    outHeaders.set("Content-Type", entry.mimeType || "audio/mp4");
    outHeaders.set("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
    outHeaders.set("Cache-Control", "no-store");
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) outHeaders.set("Content-Length", contentLength);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) outHeaders.set("Content-Range", contentRange);

    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  }

  registerAudioProtocol(): void {
    if (this.protocolRegistered) return;
    this.protocolRegistered = true;

    protocol.handle(STUDY_AUDIO_SCHEME, async (request) => {
      try {
        const parsed = new URL(request.url);
        if (parsed.hostname === "bili-stream") {
          const token = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
          return await this.handleBiliStreamProxy(token, request);
        }
        if (parsed.hostname !== "track") {
          return new Response("Not Found", { status: 404 });
        }
        const trackId = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
        const filePath = this.getLocalTrackFilePath(trackId);
        if (!filePath || !fs.existsSync(filePath)) {
          return new Response("Track Not Found", { status: 404 });
        }

        const stat = fs.statSync(filePath);
        const totalSize = stat.size;
        const contentType = getAudioMimeType(filePath);
        const rangeHeader = request.headers.get("range");

        if (rangeHeader) {
          const match = /bytes=(\d*)-(\d*)/i.exec(rangeHeader);
          if (match) {
            const start = match[1] ? Number(match[1]) : 0;
            const end = match[2] ? Math.min(totalSize - 1, Number(match[2])) : totalSize - 1;
            if (start >= 0 && start <= end && end < totalSize) {
              const chunkSize = end - start + 1;
              const stream = Readable.toWeb(fs.createReadStream(filePath, { start, end })) as ReadableStream;
              return new Response(stream, {
                status: 206,
                headers: {
                  "Content-Type": contentType,
                  "Content-Length": String(chunkSize),
                  "Content-Range": `bytes ${start}-${end}/${totalSize}`,
                  "Accept-Ranges": "bytes",
                  "Cache-Control": "no-store",
                },
              });
            }
          }
        }

        const stream = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream;
        return new Response(stream, {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Content-Length": String(totalSize),
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          },
        });
      } catch {
        return new Response("Audio Stream Error", { status: 500 });
      }
    });
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;

    try {
      const parsed = JSON.parse(fs.readFileSync(this.localLibraryPath(), "utf8")) as {
        tracks?: LocalAudioTrackRecord[];
      };
      for (const item of parsed.tracks ?? []) {
        if (item && typeof item.id === "string" && typeof item.filePath === "string" && fs.existsSync(item.filePath)) {
          this.localTracks.set(item.id, item);
        }
      }
    } catch {
      // Fresh library.
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.neteasePlaylistsPath(), "utf8")) as {
        playlists?: NeteasePlaylistSummary[];
      };
      this.pinnedNeteasePlaylists = Array.isArray(parsed.playlists) ? parsed.playlists.slice(0, 24) : [];
    } catch {
      this.pinnedNeteasePlaylists = [];
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.bilibiliPlaylistsPath(), "utf8")) as {
        playlists?: BilibiliPlaylistSummary[];
      };
      this.pinnedBilibiliPlaylists = Array.isArray(parsed.playlists) ? parsed.playlists.slice(0, 24) : [];
    } catch {
      this.pinnedBilibiliPlaylists = [];
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(this.spotifyPlaylistsPath(), "utf8")) as {
        playlists?: SpotifyPlaylistSummary[];
      };
      this.pinnedSpotifyPlaylists = Array.isArray(parsed.playlists) ? parsed.playlists.slice(0, 24) : [];
    } catch {
      this.pinnedSpotifyPlaylists = [];
    }

    try {
      const stored = JSON.parse(fs.readFileSync(this.neteaseAuthPath(), "utf8")) as StoredNeteaseAuth;
      if (stored && typeof stored.cookiePayload === "string" && stored.cookiePayload) {
        if (stored.encrypted && safeStorage.isEncryptionAvailable()) {
          this.neteaseCookie = safeStorage.decryptString(Buffer.from(stored.cookiePayload, "base64"));
        } else if (!stored.encrypted) {
          this.neteaseCookie = stored.cookiePayload;
        }
        if (this.neteaseCookie && stored.profile?.loggedIn) {
          this.neteaseProfile = stored.profile;
        }
      }
    } catch {
      this.neteaseCookie = "";
      this.neteaseProfile = { loggedIn: false };
    }
  }

  private saveLocalLibrary(): void {
    writeJsonAtomic(this.localLibraryPath(), {
      version: 1,
      tracks: [...this.localTracks.values()],
    });
  }

  private savePinnedPlaylists(): void {
    writeJsonAtomic(this.neteasePlaylistsPath(), {
      version: 1,
      playlists: this.pinnedNeteasePlaylists,
    });
  }

  private savePinnedBilibiliPlaylists(): void {
    writeJsonAtomic(this.bilibiliPlaylistsPath(), {
      version: 1,
      playlists: this.pinnedBilibiliPlaylists,
    });
  }

  private savePinnedSpotifyPlaylists(): void {
    writeJsonAtomic(this.spotifyPlaylistsPath(), {
      version: 1,
      playlists: this.pinnedSpotifyPlaylists,
    });
  }

  private saveNeteaseAuth(cookie: string, profile: NeteaseAccountProfile): void {
    this.neteaseCookie = cookie;
    this.neteaseProfile = profile;
    if (!cookie) {
      try {
        if (fs.existsSync(this.neteaseAuthPath())) fs.rmSync(this.neteaseAuthPath(), { force: true });
      } catch {
        // Ignore
      }
      return;
    }
    const canEncrypt = safeStorage.isEncryptionAvailable();
    const payload: StoredNeteaseAuth = {
      version: 1,
      encrypted: canEncrypt,
      cookiePayload: canEncrypt ? safeStorage.encryptString(cookie).toString("base64") : cookie,
      profile,
    };
    writeJsonAtomic(this.neteaseAuthPath(), payload);
  }

  private toPublicLocalTrack(rec: LocalAudioTrackRecord): PublicLocalAudioTrack {
    return {
      id: rec.id,
      title: rec.title,
      artist: rec.artist,
      album: rec.album,
      coverDataUrl: rec.coverDataUrl,
      audioUrl: `${STUDY_AUDIO_SCHEME}://track/${encodeURIComponent(rec.id)}`,
      ext: rec.ext,
      addedAt: rec.addedAt,
    };
  }

  getLocalTrackFilePath(trackId: string): string | null {
    this.ensureLoaded();
    return this.localTracks.get(trackId)?.filePath ?? null;
  }

  getLibrarySnapshot(): StudyMusicLibrarySnapshot {
    this.ensureLoaded();
    return {
      localTracks: [...this.localTracks.values()].map((rec) => this.toPublicLocalTrack(rec)),
      neteaseAccount: this.neteaseProfile,
      pinnedNeteasePlaylists: [...this.pinnedNeteasePlaylists],
      pinnedBilibiliPlaylists: [...this.pinnedBilibiliPlaylists],
      pinnedSpotifyPlaylists: [...this.pinnedSpotifyPlaylists],
    };
  }

  importLocalPaths(paths: readonly string[]): {
    addedCount: number;
    tracks: PublicLocalAudioTrack[];
  } {
    this.ensureLoaded();
    const audioFiles = collectAudioFilesFromPaths(paths, 200);
    let addedCount = 0;
    for (const filePath of audioFiles) {
      const rec = extractLocalTrackRecord(filePath);
      if (!this.localTracks.has(rec.id)) {
        addedCount += 1;
      }
      this.localTracks.set(rec.id, rec);
    }
    if (audioFiles.length > 0) {
      this.saveLocalLibrary();
    }
    return {
      addedCount,
      tracks: [...this.localTracks.values()].map((rec) => this.toPublicLocalTrack(rec)),
    };
  }

  removeLocalTrack(trackId: string): PublicLocalAudioTrack[] {
    this.ensureLoaded();
    if (this.localTracks.delete(trackId)) {
      this.saveLocalLibrary();
    }
    return [...this.localTracks.values()].map((rec) => this.toPublicLocalTrack(rec));
  }

  clearLocalTracks(): PublicLocalAudioTrack[] {
    this.ensureLoaded();
    this.localTracks.clear();
    this.saveLocalLibrary();
    return [];
  }

  getLocalTrackLyrics(trackId: string): { lines: SyncedLyricLine[]; rawLrc: string } {
    this.ensureLoaded();
    const rec = this.localTracks.get(trackId);
    if (!rec) return { lines: [], rawLrc: "" };
    return readSiblingLrcFile(rec.filePath);
  }

  // ---------- NetEase Cloud Music ----------

  async startNeteaseQr(): Promise<NeteaseQrStartResult> {
    this.ensureLoaded();
    return this.netease.createQrLogin();
  }

  async pollNeteaseQr(unikey: string): Promise<{
    status: NeteaseQrPollResult["status"];
    message: string;
    account?: NeteaseAccountProfile;
  }> {
    this.ensureLoaded();
    const res = await this.netease.pollQrLogin(unikey);
    if (res.status === "confirmed" && res.cookie) {
      const profile = res.profile ?? { loggedIn: true };
      this.saveNeteaseAuth(res.cookie, profile);
      return { status: "confirmed", message: res.message, account: profile };
    }
    return { status: res.status, message: res.message };
  }

  async refreshNeteaseAccount(): Promise<NeteaseAccountProfile> {
    this.ensureLoaded();
    if (!this.neteaseCookie) {
      this.neteaseProfile = { loggedIn: false };
      return this.neteaseProfile;
    }
    const profile = await this.netease.getAccount(this.neteaseCookie).catch(() => this.neteaseProfile);
    if (!profile.loggedIn) {
      this.saveNeteaseAuth("", { loggedIn: false });
    } else {
      this.saveNeteaseAuth(this.neteaseCookie, profile);
    }
    return profile;
  }

  logoutNetease(): NeteaseAccountProfile {
    this.ensureLoaded();
    this.saveNeteaseAuth("", { loggedIn: false });
    return { loggedIn: false };
  }

  async getNeteaseUserPlaylists(): Promise<NeteasePlaylistSummary[]> {
    this.ensureLoaded();
    if (!this.neteaseCookie) return [];
    let profile = this.neteaseProfile;
    if (!profile.loggedIn || !profile.userId) {
      profile = await this.refreshNeteaseAccount();
    }
    if (!profile.loggedIn || !profile.userId) return [];
    return this.netease.getUserPlaylists(profile.userId, this.neteaseCookie);
  }

  async getNeteasePlaylistDetail(
    idOrUrl: string,
    options: { pin?: boolean } = {},
  ): Promise<NeteasePlaylistDetail> {
    this.ensureLoaded();
    const detail = await this.netease.getPlaylistDetail(idOrUrl, this.neteaseCookie);
    if (options.pin) {
      const summary: NeteasePlaylistSummary = {
        id: detail.id,
        name: detail.name,
        coverUrl: detail.coverUrl,
        trackCount: detail.trackCount,
        creatorName: detail.creatorName,
      };
      this.pinnedNeteasePlaylists = [
        summary,
        ...this.pinnedNeteasePlaylists.filter((p) => p.id !== detail.id),
      ].slice(0, 24);
      this.savePinnedPlaylists();
    }
    return detail;
  }

  removePinnedNeteasePlaylist(playlistId: string): NeteasePlaylistSummary[] {
    this.ensureLoaded();
    this.pinnedNeteasePlaylists = this.pinnedNeteasePlaylists.filter((p) => p.id !== playlistId);
    this.savePinnedPlaylists();
    return [...this.pinnedNeteasePlaylists];
  }

  async getNeteaseRecommendedSongs(): Promise<NeteaseRecommendResult> {
    this.ensureLoaded();
    return this.netease.getRecommendedSongs(this.neteaseCookie);
  }

  async searchNeteaseSongs(query: string): Promise<NeteaseTrackSummary[]> {
    this.ensureLoaded();
    return this.netease.searchSongs(query, this.neteaseCookie);
  }

  async getNeteaseSongUrl(songId: number): Promise<{ url: string | null; isTrial: boolean; br?: number }> {
    this.ensureLoaded();
    return this.netease.getSongPlayUrl(songId, this.neteaseCookie);
  }

  async getNeteaseSongLyric(songId: number): Promise<{ lines: SyncedLyricLine[]; rawLrc: string }> {
    this.ensureLoaded();
    return this.netease.getSongLyric(songId, this.neteaseCookie);
  }

  // ---------- Bilibili Audio & Study Playlists ----------

  async resolveBilibiliInput(
    queryOrUrl: string,
    options: { pin?: boolean } = {},
  ): Promise<BilibiliPlaylistDetail> {
    this.ensureLoaded();
    const detail = await this.bilibili.resolveInput(queryOrUrl);
    if (options.pin && detail.kind !== "search" && detail.tracks.length > 0) {
      const summary: BilibiliPlaylistSummary = {
        id: detail.id,
        kind: detail.kind,
        sourceRef: detail.sourceRef,
        name: detail.name,
        coverUrl: detail.coverUrl,
        creatorName: detail.creatorName,
        trackCount: detail.trackCount,
      };
      this.pinnedBilibiliPlaylists = [
        summary,
        ...this.pinnedBilibiliPlaylists.filter((p) => p.id !== detail.id),
      ].slice(0, 24);
      this.savePinnedBilibiliPlaylists();
    }
    return detail;
  }

  async searchBilibili(query: string): Promise<BilibiliTrackSummary[]> {
    this.ensureLoaded();
    return this.bilibili.searchVideos(query);
  }

  removePinnedBilibiliPlaylist(playlistId: string): BilibiliPlaylistSummary[] {
    this.ensureLoaded();
    this.pinnedBilibiliPlaylists = this.pinnedBilibiliPlaylists.filter((p) => p.id !== playlistId);
    this.savePinnedBilibiliPlaylists();
    return [...this.pinnedBilibiliPlaylists];
  }

  async getBilibiliAudioUrl(
    bvid: string,
    cid?: number,
  ): Promise<{ url: string; cid: number; qualityId: number }> {
    this.ensureLoaded();
    const resolved = await this.bilibili.getAudioStreamUrl(bvid, cid);
    const token = crypto.randomBytes(16).toString("hex");
    if (this.biliStreams.size >= 64) {
      const oldestKey = this.biliStreams.keys().next().value;
      if (oldestKey) this.biliStreams.delete(oldestKey);
    }
    this.biliStreams.set(token, {
      bvid: resolved.bvid,
      cid: resolved.cid,
      urls: resolved.urls,
      mimeType: resolved.mimeType,
      expiresAt: Date.now() + 90 * 60 * 1000,
    });
    return {
      url: `${STUDY_AUDIO_SCHEME}://bili-stream/${token}`,
      cid: resolved.cid,
      qualityId: resolved.qualityId,
    };
  }

  // ---------- Spotify Catalog & Native Desktop Bridge ----------

  async getSpotifyPlaylistDetail(
    idOrUrl: string,
    options: { pin?: boolean } = {},
  ): Promise<SpotifyPlaylistDetail> {
    this.ensureLoaded();
    const detail = await this.spotify.getEntityDetail(idOrUrl);
    if (options.pin && detail.tracks.length > 0) {
      const summary: SpotifyPlaylistSummary = {
        id: detail.id,
        kind: detail.kind,
        spotifyId: detail.spotifyId,
        spotifyUri: detail.spotifyUri,
        webUrl: detail.webUrl,
        name: detail.name,
        coverUrl: detail.coverUrl,
        creatorName: detail.creatorName,
        trackCount: detail.trackCount,
      };
      this.pinnedSpotifyPlaylists = [
        summary,
        ...this.pinnedSpotifyPlaylists.filter((p) => p.id !== detail.id),
      ].slice(0, 24);
      this.savePinnedSpotifyPlaylists();
    }
    return detail;
  }

  removePinnedSpotifyPlaylist(playlistId: string): SpotifyPlaylistSummary[] {
    this.ensureLoaded();
    this.pinnedSpotifyPlaylists = this.pinnedSpotifyPlaylists.filter((p) => p.id !== playlistId);
    this.savePinnedSpotifyPlaylists();
    return [...this.pinnedSpotifyPlaylists];
  }

  async getSpotifyDesktopStatus(): Promise<SpotifyDesktopStatus> {
    return this.spotifyDesktop.getStatus();
  }

  async getSpotifyDesktopState(): Promise<SpotifyDesktopPlaybackState> {
    return this.spotifyDesktop.getPlaybackState();
  }

  async playSpotifyDesktopTrack(
    trackUri: string,
    contextUri?: string,
  ): Promise<SpotifyDesktopPlaybackState> {
    return this.spotifyDesktop.playTrack(trackUri, contextUri);
  }

  async controlSpotifyDesktop(
    action: SpotifyDesktopControlAction,
    value?: number,
  ): Promise<SpotifyDesktopPlaybackState> {
    return this.spotifyDesktop.control(action, value);
  }

  async openSpotifyExternal(uriOrUrl: string): Promise<{ opened: boolean }> {
    return this.spotifyDesktop.openExternal(uriOrUrl);
  }
}
