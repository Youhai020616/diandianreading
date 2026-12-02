import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_SEARCH_ENGINE_ID,
  getSearchEngine,
  QUICK_SITE_SHORTCUTS,
  SEARCH_ENGINES,
  type SearchEngineId,
} from "./searchEngines";

export interface QuickSite {
  name: string;
  url: string;
  iconFile: string;
  glyph: string;
  bg: string;
  fg: string;
  tag: string;
}

export const DEFAULT_QUICK_SITES: readonly QuickSite[] = [
  {
    name: "微信读书",
    url: "https://weread.qq.com",
    iconFile: "weread.png",
    glyph: "读",
    bg: "#1b88ee",
    fg: "#ffffff",
    tag: "阅读 & 划线",
  },
  {
    name: "豆瓣读书",
    url: "https://book.douban.com",
    iconFile: "douban.png",
    glyph: "豆",
    bg: "#007722",
    fg: "#ffffff",
    tag: "书评 & 书目",
  },
  {
    name: "小红书创作",
    url: "https://creator.xiaohongshu.com/publish/publish",
    iconFile: "xiaohongshu.png",
    glyph: "红",
    bg: "#ff2442",
    fg: "#ffffff",
    tag: "读书卡片发布",
  },
  {
    name: "微信公众号",
    url: "https://mp.weixin.qq.com",
    iconFile: "wechat-mp.png",
    glyph: "公",
    bg: "#07c160",
    fg: "#ffffff",
    tag: "长文发布",
  },
  {
    name: "知乎",
    url: "https://www.zhihu.com",
    iconFile: "zhihu.png",
    glyph: "知",
    bg: "#0066ff",
    fg: "#ffffff",
    tag: "讨论 & 专栏",
  },
  {
    name: "B 站创作中心",
    url: "https://member.bilibili.com",
    iconFile: "bilibili.svg",
    glyph: "B",
    bg: "#fb7299",
    fg: "#ffffff",
    tag: "视频稿发布",
  },
];

export const DEFAULT_READING_URL = "https://weread.qq.com";
export const START_PAGE_TITLE = "新标签页";
export const START_PAGE_SIGNAL_PREFIX = "__DIANDIAN_STARTPAGE__:";

export function isStartPageUrl(url?: string | null): boolean {
  return typeof url === "string" && url.startsWith("data:text/html");
}

const iconDataUriCache = new Map<string, string | null>();
const cachedStartPageUrls = new Map<SearchEngineId, string>();

function loadSiteIconDataUri(fileName: string): string | null {
  if (iconDataUriCache.has(fileName)) {
    return iconDataUriCache.get(fileName) ?? null;
  }
  const candidates = [
    path.resolve(__dirname, "../assets/sites", fileName),
    path.resolve(__dirname, "../../src/assets/sites", fileName),
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const buf = fs.readFileSync(filePath);
      const mime = fileName.endsWith(".svg") ? "image/svg+xml" : "image/png";
      const uri = `data:${mime};base64,${buf.toString("base64")}`;
      iconDataUriCache.set(fileName, uri);
      return uri;
    } catch {
      // Fall through to next candidate
    }
  }
  iconDataUriCache.set(fileName, null);
  return null;
}

const BING_SVG =
  `<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">` +
  `<path fill="#008373" d="M6.5 3.2L10.4 4.6v11.6l5.9-3.4-2.8-1.3-1.4-3.4 7.4 2.7v3.8L10.4 20.5 6.5 18.3V3.2z"/>` +
  `<path fill="#00A99D" d="M10.4 16.2l9.1-5.4v3.8l-9.1 5.9v-4.3z"/></svg>`;

const BAIDU_SVG =
  `<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">` +
  `<rect x="2" y="2" width="20" height="20" rx="6" fill="#2932E1"/>` +
  `<circle cx="8.3" cy="9.2" r="1.45" fill="#fff"/>` +
  `<circle cx="11.5" cy="7.4" r="1.4" fill="#fff"/>` +
  `<circle cx="15.1" cy="8.2" r="1.45" fill="#fff"/>` +
  `<circle cx="17.1" cy="11.2" r="1.35" fill="#fff"/>` +
  `<path fill="#fff" d="M12.3 11.4c-2.6 0-4.7 1.85-4.7 4 0 1.45 1.15 2.45 2.65 2.45.95 0 1.55-.35 2.1-.35.55 0 1.15.35 2.05.35 1.55 0 2.7-1.02 2.7-2.48 0-2.15-2.15-3.97-4.8-3.97z"/></svg>`;

const GOOGLE_SVG =
  `<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">` +
  `<path fill="#4285F4" d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5z"/>` +
  `<path fill="#34A853" d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.97-3.46.97-2.66 0-4.92-1.8-5.73-4.22H2.86v2.64A10.22 10.22 0 0 0 12 22z"/>` +
  `<path fill="#FBBC05" d="M6.27 13.72a6.14 6.14 0 0 1 0-3.44V7.64H2.86a10.22 10.22 0 0 0 0 8.72l3.41-2.64z"/>` +
  `<path fill="#EA4335" d="M12 6.06c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.76 2 12 2a10.22 10.22 0 0 0-9.14 5.64l3.41 2.64c.81-2.42 3.07-4.22 5.73-4.22z"/></svg>`;

const GLOBE_SVG =
  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"/></svg>`;

const SEARCH_SVG =
  `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;

const CHEVRON_SVG =
  `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<path d="m6 9 6 6 6-6"/></svg>`;

const CHECK_SVG =
  `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<polyline points="20 6 9 17 4 12"/></svg>`;

function buildBrandIconMap(): Record<string, string> {
  const siteImg = (fileName: string, fallbackGlyph: string, bg: string) => {
    const uri = loadSiteIconDataUri(fileName);
    if (uri) {
      return `<img class="brand-img" src="${uri}" alt="" />`;
    }
    return `<span class="brand-glyph" style="background:${bg}">${fallbackGlyph}</span>`;
  };
  return {
    bing: BING_SVG,
    baidu: BAIDU_SVG,
    google: GOOGLE_SVG,
    weread: siteImg("weread.png", "读", "#1b88ee"),
    douban: siteImg("douban.png", "豆", "#007722"),
    bilibili: siteImg("bilibili.svg", "B", "#fb7299"),
    zhihu: siteImg("zhihu.png", "知", "#0066ff"),
    xiaohongshu: siteImg("xiaohongshu.png", "红", "#ff2442"),
    "wechat-mp": siteImg("wechat-mp.png", "公", "#07c160"),
    globe: GLOBE_SVG,
    search: SEARCH_SVG,
  };
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
}

export function buildStartPageUrl(initialEngineId: SearchEngineId = DEFAULT_SEARCH_ENGINE_ID): string {
  const safeEngine = getSearchEngine(initialEngineId);
  const cached = cachedStartPageUrls.get(safeEngine.id);
  if (cached) return cached;

  const brandIcons = buildBrandIconMap();

  const cards = DEFAULT_QUICK_SITES.map((s) => {
    const iconUri = loadSiteIconDataUri(s.iconFile);
    const visual = iconUri
      ? `<img class="ava-img" src="${iconUri}" alt="" />`
      : `<span class="ava" style="background:${s.bg};color:${s.fg}">${s.glyph}</span>`;
    return (
      `<a class="card" href="${s.url}">`
      + visual
      + `<span class="meta"><b>${s.name}</b><span class="tag">${s.tag}</span></span>`
      + `<span class="go">&rarr;</span></a>`
    );
  }).join("");

  const serializedEngines = SEARCH_ENGINES.map((engine) => ({
    id: engine.id,
    label: engine.label,
    shortLabel: engine.shortLabel,
    group: engine.group,
    groupLabel: engine.groupLabel,
    urlTemplate: engine.urlTemplate,
  }));

  const serializedQuickSites = QUICK_SITE_SHORTCUTS.map((site) => ({
    name: site.name,
    domain: site.domain,
    url: site.url,
    iconKey: site.iconKey,
    aliases: site.aliases,
  }));

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${START_PAGE_TITLE}</title>
<style>
  :root {
    --bg: #f7faff;
    --surface: #ffffff;
    --surface-hover: #ffffff;
    --surface-soft: #f3f6fc;
    --border: #e3eaf5;
    --border-hover: #bdd0f2;
    --text: #16243d;
    --muted: #64748b;
    --subtle: #94a3b8;
    --accent: #2563eb;
    --accent-soft: rgba(37, 99, 235, 0.1);
    --accent-ring: rgba(37, 99, 235, 0.14);
    --shadow: 0 2px 10px rgba(22, 36, 61, 0.04);
    --shadow-hover: 0 8px 22px rgba(37, 99, 235, 0.09);
    --popover-shadow: 0 14px 32px -4px rgba(15, 23, 42, 0.14), 0 3px 10px -2px rgba(15, 23, 42, 0.06);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #131722;
      --surface: #1b2131;
      --surface-hover: #21293d;
      --surface-soft: #232c41;
      --border: #2a344c;
      --border-hover: #3f5278;
      --text: #e6ecf8;
      --muted: #98a8c3;
      --subtle: #6e7f9e;
      --accent: #60a5fa;
      --accent-soft: rgba(96, 165, 250, 0.16);
      --accent-ring: rgba(96, 165, 250, 0.2);
      --shadow: 0 2px 10px rgba(0, 0, 0, 0.25);
      --shadow-hover: 0 8px 24px rgba(0, 0, 0, 0.36);
      --popover-shadow: 0 16px 36px -4px rgba(0, 0, 0, 0.54), 0 3px 10px rgba(0, 0, 0, 0.34);
    }
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--bg);
    color: var(--text);
    padding: 36px 24px;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", sans-serif;
  }
  .wrap { width: 100%; max-width: 680px; }
  .eyebrow {
    font-size: 11px;
    letter-spacing: 0.22em;
    color: var(--subtle);
    margin-bottom: 10px;
    text-transform: uppercase;
  }
  h1 { font-size: 24px; font-weight: 700; letter-spacing: -0.01em; }
  h1 span { color: var(--accent); }
  .sub { margin-top: 7px; font-size: 13px; color: var(--muted); line-height: 1.55; }

  .search-wrap {
    position: relative;
    margin: 22px 0 24px;
    z-index: 20;
  }
  .search {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 48px;
    padding: 0 10px 0 8px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 15px;
    box-shadow: var(--shadow);
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .search:focus-within,
  .search.is-open {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-ring);
  }
  .engine-btn {
    height: 34px;
    padding: 0 10px;
    border-radius: 10px;
    border: none;
    background: transparent;
    color: var(--text);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    flex-shrink: 0;
    transition: background-color 0.14s ease;
  }
  .engine-btn:hover,
  .engine-btn.is-open {
    background: var(--accent-soft);
  }
  .engine-btn .chev {
    color: var(--muted);
    display: inline-flex;
    transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .engine-btn.is-open .chev {
    transform: rotate(180deg);
  }
  .search-div {
    width: 1px;
    height: 18px;
    background: var(--border);
    flex-shrink: 0;
  }
  .search input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    padding: 0 6px;
    font-size: 14px;
    color: var(--text);
  }
  .search input::placeholder { color: var(--subtle); }
  .clear-btn {
    width: 24px;
    height: 24px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: var(--subtle);
    font-size: 15px;
    line-height: 1;
    display: none;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
  }
  .clear-btn.is-visible { display: inline-flex; }
  .clear-btn:hover { background: var(--surface-soft); color: var(--text); }
  .search kbd {
    font-size: 11px;
    color: var(--muted);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 3px 7px;
    flex-shrink: 0;
  }
  .search-error {
    display: none;
    margin-top: 8px;
    padding: 7px 12px;
    border-radius: 10px;
    font-size: 12px;
    color: #dc2626;
    background: rgba(220, 38, 38, 0.08);
    border: 1px solid rgba(220, 38, 38, 0.18);
  }
  .search-error.is-visible { display: block; }

  .brand-img {
    width: 15px;
    height: 15px;
    border-radius: 4px;
    object-fit: cover;
    display: block;
    flex-shrink: 0;
  }
  .brand-glyph {
    width: 15px;
    height: 15px;
    border-radius: 4px;
    color: #fff;
    font-size: 10px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .popover {
    position: absolute;
    top: calc(100% + 7px);
    left: 0;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    box-shadow: var(--popover-shadow);
    padding: 6px;
    display: none;
    z-index: 40;
    animation: popIn 0.13s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .popover.is-open { display: block; }
  @keyframes popIn {
    from { opacity: 0; transform: translateY(-4px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .engine-menu {
    width: 220px;
  }
  .menu-sec {
    padding: 4px 10px 3px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.03em;
    color: var(--subtle);
  }
  .menu-sep {
    height: 1px;
    background: var(--border);
    margin: 5px 8px;
  }
  .eng-opt {
    width: 100%;
    height: 34px;
    padding: 0 9px 0 7px;
    border: none;
    border-radius: 9px;
    background: transparent;
    color: var(--text);
    display: flex;
    align-items: center;
    gap: 9px;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    text-align: left;
    transition: background-color 0.12s ease, color 0.12s ease;
  }
  .eng-opt:hover { background: var(--surface-soft); }
  .eng-opt.is-selected {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }
  .logo-tile {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    background: var(--surface-soft);
    border: 1px solid var(--border);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .eng-opt.is-selected .logo-tile {
    background: var(--surface);
    border-color: var(--border-hover);
  }
  .eng-opt .chk {
    margin-left: auto;
    color: var(--accent);
    display: inline-flex;
  }

  .suggest-menu {
    width: 100%;
  }
  .sug-item {
    width: 100%;
    min-height: 38px;
    padding: 6px 10px;
    border: none;
    border-radius: 10px;
    background: transparent;
    color: var(--text);
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13.5px;
    cursor: pointer;
    text-align: left;
    transition: background-color 0.1s ease;
  }
  .sug-item:hover,
  .sug-item.is-active {
    background: var(--accent-soft);
  }
  .sug-icon {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    background: var(--surface-soft);
    color: var(--muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .sug-item.is-active .sug-icon {
    background: var(--surface);
    color: var(--accent);
  }
  .sug-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: 8px;
    overflow: hidden;
  }
  .sug-text {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sug-text strong {
    font-weight: 600;
    color: var(--accent);
  }
  .sug-sub {
    font-size: 11.5px;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex-shrink: 1;
  }
  .sug-badge {
    font-size: 10.5px;
    font-weight: 600;
    color: var(--accent);
    background: var(--accent-soft);
    padding: 2px 7px;
    border-radius: 999px;
    flex-shrink: 0;
  }

  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 11px; }
  .card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 13px 14px;
    text-decoration: none;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 13px;
    transition: transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
  }
  .card:hover {
    transform: translateY(-2px);
    background: var(--surface-hover);
    border-color: var(--border-hover);
    box-shadow: var(--shadow-hover);
  }
  .ava, .ava-img {
    width: 34px;
    height: 34px;
    border-radius: 9px;
    flex-shrink: 0;
  }
  .ava {
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 15px;
  }
  .ava-img {
    object-fit: cover;
    display: block;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1);
  }
  .meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .meta b { font-size: 13.5px; font-weight: 600; }
  .tag { font-size: 11px; color: var(--muted); }
  .go { margin-left: auto; color: var(--subtle); font-size: 14px; }
  .card:hover .go { color: var(--accent); }
  .foot { margin-top: 20px; font-size: 12px; color: var(--subtle); line-height: 1.6; }
  @media (max-width: 520px) { .grid { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<div class="wrap">
  <div class="eyebrow">DIANDIANREADING · NEW TAB</div>
  <h1>点点读书 · <span>新标签页</span></h1>
  <p class="sub">选择一个常用阅读或创作站点，或直接输入关键词与网址开始浏览。登录态仅保存在本地分区。</p>
  <div class="search-wrap" id="search-wrap">
    <div class="search" id="search-box">
      <button type="button" class="engine-btn" id="engine-btn" aria-haspopup="menu" aria-expanded="false">
        <span id="engine-icon"></span>
        <span id="engine-label">${safeEngine.shortLabel}</span>
        <span class="chev">${CHEVRON_SVG}</span>
      </button>
      <span class="search-div" aria-hidden="true"></span>
      <input id="q" autocomplete="off" spellcheck="false" placeholder="用${safeEngine.shortLabel}搜索，或输入网址…" autofocus />
      <button type="button" class="clear-btn" id="clear-btn" aria-label="清空输入">&times;</button>
      <kbd>Enter</kbd>
    </div>
    <div class="popover engine-menu" id="engine-menu" role="menu" aria-label="切换搜索引擎"></div>
    <div class="popover suggest-menu" id="suggest-menu" role="listbox" aria-label="搜索建议"></div>
    <div class="search-error" id="search-error" role="alert"></div>
  </div>
  <div class="grid">${cards}</div>
  <p class="foot">提示：在任意阅读页划词即可一键存摘录、问点点或写初稿；登录态与 Cookie 永不上传给 AI 模型。</p>
</div>
<script>
(() => {
  const SIGNAL_PREFIX = ${safeInlineJson(START_PAGE_SIGNAL_PREFIX)};
  const ENGINES = ${safeInlineJson(serializedEngines)};
  const QUICK_SITES = ${safeInlineJson(serializedQuickSites)};
  const ICONS = ${safeInlineJson(brandIcons)};
  const CHECK_ICON = ${safeInlineJson(CHECK_SVG)};
  const NON_DOMAIN_EXTS = new Set([
    'js','ts','tsx','jsx','mjs','cjs','html','htm','css','scss','less','json','yaml','yml','toml','xml',
    'txt','pdf','epub','docx','xlsx','pptx','png','jpg','jpeg','webp','gif','svg','mp3','mp4','mov',
    'zip','tar','gz','dmg','exe','pkg','deb','rpm','apk','ipa','vue','svelte','swift','kt','java','cpp',
    'hpp','rs','rb','php','sql','log','env','lock'
  ]);
  const FORBIDDEN_SCHEME_RE = /^(?:javascript|vbscript|data|blob|file|about|chrome|edge|electron|devtools|view-source|ftp|ftps|mailto|tel|ws|wss):/i;
  const ANY_SLASH_SCHEME_RE = /^[a-z][a-z0-9+.-]*:\\/\\//i;
  const HTTP_URL_RE = /^https?:\\/\\/\\S+$/i;
  const LOCALHOST_RE = /^localhost(?::(\\d{1,5}))?(?:[/?#]\\S*)?$/i;
  const IPV4_RE = /^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})(?::(\\d{1,5}))?(?:[/?#]\\S*)?$/;
  const BARE_DOMAIN_RE = /^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+([a-z]{2,24}))(?::(\\d{1,5}))?([/?#]\\S*)?$/i;

  const searchWrap = document.getElementById('search-wrap');
  const searchBox = document.getElementById('search-box');
  const engineBtn = document.getElementById('engine-btn');
  const engineIcon = document.getElementById('engine-icon');
  const engineLabel = document.getElementById('engine-label');
  const engineMenu = document.getElementById('engine-menu');
  const suggestMenu = document.getElementById('suggest-menu');
  const errorBox = document.getElementById('search-error');
  const input = document.getElementById('q');
  const clearBtn = document.getElementById('clear-btn');

  let tabNonce = '';
  let activeEngineId = ${safeInlineJson(safeEngine.id)};
  let suggestSeq = 0;
  let suggestTimer = null;
  let suggestions = [];
  let activeSuggestIndex = -1;

  function getEngine(id) {
    return ENGINES.find((e) => e.id === id) || ENGINES[0];
  }

  function buildSearchUrl(engine, query) {
    return engine.urlTemplate.replace('{q}', encodeURIComponent(query));
  }

  function validPort(portStr) {
    if (!portStr) return true;
    const n = Number(portStr);
    return Number.isInteger(n) && n >= 1 && n <= 65535;
  }

  function resolveInput(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    const engine = getEngine(activeEngineId);

    if (HTTP_URL_RE.test(trimmed)) {
      const parsed = new URL(trimmed);
      return { kind: 'url', url: parsed.toString(), engine };
    }

    if (!/\\s/.test(trimmed)) {
      const lm = LOCALHOST_RE.exec(trimmed);
      if (lm && validPort(lm[1])) {
        return { kind: 'url', url: new URL('http://' + trimmed).toString(), engine };
      }
      const im = IPV4_RE.exec(trimmed);
      if (im) {
        const octs = [im[1], im[2], im[3], im[4]].map(Number);
        if (octs.every((n) => n >= 0 && n <= 255) && validPort(im[5])) {
          return { kind: 'url', url: new URL('http://' + trimmed).toString(), engine };
        }
      }
    }

    if (FORBIDDEN_SCHEME_RE.test(trimmed) || (!/\\s/.test(trimmed) && ANY_SLASH_SCHEME_RE.test(trimmed) && !/^https?:\\/\\//i.test(trimmed))) {
      throw new Error('安全策略拒绝非 HTTP/HTTPS 协议（禁止 file://、javascript: 等本地或脚本协议）');
    }

    if (!/\\s/.test(trimmed)) {
      const dm = BARE_DOMAIN_RE.exec(trimmed);
      if (dm && validPort(dm[3])) {
        const host = dm[1].toLowerCase();
        const tld = dm[2].toLowerCase();
        const hasExtra = Boolean(dm[3] || dm[4]);
        const dots = (host.match(/\\./g) || []).length;
        if (!(dots === 1 && !hasExtra && NON_DOMAIN_EXTS.has(tld))) {
          try {
            return { kind: 'url', url: new URL('https://' + trimmed).toString(), engine };
          } catch (_) {}
        }
      }
    }

    return { kind: 'search', url: buildSearchUrl(engine, trimmed), query: trimmed, engine };
  }

  function matchLocalQuickSites(raw) {
    const q = raw.trim().toLowerCase();
    if (!q || q.length > 48 || /\\s/.test(q)) return [];
    const scored = [];
    for (const site of QUICK_SITES) {
      const dom = site.domain.toLowerCase();
      const name = site.name.toLowerCase();
      let score = 0;
      if (site.aliases.some((a) => a.toLowerCase() === q) || dom === q) score = 100;
      else if (site.aliases.some((a) => a.toLowerCase().startsWith(q)) || name.startsWith(q) || dom.startsWith(q) || dom.replace(/^www\\./, '').startsWith(q)) score = 80;
      else if (q.length >= 2 && (site.aliases.some((a) => a.toLowerCase().includes(q)) || dom.includes(q) || name.includes(q))) score = 50;
      if (score > 0) scored.push({ site, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 2).map((s) => s.site);
  }

  function buildLocalSuggestions(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    let res;
    try { res = resolveInput(trimmed); } catch (_) { return []; }
    if (!res) return [];
    const list = [];
    if (res.kind === 'url') {
      list.push({ kind: 'url', text: trimmed, subtitle: '前往网址', url: res.url, iconKey: 'globe' });
    } else {
      list.push({ kind: 'search', text: trimmed, subtitle: '使用 ' + res.engine.label + ' 搜索', url: res.url, iconKey: res.engine.id });
    }
    for (const site of matchLocalQuickSites(trimmed)) {
      if (list.some((it) => it.url === site.url)) continue;
      list.push({ kind: 'site', text: site.name, subtitle: site.domain + ' · 直达官网', url: site.url, iconKey: site.iconKey });
    }
    return list;
  }

  function showError(msg) {
    if (!msg) {
      errorBox.textContent = '';
      errorBox.classList.remove('is-visible');
      return;
    }
    errorBox.textContent = msg;
    errorBox.classList.add('is-visible');
  }

  function signalMain(payload) {
    if (!tabNonce) return;
    console.log(SIGNAL_PREFIX + tabNonce + ':' + payload);
  }

  function navigateTo(url) {
    if (!url) return;
    closeSuggestMenu();
    closeEngineMenu();
    if (tabNonce) {
      signalMain('open:' + encodeURIComponent(url));
    } else {
      location.href = url;
    }
  }

  function renderEngineButton() {
    const eng = getEngine(activeEngineId);
    engineIcon.innerHTML = ICONS[eng.id] || ICONS.bing;
    engineLabel.textContent = eng.shortLabel;
    input.placeholder = '用' + eng.shortLabel + '搜索，或输入网址…';
  }

  function renderEngineMenu() {
    engineMenu.innerHTML = '';
    const groups = [
      { key: 'general', title: '通用搜索' },
      { key: 'site', title: '站内直搜' },
    ];
    groups.forEach((grp, idx) => {
      if (idx > 0) {
        const sep = document.createElement('div');
        sep.className = 'menu-sep';
        engineMenu.appendChild(sep);
      }
      const sec = document.createElement('div');
      sec.className = 'menu-sec';
      sec.textContent = grp.title;
      engineMenu.appendChild(sec);
      for (const eng of ENGINES.filter((e) => e.group === grp.key)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'eng-opt' + (eng.id === activeEngineId ? ' is-selected' : '');
        btn.setAttribute('role', 'menuitemradio');
        btn.setAttribute('aria-checked', String(eng.id === activeEngineId));

        const tile = document.createElement('span');
        tile.className = 'logo-tile';
        tile.innerHTML = ICONS[eng.id] || '';

        const label = document.createElement('span');
        label.textContent = eng.label;

        btn.appendChild(tile);
        btn.appendChild(label);

        if (eng.id === activeEngineId) {
          const chk = document.createElement('span');
          chk.className = 'chk';
          chk.innerHTML = CHECK_ICON;
          btn.appendChild(chk);
        }

        btn.addEventListener('click', () => {
          setActiveEngine(eng.id, true);
          closeEngineMenu();
          input.focus();
          if (input.value.trim()) {
            triggerSuggestions(input.value);
          }
        });
        engineMenu.appendChild(btn);
      }
    });
  }

  function openEngineMenu() {
    closeSuggestMenu();
    renderEngineMenu();
    engineMenu.classList.add('is-open');
    engineBtn.classList.add('is-open');
    engineBtn.setAttribute('aria-expanded', 'true');
    searchBox.classList.add('is-open');
  }

  function closeEngineMenu() {
    engineMenu.classList.remove('is-open');
    engineBtn.classList.remove('is-open');
    engineBtn.setAttribute('aria-expanded', 'false');
    if (!suggestMenu.classList.contains('is-open')) {
      searchBox.classList.remove('is-open');
    }
  }

  function closeSuggestMenu() {
    suggestMenu.classList.remove('is-open');
    activeSuggestIndex = -1;
    if (!engineMenu.classList.contains('is-open')) {
      searchBox.classList.remove('is-open');
    }
  }

  function appendHighlightedText(container, fullText, query) {
    const q = query.trim();
    const idx = q ? fullText.toLowerCase().indexOf(q.toLowerCase()) : -1;
    if (idx < 0) {
      container.textContent = fullText;
      return;
    }
    if (idx > 0) container.appendChild(document.createTextNode(fullText.slice(0, idx)));
    const strong = document.createElement('strong');
    strong.textContent = fullText.slice(idx, idx + q.length);
    container.appendChild(strong);
    if (idx + q.length < fullText.length) {
      container.appendChild(document.createTextNode(fullText.slice(idx + q.length)));
    }
  }

  function renderSuggestions() {
    if (!suggestions.length) {
      closeSuggestMenu();
      return;
    }
    const rawQuery = input.value.trim();
    suggestMenu.innerHTML = '';
    suggestions.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sug-item' + (idx === activeSuggestIndex ? ' is-active' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(idx === activeSuggestIndex));

      const iconWrap = document.createElement('span');
      iconWrap.className = 'sug-icon';
      if (item.kind === 'suggest') {
        iconWrap.innerHTML = ICONS.search;
      } else {
        iconWrap.innerHTML = ICONS[item.iconKey] || (item.kind === 'url' ? ICONS.globe : ICONS.search);
      }

      const main = document.createElement('span');
      main.className = 'sug-main';

      const textEl = document.createElement('span');
      textEl.className = 'sug-text';
      if (item.kind === 'suggest') {
        appendHighlightedText(textEl, item.text, rawQuery);
      } else {
        textEl.textContent = item.text;
      }
      main.appendChild(textEl);

      if (item.subtitle) {
        const subEl = document.createElement('span');
        subEl.className = 'sug-sub';
        subEl.textContent = item.subtitle;
        main.appendChild(subEl);
      }

      btn.appendChild(iconWrap);
      btn.appendChild(main);

      if (item.kind === 'site' || item.kind === 'url') {
        const badge = document.createElement('span');
        badge.className = 'sug-badge';
        badge.textContent = item.kind === 'site' ? '直达' : '访问';
        btn.appendChild(badge);
      }

      btn.addEventListener('mouseenter', () => {
        activeSuggestIndex = idx;
        updateActiveSuggestionClass();
      });
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });
      btn.addEventListener('click', () => {
        navigateTo(item.url);
      });
      suggestMenu.appendChild(btn);
    });
    suggestMenu.classList.add('is-open');
    searchBox.classList.add('is-open');
  }

  function updateActiveSuggestionClass() {
    const nodes = suggestMenu.querySelectorAll('.sug-item');
    nodes.forEach((node, idx) => {
      node.classList.toggle('is-active', idx === activeSuggestIndex);
      node.setAttribute('aria-selected', String(idx === activeSuggestIndex));
    });
  }

  function triggerSuggestions(raw) {
    const trimmed = String(raw || '').trim();
    clearBtn.classList.toggle('is-visible', trimmed.length > 0);
    showError('');
    if (suggestTimer) {
      clearTimeout(suggestTimer);
      suggestTimer = null;
    }
    if (!trimmed) {
      suggestions = [];
      closeSuggestMenu();
      return;
    }

    suggestions = buildLocalSuggestions(trimmed);
    activeSuggestIndex = -1;
    renderSuggestions();

    const seq = ++suggestSeq;
    suggestTimer = setTimeout(() => {
      suggestTimer = null;
      if (input.value.trim() !== trimmed) return;
      signalMain('suggest:' + seq + ':' + activeEngineId + ':' + encodeURIComponent(trimmed));
    }, 100);
  }

  function setActiveEngine(nextId, notifyMain) {
    const safe = getEngine(nextId).id;
    activeEngineId = safe;
    renderEngineButton();
    if (engineMenu.classList.contains('is-open')) {
      renderEngineMenu();
    }
    if (notifyMain) {
      signalMain('engine:' + safe);
    }
  }

  function submitCurrent() {
    showError('');
    if (activeSuggestIndex >= 0 && activeSuggestIndex < suggestions.length) {
      navigateTo(suggestions[activeSuggestIndex].url);
      return;
    }
    try {
      const res = resolveInput(input.value);
      if (!res) return;
      navigateTo(res.url);
    } catch (err) {
      showError(err && err.message ? err.message : '网址格式受限');
    }
  }

  engineBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (engineMenu.classList.contains('is-open')) closeEngineMenu();
    else openEngineMenu();
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    triggerSuggestions('');
    input.focus();
  });

  input.addEventListener('input', () => {
    closeEngineMenu();
    triggerSuggestions(input.value);
  });

  input.addEventListener('focus', () => {
    if (input.value.trim() && !engineMenu.classList.contains('is-open')) {
      triggerSuggestions(input.value);
    }
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      activeSuggestIndex = (activeSuggestIndex + 1) % suggestions.length;
      updateActiveSuggestionClass();
      return;
    }
    if (e.key === 'ArrowUp' && suggestions.length > 0) {
      e.preventDefault();
      activeSuggestIndex = activeSuggestIndex <= 0 ? suggestions.length - 1 : activeSuggestIndex - 1;
      updateActiveSuggestionClass();
      return;
    }
    if (e.key === 'Escape') {
      closeEngineMenu();
      closeSuggestMenu();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      submitCurrent();
    }
  });

  document.addEventListener('click', (e) => {
    if (!searchWrap.contains(e.target)) {
      closeEngineMenu();
      closeSuggestMenu();
    }
  });

  window.__diandianInitStartPage = (nonce, engineId) => {
    tabNonce = String(nonce || '');
    if (engineId) setActiveEngine(engineId, false);
    if (input.value.trim()) triggerSuggestions(input.value);
  };

  window.__diandianSetEngine = (engineId) => {
    if (engineId) {
      setActiveEngine(engineId, false);
      if (document.activeElement === input && input.value.trim()) {
        triggerSuggestions(input.value);
      }
    }
  };

  window.__diandianOnSuggestions = (seq, items) => {
    if (seq !== suggestSeq || !Array.isArray(items)) return;
    if (!input.value.trim() || engineMenu.classList.contains('is-open')) return;
    suggestions = items;
    if (activeSuggestIndex >= suggestions.length) activeSuggestIndex = -1;
    renderSuggestions();
  };

  renderEngineButton();
})();
</script>
</body>
</html>`;

  const url = `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
  cachedStartPageUrls.set(safeEngine.id, url);
  return url;
}
