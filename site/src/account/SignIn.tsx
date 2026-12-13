import { useCallback, useEffect, useState } from "react";
import type { Lang } from "../i18n";
import { api, ApiError, type Providers, type Session } from "./api";
import { Problem, Resource, systems, useAction } from "./controls";
import { avatarInitial, broadcastSessionChange, displayHandle, getSessionChannel } from "./format";
import { GoogleIcon, LaptopIcon, ShieldIcon } from "./icons";
import { desktopCallback, googleAuthorization, intentHref, titles, type Intent } from "./routes";

export const sessionChannel = getSessionChannel();

function changeSession(href: string) {
  // Never persist a session, OTP or redirect in browser storage.
  broadcastSessionChange();
  location.replace(href);
}

export async function signOut(session: Session, href: string) {
  await api.logout(session.csrf);
  changeSession(href);
}

// The OAuth return path has no language parameter. Keep only the tab's language.
const googleLangKey = "diandian-google-lang";
export function googleReturnLang() {
  try {
    const lang = sessionStorage.getItem(googleLangKey);
    sessionStorage.removeItem(googleLangKey);
    if (lang === "en") return lang;
  } catch {
    // Private browsing may disable storage.
  }
}

function rememberGoogleLang(lang: Lang) {
  try {
    if (lang === "en") sessionStorage.setItem(googleLangKey, lang);
  } catch {
    // Sign-in does not depend on browser storage.
  }
}

function signInSubtitle(intent: Intent, lang: Lang, sent: boolean, googleOnly: boolean) {
  const zh = lang === "zh";
  if (sent) {
    return zh
      ? "验证码已发至你的邮箱，5 分钟内有效。"
      : "Enter the 6-digit code sent to your inbox.";
  }
  if (intent.page === "authorize") {
    return zh
      ? "完成后将确认设备信息，并返回桌面端。"
      : "You’ll confirm your desktop device right after signing in.";
  }
  if (googleOnly) {
    return zh
      ? "使用 Google 账号继续，首次登录自动创建账号。"
      : "Continue with Google. First sign-in creates your account automatically.";
  }
  return zh
    ? "首次登录将自动为你创建点点读书账号。"
    : "Your account is created automatically on first sign-in.";
}

export function SignIn({ lang, intent, providers, googleError }: {
  lang: Lang;
  intent: Intent;
  providers: Providers;
  googleError: boolean;
}) {
  const zh = lang === "zh";
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [google, setGoogle] = useState<"idle" | "opening" | "failed">(googleError ? "failed" : "idle");
  const { busy: pending, error, run, clear } = useAction();
  const busy = pending || google === "opening";
  const googleOnly = providers.google && !providers.email;
  const homeHref = zh ? "/" : "/en/";
  const privacyHref = zh ? "/privacy/" : "/en/privacy/";

  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function send() {
    setGoogle("idle");
    await api.code(email.trim());
    setCode("");
    setWait(60);
    setSent(true);
  }

  async function verify() {
    await api.verify(email.trim(), code);
    setCode("");
    changeSession(intentHref(intent, lang));
  }

  async function startGoogle() {
    setGoogle("opening");
    try {
      const response = await api.startGoogle(intentHref(intent));
      const url = googleAuthorization(response?.url);
      if (!url) throw new ApiError(502);
      rememberGoogleLang(lang);
      location.assign(url);
    } catch {
      setGoogle("failed");
    }
  }

  return (
    <div className="ac-solo-wrap">
      <section className="ac-solo-card">
        <div className="ac-solo-head">
          <div className="ac-solo-mark">
            <img src="/favicon.png" alt="" width={40} height={40} />
          </div>
          <h1 className="ac-solo-title">
            {sent
              ? (zh ? "输入邮箱验证码" : "Check your inbox")
              : intent.page === "authorize"
                ? (zh ? "登录以连接桌面端" : "Sign in for desktop")
                : (zh ? "登录点点读书" : "Sign in to diandianreading")}
          </h1>
          <p className="ac-solo-sub" role="status">
            {signInSubtitle(intent, lang, sent, googleOnly)}
          </p>
        </div>

        {!providers.email && !providers.google ? (
          <div className="ac-unavailable">
            <p role="status">
              {zh ? "暂未开放网页登录，请稍后再试。" : "Web sign-in is currently unavailable."}
            </p>
            <a className="btn btn-ghost" href={homeHref}>
              {zh ? "返回首页" : "Back to home"}
            </a>
          </div>
        ) : (
          <div className="ac-solo-body">
            {google === "failed" && (
              <div role="alert" className="ac-error">
                <span>
                  {providers.email
                    ? (zh ? "Google 登录未完成，请重试或改用邮箱。" : "Google sign-in didn’t finish. Try again or use email.")
                    : (zh ? "Google 登录未完成，请重试。" : "Google sign-in didn’t finish. Please try again.")}
                </span>
              </div>
            )}

            {providers.google && !sent && (
              <button
                type="button"
                name="google"
                className="ac-google-btn"
                disabled={busy}
                onClick={() => void run(startGoogle)}
              >
                <GoogleIcon />
                <span>
                  {google === "opening"
                    ? (zh ? "正在前往 Google…" : "Opening Google…")
                    : (zh ? "使用 Google 账号继续" : "Continue with Google")}
                </span>
              </button>
            )}

            {providers.google && providers.email && !sent && (
              <div className="ac-or">{zh ? "或" : "or"}</div>
            )}

            {providers.email && (
              <form
                method="post"
                className="ac-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!busy) void run(sent ? verify : send);
                }}
              >
                <label className="ac-field">
                  <span>{zh ? "邮箱地址" : "Email"}</span>
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    placeholder="name@example.com"
                    required
                    value={email}
                    readOnly={sent || busy}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                {sent && (
                  <>
                    <div className="ac-row">
                      <button
                        className="ac-link"
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          clear();
                          setSent(false);
                          setCode("");
                        }}
                      >
                        {zh ? "更换邮箱" : "Change email"}
                      </button>
                      <button
                        className="ac-link"
                        name="resend"
                        type="button"
                        disabled={busy || wait > 0}
                        onClick={() => void run(send)}
                      >
                        {wait
                          ? (zh ? `${wait} 秒后重发` : `Resend in ${wait}s`)
                          : (zh ? "重新发送" : "Resend code")}
                      </button>
                    </div>
                    <label className="ac-field">
                      <span>{zh ? "六位验证码" : "6-digit code"}</span>
                      <input
                        name="code"
                        autoFocus
                        autoComplete="one-time-code"
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        placeholder="000000"
                        required
                        value={code}
                        maxLength={6}
                        onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                      />
                    </label>
                  </>
                )}
                <Problem lang={lang} error={error} context="login" />
                <button className="btn ac-submit" name={sent ? "verify" : "send-code"} type="submit" disabled={busy}>
                  {busy && google !== "opening"
                    ? (zh ? "正在处理…" : "One moment…")
                    : sent
                      ? (zh ? "验证并登录" : "Verify and sign in")
                      : (zh ? "获取验证码" : "Continue with email")}
                </button>
              </form>
            )}
          </div>
        )}

        <p className="ac-solo-legal">
          {zh ? "本地书库与笔记不会上传 · " : "Local books and notes stay on your device · "}
          <a href={privacyHref} target="_blank" rel="noreferrer">
            {zh ? "隐私政策" : "Privacy"}
          </a>
        </p>
      </section>

      <a className="ac-solo-back" href={homeHref}>
        ← {zh ? "返回点点读书首页" : "Back to diandianreading"}
      </a>
    </div>
  );
}

export function Authorize({ lang, session, requestId, switchUrl }: {
  lang: Lang;
  session: Session;
  requestId: string;
  switchUrl: string;
}) {
  const zh = lang === "zh";
  const { busy, error, run } = useAction();
  const [finished, setFinished] = useState(false);

  const load = useCallback(async (signal: AbortSignal) => {
    const result = await api.authorization(requestId, signal);
    if (typeof result?.platform !== "string" || !Object.hasOwn(systems, result.platform)) throw new ApiError(400);
    return systems[result.platform];
  }, [requestId]);

  async function decide(decision: "allow" | "deny") {
    const result = await api.decide(requestId, decision, session.csrf);
    const url = desktopCallback(result?.redirectUri, decision);
    if (!url) throw new ApiError(400);
    setFinished(true);
    location.replace(url);
  }

  return (
    <div className="ac-solo-wrap">
      <section className="ac-solo-card is-wide">
        <div className="ac-solo-head">
          <div className="ac-handshake" aria-hidden="true">
            <span className="ac-handshake-node is-app">
              <img src="/favicon.png" alt="" width={28} height={28} />
            </span>
            <span className="ac-handshake-bridge">
              <i />
              <i />
              <i />
            </span>
            <span className="ac-handshake-node">
              <LaptopIcon size={20} />
            </span>
          </div>
          <h1 className="ac-solo-title">{titles.authorize[lang]}</h1>
        </div>

        <Resource lang={lang} load={load} authorize>
          {(system) => (
            <>
              <p className="ac-solo-sub">
                {zh
                  ? `允许本机的点点读书桌面端（${system}）登录以下账号？`
                  : `Allow the diandianreading desktop app (${system}) to sign in as:`}
              </p>

              <div className="ac-identity-strip">
                <div className="ac-identity-left">
                  <span className="ac-avatar-sm" aria-hidden="true">
                    {avatarInitial(session.user.email)}
                    <i className="ac-online-dot" />
                  </span>
                  <div className="ac-identity-text">
                    <strong>{displayHandle(session.user.email)}</strong>
                    <span className="ac-identity-email"><bdi>{session.user.email}</bdi></span>
                  </div>
                </div>
                <button
                  name="switch-account"
                  type="button"
                  className="ac-link"
                  disabled={busy}
                  onClick={() => void run(() => signOut(session, switchUrl))}
                >
                  {zh ? "切换账号" : "Switch"}
                </button>
              </div>

              <div className="ac-auth-summary">
                <ShieldIcon size={15} />
                <span>
                  {zh
                    ? "授权后可使用官方 AI 与书豆余额；不会上传本地书库、笔记或自带密钥。如非本人发起请点击拒绝。"
                    : "Grants access to hosted AI and beans. Local books and keys never leave your device."}
                </span>
              </div>

              <Problem lang={lang} error={error} context="authorize" />

              {finished ? (
                <div className="ac-finished" role="status">
                  <span className="ac-spinner" aria-hidden="true" />
                  <span>{zh ? "已授权，正在返回桌面端…" : "Authorized. Returning to the app…"}</span>
                </div>
              ) : (
                <div className="ac-choice">
                  <button
                    name="deny"
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => void run(() => decide("deny"))}
                  >
                    {zh ? "拒绝" : "Deny"}
                  </button>
                  <button
                    name="allow"
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => void run(() => decide("allow"))}
                  >
                    {zh ? "允许登录" : "Allow sign-in"}
                  </button>
                </div>
              )}
            </>
          )}
        </Resource>
      </section>
    </div>
  );
}
