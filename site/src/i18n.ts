export type Lang = "zh" | "en";

const KEY = "diandian-site-lang";

export function saveLangPreference(lang: Lang) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, lang);
  } catch {
    // Ignore storage errors in private browsing modes.
  }
}

/** Legacy query param compatibility (`/?lang=en#download` -> `/en/#download`). */
export function resolveLegacyLangQuery(search: string): Lang | null {
  const param = new URLSearchParams(search).get("lang");
  if (param === "en" || param === "zh") return param;
  return null;
}
