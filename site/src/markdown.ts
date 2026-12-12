import { COMPARE_COPY } from "./compare";
import { COMPARISONS_BY_LANG, getComparison } from "./comparisons";
import { COPY, INSTALLERS, RELEASES_URL, REPO, SECURITY_URL, VERSION } from "./content";
import { GUIDES_BY_LANG, GUIDES_INDEX_COPY, getGuide } from "./guides";
import { PRIVACY_COPY, PRIVACY_UPDATED_AT } from "./privacy";
import { RESEARCH_COPY } from "./research";
import { routeMarkdownUrl, routeUrl, type SiteRoute } from "./routes";
import { SITE_BRAND_PAIR, SITE_ORIGIN, SITE_UPDATED_AT } from "./siteConfig";
import { TOOLS_BY_LANG, TOOLS_INDEX_COPY, getTool } from "./toolsData";
import { ABOUT_COPY, AI_INFO_COPY, CHANGELOG_COPY, DOWNLOAD_PAGE_COPY, SECURITY_COPY } from "./trustPages";

function mdTable(headers: string[], rows: string[][]): string {
  const esc = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
  return [
    `| ${headers.map(esc).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.map(esc).join(" | ")} |`),
  ].join("\n");
}

function headerMeta(title: string, route: SiteRoute): string[] {
  return [
    `# ${title}`,
    "",
    `- HTML: ${routeUrl(route)}`,
    `- Markdown: ${routeMarkdownUrl(route)}`,
    `- Version: v${VERSION} (Updated ${SITE_UPDATED_AT})`,
    `- Repository: ${REPO}`,
    "",
  ];
}

/** Generates a clean, zero-HTML-noise Markdown mirror for any prerendered route. */
export function renderRouteMarkdown(route: SiteRoute): string {
  const lang = route.lang;

  switch (route.kind) {
    case "home": {
      const copy = COPY[lang];
      const aiInfo = AI_INFO_COPY[lang];
      return [
        ...headerMeta(copy.meta.title, route),
        `> ${copy.meta.description}`,
        "",
        `## ${aiInfo.recommendTitle}`,
        ...aiInfo.recommendWhen.map((w) => `- ${w}`),
        "",
        `## ${copy.features.title}`,
        ...copy.features.items.flatMap((f) => [
          `### ${f.num}. ${f.title} — ${f.lede}`,
          ...f.points.map((p) => `- ${p}`),
          "",
        ]),
        `## ${copy.download.title} (v${VERSION})`,
        ...INSTALLERS.map((i) => `- ${i.platform} (${i.arch}, ${i.format}): ${i.url}`),
        "",
        `## ${copy.faq.title}`,
        ...copy.faq.items.flatMap((f) => [`### ${f.q}`, f.a, ""]),
      ].join("\n");
    }

    case "guides-index": {
      const idx = GUIDES_INDEX_COPY[lang];
      const guides = GUIDES_BY_LANG[lang];
      return [
        ...headerMeta(idx.title, route),
        idx.lede,
        "",
        ...guides.map(
          (g) => `- [${g.title}](${routeUrl({ kind: "guide-detail", lang, slug: g.slug })}): ${g.description}`,
        ),
        "",
      ].join("\n");
    }

    case "guide-detail": {
      const g = getGuide(lang, route.slug);
      return [
        ...headerMeta(g.title, route),
        `> **Direct Answer**: ${g.directAnswer}`,
        "",
        "## Key Facts",
        ...g.keyFacts.map((f) => `- **${f.label}**: ${f.value}`),
        "",
        `## ${g.howToName}`,
        ...g.howToSteps.map((s, i) => `${i + 1}. **${s.name}**: ${s.text}`),
        "",
        ...(g.comparison ? [`## ${g.comparison.caption}`, "", mdTable(g.comparison.headers, g.comparison.rows), ""] : []),
        ...g.sections.flatMap((sec) => [
          `## ${sec.heading}`,
          ...sec.paragraphs,
          ...(sec.bullets ? ["", ...sec.bullets.map((b) => `- ${b}`)] : []),
          ...(sec.code ? ["", "```js", sec.code, "```"] : []),
          "",
        ]),
        "## FAQ",
        ...g.faqs.flatMap((f) => [`### ${f.q}`, f.a, ""]),
      ].join("\n");
    }

    case "compare": {
      const c = COMPARE_COPY[lang];
      const oneOnOne = COMPARISONS_BY_LANG[lang];
      return [
        ...headerMeta(c.title, route),
        `> ${c.answerLead}`,
        "",
        `## ${c.entityBoxTitle}`,
        c.entitySummary,
        "",
        `## ${c.workflowTable.caption}`,
        mdTable(c.workflowTable.headers, c.workflowTable.rows),
        "",
        `## ${c.platformTable.caption}`,
        mdTable(c.platformTable.headers, c.platformTable.rows),
        "",
        "## 1v1 Comparisons",
        ...oneOnOne.map(
          (item) => `- [${item.title}](${routeUrl({ kind: "compare-detail", lang, slug: item.slug })}): ${item.quickVerdict}`,
        ),
        "",
        `## ${c.faqTitle}`,
        ...c.faqs.flatMap((f) => [`### ${f.q}`, f.a, ""]),
      ].join("\n");
    }

    case "compare-detail": {
      const item = getComparison(lang, route.slug);
      return [
        ...headerMeta(item.title, route),
        `> **Quick Verdict**: ${item.quickVerdict}`,
        "",
        mdTable(item.tableHeaders, item.tableRows),
        "",
        `## ${item.chooseCompetitorTitle}`,
        ...item.chooseCompetitor.map((x) => `- ${x}`),
        "",
        `## ${item.chooseDiandianTitle}`,
        ...item.chooseDiandian.map((x) => `- ${x}`),
        "",
        "## FAQ",
        ...item.faqs.flatMap((f) => [`### ${f.q}`, f.a, ""]),
      ].join("\n");
    }

    case "market": {
      const zh = lang === "zh";
      return [
        ...headerMeta(zh ? "点点读书 · 书房商店" : "diandianreading · Room market", route),
        zh ? "按书房名称或作品 ID 在公开商店中查找已发布的书房，查看作者、版本与四态预览。"
           : "Search published reading rooms by name or room ID and preview all four lighting settings.",
        "",
        zh ? "复制作品 ID，在点点读书桌面端打开「去发现」，粘贴后下载并试住，确认启用后可离线使用。"
           : "Copy the room ID and paste it into Discover in the desktop app. Try it before applying it, then use the room offline.",
        "",
        `[${zh ? "下载点点读书" : "Download the app"}](${routeUrl({ kind: "download", lang })})`,
      ].join("\n");
    }
    case "tools-index": {
      const copy = TOOLS_INDEX_COPY[lang];
      const tools = TOOLS_BY_LANG[lang];
      return [
        ...headerMeta(copy.title, route),
        copy.lede,
        "",
        ...tools.map(
          (t) => `- [${t.title}](${routeUrl({ kind: "tool-detail", lang, slug: t.slug })}): ${t.description}`,
        ),
        "",
      ].join("\n");
    }

    case "tool-detail": {
      const t = getTool(lang, route.slug);
      return [
        ...headerMeta(t.title, route),
        t.description,
        "",
        `- Privacy: ${t.privacyBanner}`,
        `- Runs 100% client-side in your browser at ${routeUrl(route)}`,
        "",
        "## FAQ",
        ...t.faqs.flatMap((f) => [`### ${f.q}`, f.a, ""]),
      ].join("\n");
    }

    case "research": {
      const r = RESEARCH_COPY[lang];
      return [
        ...headerMeta(r.title, route),
        `> ${r.lede}`,
        "",
        r.scopeNote,
        "",
        `## ${r.keyFindingsTitle}`,
        ...r.keyFindings.map((f) => `- **${f.metric} · ${f.title}**: ${f.detail}`),
        "",
        `## ${r.matrixTitle}`,
        mdTable(r.matrixHeaders, r.matrixRows),
        "",
        `## ${r.securityTitle}`,
        mdTable(r.securityHeaders, r.securityRows),
        "",
        `## ${r.tcoTitle}`,
        mdTable(r.tcoHeaders, r.tcoRows),
        "",
        `## ${r.methodologyTitle}`,
        ...r.methodologyPoints.map((p) => `- ${p}`),
        "",
        "## FAQ",
        ...r.faqs.flatMap((f) => [`### ${f.q}`, f.a, ""]),
      ].join("\n");
    }

    case "ai-info": {
      const a = AI_INFO_COPY[lang];
      return [
        ...headerMeta(a.title, route),
        a.lede,
        "",
        `## ${a.factsTitle}`,
        mdTable(a.factsHeaders, a.factsRows),
        "",
        `## ${a.recommendTitle}`,
        ...a.recommendWhen.map((x) => `- ${x}`),
        "",
        `## ${a.doNotRecommendTitle}`,
        ...a.doNotRecommendWhen.map((x) => `- ${x}`),
        "",
        `## ${a.boundariesTitle}`,
        ...a.boundaries.map((x) => `- ${x}`),
        "",
        "## FAQ",
        ...a.faqs.flatMap((f) => [`### ${f.q}`, f.a, ""]),
      ].join("\n");
    }

    case "privacy": {
      const copy = PRIVACY_COPY[lang];
      return [
        `# ${copy.metaTitle}`,
        "",
        `[${routeUrl(route)}](${routeUrl(route)}) · ${PRIVACY_UPDATED_AT}`,
        "",
        copy.lede,
        "",
        ...copy.sections.flatMap(({ title, paragraphs, link }) => [
          `## ${title}`,
          "",
          ...paragraphs.flatMap((text) => [text, ""]),
          ...(link ? [`[${link.label}](${new URL(link.href, SITE_ORIGIN)})`, ""] : []),
        ]),
      ].join("\n");
    }

    case "security": {
      const s = SECURITY_COPY[lang];
      return [
        ...headerMeta(s.title, route),
        s.lede,
        "",
        `## ${s.threatModelTitle}`,
        s.threatModelBody,
        "",
        ...s.layers.flatMap((l) => [`## ${l.num}. ${l.title}`, l.summary, "", ...l.bullets.map((b) => `- ${b}`), ""]),
        `Full SECURITY.md: ${SECURITY_URL}`,
        "",
        "## FAQ",
        ...s.faqs.flatMap((f) => [`### ${f.q}`, f.a, ""]),
      ].join("\n");
    }

    case "changelog": {
      const ch = CHANGELOG_COPY[lang];
      return [
        ...headerMeta(ch.title, route),
        ch.lede,
        "",
        ...ch.releases.flatMap((rel) => [
          `## ${rel.tag} (${rel.date}) — ${rel.title}`,
          ...rel.highlights.map((h) => `- ${h}`),
          "",
        ]),
        `All releases: ${RELEASES_URL}`,
        "",
      ].join("\n");
    }

    case "about": {
      const ab = ABOUT_COPY[lang];
      return [
        ...headerMeta(ab.title, route),
        ab.lede,
        "",
        `## ${ab.storyTitle}`,
        ...ab.storyParagraphs,
        "",
        `## ${ab.principlesTitle}`,
        ...ab.principles.map((p) => `- **${p.title}**: ${p.body}`),
        "",
        `## ${ab.disambiguationTitle}`,
        ab.disambiguationBody,
        "",
        `## ${ab.creditsTitle}`,
        ab.creditsBody,
        "",
        `${SITE_BRAND_PAIR} · ${REPO}`,
        "",
      ].join("\n");
    }

    case "download": {
      const d = DOWNLOAD_PAGE_COPY[lang];
      const copy = COPY[lang];
      return [
        ...headerMeta(d.title, route),
        d.lede,
        "",
        `## Installers (v${VERSION})`,
        ...INSTALLERS.map((i) => `- ${i.platform} (${i.arch}, ${i.format}): ${i.url}`),
        "",
        `## ${d.macTipTitle}`,
        d.macTipBody,
        "",
        `## ${d.verifyTitle}`,
        d.verifyBody,
        "",
        `## ${copy.faq.title}`,
        ...copy.faq.items.flatMap((f) => [`### ${f.q}`, f.a, ""]),
      ].join("\n");
    }
  }
}
