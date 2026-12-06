import { GUIDES_BY_LANG, GUIDES_INDEX_COPY } from "../guides";
import type { Lang } from "../i18n";
import { routePath } from "../routes";

export function GuideIndexPage({ lang }: { lang: Lang }) {
  const copy = GUIDES_INDEX_COPY[lang];
  const guides = GUIDES_BY_LANG[lang];
  const homePath = routePath({ kind: "home", lang });
  const comparePath = routePath({ kind: "compare", lang });

  return (
    <div className="subpage">
      <section className="subpage-hero">
        <div className="wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lang === "zh" ? "场景指南" : "Guides"}</span>
          </nav>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 className="h1 subpage-title">{copy.title}</h1>
          <p className="lede">{copy.lede}</p>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="guide-grid">
            {guides.map((guide) => {
              const href = routePath({ kind: "guide-detail", lang, slug: guide.slug });
              return (
                <article key={guide.slug} className="guide-card">
                  <div className="guide-card-meta">
                    <span className="guide-badge">{guide.badge}</span>
                    <span className="guide-time">
                      {guide.readingMinutes} {copy.minutesUnit}
                    </span>
                  </div>
                  <h2 className="h3 guide-card-title">
                    <a href={href}>{guide.title}</a>
                  </h2>
                  <p className="guide-card-desc">{guide.description}</p>
                  <a className="guide-card-link" href={href}>
                    {copy.readGuide} →
                  </a>
                </article>
              );
            })}
          </div>

          <div className="compare-callout">
            <div>
              <p className="eyebrow">{copy.compareCardEyebrow}</p>
              <h2 className="h3">{copy.compareCardTitle}</h2>
              <p className="lede">{copy.compareCardDesc}</p>
            </div>
            <a className="btn" href={comparePath}>
              {copy.compareCardCta} →
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
