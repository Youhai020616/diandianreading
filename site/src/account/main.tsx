import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { resolveLegacyLangQuery, saveLangPreference, type Lang } from "../i18n";
import { detectClientTheme, useTheme } from "../theme";
import { Account } from "./Account";
import { api, ApiError, type Session } from "./api";
import { Loading, Problem, Resource } from "./controls";
import { NavAccount } from "./NavAccount";
import {
  accountHref, accountPage, accountSection, googleSignInFailed, intentHref, readIntent, titles,
  type AccountPage, type Intent, type Section,
} from "./routes";
import { Authorize, googleReturnLang, sessionChannel, SignIn } from "./SignIn";
import "../styles.css";
import "./account.css";

const initialPage = accountPage(location.pathname) ?? "login";
const query = new URLSearchParams(location.search);
const initialIntent = readIntent(initialPage, query);
const googleError = googleSignInFailed(initialPage, query);
const returnLang = googleReturnLang();
const initialLang = resolveLegacyLangQuery(location.search) ?? returnLang ?? "zh";
if (initialIntent && (googleError || returnLang)) {
  history.replaceState(null, "", intentHref(initialIntent, initialLang, initialPage === "login"));
}
// The private CSP excludes the public site's inline theme script.
document.documentElement.classList.toggle("dark", detectClientTheme() === "night");

function Redirect({ lang, href }: { lang: Lang; href: string }) {
  useEffect(() => location.replace(href), [href]);
  return <Loading lang={lang} />;
}

function Screen({ page, intent, lang, session, navigate }: {
  page: AccountPage;
  intent: Intent;
  lang: Lang;
  session: Session | null;
  navigate: (next: Section) => void;
}) {
  const login = intentHref(intent, lang, true);
  if (page === "login") {
    if (session) return <Redirect lang={lang} href={intentHref(intent, lang)} />;
    return (
      <Resource lang={lang} load={api.providers}>
        {(providers) => (
          <SignIn
            lang={lang}
            intent={intent}
            providers={providers}
            googleError={googleError}
          />
        )}
      </Resource>
    );
  }
  if (!session) return <Redirect lang={lang} href={login} />;
  if (intent.page === "authorize") {
    return <Authorize lang={lang} session={session} requestId={intent.request} switchUrl={login} />;
  }
  if (intent.page === "admin") {
    return <Redirect lang={lang} href="/admin/" />;
  }
  return <Account lang={lang} session={session} page={intent.page} navigate={navigate} />;
}

function AccountSite() {
  const [page, setPage] = useState<AccountPage>(initialPage);
  const intent = readIntent(page, query);
  const [lang, setLang] = useState<Lang>(initialLang);
  const [sessionState, setSessionState] = useState<
    { status: "loading" } | { status: "ready"; session: Session | null } | { status: "error"; error: unknown }
  >({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  const zh = lang === "zh";
  const { theme, choose } = useTheme();
  const night = theme === "night";
  const home = zh ? "/" : "/en/";
  const isWorkspace = page !== "login" && page !== "authorize";

  useEffect(() => {
    document.documentElement.lang = zh ? "zh-CN" : "en";
    document.title = titles[page][lang] + (zh ? " · 点点读书" : " · diandianreading");
  }, [page, lang, zh]);

  useEffect(() => {
    if (!intent) return;
    const ctrl = new AbortController();
    setSessionState({ status: "loading" });
    api
      .session(ctrl.signal)
      .then(
        (session) => {
          if (!ctrl.signal.aborted) setSessionState({ status: "ready", session });
        },
        (error) => {
          if (!ctrl.signal.aborted) setSessionState({ status: "error", error });
        },
      );
    return () => ctrl.abort();
  }, [reloadKey]);

  function navigate(next: Section) {
    if (next === page) return;
    history.pushState(null, "", accountHref(next, lang));
    setPage(next);
  }

  useEffect(() => {
    if (initialPage === "login" || initialPage === "authorize") return;
    function restoreSection() {
      const next = accountSection(location.pathname);
      if (!next) return location.reload();
      setPage(next);
      setLang(resolveLegacyLangQuery(location.search) ?? "zh");
    }
    window.addEventListener("popstate", restoreSection);
    return () => window.removeEventListener("popstate", restoreSection);
  }, []);

  const currentSession = sessionState.status === "ready" ? sessionState.session : null;
  const activeSection = accountSection(accountPathsOrCurrent(page));

  return (
    <div className={isWorkspace ? "ac-app is-workspace" : "ac-app is-auth"}>
      {isWorkspace ? (
        <header className="nav">
          <div className="wrap nav-inner">
            <a className="brand" href={home}>
              <img src="/favicon.png" alt="" width={28} height={28} />
              <span>点点读书</span>
            </a>

            <nav className="nav-links ac-top-links" aria-label={zh ? "主导航" : "Primary navigation"}>
              <a href={home}>{zh ? "首页" : "Home"}</a>
              <a href={home + "guides/"}>{zh ? "使用指南" : "Guides"}</a>
              <a href={home + "tools/"}>{zh ? "在线工具" : "Tools"}</a>
              <a href={home + "download/"}>{zh ? "下载" : "Download"}</a>
            </nav>

            <button
              className="theme-btn"
              type="button"
              aria-label={night ? (zh ? "切换白天模式" : "Day mode") : (zh ? "切换夜读模式" : "Night mode")}
              onClick={() => choose(night ? "day" : "night")}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" aria-hidden="true">
                {night ? (
                  <>
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" />
                  </>
                ) : (
                  <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
                )}
              </svg>
            </button>

            <div className="lang-switch" role="group" aria-label={zh ? "语言" : "Language"}>
              {(["zh", "en"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  lang={value === "zh" ? "zh-CN" : "en"}
                  aria-pressed={lang === value}
                  onClick={() => {
                    setLang(value);
                    saveLangPreference(value);
                    if (intent) history.replaceState(null, "", intentHref(intent, value, false));
                  }}
                >
                  {value === "zh" ? "中文" : "EN"}
                </button>
              ))}
            </div>

            {currentSession && (
              <NavAccount
                lang={lang}
                knownSession={currentSession}
                activeSection={activeSection}
                onSelectSection={navigate}
              />
            )}
          </div>
        </header>
      ) : (
        <header className="ac-minimal-bar">
          <a className="ac-minimal-brand" href={home}>
            <img src="/favicon.png" alt="" width={26} height={26} />
            <span>点点读书</span>
          </a>
          <div className="ac-minimal-controls">
            <button
              className="theme-btn"
              type="button"
              aria-label={night ? (zh ? "切换白天模式" : "Day mode") : (zh ? "切换夜读模式" : "Night mode")}
              onClick={() => choose(night ? "day" : "night")}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" aria-hidden="true">
                {night ? (
                  <>
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" />
                  </>
                ) : (
                  <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
                )}
              </svg>
            </button>
            <div className="lang-switch" role="group" aria-label={zh ? "语言" : "Language"}>
              {(["zh", "en"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  lang={value === "zh" ? "zh-CN" : "en"}
                  aria-pressed={lang === value}
                  onClick={() => {
                    setLang(value);
                    saveLangPreference(value);
                    if (intent) history.replaceState(null, "", intentHref(intent, value, page === "login"));
                  }}
                >
                  {value === "zh" ? "中文" : "EN"}
                </button>
              ))}
            </div>
          </div>
        </header>
      )}

      <main className={isWorkspace ? "wrap ac ac-wide" : "wrap ac ac-centered"}>
        {!intent ? (
          <div className="ac-solo-wrap">
            <section className="ac-solo-card">
              <div className="ac-solo-head">
                <h1 className="ac-solo-title">{titles.authorize[lang]}</h1>
              </div>
              <Problem lang={lang} context="authorize" error={new ApiError(400)} />
              <div className="ac-center-row">
                <a className="btn btn-sm btn-ghost" href={accountHref("account", lang)}>
                  {titles.account[lang]} →
                </a>
              </div>
            </section>
          </div>
        ) : sessionState.status === "loading" ? (
          <Loading lang={lang} />
        ) : sessionState.status === "error" ? (
          <div className="ac-solo-wrap">
            <section className="ac-solo-card">
              <Problem
                lang={lang}
                error={sessionState.error}
                retry={() => setReloadKey((n) => n + 1)}
              />
            </section>
          </div>
        ) : (
          <Screen
            lang={lang}
            session={sessionState.session}
            page={page}
            intent={intent}
            navigate={navigate}
          />
        )}
      </main>
    </div>
  );
}

function accountPathsOrCurrent(page: AccountPage): string {
  if (page === "account") return "/account/";
  if (page === "devices") return "/account/devices/";
  if (page === "wallet") return "/account/wallet/";
  return `/${page}/`;
}

// Re-check the cookie after browser history restoration or a session change in another tab.
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});
sessionChannel?.addEventListener("message", () => location.reload());
createRoot(document.getElementById("root")!).render(<AccountSite />);
