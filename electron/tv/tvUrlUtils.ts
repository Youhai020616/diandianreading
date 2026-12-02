import { normalizeAllowedWebUrl } from "../browser/urlPolicy";

export function normalizeTvWebUrl(raw: string): string {
  const normalized = normalizeAllowedWebUrl(raw);
  if (normalized.startsWith("data:")) {
    throw new Error("电视浏览器仅支持 http:// 或 https:// 网址");
  }
  return normalized;
}

export function deriveChannelNameFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, "");
    const firstPart = host.split(".")[0] || host;
    if (firstPart.length <= 2) return host;
    return firstPart.toUpperCase() === firstPart
      ? firstPart
      : firstPart[0]!.toUpperCase() + firstPart.slice(1);
  } catch {
    return "自选频道";
  }
}
