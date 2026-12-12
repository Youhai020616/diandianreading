import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

export const CLOUD_API = "https://api.diandianreading.com";
const CLIENT_ID = "diandian-desktop";
const RANDOM_VALUE = /^[A-Za-z0-9_-]{43}$/;
const LIFETIME_SECONDS = 300;
const CALLBACK_PATH = "/callback";
const CLEAR_QUERY = 'history.replaceState(null, "", "/callback");';
const PAGE_STYLE = `
body{background:#faf8f2;color:#293930;text-align:center;font:16px/1.7 system-ui;margin:20vh 24px}
h1{font-size:26px}
`;
const cspHash = (text: string) => "'sha256-" + createHash("sha256").update(text).digest("base64") + "'";
const PAGE_CSP = [
  "default-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'none'",
  "script-src " + cspHash(CLEAR_QUERY),
  "style-src " + cspHash(PAGE_STYLE),
].join("; ");

interface BrowserLoginOptions<T> {
  apiOrigin: string;
  packaged: boolean;
  signal: AbortSignal;
  start(body: object, signal: AbortSignal): Promise<{ requestId: string; expiresIn: number }>;
  openExternal(url: string): Promise<void>;
  exchange(body: object, signal: AbortSignal): Promise<T>;
}

function siteOrigin(api: string, packaged: boolean) {
  if (api === CLOUD_API) return "https://diandianreading.com";
  const url = new URL(api);
  if (!packaged && url.origin === api && url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname))
    return api;
  throw new Error("当前云服务不支持浏览器登录，请使用邮箱验证码");
}

// Only accept the exact origin-form target. Parsing it as a URL first would
// normalize dot segments and allow absolute URLs or alternate authorities.
function callback(req: IncomingMessage, host: string, state: string) {
  if (
    req.method !== "GET" ||
    req.socket.remoteAddress !== "127.0.0.1" ||
    req.headersDistinct.host?.length !== 1 ||
    req.headers.host !== host ||
    req.headers["transfer-encoding"] ||
    (req.headers["content-length"] && req.headers["content-length"] !== "0") ||
    !req.url?.startsWith(CALLBACK_PATH + "?")
  ) return null;
  const query = req.url.slice(CALLBACK_PATH.length + 1);
  const params = new URLSearchParams(query);
  if (params.size !== 2 || params.toString() !== query) return null;
  const received = params.get("state") ?? "";
  if (!RANDOM_VALUE.test(received) || !timingSafeEqual(Buffer.from(received), Buffer.from(state))) return null;
  if (params.get("error") === "access_denied") return { denied: true } as const;
  const code = params.get("code") ?? "";
  return RANDOM_VALUE.test(code) ? { denied: false, code } as const : null;
}

function reply(res: ServerResponse, status: number, title: string) {
  if (res.destroyed) return;
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": PAGE_CSP,
    "X-Content-Type-Options": "nosniff",
    Connection: "close",
  });
  res.end(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>点点读书 · ${title}</title>
<script>${CLEAR_QUERY}</script><style>${PAGE_STYLE}</style>
<main>点点读书<h1>${title}</h1>请关闭此页面，返回点点读书桌面端。</main></html>`);
}

/** A single short-lived receiver. Never forward platform errors, URLs or API messages to IPC. */
export async function browserLogin<T>(options: BrowserLoginOptions<T>): Promise<T> {
  const site = siteOrigin(options.apiOrigin, options.packaged);
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const timeout = AbortSignal.timeout(LIFETIME_SECONDS * 1000);
  const signal = AbortSignal.any([options.signal, timeout]);
  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 20_000 });
  let host = "";
  let redirectUri = "";
  let ready = false;
  let response: ServerResponse | undefined;
  let failure = "无法启动本机登录服务，请使用邮箱验证码";

  async function launch() {
    const address = server.address();
    if (!address || typeof address === "string" || signal.aborted) throw new Error();
    host = "127.0.0.1:" + address.port;
    redirectUri = "http://" + host + CALLBACK_PATH;
    failure = "无法发起浏览器登录，请检查网络或使用邮箱验证码";
    const { requestId, expiresIn } = await options.start({
      client_id: CLIENT_ID,
      redirect_uri: redirectUri,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state,
      platform: process.platform,
    }, signal);
    signal.throwIfAborted();
    if (typeof requestId !== "string" || !RANDOM_VALUE.test(requestId) || expiresIn !== LIFETIME_SECONDS)
      throw new Error();
    const url = new URL("/authorize/", site);
    url.searchParams.set("request", requestId);
    failure = "无法打开默认浏览器，请重试或使用邮箱验证码";
    ready = true;
    await options.openExternal(url.href);
  }

  let abort: (() => void) | undefined;
  try {
    const result = await new Promise<T>((resolve, reject) => {
      abort = () => reject(new Error());
      signal.throwIfAborted();
      signal.addEventListener("abort", abort, { once: true });
      server.once("error", reject);
      server.on("request", (req, res) => {
        const auth = ready && !signal.aborted && !response && callback(req, host, state);
        if (!auth) return reply(res, 400, "登录请求无效");
        response = res;
        if (auth.denied) {
          failure = "已取消浏览器登录";
          return reject(new Error());
        }
        failure = "浏览器授权未完成或已过期，请重试或使用邮箱验证码";
        options.exchange({
          client_id: CLIENT_ID,
          grant_type: "authorization_code",
          redirect_uri: redirectUri,
          code: auth.code,
          code_verifier: verifier,
        }, signal).then(resolve, reject);
      });
      server.listen({ host: "127.0.0.1", port: 0, signal }, () => {
        void launch().catch(reject);
      });
    });
    if (response) reply(response, 200, "桌面端已登录");
    return result;
  } catch {
    if (options.signal.aborted) failure = "已取消浏览器登录";
    else if (timeout.aborted) failure = "浏览器登录已超时，请重新登录";
    if (response) reply(response, 400, failure);
    throw new Error(failure);
  } finally {
    if (abort) signal.removeEventListener("abort", abort);
    server.close();
    if (response && !response.writableFinished && !response.destroyed) {
      response.once("close", () => server.closeAllConnections());
    } else {
      server.closeAllConnections();
    }
  }
}
