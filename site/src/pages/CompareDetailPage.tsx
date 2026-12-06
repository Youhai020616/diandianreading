import { COMPARISONS_BY_LANG, getComparison, type CompareSlug } from "../comparisons";
import { getGuide } from "../guides";
import type { Lang } from "../i18n";
import { routePath } from "../routes";

export function CompareDetailPage({ lang, slug }: { lang: Lang; slug: CompareSlug }) {
  const item = getComparison(lang, slug);
  const homePath = routePath({ kind: "home", lang });
  const compareHubPath = routePath({ kind: "compare", lang });
  const downloadPath = routePath({ kind: "download", lang });
  const otherComparisons = COMPARISONS_BY_LANG[lang].filter((c) => c.slug !== slug);
  const relatedGuides = item.relatedGuideSlugs.map((s) => getGuide(lang, s));

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap article-wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <a href={compareHubPath}>{lang === "zh" ? "方案对比" : "Compare"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{item.shortTitle}</span>
          </nav>

          <div className="guide-card-meta">
            <span className="guide-badge">VS {item.competitorName}</span>
            <span className="guide-time">{item.updatedAt}</span>
          </div>
          <h1 className="h1 subpage-title">{item.title}</h1>
          <p className="lede">{item.description}</p>

          <aside className="answer-box">
            <p className="answer-box-label">{lang === "zh" ? "快速结论（Quick Verdict）" : "Quick Verdict"}</p>
            <p className="answer-box-text">{item.quickVerdict}</p>
          </aside>
        </div>
      </header>

      <section className="section">
        <div className="wrap article-wrap">
          <h2 className="h2">
            {lang === "zh" ? `核心能力逐项对比：点点读书 vs ${item.competitorName}` : `Side-by-side: diandianreading vs ${item.competitorName}`}
          </h2>
          <div className="table-scroll">
            <table className="data-table">
              <caption>{item.title}</caption>
              <thead>
                <tr>
                  {item.tableHeaders.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {item.tableRows.map((row) => (
                  <tr key={row[0]}>
                    <th scope="row">{row[0]}</th>
                    <td className="table-highlight">{row[1]}</td>
                    <td>{row[2]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section section-tinted">
        <div className="wrap article-wrap">
          <h2 className="h2">{lang === "zh" ? "哪个更契合你的工作流？" : "Which one fits your workflow?"}</h2>
          <div className="fit-grid">
            <div className="fit-card fit-no">
              <h3 className="h3">{item.chooseCompetitorTitle}</h3>
              <ul className="points">
                {item.chooseCompetitor.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </div>
            <div className="fit-card fit-yes">
              <h3 className="h3">{item.chooseDiandianTitle}</h3>
              <ul className="points">
                {item.chooseDiandian.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="faq article-faq">
            <h2 className="h2">{lang === "zh" ? "对比常见问题" : "Frequently Asked Questions"}</h2>
            {item.faqs.map((f) => (
              <details key={f.q} open>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>

          <div className="compare-callout">
            <div>
              <p className="eyebrow">{lang === "zh" ? "免费开源 · MIT 协议" : "FREE & MIT OPEN SOURCE"}</p>
              <h2 className="h3">{lang === "zh" ? "亲自试一试点点读书桌面工作台" : "Try diandianreading on your own library"}</h2>
              <p className="lede">
                {lang === "zh"
                  ? "支持 macOS、Windows 与 Linux，所有本地阅读、划线与 Obsidian 导出功能免费离线可用。"
                  : "macOS, Windows, and Linux installers. Free offline local reading, highlighting, and lossless Obsidian export."}
              </p>
            </div>
            <div className="cta-row">
              <a className="btn" href={downloadPath}>
                {lang === "zh" ? "下载桌面版" : "Download app"}
              </a>
              <a className="btn btn-ghost" href={compareHubPath}>
                {lang === "zh" ? "返回总对比矩阵" : "All comparisons"}
              </a>
            </div>
          </div>

          <div className="related-block">
            <h2 className="h3">{lang === "zh" ? "更多 1v1 对比与实操指南" : "More 1v1 Comparisons & Guides"}</h2>
            <div className="guide-grid guide-grid-compact">
              {otherComparisons.slice(0, 3).map((other) => {
                const href = routePath({ kind: "compare-detail", lang, slug: other.slug });
                return (
                  <article key={other.slug} className="guide-card">
                    <span className="guide-badge">VS {other.competitorName}</span>
                    <h3 className="guide-card-title-sm">
                      <a href={href}>{other.shortTitle}</a>
                    </h3>
                    <p className="guide-card-desc">{other.description}</p>
                    <a className="guide-card-link" href={href}>
                      {lang === "zh" ? "查看对比 →" : "Read comparison →"}
                    </a>
                  </article>
                );
              })}
              {relatedGuides.slice(0, 3).map((g) => {
                const href = routePath({ kind: "guide-detail", lang, slug: g.slug });
                return (
                  <article key={g.slug} className="guide-card">
                    <span className="guide-badge">{g.badge}</span>
                    <h3 className="guide-card-title-sm">
                      <a href={href}>{g.shortTitle}</a>
                    </h3>
                    <p className="guide-card-desc">{g.description}</p>
                    <a className="guide-card-link" href={href}>
                      {lang === "zh" ? "阅读指南 →" : "Read guide →"}
                    </a>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}
