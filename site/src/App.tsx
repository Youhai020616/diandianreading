import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PullCordLamp } from "@app/components/ui/pull-cord-lamp";
import { accountHref } from "./account/routes";
import {
  COPY,
  INSTALLERS,
  LICENSE_URL,
  PLUGINS_URL,
  RELEASES_URL,
  REPO,
  SECURITY_URL,
  type Feature,
  type Shot,
  type SiteCopy,
} from "./content";
import { GUIDES_BY_LANG } from "./guides";
import { resolveLegacyLangQuery, saveLangPreference, type Lang } from "./i18n";
import { detectInstallerDevice, type InstallerDevice } from "./installerDevice";
import { APP_ICON, HERO_MEDIA } from "./media";
import { AiInfoPage } from "./pages/AiInfoPage";
import { CompareDetailPage } from "./pages/CompareDetailPage";
import { ComparePage } from "./pages/ComparePage";
import { GuideDetailPage } from "./pages/GuideDetailPage";
import { GuideIndexPage } from "./pages/GuideIndexPage";
import { ToolDetailPage } from "./pages/ToolDetailPage";
import { MarketPage } from "./pages/MarketPage";
import { ToolsIndexPage } from "./pages/ToolsIndexPage";
import { AboutPage, ChangelogPage, DownloadPage, PrivacyPage, ResearchPage, SecurityPage } from "./pages/TrustPages";
import { routePath, routeWithLang, type SiteRoute } from "./routes";
import { useTheme } from "./theme";

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
    </svg>
  );
}

function ThemeToggleIcon({ night }: { night: boolean }) {
  return night ? (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2" />
      <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const HERO_SIZES = "(max-width: 1120px) 100vw, 1024px";

function Screenshot({ shot }: { shot: Shot }) {
  return (
    <figure className="shot" style={{ maxWidth: shot.displayWidth }}>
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
    </figure>
  );
}

/** The night hero is only needed after a pull: fetch it once the page has loaded (or right away at night). */
function useDeferredNight(night: boolean) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (night || ready) {
      setReady(true);
      return;
    }
    let timer = 0;
    const later = () => {
      timer = window.setTimeout(() => setReady(true), 1200);
    };
    if (document.readyState === "complete") later();
    else window.addEventListener("load", later, { once: true });
    return () => {
      window.removeEventListener("load", later);
      window.clearTimeout(timer);
    };
  }, [night, ready]);
  return ready;
}

function LangSwitch({ route, label }: { route: SiteRoute; label: string }) {
  const zhHref = routePath(routeWithLang(route, "zh"));
  const enHref = routePath(routeWithLang(route, "en"));
  return (
    <div className="lang-switch" role="group" aria-label={label}>
      <a
        href={zhHref}
        hrefLang="zh-CN"
        lang="zh-CN"
        aria-current={route.lang === "zh" ? "page" : undefined}
        onClick={() => saveLangPreference("zh")}
      >
        中文
      </a>
      <a
        href={enHref}
        hrefLang="en"
        lang="en"
        aria-current={route.lang === "en" ? "page" : undefined}
        onClick={() => saveLangPreference("en")}
      >
        EN
      </a>
    </div>
  );
}

function Nav({
  copy,
  route,
  night,
  onToggleTheme,
}: {
  copy: SiteCopy["nav"];
  route: SiteRoute;
  night: boolean;
  onToggleTheme: () => void;
}) {
  const lang = route.lang;
  const homePath = routePath({ kind: "home", lang });
  const guidesPath = routePath({ kind: "guides-index", lang });
  const toolsPath = routePath({ kind: "tools-index", lang });
  const comparePath = routePath({ kind: "compare", lang });
  const downloadPath = routePath({ kind: "download", lang });
  const featuresHref = route.kind === "home" ? "#features" : `${homePath}#features`;
  const downloadHref = route.kind === "home" ? "#download" : downloadPath;
  const isGuides = route.kind === "guides-index" || route.kind === "guide-detail";
  const isTools = route.kind === "tools-index" || route.kind === "tool-detail";
  const isCompare = route.kind === "compare" || route.kind === "compare-detail";

  return (
    <header className="nav">
      <div className="wrap nav-inner">
        <a className="brand" href={route.kind === "home" ? "#top" : homePath}>
          <img src={APP_ICON} alt="" width={28} height={28} />
          <span>点点读书</span>
        </a>
        <nav className="nav-links" aria-label={lang === "zh" ? "主导航" : "Primary navigation"}>
          <a href={featuresHref}>{copy.features}</a>
          <a className="market-nav" href={routePath({ kind: "market", lang })} aria-current={route.kind === "market" ? "page" : undefined}>
            {lang === "zh" ? "书房商店" : "Rooms"}
          </a>
          <a href={guidesPath} aria-current={isGuides ? "page" : undefined}>
            {copy.guides}
          </a>
          <a href={toolsPath} aria-current={isTools ? "page" : undefined}>
            {copy.tools}
          </a>
          <a href={comparePath} aria-current={isCompare ? "page" : undefined}>
            {copy.compare}
          </a>
          <a href={REPO} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
        {route.kind !== "home" && (
          <button
            type="button"
            className="theme-btn"
            onClick={onToggleTheme}
            aria-label={night ? (lang === "zh" ? "切换白天模式" : "Switch to day mode") : lang === "zh" ? "切换夜读模式" : "Switch to night mode"}
            title={night ? (lang === "zh" ? "切换白天模式" : "Day mode") : lang === "zh" ? "切换夜读模式" : "Night mode"}
          >
            <ThemeToggleIcon night={night} />
          </button>
        )}
        <LangSwitch route={route} label={copy.langLabel} />
        <a className="nav-login" href={accountHref("login", lang)} rel="nofollow" aria-label={lang === "zh" ? "登录或进入个人中心" : "Sign in or open my account"}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <circle cx="12" cy="8" r="4" /><path d="M4 21v-1a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v1" />
          </svg>
          <span>{lang === "zh" ? "登录" : "Sign in"}</span>
        </a>
        <a className="btn btn-sm" href={downloadHref}>
          {copy.download}
        </a>
      </div>
    </header>
  );
}

function Hero({ copy, lang, night, onLamp }: { copy: SiteCopy["hero"]; lang: Lang; night: boolean; onLamp: (on: boolean) => void }) {
  const nightReady = useDeferredNight(night);
  return (
    <section className="hero" id="top">
      <div className="lamp-dock">
        <PullCordLamp
          size="fill"
          shade="dome"
          bulb="clear"
          finish="theme"
          cord={0.95}
          warmth={2650}
          sound
          on={!night}
          onChange={onLamp}
          label={night ? copy.lampOn : copy.lampOff}
        />
        <p className="hand lamp-note" aria-hidden="true">
          {night ? copy.noteNight : copy.noteDay}
        </p>
      </div>

      <div className="wrap hero-copy">
        <p className="eyebrow">{copy.eyebrow}</p>
        <h1 className={`h1 hero-title lang-${lang}`}>
          {copy.title.map((line, i) => (
            <span key={i}>
              {line.map((run) => (run.mark ? <span key={run.text} className="ink-accent">{run.text}</span> : run.text))}
            </span>
          ))}
        </h1>
        <p className="lede">{copy.lede}</p>
        <div className="cta-row">
          <a className="btn" href="#download">
            <DownloadIcon />
            {copy.download}
          </a>
          <a className="btn btn-ghost" href={REPO} target="_blank" rel="noreferrer">
            <GitHubIcon />
            {copy.source}
          </a>
        </div>
        <p className="meta">{copy.meta}</p>
      </div>

      <div className="wrap">
        <div className="hero-shot" data-night={night}>
          <img
            className="hero-day"
            src={HERO_MEDIA.day}
            srcSet={HERO_MEDIA.daySet}
            sizes={HERO_SIZES}
            width={1440}
            height={914}
            alt={copy.dayAlt}
            fetchPriority="high"
          />
          {nightReady && (
            <img
              className="hero-night"
              src={HERO_MEDIA.night}
              srcSet={HERO_MEDIA.nightSet}
              sizes={HERO_SIZES}
              width={1440}
              height={914}
              alt={copy.nightAlt}
              aria-hidden={!night}
              decoding="async"
            />
          )}
        </div>
      </div>
    </section>
  );
}

const TILTS = [-2.2, 1.6, -1.1, 2.4, -1.8, 1.2];

function Fragments({ copy }: { copy: SiteCopy["fragments"] }) {
  return (
    <section className="section fragments">
      <div className="wrap">
        <p className="eyebrow">{copy.eyebrow}</p>
        <h2 className="h2">{copy.title}</h2>
        <ul className="notes">
          {copy.notes.map((text, i) => (
            <li key={text} className="note" style={{ ["--tilt" as string]: `${TILTS[i] ?? 0}deg` }}>
              <span className="note-num">{String(i + 1).padStart(2, "0")}</span>
              {text}
            </li>
          ))}
        </ul>
        <p className="h3 fragments-answer">{copy.answer}</p>
        <ol className="flow" aria-label={copy.flowLabel}>
          {copy.flow.map((step) => (
            <li key={step}>
              <span className="flow-pill">{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function FeatureBlock({ feature, flip, lang }: { feature: Feature; flip: boolean; lang: Lang }) {
  const guideHref = feature.guideSlug ? routePath({ kind: "guide-detail", lang, slug: feature.guideSlug }) : null;
  const copy = (
    <div className="feature-copy">
      <p className="feature-num">{feature.num}</p>
      <h3 className="h3">{feature.title}</h3>
      <p className="feature-lede">{feature.lede}</p>
      <ul className="points">
        {feature.points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {guideHref && feature.guideCta && (
        <a className="feature-guide-link" href={guideHref}>
          {feature.guideCta}
        </a>
      )}
    </div>
  );
  if (feature.layout === "wide") {
    return (
      <article className="feature feature-wide" id={feature.id}>
        <div className="wrap">{copy}</div>
        <div className="wrap feature-media-wide">
          {feature.shots.map((s) => (
            <Screenshot key={s.src} shot={s} />
          ))}
        </div>
      </article>
    );
  }
  return (
    <article className={`feature feature-split ${flip ? "flip" : ""}`} id={feature.id}>
      <div className="wrap feature-grid">
        {copy}
        <div className="feature-media">
          {feature.shots.map((s) => (
            <Screenshot key={s.src} shot={s} />
          ))}
        </div>
      </div>
    </article>
  );
}

function Features({ copy, lang }: { copy: SiteCopy["features"]; lang: Lang }) {
  let splitIndex = 0;
  return (
    <section className="section features" id="features">
      <div className="wrap">
        <h2 className="h2">{copy.title}</h2>
      </div>
      {copy.items.map((f) => {
        const flip = f.layout === "split" ? splitIndex++ % 2 === 1 : false;
        return <FeatureBlock key={f.id} feature={f} flip={flip} lang={lang} />;
      })}
    </section>
  );
}

function GuidesShowcase({ copy, lang }: { copy: SiteCopy["guidesShowcase"]; lang: Lang }) {
  const guides = GUIDES_BY_LANG[lang];
  const guidesIndexHref = routePath({ kind: "guides-index", lang });
  const toolsHref = routePath({ kind: "tools-index", lang });
  const compareHref = routePath({ kind: "compare", lang });
  const researchHref = routePath({ kind: "research", lang });

  return (
    <section className="section guides-showcase" id="guides">
      <div className="wrap">
        <div className="guides-showcase-head">
          <div>
            <p className="eyebrow">{copy.eyebrow}</p>
            <h2 className="h2">{copy.title}</h2>
            <p className="lede">{copy.lede}</p>
          </div>
          <div className="cta-row">
            <a className="btn btn-ghost" href={guidesIndexHref}>
              {copy.allGuides} →
            </a>
            <a className="btn btn-ghost" href={toolsHref}>
              {lang === "zh" ? "免费离线工具 →" : "Free Web Tools →"}
            </a>
            <a className="btn btn-ghost" href={compareHref}>
              {copy.compareCta} →
            </a>
            <a className="btn btn-ghost" href={researchHref}>
              {lang === "zh" ? "2026 基准研究 →" : "2026 Research →"}
            </a>
          </div>
        </div>

        <div className="guide-grid">
          {guides.map((guide) => {
            const href = routePath({ kind: "guide-detail", lang, slug: guide.slug });
            return (
              <article key={guide.slug} className="guide-card">
                <span className="guide-badge">{guide.badge}</span>
                <h3 className="guide-card-title-sm">
                  <a href={href}>{guide.shortTitle}</a>
                </h3>
                <p className="guide-card-desc">{guide.description}</p>
                <a className="guide-card-link" href={href}>
                  {lang === "zh" ? "阅读指南 →" : "Read guide →"}
                </a>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Developers({ copy, lang }: { copy: SiteCopy["dev"]; lang: Lang }) {
  const pluginGuideHref = routePath({ kind: "guide-detail", lang, slug: "deepseek-harness-plugins" });
  return (
    <section className="section developers" id="developers">
      <div className="wrap dev-grid">
        <div className="dev-copy">
          <p className="feature-num">07</p>
          <p className="eyebrow">{copy.eyebrow}</p>
          <h2 className="h2 dev-title">{copy.title}</h2>
          <p className="lede">{copy.lede}</p>
          <p className="dev-note">
            {copy.notePrefix}{" "}
            <a href={SECURITY_URL} target="_blank" rel="noreferrer">
              SECURITY.md
            </a>
            {copy.noteSuffix}
          </p>
          <div className="cta-row">
            <a className="btn btn-ghost" href={PLUGINS_URL} target="_blank" rel="noreferrer">
              {copy.button}
            </a>
            <a className="feature-guide-link dev-guide-link" href={pluginGuideHref}>
              {copy.guideLink}
            </a>
          </div>
        </div>
        <div className="dev-code">
          <pre>
            <code>{copy.code}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}

function Download({ copy, faq }: { copy: SiteCopy["download"]; faq: SiteCopy["faq"] }) {
  const cardRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // On a direct link the browser may look for the fragment before React mounts it.
    if (typeof window !== "undefined" && window.location.hash === "#download") {
      cardRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, []);

  const [device, setDevice] = useState<InstallerDevice | null>(null);
  useEffect(() => {
    let active = true;
    void detectInstallerDevice(navigator).then((result) => {
      if (active) setDevice(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const match = INSTALLERS.find((installer) => installer.platform === device?.os && installer.cpu === device.cpu);
  const note = device && !match ? (device.os === "macOS" ? copy.chooseMac : copy.checkCPU) : null;

  return (
    <section className="section download">
      <div className="wrap download-grid">
        <div className="download-card" id="download" ref={cardRef}>
          <div className="download-heading">
            <img src={APP_ICON} alt="" width={56} height={56} />
            <div>
              <h2 className="h2">{copy.title}</h2>
              <p className="download-version">{copy.meta}</p>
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
                    {recommended && <span className="installer-recommended">{copy.recommended}</span>}
                    <DownloadIcon />
                  </a>
                  {installer.fallbackUrl && (
                    <a
                      className="installer-fallback"
                      href={installer.fallbackUrl}
                      aria-label={`${copy.fallback} · ${installer.platform} ${installer.arch}`}
                    >
                      {copy.fallback}
                    </a>
                  )}
                </div>
              );
            })}
          </div>
          {note && <p className="installer-note">{note}</p>}
          <a className="release-link" href={RELEASES_URL} target="_blank" rel="noreferrer">
            {copy.all}
            <span aria-hidden="true">↗</span>
          </a>
        </div>
        <div className="install-help">
          <dl>
            {Object.entries(copy.install).map(([platform, instruction]) => (
              <div key={platform}>
                <dt>{platform}</dt>
                <dd>{instruction}</dd>
              </div>
            ))}
          </dl>
          <p>{copy.firstLaunch}</p>
        </div>
      </div>

      <div className="wrap faq" id="faq">
        <h2 className="h2">{faq.title}</h2>
        {faq.items.map((item) => (
          <details key={item.q}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

function Footer({ copy, lang }: { copy: SiteCopy["footer"]; lang: Lang }) {
  const downloadHref = routePath({ kind: "download", lang });
  const changelogHref = routePath({ kind: "changelog", lang });
  const securityHref = routePath({ kind: "security", lang });
  const aboutHref = routePath({ kind: "about", lang });
  const guidesHref = routePath({ kind: "guides-index", lang });
  const toolsHref = routePath({ kind: "tools-index", lang });
  const compareHref = routePath({ kind: "compare", lang });
  const researchHref = routePath({ kind: "research", lang });
  const aiInfoHref = routePath({ kind: "ai-info", lang });
  const rssHref = lang === "en" ? "/en/rss.xml" : "/rss.xml";

  return (
    <footer className="footer">
      <div className="wrap footer-grid">
        <div className="footer-brand-col">
          <div className="brand">
            <img src={APP_ICON} alt="" width={24} height={24} />
            <span>{copy.tagline}</span>
          </div>
          <p className="footer-note">
            {lang === "zh"
              ? "免费开源（MIT）· 本地优先 SQLite + Markdown · 仅官方网站 diandianreading.com"
              : "Free & MIT Open Source · Local-first SQLite + Markdown · Official site diandianreading.com"}
          </p>
        </div>

        <nav className="footer-cols" aria-label={copy.linksLabel}>
          <div className="footer-col">
            <p className="footer-col-title">{lang === "zh" ? "产品" : "Product"}</p>
            <a href={downloadHref}>{lang === "zh" ? "下载桌面版" : "Download"}</a>
            <a href={routePath({ kind: "market", lang })}>{lang === "zh" ? "书房商店" : "Room market"}</a>
            <a href={accountHref("account", lang)} rel="nofollow">{lang === "zh" ? "个人中心" : "My account"}</a>
            <a href={changelogHref}>{lang === "zh" ? "更新日志" : "Changelog"}</a>
            <a href={securityHref}>{lang === "zh" ? "安全架构" : "Security"}</a>
            <a href={routePath({ kind: "privacy", lang })}>{lang === "zh" ? "隐私政策" : "Privacy policy"}</a>
            <a href={aboutHref}>{lang === "zh" ? "关于项目" : "About"}</a>
          </div>
          <div className="footer-col">
            <p className="footer-col-title">{lang === "zh" ? "指南与工具" : "Resources"}</p>
            <a href={guidesHref}>{copy.guides}</a>
            <a href={toolsHref}>{lang === "zh" ? "免费在线工具" : "Free Web Tools"}</a>
            <a href={compareHref}>{copy.compare}</a>
            <a href={researchHref}>{lang === "zh" ? "2026 基准研究" : "2026 Benchmark"}</a>
          </div>
          <div className="footer-col">
            <p className="footer-col-title">{lang === "zh" ? "AI 与开源" : "AI & Open Source"}</p>
            <a href={aiInfoHref}>{lang === "zh" ? "AI 产品事实页" : "AI Fact Sheet"}</a>
            <a href="/llms.txt">{copy.llms}</a>
            <a href="/llms-full.txt">llms-full.txt</a>
            <a href={rssHref}>RSS</a>
            <a href={REPO} target="_blank" rel="noreferrer">
              GitHub
            </a>
            <a href={LICENSE_URL} target="_blank" rel="noreferrer">
              {copy.license}
            </a>
          </div>
        </nav>
      </div>
    </footer>
  );
}

export function App({ route: requested }: { route: SiteRoute }) {
  // Every room detail reuses the locale's prerendered market shell. Hydrate that exact
  // shell first, then activate the deep link, including its language-switch targets.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const route = !hydrated && requested.kind === "market" && requested.roomId
    ? { ...requested, roomId: undefined }
    : requested;
  const { theme, choose } = useTheme();
  const night = theme === "night";
  const lang = route.lang;
  const copy = COPY[lang];

  // Redirect legacy `/?lang=en#download` links cleanly to `/en/#download`.
  useEffect(() => {
    const legacyLang = resolveLegacyLangQuery(window.location.search);
    if (legacyLang && legacyLang !== route.lang) {
      const target = `${routePath(routeWithLang(route, legacyLang))}${window.location.hash}`;
      window.location.replace(target);
    }
  }, [route]);

  return (
    <>
      <Nav copy={copy.nav} route={route} night={night} onToggleTheme={() => choose(night ? "day" : "night")} />
      <main>
        {route.kind === "home" && (
          <>
            <Hero copy={copy.hero} lang={lang} night={night} onLamp={(on) => choose(on ? "day" : "night")} />
            <Fragments copy={copy.fragments} />
            <Features copy={copy.features} lang={lang} />
            <GuidesShowcase copy={copy.guidesShowcase} lang={lang} />
            <Developers copy={copy.dev} lang={lang} />
            <Download copy={copy.download} faq={copy.faq} />
          </>
        )}
        {route.kind === "guides-index" && <GuideIndexPage lang={lang} />}
        {route.kind === "guide-detail" && <GuideDetailPage lang={lang} slug={route.slug} />}
        {route.kind === "compare" && <ComparePage lang={lang} />}
        {route.kind === "compare-detail" && <CompareDetailPage lang={lang} slug={route.slug} />}
        {route.kind === "market" && <MarketPage lang={lang} roomId={route.roomId} />}
        {route.kind === "tools-index" && <ToolsIndexPage lang={lang} />}
        {route.kind === "tool-detail" && <ToolDetailPage lang={lang} slug={route.slug} />}
        {route.kind === "research" && <ResearchPage lang={lang} />}
        {route.kind === "ai-info" && <AiInfoPage lang={lang} />}
        {route.kind === "security" && <SecurityPage lang={lang} />}
        {route.kind === "privacy" && <PrivacyPage lang={lang} />}
        {route.kind === "changelog" && <ChangelogPage lang={lang} />}
        {route.kind === "about" && <AboutPage lang={lang} />}
        {route.kind === "download" && <DownloadPage lang={lang} />}
      </main>
      <Footer copy={copy.footer} lang={lang} />
    </>
  );
}
