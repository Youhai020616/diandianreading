import { useCallback, useEffect, useState } from "react";
import type { Lang } from "../i18n";
import { api, ApiError, type Providers, type Session } from "./api";
import { Problem, Resource, systems, useAction } from "./controls";
import { desktopCallback, googleAuthorization, intentHref, titles, type Intent } from "./routes";

export const sessionChannel = "BroadcastChannel" in window ? new BroadcastChannel("diandian-web-session") : null;

function changeSession(href: string) {
  // Never persist a session, OTP or redirect in browser storage.
  sessionChannel?.postMessage("changed");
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

function GoogleIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5z" />
    <path fill="#34A853" d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.97-3.46.97-2.66 0-4.92-1.8-5.73-4.22H2.86v2.64A10.22 10.22 0 0 0 12 22z" />
    <path fill="#FBBC05" d="M6.27 13.72a6.14 6.14 0 0 1 0-3.44V7.64H2.86a10.22 10.22 0 0 0 0 8.72l3.41-2.64z" />
    <path fill="#EA4335" d="M12 6.06c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.76 2 12 2a10.22 10.22 0 0 0-9.14 5.64l3.41 2.64c.81-2.42 3.07-4.22 5.73-4.22z" />
  </svg>;
}

function signInCopy(intent: Intent, lang: Lang, sent: boolean) {
  const zh = lang === "zh";
  if (sent) return zh ? "验证码已发送，请尽快输入。请勿与他人分享。" : "We sent you a code. Enter it below and keep it private.";
  if (intent.page === "authorize") return zh ? "登录后，请核对账号和设备，再决定是否允许桌面端登录。"
    : "After signing in, review the account and device before authorizing desktop access.";
  const sections = { account: "account", devices: "devices", wallet: "wallet", creator: "submissions" };
  return zh ? "登录后将前往" + titles[intent.page].zh + "。" : "Sign in to view your " + sections[intent.page] + ".";
}

export function SignIn({ lang, intent, providers, googleError }: {
  lang: Lang; intent: Intent; providers: Providers; googleError: boolean;
}) {
  const zh = lang === "zh";
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [google, setGoogle] = useState<"idle" | "opening" | "failed">(googleError ? "failed" : "idle");
  const { busy: pending, error, run, clear } = useAction();
  const busy = pending || google === "opening";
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

  const heading = <>
    <p className="eyebrow">DIANDIAN READING　/　{sent ? "02" : "01"}</p>
    <h1 className="h3"><span className="ink-accent">
      {sent ? (zh ? "查看邮箱" : "Check your inbox") : (zh ? "登录点点读书" : "Sign in to diandianreading")}
    </span></h1>
  </>;
  const privacy = <a className="ac-link" href={zh ? "/privacy/" : "/en/privacy/"} target="_blank" rel="noreferrer">
    {zh ? "隐私政策" : "Privacy policy"} ↗
  </a>;
  if (!providers.email && !providers.google) return <section className="ac-paper ac-auth">
    {heading}
    <p className="ac-copy" role="status">{zh ? "暂未开放网页登录，请稍后再试。" : "Web sign-in is currently unavailable. Please try again later."}</p>
    <a className="ac-link" href={zh ? "/" : "/en/"}>{zh ? "返回首页" : "Back to home"}</a>
    {privacy}
  </section>;

  return <section className="ac-paper ac-auth">
    {heading}
    <p className="ac-copy" role="status">{signInCopy(intent, lang, sent)}</p>
    {google === "failed" && <div role="alert" className="ac-error">{providers.email
      ? (zh ? "Google 登录未完成。你也可以使用已验证的邮箱登录。" : "Google sign-in didn’t finish. You can also sign in with a verified email address.")
      : (zh ? "Google 登录未完成，请重试。" : "Google sign-in didn’t finish. Please try again.")}</div>}
    {providers.email && <form method="post" onSubmit={event => { event.preventDefault(); if (!busy) void run(sent ? verify : send); }}>
      <label>{zh ? "邮箱地址" : "Email address"}
        <input name="email" type="email" autoComplete="email" maxLength={254} placeholder="name@example.com" required
          value={email} readOnly={sent || busy} onChange={event => setEmail(event.target.value)} />
      </label>
      {sent && <>
        <div className="ac-row">
          <button className="ac-link" type="button" disabled={busy} onClick={() => {
            clear(); setSent(false); setCode("");
          }}>{zh ? "更换邮箱" : "Change email"}</button>
          <button className="ac-link" name="resend" type="button" disabled={busy || wait > 0} onClick={() => void run(send)}>
            {wait ? (zh ? wait + " 秒后可重发" : "Resend in " + wait + "s") : zh ? "重新发送" : "Resend code"}
          </button>
        </div>
        <label>{zh ? "六位验证码" : "6-digit code"}
          <input name="code" autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required
            value={code} maxLength={6} onChange={event => setCode(event.target.value.replace(/\D/g, ""))} />
        </label>
      </>}
      <Problem lang={lang} error={error} context="login" />
      <button className="btn" name={sent ? "verify" : "send-code"} type="submit" disabled={busy}>
        {busy && google !== "opening" ? (zh ? "正在处理…" : "One moment…")
          : sent ? (zh ? "验证并登录" : "Verify and sign in") : (zh ? "获取邮箱验证码" : "Send code")}
      </button>
    </form>}
    {providers.google && !sent && <>
      {providers.email && <div className="ac-or">{zh ? "或" : "or"}</div>}
      <button type="button" name="google" className="btn btn-ghost ac-google" disabled={busy} onClick={() => void run(startGoogle)}>
        <GoogleIcon />
        {google === "opening" ? (zh ? "正在前往 Google…" : "Opening Google…") : (zh ? "使用 Google 登录" : "Sign in with Google")}
      </button>
    </>}
    <p className="ac-note">{zh ? "首次登录会创建点点账号。网页登录与桌面端登录相互独立，登录不会上传本地书库和笔记。"
      : "Your first sign-in creates an account. Web and desktop sessions are separate. Signing in won’t upload your books or notes."} {privacy}</p>
  </section>;
}

export function Authorize({ lang, session, requestId, switchUrl }: {
  lang: Lang; session: Session; requestId: string; switchUrl: string;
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

  return <section className="ac-paper ac-auth">
    <p className="eyebrow">DIANDIAN READING　/　DESKTOP</p>
    <h1 className="h3"><span className="ink-accent">{titles.authorize[lang]}</span></h1>
    <Resource lang={lang} load={load} authorize>{system => <>
      <dl className="ac-details">
        <div><dt>{zh ? "当前账号" : "Account"}</dt><dd><bdi>{session.user.email}</bdi></dd></div>
        <div><dt>{zh ? "登录设备" : "Device"}</dt><dd>{zh ? "点点读书桌面端" : "diandianreading"} · {system}</dd></div>
      </dl>
      <p className="ac-copy">{zh ? "允许后，这台设备可以使用你的点点账号、书豆和书房投稿功能。"
        : "This device will be able to use your account, spend your beans and submit rooms."}</p>
      <p className="ac-warning">{zh ? "请确认你刚刚在这台电脑上发起了登录。如果没有，请拒绝授权。"
        : "Only allow this if you started sign-in on this computer. Otherwise, deny the request."}</p>
      <Problem lang={lang} error={error} context="authorize" />
      {finished ? <p role="status">{zh ? "正在返回桌面端…" : "Returning to the app…"}</p> : <>
        <div className="ac-choice">
          <button name="deny" className="btn btn-ghost" disabled={busy} onClick={() => void run(() => decide("deny"))}>
            {zh ? "拒绝" : "Deny"}
          </button>
          <button name="allow" className="btn" disabled={busy} onClick={() => void run(() => decide("allow"))}>
            {zh ? "允许登录" : "Allow sign-in"}
          </button>
        </div>
        <button name="switch-account" className="ac-link" disabled={busy} onClick={() => void run(() => signOut(session, switchUrl))}>
          {zh ? "切换账号" : "Switch account"}
        </button>
      </>}
    </>}</Resource>
  </section>;
}
