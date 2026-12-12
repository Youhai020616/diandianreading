import { COMPARE_SLUGS, type CompareSlug } from "./comparisons";
import { GUIDE_SLUGS, type GuideSlug } from "./guides";
import type { Lang } from "./i18n";
import { SITE_ORIGIN } from "./siteConfig";
import { TOOL_SLUGS, type ToolSlug } from "./toolsData";

export type SiteRoute =
  | { kind: "market"; lang: Lang; roomId?: string }
  | { kind: "home"; lang: Lang }
  | { kind: "guides-index"; lang: Lang }
  | { kind: "guide-detail"; lang: Lang; slug: GuideSlug }
  | { kind: "compare"; lang: Lang }
  | { kind: "compare-detail"; lang: Lang; slug: CompareSlug }
  | { kind: "tools-index"; lang: Lang }
  | { kind: "tool-detail"; lang: Lang; slug: ToolSlug }
  | { kind: "research"; lang: Lang }
  | { kind: "ai-info"; lang: Lang }
  | { kind: "security"; lang: Lang }
  | { kind: "privacy"; lang: Lang }
  | { kind: "changelog"; lang: Lang }
  | { kind: "about"; lang: Lang }
  | { kind: "download"; lang: Lang };

const GUIDE_SLUG_SET = new Set<string>(GUIDE_SLUGS);
const COMPARE_SLUG_SET = new Set<string>(COMPARE_SLUGS);
const TOOL_SLUG_SET = new Set<string>(TOOL_SLUGS);

export function routePath(route: SiteRoute): string {
  const prefix = route.lang === "en" ? "/en" : "";
  switch (route.kind) {
    case "market":
      return `${prefix}/market/${route.roomId ? `${encodeURIComponent(route.roomId)}/` : ""}`;
    case "home":
      return prefix ? `${prefix}/` : "/";
    case "guides-index":
      return `${prefix}/guides/`;
    case "guide-detail":
      return `${prefix}/guides/${route.slug}/`;
    case "compare":
      return `${prefix}/compare/`;
    case "compare-detail":
      return `${prefix}/compare/${route.slug}/`;
    case "tools-index":
      return `${prefix}/tools/`;
    case "tool-detail":
      return `${prefix}/tools/${route.slug}/`;
    case "research":
      return `${prefix}/research/reading-to-obsidian-2026/`;
    case "ai-info":
      return `${prefix}/ai-info/`;
    case "security":
      return `${prefix}/security/`;
    case "privacy":
      return `${prefix}/privacy/`;
    case "changelog":
      return `${prefix}/changelog/`;
    case "about":
      return `${prefix}/about/`;
    case "download":
      return `${prefix}/download/`;
  }
}

export function routeUrl(route: SiteRoute): string {
  return `${SITE_ORIGIN}${routePath(route)}`;
}

/** Companion clean Markdown mirror path for every route (linked via <link rel="alternate" type="text/markdown">). */
export function routeMarkdownPath(route: SiteRoute): string {
  const p = routePath(route);
  if (p === "/") return "/index.md";
  if (p === "/en/") return "/en/index.md";
  return `${p.replace(/\/+$/, "")}.md`;
}

export function routeMarkdownUrl(route: SiteRoute): string {
  return `${SITE_ORIGIN}${routeMarkdownPath(route)}`;
}

export function routeWithLang(route: SiteRoute, lang: Lang): SiteRoute {
  return { ...route, lang };
}

export function parseRoute(pathname: string): SiteRoute | null {
  const cleaned = pathname.replace(/\/index\.html$/i, "").replace(/\/+$/, "") || "/";
  const segments = cleaned === "/" ? [] : cleaned.slice(1).split("/");

  let lang: Lang = "zh";
  let rest = segments;
  if (segments[0] === "en") {
    lang = "en";
    rest = segments.slice(1);
  }

  if (rest.length === 0) return { kind: "home", lang };
  if (rest[0] === "market" && rest.length <= 2) {
    return { kind: "market", lang, roomId: rest[1] };
  }
  if (rest.length === 1) {
    if (rest[0] === "guides") return { kind: "guides-index", lang };
    if (rest[0] === "compare") return { kind: "compare", lang };
    if (rest[0] === "tools") return { kind: "tools-index", lang };
    if (rest[0] === "ai-info") return { kind: "ai-info", lang };
    if (rest[0] === "security") return { kind: "security", lang };
    if (rest[0] === "privacy") return { kind: "privacy", lang };
    if (rest[0] === "changelog") return { kind: "changelog", lang };
    if (rest[0] === "about") return { kind: "about", lang };
    if (rest[0] === "download") return { kind: "download", lang };
  }
  if (rest.length === 2) {
    if (rest[0] === "guides" && GUIDE_SLUG_SET.has(rest[1]!)) {
      return { kind: "guide-detail", lang, slug: rest[1] as GuideSlug };
    }
    if (rest[0] === "compare" && COMPARE_SLUG_SET.has(rest[1]!)) {
      return { kind: "compare-detail", lang, slug: rest[1] as CompareSlug };
    }
    if (rest[0] === "tools" && TOOL_SLUG_SET.has(rest[1]!)) {
      return { kind: "tool-detail", lang, slug: rest[1] as ToolSlug };
    }
    if (rest[0] === "research" && rest[1] === "reading-to-obsidian-2026") {
      return { kind: "research", lang };
    }
  }
  return null;
}

export const ALL_ROUTES: readonly SiteRoute[] = [
  { kind: "home", lang: "zh" },
  { kind: "home", lang: "en" },
  { kind: "market", lang: "zh" },
  { kind: "market", lang: "en" },
  { kind: "download", lang: "zh" },
  { kind: "download", lang: "en" },
  { kind: "guides-index", lang: "zh" },
  { kind: "guides-index", lang: "en" },
  ...GUIDE_SLUGS.flatMap((slug): SiteRoute[] => [
    { kind: "guide-detail", lang: "zh", slug },
    { kind: "guide-detail", lang: "en", slug },
  ]),
  { kind: "compare", lang: "zh" },
  { kind: "compare", lang: "en" },
  ...COMPARE_SLUGS.flatMap((slug): SiteRoute[] => [
    { kind: "compare-detail", lang: "zh", slug },
    { kind: "compare-detail", lang: "en", slug },
  ]),
  { kind: "tools-index", lang: "zh" },
  { kind: "tools-index", lang: "en" },
  ...TOOL_SLUGS.flatMap((slug): SiteRoute[] => [
    { kind: "tool-detail", lang: "zh", slug },
    { kind: "tool-detail", lang: "en", slug },
  ]),
  { kind: "research", lang: "zh" },
  { kind: "research", lang: "en" },
  { kind: "ai-info", lang: "zh" },
  { kind: "ai-info", lang: "en" },
  { kind: "security", lang: "zh" },
  { kind: "security", lang: "en" },
  { kind: "privacy", lang: "zh" },
  { kind: "privacy", lang: "en" },
  { kind: "changelog", lang: "zh" },
  { kind: "changelog", lang: "en" },
  { kind: "about", lang: "zh" },
  { kind: "about", lang: "en" },
];
