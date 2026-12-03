import crypto from "node:crypto";
import QRCode from "qrcode";

const PRESET_KEY = Buffer.from("0CoJUm6Qyw8W8jud");
const AES_IV = Buffer.from("0102030405060708");
const RSA_PUBLIC_KEY = [
  "-----BEGIN PUBLIC KEY-----",
  "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDgtQn2JZ34ZC28NWYpAUd98iZ3",
  "7BUrX/aKzmFbt7clFSs6sXqHauqKWqdtLkF2KexO40H1YTX8z2lSgBBOAxLsvakl",
  "V8k4cBFK9snQXE9/DDaFt6Rr7iVZMldczhC0JNgTz+SHXT6CBHuX3e9SdB1Ua44o",
  "ncaTWz7OBGLbCiK45wIDAQAB",
  "-----END PUBLIC KEY-----",
].join("\n");
const BASE62 = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export interface SyncedLyricLine {
  timeSec: number;
  text: string;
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

export interface NeteaseQrStartResult {
  unikey: string;
  qrUrl: string;
  qrDataUrl: string;
}

export interface NeteaseQrPollResult {
  status: "waiting" | "scanned" | "expired" | "confirmed";
  message: string;
  cookie?: string;
  profile?: NeteaseAccountProfile;
}

function aesCbcBase64(text: string, key: Buffer): string {
  const cipher = crypto.createCipheriv("aes-128-cbc", key, AES_IV);
  return Buffer.concat([cipher.update(text, "utf8"), cipher.final()]).toString("base64");
}

export function encryptWeapiBody(payload: Record<string, unknown>): string {
  const text = JSON.stringify(payload);
  const randomBytes = crypto.randomBytes(16);
  const secretKey = Buffer.from(Array.from(randomBytes, (b) => BASE62[b % 62]).join(""));
  const params = aesCbcBase64(aesCbcBase64(text, PRESET_KEY), secretKey);
  const reversed = Buffer.from(secretKey.toString("ascii").split("").reverse().join(""));
  const padded = Buffer.concat([Buffer.alloc(128 - reversed.length), reversed]);
  const encSecKey = crypto
    .publicEncrypt({ key: RSA_PUBLIC_KEY, padding: crypto.constants.RSA_NO_PADDING }, padded)
    .toString("hex");
  return new URLSearchParams({ params, encSecKey }).toString();
}

export function parseNeteasePlaylistId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4,16}$/.test(trimmed)) {
    return trimmed;
  }
  const match =
    /[?&#]id=(\d{4,16})\b/i.exec(trimmed) ??
    /\/playlist\/(\d{4,16})(?:[/?#]|$)/i.exec(trimmed);
  return match?.[1] ?? null;
}

export function normalizeNeteaseHttpsUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== "string") return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("https://")) return trimmed;
  if (trimmed.startsWith("http://")) {
    return `https://${trimmed.slice("http://".length)}`;
  }
  return undefined;
}

export function parseLrcLyrics(rawLrc?: string | null): SyncedLyricLine[] {
  if (!rawLrc || typeof rawLrc !== "string") return [];
  const lines: SyncedLyricLine[] = [];
  const timeTagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const rawLine of rawLrc.split(/\r?\n/)) {
    const times: number[] = [];
    let match: RegExpExecArray | null;
    timeTagRe.lastIndex = 0;
    while ((match = timeTagRe.exec(rawLine)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracRaw = match[3] ?? "0";
      const frac = fracRaw.length === 3 ? Number(fracRaw) / 1000 : Number(fracRaw) / 100;
      if (Number.isFinite(mins) && Number.isFinite(secs) && Number.isFinite(frac)) {
        times.push(mins * 60 + secs + frac);
      }
    }
    if (times.length === 0) continue;
    const text = rawLine.replace(timeTagRe, "").trim();
    if (!text) continue;
    for (const timeSec of times) {
      lines.push({ timeSec, text });
    }
  }

  lines.sort((a, b) => a.timeSec - b.timeSec);
  return lines;
}

export function mergeCookieHeader(existingCookie: string, setCookies: readonly string[]): string {
  const jar = new Map<string, string>();
  for (const part of existingCookie.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k && v) jar.set(k, v);
  }
  for (const line of setCookies) {
    const firstPart = line.split(";")[0] ?? "";
    const eq = firstPart.indexOf("=");
    if (eq <= 0) continue;
    const k = firstPart.slice(0, eq).trim();
    const v = firstPart.slice(eq + 1).trim();
    if (!k) continue;
    if (!v || v === '""') {
      jar.delete(k);
    } else {
      jar.set(k, v);
    }
  }
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function extractCsrf(cookie: string): string {
  const match = /(?:^|;\s*)__csrf=([^;]+)/.exec(cookie);
  return match?.[1] ?? "";
}

type NeteaseFetch = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  headers: {
    getSetCookie?: () => string[];
    get(name: string): string | null;
  };
}>;

export class NeteaseMusicClient {
  private readonly fetcher: NeteaseFetch;

  constructor(fetcher?: NeteaseFetch) {
    this.fetcher = fetcher ?? ((url, init) => fetch(url, init));
  }

  private async postWeapi<T>(
    apiPath: string,
    payload: Record<string, unknown>,
    cookie = "",
    timeoutMs = 8_000,
  ): Promise<{ data: T; setCookies: string[] }> {
    const csrf = extractCsrf(cookie);
    const fullUrl = `https://music.163.com${apiPath}${csrf ? `?csrf_token=${encodeURIComponent(csrf)}` : ""}`;
    const nmtid = crypto.randomBytes(16).toString("hex");
    const cookieHeader = cookie
      ? `os=pc; appver=2.9.7; NMTID=${nmtid}; ${cookie}`
      : `os=pc; appver=2.9.7; NMTID=${nmtid}`;

    const res = await this.fetcher(fullUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Referer: "https://music.163.com/",
        Origin: "https://music.163.com",
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Cookie: cookieHeader,
      },
      body: encryptWeapiBody({ ...payload, csrf_token: csrf }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const data = (await res.json()) as T;
    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : res.headers.get("set-cookie")
          ? [res.headers.get("set-cookie")!]
          : [];
    return { data, setCookies };
  }

  async createQrLogin(): Promise<NeteaseQrStartResult> {
    const { data } = await this.postWeapi<{ code?: number; unikey?: string }>(
      "/weapi/login/qrcode/unikey",
      { type: 1 },
    );
    if (data?.code !== 200 || !data.unikey) {
      throw new Error("获取网易云登录二维码失败，请稍后重试");
    }
    const qrUrl = `https://music.163.com/login?codekey=${encodeURIComponent(data.unikey)}`;
    const qrDataUrl = await QRCode.toDataURL(qrUrl, {
      width: 220,
      margin: 2,
      color: {
        dark: "#161922",
        light: "#ffffff",
      },
    });
    return {
      unikey: data.unikey,
      qrUrl,
      qrDataUrl,
    };
  }

  async pollQrLogin(unikey: string): Promise<NeteaseQrPollResult> {
    const { data, setCookies } = await this.postWeapi<{ code?: number; message?: string }>(
      "/weapi/login/qrcode/client/login",
      { key: unikey, type: 1 },
    );
    const code = Number(data?.code ?? 0);
    if (code === 800) {
      return { status: "expired", message: "二维码已过期，请点击刷新" };
    }
    if (code === 801) {
      return { status: "waiting", message: "请打开网易云音乐 App 扫一扫" };
    }
    if (code === 802) {
      return { status: "scanned", message: "已扫码，请在手机上点击确认登录" };
    }
    if (code === 803) {
      const mergedCookie = mergeCookieHeader("", setCookies);
      const profile = await this.getAccount(mergedCookie).catch(() => ({ loggedIn: true }));
      return {
        status: "confirmed",
        message: "网易云音乐登录成功",
        cookie: mergedCookie,
        profile,
      };
    }
    return { status: "waiting", message: data?.message || "等待扫码确认…" };
  }

  async getAccount(cookie: string): Promise<NeteaseAccountProfile> {
    if (!cookie.trim()) return { loggedIn: false };
    const { data } = await this.postWeapi<{
      code?: number;
      profile?: { userId?: number; nickname?: string; avatarUrl?: string } | null;
    }>("/weapi/w/nuser/account/get", {}, cookie);
    if (data?.code !== 200 || !data.profile?.userId) {
      return { loggedIn: false };
    }
    return {
      loggedIn: true,
      userId: data.profile.userId,
      nickname: data.profile.nickname || "网易云用户",
      avatarUrl: normalizeNeteaseHttpsUrl(data.profile.avatarUrl),
    };
  }

  async getUserPlaylists(uid: number, cookie: string): Promise<NeteasePlaylistSummary[]> {
    const { data } = await this.postWeapi<{
      code?: number;
      playlist?: Array<{
        id?: number;
        name?: string;
        coverImgUrl?: string;
        trackCount?: number;
        specialType?: number;
        creator?: { nickname?: string };
      }>;
    }>("/weapi/user/playlist", { uid, limit: 40, offset: 0, includeVideo: false }, cookie);

    if (data?.code !== 200 || !Array.isArray(data.playlist)) {
      return [];
    }
    return data.playlist
      .filter((item) => typeof item?.id === "number" && item.name)
      .map((item, idx) => ({
        id: String(item.id),
        name: String(item.name),
        coverUrl: normalizeNeteaseHttpsUrl(item.coverImgUrl),
        trackCount: Number(item.trackCount ?? 0),
        creatorName: item.creator?.nickname,
        isLiked: item.specialType === 5 || idx === 0,
      }));
  }

  private mapRawSong(song: {
    id?: number;
    name?: string;
    ar?: Array<{ name?: string }>;
    artists?: Array<{ name?: string }>;
    al?: { name?: string; picUrl?: string };
    album?: { name?: string; picUrl?: string };
    dt?: number;
    duration?: number;
    fee?: number;
  }): NeteaseTrackSummary | null {
    if (typeof song?.id !== "number" || !song.name) return null;
    const artists = (song.ar ?? song.artists ?? [])
      .map((a) => a?.name?.trim())
      .filter(Boolean)
      .join(" / ");
    const durationMs = Number(song.dt ?? song.duration ?? 0);
    return {
      id: `netease:${song.id}`,
      songId: song.id,
      title: song.name.trim(),
      artist: artists || "未知歌手",
      album: song.al?.name ?? song.album?.name,
      coverUrl: normalizeNeteaseHttpsUrl(song.al?.picUrl ?? song.album?.picUrl),
      durationSec: durationMs > 0 ? Math.round(durationMs / 1000) : undefined,
      fee: typeof song.fee === "number" ? song.fee : undefined,
    };
  }

  private async fetchSongDetailsByIds(
    songIds: readonly number[],
    cookie: string,
  ): Promise<NeteaseTrackSummary[]> {
    const cleanIds = songIds.filter((id) => Number.isInteger(id) && id > 0).slice(0, 80);
    if (cleanIds.length === 0) return [];
    const { data } = await this.postWeapi<{
      code?: number;
      songs?: Array<Parameters<NeteaseMusicClient["mapRawSong"]>[0]>;
    }>(
      "/weapi/v3/song/detail",
      {
        c: JSON.stringify(cleanIds.map((id) => ({ id }))),
        ids: JSON.stringify(cleanIds),
      },
      cookie,
    );
    if (data?.code !== 200 || !Array.isArray(data.songs)) return [];
    return data.songs
      .map((song) => this.mapRawSong(song))
      .filter((item): item is NeteaseTrackSummary => item !== null);
  }

  async getPlaylistDetail(playlistId: string, cookie = ""): Promise<NeteasePlaylistDetail> {
    const cleanId = parseNeteasePlaylistId(playlistId);
    if (!cleanId) {
      throw new Error("请输入有效的网易云歌单链接或歌单 ID");
    }
    const { data } = await this.postWeapi<{
      code?: number;
      playlist?: {
        id?: number;
        name?: string;
        coverImgUrl?: string;
        description?: string;
        trackCount?: number;
        creator?: { nickname?: string };
        tracks?: Array<Parameters<NeteaseMusicClient["mapRawSong"]>[0]>;
        trackIds?: Array<{ id?: number }>;
      };
    }>("/weapi/v6/playlist/detail", { id: cleanId, n: 100, s: 0 }, cookie);

    if (data?.code !== 200 || !data.playlist) {
      throw new Error("未找到该歌单（可能是私密歌单，扫码登录后可查看）");
    }
    const pl = data.playlist;
    let tracks = (pl.tracks ?? [])
      .map((s) => this.mapRawSong(s))
      .filter((t): t is NeteaseTrackSummary => t !== null);

    // Public anonymous requests often return only 10-20 embedded tracks while trackIds holds the rest.
    const allIds = (pl.trackIds ?? [])
      .map((entry) => Number(entry?.id))
      .filter((id) => Number.isInteger(id) && id > 0);
    if (allIds.length > tracks.length && tracks.length < 60) {
      const existing = new Set(tracks.map((t) => t.songId));
      const missing = allIds.filter((id) => !existing.has(id)).slice(0, 60 - tracks.length);
      if (missing.length > 0) {
        const extra = await this.fetchSongDetailsByIds(missing, cookie).catch(() => []);
        tracks = [...tracks, ...extra];
      }
    }

    return {
      id: String(pl.id ?? cleanId),
      name: pl.name || `网易云歌单 ${cleanId}`,
      coverUrl: normalizeNeteaseHttpsUrl(pl.coverImgUrl),
      trackCount: Number(pl.trackCount ?? tracks.length),
      creatorName: pl.creator?.nickname,
      description: pl.description || undefined,
      tracks,
    };
  }

  async getRecommendedSongs(cookie = ""): Promise<NeteaseRecommendResult> {
    if (cookie.trim()) {
      try {
        const { data } = await this.postWeapi<{
          code?: number;
          data?: {
            dailySongs?: Array<Parameters<NeteaseMusicClient["mapRawSong"]>[0]>;
          };
          recommend?: Array<Parameters<NeteaseMusicClient["mapRawSong"]>[0]>;
        }>("/weapi/v3/discovery/recommend/songs", {}, cookie);
        const raw = data?.data?.dailySongs ?? data?.recommend ?? [];
        if (data?.code === 200 && Array.isArray(raw) && raw.length > 0) {
          const tracks = raw
            .map((s) => this.mapRawSong(s))
            .filter((t): t is NeteaseTrackSummary => t !== null);
          if (tracks.length > 0) {
            return {
              id: "__netease_daily_recommend__",
              name: "每日推荐",
              tracks,
              isPersonalized: true,
            };
          }
        }
      } catch {
        // Fall through to public recommendations if session expired or unavailable
      }
    }

    try {
      const { data } = await this.postWeapi<{
        code?: number;
        result?: Array<{
          picUrl?: string;
          song?: Parameters<NeteaseMusicClient["mapRawSong"]>[0];
        }>;
      }>("/weapi/personalized/newsong", { type: "recommend", limit: 30, areaId: 0 }, cookie);
      if (data?.code === 200 && Array.isArray(data.result) && data.result.length > 0) {
        const tracks = data.result
          .map((item) => {
            if (!item?.song) return null;
            const rawSong = item.picUrl
              ? {
                  ...item.song,
                  album: {
                    ...item.song.album,
                    picUrl: item.song.album?.picUrl ?? item.picUrl,
                  },
                }
              : item.song;
            return this.mapRawSong(rawSong);
          })
          .filter((t): t is NeteaseTrackSummary => t !== null);
        if (tracks.length > 0) {
          return {
            id: "__netease_daily_recommend__",
            name: "推荐音乐",
            tracks,
            isPersonalized: false,
          };
        }
      }
    } catch {
      // Fall through to hot chart fallback
    }

    const fallback = await this.getPlaylistDetail("3778678", cookie);
    return {
      id: "__netease_daily_recommend__",
      name: "热歌推荐",
      tracks: fallback.tracks,
      isPersonalized: false,
    };
  }

  async searchSongs(keyword: string, cookie = ""): Promise<NeteaseTrackSummary[]> {
    const q = keyword.trim();
    if (!q) return [];
    const { data } = await this.postWeapi<{
      code?: number;
      result?: {
        songs?: Array<Parameters<NeteaseMusicClient["mapRawSong"]>[0]>;
      };
    }>("/weapi/search/get", { s: q, type: 1, limit: 20, offset: 0 }, cookie);

    const rawSongs = data?.result?.songs ?? [];
    if (!Array.isArray(rawSongs) || rawSongs.length === 0) return [];
    const ids = rawSongs
      .map((s) => Number(s?.id))
      .filter((id) => Number.isInteger(id) && id > 0)
      .slice(0, 20);
    const hydrated = await this.fetchSongDetailsByIds(ids, cookie).catch(() => []);
    if (hydrated.length > 0) return hydrated;
    return rawSongs
      .map((s) => this.mapRawSong(s))
      .filter((t): t is NeteaseTrackSummary => t !== null);
  }

  async getSongPlayUrl(
    songId: number,
    cookie = "",
  ): Promise<{ url: string | null; isTrial: boolean; br?: number }> {
    const { data } = await this.postWeapi<{
      code?: number;
      data?: Array<{
        url?: string | null;
        br?: number;
        freeTrialInfo?: { start?: number; end?: number } | null;
      }>;
    }>(
      "/weapi/song/enhance/player/url/v1",
      {
        ids: JSON.stringify([songId]),
        level: cookie ? "exhigh" : "standard",
        encodeType: "aac",
      },
      cookie,
    );
    const entry = data?.data?.[0];
    const url = normalizeNeteaseHttpsUrl(entry?.url);
    return {
      url: url ?? null,
      isTrial: Boolean(entry?.freeTrialInfo),
      br: typeof entry?.br === "number" ? entry.br : undefined,
    };
  }

  async getSongLyric(songId: number, cookie = ""): Promise<{ lines: SyncedLyricLine[]; rawLrc: string }> {
    const { data } = await this.postWeapi<{
      code?: number;
      lrc?: { lyric?: string };
    }>("/weapi/song/lyric", { id: songId, lv: -1, tv: -1 }, cookie);
    const rawLrc = data?.lrc?.lyric ?? "";
    return {
      lines: parseLrcLyrics(rawLrc),
      rawLrc,
    };
  }
}
