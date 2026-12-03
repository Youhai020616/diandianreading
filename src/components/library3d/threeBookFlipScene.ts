import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { BookGuideContent } from "../../types/desktop";
import type { Library3DBook } from "./libraryBookModel";
import { BookFoleyAudio } from "./bookFoleyAudio";
import {
  createBookBackCoverTexture,
  createEditorialFrontCoverMaps,
  extractPaletteFromCoverImage,
  getBookBasePalette,
} from "./bookshopTextures";

export interface GuideBookPageContent {
  kind: "front-cover" | "title-page" | "guide" | "cta" | "back-cover";
  label: string;
  /** Concise label displayed on the bottom spread pill for the spread containing this right-hand page. */
  spreadLabel?: string;
  eyebrow?: string;
  heading?: string;
  tagline?: string;
  tags?: readonly string[];
  paragraphs?: readonly string[];
  items?: ReadonlyArray<{ title: string; detail: string }>;
  tocItems?: readonly string[];
  quoteBox?: { text: string; caption?: string };
  footnote?: string;
  loading?: boolean;
  metaRows?: ReadonlyArray<{ label: string; value: string }>;
  pageNumber?: number;
}

export interface BuildGuideBookSheetsOptions {
  guide?: BookGuideContent | null;
  loading?: boolean;
}

export interface GuideBookSheetSpec {
  sheetIndex: number;
  front: GuideBookPageContent;
  back: GuideBookPageContent;
}

export interface ThreeBookFlipCallbacks {
  onPageChange?: (page: number, totalPages: number) => void;
}

const PAGE_WIDTH = 1.28;
const PAGE_HEIGHT = 1.71;
const PAGE_DEPTH = 0.0034;
const PAGE_SEGMENTS = 30;
const SEGMENT_WIDTH = PAGE_WIDTH / PAGE_SEGMENTS;

const EASING_FACTOR = 0.52;
const EASING_FACTOR_FOLD = 0.34;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Cover load failed"));
    img.src = src;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean || maxLines <= 0) return [];
  // Keep ASCII word runs intact when wrapping mixed Chinese/English prose
  const tokens = clean.match(/[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*\s*|./gu) ?? Array.from(clean);
  const lines: string[] = [];
  let line = "";
  for (const token of tokens) {
    const next = line + token;
    if (ctx.measureText(next).width > maxWidth && line.length > 0) {
      lines.push(line.trimEnd());
      line = token.trimStart();
      if (lines.length >= maxLines) {
        const last = lines[lines.length - 1]!;
        lines[lines.length - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : `${last}…`;
        return lines;
      }
      // If a single long ASCII token exceeds maxWidth on its own, fall back to char splitting
      while (ctx.measureText(line).width > maxWidth && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > maxWidth) cut -= 1;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
        if (lines.length >= maxLines) {
          const last = lines[lines.length - 1]!;
          lines[lines.length - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : `${last}…`;
          return lines;
        }
      }
    } else {
      line = next;
    }
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

function splitDescriptionParagraphs(raw: string, maxParagraphs = 3): string[] {
  const trimmed = raw.replace(/\r\n/g, "\n").trim();
  if (!trimmed) return [];
  const explicit = trimmed
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (explicit.length >= 2) return explicit.slice(0, maxParagraphs);
  const single = explicit[0] ?? trimmed;
  if (single.length <= 96) return [single];
  const sentences = single.match(/[^。！？!?]+[。！？!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [single];
  if (sentences.length <= 2) return [single];
  const out: string[] = [];
  let acc = "";
  const target = Math.min(125, Math.max(58, Math.ceil(single.length / Math.min(maxParagraphs, 3))));
  for (const s of sentences) {
    if (acc && acc.length + s.length > target && out.length < maxParagraphs - 1) {
      out.push(acc);
      acc = s;
    } else {
      acc = acc ? `${acc}${s}` : s;
    }
  }
  if (acc) out.push(acc);
  return out.slice(0, maxParagraphs);
}

function formatGuideSourceFootnote(guide: BookGuideContent): string {
  const parts: string[] = [];
  if (guide.sources.includes("epub")) parts.push("本地 EPUB");
  if (guide.sources.includes("online-meta")) parts.push("官方书目简介");
  if (guide.sources.includes("llm")) parts.push("AI 深度整理（无结局剧透）");
  if (parts.length === 0) return "点点 3D 书店 · 沉浸式导读本";
  return `内容来源：${parts.join(" · ")}`;
}

/**
 * Builds rich, substantive multi-sheet guide content for ANY book in the 3D bookshop
 * (live Discover bestsellers, curated classics, or local EPUBs). Every page carries
 * concrete book-specific synopsis, characters/themes, chapter TOC, or authentic excerpts
 * with zero generic reading-tip boilerplate.
 */
export function buildGuideBookSheets(
  book: Library3DBook,
  options: BuildGuideBookSheetsOptions = {},
): GuideBookSheetSpec[] {
  const { guide = null, loading = false } = options;
  const interiorPages: GuideBookPageContent[] = [];

  const displayAuthor = book.author || guide?.enrichedMeta?.author || "";
  const displayPublisher = book.publisher || guide?.enrichedMeta?.publisher || "";
  const displayYear = book.publishedYear || guide?.enrichedMeta?.publishedYear || "";

  // Page 1 (Left of Spread 1): Archival Title, Hook Tagline, Theme Pills & Edition Dossier
  const metaRows: Array<{ label: string; value: string }> = [];
  if (displayAuthor) metaRows.push({ label: "作者", value: displayAuthor });
  if (displayPublisher) metaRows.push({ label: "出版", value: displayPublisher });
  if (displayYear) metaRows.push({ label: "年份", value: displayYear });
  metaRows.push({
    label: "馆藏状态",
    value: book.canOpenInline
      ? `本地全本 (${book.format})`
      : book.zlibBook
        ? `可一键下载全本 (${book.format})`
        : book.format || "馆藏导读",
  });
  if (book.pages > 0) metaRows.push({ label: "篇幅参考", value: `约 ${book.pages} 页` });
  if (book.highlightCount > 0) metaRows.push({ label: "我的划线", value: `${book.highlightCount} 条笔记` });

  interiorPages.push({
    kind: "title-page",
    label: "扉页档案",
    eyebrow: "DIANDIAN READING GUIDE",
    heading: book.title,
    tagline: guide?.tagline || book.subtitle || undefined,
    tags: guide?.themes?.length ? guide.themes : undefined,
    metaRows,
  });

  const customSamples = (book.samplePages ?? []).filter((p) => p.paragraphs.length > 0);
  const isRichCurated = customSamples.length >= 2 && !customSamples[0]!.heading?.startsWith("导读 · ");

  if (isRichCurated) {
    // Curated world classics with authentic sample chapters, enhanced by deep guide when available
    const overviewParagraphs =
      guide?.synopsis && guide.synopsis.length > 0
        ? guide.synopsis
        : book.description?.trim()
          ? splitDescriptionParagraphs(book.description, 3)
          : [`《${book.title}》是世界文学与思想史上的经典之作${displayAuthor ? `，由 ${displayAuthor} 创作` : ""}。`];

    interiorPages.push({
      kind: "guide",
      label: "内容简介",
      spreadLabel: "内容简介",
      eyebrow: "内容简介 · WHAT IT'S ABOUT",
      heading: "这本书讲了什么",
      paragraphs: overviewParagraphs,
      footnote: guide ? formatGuideSourceFootnote(guide) : "翻往下一页可直接试读精选章节",
    });

    if (guide && (guide.highlights.length > 0 || guide.whyRead.length > 0)) {
      if (guide.highlights.length > 0) {
        interiorPages.push({
          kind: "guide",
          label: "核心脉络",
          eyebrow: "核心脉络 · KEY HIGHLIGHTS",
          heading: "人物与核心看点",
          items: guide.highlights.slice(0, 4),
        });
      }
      if (guide.whyRead.length > 0) {
        interiorPages.push({
          kind: "guide",
          label: "阅读看点",
          spreadLabel: "核心脉络",
          eyebrow: "写作特色 · WHY READ",
          heading: "叙事风格与看点",
          paragraphs: guide.whyRead.map((w) => `• ${w}`),
        });
      }
    }

    for (let i = 0; i < Math.min(6, customSamples.length); i++) {
      const sp = customSamples[i]!;
      interiorPages.push({
        kind: "guide",
        label: `节选 ${i + 1}`,
        spreadLabel: `试读 ${Math.floor(i / 2) + 1}`,
        eyebrow: `馆藏试读 · EXCERPT 0${i + 1}`,
        heading: sp.heading || `《${book.title}》试读`,
        paragraphs: sp.paragraphs,
      });
    }
  } else if (guide) {
    // Rich multi-source reading guide (EPUB + WeRead/Google Books + AI deep synthesis)
    // Page 2 (Right of Spread 1): Substantive Synopsis ("What is this book actually about?")
    interiorPages.push({
      kind: "guide",
      label: "内容简介",
      spreadLabel: "内容简介",
      eyebrow: "内容简介 · WHAT IT'S ABOUT",
      heading: "这本书讲了什么",
      paragraphs: guide.synopsis,
      footnote: formatGuideSourceFootnote(guide),
    });

    // Spread 2: Key Highlights / Story Arc / Arguments (Left) + Writing Style / Opening Context (Right)
    let tocPlaced = false;
    let quotesPlaced = false;
    let excerptPlaced = false;

    // Page 3 (Left of Spread 2)
    if (guide.highlights.length > 0) {
      interiorPages.push({
        kind: "guide",
        label: "核心脉络",
        eyebrow: "核心脉络 · KEY HIGHLIGHTS",
        heading: "核心人物与看点",
        items: guide.highlights.slice(0, 4),
      });
    } else if (guide.toc.length > 0) {
      tocPlaced = true;
      interiorPages.push({
        kind: "guide",
        label: "全书目录",
        eyebrow: "章节目录 · TABLE OF CONTENTS",
        heading: "全书目录节选",
        tocItems: guide.toc.slice(0, 10),
        footnote: "摘自本地 EPUB 目录结构",
      });
    } else if (guide.userQuotes && guide.userQuotes.length > 0) {
      quotesPlaced = true;
      interiorPages.push({
        kind: "guide",
        label: "我的书摘",
        eyebrow: "馆藏笔记 · MY HIGHLIGHTS",
        heading: "我在这本书留下的划线",
        paragraphs: guide.userQuotes.map((q) => `「${q.quote}」`),
      });
    } else {
      interiorPages.push({
        kind: "guide",
        label: "版本信息",
        eyebrow: "书目档案 · EDITION NOTES",
        heading: "版本与馆藏说明",
        paragraphs: [
          guide.enrichedMeta?.officialBlurb && guide.enrichedMeta.officialBlurb.length > 160
            ? guide.enrichedMeta.officialBlurb.slice(140, 440)
            : `《${book.title}》${displayAuthor ? `（${displayAuthor} 著）` : ""}${displayPublisher ? `由 ${displayPublisher} 出版` : ""}。`,
          book.canOpenInline
            ? "完整 EPUB 正文已保存在本地书房，点击右上角「翻开全本阅读」即可开始精读。"
            : "点击右上角「下载并阅读」收进本地书房后，将自动读取真实章节目录与正文试读。",
        ],
      });
    }

    // Page 4 (Right of Spread 2)
    const hasDedicatedExcerptSpread =
      guide.excerpt?.source === "epub" &&
      (guide.whyRead.length > 0 || (guide.toc.length > 0 && !tocPlaced));

    if (guide.whyRead.length > 0) {
      const inlineContextBox =
        !hasDedicatedExcerptSpread && guide.excerpt && guide.excerpt.paragraphs.length > 0
          ? {
              caption: guide.excerpt.heading || "开篇情境",
              text: guide.excerpt.paragraphs.join(" "),
            }
          : undefined;
      if (inlineContextBox) excerptPlaced = true;

      interiorPages.push({
        kind: "guide",
        label: "读前看点",
        spreadLabel: "核心脉络",
        eyebrow: "写作特色 · WHY READ",
        heading: "叙事风格与读前看点",
        paragraphs: guide.whyRead.map((w) => `• ${w}`),
        quoteBox: inlineContextBox,
        footnote: book.canOpenInline
          ? "完整正文已就绪 · 右上角可翻开全本阅读"
          : "右上角可一键下载全本或加入书单",
      });
    } else if (guide.excerpt && guide.excerpt.paragraphs.length > 0 && !hasDedicatedExcerptSpread) {
      excerptPlaced = true;
      interiorPages.push({
        kind: "guide",
        label: guide.excerpt.source === "epub" ? "正文试读" : "开篇看点",
        spreadLabel: tocPlaced ? "目录试读" : "正文试读",
        eyebrow: guide.excerpt.source === "epub" ? "正文试读 · FIRST CHAPTER" : "开篇情境 · OPENING",
        heading: guide.excerpt.heading || "开篇试读",
        paragraphs: guide.excerpt.paragraphs,
        footnote:
          guide.excerpt.source === "epub"
            ? "摘自本地 EPUB 正文开篇 · 右上角可翻开全本"
            : "右上角可一键下载全本或加入书单",
      });
    } else if (guide.toc.length > 0 && !tocPlaced) {
      tocPlaced = true;
      interiorPages.push({
        kind: "guide",
        label: "全书目录",
        spreadLabel: "全书目录",
        eyebrow: "章节目录 · TABLE OF CONTENTS",
        heading: "全书目录节选",
        tocItems: guide.toc.slice(0, 10),
        footnote: "摘自本地 EPUB 目录结构",
      });
    } else {
      interiorPages.push({
        kind: "guide",
        label: "继续阅读",
        spreadLabel: "阅读入口",
        eyebrow: "NEXT STEP · 阅读入口",
        heading: book.canOpenInline ? "本地全本已就绪" : "收进书房继续精读",
        paragraphs: [
          book.canOpenInline
            ? `《${book.title}》的完整正文已在本地书房，点击右上角「翻开全本阅读」即可沉浸精读。`
            : `对《${book.title}》感兴趣的话，点击右上角「${book.zlibBook ? "下载并阅读" : "获取全本"}」即可收进个人书房，或先加入书单收藏。`,
        ],
      });
    }

    // Optional Spread 3 (Pages 5–6): Real Local EPUB TOC + Opening Chapter Excerpt (or User Highlights)
    if (!excerptPlaced && guide.excerpt && guide.excerpt.paragraphs.length > 0) {
      if (guide.toc.length > 0 && !tocPlaced) {
        tocPlaced = true;
        interiorPages.push({
          kind: "guide",
          label: "全书目录",
          eyebrow: "章节目录 · TABLE OF CONTENTS",
          heading: "全书目录节选",
          tocItems: guide.toc.slice(0, 10),
          footnote: "摘自本地 EPUB 真实目录",
        });
        interiorPages.push({
          kind: "guide",
          label: "正文试读",
          spreadLabel: "目录试读",
          eyebrow: "正文试读 · FIRST CHAPTER",
          heading: guide.excerpt.heading || "正文开篇试读",
          paragraphs: guide.excerpt.paragraphs,
          footnote: "摘自本地 EPUB 正文开篇 · 右上角可翻开全本",
        });
      } else if (guide.userQuotes && guide.userQuotes.length > 0 && !quotesPlaced) {
        quotesPlaced = true;
        interiorPages.push({
          kind: "guide",
          label: "我的书摘",
          eyebrow: "馆藏笔记 · MY HIGHLIGHTS",
          heading: "我的划线摘录",
          paragraphs: guide.userQuotes.map((q) => `「${q.quote}」`),
        });
        interiorPages.push({
          kind: "guide",
          label: "正文试读",
          spreadLabel: "书摘试读",
          eyebrow: "正文试读 · FIRST CHAPTER",
          heading: guide.excerpt.heading || "正文开篇试读",
          paragraphs: guide.excerpt.paragraphs,
          footnote: "摘自本地 EPUB 正文开篇",
        });
      } else {
        // Split opening excerpt cleanly across two readable pages!
        const paras = guide.excerpt.paragraphs;
        const mid = Math.max(1, Math.ceil(paras.length / 2));
        const firstHalf = paras.slice(0, mid);
        const secondHalf = paras.slice(mid);
        interiorPages.push({
          kind: "guide",
          label: "正文试读",
          eyebrow: "正文试读 · EXCERPT",
          heading: guide.excerpt.heading || "正文开篇试读",
          paragraphs: firstHalf,
          footnote: "摘自本地 EPUB 正文开篇",
        });
        interiorPages.push({
          kind: "guide",
          label: "试读续页",
          spreadLabel: "正文试读",
          eyebrow: "正文试读 · CONTINUED",
          heading: secondHalf.length > 0 ? "接上页" : "进入全本阅读",
          paragraphs:
            secondHalf.length > 0
              ? secondHalf
              : [`《${book.title}》的完整正文已在本地书房，点击右上角「翻开全本阅读」继续阅读完整章节。`],
          footnote: "右上角可一键翻开完整 EPUB 正文",
        });
      }
      excerptPlaced = true;
    } else if (guide.toc.length > 0 && !tocPlaced && guide.userQuotes && guide.userQuotes.length > 0 && !quotesPlaced) {
      interiorPages.push({
        kind: "guide",
        label: "全书目录",
        eyebrow: "章节目录 · TABLE OF CONTENTS",
        heading: "全书目录节选",
        tocItems: guide.toc.slice(0, 10),
      });
      interiorPages.push({
        kind: "guide",
        label: "我的书摘",
        spreadLabel: "目录书摘",
        eyebrow: "馆藏笔记 · MY HIGHLIGHTS",
        heading: "我的划线摘录",
        paragraphs: guide.userQuotes.map((q) => `「${q.quote}」`),
      });
    }
  } else if (loading) {
    // Immediate first-frame layout while real guide is loading (~0.3–1.8s on first visit, <5ms on cache hit)
    const initialParagraphs = book.description?.trim()
      ? splitDescriptionParagraphs(book.description, 3)
      : [`正在整理《${book.title}》的故事主线、核心内容与看点，请稍候片刻…`];

    interiorPages.push({
      kind: "guide",
      label: "内容简介",
      spreadLabel: "内容简介",
      eyebrow: "内容简介 · LOADING GUIDE",
      heading: "这本书讲了什么",
      paragraphs: initialParagraphs,
      loading: !book.description?.trim(),
      footnote: "正在检索本书简介与深度导读…",
    });

    interiorPages.push({
      kind: "guide",
      label: "核心脉络",
      eyebrow: "核心脉络 · LOADING",
      heading: "核心人物与看点",
      paragraphs: [`正在梳理《${book.title}》的人物关系、章节结构与核心要点…`],
      loading: true,
    });

    interiorPages.push({
      kind: "guide",
      label: "读前看点",
      spreadLabel: "核心脉络",
      eyebrow: "写作特色 · LOADING",
      heading: "叙事风格与读前看点",
      paragraphs: ["正在整理本作的写作风格、情感基调与开篇情境…"],
      loading: true,
    });
  } else {
    // Synchronous fallback (e.g., before async guide or in unit tests) — strictly factual, zero generic coaching filler
    const blurbParagraphs = book.description?.trim()
      ? splitDescriptionParagraphs(book.description, 3)
      : [
          `《${book.title}》${displayAuthor ? `由 ${displayAuthor} 创作` : ""}${displayPublisher ? `，${displayPublisher}${displayYear ? `（${displayYear}）` : ""}出版` : ""}。`,
        ];

    interiorPages.push({
      kind: "guide",
      label: "内容简介",
      spreadLabel: "内容简介",
      eyebrow: "内容简介 · OVERVIEW",
      heading: "这本书讲了什么",
      paragraphs: blurbParagraphs,
    });

    interiorPages.push({
      kind: "guide",
      label: "书目档案",
      eyebrow: "馆藏详情 · EDITION",
      heading: "版本与内容说明",
      paragraphs: [
        book.canOpenInline
          ? `《${book.title}》完整电子书已收录在本地书房（${book.format}），可随时读取目录与正文开篇。`
          : `《${book.title}》收录于点点 3D 书店馆藏${displayAuthor ? `，作者：${displayAuthor}` : ""}。`,
        book.highlightCount > 0
          ? `你在这本书下已经积累了 ${book.highlightCount} 条划线笔记。`
          : "打开本书导读时会自动检索官方简介与内容脉络。",
      ],
    });

    interiorPages.push({
      kind: "cta",
      label: "全本阅读",
      spreadLabel: "馆藏入口",
      eyebrow: "NEXT STEP · 继续阅读",
      heading: book.canOpenInline ? "完整全本已就绪" : "把这本书收进书房",
      paragraphs: [
        book.canOpenInline
          ? `《${book.title}》的完整正文已在本地馆藏，点击右上角「翻开全本阅读」即可开启沉浸精读。`
          : `点击右上角「${book.zlibBook ? "下载并阅读" : "获取全本"}」即可获取完整电子书，或先点击「加入书单」留存在书店书单里。`,
      ],
    });
  }

  // Ensure an even number of interior pages so every open spread has balanced left & right pages
  if (interiorPages.length % 2 !== 0) {
    interiorPages.push({
      kind: "cta",
      label: "继续阅读",
      spreadLabel: "全本入口",
      eyebrow: "NEXT STEP · 继续阅读",
      heading: book.canOpenInline ? "完整全本已就绪" : "收进书房开始阅读",
      paragraphs: [
        book.canOpenInline
          ? `《${book.title}》的完整正文已在本地馆藏，点击右上角「翻开全本阅读」即可继续精读。`
          : `点击右上角「${book.zlibBook ? "下载并阅读" : "获取全本"}」即可收进个人书房，或点击「加入书单」先收藏起来。`,
      ],
    });
  }

  // Assign crisp interior page numbers (1..N)
  for (let i = 0; i < interiorPages.length; i++) {
    interiorPages[i]!.pageNumber = i + 1;
  }

  // Assemble physical double-sided sheets:
  // Sheet 0: front = Front Cover, back = interior[0] (Left page of Spread 1)
  // Sheet k: front = interior[2k-1] (Right of Spread k), back = interior[2k] (Left of Spread k+1)
  // Last Sheet: front = interior[last], back = Back Cover
  const sheets: GuideBookSheetSpec[] = [];
  const totalSheets = interiorPages.length / 2 + 1;

  for (let s = 0; s < totalSheets; s++) {
    const front: GuideBookPageContent =
      s === 0
        ? { kind: "front-cover", label: "封面" }
        : interiorPages[s * 2 - 1]!;
    const back: GuideBookPageContent =
      s === totalSheets - 1
        ? { kind: "back-cover", label: "封底" }
        : interiorPages[s * 2]!;
    sheets.push({ sheetIndex: s, front, back });
  }

  return sheets;
}

function createStudioCoverTexture(img: HTMLImageElement): THREE.CanvasTexture {
  const W = 768;
  const H = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const scale = Math.max(W / Math.max(1, img.naturalWidth), H / Math.max(1, img.naturalHeight));
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, (W - dw) * 0.5, (H - dh) * 0.5, dw, dh);

  // Subtle physical spine crease & edge depth
  const hinge = ctx.createLinearGradient(0, 0, 34, 0);
  hinge.addColorStop(0, "rgba(0,0,0,0.28)");
  hinge.addColorStop(0.45, "rgba(0,0,0,0.06)");
  hinge.addColorStop(0.65, "rgba(255,255,255,0.12)");
  hinge.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = hinge;
  ctx.fillRect(0, 0, 34, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function createStudioPaperPageTexture(
  book: Library3DBook,
  content: GuideBookPageContent,
  side: "front" | "back",
): THREE.CanvasTexture {
  const W = 896;
  const H = 1200;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // Warm fine cotton-ivory archival book paper
  const paperBg = ctx.createLinearGradient(0, 0, W, H);
  paperBg.addColorStop(0, "#fbf7ef");
  paperBg.addColorStop(0.55, "#f7f1e5");
  paperBg.addColorStop(1, "#f2eadb");
  ctx.fillStyle = paperBg;
  ctx.fillRect(0, 0, W, H);

  // Subtle paper fiber grain
  ctx.fillStyle = "rgba(126, 98, 66, 0.022)";
  for (let y = 0; y < H; y += 6) {
    ctx.fillRect(0, y, W, 1);
  }

  // Soft realistic spine gutter shading (front = right page -> gutter on LEFT; back = left page -> gutter on RIGHT)
  const isRightPage = side === "front";
  const gutter = isRightPage
    ? ctx.createLinearGradient(0, 0, 108, 0)
    : ctx.createLinearGradient(W, 0, W - 108, 0);
  gutter.addColorStop(0, "rgba(32, 22, 12, 0.24)");
  gutter.addColorStop(0.32, "rgba(32, 22, 12, 0.08)");
  gutter.addColorStop(1, "rgba(32, 22, 12, 0)");
  ctx.fillStyle = gutter;
  ctx.fillRect(isRightPage ? 0 : W - 108, 0, 108, H);

  const padLeft = isRightPage ? 114 : 88;
  const padRight = isRightPage ? 88 : 114;
  const textW = W - padLeft - padRight;

  // Running header
  ctx.fillStyle = "rgba(104, 82, 56, 0.62)";
  ctx.font = '600 20px "Courier New", "Songti SC", Georgia, serif';
  ctx.textAlign = isRightPage ? "right" : "left";
  ctx.textBaseline = "middle";
  ctx.fillText(
    isRightPage ? (book.author || book.publisher || "DIANDIAN LIBRARY") : `《${book.title}》`,
    isRightPage ? W - padRight : padLeft,
    78,
    textW,
  );

  // Thin editorial top rule
  ctx.fillStyle = "rgba(164, 128, 82, 0.26)";
  ctx.fillRect(padLeft, 106, textW, 1.5);

  if (content.kind === "title-page") {
    // Elegant archival title, one-line hook, theme tags & edition dossier page
    ctx.textAlign = "left";
    ctx.fillStyle = "#9d6e35";
    ctx.font = '700 19px "Courier New", monospace';
    ctx.fillText(content.eyebrow || "DIANDIAN READING GUIDE", padLeft, 184);

    ctx.fillStyle = "#221912";
    const titleChars = Array.from(book.title).length;
    const titleSize = titleChars <= 8 ? 58 : titleChars <= 16 ? 46 : 38;
    ctx.font = `700 ${titleSize}px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif`;
    const titleLines = wrapTextLines(ctx, book.title, textW, 3);
    let y = 252;
    for (const line of titleLines) {
      ctx.fillText(line, padLeft, y);
      y += titleSize * 1.28;
    }

    const hookText = content.tagline || book.subtitle || "";
    if (hookText) {
      y += 6;
      ctx.font = '500 23px "Songti SC", "STSong", "PingFang SC", serif';
      const hookLines = wrapTextLines(ctx, hookText, textW - 26, 3);
      const blockHeight = Math.max(32, hookLines.length * 34);
      ctx.fillStyle = "#b98948";
      ctx.fillRect(padLeft, y - 14, 4, blockHeight);
      ctx.fillStyle = "rgba(62, 46, 30, 0.88)";
      for (const hl of hookLines) {
        ctx.fillText(hl, padLeft + 20, y);
        y += 34;
      }
    }

    const tags = (content.tags ?? []).slice(0, 4);
    if (tags.length > 0) {
      y += 14;
      ctx.font = '600 19px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      let tx = padLeft;
      const pillH = 34;
      for (const tag of tags) {
        const label = `# ${tag}`;
        const pillW = Math.min(textW, Math.ceil(ctx.measureText(label).width) + 26);
        if (tx + pillW > padLeft + textW) break;
        ctx.fillStyle = "rgba(185, 137, 72, 0.11)";
        ctx.strokeStyle = "rgba(164, 128, 82, 0.42)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(tx, y - pillH * 0.5, pillW, pillH, 17);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#7a5324";
        ctx.fillText(label, tx + 13, y + 1);
        tx += pillW + 10;
      }
      y += 34;
    }

    // Gold ornament line
    y += 16;
    ctx.fillStyle = "#b98948";
    ctx.fillRect(padLeft, y, 86, 3);
    y += 46;

    // Edition Dossier Table (adaptive spacing so rows never collide with colophon)
    const rows = content.metaRows ?? [];
    const maxRowSpace = Math.max(220, H - 185 - y);
    const rowStep = Math.min(56, Math.max(42, Math.floor(maxRowSpace / Math.max(1, rows.length))));
    for (const row of rows) {
      if (y > H - 185) break;
      ctx.fillStyle = "rgba(126, 98, 66, 0.78)";
      ctx.font = '600 21px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(row.label, padLeft, y);

      ctx.fillStyle = "#2b2017";
      ctx.font = '500 23px "Songti SC", "PingFang SC", serif';
      ctx.fillText(row.value, padLeft + 134, y, textW - 134);

      ctx.fillStyle = "rgba(164, 128, 82, 0.16)";
      ctx.fillRect(padLeft, y + Math.round(rowStep * 0.44), textW, 1);
      y += rowStep;
    }

    // Bottom quiet reading colophon
    ctx.fillStyle = "rgba(116, 90, 62, 0.65)";
    ctx.font = '400 19px "Songti SC", "PingFang SC", serif';
    ctx.fillText("点点 3D 书店 · 沉浸式翻页导读本", padLeft, H - 134);
  } else if (content.kind === "cta") {
    ctx.textAlign = "center";
    const cx = W * 0.5;

    ctx.fillStyle = "#b8843e";
    ctx.font = '600 44px "Songti SC", Georgia, serif';
    ctx.fillText("✦", cx, 330);

    ctx.fillStyle = "#9d6e35";
    ctx.font = '700 20px "Courier New", monospace';
    ctx.fillText(content.eyebrow || "CONTINUE READING", cx, 404);

    ctx.fillStyle = "#231a12";
    ctx.font = '700 44px "Songti SC", "STSong", Georgia, serif';
    ctx.fillText(content.heading || "继续深度阅读", cx, 480, textW);

    ctx.fillStyle = "#b98948";
    ctx.fillRect(cx - 48, 528, 96, 3);

    ctx.fillStyle = "#3d3023";
    ctx.font = '400 27px "Songti SC", "PingFang SC", serif';
    let y = 602;
    for (const para of content.paragraphs ?? []) {
      const lines = wrapTextLines(ctx, para, textW - 40, 6);
      for (const line of lines) {
        ctx.fillText(line, cx, y);
        y += 46;
      }
      y += 20;
    }

    // Framed editorial badge hint
    ctx.strokeStyle = "rgba(184, 132, 62, 0.48)";
    ctx.lineWidth = 2;
    ctx.strokeRect(padLeft + 44, H - 290, textW - 88, 92);
    ctx.fillStyle = "#7a5425";
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText("右上角可一键下载/翻开全本或加入书单", cx, H - 244, textW - 110);
  } else {
    // Rich Editorial Guide / Highlights / TOC / Excerpt Page
    ctx.textAlign = "left";
    let y = 172;
    const bodyLimitY = content.footnote ? H - 152 : H - 128;

    if (content.eyebrow) {
      ctx.fillStyle = "#9d6e35";
      ctx.font = '700 18px "Courier New", "PingFang SC", monospace';
      ctx.fillText(content.eyebrow, padLeft, y);
      y += 50;
    }

    if (content.heading) {
      ctx.fillStyle = "#201710";
      ctx.font = '700 38px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
      const hLines = wrapTextLines(ctx, content.heading, textW, 2);
      for (const hl of hLines) {
        ctx.fillText(hl, padLeft, y);
        y += 50;
      }
      ctx.fillStyle = "#b98948";
      ctx.fillRect(padLeft, y - 10, 74, 3);
      y += 36;
    }

    if (content.items && content.items.length > 0) {
      // Structured numbered editorial cards (Characters / Story Arc / Core Concepts)
      const items = content.items.slice(0, 4);
      const maxDetailLines = items.length >= 4 ? 3 : 4;
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx]!;
        if (y > bodyLimitY - 72) break;

        // Number badge + bold subheading
        const numLabel = `0${idx + 1}`;
        ctx.fillStyle = "#b07b36";
        ctx.font = '700 21px "Courier New", monospace';
        ctx.fillText(numLabel, padLeft, y);

        ctx.fillStyle = "#1e160f";
        ctx.font = '700 26px "Songti SC", "STSong", "PingFang SC", serif';
        ctx.fillText(item.title, padLeft + 44, y, textW - 44);
        y += 38;

        ctx.fillStyle = "#3a2d20";
        ctx.font = '400 23px "Songti SC", "STSong", "PingFang SC", serif';
        const dLines = wrapTextLines(ctx, item.detail, textW - 44, maxDetailLines);
        for (const dl of dLines) {
          if (y > bodyLimitY) break;
          ctx.fillText(dl, padLeft + 44, y);
          y += 35;
        }

        if (idx < items.length - 1 && y < bodyLimitY - 24) {
          ctx.fillStyle = "rgba(164, 128, 82, 0.16)";
          ctx.fillRect(padLeft + 44, y - 4, textW - 44, 1);
          y += 24;
        }
      }
    } else if (content.tocItems && content.tocItems.length > 0) {
      // Clean editorial Table of Contents extracted from real EPUB
      const entries = content.tocItems.slice(0, 10);
      const rowStep = Math.min(62, Math.max(46, Math.floor((bodyLimitY - y) / Math.max(1, entries.length))));
      for (let i = 0; i < entries.length; i++) {
        if (y > bodyLimitY) break;
        const num = String(i + 1).padStart(2, "0");
        ctx.fillStyle = "rgba(157, 110, 53, 0.82)";
        ctx.font = '700 19px "Courier New", monospace';
        ctx.fillText(num, padLeft, y);

        ctx.fillStyle = "#261d14";
        ctx.font = '500 24px "Songti SC", "STSong", "PingFang SC", serif';
        ctx.fillText(entries[i]!, padLeft + 46, y, textW - 46);

        ctx.fillStyle = "rgba(164, 128, 82, 0.16)";
        ctx.fillRect(padLeft, y + Math.round(rowStep * 0.45), textW, 1);
        y += rowStep;
      }
    } else {
      // Flowing book prose paragraphs (Synopsis / Why Read / Opening Excerpt)
      const paragraphs = content.paragraphs ?? [];
      const hasQuoteBox = Boolean(content.quoteBox?.text);
      const proseLimitY = hasQuoteBox ? Math.min(bodyLimitY - 230, 680) : bodyLimitY;

      ctx.fillStyle = content.loading ? "rgba(92, 72, 50, 0.72)" : "#2c2117";
      ctx.font = '400 26px "Songti SC", "STSong", "PingFang SC", serif';
      for (const para of paragraphs) {
        if (y > proseLimitY) break;
        const trimmed = para.trim();
        const isBullet = /^[•\d「]/.test(trimmed);
        const prefix = isBullet ? "" : "　　";
        const availLines = Math.max(1, Math.floor((proseLimitY - y) / 42) + 1);
        const lines = wrapTextLines(ctx, `${prefix}${trimmed}`, textW, Math.min(12, availLines));
        for (const line of lines) {
          if (y > proseLimitY) break;
          ctx.fillText(line, padLeft, y);
          y += 42;
        }
        y += 16;
      }

      // Warm parchment callout card (Opening Context / Saved Quote)
      if (content.quoteBox?.text && y < bodyLimitY - 110) {
        y += 6;
        const boxPadX = 24;
        const boxPadY = 22;
        const innerW = textW - boxPadX * 2 - 8;
        ctx.font = '400 22.5px "Songti SC", "STSong", "PingFang SC", serif';
        const maxBoxLines = Math.max(2, Math.min(6, Math.floor((bodyLimitY - y - 72) / 36)));
        const qLines = wrapTextLines(ctx, content.quoteBox.text, innerW, maxBoxLines);
        const captionH = content.quoteBox.caption ? 32 : 0;
        const boxH = boxPadY * 2 + captionH + qLines.length * 36;

        ctx.fillStyle = "rgba(185, 137, 72, 0.085)";
        ctx.beginPath();
        ctx.roundRect(padLeft, y, textW, boxH, 8);
        ctx.fill();

        ctx.fillStyle = "#b98948";
        ctx.fillRect(padLeft, y + 10, 4, boxH - 20);

        let qy = y + boxPadY + 10;
        if (content.quoteBox.caption) {
          ctx.fillStyle = "#91642d";
          ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
          ctx.fillText(content.quoteBox.caption, padLeft + boxPadX, qy);
          qy += 32;
        }
        ctx.fillStyle = "#36281b";
        ctx.font = '400 22.5px "Songti SC", "STSong", "PingFang SC", serif';
        for (const ql of qLines) {
          ctx.fillText(ql, padLeft + boxPadX, qy);
          qy += 36;
        }
        y += boxH + 14;
      }

      // Calm warm parchment skeleton lines while deep guide is loading
      if (content.loading) {
        const widths = [0.92, 0.84, 0.96, 0.68, 0.88, 0.76];
        let sy = Math.max(y + 18, 460);
        for (let i = 0; i < widths.length; i++) {
          if (sy > bodyLimitY - 24) break;
          ctx.fillStyle = i % 3 === 0 ? "rgba(164, 128, 82, 0.14)" : "rgba(164, 128, 82, 0.095)";
          ctx.beginPath();
          ctx.roundRect(padLeft, sy, Math.round(textW * widths[i]!), 18, 9);
          ctx.fill();
          sy += i === 2 ? 52 : 34;
        }
      }
    }

    if (content.footnote) {
      ctx.fillStyle = "rgba(126, 98, 66, 0.64)";
      ctx.font = '400 18px -apple-system, BlinkMacSystemFont, "PingFang SC", serif';
      ctx.textAlign = "left";
      ctx.fillText(content.footnote, padLeft, H - 116, textW);
    }
  }

  // Running footer page number
  ctx.fillStyle = "rgba(104, 82, 56, 0.62)";
  ctx.font = '500 21px "Courier New", monospace';
  ctx.textAlign = "center";
  ctx.fillText(content.pageNumber ? `— ${content.pageNumber} —` : "✦", W * 0.5, H - 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

interface PageRuntime {
  sheet: GuideBookSheetSpec;
  group: THREE.Group;
  skinnedMesh: THREE.SkinnedMesh;
  bones: THREE.Bone[];
  frontMat: THREE.MeshStandardMaterial;
  backMat: THREE.MeshStandardMaterial;
  turnedAt: number;
  lastOpened: boolean;
}

/**
 * Studio-grade 3D Skinned-Mesh Curving Page-Flip Book Engine (inspired by threejs-book.vercel.app):
 * - Multi-bone skeletal curved page bending with realistic S-curve turns, curved spine gutter,
 *   and organic wavy bottom contour over a dark studio gradient with a soft floor shadow
 * - Smooth staggered cascade when jumping across multiple spreads via the floating bottom pills
 * - Direct click on right/left pages flips forward/backward; smooth drag orbits 360° around the book!
 */
export class ThreeBookFlipEngine {
  private readonly container: HTMLElement;
  private book: Library3DBook;
  private sheets: readonly GuideBookSheetSpec[];
  private readonly callbacks: ThreeBookFlipCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly foley = new BookFoleyAudio();

  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly bookPivot = new THREE.Group();
  private readonly pagesGroup = new THREE.Group();
  private readonly pages: PageRuntime[] = [];
  private readonly pickMeshes: THREE.Object3D[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly pageDisposables: Array<{ dispose(): void }> = [];
  private realCoverImage: HTMLImageElement | null = null;

  private targetPage = 0;
  private delayedPage = 0;
  private cascadeTimer: number | null = null;
  private autoOpenTimer: number | null = null;

  // Smooth studio OrbitControls state (spherical around book center)
  private orbitTheta = 0.04;
  private targetOrbitTheta = 0.04;
  private orbitPhi = 1.48;
  private targetOrbitPhi = 1.48;
  private orbitRadius = 3.55;
  private targetOrbitRadius = 3.55;

  private isDragging = false;
  private dragMoved = 0;
  private lastPointer = { x: 0, y: 0 };

  private rafId = 0;
  private disposed = false;
  private lastFrameTime = performance.now();
  private elapsed = 0;
  private lastW = 0;
  private lastH = 0;
  private lastDpr = 1;
  private needsResize = false;
  private readonly ro: ResizeObserver;

  constructor(
    container: HTMLElement,
    book: Library3DBook,
    sheets: readonly GuideBookSheetSpec[],
    callbacks: ThreeBookFlipCallbacks = {},
    initialAutoOpenToPage = 1,
  ) {
    this.container = container;
    this.book = book;
    this.sheets = sheets;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 16 / 10, 0.1, 40);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = "threebook-canvas";
    this.container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.56;
    roomEnv.dispose();
    pmrem.dispose();

    // Soft gallery studio lighting + crisp floor contact shadow matching threejs-book.vercel.app
    const hemi = new THREE.HemisphereLight("#ffffff", "#3a3530", 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight("#fffbf2", 1.75);
    keyLight.position.set(2.2, 4.6, 3.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -3.2;
    keyLight.shadow.camera.right = 3.2;
    keyLight.shadow.camera.top = 3.2;
    keyLight.shadow.camera.bottom = -3.2;
    keyLight.shadow.bias = -0.0003;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight("#d6e4ff", 0.52);
    rimLight.position.set(-3.2, 2.2, -2.5);
    this.scene.add(rimLight);

    // Delicate floating contact shadow over the blurred sunlit 3D library background
    const shadowFloorGeo = new THREE.PlaneGeometry(14, 14);
    shadowFloorGeo.rotateX(-Math.PI / 2);
    const shadowFloorMat = new THREE.ShadowMaterial({ opacity: 0.16 });
    const shadowFloor = new THREE.Mesh(shadowFloorGeo, shadowFloorMat);
    shadowFloor.position.y = -1.16;
    shadowFloor.receiveShadow = true;
    this.scene.add(shadowFloor);
    this.disposables.push(shadowFloorGeo, shadowFloorMat);

    // Slight studio tilt for sculptural depth (book sits gracefully above the floor shadow)
    this.bookPivot.position.set(0, 0.1, 0);
    this.bookPivot.rotation.set(0.06, 0, 0);
    this.pagesGroup.position.x = -PAGE_WIDTH * 0.5;
    this.bookPivot.add(this.pagesGroup);
    this.scene.add(this.bookPivot);

    this.buildSkinnedPages();
    void this.hydrateRealFrontCover();

    this.bindEvents();
    this.applyOrbitCameraImmediate();
    this.syncSize();
    this.renderer.render(this.scene, this.camera);
    // Defer canvas resize to tick() right before render() to eliminate live-resize flashing
    this.ro = new ResizeObserver(() => {
      this.needsResize = true;
    });
    this.ro.observe(this.container);

    this.rafId = window.requestAnimationFrame(this.tick);

    // Gracefully open from Cover straight into Page 1 (导读介绍) right after appearing!
    if (initialAutoOpenToPage > 0 && initialAutoOpenToPage <= this.sheets.length) {
      this.autoOpenTimer = window.setTimeout(() => {
        if (!this.disposed) {
          this.goToPage(initialAutoOpenToPage);
        }
      }, 280);
    }
  }

  public setMuted(muted: boolean): void {
    this.foley.setMuted(muted);
  }

  public getTotalPages(): number {
    return this.sheets.length;
  }

  /**
   * Hot-swaps interior page textures in place when async rich book guide content arrives,
   * preserving current spread, bone curvature, camera orbit, and loaded real cover art.
   */
  public updateSheets(nextSheets: readonly GuideBookSheetSpec[], updatedBook?: Library3DBook): void {
    if (this.disposed || nextSheets.length === 0) return;
    if (updatedBook) {
      this.book = updatedBook;
    }

    if (nextSheets.length === this.pages.length) {
      this.sheets = nextSheets;
      for (let idx = 0; idx < nextSheets.length; idx++) {
        const page = this.pages[idx]!;
        const sheet = nextSheets[idx]!;
        page.sheet = sheet;

        if (sheet.front.kind !== "front-cover") {
          const oldMap = page.frontMat.map;
          const nextFront = createStudioPaperPageTexture(this.book, sheet.front, "front");
          page.frontMat.map = nextFront;
          page.frontMat.needsUpdate = true;
          this.pageDisposables.push(nextFront);
          if (oldMap) {
            oldMap.dispose();
            const pos = this.pageDisposables.indexOf(oldMap);
            if (pos >= 0) this.pageDisposables.splice(pos, 1);
          }
        }
        if (sheet.back.kind !== "back-cover") {
          const oldMap = page.backMat.map;
          const nextBack = createStudioPaperPageTexture(this.book, sheet.back, "back");
          page.backMat.map = nextBack;
          page.backMat.needsUpdate = true;
          this.pageDisposables.push(nextBack);
          if (oldMap) {
            oldMap.dispose();
            const pos = this.pageDisposables.indexOf(oldMap);
            if (pos >= 0) this.pageDisposables.splice(pos, 1);
          }
        }
      }
      return;
    }

    // Sheet count grew/changed (e.g., local EPUB TOC + Chapter 1 excerpt spread added):
    // Rebuild page stack cleanly while preserving current spread and already-loaded cover!
    this.clearSkinnedPages();
    this.sheets = nextSheets;
    this.targetPage = Math.max(0, Math.min(this.sheets.length, this.targetPage));
    this.delayedPage = Math.max(0, Math.min(this.sheets.length, this.delayedPage));
    this.buildSkinnedPages();
    if (this.realCoverImage) {
      this.applyRealCoverImage(this.realCoverImage);
    }

    // Snap bone state for sheets that are already turned so there is no jarring re-flip
    const bookClosed = this.delayedPage === 0 || this.delayedPage === this.sheets.length;
    for (let i = 0; i < this.pages.length; i++) {
      const p = this.pages[i]!;
      const opened = this.delayedPage > i;
      p.lastOpened = opened;
      const stackRank = opened ? Math.max(0, this.delayedPage - 1 - i) : Math.max(0, i - this.delayedPage);
      p.group.position.z = -stackRank * PAGE_DEPTH;
      const sideSign = opened ? -1 : 1;
      const fanRad = THREE.MathUtils.degToRad(stackRank * 0.72);
      for (let b = 0; b < p.bones.length; b++) {
        const bone = p.bones[b]!;
        if (bookClosed) {
          bone.rotation.y = b === 0 ? (opened ? -Math.PI : 0) : 0;
        } else if (b === 0) {
          bone.rotation.y = opened ? -Math.PI + 0.36 - fanRad : -0.36 + fanRad;
        } else {
          const restCurve = b <= 10 ? 0.046 : b <= 22 ? 0.007 : -0.025;
          bone.rotation.y = sideSign * restCurve;
        }
        bone.rotation.x = 0;
      }
    }

    this.callbacks.onPageChange?.(this.targetPage, this.sheets.length);
  }

  private clearSkinnedPages(): void {
    for (const p of this.pages) {
      this.pagesGroup.remove(p.group);
    }
    this.pages.length = 0;
    this.pickMeshes.length = 0;
    for (const d of this.pageDisposables) {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed resources
      }
    }
    this.pageDisposables.length = 0;
  }

  private applyRealCoverImage(img: HTMLImageElement): void {
    const coverPage = this.pages[0];
    const backPage = this.pages[this.pages.length - 1];
    if (coverPage) {
      const realCoverTex = createStudioCoverTexture(img);
      this.pageDisposables.push(realCoverTex);
      coverPage.frontMat.map = realCoverTex;
      coverPage.frontMat.needsUpdate = true;
    }
    if (backPage && backPage.sheet.back.kind === "back-cover") {
      const matchedPalette = extractPaletteFromCoverImage(img, getBookBasePalette(this.book));
      const realBackTex = createBookBackCoverTexture(this.book, matchedPalette);
      this.pageDisposables.push(realBackTex);
      backPage.backMat.map = realBackTex;
      backPage.backMat.needsUpdate = true;
    }
  }

  public goToPage(nextPage: number): void {
    const clamped = Math.max(0, Math.min(this.sheets.length, nextPage));
    if (clamped === this.targetPage) return;
    this.targetPage = clamped;
    this.callbacks.onPageChange?.(this.targetPage, this.sheets.length);
    this.scheduleCascadeStep();
  }

  private scheduleCascadeStep(): void {
    if (this.cascadeTimer !== null) {
      window.clearTimeout(this.cascadeTimer);
      this.cascadeTimer = null;
    }
    if (this.delayedPage === this.targetPage) return;

    const step = () => {
      if (this.disposed || this.delayedPage === this.targetPage) return;
      this.delayedPage += this.targetPage > this.delayedPage ? 1 : -1;
      this.foley.playPageTurn();
      if (this.delayedPage !== this.targetPage) {
        const delayMs = Math.abs(this.targetPage - this.delayedPage) > 2 ? 75 : 150;
        this.cascadeTimer = window.setTimeout(step, delayMs);
      }
    };

    step();
  }

  private createSkinnedPageGeometry(): THREE.BoxGeometry {
    const geo = new THREE.BoxGeometry(PAGE_WIDTH, PAGE_HEIGHT, PAGE_DEPTH, PAGE_SEGMENTS, 2);
    geo.translate(PAGE_WIDTH * 0.5, 0, 0);

    const pos = geo.attributes.position!;
    const v = new THREE.Vector3();
    const skinIndices: number[] = [];
    const skinWeights: number[] = [];

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const x = Math.max(0, v.x);
      const skinIndex = Math.min(PAGE_SEGMENTS, Math.floor(x / SEGMENT_WIDTH));
      const skinWeight = (x % SEGMENT_WIDTH) / SEGMENT_WIDTH;
      const nextIndex = Math.min(PAGE_SEGMENTS, skinIndex + 1);
      skinIndices.push(skinIndex, nextIndex, 0, 0);
      skinWeights.push(1 - skinWeight, skinWeight, 0, 0);
    }

    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
    return geo;
  }

  private buildSkinnedPages(): void {
    const sharedGeo = this.createSkinnedPageGeometry();
    this.pageDisposables.push(sharedGeo);

    const edgeWhiteMat = new THREE.MeshStandardMaterial({ color: "#eee8dc", roughness: 0.88, metalness: 0 });
    const palette = getBookBasePalette(this.book);
    const spineEdgeMat = new THREE.MeshStandardMaterial({ color: palette.spine, roughness: 0.65, metalness: 0.04 });
    this.pageDisposables.push(edgeWhiteMat, spineEdgeMat);

    const { colorMap: editorialFrontTex, foilMaskMap } = createEditorialFrontCoverMaps(this.book, palette);
    const backCoverTex = createBookBackCoverTexture(this.book, palette);
    this.pageDisposables.push(editorialFrontTex, foilMaskMap, backCoverTex);

    for (let idx = 0; idx < this.sheets.length; idx++) {
      const sheet = this.sheets[idx]!;
      const isFrontCover = sheet.front.kind === "front-cover";
      const isBackCover = sheet.back.kind === "back-cover";

      const frontTex = isFrontCover
        ? editorialFrontTex
        : createStudioPaperPageTexture(this.book, sheet.front, "front");
      const backTex = isBackCover
        ? backCoverTex
        : createStudioPaperPageTexture(this.book, sheet.back, "back");

      if (!isFrontCover) this.pageDisposables.push(frontTex);
      if (!isBackCover) this.pageDisposables.push(backTex);

      const frontMat = new THREE.MeshStandardMaterial({
        map: frontTex,
        roughness: isFrontCover ? 0.36 : 0.78,
        metalness: isFrontCover ? 0.06 : 0,
      });
      const backMat = new THREE.MeshStandardMaterial({
        map: backTex,
        roughness: isBackCover ? 0.4 : 0.78,
        metalness: isBackCover ? 0.06 : 0,
      });
      this.pageDisposables.push(frontMat, backMat);

      const materials = [
        edgeWhiteMat,
        isFrontCover || isBackCover ? spineEdgeMat : edgeWhiteMat,
        edgeWhiteMat,
        edgeWhiteMat,
        frontMat,
        backMat,
      ];

      // Build sequential horizontal bone chain along +X
      const bones: THREE.Bone[] = [];
      for (let b = 0; b <= PAGE_SEGMENTS; b++) {
        const bone = new THREE.Bone();
        bone.position.x = b === 0 ? 0 : SEGMENT_WIDTH;
        if (b > 0) bones[b - 1]!.add(bone);
        bones.push(bone);
      }

      const skeleton = new THREE.Skeleton(bones);
      const skinnedMesh = new THREE.SkinnedMesh(sharedGeo, materials);
      skinnedMesh.castShadow = true;
      skinnedMesh.receiveShadow = false;
      skinnedMesh.frustumCulled = false;
      skinnedMesh.add(bones[0]!);
      skinnedMesh.bind(skeleton);
      skinnedMesh.userData.sheetIndex = idx;

      const group = new THREE.Group();
      group.position.z = -idx * PAGE_DEPTH;
      group.add(skinnedMesh);

      this.pagesGroup.add(group);
      this.pickMeshes.push(skinnedMesh);
      this.pages.push({
        sheet,
        group,
        skinnedMesh,
        bones,
        frontMat,
        backMat,
        turnedAt: 0,
        lastOpened: false,
      });
    }
  }

  private async hydrateRealFrontCover(): Promise<void> {
    let dataUrl: string | null = null;
    try {
      if (this.book.file && window.diandian?.router?.getDownloadedBookCover) {
        dataUrl = await window.diandian.router.getDownloadedBookCover(this.book.file.filePath);
      }
      if (!dataUrl && this.book.remoteCoverUrl && window.diandian?.library?.getCoverByUrl) {
        dataUrl = await window.diandian.library.getCoverByUrl(this.book.remoteCoverUrl);
      }
      if (!dataUrl && this.book.bookRecord?.id && this.book.bookRecord.coverUrl && window.diandian?.library?.getBookCover) {
        dataUrl = await window.diandian.library.getBookCover(this.book.bookRecord.id);
      }
    } catch {
      dataUrl = null;
    }
    if (!dataUrl || this.disposed) return;

    try {
      const img = await loadImageElement(dataUrl);
      if (this.disposed) return;
      this.realCoverImage = img;
      this.applyRealCoverImage(img);
    } catch {
      // Keep crisp editorial cover
    }
  }

  private applyOrbitCameraImmediate(): void {
    const sinPhi = Math.sin(this.orbitPhi);
    this.camera.position.set(
      this.orbitRadius * sinPhi * Math.sin(this.orbitTheta),
      this.orbitRadius * Math.cos(this.orbitPhi) + 0.08,
      this.orbitRadius * sinPhi * Math.cos(this.orbitTheta),
    );
    this.camera.lookAt(0, 0.04, 0);
  }

  private syncSize(): void {
    this.needsResize = false;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w <= 0 || h <= 0 || (w === this.lastW && h === this.lastH && dpr === this.lastDpr)) return;
    this.lastW = w;
    this.lastH = h;
    this.lastDpr = dpr;
    this.camera.aspect = w / h;
    // Automatically keep full open two-page spread comfortably framed on narrower viewports!
    const idealRadius = w / h < 1.25 ? 4.4 : 3.55;
    this.targetOrbitRadius = Math.max(this.targetOrbitRadius, idealRadius - 0.5);
    if (this.elapsed < 0.1) {
      this.orbitRadius = idealRadius;
      this.targetOrbitRadius = idealRadius;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
  }

  private readonly onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    this.isDragging = true;
    this.dragMoved = 0;
    this.lastPointer = { x: ev.clientX, y: ev.clientY };
    this.renderer.domElement.style.cursor = "grabbing";
    this.renderer.domElement.setPointerCapture(ev.pointerId);
  };

  private readonly onPointerMove = (ev: PointerEvent) => {
    if (!this.isDragging) return;
    const dx = ev.clientX - this.lastPointer.x;
    const dy = ev.clientY - this.lastPointer.y;
    this.lastPointer = { x: ev.clientX, y: ev.clientY };
    this.dragMoved += Math.hypot(dx, dy);

    this.targetOrbitTheta = Math.max(-1.25, Math.min(1.25, this.targetOrbitTheta - dx * 0.0052));
    this.targetOrbitPhi = Math.max(0.75, Math.min(2.05, this.targetOrbitPhi - dy * 0.0044));
  };

  private readonly onPointerUp = (ev: PointerEvent) => {
    if (!this.isDragging) return;
    this.isDragging = false;
    try {
      this.renderer.domElement.releasePointerCapture(ev.pointerId);
    } catch {
      // Ignore already released capture
    }
    this.renderer.domElement.style.cursor = "grab";

    // Single click directly on a 3D page turns forward (right page) or backward (left page)!
    if (this.dragMoved < 6) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hits = this.raycaster.intersectObjects(this.pickMeshes, false);
      if (hits.length > 0) {
        const hitSheet = hits[0]!.object.userData.sheetIndex as number | undefined;
        if (typeof hitSheet === "number") {
          const isAlreadyOpened = this.delayedPage > hitSheet;
          this.goToPage(isAlreadyOpened ? hitSheet : hitSheet + 1);
          return;
        }
      }
      // Fallback: clicking right/left side of screen flips cleanly
      if (this.pointerNdc.x > 0.08) this.goToPage(this.targetPage + 1);
      else if (this.pointerNdc.x < -0.08) this.goToPage(this.targetPage - 1);
    }
  };

  private readonly onWheel = (ev: WheelEvent) => {
    ev.preventDefault();
    this.targetOrbitRadius = Math.max(2.35, Math.min(5.2, this.targetOrbitRadius + ev.deltaY * 0.0022));
  };

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.style.cursor = "grab";
    el.addEventListener("pointerdown", this.onPointerDown);
    el.addEventListener("pointermove", this.onPointerMove);
    el.addEventListener("pointerup", this.onPointerUp);
    el.addEventListener("pointercancel", this.onPointerUp);
    el.addEventListener("wheel", this.onWheel, { passive: false });
  }

  private unbindEvents(): void {
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this.onPointerDown);
    el.removeEventListener("pointermove", this.onPointerMove);
    el.removeEventListener("pointerup", this.onPointerUp);
    el.removeEventListener("pointercancel", this.onPointerUp);
    el.removeEventListener("wheel", this.onWheel);
  }

  private readonly tick = () => {
    if (this.disposed) return;
    this.rafId = window.requestAnimationFrame(this.tick);

    const curDpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.needsResize || curDpr !== this.lastDpr) {
      this.syncSize();
    }

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.elapsed += dt;

    // 1. Smooth studio camera orbiting & gentle floating breath
    const camDamp = 1 - Math.exp(-8 * dt);
    this.orbitTheta = THREE.MathUtils.lerp(this.orbitTheta, this.targetOrbitTheta, camDamp);
    this.orbitPhi = THREE.MathUtils.lerp(this.orbitPhi, this.targetOrbitPhi, camDamp);
    this.orbitRadius = THREE.MathUtils.lerp(this.orbitRadius, this.targetOrbitRadius, camDamp);
    this.applyOrbitCameraImmediate();

    // Subtle <Float>-style studio levitation
    this.bookPivot.position.y = 0.09 + Math.sin(this.elapsed * 1.15) * 0.022;
    this.bookPivot.rotation.z = Math.sin(this.elapsed * 0.72) * 0.012;

    // Center closed cover (-W/2), open spread (0), or closed back cover (+W/2) cleanly!
    const bookClosed = this.delayedPage === 0 || this.delayedPage === this.sheets.length;
    const targetShiftX =
      this.delayedPage === 0
        ? -PAGE_WIDTH * 0.5
        : this.delayedPage === this.sheets.length
          ? PAGE_WIDTH * 0.5
          : 0;
    this.pagesGroup.position.x = THREE.MathUtils.lerp(
      this.pagesGroup.position.x,
      targetShiftX,
      1 - Math.exp(-6.5 * dt),
    );

    // 2. Symmetric double-arch open-book bone curvature + silky S-wave page-turn physics!
    const rotDamp = 1 - Math.exp(-9.5 * dt * (1 / EASING_FACTOR) * 0.55);
    const foldDamp = 1 - Math.exp(-9.5 * dt * (1 / EASING_FACTOR_FOLD) * 0.35);

    for (let i = 0; i < this.pages.length; i++) {
      const p = this.pages[i]!;
      const opened = this.delayedPage > i;

      if (p.lastOpened !== opened) {
        p.turnedAt = now;
        p.lastOpened = opened;
      }

      const rawTurn = Math.min(460, now - p.turnedAt) / 460;
      const turningTime = Math.sin(rawTurn * Math.PI);

      // Clean Z-stacking so active turning sheet glides cleanly above both open stacks with ZERO Z-fighting
      const stackRank = opened ? Math.max(0, this.delayedPage - 1 - i) : Math.max(0, i - this.delayedPage);
      const targetZ = -stackRank * PAGE_DEPTH + turningTime * 0.008;
      p.group.position.z = THREE.MathUtils.lerp(p.group.position.z, targetZ, 1 - Math.exp(-12 * dt));

      const bones = p.bones;
      // Mirror sign: Right page (+1) arches forward from spine then curves gently back; Left page (-1) mirrors it!
      const sideSign = opened ? -1 : 1;
      const fanRad = THREE.MathUtils.degToRad(stackRank * 0.72);

      for (let b = 0; b < bones.length; b++) {
        const bone = bones[b]!;
        let rotAngle = 0;
        let foldAngle = 0;

        if (bookClosed) {
          rotAngle = b === 0 ? (opened ? -Math.PI : 0) : 0;
        } else if (b === 0) {
          // Root bone emerges gently forward (+Z) out of the bound center spine gutter!
          rotAngle = opened
            ? -Math.PI + 0.36 - fanRad
            : -0.36 + fanRad;
        } else {
          // Symmetric double-arch & graceful S-wave bottom contour matching threejs-book.vercel.app
          let restCurve = 0;
          if (b <= 10) restCurve = 0.046;
          else if (b <= 22) restCurve = 0.007;
          else restCurve = -0.025;

          const turnWave =
            Math.sin((b * Math.PI) / bones.length) *
            turningTime *
            0.095 *
            (opened ? 1 : -1);

          rotAngle = sideSign * restCurve + turnWave;

          if (b > 7) {
            foldAngle =
              THREE.MathUtils.degToRad(opened ? -2.4 : 2.4) *
              Math.sin(((b - 7) * Math.PI) / (bones.length - 7)) *
              (0.18 + turningTime * 0.82);
          }
        }

        bone.rotation.y = THREE.MathUtils.lerp(bone.rotation.y, rotAngle, rotDamp);
        bone.rotation.x = THREE.MathUtils.lerp(bone.rotation.x, foldAngle, foldDamp);
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.cancelAnimationFrame(this.rafId);
    if (this.cascadeTimer !== null) window.clearTimeout(this.cascadeTimer);
    if (this.autoOpenTimer !== null) window.clearTimeout(this.autoOpenTimer);
    this.ro.disconnect();
    this.unbindEvents();
    this.foley.dispose();
    this.envRT.dispose();
    this.clearSkinnedPages();
    for (const d of this.disposables) {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed objects
      }
    }
    this.disposables.length = 0;
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
