import assert from "node:assert/strict";
import test from "node:test";
import middleware, { config } from "../middleware.ts";

const site = "https://diandianreading.com";
const api = "https://api.diandianreading.com";
const secret = "g".repeat(32);
const staff = "__Secure-dd-staff=staff";
const reader = "__Secure-dd-reader=reader";
const google = "__Host-dd-google=google";
const cookie = [staff, reader, google, "unrelated=value"].join("; ");
const post = { origin: site, "content-type": "application/json" };
const request = (path, headers = {}, method = "GET") =>
  new Request(site + path, { headers, method, body: method === "POST" ? '{"test":true}' : undefined });

test.beforeEach(t => {
  process.env.VERCEL_ENV = "production";
  process.env.DD_GATEWAY_SECRET = secret;
  delete process.env.DD_ORIGIN;
  delete process.env.DD_API_ORIGIN;
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true }));
});

test("only the two private trees reach the configured API, with path and query intact", async () => {
  assert.deepEqual(config, { runtime: "nodejs", matcher: ["/admin/:path*", "/v1/web/:path*"] });
  const path = "/v1/web/wallet/?cursor=a%2Fb%2Bc&x=1&x=2";
  const res = await middleware(request(path, {
    cookie,
    host: "diandianreading.com",
    "x-dd-gateway": "client",
    "x-dd-client-ip": "192.0.2.10",
    "x-forwarded-for": "192.0.2.10",
    "x-vercel-forwarded-for": "2001:db8::1",
    "x-forwarded-host": "example.invalid",
  }));
  assert.equal(res.status, 200);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, api + path);
  assert.equal(options.redirect, "manual");
  assert.equal(options.cache, "no-store");
  assert.deepEqual(Object.fromEntries(options.headers), {
    cookie: reader,
    "x-dd-gateway": secret,
    "x-dd-client-ip": "2001:db8::1",
  });
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  assert.equal(res.headers.get("x-dd-gateway"), null);
});

test("staff APIs retain only staff cookies, JSON, CSRF and idempotency headers", async () => {
  const path = "/admin/api/users/id/eligibility/";
  const res = await middleware(request(path, {
    ...post, cookie, "x-csrf-token": "csrf", "idempotency-key": "key", "x-dd-client-ip": "192.0.2.10",
  }, "POST"));
  assert.equal(res.status, 200);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, api + path);
  assert.equal(options.method, "POST");
  assert.equal(new TextDecoder().decode(options.body), '{"test":true}');
  assert.deepEqual(Object.fromEntries(options.headers), {
    ...post, cookie: staff, "x-csrf-token": "csrf", "idempotency-key": "key", "x-dd-gateway": secret,
  });
});

test("static admin responses preserve CSP, content types and binary data without ambient cookies", async () => {
  const csp = "default-src 'self'; frame-ancestors 'none'";
  fetch.mock.mockImplementation(async () => new Response(new Uint8Array([0, 255]), { headers: {
    "content-type": "image/png", "content-security-policy": csp, "x-dd-gateway": secret,
    "cache-control": "public", "set-cookie": staff, "access-control-allow-origin": "*",
  }}));
  const res = await middleware(request("/admin/assets/icon.png", { cookie }));
  assert.equal(fetch.mock.calls[0].arguments[1].headers.has("cookie"), false);
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [0, 255]);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.equal(res.headers.get("content-security-policy"), csp);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  for (const key of ["x-dd-gateway", "set-cookie", "access-control-allow-origin"]) assert.equal(res.headers.has(key), false);
});

test("OAuth accepts a cross-site navigation and preserves both Set-Cookie fields and the local 303", async () => {
  const location = "/authorize/?request=" + "a".repeat(43);
  const clear = "__Host-dd-google=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=Lax; Path=/";
  const login = reader + "; HttpOnly; Secure; SameSite=Strict; Path=/v1/web/";
  const headers = new Headers({ location });
  for (const field of [clear, login, staff, reader + "; Domain=example.invalid", "unrelated=ignored"]) {
    headers.append("set-cookie", field);
  }
  fetch.mock.mockImplementation(async () => new Response(null, { status: 303, headers }));
  const res = await middleware(request("/v1/web/google/callback/?code=opaque", { cookie, "sec-fetch-site": "cross-site" }));
  assert.equal(fetch.mock.calls.length, 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, api + "/v1/web/google/callback/?code=opaque");
  assert.equal(options.redirect, "manual");
  assert.equal(options.headers.get("cookie"), google);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), location);
  assert.deepEqual(res.headers.getSetCookie(), [clear, login]);
  headers.set("location", "/login/?error=google&next=authorize&request=" + "a".repeat(43));
  assert.equal((await middleware(request("/v1/web/google/callback/"))).headers.get("location"), headers.get("location"));
});

test("pending Google sign-ins targeting the retired page finish at the account or retry login", async () => {
  for (const [location, destination] of [
    ["/creator/", "/account/"],
    ["/login/?error=google&next=creator", "/login/?error=google"],
  ]) {
    fetch.mock.mockImplementation(async () => new Response(null, { status: 303, headers: { location } }));
    const res = await middleware(request("/v1/web/google/callback/"));
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), destination);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
  }
});

test("each sign-in endpoint can only issue its own host-scoped cookie", async () => {
  const cookies = [google + "; Secure; Path=/", reader + "; Secure; Path=/v1/web/", staff + "; Secure; Path=/admin/"];
  fetch.mock.mockImplementation(async () =>
    new Response(null, { status: 204, headers: cookies.map(value => ["set-cookie", value]) }));
  for (const [index, path] of ["/v1/web/google/start/", "/v1/web/verify/", "/admin/api/auth/start/"].entries()) {
    const res = await middleware(request(path, post, "POST"));
    assert.equal(res.status, 204);
    assert.deepEqual(res.headers.getSetCookie(), [cookies[index]]);
  }
  const enter = await middleware(request("/v1/web/admin/enter/", { ...post, cookie, "x-csrf-token": "csrf" }, "POST"));
  assert.equal(enter.status, 204);
  assert.deepEqual(enter.headers.getSetCookie(), [cookies[2]]);
  assert.equal(fetch.mock.calls.at(-1).arguments[1].headers.get("cookie"), reader);
});

test("reject foreign hosts, cross-origin writes, unrelated paths and inappropriate credentials without contacting the API", async () => {
  for (const bad of [
    new Request("https://example.invalid/admin/"), new Request("http://diandianreading.com/admin/"),
    request("/admin/", { host: "example.invalid" }), request("/administrator/"), request("/v1/webhook/"),
    request("/admin//other"), request("/v1/web/%2f"), request("/admin/../health"), request("/market/v1/catalog.json"),
    request("/v1/web/verify/", {}, "POST"), request("/admin/api/auth/start/", { ...post, origin: "https://example.invalid" }, "POST"),
    request("/v1/web/logout/", { ...post, "content-type": "text/plain" }, "POST"),
    request("/v1/web/session/", { "sec-fetch-site": "cross-site" }), request("/admin/", {}, "DELETE"),
    request("/v1/web/session/", { authorization: "Bearer not-a-browser-session" }),
  ]) {
    const response = await middleware(bad);
    assert.ok(response.status >= 400 && response.status < 500);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  assert.equal(fetch.mock.calls.length, 0);
});

test("the production website can use only its pinned API hosts", async () => {
  process.env.DD_API_ORIGIN = "https://unrelated.vercel.app";
  assert.equal((await middleware(request("/admin/"))).status, 503);
  process.env.DD_API_ORIGIN = "https://diandianreading-api.vercel.app";
  assert.equal((await middleware(request("/admin/"))).status, 200);
  assert.equal(fetch.mock.calls[0].arguments[0], process.env.DD_API_ORIGIN + "/admin/");
  process.env.VERCEL_ENV = "preview";
  process.env.DD_ORIGIN = "https://preview.example.invalid";
  assert.equal((await middleware(new Request(process.env.DD_ORIGIN + "/admin/"))).status, 503);
  assert.equal(fetch.mock.calls.length, 1);
});

test("preview requires an isolated HTTPS pair, and missing or weak secrets fail closed", async () => {
  delete process.env.DD_GATEWAY_SECRET;
  assert.equal((await middleware(request("/admin/"))).status, 503);
  process.env.DD_GATEWAY_SECRET = "x".repeat(31);
  assert.equal((await middleware(request("/admin/"))).status, 503);
  process.env.DD_GATEWAY_SECRET = secret;
  process.env.VERCEL_ENV = "preview";
  assert.equal((await middleware(request("/admin/"))).status, 503);
  process.env.DD_ORIGIN = "https://preview.example.invalid";
  const preview = new Request(process.env.DD_ORIGIN + "/admin/");
  for (const value of [api, site, "http://api.example.invalid", "https://api.example.invalid/path",
    "https://user@api.example.invalid", "https://cdn.diandianreading.com", process.env.DD_ORIGIN]) {
    process.env.DD_API_ORIGIN = value;
    assert.equal((await middleware(preview)).status, 503);
  }
  process.env.DD_API_ORIGIN = "https://api.example.invalid";
  assert.equal((await middleware(request("/admin/"))).status, 403);
  assert.equal(fetch.mock.calls.length, 0);
  assert.equal((await middleware(preview)).status, 200);
  assert.equal(fetch.mock.calls[0].arguments[0], process.env.DD_API_ORIGIN + "/admin/");
});

test("upstream redirects cannot send credentials away, and upstream errors stay private", async () => {
  for (const location of ["//example.invalid/", "https://example.invalid/", "/other/", "/login/\\example.invalid",
    "/account/?code=private", "/login/?error=google&token=private",
    "/creator/?code=private", "/login/?error=google&next=creator&token=private"]) {
    fetch.mock.mockImplementation(async () => new Response(null, { status: 303, headers: { location, "set-cookie": google } }));
    const response = await middleware(request("/v1/web/google/callback/"));
    assert.equal(response.status, 502);
    assert.equal(response.headers.has("location"), false);
    assert.equal(response.headers.has("set-cookie"), false);
  }
  fetch.mock.mockImplementation(async () => { throw new Error(secret); });
  const response = await middleware(request("/admin/"));
  assert.equal(response.status, 502);
  assert.equal(await response.text(), "");
});
