import { useEffect, useRef, useState } from "react";
import type { AccountProviders, CloudAccount } from "../../types/desktop/account";
import { IconArrowLeft, IconClose, IconExternalLink, IconGlobe, IconShield } from "../Icons";
import logo from "../../assets/brand/logo-small.svg";
import { WalletPanel } from "./WalletPanel";
import "./account.css";

function explain(e: unknown, allowEmailFallback: boolean) {
  const raw =
    e instanceof Error
      ? e.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "")
      : "服务暂时不可用";
  if (allowEmailFallback) return raw;
  return raw
    .replace(/或使用邮箱验证码/g, "")
    .replace(/，请使用邮箱验证码/g, "，请稍后重试");
}

export function AccountDialog({ onClose, onSignedIn }: { onClose: () => void; onSignedIn?: (notice: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const attempt = useRef<symbol | null>(null);
  const [method, setMethod] = useState<"choose" | "browser" | "email">("choose");
  const [account, setAccount] = useState<CloudAccount | null>();
  const [providers, setProviders] = useState<AccountProviders>({ browser: true, email: false });
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [canSave, setCanSave] = useState<boolean>();
  const [remember, setRemember] = useState(false);
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loginNotice, setLoginNotice] = useState("");
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    let live = true;
    let seq = 0;
    window.diandian.account
      .canRemember()
      .then((ok) => {
        if (live) setCanSave(ok);
      })
      .catch(() => {
        if (live) setCanSave(false);
      });
    window.diandian.account
      .providers()
      .then((next) => {
        if (live) setProviders(next);
      })
      .catch(() => {});
    const refresh = () => {
      const request = ++seq;
      window.diandian.account
        .current()
        .then((a) => {
          if (!live || seq !== request) return;
          setAccount(a);
          if (!a) {
            setLoginNotice("");
            setConfirm(false);
          }
        })
        .catch((e) => {
          if (live && seq === request) {
            setAccount(null);
            setError(explain(e, providers.email));
          }
        });
    };
    refresh();
    window.addEventListener("diandian:account", refresh);
    return () => {
      live = false;
      if (attempt.current) {
        attempt.current = null;
        void window.diandian.account.cancelBrowser().catch(() => {});
      }
      window.removeEventListener("diandian:account", refresh);
      el.close();
    };
  }, []);

  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setLoginNotice("");
    try {
      await action();
    } catch (e) {
      setError(explain(e, providers.email));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    const info = await window.diandian.account.code(email);
    setCanSave(info.canRemember);
    setWait(60);
    setSent(true);
    setNotice("验证码已发送，5 分钟内有效。");
  }

  function signedIn({ user, saved }: { user: CloudAccount; saved: boolean }) {
    setAccount(user);
    setMethod("choose");
    setSent(false);
    setOtp("");
    setEmail("");
    setWait(0);
    const message = saved ? "已登录，本机已加密保存会话。" : "已登录。关闭应用后需要重新登录。";
    setLoginNotice(message);
    onSignedIn?.(message);
  }

  async function verify() {
    signedIn(await window.diandian.account.verify(email, otp, remember && !!canSave));
  }

  async function openBrowser() {
    if (busy || attempt.current) return;
    const id = Symbol();
    attempt.current = id;
    setMethod("browser");
    setNotice("");
    setError("");
    try {
      const result = await window.diandian.account.browser(remember && !!canSave);
      if (attempt.current === id) signedIn(result);
    } catch (e) {
      if (attempt.current === id) {
        setMethod("choose");
        setError(explain(e, providers.email));
      }
    } finally {
      if (attempt.current === id) attempt.current = null;
    }
  }

  async function switchMethod(next: "choose" | "email") {
    if (attempt.current) {
      attempt.current = null;
      await window.diandian.account.cancelBrowser();
    }
    setMethod(next);
    setOtp("");
  }

  async function logout() {
    const revoked = await window.diandian.account.logout();
    setConfirm(false);
    setAccount(null);
    setRemember(false);
    setMethod("choose");
    setSent(false);
    setEmail("");
    setWait(0);
    setNotice(revoked ? "已退出桌面端，浏览器中的登录状态不受影响。" : "已在本机退出。网络不可用，云端会话将在到期后失效。");
  }

  const retention = canSave ? (
    <label className="dd-remember">
      <input type="checkbox" checked={remember} disabled={busy} onChange={(e) => setRemember(e.target.checked)} />
      在这台设备保持登录，最长 7 天
    </label>
  ) : canSave === false ? (
    <p className="dd-fine">当前设备无法安全保存登录信息，关闭应用后需重新登录。</p>
  ) : null;

  const choosing = account === null && method === "choose";
  const status = account ? loginNotice : notice;
  const initial = account?.email?.trim()?.[0]?.toUpperCase() || "D";
  const handle = account?.email?.split("@")[0] || account?.email || "";

  return (
    <dialog
      className="dd-account"
      ref={dialog}
      aria-labelledby="account-title"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className={"dd-account-head" + (choosing ? " is-intro" : "")}>
        {account ? (
          <div className="dd-account-id-head">
            <span className="dd-account-avatar" aria-hidden="true">
              {initial}
              <i className="dd-account-online" />
            </span>
            <div className="dd-account-id-text">
              <div className="dd-account-title-row">
                <h2 id="account-title">{handle}</h2>
                <span className={account.aiInvited ? "dd-account-pill is-live" : "dd-account-pill"}>
                  {account.aiInvited ? "AI 内测已开通" : "已登录"}
                </span>
              </div>
              <p>{account.email}</p>
            </div>
          </div>
        ) : (
          <div>
            {choosing && <img className="dd-login-logo" src={logo} alt="" />}
            <h2 id="account-title">
              {method === "browser" ? "等待浏览器授权" : method === "email" ? "使用邮箱登录" : "登录点点读书"}
            </h2>
            <p>
              {method === "browser"
                ? "请在已打开的系统浏览器中确认账号并允许桌面端登录。"
                : method === "email"
                  ? "首次验证会自动创建点点账号。"
                  : "使用官方 AI 并管理你的书豆余额。"}
            </p>
          </div>
        )}
        <button className="btn ghost dd-account-close" type="button" aria-label="关闭账号" disabled={busy} onClick={onClose}>
          <IconClose size={17} />
        </button>
      </div>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
      {account === undefined ? (
        <p>正在确认登录状态…</p>
      ) : account ? (
        <>
          <div className="dd-account-row dd-account-meta-bar">
            <span>官方 AI · {account.aiInvited ? "已开通内测" : "暂未开通内测"}</span>
            <button
              className="btn ghost"
              type="button"
              onClick={() => void run(async () => setAccount(await window.diandian.account.current()))}
            >
              刷新资格
            </button>
          </div>
          <small className="dd-account-uid">用户 ID　{account.id}</small>
          <WalletPanel key={account.id} />
          <div className="dd-account-web-row">
            <button
              type="button"
              className="btn ghost dd-web-link-btn"
              disabled={busy}
              onClick={() => void run(() => window.diandian.account.openWeb("account"))}
            >
              在网页个人中心管理设备与书豆 <IconExternalLink size={14} />
            </button>
          </div>
          {confirm ? (
            <div className="dd-account-note">
              <p>
                退出会停止当前官方 AI
                请求。官网不会退出。本地书库、聊天记录、自带密钥及书源登录会保留在此设备，切换账号也不会隔离它们。
              </p>
              <div className="dd-account-row">
                <button className="btn ghost" type="button" onClick={() => setConfirm(false)}>
                  取消
                </button>
                <button className="btn primary" type="button" disabled={busy} onClick={() => void run(logout)}>
                  确认退出
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn ghost dd-logout-trigger" onClick={() => setConfirm(true)}>
              退出或切换账号
            </button>
          )}
        </>
      ) : method === "browser" ? (
        <div className="dd-login-actions">
          <ol className="dd-browser-steps" role="status">
            <li className="is-done">已启动本机一次性回调服务并打开系统浏览器</li>
            <li className="is-active">在浏览器中登录账号并点击「允许桌面端登录」</li>
            <li>授权完成后自动返回此窗口</li>
          </ol>
          {providers.email && (
            <button className="btn primary" type="button" disabled={busy} onClick={() => void run(() => switchMethod("email"))}>
              改用邮箱验证码
            </button>
          )}
          <button className="btn ghost" type="button" disabled={busy} onClick={() => void run(() => switchMethod("choose"))}>
            取消本次登录
          </button>
        </div>
      ) : choosing ? (
        <div className="dd-login-actions">
          {providers.browser && (
            <button type="button" className="btn primary" autoFocus disabled={busy} onClick={() => void openBrowser()}>
              <IconGlobe size={16} /> {providers.email ? "在浏览器中登录" : "在浏览器中登录（支持 Google）"} <IconExternalLink size={14} />
            </button>
          )}
          {providers.email && (
            <button type="button" className="btn dd-login-email" disabled={busy} onClick={() => void run(() => switchMethod("email"))}>
              在桌面端用邮箱验证码登录
            </button>
          )}
          {retention}
          <p className="dd-fine">
            <IconShield size={15} /> 登录不会上传本地书库、笔记或个人 API Key。
          </p>
          <button type="button" className="btn ghost" onClick={onClose}>
            继续离线使用
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(sent ? verify : send);
          }}
        >
          <label>
            邮箱地址
            <input
              required
              type="email"
              autoFocus
              value={email}
              maxLength={254}
              placeholder="name@example.com"
              autoComplete="email"
              readOnly={sent || busy}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {sent && (
            <>
              <div className="dd-account-row">
                <button
                  className="btn ghost"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSent(false);
                    setWait(0);
                    setOtp("");
                    setNotice("");
                    setError("");
                  }}
                >
                  更换邮箱
                </button>
                <button className="btn ghost" type="button" disabled={!!wait || busy} onClick={() => void run(send)}>
                  {wait ? wait + " 秒后可重发" : "重新发送"}
                </button>
              </div>
              <label>
                六位验证码
                <input
                  required
                  autoFocus
                  inputMode="numeric"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  autoComplete="one-time-code"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                />
              </label>
              {retention}
            </>
          )}
          <button type="submit" disabled={busy || (!sent && wait > 0)} className="btn primary">
            {busy ? "正在处理…" : sent ? "验证并登录" : wait ? wait + " 秒后可重发" : "获取邮箱验证码"}
          </button>
          <button type="button" className="btn ghost" disabled={busy} onClick={() => void run(() => switchMethod("choose"))}>
            <IconArrowLeft size={14} /> 返回登录选项
          </button>
        </form>
      )}
    </dialog>
  );
}
