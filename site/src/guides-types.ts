import type { Shot } from "./media";

export type GuideSlug =
  | "weread-to-obsidian"
  | "zlibrary-to-weread-kindle"
  | "bilingual-epub-reader"
  | "ai-reading-writing-xiaohongshu"
  | "deepseek-harness-plugins";

export interface GuideSection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  code?: string;
  shot?: Shot;
}

export interface GuideTable {
  caption: string;
  headers: string[];
  rows: string[][];
}

export interface GuideArticle {
  slug: GuideSlug;
  category: string;
  badge: string;
  updatedAt: string;
  readingMinutes: number;
  title: string;
  shortTitle: string;
  description: string;
  keywords: string[];
  /** Direct, citation-ready Answer-First summary optimized for GEO / AI extraction. */
  directAnswer: string;
  keyFacts: Array<{ label: string; value: string }>;
  heroShot: Shot;
  comparison?: GuideTable;
  howToName: string;
  howToSteps: Array<{ name: string; text: string }>;
  sections: GuideSection[];
  faqs: Array<{ q: string; a: string }>;
  relatedSlugs: GuideSlug[];
}

export interface GuidesIndexCopy {
  meta: {
    title: string;
    description: string;
  };
  eyebrow: string;
  title: string;
  lede: string;
  readGuide: string;
  minutesUnit: string;
  compareCardEyebrow: string;
  compareCardTitle: string;
  compareCardDesc: string;
  compareCardCta: string;
}
