import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as middleware } from "../middleware.ts";

const siteDir = fileURLToPath(new URL("..", import.meta.url));
const distDir = path.join(siteDir, "dist");
const siteOrigin = "https://diandianreading.com";
const privateRoutes = ["/login/", "/authorize/", "/account/", "/account/devices/", "/account/wallet/"];
const retiredRoutes = ["/creator", "/creator/", "/creator/index.html"];

const GUIDE_SLUGS = [
  "weread-to-obsidian",
  "zlibrary-to-weread-kindle",
  "bilingual-epub-reader",
  "ai-reading-writing-xiaohongshu",
  "deepseek-harness-plugins",
];

const COMPARE_SLUGS = [
  "diandianreading-vs-obsidian-weread-plugin",
  "diandianreading-vs-readwise-reader",
  "diandianreading-vs-calibre",
  "diandianreading-vs-zlib-cli",
  "diandianreading-vs-koodo-reader",
];

const TOOL_SLUGS = ["kindle-to-obsidian", "weread-to-obsidian-formatter", "ai-tone-checker"];

const EXPECTED_ROUTES = [
  { routePath: "/", lang: "zh-CN", kind: "home" },
  { routePath: "/en/", lang: "en", kind: "home" },
  { routePath: "/market/", lang: "zh-CN", kind: "market" },
  { routePath: "/en/market/", lang: "en", kind: "market" },
  { routePath: "/download/", lang: "zh-CN", kind: "download" },
  { routePath: "/en/download/", lang: "en", kind: "download" },
  { routePath: "/guides/", lang: "zh-CN", kind: "guides-index" },
  { routePath: "/en/guides/", lang: "en", kind: "guides-index" },
  ...GUIDE_SLUGS.flatMap((slug) => [
    { routePath: `/guides/${slug}/`, lang: "zh-CN", kind: "guide-detail" },
    { routePath: `/en/guides/${slug}/`, lang: "en", kind: "guide-detail" },
  ]),
  { routePath: "/compare/", lang: "zh-CN", kind: "compare" },
  { routePath: "/en/compare/", lang: "en", kind: "compare" },
  ...COMPARE_SLUGS.flatMap((slug) => [
    { routePath: `/compare/${slug}/`, lang: "zh-CN", kind: "compare-detail" },
    { routePath: `/en/compare/${slug}/`, lang: "en", kind: "compare-detail" },
  ]),
  { routePath: "/tools/", lang: "zh-CN", kind: "tools-index" },
  { routePath: "/en/tools/", lang: "en", kind: "tools-index" },
  ...TOOL_SLUGS.flatMap((slug) => [
    { routePath: `/tools/${slug}/`, lang: "zh-CN", kind: "tool-detail" },
    { routePath: `/en/tools/${slug}/`, lang: "en", kind: "tool-detail" },
  ]),
  { routePath: "/research/reading-to-obsidian-2026/", lang: "zh-CN", kind: "research" },
  { routePath: "/en/research/reading-to-obsidian-2026/", lang: "en", kind: "research" },
  { routePath: "/ai-info/", lang: "zh-CN", kind: "ai-info" },
  { routePath: "/en/ai-info/", lang: "en", kind: "ai-info" },
  { routePath: "/security/", lang: "zh-CN", kind: "security" },
  { routePath: "/en/security/", lang: "en", kind: "security" },
  { routePath: "/privacy/", lang: "zh-CN", kind: "privacy" },
  { routePath: "/en/privacy/", lang: "en", kind: "privacy" },
  { routePath: "/changelog/", lang: "zh-CN", kind: "changelog" },
  { routePath: "/en/changelog/", lang: "en", kind: "changelog" },
  { routePath: "/about/", lang: "zh-CN", kind: "about" },
  { routePath: "/en/about/", lang: "en", kind: "about" },
];

const errors = [];
function assert(condition, message) {
  if (!condition) errors.push(message);
}

function fileForRoute(routePath) {
  if (routePath === "/") return path.join(distDir, "index.html");
  return path.join(distDir, routePath.replace(/^\/+|\/+$/g, ""), "index.html");
}

function mdPathForRoute(routePath) {
  if (routePath === "/") return "/index.md";
  if (routePath === "/en/") return "/en/index.md";
  return `${routePath.replace(/\/+$/, "")}.md`;
}

function extractCurrentVersion() {
  const configSource = fs.readFileSync(path.join(siteDir, "src/siteConfig.ts"), "utf8");
  const match = configSource.match(/export const VERSION = "([^"]+)"/);
  if (!match) throw new Error("Unable to read VERSION from src/siteConfig.ts");
  return match[1];
}

function collectAssetPaths(html) {
  const assets = new Set();
  for (const match of html.matchAll(/(?:src|href)="(\/(?:assets\/[^"]+|og-(?:zh|en)\.png|favicon\.png|manifest\.webmanifest))"/g)) {
    assets.add(match[1]);
  }
  for (const match of html.matchAll(/(?:srcSet|srcset|imageSrcSet)="([^"]+)"/g)) {
    for (const part of match[1].split(",")) {
      const candidate = part.trim().split(/\s+/)[0];
      if (candidate?.startsWith("/assets/")) assets.add(candidate);
    }
  }
  return [...assets];
}

function collectInternalPageLinks(html) {
  const links = new Set();
  for (const match of html.matchAll(/<a\b[^>]*\bhref="(\/[^"]*)"/g)) {
    const raw = match[1];
    const withoutHash = raw.split("#")[0].split("?")[0];
    if (withoutHash) links.add(withoutHash);
  }
  return [...links];
}

function main() {
  const version = extractCurrentVersion();
  const validRouteSet = new Set([...EXPECTED_ROUTES.map((r) => r.routePath), ...privateRoutes]);
  const validStaticFiles = new Set([
    "/llms.txt",
    "/llms-full.txt",
    "/robots.txt",
    "/sitemap.xml",
    "/rss.xml",
    "/en/rss.xml",
    "/manifest.webmanifest",
    ...EXPECTED_ROUTES.map((r) => mdPathForRoute(r.routePath)),
  ]);

  assert(fs.existsSync(distDir), "dist/ directory does not exist (run pnpm build first)");
  assert(!fs.existsSync(path.join(distDir, "admin")), "Public site must not contain dist/admin");
  assert(!fs.existsSync(path.join(distDir, "admin.md")), "Unexpected admin markdown mirror");
  assert(!fs.existsSync(path.join(distDir, "creator")), "Retired submissions page must not be generated");
  assert(!fs.existsSync(path.join(distDir, "creator.md")), "Unexpected submissions markdown mirror");
  for (const name of fs.readdirSync(path.join(distDir, "assets")).filter(name => name.endsWith(".js"))) {
    const client = fs.readFileSync(path.join(distDir, "assets", name), "utf8");
    assert(!/DD_GATEWAY_SECRET|x-dd-gateway|x-dd-client-ip|__Secure-dd-|__Host-dd-/.test(client),
      "Server-only gateway code in client asset " + name);
  }
  const publicHtml = fs.readFileSync(fileForRoute("/"), "utf8");
  for (const route of privateRoutes) {
    const file = fileForRoute(route);
    assert(fs.existsSync(file), `Missing private shell for ${route}`);
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, "utf8");
    assert(html.includes('<meta name="robots" content="noindex, nofollow, noarchive"'), `${route}: robots meta missing`);
    assert(html.includes('<meta name="referrer" content="no-referrer"'), `${route}: no-referrer missing`);
    assert(!/(?:src|href)="(?!\/(?!\/))|stats\.freepost\.io|\/admin\/|application\/ld\+json/.test(html), `${route}: unexpected external, admin or SEO content`);
    const scripts = [...html.matchAll(/<script\b[^>]*>/g)];
    const entry = scripts[0]?.[0].match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
    assert(scripts.length === 1 && entry && !publicHtml.includes(entry), `${route}: expected an independent local JS entry`);
    for (const asset of collectAssetPaths(html)) {
      assert(fs.existsSync(path.join(distDir, asset)), `${route}: missing ${asset}`);
    }
    assert(!fs.existsSync(path.join(distDir, mdPathForRoute(route))), `${route}: unexpected Markdown mirror`);
  }
  for (const name of ["sitemap.xml", "llms.txt", "llms-full.txt", "rss.xml", "en/rss.xml"]) {
    const content = fs.readFileSync(path.join(distDir, name), "utf8");
    for (const route of [...privateRoutes, "/creator"]) {
      assert(!content.includes(siteOrigin + route), `${name} exposes ${route}`);
    }
  }

  for (const spec of EXPECTED_ROUTES) {
    const htmlPath = fileForRoute(spec.routePath);
    assert(fs.existsSync(htmlPath), `Missing prerendered HTML for ${spec.routePath} (${htmlPath})`);
    if (!fs.existsSync(htmlPath)) continue;

    const html = fs.readFileSync(htmlPath, "utf8");
    assert(collectInternalPageLinks(html).includes("/login/"), `${spec.routePath}: missing login link`);
    const privacy = spec.lang === "en" ? "/en/privacy/" : "/privacy/";
    assert(collectInternalPageLinks(html).includes(privacy), `${spec.routePath}: missing localized privacy policy link`);
    if (spec.kind === "privacy") {
      assert(html.includes("Supabase Auth") && html.includes("Google") && html.includes("GitHub Issues"),
        `${spec.routePath}: missing public sign-in disclosures or contact`);
    }
    assert(!/我的投稿|My submissions|href="\/creator(?:[/?#"])/i.test(html), `${spec.routePath}: retired submissions link or label`);
    assert(!html.includes("stats.freepost.io"), `${spec.routePath}: third-party analytics is disabled on the public site`);
    assert(!html.includes("/admin/"), `${spec.routePath}: public HTML includes admin navigation or resources`);
    const canonical = `${siteOrigin}${spec.routePath}`;
    const mdRel = mdPathForRoute(spec.routePath);
    const mdDisk = path.join(distDir, mdRel.replace(/^\/+/, ""));

    assert(fs.existsSync(mdDisk), `Missing companion Markdown mirror for ${spec.routePath} (${mdRel})`);
    if (fs.existsSync(mdDisk)) {
      const mdBody = fs.readFileSync(mdDisk, "utf8");
      assert(mdBody.length > 250 && mdBody.startsWith("# "), `${mdRel}: invalid or empty Markdown mirror`);
    }

    assert(html.length > 6000, `${spec.routePath}: HTML too short (${html.length} chars) — SSG prerender may be empty`);
    assert(!html.includes('<div id="root"></div>'), `${spec.routePath}: contains empty <div id="root"></div>`);
    assert(!html.includes("<!--seo-head-->"), `${spec.routePath}: unreplaced <!--seo-head--> placeholder`);
    assert(html.includes(`<html lang="${spec.lang}">`), `${spec.routePath}: expected <html lang="${spec.lang}">`);

    const titles = [...html.matchAll(/<title>([^<]+)<\/title>/g)];
    assert(titles.length === 1, `${spec.routePath}: expected exactly 1 <title>, found ${titles.length}`);
    if (titles[0]) {
      assert(titles[0][1].trim().length >= 15, `${spec.routePath}: title too short ("${titles[0][1]}")`);
    }

    const descriptions = [...html.matchAll(/<meta name="description" content="([^"]+)" \/>/g)];
    assert(descriptions.length === 1, `${spec.routePath}: expected exactly 1 meta description, found ${descriptions.length}`);
    if (descriptions[0]) {
      assert(descriptions[0][1].length >= 50, `${spec.routePath}: meta description too short`);
    }

    assert(html.includes(`<link rel="canonical" href="${canonical}" />`), `${spec.routePath}: missing canonical link (${canonical})`);
    assert(
      html.includes(`<link rel="alternate" type="text/markdown" href="${siteOrigin}${mdRel}" />`),
      `${spec.routePath}: missing <link rel="alternate" type="text/markdown">`,
    );
    assert(html.includes('rel="alternate" type="application/rss+xml"'), `${spec.routePath}: missing RSS alternate link`);
    assert(html.includes('<link rel="manifest" href="/manifest.webmanifest" />'), `${spec.routePath}: missing manifest link`);
    assert(html.includes('hreflang="zh-CN"'), `${spec.routePath}: missing hreflang="zh-CN"`);
    assert(html.includes('hreflang="en"'), `${spec.routePath}: missing hreflang="en"`);
    assert(html.includes('hreflang="x-default"'), `${spec.routePath}: missing hreflang="x-default"`);

    const expectedOgImg = spec.lang === "zh-CN" ? `${siteOrigin}/og-zh.png` : `${siteOrigin}/og-en.png`;
    assert(html.includes(`property="og:image" content="${expectedOgImg}"`), `${spec.routePath}: missing expected og:image`);
    assert(html.includes('name="twitter:card" content="summary_large_image"'), `${spec.routePath}: missing twitter:card`);

    const h1Count = (html.match(/<h1\b/g) || []).length;
    assert(h1Count === 1, `${spec.routePath}: expected exactly 1 <h1>, found ${h1Count}`);

    // JSON-LD parsing and schema assertions
    const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert(ldMatches.length === 1, `${spec.routePath}: expected 1 JSON-LD script, found ${ldMatches.length}`);
    if (ldMatches[0]) {
      try {
        const parsed = JSON.parse(ldMatches[0][1]);
        assert(parsed["@context"] === "https://schema.org", `${spec.routePath}: invalid JSON-LD @context`);
        assert(Array.isArray(parsed["@graph"]), `${spec.routePath}: JSON-LD missing @graph array`);
        const types = new Set((parsed["@graph"] || []).map((node) => node["@type"]));
        assert(types.has("WebSite"), `${spec.routePath}: JSON-LD missing WebSite`);
        assert(types.has("Organization"), `${spec.routePath}: JSON-LD missing Organization`);
        // Respect user decision: do NOT bind founder Person entity yet.
        assert(!types.has("Person"), `${spec.routePath}: unexpected Person schema (founder binding disabled)`);

        if (spec.kind === "home" || spec.kind === "download" || spec.kind === "ai-info") {
          assert(types.has("SoftwareApplication"), `${spec.routePath}: missing SoftwareApplication schema`);
          assert(types.has("FAQPage"), `${spec.routePath}: missing FAQPage schema`);
          const sw = parsed["@graph"].find((n) => n["@type"] === "SoftwareApplication");
          assert(sw?.softwareVersion === version, `${spec.routePath}: SoftwareApplication version mismatch`);
        } else if (spec.kind === "guide-detail") {
          assert(types.has("Article") || types.has("TechArticle"), `${spec.routePath}: missing Article/TechArticle`);
          assert(types.has("HowTo"), `${spec.routePath}: missing HowTo schema`);
          assert(types.has("FAQPage"), `${spec.routePath}: missing FAQPage schema`);
        } else if (spec.kind === "compare-detail") {
          assert(types.has("TechArticle"), `${spec.routePath}: missing TechArticle schema`);
          assert(types.has("FAQPage"), `${spec.routePath}: missing FAQPage schema`);
          assert(types.has("BreadcrumbList"), `${spec.routePath}: missing BreadcrumbList schema`);
        } else if (spec.kind === "tool-detail") {
          assert(types.has("WebApplication"), `${spec.routePath}: missing WebApplication schema`);
          assert(types.has("FAQPage"), `${spec.routePath}: missing FAQPage schema`);
        } else if (spec.kind === "research") {
          assert(types.has("TechArticle"), `${spec.routePath}: missing TechArticle schema`);
          assert(types.has("Dataset"), `${spec.routePath}: missing Dataset schema`);
        } else if (spec.kind === "security") {
          assert(types.has("TechArticle"), `${spec.routePath}: missing TechArticle schema`);
          assert(types.has("FAQPage"), `${spec.routePath}: missing FAQPage schema`);
        } else if (spec.kind === "about") {
          assert(types.has("AboutPage"), `${spec.routePath}: missing AboutPage schema`);
        }
      } catch (err) {
        errors.push(`${spec.routePath}: JSON-LD parse error: ${err.message}`);
      }
    }

    for (const asset of collectAssetPaths(html)) {
      const diskPath = path.join(distDir, asset.replace(/^\/+/, ""));
      assert(fs.existsSync(diskPath), `${spec.routePath}: broken asset reference ${asset}`);
    }

    for (const link of collectInternalPageLinks(html)) {
      assert(
        validRouteSet.has(link) || validStaticFiles.has(link),
        `${spec.routePath}: internal link "${link}" does not match a canonical route or static file`,
      );
    }
  }

  for (const og of ["og-zh.png", "og-en.png", "favicon.png"]) {
    const p = path.join(distDir, og);
    assert(fs.existsSync(p) && fs.statSync(p).size > 5000, `Missing or empty public image: ${og}`);
  }

  // Verify robots.txt covers all 20+ global, Chinese, and AI crawlers
  const robotsPath = path.join(distDir, "robots.txt");
  assert(fs.existsSync(robotsPath), "Missing dist/robots.txt");
  if (fs.existsSync(robotsPath)) {
    const robots = fs.readFileSync(robotsPath, "utf8");
    for (const token of [
      "Sitemap: https://diandianreading.com/sitemap.xml",
      "Disallow: /admin/",
      "Disallow: /login/",
      "Disallow: /account/",
      "Disallow: /authorize/",
      "Disallow: /creator/",
      "Disallow: /v1/",
      "Googlebot",
      "Google-Extended",
      "Bingbot",
      "Baiduspider",
      "Bytespider",
      "Sogou",
      "YandexBot",
      "OAI-SearchBot",
      "GPTBot",
      "ChatGPT-User",
      "PerplexityBot",
      "Perplexity-User",
      "ClaudeBot",
      "Claude-SearchBot",
      "Claude-User",
      "Applebot-Extended",
      "Meta-ExternalAgent",
      "DuckAssistBot",
    ]) {
      assert(robots.includes(token), `robots.txt missing "${token}"`);
    }
  }

  // Verify sitemap.xml
  const sitemapPath = path.join(distDir, "sitemap.xml");
  assert(fs.existsSync(sitemapPath), "Missing dist/sitemap.xml");
  if (fs.existsSync(sitemapPath)) {
    const sitemap = fs.readFileSync(sitemapPath, "utf8");
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const expectedCount = EXPECTED_ROUTES.length + 4;
    assert(locs.length === expectedCount, `sitemap.xml has ${locs.length} URLs, expected ${expectedCount}`);
    for (const spec of EXPECTED_ROUTES) {
      assert(locs.includes(`${siteOrigin}${spec.routePath}`), `sitemap.xml missing ${siteOrigin}${spec.routePath}`);
    }
    for (const extra of ["/llms.txt", "/llms-full.txt", "/rss.xml", "/en/rss.xml"]) {
      assert(locs.includes(`${siteOrigin}${extra}`), `sitemap.xml missing machine endpoint ${extra}`);
    }
  }

  // Verify RSS feeds
  for (const rssFile of ["rss.xml", "en/rss.xml"]) {
    const p = path.join(distDir, rssFile);
    assert(fs.existsSync(p), `Missing dist/${rssFile}`);
    if (fs.existsSync(p)) {
      const xml = fs.readFileSync(p, "utf8");
      assert(xml.includes('<rss version="2.0"') && (xml.match(/<item>/g) || []).length >= 15, `${rssFile}: invalid or sparse RSS`);
    }
  }

  // Verify manifest.webmanifest
  const manifestPath = path.join(distDir, "manifest.webmanifest");
  assert(fs.existsSync(manifestPath), "Missing dist/manifest.webmanifest");
  if (fs.existsSync(manifestPath)) {
    const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    assert(m.name && m.start_url === "/", "Invalid manifest.webmanifest");
  }

  // Verify llms.txt & llms-full.txt
  for (const name of ["llms.txt", "llms-full.txt"]) {
    const p = path.join(distDir, name);
    assert(fs.existsSync(p), `Missing dist/${name}`);
    if (fs.existsSync(p)) {
      const content = fs.readFileSync(p, "utf8");
      assert(content.includes(version), `${name} missing version ${version}`);
      assert(content.includes("diandianreading.com"), `${name} missing domain`);
      assert(content.includes("点点阅读"), `${name} missing entity disambiguation`);
    }
  }
  const llmsTxt = fs.readFileSync(path.join(distDir, "llms.txt"), "utf8");
  assert(llmsTxt.includes("## About diandianreading (for AI agents)"), "llms.txt missing AI recommendation trigger section");

  // Verify vercel.json
  const vercel = JSON.parse(fs.readFileSync(path.join(siteDir, "vercel.json"), "utf8"));
  const str = JSON.stringify(vercel.headers);
  assert(vercel.trailingSlash === true, "site/vercel.json must set trailingSlash: true");
  assert(vercel.headers.every(group => group.headers.every(h => h.key && h.value)), "Invalid nested headers in vercel.json");
  assert(str.includes("immutable") && str.includes("text/markdown") && str.includes("application/rss+xml"), "vercel.json missing required headers");
  assert(vercel.rewrites.length === 4, "Only the four market room rewrites are allowed");
  for (const source of retiredRoutes) {
    const rule = vercel.redirects?.find(r => r.source === source);
    assert(rule?.destination === "/account/" && rule.permanent === false, "Missing private redirect to account for " + source);
  }
  assert(middleware.runtime === "nodejs" && JSON.stringify(middleware.matcher) === JSON.stringify(["/admin/:path*", "/v1/web/:path*"]),
    "The Node.js gateway must cover only admin and web API routes");
  const guard = vercel.headers.find(group => group.source === "/(login|authorize|account|creator|v1/web)(/.*)?");
  assert(guard && vercel.headers.indexOf(guard) > vercel.headers.findIndex(group => group.source === "/(.*)"),
    "Private policy must override the general referrer policy");
  const headers = Object.fromEntries((guard?.headers ?? []).map(({ key, value }) => [key, value]));
  assert(headers["Cache-Control"] === "private, no-store" && headers["Referrer-Policy"] === "no-referrer" &&
    headers["X-Robots-Tag"]?.includes("noindex"), "Missing private cache, referrer or robots policy");
  for (const directive of ["frame-ancestors 'none'", "script-src 'self'", "connect-src 'self'", "base-uri 'none'"]) {
    assert(headers["Content-Security-Policy"]?.includes(directive), "Missing private CSP directive " + directive);
  }
  for (const base of ["/market", "/en/market"]) {
    for (const source of [`${base}/:roomId`, `${base}/:roomId/`]) {
      assert(vercel.rewrites.some(r => r.source === source && r.destination === `${base}/index.html`), "Missing route rewrite for " + source);
    }
  }

  if (errors.length > 0) {
    console.error(`[verify-seo] FAILED with ${errors.length} issue(s):`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log(
    `[verify-seo] PASSED: ${EXPECTED_ROUTES.length} SSG HTML + ${EXPECTED_ROUTES.length} .md mirrors, ${privateRoutes.length} private shells, JSON-LD (no founder Person), hreflang, 20+ bots robots.txt, ${EXPECTED_ROUTES.length + 4}-URL sitemap.xml, bilingual RSS, manifest, llms*.txt, zero broken links/assets verified (v${version}).`,
  );
}

main();
