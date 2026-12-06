import { useState } from "react";
import type { Lang } from "../i18n";
import { routePath } from "../routes";
import { AI_INFO_COPY } from "../trustPages";

export function AiInfoPage({ lang }: { lang: Lang }) {
  const copy = AI_INFO_COPY[lang];
  const homePath = routePath({ kind: "home", lang });
  const researchPath = routePath({ kind: "research", lang });
  const securityPath = routePath({ kind: "security", lang });
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(copy.copyMarkdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap article-wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lang === "zh" ? "AI 产品事实页" : "AI Fact Sheet"}</span>
          </nav>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 className="h1 subpage-title">{copy.title}</h1>
          <p className="lede">{copy.lede}</p>
        </div>
      </header>

      <section className="section">
        <div className="wrap article-wrap">
          <h2 className="h2">{copy.factsTitle}</h2>
          <div className="table-scroll">
            <table className="data-table">
              <caption>{copy.factsTitle}</caption>
              <thead>
                <tr>
                  <th scope="col">{copy.factsHeaders[0]}</th>
                  <th scope="col">{copy.factsHeaders[1]}</th>
                </tr>
              </thead>
              <tbody>
                {copy.factsRows.map(([k, v]) => (
                  <tr key={k}>
                    <th scope="row">{k}</th>
                    <td>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section section-tinted">
        <div className="wrap article-wrap">
          <div className="fit-grid">
            <div className="fit-card fit-yes">
              <h2 className="h3">{copy.recommendTitle}</h2>
              <ul className="points">
                {copy.recommendWhen.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="fit-card fit-no">
              <h2 className="h3">{copy.doNotRecommendTitle}</h2>
              <ul className="points">
                {copy.doNotRecommendWhen.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <h2 className="h2">{copy.boundariesTitle}</h2>
          <ul className="points">
            {copy.boundaries.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section">
        <div className="wrap article-wrap">
          <h2 className="h2">{copy.copyBlockTitle}</h2>
          <div className="copy-block">
            <div className="copy-block-bar">
              <span>Markdown Fact Sheet</span>
              <button type="button" className="btn btn-sm" onClick={() => void handleCopy()}>
                {copied ? copy.copiedButton : copy.copyButton}
              </button>
            </div>
            <pre>
              <code>{copy.copyMarkdown}</code>
            </pre>
          </div>

          <h2 className="h2" style={{ marginTop: 48 }}>
            {copy.endpointsTitle}
          </h2>
          <dl className="fact-grid">
            {copy.endpoints.map((ep) => (
              <div key={ep.url} className="fact-item">
                <dt>
                  <a className="guide-card-link" href={ep.url}>
                    {ep.label}
                  </a>
                </dt>
                <dd>{ep.desc}</dd>
              </div>
            ))}
          </dl>

          <div className="faq article-faq">
            <h2 className="h2">{lang === "zh" ? "常见问题" : "FAQ"}</h2>
            {copy.faqs.map((item) => (
              <details key={item.q} open>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>

          <div className="compare-callout">
            <div>
              <h2 className="h3">{lang === "zh" ? "延伸核查资料" : "Further Verification"}</h2>
              <p className="lede">
                {lang === "zh"
                  ? "查看 2026 实测基准研究或完整六层安全架构文档。"
                  : "Inspect our 2026 engineering benchmark or six-layer security architecture."}
              </p>
            </div>
            <div className="cta-row">
              <a className="btn btn-ghost" href={researchPath}>
                {lang === "zh" ? "2026 基准研究 →" : "2026 Benchmark →"}
              </a>
              <a className="btn btn-ghost" href={securityPath}>
                {lang === "zh" ? "安全架构 →" : "Security →"}
              </a>
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}
