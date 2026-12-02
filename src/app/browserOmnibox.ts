export type BrowserSearchEngineId =
  | "bing"
  | "baidu"
  | "google"
  | "weread"
  | "douban"
  | "bilibili"
  | "zhihu";

export type BrowserSearchEngineGroup = "general" | "site";

export interface BrowserSearchEngine {
  id: BrowserSearchEngineId;
  label: string;
  shortLabel: string;
  group: BrowserSearchEngineGroup;
  groupLabel: string;
  domain: string;
  buildUrl: (query: string) => string;
}

export type OmniboxResolution =
  | {
      kind: "url";
      url: string;
      engine: BrowserSearchEngine;
    }
  | {
      kind: "search";
      url: string;
      query: string;
      engine: BrowserSearchEngine;
    };

export const DEFAULT_BROWSER_SEARCH_ENGINE_ID: BrowserSearchEngineId = "bing";
export const BROWSER_SEARCH_ENGINE_STORAGE_KEY = "diandian.browser.searchEngine.v1";
export const BROWSER_SEARCH_ENGINE_CHANGE_EVENT = "diandian:browser-search-engine-change";

export const BROWSER_SEARCH_ENGINES: readonly BrowserSearchEngine[] = [
  {
    id: "bing",
    label: "必应 Bing",
    shortLabel: "必应",
    group: "general",
    groupLabel: "通用搜索",
    domain: "cn.bing.com",
    buildUrl: (query) => `https://cn.bing.com/search?q=${encodeURIComponent(query)}`,
  },
  {
    id: "baidu",
    label: "百度",
    shortLabel: "百度",
    group: "general",
    groupLabel: "通用搜索",
    domain: "www.baidu.com",
    buildUrl: (query) => `https://www.baidu.com/s?wd=${encodeURIComponent(query)}`,
  },
  {
    id: "google",
    label: "Google",
    shortLabel: "Google",
    group: "general",
    groupLabel: "通用搜索",
    domain: "www.google.com",
    buildUrl: (query) => `https://www.google.com/search?q=${encodeURIComponent(query)}`,
  },
  {
    id: "weread",
    label: "微信读书",
    shortLabel: "微信读书",
    group: "site",
    groupLabel: "站内直搜",
    domain: "weread.qq.com",
    buildUrl: (query) => `https://weread.qq.com/web/search/books?keyword=${encodeURIComponent(query)}`,
  },
  {
    id: "douban",
    label: "豆瓣读书",
    shortLabel: "豆瓣",
    group: "site",
    groupLabel: "站内直搜",
    domain: "search.douban.com",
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
    buildUrl: (query) => `https://search.bilibili.com/all?keyword=${encodeURIComponent(query)}`,
  },
  {
    id: "zhihu",
    label: "知乎",
    shortLabel: "知乎",
    group: "site",
    groupLabel: "站内直搜",
    domain: "www.zhihu.com",
    buildUrl: (query) => `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(query)}`,
  },
] as const;

const ENGINE_BY_ID = new Map<BrowserSearchEngineId, BrowserSearchEngine>(
  BROWSER_SEARCH_ENGINES.map((engine) => [engine.id, engine]),
);

const FORBIDDEN_INLINE_SCHEME_RE =
  /^(?:javascript|vbscript|data|blob|file|about|chrome|edge|electron|devtools|view-source|ftp|ftps|mailto|tel|ws|wss):/i;
const ANY_SLASH_SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const HTTP_URL_RE = /^https?:\/\/\S+$/i;
const LOCALHOST_RE = /^localhost(?::(\d{1,5}))?(?:[/?#]\S*)?$/i;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?(?:[/?#]\S*)?$/;
const BARE_DOMAIN_RE =
  /^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,24}))(?::(\d{1,5}))?([/?#]\S*)?$/i;

// Common file/code extensions that are not IANA web TLDs so typing "node.js" or "package.json"
// searches instead of attempting https://node.js/.
const NON_DOMAIN_EXTENSIONS = new Set([
  "js",
  "ts",
  "tsx",
  "jsx",
  "mjs",
  "cjs",
  "html",
  "htm",
  "css",
  "scss",
  "less",
  "json",
  "yaml",
  "yml",
  "toml",
  "xml",
  "txt",
  "pdf",
  "epub",
  "docx",
  "xlsx",
  "pptx",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "svg",
  "mp3",
  "mp4",
  "mov",
  "zip",
  "tar",
  "gz",
  "dmg",
  "exe",
  "pkg",
  "deb",
  "rpm",
  "apk",
  "ipa",
  "vue",
  "svelte",
  "swift",
  "kt",
  "java",
  "cpp",
  "hpp",
  "rs",
  "rb",
  "php",
  "sql",
  "log",
  "env",
  "lock",
]);

function isValidPort(portText?: string): boolean {
  if (!portText) return true;
  const port = Number(portText);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function isBrowserSearchEngineId(value: unknown): value is BrowserSearchEngineId {
  return typeof value === "string" && ENGINE_BY_ID.has(value as BrowserSearchEngineId);
}

export function getBrowserSearchEngine(id?: string | null): BrowserSearchEngine {
  if (isBrowserSearchEngineId(id)) {
    return ENGINE_BY_ID.get(id)!;
  }
  return ENGINE_BY_ID.get(DEFAULT_BROWSER_SEARCH_ENGINE_ID)!;
}

export function loadBrowserSearchEngineId(): BrowserSearchEngineId {
  try {
    const raw = window.localStorage.getItem(BROWSER_SEARCH_ENGINE_STORAGE_KEY);
    if (isBrowserSearchEngineId(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage unavailability in restricted contexts.
  }
  return DEFAULT_BROWSER_SEARCH_ENGINE_ID;
}

export function saveBrowserSearchEngineId(id: BrowserSearchEngineId): BrowserSearchEngineId {
  const safeId = getBrowserSearchEngine(id).id;
  try {
    window.localStorage.setItem(BROWSER_SEARCH_ENGINE_STORAGE_KEY, safeId);
  } catch {
    // Ignore storage quota / privacy errors.
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<BrowserSearchEngineId>(BROWSER_SEARCH_ENGINE_CHANGE_EVENT, {
        detail: safeId,
      }),
    );
  }
  return safeId;
}

export function subscribeBrowserSearchEngine(
  listener: (id: BrowserSearchEngineId) => void,
): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (isBrowserSearchEngineId(detail)) {
      listener(detail);
    }
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === BROWSER_SEARCH_ENGINE_STORAGE_KEY && isBrowserSearchEngineId(event.newValue)) {
      listener(event.newValue);
    }
  };
  window.addEventListener(BROWSER_SEARCH_ENGINE_CHANGE_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(BROWSER_SEARCH_ENGINE_CHANGE_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Resolves human input from the embedded browser address bar:
 * - Valid http(s) URLs, localhost/IPv4 addresses, and bare web domains navigate directly.
 * - Forbidden non-HTTP schemes (file://, javascript:, data:, chrome://, ftp://, etc.) throw explicitly.
 * - Any other keyword or phrase searches using the selected search engine.
 */
export function resolveBrowserOmniboxInput(
  raw: string,
  engineId?: BrowserSearchEngineId | null,
): OmniboxResolution | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const engine = getBrowserSearchEngine(engineId);

  // 1. Explicit http:// or https:// URL without spaces.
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

  // 2. Local development hosts (localhost / IPv4) without spaces.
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
      const validOctets = octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
      if (validOctets && isValidPort(ipv4Match[5])) {
        try {
          const parsed = new URL(`http://${trimmed}`);
          return { kind: "url", url: parsed.toString(), engine };
        } catch {
          throw new Error("IP 地址格式无效，请检查后重试");
        }
      }
    }
  }

  // 3. Strictly block dangerous / non-HTTP schemes rather than silently searching them.
  if (
    FORBIDDEN_INLINE_SCHEME_RE.test(trimmed) ||
    (!/\s/.test(trimmed) && ANY_SLASH_SCHEME_RE.test(trimmed) && !/^https?:\/\//i.test(trimmed))
  ) {
    throw new Error("安全策略拒绝非 HTTP/HTTPS 协议（禁止 file://、javascript: 等本地或脚本协议）");
  }

  // 4. Bare domain without scheme (e.g. weread.qq.com, bilibili.com, github.com/org/repo).
  if (!/\s/.test(trimmed)) {
    const domainMatch = BARE_DOMAIN_RE.exec(trimmed);
    if (domainMatch && isValidPort(domainMatch[3])) {
      const host = domainMatch[1]!.toLowerCase();
      const tld = domainMatch[2]!.toLowerCase();
      const hasPortOrPath = Boolean(domainMatch[3] || domainMatch[4]);
      const dotCount = (host.match(/\./g) ?? []).length;
      const looksLikeCodeOrFileName = dotCount === 1 && !hasPortOrPath && NON_DOMAIN_EXTENSIONS.has(tld);
      if (!looksLikeCodeOrFileName) {
        try {
          const parsed = new URL(`https://${trimmed}`);
          return { kind: "url", url: parsed.toString(), engine };
        } catch {
          // Fall back to search if URL parsing rejects edge punctuation.
        }
      }
    }
  }

  // 5. Fallback: treat as search keyword/phrase on the selected search engine.
  return {
    kind: "search",
    url: engine.buildUrl(trimmed),
    query: trimmed,
    engine,
  };
}

interface QuickSiteHint {
  name: string;
  domain: string;
  url: string;
  iconKey: string;
  aliases: readonly string[];
}

const LOCAL_QUICK_SITES: readonly QuickSiteHint[] = [
  { name: "微信读书", domain: "weread.qq.com", url: "https://weread.qq.com/", iconKey: "weread", aliases: ["weread", "微信读书", "wxds"] },
  { name: "豆瓣读书", domain: "book.douban.com", url: "https://book.douban.com/", iconKey: "douban", aliases: ["douban", "豆瓣", "豆瓣读书"] },
  { name: "哔哩哔哩", domain: "www.bilibili.com", url: "https://www.bilibili.com/", iconKey: "bilibili", aliases: ["bilibili", "bili", "b站", "哔哩哔哩", "bzhan"] },
  { name: "百度", domain: "www.baidu.com", url: "https://www.baidu.com/", iconKey: "baidu", aliases: ["baidu", "百度"] },
  { name: "必应 Bing", domain: "cn.bing.com", url: "https://cn.bing.com/", iconKey: "bing", aliases: ["bing", "必应"] },
  { name: "Google", domain: "www.google.com", url: "https://www.google.com/", iconKey: "google", aliases: ["google", "谷歌"] },
  { name: "知乎", domain: "www.zhihu.com", url: "https://www.zhihu.com/", iconKey: "zhihu", aliases: ["zhihu", "知乎"] },
  { name: "小红书", domain: "www.xiaohongshu.com", url: "https://www.xiaohongshu.com/", iconKey: "xiaohongshu", aliases: ["xiaohongshu", "xhs", "小红书"] },
  { name: "微信公众号", domain: "mp.weixin.qq.com", url: "https://mp.weixin.qq.com/", iconKey: "wechat-mp", aliases: ["weixin", "wechat", "公众号", "微信公众号"] },
  { name: "GitHub", domain: "github.com", url: "https://github.com/", iconKey: "globe", aliases: ["github", "git"] },
  { name: "YouTube", domain: "www.youtube.com", url: "https://www.youtube.com/", iconKey: "globe", aliases: ["youtube", "ytb"] },
  { name: "维基百科", domain: "zh.wikipedia.org", url: "https://zh.wikipedia.org/", iconKey: "globe", aliases: ["wiki", "wikipedia", "维基", "维基百科"] },
  { name: "arXiv", domain: "arxiv.org", url: "https://arxiv.org/", iconKey: "globe", aliases: ["arxiv"] },
];

export interface LocalOmniboxSuggestion {
  kind: "search" | "url" | "site" | "suggest";
  text: string;
  subtitle?: string;
  url: string;
  engineId?: BrowserSearchEngineId;
  iconKey?: string;
}

export function buildLocalOmniboxSuggestions(
  raw: string,
  engineId?: BrowserSearchEngineId | null,
): LocalOmniboxSuggestion[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  let resolved: OmniboxResolution | null;
  try {
    resolved = resolveBrowserOmniboxInput(trimmed, engineId);
  } catch {
    return [];
  }
  if (!resolved) return [];

  const items: LocalOmniboxSuggestion[] = [];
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

  const q = trimmed.toLowerCase();
  if (q.length <= 48 && !/\s/.test(q)) {
    const scored: Array<{ site: QuickSiteHint; score: number }> = [];
    for (const site of LOCAL_QUICK_SITES) {
      const dom = site.domain.toLowerCase();
      const name = site.name.toLowerCase();
      let score = 0;
      if (site.aliases.some((a) => a.toLowerCase() === q) || dom === q) score = 100;
      else if (
        site.aliases.some((a) => a.toLowerCase().startsWith(q)) ||
        name.startsWith(q) ||
        dom.startsWith(q) ||
        dom.replace(/^www\./, "").startsWith(q)
      ) {
        score = 80;
      } else if (
        q.length >= 2 &&
        (site.aliases.some((a) => a.toLowerCase().includes(q)) || dom.includes(q) || name.includes(q))
      ) {
        score = 50;
      }
      if (score > 0) scored.push({ site, score });
    }
    scored.sort((a, b) => b.score - a.score);
    for (const { site } of scored.slice(0, 2)) {
      if (items.some((it) => it.url === site.url)) continue;
      items.push({
        kind: "site",
        text: site.name,
        subtitle: `${site.domain} · 直达官网`,
        url: site.url,
        iconKey: site.iconKey,
      });
    }
  }

  return items;
}
