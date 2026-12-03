import type {
  SpotifyEntityKind,
  SpotifyPlaylistDetail,
  SpotifyPlaylistSummary,
  SpotifyTrackSummary,
} from "../../src/types/desktop/music";

const SPOTIFY_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const SPOTIFY_ID_RE = /^[A-Za-z0-9]{15,30}$/;
const SPOTIFY_URI_RE = /^spotify:(track|album|playlist):([A-Za-z0-9]{15,30})$/;

export type SpotifyParsedInput =
  | { kind: SpotifyEntityKind; id: string }
  | { kind: "shortlink"; url: string };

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
  text(): Promise<string>;
}>;

export function isValidSpotifyUri(raw: string): boolean {
  return SPOTIFY_URI_RE.test(raw.trim());
}

export function isAllowedSpotifyPreviewUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "p.scdn.co" || host.endsWith(".scdn.co") || host.endsWith(".spotifycdn.com");
  } catch {
    return false;
  }
}

export function normalizeSpotifyHttpsUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("http://")) return `https://${trimmed.slice(7)}`;
  return trimmed;
}

export function parseSpotifyInput(raw: string): SpotifyParsedInput | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // spotify:playlist:xxx / spotify:album:xxx / spotify:track:xxx
  const uriMatch = SPOTIFY_URI_RE.exec(trimmed);
  if (uriMatch) {
    return { kind: uriMatch[1] as SpotifyEntityKind, id: uriMatch[2]! };
  }

  // Extract first URL if pasted inside share text
  const urlMatch = /https?:\/\/[^\s"'<>]+/i.exec(trimmed);
  const candidate = urlMatch ? urlMatch[0] : trimmed;

  if (/^https?:\/\/spotify\.link\/[A-Za-z0-9]+/i.test(candidate)) {
    return { kind: "shortlink", url: candidate };
  }

  // open.spotify.com/(intl-xx/)?(embed/)?(playlist|album|track)/<id>
  const webMatch =
    /open\.spotify\.com\/(?:intl-[a-z0-9-]+\/)?(?:embed\/)?(playlist|album|track)\/([A-Za-z0-9]{15,30})/i.exec(
      candidate,
    );
  if (webMatch?.[1] && webMatch?.[2] && SPOTIFY_ID_RE.test(webMatch[2])) {
    return {
      kind: webMatch[1].toLowerCase() as SpotifyEntityKind,
      id: webMatch[2],
    };
  }

  // Bare 22-char Spotify playlist ID (for curated preset clicks)
  if (/^[A-Za-z0-9]{22}$/.test(trimmed)) {
    return { kind: "playlist", id: trimmed };
  }

  return null;
}

interface RawSpotifyTrackItem {
  uri?: string;
  uid?: string;
  title?: string;
  name?: string;
  subtitle?: string;
  artists?: Array<{ name?: string }>;
  duration?: number;
  audioPreview?: { url?: string };
}

interface RawSpotifyEntity {
  type?: string;
  id?: string;
  uri?: string;
  name?: string;
  title?: string;
  subtitle?: string;
  artists?: Array<{ name?: string }>;
  authors?: Array<{ name?: string }>;
  duration?: number;
  coverArt?: { sources?: Array<{ url?: string; width?: number }> };
  visualIdentity?: { image?: Array<{ url?: string; maxWidth?: number }> };
  audioPreview?: { url?: string };
  trackList?: RawSpotifyTrackItem[];
}

function pickEntityCover(entity: RawSpotifyEntity): string | undefined {
  const fromVisual = entity.visualIdentity?.image?.[0]?.url;
  const fromCover = entity.coverArt?.sources?.[0]?.url;
  return normalizeSpotifyHttpsUrl(fromVisual || fromCover);
}

function extractTrackIdFromUri(uri: string | undefined): string | null {
  if (!uri) return null;
  const m = /^spotify:track:([A-Za-z0-9]{15,30})$/.exec(uri.trim());
  return m?.[1] ?? null;
}

export function parseSpotifyEmbedHtml(
  html: string,
  kind: SpotifyEntityKind,
  id: string,
): SpotifyPlaylistDetail {
  const match = /<script\s+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (!match?.[1]) {
    throw new Error("未能从 Spotify 页面解析歌单信息，请检查链接是否公开可访问");
  }

  let parsed: { props?: { pageProps?: { state?: { data?: { entity?: RawSpotifyEntity } } } } };
  try {
    parsed = JSON.parse(match[1]) as typeof parsed;
  } catch {
    throw new Error("Spotify 页面数据格式解析失败");
  }

  const entity = parsed?.props?.pageProps?.state?.data?.entity;
  if (!entity) {
    throw new Error("未找到对应的 Spotify 歌单或曲目");
  }

  const entityName = (entity.title || entity.name || `Spotify ${kind}`).trim();
  const entityCover = pickEntityCover(entity);
  const creatorName =
    entity.authors
      ?.map((a) => a.name)
      .filter(Boolean)
      .join(" / ") ||
    entity.artists
      ?.map((a) => a.name)
      .filter(Boolean)
      .join(" / ") ||
    entity.subtitle?.trim() ||
    undefined;

  const entityUri = entity.uri && isValidSpotifyUri(entity.uri) ? entity.uri : `spotify:${kind}:${id}`;
  const entityWebUrl = `https://open.spotify.com/${kind}/${id}`;

  let tracks: SpotifyTrackSummary[] = [];

  if (kind === "track" || entity.type === "track") {
    const trackId = extractTrackIdFromUri(entity.uri) ?? id;
    const previewUrl = isAllowedSpotifyPreviewUrl(entity.audioPreview?.url)
      ? entity.audioPreview!.url
      : undefined;
    const durationSec =
      typeof entity.duration === "number" && entity.duration > 0
        ? Math.round(entity.duration / 1000)
        : undefined;
    tracks = [
      {
        id: `spotify:${trackId}`,
        spotifyTrackId: trackId,
        spotifyUri: `spotify:track:${trackId}`,
        webUrl: `https://open.spotify.com/track/${trackId}`,
        title: entityName,
        artist: creatorName || "Spotify",
        coverUrl: entityCover,
        durationSec,
        previewUrl,
      },
    ];
  } else {
    const rawList = Array.isArray(entity.trackList) ? entity.trackList : [];
    const seen = new Set<string>();
    for (const item of rawList) {
      const trackId = extractTrackIdFromUri(item.uri);
      if (!trackId || seen.has(trackId)) continue;
      seen.add(trackId);
      const title = (item.title || item.name || "").trim();
      if (!title) continue;
      const artist =
        (item.subtitle ||
          item.artists
            ?.map((a) => a.name)
            .filter(Boolean)
            .join(" / ") ||
          creatorName ||
          "Spotify"
        )
          .replace(/\u00a0/g, " ")
          .trim();
      const previewUrl = isAllowedSpotifyPreviewUrl(item.audioPreview?.url)
        ? item.audioPreview!.url
        : undefined;
      const durationSec =
        typeof item.duration === "number" && item.duration > 0
          ? Math.round(item.duration / 1000)
          : undefined;
      tracks.push({
        id: `spotify:${trackId}`,
        spotifyTrackId: trackId,
        spotifyUri: `spotify:track:${trackId}`,
        webUrl: `https://open.spotify.com/track/${trackId}`,
        title,
        artist,
        album: entityName,
        coverUrl: entityCover,
        durationSec,
        previewUrl,
      });
    }
  }

  return {
    id: `spotify:${kind}:${id}`,
    kind,
    spotifyId: id,
    spotifyUri: entityUri,
    webUrl: entityWebUrl,
    name: entityName,
    coverUrl: entityCover,
    creatorName,
    trackCount: tracks.length,
    tracks,
  };
}

export class SpotifyCatalogClient {
  private readonly fetchFn: FetchLike;

  constructor(fetchImpl?: FetchLike) {
    this.fetchFn = fetchImpl ?? (globalThis.fetch.bind(globalThis) as unknown as FetchLike);
  }

  async resolveShortLink(shortUrl: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await this.fetchFn(shortUrl, {
        method: "GET",
        headers: { "User-Agent": SPOTIFY_USER_AGENT },
        redirect: "manual",
        signal: controller.signal,
      });
      const loc = res.headers?.get("location") || res.url || "";
      if (!loc) throw new Error("无法解析 Spotify 短链接");
      const parsed = new URL(loc, shortUrl);
      const host = parsed.hostname.toLowerCase();
      if (host !== "open.spotify.com" && !host.endsWith(".spotify.com")) {
        throw new Error("短链接目标不是合法的 Spotify 地址");
      }
      return parsed.toString();
    } finally {
      clearTimeout(timer);
    }
  }

  async getEntityDetail(idOrUrl: string): Promise<SpotifyPlaylistDetail> {
    let parsed = parseSpotifyInput(idOrUrl);
    if (!parsed) {
      throw new Error("请粘贴有效的 Spotify 歌单 / 专辑 / 单曲链接（例如 open.spotify.com/playlist/…）");
    }
    if (parsed.kind === "shortlink") {
      const expanded = await this.resolveShortLink(parsed.url);
      parsed = parseSpotifyInput(expanded);
      if (!parsed || parsed.kind === "shortlink") {
        throw new Error("无法从该 Spotify 短链接识别歌单或单曲");
      }
    }

    const embedUrl = `https://open.spotify.com/embed/${parsed.kind}/${encodeURIComponent(parsed.id)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    try {
      const res = await this.fetchFn(embedUrl, {
        method: "GET",
        headers: {
          "User-Agent": SPOTIFY_USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9,zh-CN;q=0.8",
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`Spotify 返回 HTTP ${res.status}（请检查网络/代理或链接有效性）`);
      }
      const html = await res.text();
      return parseSpotifyEmbedHtml(html, parsed.kind, parsed.id);
    } finally {
      clearTimeout(timer);
    }
  }
}

export type { SpotifyEntityKind, SpotifyPlaylistDetail, SpotifyPlaylistSummary, SpotifyTrackSummary };
