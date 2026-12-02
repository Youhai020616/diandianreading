export type SearchEngineId =
  | "bing"
  | "baidu"
  | "google"
  | "weread"
  | "douban"
  | "bilibili"
  | "zhihu";

export type SearchEngineGroup = "general" | "site";

export interface SearchEngineSpec {
  id: SearchEngineId;
  label: string;
  shortLabel: string;
  group: SearchEngineGroup;
  groupLabel: string;
  domain: string;
  urlTemplate: string;
  buildUrl: (query: string) => string;
}

export interface OmniboxSuggestionItem {
  kind: "search" | "url" | "site" | "suggest";
  text: string;
  subtitle?: string;
  url: string;
  engineId?: SearchEngineId;
  iconKey?: string;
}

export interface QuickSiteShortcut {
  name: string;
  domain: string;
  url: string;
  iconKey: string;
  aliases: readonly string[];
}

export const DEFAULT_SEARCH_ENGINE_ID: SearchEngineId = "bing";

export const SEARCH_ENGINES: readonly SearchEngineSpec[] = [
  {
    id: "bing",
    label: "必应 Bing",
    shortLabel: "必应",
    group: "general",
    groupLabel: "通用搜索",
    domain: "cn.bing.com",
    urlTemplate: "https://cn.bing.com/search?q={q}",
    buildUrl: (query) => `https://cn.bing.com/search?q=${encodeURIComponent(query)}`,
  },
  {
    id: "baidu",
    label: "百度",
    shortLabel: "百度",
    group: "general",
    groupLabel: "通用搜索",
    domain: "www.baidu.com",
    urlTemplate: "https://www.baidu.com/s?wd={q}",
    buildUrl: (query) => `https://www.baidu.com/s?wd=${encodeURIComponent(query)}`,
  },
  {
    id: "google",
    label: "Google",
    shortLabel: "Google",
    group: "general",
    groupLabel: "通用搜索",
    domain: "www.google.com",
    urlTemplate: "https://www.google.com/search?q={q}",
    buildUrl: (query) => `https://www.google.com/search?q=${encodeURIComponent(query)}`,
  },
  {
    id: "weread",
    label: "微信读书",
    shortLabel: "微信读书",
    group: "site",
    groupLabel: "站内直搜",
    domain: "weread.qq.com",
    urlTemplate: "https://weread.qq.com/web/search/books?keyword={q}",
    buildUrl: (query) => `https://weread.qq.com/web/search/books?keyword=${encodeURIComponent(query)}`,
  },
  {
    id: "douban",
    label: "豆瓣读书",
    shortLabel: "豆瓣",
    group: "site",
    groupLabel: "站内直搜",
    domain: "search.douban.com",
    urlTemplate: "https://search.douban.com/book/subject_search?search_text={q}",
    buildUrl: (query) =>
      `https://search.douban.com/book/subject_search?search_text=${encodeURIComponent(query)}`,
  },
  {
    id: "bilibili",
    label: "哔哩哔哩",
    shortLabel: "B站",
    group: "site",
    groupLabel: "站内直搜",
    domain: "search.bilibili.com",
    urlTemplate: "https://search.bilibili.com/all?keyword={q}",
    buildUrl: (query) => `https://search.bilibili.com/all?keyword=${encodeURIComponent(query)}`,
  },
  {
    id: "zhihu",
    label: "知乎",
    shortLabel: "知乎",
    group: "site",
    groupLabel: "站内直搜",
    domain: "www.zhihu.com",
    urlTemplate: "https://www.zhihu.com/search?type=content&q={q}",
    buildUrl: (query) => `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(query)}`,
  },
] as const;

export const QUICK_SITE_SHORTCUTS: readonly QuickSiteShortcut[] = [
  {
    name: "微信读书",
    domain: "weread.qq.com",
    url: "https://weread.qq.com/",
    iconKey: "weread",
    aliases: ["weread", "微信读书", "wxds"],
  },
  {
    name: "豆瓣读书",
    domain: "book.douban.com",
    url: "https://book.douban.com/",
    iconKey: "douban",
    aliases: ["douban", "豆瓣", "豆瓣读书"],
  },
  {
    name: "哔哩哔哩",
    domain: "www.bilibili.com",
    url: "https://www.bilibili.com/",
    iconKey: "bilibili",
    aliases: ["bilibili", "bili", "b站", "哔哩哔哩", "bzhan"],
  },
  {
    name: "百度",
    domain: "www.baidu.com",
    url: "https://www.baidu.com/",
    iconKey: "baidu",
    aliases: ["baidu", "百度"],
  },
  {
    name: "必应 Bing",
    domain: "cn.bing.com",
    url: "https://cn.bing.com/",
    iconKey: "bing",
    aliases: ["bing", "必应"],
  },
  {
    name: "Google",
    domain: "www.google.com",
    url: "https://www.google.com/",
    iconKey: "google",
    aliases: ["google", "谷歌"],
  },
  {
    name: "知乎",
    domain: "www.zhihu.com",
    url: "https://www.zhihu.com/",
    iconKey: "zhihu",
    aliases: ["zhihu", "知乎"],
  },
  {
    name: "小红书",
    domain: "www.xiaohongshu.com",
    url: "https://www.xiaohongshu.com/",
    iconKey: "xiaohongshu",
    aliases: ["xiaohongshu", "xhs", "小红书"],
  },
  {
    name: "微信公众号",
    domain: "mp.weixin.qq.com",
    url: "https://mp.weixin.qq.com/",
    iconKey: "wechat-mp",
    aliases: ["weixin", "wechat", "公众号", "微信公众号"],
  },
  {
    name: "GitHub",
    domain: "github.com",
    url: "https://github.com/",
    iconKey: "globe",
    aliases: ["github", "git"],
  },
  {
    name: "YouTube",
    domain: "www.youtube.com",
    url: "https://www.youtube.com/",
    iconKey: "globe",
    aliases: ["youtube", "ytb"],
  },
  {
    name: "维基百科",
    domain: "zh.wikipedia.org",
    url: "https://zh.wikipedia.org/",
    iconKey: "globe",
    aliases: ["wiki", "wikipedia", "维基", "维基百科"],
  },
  {
    name: "arXiv",
    domain: "arxiv.org",
    url: "https://arxiv.org/",
    iconKey: "globe",
    aliases: ["arxiv"],
  },
] as const;

const ENGINE_BY_ID = new Map<SearchEngineId, SearchEngineSpec>(
  SEARCH_ENGINES.map((engine) => [engine.id, engine]),
);

const FORBIDDEN_INLINE_SCHEME_RE =
  /^(?:javascript|vbscript|data|blob|file|about|chrome|edge|electron|devtools|view-source|ftp|ftps|mailto|tel|ws|wss):/i;
const ANY_SLASH_SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const HTTP_URL_RE = /^https?:\/\/\S+$/i;
const LOCALHOST_RE = /^localhost(?::(\d{1,5}))?(?:[/?#]\S*)?$/i;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?(?:[/?#]\S*)?$/;
const BARE_DOMAIN_RE =
  /^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,24}))(?::(\d{1,5}))?([/?#]\S*)?$/i;

const NON_DOMAIN_EXTENSIONS = new Set([
  "js", "ts", "tsx", "jsx", "mjs", "cjs", "html", "htm", "css", "scss", "less",
  "json", "yaml", "yml", "toml", "xml", "txt", "pdf", "epub", "docx", "xlsx", "pptx",
  "png", "jpg", "jpeg", "webp", "gif", "svg", "mp3", "mp4", "mov", "zip", "tar", "gz",
  "dmg", "exe", "pkg", "deb", "rpm", "apk", "ipa", "vue", "svelte", "swift", "kt",
  "java", "cpp", "hpp", "rs", "rb", "php", "sql", "log", "env", "lock",
]);

function isValidPort(portText?: string): boolean {
  if (!portText) return true;
  const port = Number(portText);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function isSearchEngineId(value: unknown): value is SearchEngineId {
  return typeof value === "string" && ENGINE_BY_ID.has(value as SearchEngineId);
}

export function getSearchEngine(id?: string | null): SearchEngineSpec {
  if (isSearchEngineId(id)) {
    return ENGINE_BY_ID.get(id)!;
  }
  return ENGINE_BY_ID.get(DEFAULT_SEARCH_ENGINE_ID)!;
}

export function resolveSearchOrUrl(
  raw: string,
  engineId?: string | null,
): { kind: "url"; url: string; engine: SearchEngineSpec } | { kind: "search"; url: string; query: string; engine: SearchEngineSpec } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const engine = getSearchEngine(engineId);

  if (HTTP_URL_RE.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error("网页地址格式无效，请检查后重试");
    }
    if (!parsed.hostname) {
      throw new Error("网页地址格式无效，请检查后重试");
    }
    return { kind: "url", url: parsed.toString(), engine };
  }

  if (!/\s/.test(trimmed)) {
    const localhostMatch = LOCALHOST_RE.exec(trimmed);
    if (localhostMatch && isValidPort(localhostMatch[1])) {
      try {
        const parsed = new URL(`http://${trimmed}`);
        return { kind: "url", url: parsed.toString(), engine };
      } catch {
        throw new Error("本地地址格式无效，请检查端口或路径");
      }
    }

    const ipv4Match = IPV4_RE.exec(trimmed);
    if (ipv4Match) {
      const octets = [ipv4Match[1], ipv4Match[2], ipv4Match[3], ipv4Match[4]].map(Number);
      if (octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) && isValidPort(ipv4Match[5])) {
        try {
          const parsed = new URL(`http://${trimmed}`);
          return { kind: "url", url: parsed.toString(), engine };
        } catch {
          throw new Error("IP 地址格式无效，请检查后重试");
        }
      }
    }
  }

  if (
    FORBIDDEN_INLINE_SCHEME_RE.test(trimmed) ||
    (!/\s/.test(trimmed) && ANY_SLASH_SCHEME_RE.test(trimmed) && !/^https?:\/\//i.test(trimmed))
  ) {
    throw new Error("安全策略拒绝非 HTTP/HTTPS 协议（禁止 file://、javascript: 等本地或脚本协议）");
  }

  if (!/\s/.test(trimmed)) {
    const domainMatch = BARE_DOMAIN_RE.exec(trimmed);
    if (domainMatch && isValidPort(domainMatch[3])) {
      const host = domainMatch[1]!.toLowerCase();
      const tld = domainMatch[2]!.toLowerCase();
      const hasPortOrPath = Boolean(domainMatch[3] || domainMatch[4]);
      const dotCount = (host.match(/\./g) ?? []).length;
      if (!(dotCount === 1 && !hasPortOrPath && NON_DOMAIN_EXTENSIONS.has(tld))) {
        try {
          const parsed = new URL(`https://${trimmed}`);
          return { kind: "url", url: parsed.toString(), engine };
        } catch {
          // Fall through to search.
        }
      }
    }
  }

  return {
    kind: "search",
    url: engine.buildUrl(trimmed),
    query: trimmed,
    engine,
  };
}

export function matchQuickSites(raw: string, limit = 2): QuickSiteShortcut[] {
  const q = raw.trim().toLowerCase();
  if (!q || q.length > 48 || /\s/.test(q)) return [];
  const scored: Array<{ site: QuickSiteShortcut; score: number }> = [];
  for (const site of QUICK_SITE_SHORTCUTS) {
    const domain = site.domain.toLowerCase();
    const name = site.name.toLowerCase();
    let best = 0;
    if (site.aliases.some((a) => a.toLowerCase() === q) || domain === q) {
      best = 100;
    } else if (
      site.aliases.some((a) => a.toLowerCase().startsWith(q)) ||
      name.startsWith(q) ||
      domain.startsWith(q) ||
      domain.replace(/^www\./, "").startsWith(q)
    ) {
      best = 80;
    } else if (
      q.length >= 2 &&
      (site.aliases.some((a) => a.toLowerCase().includes(q)) || domain.includes(q) || name.includes(q))
    ) {
      best = 50;
    }
    if (best > 0) {
      scored.push({ site, score: best });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.site);
}

export function buildLocalOmniboxSuggestions(
  raw: string,
  engineId?: string | null,
): OmniboxSuggestionItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  let resolved;
  try {
    resolved = resolveSearchOrUrl(trimmed, engineId);
  } catch {
    return [];
  }
  if (!resolved) return [];

  const items: OmniboxSuggestionItem[] = [];
  if (resolved.kind === "url") {
    items.push({
      kind: "url",
      text: trimmed,
      subtitle: "前往网址",
      url: resolved.url,
      iconKey: "globe",
    });
  } else {
    items.push({
      kind: "search",
      text: trimmed,
      subtitle: `使用 ${resolved.engine.label} 搜索`,
      url: resolved.url,
      engineId: resolved.engine.id,
      iconKey: resolved.engine.id,
    });
  }

  for (const site of matchQuickSites(trimmed, 2)) {
    if (items.some((it) => it.url === site.url)) continue;
    items.push({
      kind: "site",
      text: site.name,
      subtitle: `${site.domain} · 直达官网`,
      url: site.url,
      iconKey: site.iconKey,
    });
  }

  return items;
}

function sanitizeSuggestionText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export function parseOpenSearchSuggestions(payload: unknown): string[] {
  if (!Array.isArray(payload) || !Array.isArray(payload[1])) return [];
  return payload[1].map(sanitizeSuggestionText).filter(Boolean);
}

export function parseBingSuggestions(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const asObj = (payload as { AS?: { Results?: Array<{ Suggests?: Array<{ Txt?: unknown }> }> } }).AS;
  const results = asObj?.Results;
  if (!Array.isArray(results)) return [];
  const out: string[] = [];
  for (const group of results) {
    if (!Array.isArray(group?.Suggests)) continue;
    for (const item of group.Suggests) {
      const text = sanitizeSuggestionText(item?.Txt);
      if (text) out.push(text);
    }
  }
  return out;
}

export function parseBilibiliSuggestions(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const tags = (payload as { result?: { tag?: Array<{ value?: unknown; term?: unknown }> } }).result?.tag;
  if (!Array.isArray(tags)) return [];
  return tags.map((tag) => sanitizeSuggestionText(tag?.value ?? tag?.term)).filter(Boolean);
}

export function mergeOmniboxSuggestions(
  raw: string,
  engineId: string | null | undefined,
  remoteTerms: readonly string[],
  maxTotal = 8,
): OmniboxSuggestionItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const engine = getSearchEngine(engineId);
  const local = buildLocalOmniboxSuggestions(trimmed, engine.id);
  if (local.length === 0) return [];

  // If the user explicitly typed a URL, keep local hints clean without cluttering with search terms.
  if (local[0]?.kind === "url") {
    return local.slice(0, maxTotal);
  }

  const seen = new Set<string>([trimmed.toLowerCase()]);
  const out: OmniboxSuggestionItem[] = [...local];

  for (const term of remoteTerms) {
    if (out.length >= maxTotal) break;
    const clean = sanitizeSuggestionText(term);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      kind: "suggest",
      text: clean,
      url: engine.buildUrl(clean),
      engineId: engine.id,
    });
  }

  return out;
}

type SuggestFetcher = (url: string, init: { method: string; credentials: "omit"; headers: Record<string, string>; signal: AbortSignal }) => Promise<{
  ok: boolean;
  json(): Promise<unknown>;
}>;

interface CacheEntry {
  terms: string[];
  expiresAt: number;
}

const SUGGESTION_CACHE_TTL_MS = 60_000;
const SUGGESTION_CACHE_MAX = 80;
const suggestionCache = new Map<string, CacheEntry>();

function readCachedTerms(cacheKey: string): string[] | null {
  const entry = suggestionCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    suggestionCache.delete(cacheKey);
    return null;
  }
  return entry.terms;
}

function writeCachedTerms(cacheKey: string, terms: string[]): void {
  if (suggestionCache.size >= SUGGESTION_CACHE_MAX) {
    const oldest = suggestionCache.keys().next().value;
    if (oldest) suggestionCache.delete(oldest);
  }
  suggestionCache.set(cacheKey, {
    terms,
    expiresAt: Date.now() + SUGGESTION_CACHE_TTL_MS,
  });
}

async function fetchEndpointTerms(
  url: string,
  parser: (json: unknown) => string[],
  fetcher: SuggestFetcher,
  timeoutMs = 1700,
): Promise<string[]> {
  try {
    const res = await fetcher(url, {
      method: "GET",
      credentials: "omit",
      headers: {
        Accept: "application/json, text/plain, */*",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return parser(json);
  } catch {
    return [];
  }
}

export async function fetchRemoteSearchSuggestions(
  raw: string,
  engineId: string | null | undefined,
  fetcher: SuggestFetcher,
): Promise<string[]> {
  const query = raw.trim();
  if (!query || query.length > 80) return [];
  // Skip network suggest calls for explicit URLs / domains / dangerous schemes.
  let resolved;
  try {
    resolved = resolveSearchOrUrl(query, engineId);
  } catch {
    return [];
  }
  if (!resolved || resolved.kind === "url") return [];

  const engine = resolved.engine;
  const cacheKey = `${engine.id}:${query.toLowerCase()}`;
  const cached = readCachedTerms(cacheKey);
  if (cached) return cached;

  const q = encodeURIComponent(query);
  const endpoints: Array<{ url: string; parser: (json: unknown) => string[] }> = [];

  if (engine.id === "bing") {
    endpoints.push(
      { url: `https://cn.bing.com/qsonhs.aspx?q=${q}`, parser: parseBingSuggestions },
      { url: `https://suggestion.baidu.com/su?wd=${q}&action=opensearch&ie=utf-8`, parser: parseOpenSearchSuggestions },
    );
  } else if (engine.id === "baidu") {
    endpoints.push(
      { url: `https://suggestion.baidu.com/su?wd=${q}&action=opensearch&ie=utf-8`, parser: parseOpenSearchSuggestions },
      { url: `https://cn.bing.com/qsonhs.aspx?q=${q}`, parser: parseBingSuggestions },
    );
  } else if (engine.id === "google") {
    endpoints.push(
      { url: `https://suggestqueries.google.com/complete/search?client=firefox&q=${q}`, parser: parseOpenSearchSuggestions },
      { url: `https://cn.bing.com/qsonhs.aspx?q=${q}`, parser: parseBingSuggestions },
    );
  } else if (engine.id === "bilibili") {
    endpoints.push(
      { url: `https://s.search.bilibili.com/main/suggest?term=${q}`, parser: parseBilibiliSuggestions },
      { url: `https://suggestion.baidu.com/su?wd=${q}&action=opensearch&ie=utf-8`, parser: parseOpenSearchSuggestions },
    );
  } else {
    // weread / douban / zhihu: fast Chinese OpenSearch completions without rate-limiting target sites.
    endpoints.push(
      { url: `https://suggestion.baidu.com/su?wd=${q}&action=opensearch&ie=utf-8`, parser: parseOpenSearchSuggestions },
      { url: `https://cn.bing.com/qsonhs.aspx?q=${q}`, parser: parseBingSuggestions },
    );
  }

  for (const ep of endpoints) {
    const terms = await fetchEndpointTerms(ep.url, ep.parser, fetcher);
    if (terms.length > 0) {
      const trimmed = terms.slice(0, 8);
      writeCachedTerms(cacheKey, trimmed);
      return trimmed;
    }
  }
  return [];
}
