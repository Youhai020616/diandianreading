import { useCallback, useEffect, useState } from "react";

export type Theme = "day" | "night";
const KEY = "diandian-site-theme";

/** `?theme=night|day` wins (handy for sharing and screenshots), then the last choice, then the system. */
export function detectClientTheme(): Theme {
  if (typeof window === "undefined") return "day";
  try {
    const param = new URLSearchParams(window.location.search).get("theme");
    if (param === "night" || param === "dark") return "night";
    if (param === "day" || param === "light") return "day";
    const saved = window.localStorage.getItem(KEY);
    if (saved === "night" || saved === "day") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day";
  } catch {
    return "day";
  }
}

/**
 * Starts as "day" during SSR and the initial hydration pass so React hydration never mismatches.
 * The inline <head> script already applies `.dark` before first paint to prevent any white flash,
 * and this effect synchronizes React state right after mount.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>("day");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const detected = detectClientTheme();
    setTheme(detected);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "night");
    root.style.colorScheme = theme === "night" ? "dark" : "light";
  }, [theme, hydrated]);

  const choose = useCallback((next: Theme) => {
    setTheme(next);
    setHydrated(true);
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  return { theme, choose };
}
