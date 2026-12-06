// Shared build-time WebP assets processed by vite-imagetools.
// Originals stay in docs/screenshots and site/src/assets.
import appIcon from "@icons/256x256.png?w=144&format=webp";
import searchImg from "@shots/feature-1-search.png?w=640;1280&quality=82&format=webp&as=img";
import sendImg from "@shots/feature-2-send.png?w=616;1232&quality=82&format=webp&as=img";
import readerImg from "@shots/feature-3-reader.png?w=860;1720&quality=82&format=webp&as=img";
import themesImg from "@shots/feature-3-reader-themes.jpg?w=780;1560&quality=82&format=webp&as=img";
import askImg from "@shots/feature-4-ask.png?w=394;788&quality=82&format=webp&as=img";
import visualImg from "@shots/feature-5-visual.png?w=860;1720&quality=82&format=webp&as=img";
import obsidianImg from "@shots/feature-6-obsidian.jpg?w=1000;2000&quality=82&format=webp&as=img";
import guardImg from "@shots/feature-7-guard.png?w=780&quality=82&format=webp&as=img";
import heroDaySet from "./assets/hero-day.jpg?w=960;1440;2000&quality=82&format=webp&as=srcset";
import heroDay from "./assets/hero-day.jpg?w=1440&quality=82&format=webp";
import heroNightSet from "./assets/hero-night.jpg?w=960;1440;2000&quality=82&format=webp&as=srcset";
import heroNight from "./assets/hero-night.jpg?w=1440&quality=82&format=webp";

export type Shot = typeof searchImg & {
  alt: string;
  /** Maximum width at which the screenshot is displayed. */
  displayWidth: number;
};

export const APP_ICON = appIcon;
export const HERO_MEDIA = {
  day: heroDay,
  daySet: heroDaySet,
  night: heroNight,
  nightSet: heroNightSet,
};

export const IMG = {
  search: { ...searchImg, displayWidth: 640 },
  send: { ...sendImg, displayWidth: 616 },
  reader: { ...readerImg, displayWidth: 860 },
  themes: { ...themesImg, displayWidth: 780 },
  ask: { ...askImg, displayWidth: 394 },
  visual: { ...visualImg, displayWidth: 860 },
  obsidian: { ...obsidianImg, displayWidth: 1000 },
  guard: { ...guardImg, displayWidth: 720 },
};
