import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const siteDir = fileURLToPath(new URL("..", import.meta.url));
const distDir = path.join(siteDir, "dist");
const ssrDir = path.join(siteDir, ".ssr-tmp");
const templatePath = path.join(distDir, "index.html");

function findSsrEntry() {
  for (const name of ["entry-server.js", "entry-server.mjs"]) {
    const candidate = path.join(ssrDir, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`SSR entry not found in ${ssrDir}`);
}

function outputPathForRoute(routePath) {
  if (routePath === "/") return path.join(distDir, "index.html");
  const clean = routePath.replace(/^\/+|\/+$/g, "");
  return path.join(distDir, clean, "index.html");
}

function outputPathForAsset(relPath) {
  return path.join(distDir, relPath.replace(/^\/+/, ""));
}

function injectRouteIntoTemplate(template, page) {
  let html = template.replace(/<html\s+lang="[^"]*">/, `<html lang="${page.htmlLang}">`);
  if (!/<!--seo-head-->[\s\S]*?<!--\/seo-head-->/.test(html)) {
    throw new Error("Missing <!--seo-head--> marker in built dist/index.html");
  }
  html = html.replace(/<!--seo-head-->[\s\S]*?<!--\/seo-head-->/, page.headTags);
  if (!html.includes('<div id="root"></div>')) {
    throw new Error('Missing <div id="root"></div> mount point in built dist/index.html');
  }
  html = html.replace('<div id="root"></div>', `<div id="root">${page.appHtml}</div>`);
  return html;
}

async function main() {
  const template = fs.readFileSync(templatePath, "utf8");
  const entryPath = findSsrEntry();
  const serverModule = await import(pathToFileURL(entryPath).href);

  // Sync any SSR-generated asset files (if imagetools emitted any not already in dist/assets).
  const ssrAssetsDir = path.join(ssrDir, "assets");
  const distAssetsDir = path.join(distDir, "assets");
  if (fs.existsSync(ssrAssetsDir)) {
    fs.mkdirSync(distAssetsDir, { recursive: true });
    for (const file of fs.readdirSync(ssrAssetsDir)) {
      const target = path.join(distAssetsDir, file);
      if (!fs.existsSync(target)) {
        fs.copyFileSync(path.join(ssrAssetsDir, file), target);
      }
    }
  }

  // Only the static shell is shared. All account data is fetched on the client.
  const shell = fs.readFileSync(outputPathForRoute("/account/"), "utf8");
  for (const [key, route] of Object.entries(serverModule.accountPaths)) {
    const htmlFile = outputPathForRoute(route);
    fs.mkdirSync(path.dirname(htmlFile), { recursive: true });
    const title = serverModule.accountTitles[key].zh;
    fs.writeFileSync(htmlFile, shell.replace(/<title>.*?<\/title>/, `<title>${title} · 点点读书</title>`), "utf8");
  }

  const pages = serverModule.renderAllRoutes();
  for (const page of pages) {
    const htmlFile = outputPathForRoute(page.path);
    fs.mkdirSync(path.dirname(htmlFile), { recursive: true });
    fs.writeFileSync(htmlFile, injectRouteIntoTemplate(template, page), "utf8");

    const mdFile = outputPathForAsset(page.markdownPath);
    fs.mkdirSync(path.dirname(mdFile), { recursive: true });
    fs.writeFileSync(mdFile, page.markdown, "utf8");
  }

  const seoFiles = serverModule.buildStaticSeoFiles();
  fs.writeFileSync(path.join(distDir, "robots.txt"), seoFiles.robotsTxt, "utf8");
  fs.writeFileSync(path.join(distDir, "sitemap.xml"), seoFiles.sitemapXml, "utf8");
  fs.writeFileSync(path.join(distDir, "llms.txt"), seoFiles.llmsTxt, "utf8");
  fs.writeFileSync(path.join(distDir, "llms-full.txt"), seoFiles.llmsFullTxt, "utf8");
  fs.writeFileSync(path.join(distDir, "rss.xml"), seoFiles.rssZhXml, "utf8");
  fs.mkdirSync(path.join(distDir, "en"), { recursive: true });
  fs.writeFileSync(path.join(distDir, "en", "rss.xml"), seoFiles.rssEnXml, "utf8");
  fs.writeFileSync(path.join(distDir, "manifest.webmanifest"), seoFiles.manifestJson, "utf8");

  fs.rmSync(ssrDir, { recursive: true, force: true });

  console.log(
    `[prerender] Rendered ${pages.length} static HTML + ${pages.length} .md mirrors + robots.txt, sitemap.xml, llms.txt, llms-full.txt, rss.xml, en/rss.xml, manifest.webmanifest (v${seoFiles.version})`,
  );
}

main().catch((error) => {
  console.error("[prerender] Failed:", error);
  process.exit(1);
});
