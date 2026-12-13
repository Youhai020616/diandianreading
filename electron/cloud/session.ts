import { app, safeStorage, shell, type BrowserWindow } from "electron";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ipc, state } from "../appState";
import type { AccountProviders, AccountWebSection, CloudAccount } from "../../src/types/desktop/account";
import { browserLogin, CLOUD_API } from "./browserLogin";

const WEB_ORIGIN = "https://diandianreading.com";
const WEB_SECTION_PATHS: Record<AccountWebSection, string> = {
  account: "/account/",
  devices: "/account/devices/",
  wallet: "/account/wallet/",
};

type Session = { origin: string; token: string; user: CloudAccount };
let session: Session | null | undefined;
let pending: { browser: boolean; controller: AbortController } | undefined;
const ended = new Set<() => void>();
const filename = () => join(app.getPath("userData"), "diandian-session.enc");

export function cloudOrigin(): string {
  const url = new URL(
    process.env.DIANDIAN_CLOUD_ORIGIN || (app.isPackaged ? CLOUD_API : "http://127.0.0.1:4318"),
  );
  const dev = !app.isPackaged && url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname);
  if (
    (!dev && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("点点云服务地址无效");
  }
  return url.origin;
}
export function onSessionEnd(fn: () => void) {
  ended.add(fn);
}
function canStore() {
  try {
    return (
      safeStorage.isEncryptionAvailable() &&
      (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text")
    );
  } catch {
    return false;
  }
}
function restore() {
  if (session !== undefined) return session;
  session = null;
  try {
    const encrypted = readFileSync(filename());
    if (canStore()) {
      const parsed = JSON.parse(safeStorage.decryptString(encrypted)) as Session;
      if (parsed.origin === cloudOrigin() && parsed.user.id && parsed.token) session = parsed;
    }
  } catch {
    /* A missing or unusable keychain never blocks the local workspace. */
  }
  return session;
}
function cancelLogin() {
  pending?.controller.abort();
  pending = undefined;
}
function clear() {
  cancelLogin();
  session = null;
  for (const fn of ended) fn();
  try {
    rmSync(filename(), { force: true });
  } catch {
    /* Still revoke the server session. */
  }
  state.mainWindow?.webContents.send("account:changed");
}
function request(path: string, init: RequestInit = {}, auth?: string) {
  const url = new URL(path, cloudOrigin());
  if (url.origin !== cloudOrigin() || !url.pathname.startsWith("/v1/")) throw new Error("云端请求地址无效");
  const headers = new Headers(init.headers);
  if (auth) headers.set("Authorization", "Bearer " + auth);
  const timeout = AbortSignal.timeout(15000);
  return fetch(url, {
    ...init,
    headers,
    credentials: "omit",
    redirect: "error",
    signal: init.signal ? AbortSignal.any([timeout, init.signal]) : timeout,
  }).catch(() => {
    throw new Error("点点云服务暂时无法连接，请检查网络后重试");
  });
}
export async function readerFetch(path: string, init?: RequestInit, expectedAccountId?: string): Promise<Response> {
  const s = restore();
  if (!s) throw new Error("请先登录点点账号");
  if (expectedAccountId && expectedAccountId !== s.user.id) throw new Error("账号已经切换，请刷新后重试");
  const response = await request(path, init, s.token);
  if (s !== session) throw new Error("账号已切换，本次请求已结束");
  if (response.status === 401) clear();
  return response;
}
function mainOnly(win: BrowserWindow) {
  if (win !== state.mainWindow || win.isDestroyed()) throw new Error("请从点点读书主窗口登录");
}
async function post<T>(name: string, data: object, signal?: AbortSignal): Promise<T> {
  const response = await request("/v1/auth/" + name, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
  });
  const result = (await response.json().catch(() => {
    throw new Error("登录服务响应无效，请稍后再试");
  })) as T & { message?: string };
  if (!response.ok) throw new Error(result.message || "登录失败，请稍后再试");
  return result;
}
async function revoke(token: string) {
  try {
    const res = await request("/v1/auth/logout", { method: "POST", signal: AbortSignal.timeout(3000) }, token);
    return res.ok || res.status === 401;
  } catch {
    return false;
  }
}

// Both entry points own the same login slot and publish exactly the same account projection.
async function signIn(win: BrowserWindow, remember: boolean, otp?: { email: string; code: string }) {
  if (typeof remember !== "boolean") throw new Error("登录选项无效");
  if (restore()) throw new Error("请先退出当前账号");
  if (pending) throw new Error("已有登录正在进行，请先取消");
  const origin = cloudOrigin();
  const wc = win.webContents;
  const controller = new AbortController();
  pending = { controller, browser: !otp };
  const cancel = () => {
    if (pending?.controller === controller) cancelLogin();
  };
  const navigate = (event: Electron.WebContentsDidStartNavigationEventParams) => {
    if (event.isMainFrame && !event.isSameDocument) cancel();
  };
  wc.once("destroyed", cancel);
  wc.once("render-process-gone", cancel);
  wc.on("did-start-navigation", navigate);
  win.once("closed", cancel);
  app.once("before-quit", cancel);

  async function complete(path: string, body: object, signal: AbortSignal) {
    const { token, user } = await post<Session>(path, body, signal);
    if (
      typeof token !== "string" || !token ||
      typeof user?.id !== "string" || !user.id ||
      typeof user.email !== "string" || !user.email ||
      typeof user.aiInvited !== "boolean"
    ) throw new Error("登录服务响应无效，请稍后再试");
    if (signal.aborted || pending?.controller !== controller || state.mainWindow !== win || win.isDestroyed() || wc.isDestroyed()) {
      void revoke(token);
      throw new Error("本次登录已取消");
    }
    const current = { id: user.id, email: user.email, aiInvited: user.aiInvited };
    session = { token, user: current, origin };
    let saved = false;
    if (remember && canStore()) {
      try {
        writeFileSync(filename(), safeStorage.encryptString(JSON.stringify(session)), { mode: 0o600 });
        saved = true;
      } catch {
        /* Keep the session in memory only. */
      }
    }
    wc.send("account:changed");
    return { user: current, saved };
  }

  try {
    if (otp) return await complete("verify", otp, controller.signal);
    const result = await browserLogin({
      apiOrigin: origin,
      packaged: app.isPackaged,
      signal: controller.signal,
      start: (body, signal) => post("desktop/start", body, signal),
      openExternal: (url) => shell.openExternal(url),
      exchange: (body, signal) => complete("desktop/token", body, signal),
    });
    if (process.env.DIANDIAN_START_HIDDEN !== "1" && state.mainWindow === win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
    return result;
  } finally {
    cancel();
    wc.removeListener("destroyed", cancel);
    wc.removeListener("render-process-gone", cancel);
    wc.removeListener("did-start-navigation", navigate);
    win.removeListener("closed", cancel);
    app.removeListener("before-quit", cancel);
  }
}
function address(email: string) {
  if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
    throw new Error("请填写有效邮箱");
  return email.trim().toLowerCase();
}
function webOriginForCloud(origin: string): string | null {
  if (origin === CLOUD_API) return WEB_ORIGIN;
  const url = new URL(origin);
  if (!app.isPackaged && url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname)) {
    return origin;
  }
  return null;
}
async function discoverProviders(): Promise<AccountProviders> {
  const origin = cloudOrigin();
  const webOrigin = webOriginForCloud(origin);
  const fallback: AccountProviders = origin === CLOUD_API ? { browser: true, email: false } : { browser: !!webOrigin, email: true };
  if (!webOrigin) return fallback;
  try {
    const res = await fetch(new URL("/v1/web/providers/", webOrigin), {
      headers: { Accept: "application/json" },
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as { google?: unknown; email?: unknown };
    if (typeof data?.google !== "boolean" || typeof data?.email !== "boolean") return fallback;
    return { browser: data.google || data.email, email: data.email };
  } catch {
    return fallback;
  }
}
export function registerAccountIpc() {
  ipc.handle("account:providers", async (win) => {
    mainOnly(win);
    return discoverProviders();
  });
  ipc.handle("account:open-web", async (win, section: AccountWebSection = "account") => {
    mainOnly(win);
    const webOrigin = webOriginForCloud(cloudOrigin());
    if (!webOrigin) throw new Error("当前云服务暂不支持网页个人中心");
    const target = Object.hasOwn(WEB_SECTION_PATHS, section) ? WEB_SECTION_PATHS[section] : WEB_SECTION_PATHS.account;
    await shell.openExternal(new URL(target, webOrigin).href);
  });
  ipc.handle("account:current", async (win) => {
    mainOnly(win);
    const s = restore();
    if (!s) return null;
    try {
      const res = await readerFetch("/v1/me");
      if (!res.ok) return null;
      const user = (await res.json()) as CloudAccount;
      if (session === s && s.user.id === user.id) return { id: user.id, email: user.email, aiInvited: user.aiInvited };
    } catch {
      /* Allow offline logout and keep local data available. */
    }
    return session === s ? s.user : null;
  });
  ipc.handle("account:code", async (win, email: string) => {
    mainOnly(win);
    if (pending) throw new Error("已有登录正在进行，请先取消");
    await post("code", { email: address(email) });
    return { canRemember: canStore() };
  });
  ipc.handle("account:can-remember", (win) => {
    mainOnly(win);
    return canStore();
  });
  ipc.handle("account:browser", (win, remember: boolean) => {
    mainOnly(win);
    return signIn(win, remember);
  });
  ipc.handle("account:cancel-browser", (win) => {
    mainOnly(win);
    if (pending?.browser) cancelLogin();
  });
  ipc.handle("account:verify", async (win, email: string, code: string, remember: boolean) => {
    mainOnly(win);
    if (typeof code !== "string" || !/^\d{6}$/.test(code)) throw new Error("请填写六位验证码");
    return signIn(win, remember, { email: address(email), code });
  });
  ipc.handle("account:logout", async (win) => {
    mainOnly(win);
    const previous = restore();
    clear();
    return previous ? revoke(previous.token) : true;
  });
}
