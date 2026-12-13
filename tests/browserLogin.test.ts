import { createHash, randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { request, type IncomingHttpHeaders } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readerFetch, registerAccountIpc } from "../electron/cloud/session";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (win: unknown, ...args: unknown[]) => unknown>(),
  state: { mainWindow: null as unknown },
  open: vi.fn(),
  available: vi.fn(),
  encrypt: vi.fn(),
  dataDir: "",
  packaged: false,
}));
vi.mock("../electron/appState", () => ({
  state: mocks.state,
  ipc: { handle: (name: string, fn: (win: unknown, ...args: unknown[]) => unknown) => mocks.handlers.set(name, fn) },
}));
vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    app: Object.defineProperty(Object.assign(new EventEmitter(), { getPath: () => mocks.dataDir }), "isPackaged", {
      get: () => mocks.packaged,
    }),
    shell: { openExternal: mocks.open },
    safeStorage: {
      isEncryptionAvailable: mocks.available,
      getSelectedStorageBackend: () => "test",
      encryptString: mocks.encrypt,
    },
  };
});

const cloud = "http://127.0.0.1:4318";
const account = { id: "reader", email: "reader@example.test", aiInvited: true };
const secret = () => randomBytes(32).toString("base64url");
const requestId = secret();
const code = secret();
const token = secret();
const fetchCloud = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();

function windowDouble() {
  const webContents = Object.assign(new EventEmitter(), { isDestroyed: () => false, send: vi.fn() });
  return Object.assign(new EventEmitter(), {
    webContents, isDestroyed: () => false, isMinimized: () => true, restore: vi.fn(), show: vi.fn(), focus: vi.fn(),
  });
}
let win: ReturnType<typeof windowDouble>;

async function invoke(name: string, ...args: unknown[]) {
  return mocks.handlers.get("account:" + name)!(win, ...args);
}
function body(path: string) {
  const call = fetchCloud.mock.calls.filter(([url]) => url.pathname === "/v1/auth/" + path).at(-1);
  if (!call) throw new Error("No call to " + path);
  return JSON.parse(String(call[1].body)) as Record<string, string>;
}

async function begin(remember = false) {
  const running = invoke("browser", remember);
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalledOnce(), { interval: 5 });
  const start = body("desktop/start");
  const redirect = new URL(start.redirect_uri!);
  expect(redirect.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  expect(redirect.pathname).toBe("/callback");
  const valid = "/callback?state=" + start.state + "&code=" + code;
  function send(path = valid, host = redirect.host, method = "GET") {
    return new Promise<{ status: number; headers: IncomingHttpHeaders; text: string }>((resolve, reject) => {
      request({ hostname: "127.0.0.1", port: redirect.port, path, headers: { Host: host }, method }, (res) => {
        let text = "";
        res.setEncoding("utf8").on("data", (chunk) => { text += chunk; });
        res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, text }));
      }).on("error", reject).end();
    });
  }
  return { running, start, valid, send };
}

beforeEach(() => {
  mocks.dataDir = mkdtempSync(join(tmpdir(), "diandian-browser-auth-"));
  mocks.packaged = false;
  mocks.state.mainWindow = win = windowDouble();
  vi.stubEnv("DIANDIAN_CLOUD_ORIGIN", cloud);
  vi.stubEnv("DIANDIAN_START_HIDDEN", "1");
  mocks.open.mockReset().mockResolvedValue(undefined);
  mocks.encrypt.mockReset().mockReturnValue(Buffer.from("encrypted"));
  mocks.available.mockReset().mockReturnValue(true);
  fetchCloud.mockReset().mockImplementation(async (url) => {
    switch (url.pathname) {
      case "/v1/auth/desktop/start": return Response.json({ requestId, expiresIn: 300 });
      case "/v1/auth/desktop/token": return Response.json({ token, user: { ...account, privateField: token } });
      case "/v1/auth/logout": return Response.json({});
      case "/v1/me": return Response.json(account);
      default: throw new Error("Unexpected call");
    }
  });
  vi.stubGlobal("fetch", fetchCloud);
  registerAccountIpc();
});
afterEach(async () => {
  await invoke("logout");
  rmSync(mocks.dataDir, { recursive: true, force: true });
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("desktop browser sign-in", () => {
  it("opens just the official request URL, binds S256 to this callback and returns only the public account", async () => {
    mocks.packaged = true;
    vi.stubEnv("DIANDIAN_CLOUD_ORIGIN", "https://api.diandianreading.com");
    vi.stubEnv("DIANDIAN_START_HIDDEN", "0");
    const { running, start, send } = await begin(true);
    expect(mocks.open).toHaveBeenCalledWith("https://diandianreading.com/authorize/?request=" + requestId);
    expect(start).toEqual({
      client_id: "diandian-desktop",
      redirect_uri: start.redirect_uri,
      code_challenge_method: "S256",
      code_challenge: expect.stringMatching(/^[\w-]{43}$/),
      state: expect.stringMatching(/^[\w-]{43}$/),
      platform: process.platform,
    });
    const page = await send("/callback?code=" + code + "&state=" + start.state);
    const result = await running;
    const exchange = body("desktop/token");
    expect(exchange).toEqual({
      client_id: "diandian-desktop",
      redirect_uri: start.redirect_uri,
      grant_type: "authorization_code",
      code,
      code_verifier: expect.stringMatching(/^[\w-]{43}$/),
    });
    expect(createHash("sha256").update(exchange.code_verifier!).digest("base64url")).toBe(start.code_challenge);
    expect(exchange.code_verifier).not.toBe(start.state);
    expect(page.status).toBe(200);
    expect(page.text).toContain("桌面端已登录");
    expect(page.headers["cache-control"]).toBe("no-store");
    expect(page.headers["referrer-policy"]).toBe("no-referrer");
    expect(page.headers["content-security-policy"]).toContain("default-src 'none'");
    const cleanup = page.text.match(/<script>(.*?)<\/script>/)?.[1] ?? "";
    expect(cleanup).toContain("history.replaceState");
    expect(page.headers["content-security-policy"]).toContain(
      "script-src 'sha256-" + createHash("sha256").update(cleanup).digest("base64") + "'",
    );
    expect(result).toEqual({ user: account, saved: true });
    expect(win.webContents.send).toHaveBeenCalledExactlyOnceWith("account:changed");
    for (const value of [code, token, start.state!, exchange.code_verifier!])
      expect(JSON.stringify([page, result, win.webContents.send.mock.calls, mocks.open.mock.calls])).not.toContain(value);
    expect(mocks.encrypt).toHaveBeenCalledOnce();
    expect(readFileSync(join(mocks.dataDir, "diandian-session.enc"), "utf8")).toBe("encrypted");
    expect(win.restore).toHaveBeenCalledOnce();
    expect(win.focus).toHaveBeenCalledOnce();
    await expect(send()).rejects.toThrow();
    await expect(invoke("browser", false)).rejects.toThrow("退出当前账号");
  });

  it("leaves the receiver available after unrelated or malformed requests, and honors hidden and memory-only modes", async () => {
    mocks.available.mockReturnValue(false);
    expect(await invoke("can-remember")).toBe(false);
    const { running, valid, start, send } = await begin(true);
    expect(mocks.open).toHaveBeenCalledWith(cloud + "/authorize/?request=" + requestId);
    await expect(invoke("browser", false)).rejects.toThrow("已有登录");
    await expect(invoke("verify", account.email, "123456", false)).rejects.toThrow("已有登录");
    for (const page of await Promise.all([
      send(valid, "localhost"),
      send(valid, undefined, "POST"),
      send("/x/.." + valid),
      send("/favicon.ico"),
      send("/" + valid),
      send(valid.replace(start.state!, secret())),
      send(valid.replace(code, "bad-code")),
      send(valid + "&state=" + start.state),
      send(valid + "&code=" + code),
      send(valid + "&error=access_denied"),
      send(valid + "&"),
      send(valid.replace("code=", "?code=")),
      send(valid.replace("code=" + code, "error=unexpected")),
    ])) {
      expect(page.status).toBe(400);
      expect(page.text).not.toContain(start.state);
    }
    expect(fetchCloud).toHaveBeenCalledOnce();
    expect((await send()).status).toBe(200);
    expect(await running).toEqual({ user: account, saved: false });
    expect(win.focus).not.toHaveBeenCalled();
    expect(win.show).not.toHaveBeenCalled();
    expect(mocks.encrypt).not.toHaveBeenCalled();
    expect(existsSync(join(mocks.dataDir, "diandian-session.enc"))).toBe(false);
  });

  it("reports a matching denial, allows an immediate retry and ignores duplicate callbacks during token exchange", async () => {
    const first = await begin();
    const denied = expect(first.running).rejects.toThrow("已取消");
    const page = await first.send("/callback?state=" + first.start.state + "&error=access_denied");
    expect(page.text).toContain("已取消");
    await denied;
    expect(fetchCloud).toHaveBeenCalledOnce();
    mocks.open.mockClear();
    const next = await begin();
    expect(next.start.state).not.toBe(first.start.state);
    expect(next.start.code_challenge).not.toBe(first.start.code_challenge);
    let complete!: (result: Response) => void;
    fetchCloud.mockReturnValueOnce(new Promise<Response>((resolve) => { complete = resolve; }));
    const firstReply = next.send();
    await vi.waitFor(() => expect(fetchCloud).toHaveBeenCalledTimes(3), { interval: 5 });
    expect((await next.send()).status).toBe(400);
    expect(fetchCloud).toHaveBeenCalledTimes(3);
    complete(Response.json({ token, user: account }));
    expect((await firstReply).status).toBe(200);
    expect(await next.running).toEqual({ user: account, saved: false });
    expect(mocks.encrypt).not.toHaveBeenCalled();
  });

  it("never publishes a delayed token after cancellation and fallback to email login", async () => {
    const { running, send } = await begin(true);
    let complete!: (result: Response) => void;
    fetchCloud.mockReturnValueOnce(new Promise<Response>((resolve) => { complete = resolve; }));
    const page = send();
    await vi.waitFor(() => expect(fetchCloud).toHaveBeenCalledTimes(2), { interval: 5 });
    const aborted = expect(running).rejects.toThrow("已取消");
    await invoke("cancel-browser");
    await aborted;
    expect((await page).text).toContain("已取消");
    expect(fetchCloud.mock.calls[1]![1].signal?.aborted).toBe(true);
    fetchCloud.mockResolvedValueOnce(Response.json({ token: "email-token", user: account }));
    const result = await invoke("verify", account.email, "123456", false);
    expect(result).toEqual({ user: account, saved: false });
    complete(Response.json({ token, user: { ...account, id: "stale" } }));
    await vi.waitFor(() => expect(fetchCloud).toHaveBeenCalledTimes(4), { interval: 5 });
    expect(fetchCloud.mock.calls.at(-1)![0].pathname).toBe("/v1/auth/logout");
    expect(new Headers(fetchCloud.mock.calls.at(-1)![1].headers).get("authorization")).toBe("Bearer " + token);
    expect(mocks.encrypt).not.toHaveBeenCalled();
    await readerFetch("/v1/me", {}, account.id);
    expect(new Headers(fetchCloud.mock.calls.at(-1)![1].headers).get("authorization")).toBe("Bearer email-token");
    expect(win.webContents.send).toHaveBeenCalledOnce();
  });

  it("does not open the browser for a delayed start response after timeout", async () => {
    const timer = new AbortController();
    const timeout = AbortSignal.timeout;
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => ms === 300_000 ? timer.signal : timeout(ms));
    let complete!: (result: Response) => void;
    fetchCloud.mockReturnValueOnce(new Promise<Response>((resolve) => { complete = resolve; }));
    const stopped = expect(invoke("browser", true)).rejects.toThrow("超时");
    await vi.waitFor(() => expect(fetchCloud).toHaveBeenCalledOnce(), { interval: 5 });
    timer.abort();
    await stopped;
    complete(Response.json({ requestId, expiresIn: 300 }));
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(mocks.open).not.toHaveBeenCalled();
    expect(mocks.encrypt).not.toHaveBeenCalled();
  });

  it("allows cancellation before binding and keeps a session in memory if keychain encryption fails", async () => {
    const stopped = expect(invoke("browser", true)).rejects.toThrow("已取消");
    await invoke("cancel-browser");
    await stopped;
    expect(fetchCloud).not.toHaveBeenCalled();
    mocks.encrypt.mockImplementationOnce(() => { throw new Error("keychain unavailable"); });
    const retry = await begin(true);
    expect((await retry.send()).status).toBe(200);
    expect(await retry.running).toEqual({ user: account, saved: false });
    expect(await invoke("current")).toEqual(account);
    expect(existsSync(join(mocks.dataDir, "diandian-session.enc"))).toBe(false);
  });

  it("does not echo token service errors or keep a broken session", async () => {
    const { running, send, start } = await begin(true);
    fetchCloud.mockResolvedValueOnce(Response.json({ message: token + code + start.state }, { status: 401 }));
    const stopped = expect(running).rejects.toThrow(/^浏览器授权未完成或已过期，请重试或使用邮箱验证码$/);
    const page = await send();
    await stopped;
    expect(page.status).toBe(400);
    for (const value of [token, code, start.state!, body("desktop/token").code_verifier!])
      expect(page.text).not.toContain(value);
    expect(mocks.encrypt).not.toHaveBeenCalled();
    expect(await invoke("current")).toBeNull();
  });

  it.each(["closed", "navigation", "logout", "timeout"])("cleans up on %s", async (event) => {
    const timer = new AbortController();
    const timeout = AbortSignal.timeout;
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => ms === 300_000 ? timer.signal : timeout(ms));
    const { running, send } = await begin();
    const stopped = expect(running).rejects.toThrow(event === "timeout" ? "超时" : "已取消");
    if (event === "closed") win.emit("closed");
    if (event === "navigation") win.webContents.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false });
    if (event === "logout") await invoke("logout");
    if (event === "timeout") timer.abort();
    await stopped;
    await expect(send()).rejects.toThrow();
    expect(win.listenerCount("closed")).toBe(0);
    expect(win.webContents.listenerCount("destroyed")).toBe(0);
    expect(win.webContents.listenerCount("did-start-navigation")).toBe(0);
    expect(await invoke("current")).toBeNull();
  });

  it("rejects other windows, untrusted origins, invalid request IDs and raw platform error messages", async () => {
    expect(() => mocks.handlers.get("account:browser")!({}, false)).toThrow("主窗口");
    await expect(invoke("browser", "https://untrusted.example")).rejects.toThrow("登录选项");
    vi.stubEnv("DIANDIAN_CLOUD_ORIGIN", "https://untrusted.example");
    await expect(invoke("browser", false)).rejects.toThrow("不支持浏览器登录");
    vi.stubEnv("DIANDIAN_CLOUD_ORIGIN", cloud);
    fetchCloud.mockResolvedValueOnce(Response.json({ requestId: "bad#secret", expiresIn: 300 }));
    await expect(invoke("browser", false)).rejects.toThrow("无法发起");
    expect(mocks.open).not.toHaveBeenCalled();
    mocks.open.mockRejectedValueOnce(new Error("sensitive " + requestId));
    await expect(invoke("browser", false)).rejects.toThrow(/^无法打开默认浏览器，请重试或使用邮箱验证码$/);
    expect(await invoke("current")).toBeNull();
  });

  it("discovers configured web login providers and opens only canonical web account routes", async () => {
    mocks.packaged = true;
    vi.stubEnv("DIANDIAN_CLOUD_ORIGIN", "https://api.diandianreading.com");
    fetchCloud.mockResolvedValueOnce(Response.json({ google: true, email: false }));
    expect(await invoke("providers")).toEqual({ browser: true, email: false });
    expect(fetchCloud.mock.calls.at(-1)![0].href).toBe("https://diandianreading.com/v1/web/providers/");

    fetchCloud.mockRejectedValueOnce(new Error("offline"));
    expect(await invoke("providers")).toEqual({ browser: true, email: false });

    await invoke("open-web", "devices");
    expect(mocks.open).toHaveBeenLastCalledWith("https://diandianreading.com/account/devices/");

    await invoke("open-web", "https://evil.example" as unknown as "account");
    expect(mocks.open).toHaveBeenLastCalledWith("https://diandianreading.com/account/");
  });
});
