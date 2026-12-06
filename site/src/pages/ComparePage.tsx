import { COMPARE_COPY } from "../compare";
import { COMPARISONS_BY_LANG } from "../comparisons";
import type { Lang } from "../i18n";
import { routePath } from "../routes";

export function ComparePage({ lang }: { lang: Lang }) {
  const copy = COMPARE_COPY[lang];
  const oneOnOne = COMPARISONS_BY_LANG[lang];
  const homePath = routePath({ kind: "home", lang });
  const guidesPath = routePath({ kind: "guides-index", lang });
  const researchPath = routePath({ kind: "research", lang });
  const downloadPath = routePath({ kind: "download", lang });

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lang === "zh" ? "方案对比" : "Compare"}</span>
          </nav>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 className="h1 subpage-title">{copy.title}</h1>
          <p className="lede">{copy.answerLead}</p>

          <aside className="answer-box">
            <p className="answer-box-label">{copy.entityBoxTitle}</p>
            <p className="answer-box-text">{copy.entitySummary}</p>
          </aside>
        </div>
      </header>

      <section className="section">
        <div className="wrap">
          <h2 className="h2">{lang === "zh" ? "1v1 专项深度对比" : "Head-to-Head 1v1 Comparisons"}</h2>
          <p className="lede">
            {lang === "zh"
              ? "如果你正在某一具体工具和点点读书之间做取舍，可以直接查看对应的 1v1 对比页或 2026 基准实测研究。"
              : "Evaluating diandianreading against one specific tool? Jump straight into a head-to-head breakdown or our 2026 engineering benchmark."}
          </p>
          <div className="guide-grid" style={{ marginTop: 28 }}>
            {oneOnOne.map((item) => {
              const href = routePath({ kind: "compare-detail", lang, slug: item.slug });
              return (
                <article key={item.slug} className="guide-card">
                  <span className="guide-badge">VS {item.competitorName}</span>
                  <h3 className="guide-card-title-sm">
                    <a href={href}>{item.shortTitle}</a>
                  </h3>
                  <p className="guide-card-desc">{item.description}</p>
                  <a className="guide-card-link" href={href}>
                    {lang === "zh" ? "查看 1v1 对比 →" : "Read 1v1 comparison →"}
                  </a>
                </article>
              );
            })}
            <article className="guide-card">
              <span className="guide-badge">RESEARCH 2026</span>
              <h3 className="guide-card-title-sm">
                <a href={researchPath}>
                  {lang === "zh" ? "2026 阅读到 Obsidian 实测基准研究" : "2026 Reading-to-Obsidian Benchmark"}
                </a>
              </h3>
              <p className="guide-card-desc">
                {lang === "zh"
                  ? "从防覆盖安全、加密边界、双语缓存与年度 TCO 成本全面拆解主流阅读工作流。"
                  : "Engineering comparison across overwrite safety, security boundaries, bilingual caching, and annual TCO."}
              </p>
              <a className="guide-card-link" href={researchPath}>
                {lang === "zh" ? "阅读基准研究 →" : "Read benchmark →"}
              </a>
            </article>
          </div>
        </div>
      </section>

      <section className="section section-tinted">
        <div className="wrap">
          <h2 className="h2">{copy.workflowTable.caption}</h2>
          <div className="table-scroll">
            <table className="data-table">
              <caption>{copy.workflowTable.caption}</caption>
              <thead>
                <tr>
                  {copy.workflowTable.headers.map((header) => (
                    <th key={header} scope="col">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {copy.workflowTable.rows.map((row) => (
                  <tr key={row[0]}>
                    {row.map((cell, idx) =>
                      idx === 0 ? (
                        <th key={cell} scope="row">
                          {cell}
                        </th>
                      ) : (
                        <td key={`${row[0]}-${idx}`} className={idx === 1 ? "table-highlight" : undefined}>
                          {cell}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section section-tinted">
        <div className="wrap">
          <h2 className="h2">{copy.platformTable.caption}</h2>
          <div className="table-scroll">
            <table className="data-table">
              <caption>{copy.platformTable.caption}</caption>
              <thead>
                <tr>
                  {copy.platformTable.headers.map((header) => (
                    <th key={header} scope="col">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {copy.platformTable.rows.map((row) => (
                  <tr key={row[0]}>
                    {row.map((cell, idx) =>
                      idx === 0 ? (
                        <th key={cell} scope="row">
                          {cell}
                        </th>
                      ) : (
                        <td key={`${row[0]}-${idx}`}>{cell}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <h2 className="h2">{copy.fitTitle}</h2>
          <div className="fit-grid">
            <div className="fit-card fit-yes">
              <h3 className="h3">{copy.bestForTitle}</h3>
              <ul className="points">
                {copy.bestFor.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="fit-card fit-no">
              <h3 className="h3">{copy.notForTitle}</h3>
              <ul className="points">
                {copy.notFor.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="faq article-faq">
            <h2 className="h2">{copy.faqTitle}</h2>
            {copy.faqs.map((item) => (
              <details key={item.q} open>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>

          <div className="compare-callout">
            <div>
              <h2 className="h3">{copy.ctaTitle}</h2>
              <p className="lede">{copy.ctaLede}</p>
            </div>
            <div className="cta-row">
              <a className="btn" href={downloadPath}>
                {copy.ctaPrimary}
              </a>
              <a className="btn btn-ghost" href={guidesPath}>
                {copy.ctaSecondary} →
              </a>
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}
