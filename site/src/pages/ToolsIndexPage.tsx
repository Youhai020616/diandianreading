import type { Lang } from "../i18n";
import { routePath } from "../routes";
import { TOOLS_BY_LANG, TOOLS_INDEX_COPY } from "../toolsData";

export function ToolsIndexPage({ lang }: { lang: Lang }) {
  const copy = TOOLS_INDEX_COPY[lang];
  const tools = TOOLS_BY_LANG[lang];
  const homePath = routePath({ kind: "home", lang });
  const downloadPath = routePath({ kind: "download", lang });
  const guidesPath = routePath({ kind: "guides-index", lang });

  return (
    <div className="subpage">
      <section className="subpage-hero">
        <div className="wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lang === "zh" ? "在线工具" : "Tools"}</span>
          </nav>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 className="h1 subpage-title">{copy.title}</h1>
          <p className="lede">{copy.lede}</p>
          <p className="meta">{copy.privacyNote}</p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="guide-grid">
            {tools.map((tool) => {
              const href = routePath({ kind: "tool-detail", lang, slug: tool.slug });
              return (
                <article key={tool.slug} className="guide-card">
                  <span className="guide-badge">{tool.badge}</span>
                  <h2 className="h3 guide-card-title">
                    <a href={href}>{tool.shortTitle}</a>
                  </h2>
                  <p className="guide-card-desc">{tool.description}</p>
                  <a className="guide-card-link" href={href}>
                    {copy.openTool} →
                  </a>
                </article>
              );
            })}
          </div>

          <div className="compare-callout">
            <div>
              <p className="eyebrow">{lang === "zh" ? "需要全自动批量同步与 AI 伴读？" : "WANT AUTOMATED SYNC & CROSS-BOOK AI?"}</p>
              <h2 className="h3">
                {lang === "zh"
                  ? "下载免费开源的「点点读书」桌面工作台"
                  : "Download the free, MIT open-source diandianreading desktop app"}
              </h2>
              <p className="lede">
                {lang === "zh"
                  ? "内置微信读书书架增量同步、Kindle 整库导入、本地双语 EPUB、跨书 AI 伴读与受管区块无损导出 Obsidian。"
                  : "Incremental WeRead sync, Kindle bulk import, bilingual EPUB reading, cross-book AI, and lossless Obsidian export."}
              </p>
            </div>
            <div className="cta-row">
              <a className="btn" href={downloadPath}>
                {lang === "zh" ? "下载桌面版" : "Download app"}
              </a>
              <a className="btn btn-ghost" href={guidesPath}>
                {lang === "zh" ? "查看使用指南 →" : "Browse guides →"}
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
