import crypto from "node:crypto";
import type {
  BilibiliPlaylistDetail,
  BilibiliPlaylistSummary,
  BilibiliTrackSummary,
} from "../../src/types/desktop/music";

const BILI_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const WBI_MIXIN_KEY_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28,
  14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54,
  21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
] as const;

const PREFERRED_DASH_AUDIO_IDS = [30280, 30232, 30216] as const;

export type BilibiliParsedInput =
  | { kind: "bvid"; bvid: string }
  | { kind: "aid"; aid: number }
  | { kind: "favlist"; mediaId: string }
  | { kind: "season"; seasonId: string; mid?: string }
  | { kind: "series"; seriesId: string; mid?: string }
  | { kind: "shortlink"; url: string }
  | { kind: "keyword"; keyword: string };

export interface BilibiliAudioStreamResolution {
  bvid: string;
  cid: number;
  urls: string[];
  qualityId: number;
  mimeType: string;
}

type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    redirect?: "follow" | "manual" | "error";
    signal?: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  url?: string;
  headers?: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

export function normalizeBilibiliHttpsUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("http://")) return `https://${trimmed.slice(7)}`;
  return trimmed;
}

export function cleanBilibiliHtmlTitle(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseBilibiliDuration(raw: string | number | undefined): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw !== "string") return undefined;
  const parts = raw
    .trim()
    .split(":")
    .map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  return undefined;
}

export function deriveWbiMixinKey(imgKey: string, subKey: string): string {
  const combined = `${imgKey}${subKey}`;
  let out = "";
  for (const idx of WBI_MIXIN_KEY_TAB) {
    if (idx < combined.length) out += combined[idx];
  }
  return out.slice(0, 32);
}

export function signWbiParams(
  params: Record<string, string | number>,
  imgKey: string,
  subKey: string,
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const mixinKey = deriveWbiMixinKey(imgKey, subKey);
  const full: Record<string, string | number> = { ...params, wts: nowSec };
  const query = Object.keys(full)
    .sort()
    .map((key) => {
      const cleanVal = String(full[key]).replace(/[!'()*]/g, "");
      return `${encodeURIComponent(key)}=${encodeURIComponent(cleanVal)}`;
    })
    .join("&");
  const wRid = crypto.createHash("md5").update(`${query}${mixinKey}`).digest("hex");
  return `${query}&w_rid=${wRid}`;
}

export function isAllowedBilibiliStreamUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host.endsWith(".local")) return false;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) return false;
    return (
      host === "bilivideo.com" ||
      host.endsWith(".bilivideo.com") ||
      host === "bilivideo.cn" ||
      host.endsWith(".bilivideo.cn") ||
      host.endsWith(".hdslb.com") ||
      host.endsWith(".akamaized.net") ||
      host.endsWith(".szbdyd.com") ||
      host.endsWith(".bilivideo.net")
    );
  } catch {
    return false;
  }
}

export function selectBilibiliDashAudio(
  audioList: ReadonlyArray<{
    id?: number;
    baseUrl?: string;
    base_url?: string;
    backupUrl?: string[];
    backup_url?: string[];
    codecs?: string;
    mimeType?: string;
    mime_type?: string;
  }>,
): { urls: string[]; qualityId: number; mimeType: string } | null {
  if (!Array.isArray(audioList) || audioList.length === 0) return null;

  const extractUrls = (item: (typeof audioList)[number]): string[] => {
    const raw = [
      item.baseUrl,
      item.base_url,
      ...(item.backupUrl ?? []),
      ...(item.backup_url ?? []),
    ];
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const candidate of raw) {
      const norm = normalizeBilibiliHttpsUrl(candidate);
      if (!norm || seen.has(norm) || !isAllowedBilibiliStreamUrl(norm)) continue;
      seen.add(norm);
      unique.push(norm);
    }
    return unique;
  };

  const candidates = audioList
    .map((item) => ({
      id: Number(item.id ?? 0),
      codecs: String(item.codecs ?? "").toLowerCase(),
      urls: extractUrls(item),
    }))
    .filter((c) => c.urls.length > 0);

  if (candidates.length === 0) return null;

  // Prefer standard AAC-in-MP4 streams (192k -> 128k -> 64k) for 100% Electron <audio> support
  for (const preferredId of PREFERRED_DASH_AUDIO_IDS) {
    const match = candidates.find((c) => c.id === preferredId);
    if (match) {
      return { urls: match.urls, qualityId: match.id, mimeType: "audio/mp4" };
    }
  }

  const mp4a = candidates.find((c) => c.codecs.includes("mp4a"));
  const chosen = mp4a ?? candidates[0]!;
  return { urls: chosen.urls, qualityId: chosen.id, mimeType: "audio/mp4" };
}

export function parseBilibiliInput(raw: string): BilibiliParsedInput {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "keyword", keyword: "" };

  // Extract first URL if the user pasted share text like "【学习歌单】 https://b23.tv/xxxx"
  const urlMatch = /https?:\/\/[^\s"'<>]+/i.exec(trimmed);
  const candidate = urlMatch ? urlMatch[0] : trimmed;

  if (/^https?:\/\/(?:b23\.tv|bili2233\.cn)\/[A-Za-z0-9]+/i.test(candidate)) {
    return { kind: "shortlink", url: candidate };
  }

  // Favorites list: ?fid=12345 or /medialist/detail/ml12345 or favlist?fid=
  const fidMatch =
    /[?&](?:fid|media_id)=(\d{4,16})/i.exec(candidate) ||
    /\/medialist\/detail\/ml(\d{4,16})/i.exec(candidate) ||
    /^ml(\d{4,16})$/i.exec(trimmed);
  if (fidMatch?.[1]) {
    return { kind: "favlist", mediaId: fidMatch[1] };
  }

  // UP collection / season: collectiondetail?sid=123 or lists/123?type=season or season_id=123
  const midMatch = /space\.bilibili\.com\/(\d{1,16})/i.exec(candidate);
  const seasonMatch =
    /[?&](?:season_id|sid)=(\d{1,16})/i.exec(candidate) ||
    /\/lists\/(\d{1,16})\?[^#]*type=season/i.exec(candidate);
  if (seasonMatch?.[1] && /collection|season|sid=|lists\//i.test(candidate)) {
    return { kind: "season", seasonId: seasonMatch[1], mid: midMatch?.[1] };
  }

  const seriesMatch =
    /[?&]series_id=(\d{1,16})/i.exec(candidate) ||
    /\/lists\/(\d{1,16})\?[^#]*type=series/i.exec(candidate);
  if (seriesMatch?.[1]) {
    return { kind: "series", seriesId: seriesMatch[1], mid: midMatch?.[1] };
  }

  // Video BVID
  const bvMatch = /\b(BV1[0-9A-Za-z]{9})\b/.exec(trimmed);
  if (bvMatch?.[1]) {
    return { kind: "bvid", bvid: bvMatch[1] };
  }

  // Legacy av number
  const avMatch = /\bav(\d{3,16})\b/i.exec(trimmed);
  if (avMatch?.[1]) {
    return { kind: "aid", aid: Number(avMatch[1]) };
  }

  return { kind: "keyword", keyword: trimmed };
}

export class BilibiliAudioClient {
  private readonly fetchFn: FetchLike;
  private guestCookie = "";
  private wbiKeys: { imgKey: string; subKey: string; fetchedAt: number } | null = null;

  constructor(fetchImpl?: FetchLike) {
    this.fetchFn = fetchImpl ?? (globalThis.fetch.bind(globalThis) as unknown as FetchLike);
  }

  private buildHeaders(referer = "https://www.bilibili.com/"): Record<string, string> {
    const headers: Record<string, string> = {
      "User-Agent": BILI_USER_AGENT,
      Referer: referer,
      Origin: "https://www.bilibili.com",
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    };
    if (this.guestCookie) {
      headers.Cookie = this.guestCookie;
    }
    return headers;
  }

  private async fetchJson<T>(url: string, referer?: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    try {
      const res = await this.fetchFn(url, {
        method: "GET",
        headers: this.buildHeaders(referer),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`B 站接口返回 HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureGuestSession(): Promise<void> {
    if (this.guestCookie) return;
    try {
      const spi = await this.fetchJson<{ code?: number; data?: { b_3?: string; b_4?: string } }>(
        "https://api.bilibili.com/x/frontend/finger/spi",
      );
      if (spi.data?.b_3) {
        const parts = [`buvid3=${spi.data.b_3}`];
        if (spi.data.b_4) parts.push(`buvid4=${spi.data.b_4}`);
        this.guestCookie = parts.join("; ");
      }
    } catch {
      // Proceed even if spi fails; nav/view still work for most requests.
    }
  }

  private async ensureWbiKeys(): Promise<{ imgKey: string; subKey: string }> {
    const now = Date.now();
    if (this.wbiKeys && now - this.wbiKeys.fetchedAt < 30 * 60 * 1000) {
      return { imgKey: this.wbiKeys.imgKey, subKey: this.wbiKeys.subKey };
    }
    await this.ensureGuestSession();
    const nav = await this.fetchJson<{
      data?: { wbi_img?: { img_url?: string; sub_url?: string } };
    }>("https://api.bilibili.com/x/web-interface/nav");
    const imgUrl = nav.data?.wbi_img?.img_url ?? "";
    const subUrl = nav.data?.wbi_img?.sub_url ?? "";
    const imgKey = imgUrl.split("/").pop()?.split(".")[0] ?? "";
    const subKey = subUrl.split("/").pop()?.split(".")[0] ?? "";
    if (!imgKey || !subKey) {
      throw new Error("无法获取 B 站 WBI 签名密钥");
    }
    this.wbiKeys = { imgKey, subKey, fetchedAt: now };
    return { imgKey, subKey };
  }

  async resolveShortLink(shortUrl: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await this.fetchFn(shortUrl, {
        method: "GET",
        headers: { "User-Agent": BILI_USER_AGENT },
        redirect: "manual",
        signal: controller.signal,
      });
      const loc = res.headers?.get("location") || res.url || "";
      if (!loc) throw new Error("无法解析 B 站短链接");
      const parsed = new URL(loc, shortUrl);
      const host = parsed.hostname.toLowerCase();
      if (host !== "bilibili.com" && !host.endsWith(".bilibili.com") && host !== "b23.tv") {
        throw new Error("短链接目标不是合法的 B 站地址");
      }
      return parsed.toString();
    } finally {
      clearTimeout(timer);
    }
  }

  async searchVideos(keyword: string): Promise<BilibiliTrackSummary[]> {
    const q = keyword.trim();
    if (!q) return [];
    const { imgKey, subKey } = await this.ensureWbiKeys();
    const signed = signWbiParams(
      {
        search_type: "video",
        keyword: q,
        page: 1,
        page_size: 24,
      },
      imgKey,
      subKey,
    );
    const data = await this.fetchJson<{
      code?: number;
      message?: string;
      data?: {
        result?: Array<{
          bvid?: string;
          aid?: number;
          title?: string;
          author?: string;
          pic?: string;
          duration?: string;
        }>;
      };
    }>(`https://api.bilibili.com/x/web-interface/wbi/search/type?${signed}`);

    if (data.code !== 0) {
      throw new Error(data.message || "B 站搜索暂时不可用");
    }

    const out: BilibiliTrackSummary[] = [];
    const seen = new Set<string>();
    for (const item of data.data?.result ?? []) {
      const bvid = item.bvid?.trim();
      if (!bvid || seen.has(bvid)) continue;
      const durationSec = parseBilibiliDuration(item.duration);
      // Skip ultra-short clips (< 20s) to keep study playlists pleasant
      if (durationSec !== undefined && durationSec > 0 && durationSec < 20) continue;
      seen.add(bvid);
      out.push({
        id: `bili:${bvid}`,
        bvid,
        title: cleanBilibiliHtmlTitle(item.title || bvid),
        artist: (item.author || "B 站 UP 主").trim(),
        coverUrl: normalizeBilibiliHttpsUrl(item.pic),
        durationSec,
      });
    }
    return out;
  }

  async getVideoPlaylist(ref: { bvid?: string; aid?: number }): Promise<BilibiliPlaylistDetail> {
    await this.ensureGuestSession();
    const query = ref.bvid ? `bvid=${encodeURIComponent(ref.bvid)}` : `aid=${Number(ref.aid)}`;
    const res = await this.fetchJson<{
      code?: number;
      message?: string;
      data?: {
        bvid?: string;
        title?: string;
        pic?: string;
        duration?: number;
        cid?: number;
        owner?: { name?: string };
        pages?: Array<{ cid?: number; page?: number; part?: string; duration?: number }>;
      };
    }>(`https://api.bilibili.com/x/web-interface/view?${query}`);

    if (res.code !== 0 || !res.data?.bvid) {
      throw new Error(res.message || "未找到该 B 站视频");
    }

    const v = res.data;
    const bvid = v.bvid!;
    const videoTitle = cleanBilibiliHtmlTitle(v.title || bvid);
    const ownerName = (v.owner?.name || "B 站 UP 主").trim();
    const coverUrl = normalizeBilibiliHttpsUrl(v.pic);
    const pages = v.pages ?? [];

    let tracks: BilibiliTrackSummary[];
    if (pages.length > 1) {
      tracks = pages
        .filter((p) => Number.isFinite(p.cid))
        .slice(0, 120)
        .map((p, idx) => {
          const pageNum = Number(p.page ?? idx + 1);
          const partTitle = cleanBilibiliHtmlTitle(p.part || `P${pageNum}`);
          return {
            id: `bili:${bvid}:p${pageNum}`,
            bvid,
            cid: Number(p.cid),
            page: pageNum,
            title: partTitle,
            artist: ownerName,
            album: videoTitle,
            coverUrl,
            durationSec: parseBilibiliDuration(p.duration),
          };
        });
    } else {
      tracks = [
        {
          id: `bili:${bvid}`,
          bvid,
          cid: Number(pages[0]?.cid ?? v.cid ?? 0) || undefined,
          page: 1,
          title: videoTitle,
          artist: ownerName,
          coverUrl,
          durationSec: parseBilibiliDuration(pages[0]?.duration ?? v.duration),
        },
      ];
    }

    return {
      id: `bili:video:${bvid}`,
      kind: "video",
      sourceRef: bvid,
      name: videoTitle,
      coverUrl,
      creatorName: ownerName,
      trackCount: tracks.length,
      tracks,
    };
  }

  async getFavlistDetail(mediaId: string): Promise<BilibiliPlaylistDetail> {
    await this.ensureGuestSession();
    const tracks: BilibiliTrackSummary[] = [];
    let title = `B 站收藏夹 ${mediaId}`;
    let coverUrl: string | undefined;
    let creatorName: string | undefined;
    let totalCount = 0;

    for (let pn = 1; pn <= 3; pn++) {
      const res = await this.fetchJson<{
        code?: number;
        message?: string;
        data?: {
          info?: {
            title?: string;
            cover?: string;
            media_count?: number;
            upper?: { name?: string };
          };
          medias?: Array<{
            bvid?: string;
            title?: string;
            cover?: string;
            duration?: number;
            attr?: number;
            upper?: { name?: string };
          }>;
          has_more?: boolean;
        };
      }>(
        `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${encodeURIComponent(mediaId)}&pn=${pn}&ps=20&platform=web`,
      );

      if (res.code !== 0 || !res.data) {
        if (pn === 1) {
          throw new Error(res.message || "无法读取该 B 站收藏夹（请确认收藏夹已设为公开）");
        }
        break;
      }

      if (pn === 1 && res.data.info) {
        title = cleanBilibiliHtmlTitle(res.data.info.title || title);
        coverUrl = normalizeBilibiliHttpsUrl(res.data.info.cover);
        creatorName = res.data.info.upper?.name?.trim();
        totalCount = Number(res.data.info.media_count ?? 0);
      }

      for (const m of res.data.medias ?? []) {
        const bvid = m.bvid?.trim();
        if (!bvid || m.title === "已失效视频") continue;
        tracks.push({
          id: `bili:${bvid}`,
          bvid,
          title: cleanBilibiliHtmlTitle(m.title || bvid),
          artist: (m.upper?.name || creatorName || "B 站 UP 主").trim(),
          album: title,
          coverUrl: normalizeBilibiliHttpsUrl(m.cover),
          durationSec: parseBilibiliDuration(m.duration),
        });
      }

      if (!res.data.has_more) break;
    }

    return {
      id: `bili:fav:${mediaId}`,
      kind: "favlist",
      sourceRef: `ml${mediaId}`,
      name: title,
      coverUrl,
      creatorName,
      trackCount: totalCount || tracks.length,
      tracks,
    };
  }

  async getSeasonDetail(seasonId: string, mid?: string): Promise<BilibiliPlaylistDetail> {
    await this.ensureGuestSession();
    const midQuery = mid ? `&mid=${encodeURIComponent(mid)}` : "&mid=0";
    const res = await this.fetchJson<{
      code?: number;
      message?: string;
      data?: {
        meta?: { name?: string; cover?: string; total?: number };
        archives?: Array<{
          bvid?: string;
          title?: string;
          pic?: string;
          duration?: number;
        }>;
      };
    }>(
      `https://api.bilibili.com/x/polymer/web-space/seasons_archives_list?season_id=${encodeURIComponent(seasonId)}${midQuery}&sort_reverse=false&page_num=1&page_size=50`,
    );

    if (res.code !== 0 || !res.data) {
      throw new Error(res.message || "无法读取该 B 站合集（请粘贴带 UP 主主页路径的完整合集链接）");
    }

    const name = cleanBilibiliHtmlTitle(res.data.meta?.name || `B 站合集 ${seasonId}`);
    const coverUrl = normalizeBilibiliHttpsUrl(res.data.meta?.cover);
    const tracks: BilibiliTrackSummary[] = (res.data.archives ?? [])
      .filter((a) => Boolean(a.bvid))
      .map((a) => ({
        id: `bili:${a.bvid!}`,
        bvid: a.bvid!,
        title: cleanBilibiliHtmlTitle(a.title || a.bvid!),
        artist: name,
        album: name,
        coverUrl: normalizeBilibiliHttpsUrl(a.pic),
        durationSec: parseBilibiliDuration(a.duration),
      }));

    return {
      id: `bili:season:${seasonId}`,
      kind: "season",
      sourceRef: mid ? `https://space.bilibili.com/${mid}/lists/${seasonId}?type=season` : `season_id=${seasonId}`,
      name,
      coverUrl,
      trackCount: Number(res.data.meta?.total ?? tracks.length),
      tracks,
    };
  }

  async resolveInput(rawInput: string): Promise<BilibiliPlaylistDetail> {
    let parsed = parseBilibiliInput(rawInput);
    if (parsed.kind === "shortlink") {
      const expanded = await this.resolveShortLink(parsed.url);
      parsed = parseBilibiliInput(expanded);
      if (parsed.kind === "shortlink") {
        throw new Error("无法从该 B 站短链接识别目标视频或歌单");
      }
    }

    if (parsed.kind === "bvid") {
      return this.getVideoPlaylist({ bvid: parsed.bvid });
    }
    if (parsed.kind === "aid") {
      return this.getVideoPlaylist({ aid: parsed.aid });
    }
    if (parsed.kind === "favlist") {
      return this.getFavlistDetail(parsed.mediaId);
    }
    if (parsed.kind === "season") {
      return this.getSeasonDetail(parsed.seasonId, parsed.mid);
    }
    if (parsed.kind === "series") {
      return this.getSeasonDetail(parsed.seriesId, parsed.mid);
    }

    const keyword = parsed.keyword;
    const tracks = await this.searchVideos(keyword);
    return {
      id: `bili:search:${keyword}`,
      kind: "search",
      sourceRef: keyword,
      name: `搜索：${keyword}`,
      trackCount: tracks.length,
      tracks,
    };
  }

  async getAudioStreamUrl(bvid: string, cid?: number): Promise<BilibiliAudioStreamResolution> {
    const cleanBvid = bvid.trim();
    if (!/^BV1[0-9A-Za-z]{9}$/.test(cleanBvid)) {
      throw new Error("无效的 B 站 BV 号");
    }

    await this.ensureGuestSession();
    let resolvedCid = Number(cid ?? 0);
    if (!Number.isFinite(resolvedCid) || resolvedCid <= 0) {
      const view = await this.fetchJson<{
        code?: number;
        data?: { cid?: number; pages?: Array<{ cid?: number }> };
      }>(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(cleanBvid)}`);
      resolvedCid = Number(view.data?.cid ?? view.data?.pages?.[0]?.cid ?? 0);
    }
    if (!resolvedCid) {
      throw new Error("无法获取该视频的音频分 P 信息");
    }

    const { imgKey, subKey } = await this.ensureWbiKeys();
    const signed = signWbiParams(
      {
        bvid: cleanBvid,
        cid: resolvedCid,
        fnval: 16,
        qn: 64,
        fnver: 0,
        fourk: 0,
      },
      imgKey,
      subKey,
    );

    const play = await this.fetchJson<{
      code?: number;
      message?: string;
      data?: {
        dash?: {
          audio?: Array<{
            id?: number;
            baseUrl?: string;
            base_url?: string;
            backupUrl?: string[];
            backup_url?: string[];
            codecs?: string;
          }>;
        };
      };
    }>(
      `https://api.bilibili.com/x/player/wbi/playurl?${signed}`,
      `https://www.bilibili.com/video/${cleanBvid}`,
    );

    if (play.code !== 0) {
      throw new Error(play.message || "无法获取该 B 站音频流");
    }

    const picked = selectBilibiliDashAudio(play.data?.dash?.audio ?? []);
    if (!picked) {
      throw new Error("该视频暂未提供兼容的纯音频流");
    }

    return {
      bvid: cleanBvid,
      cid: resolvedCid,
      urls: picked.urls,
      qualityId: picked.qualityId,
      mimeType: picked.mimeType,
    };
  }
}

export type { BilibiliPlaylistDetail, BilibiliPlaylistSummary, BilibiliTrackSummary };
