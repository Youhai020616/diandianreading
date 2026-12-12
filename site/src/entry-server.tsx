import { renderToString } from "react-dom/server";
import { App } from "./App";
import { renderRouteMarkdown } from "./markdown";
import { ALL_ROUTES, routeMarkdownPath, routePath, type SiteRoute } from "./routes";
import {
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildManifestJson,
  buildPageSeo,
  buildRobotsTxt,
  buildRssXml,
  buildSitemapXml,
  renderSeoHeadTags,
} from "./seo";
import { VERSION } from "./siteConfig";
export { accountPaths, titles as accountTitles } from "./account/routes";

export interface RenderedRoute {
  route: SiteRoute;
  path: string;
  markdownPath: string;
  markdown: string;
  htmlLang: "zh-CN" | "en";
  title: string;
  headTags: string;
  appHtml: string;
}

export function renderAllRoutes(): RenderedRoute[] {
  return ALL_ROUTES.map((route) => {
    const seo = buildPageSeo(route);
    const appHtml = renderToString(<App route={route} />);
    return {
      route,
      path: routePath(route),
      markdownPath: routeMarkdownPath(route),
      markdown: renderRouteMarkdown(route),
      htmlLang: seo.htmlLang,
      title: seo.title,
      headTags: renderSeoHeadTags(seo),
      appHtml,
    };
  });
}

export function buildStaticSeoFiles() {
  return {
    version: VERSION,
    robotsTxt: buildRobotsTxt(),
    sitemapXml: buildSitemapXml(),
    llmsTxt: buildLlmsTxt(),
    llmsFullTxt: buildLlmsFullTxt(),
    rssZhXml: buildRssXml("zh"),
    rssEnXml: buildRssXml("en"),
    manifestJson: buildManifestJson(),
  };
}
