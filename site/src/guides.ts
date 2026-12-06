import type { Lang } from "./i18n";
import { GUIDES_EN } from "./guides-en";
import { GUIDES_ZH } from "./guides-zh";
import type { GuideArticle, GuideSlug, GuidesIndexCopy } from "./guides-types";

export type { GuideArticle, GuideSection, GuideSlug, GuideTable, GuidesIndexCopy } from "./guides-types";

export const GUIDE_SLUGS: readonly GuideSlug[] = [
  "weread-to-obsidian",
  "zlibrary-to-weread-kindle",
  "bilingual-epub-reader",
  "ai-reading-writing-xiaohongshu",
  "deepseek-harness-plugins",
] as const;

export const GUIDES_BY_LANG: Record<Lang, GuideArticle[]> = {
  zh: GUIDES_ZH,
  en: GUIDES_EN,
};

export function getGuide(lang: Lang, slug: GuideSlug): GuideArticle {
  const found = GUIDES_BY_LANG[lang].find((item) => item.slug === slug);
  if (!found) throw new Error(`Unknown guide slug "${slug}" for lang "${lang}"`);
  return found;
}

export const GUIDES_INDEX_COPY: Record<Lang, GuidesIndexCopy> = {
  zh: {
    meta: {
      title: "使用指南与深度工作流 · 点点读书 diandianreading",
      description:
        "点点读书（diandianreading）完整场景指南：微信读书与 Kindle 无损导出 Obsidian、Z-Library 一键传书、本地 EPUB 中英双语对照阅读、去 AI 味书评与小红书 3:4 配图、DeepSeek Harness 插件与安全架构。",
    },
    eyebrow: "场景指南 · GUIDES",
    title: "把阅读的每一步，串成顺手的工作流",
    lede: "无论你是想把微信读书划线无损沉淀进 Obsidian、免命令行搜书传书、离线双语读英文原版 EPUB，还是用 STYLE.md 写出没有 AI 腔的书评和 3:4 小红书配图，这里都有基于真实功能的完整指南。",
    readGuide: "阅读完整指南",
    minutesUnit: "分钟阅读",
    compareCardEyebrow: "还在犹豫是否适合自己？",
    compareCardTitle: "查看完整方案对比：点点读书 vs 微信读书插件、Readwise、Calibre 与拼装工具链",
    compareCardDesc: "包含工作流差异矩阵、macOS / Windows / Linux 跨平台支持明细，以及坦诚的适用与不适用人群判断。",
    compareCardCta: "查看方案对比",
  },
  en: {
    meta: {
      title: "Guides & Reading Workflows · diandianreading (点点读书)",
      description:
        "Step-by-step workflows for diandianreading: lossless WeRead & Kindle export to Obsidian, zero-CLI ebook routing, local bilingual EPUB reading, STYLE.md writing and 3:4 book cards, and DeepSeek Harness plugin security.",
    },
    eyebrow: "WORKFLOW GUIDES · GUIDES",
    title: "Deep workflows for every stage of reading",
    lede: "From syncing WeRead and Kindle highlights losslessly into Obsidian to bilingual local EPUB reading, anti-cliché writing with STYLE.md, visual book cards, and DeepSeek Harness plugin development.",
    readGuide: "Read full guide",
    minutesUnit: "min read",
    compareCardEyebrow: "Comparing options?",
    compareCardTitle: "diandianreading vs WeRead Obsidian plugins, Readwise, Calibre & DIY stacks",
    compareCardDesc: "Side-by-side workflow comparison, macOS / Windows / Linux support matrix, and an honest fit check.",
    compareCardCta: "View comparison",
  },
};
