import type { Lang } from "../i18n";

export const SESSION_CHANNEL_NAME = "diandian-web-session";

let cachedChannel: BroadcastChannel | null | undefined;

export function getSessionChannel(): BroadcastChannel | null {
  if (cachedChannel !== undefined) return cachedChannel;
  cachedChannel =
    typeof window !== "undefined" && "BroadcastChannel" in window
      ? new BroadcastChannel(SESSION_CHANNEL_NAME)
      : null;
  return cachedChannel;
}

export function broadcastSessionChange() {
  getSessionChannel()?.postMessage("changed");
}

/** Amounts are integer milli-bean strings. Avoid floating point rounding for large balances. */
export function formatBeans(value: string, signed = false): string {
  if (typeof value !== "string" || !/^-?\d+$/.test(value)) return "—";
  const number = value.replace(/^-/, "").padStart(4, "0");
  const sign = value.startsWith("-") ? "−" : signed && value !== "0" ? "+" : "";
  return sign + number.slice(0, -3) + "." + number.slice(-3);
}

export function displayHandle(email: string): string {
  const local = email.split("@")[0]?.trim() || email;
  return local.length > 18 ? local.slice(0, 17) + "…" : local;
}

export function avatarInitial(email: string): string {
  const clean = email.trim();
  if (!clean) return "D";
  return clean[0]!.toUpperCase();
}

export function formatDateTime(value: string, lang: Lang): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return new Date(time).toLocaleString(lang === "zh" ? "zh-CN" : "en", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatShortDateTime(value: string, lang: Lang): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return new Date(time).toLocaleString(lang === "zh" ? "zh-CN" : "en", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function remainingTimeLabel(expiresAt: string, lang: Lang): string {
  const ms = Date.parse(expiresAt) - Date.now();
  if (Number.isNaN(ms)) return "";
  if (ms <= 0) return lang === "zh" ? "即将过期" : "Expiring soon";
  const hours = Math.ceil(ms / 3_600_000);
  if (hours < 24) {
    return lang === "zh" ? `约 ${hours} 小时后到期` : `Expires in ~${hours}h`;
  }
  const days = Math.ceil(hours / 24);
  return lang === "zh" ? `还剩 ${days} 天` : `${days}d left`;
}
