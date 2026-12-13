import type { Lang } from "../i18n";

// These shells share a client entry. Keep them out of the public SSG and feeds.
export const accountPaths = {
  login: "/login/",
  authorize: "/authorize/",
  account: "/account/",
  devices: "/account/devices/",
  wallet: "/account/wallet/",
} as const;

export type AccountPage = keyof typeof accountPaths;
export const accountPages = Object.keys(accountPaths) as AccountPage[];
export const titles: Record<AccountPage, Record<Lang, string>> = {
  login: { zh: "登录", en: "Sign in" },
  authorize: { zh: "授权桌面端登录", en: "Authorize desktop sign-in" },
  account: { zh: "个人中心", en: "My account" },
  devices: { zh: "设备管理", en: "Devices" },
  wallet: { zh: "我的钱包", en: "Wallet" },
};

export function accountPage(path: string) {
  return accountPages.find(page => {
    const route = accountPaths[page];
    return path === route || path === route.slice(0, -1) || path === route + "index.html";
  });
}

export function accountHref(page: AccountPage, lang: Lang) {
  return accountPaths[page] + (lang === "en" ? "?lang=en" : "");
}

export type Section = Exclude<AccountPage, "login" | "authorize">;

export function accountSection(path: string): Section | undefined {
  const page = accountPage(path);
  if (page !== "login" && page !== "authorize") return page;
}

export type Intent =
  | { page: Section }
  | { page: "authorize"; request: string }
  | { page: "admin" };

export function googleSignInFailed(page: AccountPage, query: URLSearchParams) {
  const errors = query.getAll("error");
  return page === "login" && errors.length === 1 && errors[0] === "google";
}

export function readIntent(page: AccountPage, query: URLSearchParams): Intent | null {
  const next = query.getAll("next");
  if (page === "login" && next.length === 1 && next[0] === "admin") {
    return { page: "admin" };
  }
  const target = page !== "login" ? page
    : accountPages.find(key => key !== "login" && next.length === 1 && key === next[0]);
  if (target === "authorize") {
    const requests = query.getAll("request");
    if (requests.length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(requests[0]!)) return null;
    for (const key of query.keys()) {
      if (key === "error" && googleSignInFailed(page, query)) continue;
      if (key !== "request" && key !== "lang" && !(page === "login" && key === "next")) return null;
    }
    return { page: target, request: requests[0] };
  }
  return { page: target && target !== "login" ? target : "account" };
}

export function intentHref(intent: Intent, lang?: Lang, login = false) {
  if (intent.page === "admin") {
    if (!login) return "/admin/";
    return lang === "en" ? "/login/?next=admin&lang=en" : "/login/?next=admin";
  }
  const query = new URLSearchParams();
  if (login && intent.page !== "account") query.set("next", intent.page);
  if (intent.page === "authorize") query.set("request", intent.request);
  if (lang === "en") query.set("lang", lang);
  const path = accountPaths[login ? "login" : intent.page];
  return query.size ? path + "?" + query.toString() : path;
}

// Only follow the canonical Supabase Google endpoint returned by our own API.
export function googleAuthorization(value: unknown): string | null {
  if (typeof value !== "string" ||
    !/^https:\/\/[a-z0-9]{20}\.supabase\.co\/auth\/v1\/authorize\?provider=google(?:&[^\s#\\]+)?$/.test(value)) return null;
  return new URL(value).searchParams.getAll("provider").length === 1 ? value : null;
}

// A completed decision may only return to the desktop's exact loopback callback.
// Validate the *raw* string first. URL parsing alone would normalize other hosts and paths.
export function desktopCallback(value: unknown, decision: "allow" | "deny"): string | null {
  if (typeof value !== "string") return null;
  const match = /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})\/callback\?state=[A-Za-z0-9_-]{43}&(code=[A-Za-z0-9_-]{43}|error=access_denied)$/.exec(value);
  if (!match || Number(match[1]) < 1024 || Number(match[1]) > 65535) return null;
  if (match[2].startsWith("code=") !== (decision === "allow")) return null;
  return value;
}
