import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Lang } from "../i18n";
import { ApiError } from "./api";

export const systems = { darwin: "macOS", win32: "Windows", linux: "Linux" };

export function Loading({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  return (
    <div className={compact ? "ac-loading is-compact" : "ac-loading"} role="status" aria-live="polite">
      <span className="ac-spinner" aria-hidden="true" />
      <span>{lang === "zh" ? "正在载入…" : "Loading…"}</span>
    </div>
  );
}

export function Problem({ lang, error, context, retry }: {
  lang: Lang;
  error: unknown;
  context?: "login" | "authorize" | "redeem";
  retry?: () => void;
}) {
  if (!error) return null;
  const zh = lang === "zh";
  const status = error instanceof ApiError ? error.status : 0;
  let message = zh ? "暂时无法完成请求，请稍后重试。" : "We couldn’t complete this request. Please try again.";
  if (status === 429) message = zh ? "操作过于频繁，请稍后再试。" : "Too many attempts. Please wait before trying again.";
  else if (context === "login" && status === 401) message = zh ? "验证码错误或已过期，请检查后重试。" : "The code is incorrect or expired. Check it and try again.";
  else if (context === "login" && status === 503) message = zh ? "暂时无法发送邮件，请稍后重试。" : "We can’t send email right now. Please try again later.";
  else if (context === "redeem" && status === 404) {
    message = zh
      ? "网页端暂未开启直接核销，请打开点点读书桌面端 → 左下角「点点账号与书豆」输入此兑换码。"
      : "Web redemption isn’t enabled on the server yet. Open the desktop app → Account & Beans to redeem this code.";
  } else if (context === "redeem" && [400, 409, 410, 422].includes(status)) {
    message = zh ? "兑换码无效、已被使用或已过期，请核对后重试。" : "This code is invalid, already used, or expired.";
  } else if (context === "authorize" && [400, 404, 409, 410].includes(status)) {
    message = zh ? "授权请求无效或已过期。请回到桌面端重新发起登录。" : "This request is invalid or expired. Start sign-in again from the desktop app.";
    retry = undefined;
  } else if (status === 401 || status === 403) {
    message = zh ? "登录状态已变化，请重新载入页面。" : "Your session has changed. Please reload this page.";
    retry = () => location.reload();
  }
  return (
    <div role="alert" className="ac-error">
      <span>{message}</span>
      {retry && (
        <button type="button" className="ac-error-action" onClick={retry}>
          {zh ? "重新载入" : "Try again"}
        </button>
      )}
    </div>
  );
}

// Mount once per route. Abort the prior request on retry or unmount.
export function Resource<T>({ lang, load, children, authorize }: {
  lang: Lang;
  load: (signal: AbortSignal) => Promise<T>;
  children: (data: T, refresh: () => void) => ReactNode;
  authorize?: boolean;
}) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [revision, setRevision] = useState(0);
  const refresh = () => {
    setData(undefined);
    setError(undefined);
    setRevision(value => value + 1);
  };
  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal).then(value => {
      if (!ctrl.signal.aborted) setData(value);
    }, reason => {
      if (!ctrl.signal.aborted) setError(reason);
    });
    return () => ctrl.abort();
  }, [load, revision]);
  if (error) return <Problem lang={lang} error={error} context={authorize ? "authorize" : undefined} retry={refresh} />;
  if (data === undefined) return <Loading lang={lang} />;
  return children(data, refresh);
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const pending = useRef(false);
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (reason) {
      setError(reason);
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }
  return { busy, error, run, clear: () => setError(undefined) };
}
