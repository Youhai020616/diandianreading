import { getGuide, type GuideSlug } from "../guides";
import type { Lang } from "../i18n";
import type { Shot } from "../media";
import { routePath } from "../routes";

function GuideShot({ shot }: { shot: Shot }) {
  return (
    <figure className="shot guide-shot" style={{ maxWidth: shot.displayWidth }}>
      <img
        src={shot.src}
        srcSet={shot.srcset}
        width={shot.w}
        height={shot.h}
        sizes={`(max-width: 720px) 100vw, ${shot.displayWidth}px`}
        alt={shot.alt}
        loading="lazy"
        decoding="async"
      />
      <figcaption className="shot-caption">{shot.alt}</figcaption>
    </figure>
  );
}

export function GuideDetailPage({ lang, slug }: { lang: Lang; slug: GuideSlug }) {
  const guide = getGuide(lang, slug);
  const homePath = routePath({ kind: "home", lang });
  const guidesPath = routePath({ kind: "guides-index", lang });
  const comparePath = routePath({ kind: "compare", lang });
  const downloadPath = `${homePath}#download`;
  const related = guide.relatedSlugs.map((s) => getGuide(lang, s));

  return (
    <article className="subpage guide-article">
      <header className="subpage-hero">
        <div className="wrap article-wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <a href={guidesPath}>{lang === "zh" ? "场景指南" : "Guides"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{guide.shortTitle}</span>
          </nav>

          <div className="guide-card-meta">
            <span className="guide-badge">{guide.badge}</span>
            <span className="guide-time">
              {guide.updatedAt} · {guide.readingMinutes} {lang === "zh" ? "分钟阅读" : "min read"}
            </span>
          </div>
          <h1 className="h1 subpage-title">{guide.title}</h1>
          <p className="lede">{guide.description}</p>

          <aside className="answer-box" aria-label={lang === "zh" ? "核心结论速览" : "Quick answer"}>
            <p className="answer-box-label">{lang === "zh" ? "一句话核心结论" : "TL;DR · Direct Answer"}</p>
            <p className="answer-box-text">{guide.directAnswer}</p>
          </aside>

          <dl className="fact-grid">
            {guide.keyFacts.map((fact) => (
              <div key={fact.label} className="fact-item">
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>

          <GuideShot shot={guide.heroShot} />
        </div>
      </header>

      <section className="section">
        <div className="wrap article-wrap">
          <h2 className="h2">{guide.howToName}</h2>
          <ol className="howto-list">
            {guide.howToSteps.map((step, index) => (
              <li key={step.name} className="howto-step">
                <span className="howto-num">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h3 className="howto-title">{step.name}</h3>
                  <p className="howto-text">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {guide.comparison && (
        <section className="section section-tinted">
          <div className="wrap article-wrap">
            <h2 className="h2">{guide.comparison.caption}</h2>
            <div className="table-scroll">
              <table className="data-table">
                <caption>{guide.comparison.caption}</caption>
                <thead>
                  <tr>
                    {guide.comparison.headers.map((header) => (
                      <th key={header} scope="col">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {guide.comparison.rows.map((row) => (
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
      )}

      <section className="section">
        <div className="wrap article-wrap article-sections">
          {guide.sections.map((sec) => (
            <div key={sec.id} id={sec.id} className="article-section">
              <h2 className="h2">{sec.heading}</h2>
              {sec.paragraphs.map((p) => (
                <p key={p} className="article-paragraph">
                  {p}
                </p>
              ))}
              {sec.bullets && (
                <ul className="points">
                  {sec.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
              {sec.code && (
                <div className="dev-code article-code">
                  <pre>
                    <code>{sec.code}</code>
                  </pre>
                </div>
              )}
              {sec.shot && <GuideShot shot={sec.shot} />}
            </div>
          ))}
        </div>
      </section>

      <section className="section section-tinted">
        <div className="wrap article-wrap">
          <div className="faq article-faq">
            <h2 className="h2">{lang === "zh" ? "本场景常见问题" : "Frequently Asked Questions"}</h2>
            {guide.faqs.map((item) => (
              <details key={item.q} open>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>

          <div className="compare-callout">
            <div>
              <p className="eyebrow">{lang === "zh" ? "免费开源 · MIT 协议" : "FREE & OPEN SOURCE · MIT"}</p>
              <h2 className="h3">{lang === "zh" ? "在你的电脑上直接体验完整工作流" : "Try the complete workflow on your desktop"}</h2>
              <p className="lede">
                {lang === "zh"
                  ? "支持 Apple Silicon / Intel Mac、Windows x64 与 Linux x64，内置运行时开箱即用。"
                  : "Native installers for macOS (Apple Silicon & Intel), Windows x64, and Linux x64."}
              </p>
            </div>
            <div className="cta-row">
              <a className="btn" href={downloadPath}>
                {lang === "zh" ? "下载桌面版" : "Download app"}
              </a>
              <a className="btn btn-ghost" href={comparePath}>
                {lang === "zh" ? "查看方案对比" : "Compare tools"}
              </a>
            </div>
          </div>

          <div className="related-block">
            <h2 className="h3">{lang === "zh" ? "继续阅读相关指南" : "Related Guides"}</h2>
            <div className="guide-grid guide-grid-compact">
              {related.map((item) => {
                const href = routePath({ kind: "guide-detail", lang, slug: item.slug });
                return (
                  <article key={item.slug} className="guide-card">
                    <span className="guide-badge">{item.badge}</span>
                    <h3 className="guide-card-title-sm">
                      <a href={href}>{item.shortTitle}</a>
                    </h3>
                    <p className="guide-card-desc">{item.description}</p>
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
