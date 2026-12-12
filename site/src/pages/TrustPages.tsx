import { useEffect, useState } from "react";
import { COPY, INSTALLERS, RELEASES_URL } from "../content";
import type { Lang } from "../i18n";
import { detectInstallerDevice, type InstallerDevice } from "../installerDevice";
import { APP_ICON } from "../media";
import { PRIVACY_COPY, PRIVACY_UPDATED_AT } from "../privacy";
import { RESEARCH_COPY } from "../research";
import { routePath } from "../routes";
import { ABOUT_COPY, CHANGELOG_COPY, DOWNLOAD_PAGE_COPY, SECURITY_COPY, TRUST_LINKS } from "../trustPages";

export function ResearchPage({ lang }: { lang: Lang }) {
  const copy = RESEARCH_COPY[lang];
  const homePath = routePath({ kind: "home", lang });
  const comparePath = routePath({ kind: "compare", lang });
  const aiInfoPath = routePath({ kind: "ai-info", lang });

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lang === "zh" ? "2026 基准研究" : "2026 Research"}</span>
          </nav>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 className="h1 subpage-title">{copy.title}</h1>
          <p className="lede">{copy.lede}</p>
          <p className="meta">{copy.publishedLabel}</p>
          <aside className="answer-box">
            <p className="answer-box-text">{copy.scopeNote}</p>
          </aside>
        </div>
      </header>

      <section className="section">
        <div className="wrap">
          <h2 className="h2">{copy.keyFindingsTitle}</h2>
          <div className="findings-grid">
            {copy.keyFindings.map((item) => (
              <div key={item.title} className="finding-card">
                <span className="finding-metric">{item.metric}</span>
                <h3 className="finding-title">{item.title}</h3>
                <p className="guide-card-desc">{item.detail}</p>
              </div>
            ))}
          </div>

          <h2 className="h2" style={{ marginTop: 56 }}>
            {copy.matrixTitle}
          </h2>
          <div className="table-scroll">
            <table className="data-table">
              <caption>{copy.matrixCaption}</caption>
              <thead>
                <tr>
                  {copy.matrixHeaders.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {copy.matrixRows.map((row, rIdx) => (
                  <tr key={row[0]}>
                    {row.map((cell, cIdx) =>
                      cIdx === 0 ? (
                        <th key={cell} scope="row">
                          {cell}
                        </th>
                      ) : (
                        <td key={`${row[0]}-${cIdx}`} className={rIdx === 0 ? "table-highlight" : undefined}>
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
          <h2 className="h2">{copy.securityTitle}</h2>
          <div className="table-scroll">
            <table className="data-table">
              <caption>{copy.securityTitle}</caption>
              <thead>
                <tr>
                  {copy.securityHeaders.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {copy.securityRows.map((row) => (
                  <tr key={row[0]}>
                    <th scope="row">{row[0]}</th>
                    <td>{row[1]}</td>
                    <td className="table-highlight">{row[2]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="h2" style={{ marginTop: 56 }}>
            {copy.tcoTitle}
          </h2>
          <div className="table-scroll">
            <table className="data-table">
              <caption>{copy.tcoTitle}</caption>
              <thead>
                <tr>
                  {copy.tcoHeaders.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {copy.tcoRows.map((row) => (
                  <tr key={row[0]}>
                    <th scope="row">{row[0]}</th>
                    <td>{row[1]}</td>
                    <td>{row[2]}</td>
                    <td>{row[3]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap article-wrap">
          <h2 className="h2">{copy.methodologyTitle}</h2>
          <ul className="points">
            {copy.methodologyPoints.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>

          <div className="faq article-faq" style={{ marginTop: 48 }}>
            <h2 className="h2">{lang === "zh" ? "研究常见问题" : "Research FAQ"}</h2>
            {copy.faqs.map((item) => (
              <details key={item.q} open>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>

          <div className="compare-callout">
            <div>
              <h2 className="h3">{lang === "zh" ? "查看 1v1 对比与 AI 事实档案" : "Explore 1v1 Comparisons & AI Fact Sheet"}</h2>
              <p className="lede">
                {lang === "zh"
                  ? "按具体竞品细查差异，或复制面向 AI 助手的核实产品事实卡。"
                  : "Dive into specific 1v1 tool matchups or copy our machine-readable fact sheet."}
              </p>
            </div>
            <div className="cta-row">
              <a className="btn" href={comparePath}>
                {lang === "zh" ? "方案对比矩阵" : "Compare matrix"}
              </a>
              <a className="btn btn-ghost" href={aiInfoPath}>
                {lang === "zh" ? "AI 产品事实页 →" : "AI Fact Sheet →"}
              </a>
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}

export function PrivacyPage({ lang }: { lang: Lang }) {
  const copy = PRIVACY_COPY[lang];
  const zh = lang === "zh";

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap article-wrap">
          <nav className="breadcrumb" aria-label={zh ? "面包屑导航" : "Breadcrumb"}>
            <a href={routePath({ kind: "home", lang })}>{zh ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{copy.title}</span>
          </nav>
          <h1 className="h1 subpage-title">{copy.title}</h1>
          <p className="lede">{copy.lede}</p>
          <p className="meta">{zh ? "更新于" : "Last updated"} <time dateTime={PRIVACY_UPDATED_AT}>{PRIVACY_UPDATED_AT}</time></p>
        </div>
      </header>
      <div className="section">
        <div className="wrap article-wrap article-sections">
          {copy.sections.map(({ title, paragraphs, link }) => (
            <section key={title}>
              <h2 className="h3">{title}</h2>
              {paragraphs.map((text) => <p className="article-paragraph" key={text}>{text}</p>)}
              {link && (
                <p className="article-paragraph">
                  <a className="guide-card-link" href={link.href} rel="noreferrer">{link.label} →</a>
                </p>
              )}
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}

export function SecurityPage({ lang }: { lang: Lang }) {
  const copy = SECURITY_COPY[lang];
  const homePath = routePath({ kind: "home", lang });
  const pluginGuidePath = routePath({ kind: "guide-detail", lang, slug: "deepseek-harness-plugins" });

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap article-wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lang === "zh" ? "安全架构" : "Security"}</span>
          </nav>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 className="h1 subpage-title">{copy.title}</h1>
          <p className="lede">{copy.lede}</p>
          <aside className="answer-box">
            <p className="answer-box-label">{copy.threatModelTitle}</p>
            <p className="answer-box-text">{copy.threatModelBody}</p>
          </aside>
        </div>
      </header>

      <section className="section">
        <div className="wrap article-wrap">
          <h2 className="h2">{copy.layersTitle}</h2>
          <div className="security-layers">
            {copy.layers.map((layer) => (
              <div key={layer.num} className="security-card">
                <p className="feature-num">{layer.num}</p>
                <h3 className="h3">{layer.title}</h3>
                <p className="article-paragraph">{layer.summary}</p>
                <ul className="points">
                  {layer.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-tinted">
        <div className="wrap article-wrap">
          <div className="faq article-faq">
            <h2 className="h2">{lang === "zh" ? "安全与隐私常见问题" : "Security FAQ"}</h2>
            {copy.faqs.map((item) => (
              <details key={item.q} open>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>

          <div className="compare-callout">
            <div>
              <h2 className="h3">{copy.reportTitle}</h2>
              <p className="lede">{copy.reportBody}</p>
            </div>
            <div className="cta-row">
              <a className="btn" href={TRUST_LINKS.security} target="_blank" rel="noreferrer">
                {copy.fullDocCta} ↗
              </a>
              <a className="btn btn-ghost" href={pluginGuidePath}>
                {lang === "zh" ? "Harness 插件守卫指南 →" : "Plugin guard guide →"}
              </a>
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}

export function ChangelogPage({ lang }: { lang: Lang }) {
  const copy = CHANGELOG_COPY[lang];
  const homePath = routePath({ kind: "home", lang });
  const downloadPath = routePath({ kind: "download", lang });

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap article-wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lang === "zh" ? "更新日志" : "Changelog"}</span>
          </nav>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 className="h1 subpage-title">{copy.title}</h1>
          <p className="lede">{copy.lede}</p>
          <div className="cta-row">
            <a className="btn" href={downloadPath}>
              {lang === "zh" ? "下载最新版本" : "Download latest"}
            </a>
            <a className="btn btn-ghost" href={RELEASES_URL} target="_blank" rel="noreferrer">
              {copy.allReleasesCta} ↗
            </a>
          </div>
        </div>
      </header>

      <section className="section">
        <div className="wrap article-wrap">
          <ol className="changelog-list">
            {copy.releases.map((rel) => (
              <li key={rel.tag} id={rel.tag} className="changelog-item">
                <div className="guide-card-meta">
                  <span className="guide-badge">{rel.tag}</span>
                  <time className="guide-time" dateTime={rel.date}>
                    {rel.date}
                  </time>
                </div>
                <h2 className="h3">{rel.title}</h2>
                <ul className="points">
                  {rel.highlights.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </article>
  );
}

export function AboutPage({ lang }: { lang: Lang }) {
  const copy = ABOUT_COPY[lang];
  const homePath = routePath({ kind: "home", lang });
  const aiInfoPath = routePath({ kind: "ai-info", lang });
  const securityPath = routePath({ kind: "security", lang });

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap article-wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lang === "zh" ? "关于" : "About"}</span>
          </nav>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h1 className="h1 subpage-title">{copy.title}</h1>
          <p className="lede">{copy.lede}</p>
        </div>
      </header>

      <section className="section">
        <div className="wrap article-wrap">
          <h2 className="h2">{copy.storyTitle}</h2>
          {copy.storyParagraphs.map((p) => (
            <p key={p} className="article-paragraph">
              {p}
            </p>
          ))}

          <h2 className="h2" style={{ marginTop: 48 }}>
            {copy.principlesTitle}
          </h2>
          <div className="fact-grid">
            {copy.principles.map((p) => (
              <div key={p.title} className="fact-item">
                <dt>{p.title}</dt>
                <dd>{p.body}</dd>
              </div>
            ))}
          </div>

          <aside className="answer-box">
            <p className="answer-box-label">{copy.disambiguationTitle}</p>
            <p className="answer-box-text">{copy.disambiguationBody}</p>
          </aside>

          <h2 className="h2" style={{ marginTop: 48 }}>
            {copy.creditsTitle}
          </h2>
          <p className="article-paragraph">{copy.creditsBody}</p>

          <div className="compare-callout">
            <div>
              <h2 className="h3">{copy.linksTitle}</h2>
              <p className="lede">
                {lang === "zh"
                  ? "查看开源仓库、安全策略或面向 AI 与评测的核实产品事实页。"
                  : "Browse the MIT repository, security architecture, or verified AI fact sheet."}
              </p>
            </div>
            <div className="cta-row">
              <a className="btn" href={TRUST_LINKS.repo} target="_blank" rel="noreferrer">
                GitHub ↗
              </a>
              <a className="btn btn-ghost" href={aiInfoPath}>
                {lang === "zh" ? "AI 产品事实页" : "AI Fact Sheet"}
              </a>
              <a className="btn btn-ghost" href={securityPath}>
                {lang === "zh" ? "安全架构" : "Security"}
              </a>
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}

export function DownloadPage({ lang }: { lang: Lang }) {
  const pageCopy = DOWNLOAD_PAGE_COPY[lang];
  const siteCopy = COPY[lang];
  const homePath = routePath({ kind: "home", lang });
  const changelogPath = routePath({ kind: "changelog", lang });
  const [device, setDevice] = useState<InstallerDevice | null>(null);

  useEffect(() => {
    let active = true;
    void detectInstallerDevice(navigator).then((res) => {
      if (active) setDevice(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const match = INSTALLERS.find((installer) => installer.platform === device?.os && installer.cpu === device.cpu);
  const note = device && !match ? (device.os === "macOS" ? siteCopy.download.chooseMac : siteCopy.download.checkCPU) : null;

  return (
    <article className="subpage">
      <header className="subpage-hero">
        <div className="wrap">
          <nav className="breadcrumb" aria-label={lang === "zh" ? "面包屑导航" : "Breadcrumb"}>
            <a href={homePath}>{lang === "zh" ? "首页" : "Home"}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{lang === "zh" ? "下载" : "Download"}</span>
          </nav>
          <p className="eyebrow">{pageCopy.eyebrow}</p>
          <h1 className="h1 subpage-title">{pageCopy.title}</h1>
          <p className="lede">{pageCopy.lede}</p>
        </div>
      </header>

      <section className="section">
        <div className="wrap download-grid">
          <div className="download-card">
            <div className="download-heading">
              <img src={APP_ICON} alt="" width={56} height={56} />
              <div>
                <h2 className="h2">{siteCopy.download.title}</h2>
                <p className="download-version">{siteCopy.download.meta}</p>
              </div>
            </div>
            <div className="installer-grid">
              {INSTALLERS.map((installer) => {
                const recommended = installer === match;
                const osMatch = !match && device?.cpu === "unknown" && device.os === installer.platform;
                return (
                  <div key={installer.url} className="installer-option">
                    <a
                      className="installer"
                      href={installer.url}
                      data-match={recommended ? "device" : osMatch ? "os" : undefined}
                    >
                      <span className="installer-mark" aria-hidden="true">
                        <span className="platform-logo" data-platform={installer.platform} />
                      </span>
                      <span className="installer-label">
                        <strong>{installer.platform}</strong>
                        <span>
                          {installer.arch} · {installer.format}
                        </span>
                      </span>
                      {recommended && <span className="installer-recommended">{siteCopy.download.recommended}</span>}
                    </a>
                    {installer.fallbackUrl && (
                      <a
                        className="installer-fallback"
                        href={installer.fallbackUrl}
                        aria-label={`${siteCopy.download.fallback} · ${installer.platform} ${installer.arch}`}
                      >
                        {siteCopy.download.fallback}
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
            {note && <p className="installer-note">{note}</p>}
            <a className="release-link" href={RELEASES_URL} target="_blank" rel="noreferrer">
              {siteCopy.download.all}
              <span aria-hidden="true">↗</span>
            </a>
          </div>

          <div className="install-help">
            <dl>
              {Object.entries(siteCopy.download.install).map(([platform, instruction]) => (
                <div key={platform}>
                  <dt>{platform}</dt>
                  <dd>{instruction}</dd>
                </div>
              ))}
            </dl>
            <p>{siteCopy.download.firstLaunch}</p>
            <p>
              <a className="guide-card-link" href={changelogPath}>
                {lang === "zh" ? "查看版本更新日志 →" : "View full changelog →"}
              </a>
            </p>
          </div>
        </div>
      </section>

      <section className="section section-tinted">
        <div className="wrap article-wrap">
          <aside className="answer-box">
            <p className="answer-box-label">{pageCopy.macTipTitle}</p>
            <p className="answer-box-text">{pageCopy.macTipBody}</p>
          </aside>

          <h2 className="h2" style={{ marginTop: 44 }}>
            {pageCopy.verifyTitle}
          </h2>
          <p className="article-paragraph">{pageCopy.verifyBody}</p>

          <div className="faq article-faq" style={{ marginTop: 48 }}>
            <h2 className="h2">{siteCopy.faq.title}</h2>
            {siteCopy.faq.items.map((item) => (
              <details key={item.q} open>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </article>
  );
}
