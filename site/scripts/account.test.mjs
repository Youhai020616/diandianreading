import assert from "node:assert/strict";
import test from "node:test";
import { api, ApiError } from "../src/account/api.ts";
import {
  accountPage, accountPaths, accountSection, desktopCallback, googleAuthorization, googleSignInFailed, intentHref, readIntent,
} from "../src/account/routes.ts";

const request = "A_-".repeat(14) + "z";
const state = "a".repeat(43);
const code = "b".repeat(43);
const google = "https://abcdefghij1234567890.supabase.co/auth/v1/authorize?provider=google";

test("only the five account shells and their static aliases are recognized", () => {
  for (const [page, path] of Object.entries(accountPaths)) {
    assert.equal(accountPage(path), page);
    assert.equal(accountPage(path.slice(0, -1)), page);
    assert.equal(accountPage(path + "index.html"), page);
  }
  for (const path of ["/", "/account//", "/account/unknown", "/v1/web/session/", "/admin/", "/market/", "/creator/", "/creator", "/creator/index.html"]) {
    assert.equal(accountPage(path), undefined);
  }
});

test("only signed-in account sections participate in sidebar history", () => {
  assert.deepEqual(Object.values(accountPaths).map(accountSection), [undefined, undefined, "account", "devices", "wallet"]);
  assert.equal(accountSection("/account/devices/index.html"), "devices");
  assert.equal(accountSection("/account/wallet"), "wallet");
  for (const path of ["/login", "/authorize/index.html", "/creator/", "/account/unknown/", "//example.invalid/"]) {
    assert.equal(accountSection(path), undefined);
  }
});

test("sign-in preserves only a known destination and a single well-formed authorization request", () => {
  for (const [page, path] of Object.entries(accountPaths)) {
    if (page === "login") continue;
    const intent = readIntent(page, new URLSearchParams(page === "authorize" ? { request } : {}));
    const login = new URL(intentHref(intent, "en", true), "https://example.invalid");
    assert.equal(login.pathname, "/login/");
    assert.equal(login.searchParams.get("lang"), "en");
    const next = readIntent("login", login.searchParams);
    assert.deepEqual(next, intent);
    assert.equal(intentHref(next, "zh"), path + (page === "authorize" ? "?request=" + request : ""));
  }
  for (const query of ["next=creator", "next=https://example.invalid", "next=//example.invalid", "next=__proto__", "next=wallet&next=devices", "redirect=/other", "next=login"]) {
    assert.equal(intentHref(readIntent("login", new URLSearchParams(query)), "zh"), "/account/");
  }
  const adminIntent = readIntent("login", new URLSearchParams("next=admin"));
  assert.deepEqual(adminIntent, { page: "admin" });
  assert.equal(intentHref(adminIntent, "zh"), "/admin/");
  assert.equal(intentHref(adminIntent, "en", true), "/login/?next=admin&lang=en");
  for (const query of ["", "request=", "request=" + request.slice(1), "request=" + request + "x",
    "request=" + request + "&request=" + request, "request=" + request + "&redirect=https://example.invalid",
    "request=" + request.slice(1) + "%2B"]) {
    assert.equal(readIntent("authorize", new URLSearchParams(query)), null);
    assert.equal(readIntent("login", new URLSearchParams("next=authorize&" + query)), null);
  }
});

test("Google cancellation preserves only the validated login destination, including desktop requests", () => {
  for (const [page, path] of Object.entries(accountPaths)) {
    if (page === "login") continue;
    const query = new URLSearchParams({ error: "google", lang: "en" });
    if (page !== "account") query.set("next", page);
    if (page === "authorize") query.set("request", request);
    assert.equal(googleSignInFailed("login", query), true);
    assert.equal(googleSignInFailed("authorize", query), false);
    const intent = readIntent("login", query);
    const canonical = path + (page === "authorize" ? "?request=" + request : "");
    assert.equal(intentHref(intent), canonical);
    assert.equal(intentHref(intent, "en"), canonical + (page === "authorize" ? "&" : "?") + "lang=en");
    assert.equal(intentHref(intent, "en", true).includes("error"), false);
  }
  for (const error of ["error=", "error=other", "error=google&error=google", "error=google&url=https://example.invalid"]) {
    const query = new URLSearchParams("next=authorize&request=" + request + "&" + error);
    assert.equal(readIntent("login", query), null);
  }
  assert.equal(readIntent("authorize", new URLSearchParams({ request, error: "google" })), null);
  assert.equal(readIntent("login", new URLSearchParams({ next: "authorize", error: "google" })), null);
  assert.equal(intentHref(readIntent("login", new URLSearchParams({ next: "//example.invalid", error: "google" }))), "/account/");
});

test("only an unambiguous Google provider on a canonical HTTPS Supabase authorize endpoint is navigable", () => {
  const full = google + "&redirect_to=https%3A%2F%2Fexample.invalid%2Fcallback&code_challenge=" + code + "&code_challenge_method=s256";
  assert.equal(googleAuthorization(google), google);
  assert.equal(googleAuthorization(full), full);
  for (const value of [null, undefined, {}, [google], "javascript:void(0)", google.slice(6),
    google.replace("https:", "http:"), google.replace("abc", "Abc"), google.replace("abc", "ab"),
    google.replace("abc", "abcd"), google.replace("abc", "ab-"), google.replace("abc", "user@abc"),
    google.replace(".co/", ".co:443/"), google.replace(".co/", ".co@example.invalid/"),
    google.replace(".co/", ".co.example.invalid/"), google.replace("/v1/", "/v2/../v1/"),
    google.replace("authorize?", "authorize/?"), google.replace("authorize?", "token?"),
    google.replace("provider", "other"), google.replace("google", "github"), google + "x",
    google + "&provider=github", google + "&prov%69der=google", full + "#token", full + "\n"]) {
    assert.equal(googleAuthorization(value), null);
  }
});

test("only explicit provider switches enable sign-in, failures remain retryable", async t => {
  const signal = new AbortController().signal;
  const emailOnly = { google: false, email: true };
  const both = { google: true, email: true };
  const googleOnly = { google: true, email: false };
  const disabled = { google: false, email: false };
  const { mock } = t.mock.method(globalThis, "fetch");
  for (const body of [emailOnly, both, googleOnly, disabled]) {
    mock.mockImplementation(async () => Response.json(body));
    assert.deepEqual(await api.providers(signal), body);
  }
  for (const body of [{}, null, { google: "true" }, { google: true }, { email: false }]) {
    mock.mockImplementation(async () => Response.json(body));
    await assert.rejects(api.providers(signal), { status: 502 });
  }
  for (const failure of [async () => new Response(null, { status: 404 }), async () => new Response("invalid"),
    async () => { throw new Error("offline"); }]) {
    mock.mockImplementation(failure);
    await assert.rejects(api.providers(signal));
  }
});

test("the decision and raw loopback URL must agree, without extra fields, alternate hosts or normalized paths", () => {
  const allow = "http://127.0.0.1:1024/callback?state=" + state + "&code=" + code;
  const deny = "http://127.0.0.1:65535/callback?state=" + state + "&error=access_denied";
  assert.equal(desktopCallback(allow, "allow"), allow);
  assert.equal(desktopCallback(deny, "deny"), deny);
  assert.equal(desktopCallback(allow, "deny"), null);
  assert.equal(desktopCallback(deny, "allow"), null);
  for (const value of [undefined, {}, null, [allow], allow.replace("http:", "https:"), allow.replace("1024", "1023"),
    allow.replace("1024", "65536"), allow.replace("1024", "01024"), allow.replace("127.0.0.1", "localhost"),
    allow.replace("127.0.0.1", "127.1"), allow.replace("127.0.0.1", "127.0.0.1@example.invalid"),
    allow.replace("callback", "other/../callback"), allow.replace(state, "x"), allow.slice(0, -1),
    allow + "&code=" + code, allow + "#fragment", allow + "\n", allow.replace("state=", "st%61te=")]) {
    assert.equal(desktopCallback(value, "allow"), null);
  }
});

test("the web client isolates the session, disables caching and redirects, and sends CSRF with authenticated POSTs", async t => {
  const signal = new AbortController().signal;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (path, options) => {
    calls.push({ path, ...options });
    if (path.endsWith("/google/start/")) return Response.json({ url: google });
    if (path.endsWith("/verify/")) return Response.json({ user: { id: "demo", email: "demo@example.invalid", aiInvited: false }, csrf: "fake" });
    if (path === "/v1/web/providers/") return Response.json({ google: true, email: false });
    if (options.method === "GET") return Response.json({ items: [], entries: [] });
    return Response.json({ ok: true });
  });
  await api.code("demo@example.invalid");
  await api.verify("demo@example.invalid", "000000");
  await api.authorization(request, signal);
  await api.decide(request, "deny", "fake");
  await api.devices(signal);
  await api.revoke("sample", "fake");
  await api.wallet(signal, "next&entry=1");
  await api.redeem("a".repeat(32), "fake", "idem-1");
  await api.logout("fake");
  await api.providers(signal);
  const returnTo = intentHref(readIntent("login", new URLSearchParams({ next: "authorize", request, lang: "en" })));
  assert.deepEqual(await api.startGoogle(returnTo), { url: google });
  assert.deepEqual(calls.map(call => call.path), [
    "/v1/web/code/", "/v1/web/verify/", "/v1/web/authorize/?request=" + request, "/v1/web/authorize/",
    "/v1/web/devices/", "/v1/web/devices/revoke/", "/v1/web/wallet/?cursor=next%26entry%3D1",
    "/v1/web/wallet/redeem/", "/v1/web/logout/", "/v1/web/providers/", "/v1/web/google/start/",
  ]);
  for (const call of calls) {
    assert.equal(call.mode, "same-origin");
    assert.equal(call.credentials, "same-origin");
    assert.equal(call.cache, "no-store");
    assert.equal(call.redirect, "error");
    assert.equal(call.referrerPolicy, "no-referrer");
    if (call.method === "POST") {
      assert.equal(call.headers["Content-Type"], "application/json");
      const publicPost = ["/v1/web/code/", "/v1/web/verify/", "/v1/web/google/start/"].includes(call.path);
      assert.equal(call.headers["x-csrf-token"], publicPost ? undefined : "fake");
    }
  }
  assert.deepEqual(JSON.parse(calls[3].body), { requestId: request, decision: "deny" });
  assert.deepEqual(JSON.parse(calls[7].body), { code: "a".repeat(32) });
  assert.equal(calls[7].headers["Idempotency-Key"], "idem-1");
  assert.equal(calls.at(-2).method, "GET");
  assert.equal(calls.at(-1).method, "POST");
  assert.deepEqual(JSON.parse(calls.at(-1).body), { returnTo: "/authorize/?request=" + request });
});

test("only a session 401 means signed out", async t => {
  const signal = new AbortController().signal;
  t.mock.method(globalThis, "fetch", async () => Response.json({}, { status: 401 }));
  assert.equal(await api.session(signal), null);
  await assert.rejects(api.verify("demo@example.invalid", "000000"), error => error instanceof ApiError && error.status === 401);
  fetch.mock.mockImplementation(async () => Response.json({}, { status: 503 }));
  await assert.rejects(api.session(signal), error => error instanceof ApiError && error.status === 503);
  fetch.mock.mockImplementation(async () => Response.json({ user: {} }));
  for (const load of [api.session, api.devices, api.wallet]) {
    await assert.rejects(load(signal), error => error instanceof ApiError && error.status === 502);
  }
});
