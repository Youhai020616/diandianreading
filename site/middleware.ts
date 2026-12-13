import { isIP } from "node:net";

export const config = {
  runtime: "nodejs",
  matcher: ["/admin/:path*", "/v1/web/:path*"],
};

const productionSite = "https://diandianreading.com";
const productionApi = "https://api.diandianreading.com";
const productionAlias = "https://diandianreading-api.vercel.app";
const staff = "__Secure-dd-staff";
const reader = "__Secure-dd-reader";
const google = "__Host-dd-google";
const issuedCookies = new Map([
  ["/v1/web/google/callback", [google, reader]],
  ["/v1/web/google/start", [google]],
  ["/v1/web/verify", [reader]],
  ["/v1/web/logout", [reader]],
  ["/v1/web/admin/enter", [staff]],
  ["/admin/api/auth/start", [staff]],
  ["/admin/api/auth/logout", [staff]],
]);
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

function failure(status: number) {
  return new Response(null, { status, headers: privateHeaders });
}

function httpsOrigin(value: string) {
  if (!URL.canParse(value)) return;
  const url = new URL(value);
  if (url.protocol === "https:" && url.origin === value && !url.hostname.endsWith(".")) return url.origin;
}

function gateway() {
  const site = httpsOrigin(process.env.DD_ORIGIN ?? productionSite);
  const api = httpsOrigin(process.env.DD_API_ORIGIN ?? productionApi);
  const secret = process.env.DD_GATEWAY_SECRET;
  if (!secret || !/^[!-~]{32,}$/.test(secret) || !site || !api || site === api) return;
  // A preview must opt in to its own pair of origins, never the production API.
  const liveApi = api === productionApi || (process.env.VERCEL_ENV === "production" && api === productionAlias);
  if (process.env.VERCEL_ENV === "preview" || site !== productionSite || !liveApi) {
    const reserved = [productionSite, productionApi, productionAlias, "https://cdn.diandianreading.com", "https://diandianreading-rooms.vercel.app"];
    if (reserved.includes(site) || reserved.includes(api)) return;
  }
  return { site, api, secret };
}

function copyHeaders(source: Headers, target: Headers, names: string[]) {
  for (const key of names) {
    const value = source.get(key);
    if (value !== null) target.set(key, value);
  }
}

function forwardedHeaders(request: Request, secret: string, cookieName?: string) {
  const headers = new Headers();
  copyHeaders(request.headers, headers, ["accept", "origin", "sec-fetch-site"]);
  if (request.method === "POST") copyHeaders(request.headers, headers, ["content-type", "x-csrf-token", "idempotency-key"]);
  if (cookieName) {
    const cookies = request.headers.get("cookie")?.split(";").map(value => value.trim())
      .filter(value => value.startsWith(cookieName + "="));
    if (cookies?.length === 1) headers.set("cookie", cookies[0]);
  }
  headers.set("x-dd-gateway", secret);
  const ip = request.headers.get("x-vercel-forwarded-for")?.split(",", 1)[0].trim();
  if (ip && isIP(ip)) headers.set("x-dd-client-ip", ip);
  return headers;
}

function localRedirect(path: string, status: number, target: string) {
  if (path === "/admin" && status === 308 && target === "/admin/") return target;
  if (path !== "/v1/web/google/callback" || status !== 303) return;
  // A sign-in started before the submissions page was retired may still return here.
  if (target === "/creator/") return "/account/";
  if (target === "/login/?error=google&next=creator") return "/login/?error=google";
  if (target === "/admin/") return target;
  if (/^\/account(?:\/(?:devices|wallet))?\/$/.test(target)
    || /^\/authorize\/\?request=[\w-]{43}$/.test(target)
    || /^\/login\/\?error=google(?:&next=(?:devices|wallet|admin|authorize&request=[\w-]{43}))?$/.test(target)) return target;
}

function replyHeaders(response: Response, path: string) {
  const headers = new Headers(privateHeaders);
  copyHeaders(response.headers, headers, ["content-type", "content-security-policy", "retry-after", "x-request-id"]);

  // Never follow an upstream redirect with the gateway secret. Expose only local
  // destinations for the OAuth callback and the administration root.
  if (response.status >= 300 && response.status < 400 && response.status !== 304) {
    const location = localRedirect(path, response.status, response.headers.get("location") ?? "");
    if (!location) return;
    headers.set("location", location);
  }

  // A successful callback clears one cookie and creates a second. Expires
  // contains a comma, so these headers must stay separate.
  const allowed = issuedCookies.get(path) ?? [];
  for (const cookie of response.headers.getSetCookie()) {
    if (allowed.some(name => cookie.startsWith(name + "=")) && !/;\s*Domain\s*=/i.test(cookie)) headers.append("set-cookie", cookie);
  }
  return headers;
}

export default async function middleware(request: Request) {
  const settings = gateway();
  if (!settings) return failure(503);
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (url.origin !== settings.site || (host !== null && host.toLowerCase() !== url.host)) return failure(403);
  if (!/^\/(?:admin|v1\/web)(?:\/[a-zA-Z0-9._-]+)*\/?$/.test(url.pathname)) return failure(404);
  const path = url.pathname.replace(/\/$/, "");
  const admin = path.startsWith("/admin/api/");
  const web = path.startsWith("/v1/web/");
  const callback = path === "/v1/web/google/callback";
  const write = request.method === "POST";
  if (write ? !(admin || web) : !["GET", "HEAD"].includes(request.method)) return failure(405);
  if (request.headers.has("authorization")) return failure(401);
  const origin = request.headers.get("origin");
  if ((write || origin !== null) && origin !== settings.site) return failure(403);
  if ((admin || web) && !callback && request.headers.get("sec-fetch-site") === "cross-site") return failure(403);
  if (write && request.headers.get("content-type")?.split(";")[0] !== "application/json") return failure(415);

  try {
    const cookie = admin ? staff : callback ? google : web ? reader : undefined;
    const response = await fetch(settings.api + url.pathname + url.search, {
      method: request.method,
      headers: forwardedHeaders(request, settings.secret, cookie),
      body: write ? await request.arrayBuffer() : undefined,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
    });
    const headers = replyHeaders(response, path);
    if (!headers) {
      await response.body?.cancel();
      return failure(502);
    }
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return failure(502);
  }
}
