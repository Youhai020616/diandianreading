import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  BookGuideContent,
  BookGuideRequest,
  BookGuideSectionItem,
  BookGuideSource,
  BookMetadataCandidate,
} from "../../src/types/desktop";
import { resolveDownloadedBook } from "../router/downloadedBooks";
import { readEpubGuidePreview, type EpubGuidePreview } from "../router/epubGuidePreview";
import { lookupFastBookMetadata } from "../router/metadataService";
import type { ModelSettings } from "../security/secretStore";
import type { KnowledgeDatabase } from "../storage/database";

const CACHE_SCHEMA_VERSION = 1;
const MEMORY_CACHE_MAX = 64;
const LLM_TIMEOUT_MS = 15_000;

export interface BookGuideServiceOptions {
  userDataDir: string;
  getModelSettings: () => ModelSettings | null;
  getDownloadDir: () => string | null;
  getDb: () => KnowledgeDatabase | null;
  lookupMetadata?: (
    input: string,
    book?: { title: string; author: string; isbn?: string },
  ) => Promise<BookMetadataCandidate | null>;
  readEpubPreview?: (filePath: string) => Promise<EpubGuidePreview | null>;
  fetchImpl?: typeof fetch;
}

interface PersistedGuideEnvelope {
  version: number;
  guide: BookGuideContent;
}

interface RawLlmGuidePayload {
  tagline?: unknown;
  themes?: unknown;
  synopsis?: unknown;
  highlights?: unknown;
  whyRead?: unknown;
  openingScene?: unknown;
}

/** Strips noisy series/publisher/author parentheticals common in Z-Library titles for better metadata recall. */
export function cleanTitleForLookup(rawTitle: string): string {
  const base = rawTitle
    .replace(/\.(epub|pdf|mobi|azw3|txt)$/i, "")
    .replace(/\s*(?:[（(][^）()]{1,30}[）)])+\s*$/g, "")
    .replace(/\s*\[[^\]]{1,30}\]\s*$/g, "")
    .replace(/^《+|》+$/g, "")
    .trim();
  return base || rawTitle.trim();
}

function normalizeCacheToken(raw: string): string {
  return cleanTitleForLookup(raw)
    .replace(/[《》「」『』【】[\]()（）·\-—:：,.，。]/g, "")
    .replace(/\s+/g, "")
    .normalize("NFKC")
    .toLowerCase();
}

export function buildBookGuideCacheKey(req: BookGuideRequest): string {
  const normTitle = normalizeCacheToken(req.title || "");
  const normAuthor = normalizeCacheToken(req.author || "");
  const hasEpub = req.filePath && /\.epub$/i.test(req.filePath) ? "epub" : "meta";
  return crypto
    .createHash("sha256")
    .update(`v${CACHE_SCHEMA_VERSION}|${normTitle}|${normAuthor}|${hasEpub}`)
    .digest("hex")
    .slice(0, 24);
}

/** Splits a dense publisher blurb cleanly into 2–3 natural paragraphs for book-page legibility. */
export function splitBlurbIntoParagraphs(blurb: string, maxParagraphs = 3): string[] {
  const clean = blurb.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];

  const explicit = clean
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 8);
  if (explicit.length >= 2) {
    return explicit.slice(0, maxParagraphs);
  }

  const single = explicit[0] ?? clean.replace(/\s+/g, " ").trim();
  if (single.length <= 96) return [single];

  const sentences = single.match(/[^。！？!?]+[。！？!?]?/g)?.map((s) => s.trim()).filter(Boolean) ?? [single];
  if (sentences.length <= 2) return [single];

  const paragraphs: string[] = [];
  let bucket = "";
  const targetLen = Math.min(125, Math.max(58, Math.ceil(single.length / Math.min(maxParagraphs, 3))));
  for (const sentence of sentences) {
    if (bucket && bucket.length + sentence.length > targetLen && paragraphs.length < maxParagraphs - 1) {
      paragraphs.push(bucket);
      bucket = sentence;
    } else {
      bucket = bucket ? `${bucket}${sentence}` : sentence;
    }
  }
  if (bucket) paragraphs.push(bucket);
  return paragraphs.slice(0, maxParagraphs);
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function parseStringArray(raw: unknown, maxItems: number, maxLen: number, minLen = 2): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const s = cleanText(item, maxLen);
    if (s.length >= minLen && !out.includes(s)) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function parseHighlights(raw: unknown): BookGuideSectionItem[] {
  if (!Array.isArray(raw)) return [];
  const out: BookGuideSectionItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as { title?: unknown; detail?: unknown };
    const title = cleanText(obj.title, 20);
    const detail = cleanText(obj.detail, 110);
    if (title.length >= 2 && detail.length >= 14) {
      out.push({ title, detail });
    }
    if (out.length >= 4) break;
  }
  return out;
}

function extractJsonObject(raw: string): RawLlmGuidePayload | null {
  const stripped = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const match = /\{[\s\S]*\}/.exec(stripped);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as RawLlmGuidePayload;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export class BookGuideService {
  private readonly cacheDir: string;
  private readonly getModelSettings: () => ModelSettings | null;
  private readonly getDownloadDir: () => string | null;
  private readonly getDb: () => KnowledgeDatabase | null;
  private readonly lookupMetadata: (
    input: string,
    book?: { title: string; author: string; isbn?: string },
  ) => Promise<BookMetadataCandidate | null>;
  private readonly readEpubPreview: (filePath: string) => Promise<EpubGuidePreview | null>;
  private readonly fetchImpl: typeof fetch;

  private readonly memoryCache = new Map<string, BookGuideContent>();
  private readonly inFlight = new Map<string, Promise<BookGuideContent>>();

  constructor(opts: BookGuideServiceOptions) {
    this.cacheDir = path.join(opts.userDataDir, "cache", "book-guides");
    this.getModelSettings = opts.getModelSettings;
    this.getDownloadDir = opts.getDownloadDir;
    this.getDb = opts.getDb;
    this.lookupMetadata = opts.lookupMetadata ?? lookupFastBookMetadata;
    this.readEpubPreview = opts.readEpubPreview ?? readEpubGuidePreview;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  public async getGuide(req: BookGuideRequest): Promise<BookGuideContent> {
    const cleanTitle = (req.title || "").trim();
    if (!cleanTitle) {
      throw new Error("缺少书名，无法生成图书导读。");
    }

    const cacheKey = buildBookGuideCacheKey(req);

    if (!req.forceRefresh) {
      const mem = this.memoryCache.get(cacheKey);
      if (mem) {
        return { ...mem, cached: true };
      }
      const disk = await this.readDiskCache(cacheKey);
      if (disk) {
        this.rememberInMemory(cacheKey, disk);
        return { ...disk, cached: true };
      }
    }

    const existingFlight = this.inFlight.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }

    const task = this.buildFreshGuide(req, cacheKey)
      .then(async (guide) => {
        if (this.isWorthCaching(guide)) {
          this.rememberInMemory(cacheKey, guide);
          await this.writeDiskCache(cacheKey, guide).catch(() => undefined);
        }
        return guide;
      })
      .finally(() => {
        this.inFlight.delete(cacheKey);
      });

    this.inFlight.set(cacheKey, task);
    return task;
  }

  private isWorthCaching(guide: BookGuideContent): boolean {
    if (guide.sources.includes("llm")) return true;
    if (guide.sources.includes("epub") && (guide.toc.length > 0 || Boolean(guide.excerpt))) return true;
    const totalSynopsisLen = guide.synopsis.reduce((acc, p) => acc + p.length, 0);
    return totalSynopsisLen >= 60;
  }

  private rememberInMemory(key: string, guide: BookGuideContent): void {
    if (this.memoryCache.has(key)) this.memoryCache.delete(key);
    this.memoryCache.set(key, guide);
    if (this.memoryCache.size > MEMORY_CACHE_MAX) {
      const oldest = this.memoryCache.keys().next().value;
      if (oldest) this.memoryCache.delete(oldest);
    }
  }

  private cacheFilePath(cacheKey: string): string {
    return path.join(this.cacheDir, `${cacheKey}.json`);
  }

  private async readDiskCache(cacheKey: string): Promise<BookGuideContent | null> {
    try {
      const raw = await fs.readFile(this.cacheFilePath(cacheKey), "utf8");
      const parsed = JSON.parse(raw) as PersistedGuideEnvelope;
      if (
        parsed?.version === CACHE_SCHEMA_VERSION &&
        parsed.guide &&
        Array.isArray(parsed.guide.synopsis) &&
        parsed.guide.synopsis.length > 0
      ) {
        return parsed.guide;
      }
      return null;
    } catch {
      return null;
    }
  }

  private async writeDiskCache(cacheKey: string, guide: BookGuideContent): Promise<void> {
    await fs.mkdir(this.cacheDir, { recursive: true });
    const filePath = this.cacheFilePath(cacheKey);
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    const payload: PersistedGuideEnvelope = {
      version: CACHE_SCHEMA_VERSION,
      guide: { ...guide, cached: false },
    };
    await fs.writeFile(tmpPath, JSON.stringify(payload), "utf8");
    await fs.rename(tmpPath, filePath);
  }

  private collectUserQuotes(req: BookGuideRequest): Array<{ quote: string; chapter?: string }> {
    const db = this.getDb();
    if (!db) return [];
    try {
      let bookId = req.bookId;
      if (!bookId) {
        const lookupName = cleanTitleForLookup(req.title);
        const matches = db.listBooks(lookupName);
        const normTarget = normalizeCacheToken(req.title);
        const found = matches.find((b) => normalizeCacheToken(b.title) === normTarget);
        bookId = found?.id;
      }
      if (!bookId) return [];
      const highlights = db.listHighlights(bookId);
      return highlights
        .filter((h) => (h.quote || "").trim().length >= 14)
        .slice(0, 3)
        .map((h) => ({
          quote: h.quote.trim().slice(0, 180),
          chapter: h.chapter?.trim() || undefined,
        }));
    } catch {
      return [];
    }
  }

  private async inspectLocalEpub(filePath?: string): Promise<EpubGuidePreview | null> {
    if (!filePath || !/\.epub$/i.test(filePath)) return null;
    const downloadDir = this.getDownloadDir();
    if (!downloadDir) return null;
    try {
      const realPath = await resolveDownloadedBook(downloadDir, filePath);
      return await this.readEpubPreview(realPath);
    } catch {
      return null;
    }
  }

  private async synthesizeWithLlm(params: {
    title: string;
    author: string;
    publisher: string;
    publishedYear: string;
    officialBlurb: string;
    toc: string[];
    epubExcerptText: string;
    hasLocalExcerpt: boolean;
  }): Promise<RawLlmGuidePayload | null> {
    const ms = this.getModelSettings();
    if (!ms?.apiKey?.trim() || !ms.baseUrl?.trim() || !ms.model?.trim()) {
      return null;
    }

    const cleanBase = ms.baseUrl.replace(/\/+$/, "");
    const contextParts: string[] = [`书名：《${params.title}》`];
    if (params.author) contextParts.push(`作者：${params.author}`);
    if (params.publisher || params.publishedYear) {
      contextParts.push(`出版：${[params.publisher, params.publishedYear].filter(Boolean).join(" · ")}`);
    }
    if (params.officialBlurb) {
      contextParts.push(`【官方简介】\n${params.officialBlurb.slice(0, 800)}`);
    }
    if (params.toc.length > 0) {
      contextParts.push(`【章节目录】\n${params.toc.slice(0, 10).join(" / ")}`);
    }
    if (params.epubExcerptText) {
      contextParts.push(`【正文开篇节选】\n${params.epubExcerptText.slice(0, 500)}`);
    }

    const systemPrompt = [
      "你是资深图书编辑与书评人，为 3D 书店的实体翻页导读册撰写「读前内容简介」。",
      "目标：让没读过这本书的读者翻完这几页后，立刻清楚这本书到底讲了什么故事/核心论点、有哪些核心人物或脉络、以及为什么值得一读。",
      "硬性规则：",
      "1. 全部输出具体、扎实的本书内容，严禁任何放之四海而皆准的泛泛套话（严禁出现「带着问题翻开」「边读边划线」「浓缩成三句话推荐给朋友」「和伙伴聊聊」「观察作者如何展开」等空话）。",
      "2. 小说/悬疑/推理类作品必须讲清时代背景、核心起因、主要人物关系与核心冲突，但绝对不要剧透最终结局或核心反转。",
      "3. 非虚构/社科/经管/科普类作品必须讲清作者直面的核心问题、核心观点与代表性案例或方法框架。",
      "4. 忠实可靠：优先依据已提供的简介/目录/节选；若是知名图书，结合准确知识写出干货内容；若书名冷门且参考资料稀缺，只基于已知信息如实归纳，绝不编造情节，也绝不伪造原文引号金句。",
      "5. 使用简体中文，文风克制凝练有书卷气，严格只输出一个合法 JSON 对象，不要输出 Markdown 代码块或额外解释。",
    ].join("\n");

    const userPrompt = [
      contextParts.join("\n\n"),
      "",
      "请严格返回以下 JSON 结构：",
      "{",
      '  "tagline": "一句话概括本书最抓人的故事设定或核心命题（16-34字）",',
      '  "themes": ["2到4个精准的主题或类型标签，每个2-6字"],',
      '  "synopsis": [',
      '    "第一段（85-130字）：交代背景、起因或全书切入的核心问题，必须具体到人名/事件/核心对象",',
      '    "第二段（85-130字）：展开主线推进或核心论述脉络，让读者清楚全书在讲什么（不剧透结局）",',
      '    "第三段（60-95字）：概括全书的情感基调、思想张力或阅读体验"',
      "  ],",
      '  "highlights": [',
      '    { "title": "具体人物/主线/核心概念（<=14字）", "detail": "紧扣本书的具体解读（45-78字）" },',
      '    { "title": "...", "detail": "..." },',
      '    { "title": "...", "detail": "..." }',
      "  ],",
      '  "whyRead": [',
      '    "具体的叙事手法、结构特色或语言魅力（40-72字）",',
      '    "这本书最打动人的地方，以及适合什么心境/兴趣的读者（40-72字）"',
      "  ]" +
        (params.hasLocalExcerpt
          ? ""
          : ',\n  "openingScene": "90-145字，客观勾勒开篇情境、核心悬念或全书起笔方式，切忌杜撰原文引号"'),
      "}",
    ].join("\n");

    try {
      const res = await this.fetchImpl(`${cleanBase}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ms.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: ms.model.trim(),
          temperature: 0.35,
          max_tokens: 1100,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content ?? "";
      return extractJsonObject(rawContent);
    } catch {
      return null;
    }
  }

  private async buildFreshGuide(req: BookGuideRequest, cacheKey: string): Promise<BookGuideContent> {
    const cleanTitle = cleanTitleForLookup(req.title);
    const existingBlurb = (req.description || "").trim();
    const lookupQuery = req.isbn?.trim() || cleanTitle;

    const [epubRes, metaRes] = await Promise.allSettled([
      this.inspectLocalEpub(req.filePath),
      this.lookupMetadata(lookupQuery, {
        title: cleanTitle,
        author: (req.author || "").trim(),
        isbn: req.isbn?.trim(),
      }),
    ]);

    const epub = epubRes.status === "fulfilled" ? epubRes.value : null;
    const online = metaRes.status === "fulfilled" ? metaRes.value : null;
    const userQuotes = this.collectUserQuotes(req);

    const sources: BookGuideSource[] = [];
    if (epub) sources.push("epub");
    if (online && (online.description || online.publisher || online.publishedYear)) {
      sources.push("online-meta");
    }
    if (userQuotes.length > 0) sources.push("local-notes");
    if (existingBlurb) sources.push("existing");

    const bestAuthor = (req.author || "").trim() || epub?.author || online?.author || "";
    const bestPublisher = (req.publisher || "").trim() || epub?.publisher || online?.publisher || "";
    const bestYear = (req.publishedYear || "").trim() || epub?.publishedYear || online?.publishedYear || "";
    const bestIsbn = (req.isbn || "").trim() || online?.isbn || "";

    // Pick the richest real blurb across EPUB OPF, online catalog (WeRead/Google Books), and request
    const blurbCandidates = [epub?.description ?? "", online?.description ?? "", existingBlurb]
      .map((b) => b.trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    const officialBlurb = blurbCandidates[0] ?? "";

    const toc = epub?.toc ?? [];
    const epubExcerptText = epub?.excerpt ? epub.excerpt.paragraphs.join("\n") : "";

    const llm = await this.synthesizeWithLlm({
      title: cleanTitle,
      author: bestAuthor,
      publisher: bestPublisher,
      publishedYear: bestYear,
      officialBlurb,
      toc,
      epubExcerptText,
      hasLocalExcerpt: Boolean(epub?.excerpt),
    });

    const llmSynopsis = llm ? parseStringArray(llm.synopsis, 3, 200, 20) : [];
    const llmHighlights = llm ? parseHighlights(llm.highlights) : [];
    const llmWhyRead = llm ? parseStringArray(llm.whyRead, 3, 140, 14) : [];
    const llmThemes = llm ? parseStringArray(llm.themes, 4, 14, 2) : [];
    const llmTagline = llm ? cleanText(llm.tagline, 46) : "";
    const llmOpeningScene = llm ? cleanText(llm.openingScene, 220) : "";

    if (llmSynopsis.length > 0 || llmHighlights.length > 0) {
      sources.push("llm");
    }

    // Build final concrete synopsis (LLM synthesized grounded summary -> official WeRead/OPF blurb -> honest minimal fallback)
    const fallbackBlurbParagraphs = officialBlurb ? splitBlurbIntoParagraphs(officialBlurb, 3) : [];
    const synopsis =
      llmSynopsis.length > 0
        ? llmSynopsis
        : fallbackBlurbParagraphs.length > 0
          ? fallbackBlurbParagraphs
          : [
              `《${cleanTitle}》${bestAuthor ? `由 ${bestAuthor} 创作` : ""}${bestPublisher ? `，${bestPublisher}${bestYear ? `（${bestYear}）` : ""}出版` : ""}。当前暂未获取到这本书的完整简介。`,
              req.filePath
                ? "本书完整正文已在你的本地书房中，可直接点右上角「翻开全本阅读」进入正文。"
                : "连接网络或配置阅读模型后重新翻开，即可自动生成详细内容导读；也可以直接点右上角下载全本阅读。",
            ];

    // Prefer genuine local EPUB excerpt > LLM opening context > saved user quotes
    let excerpt: BookGuideContent["excerpt"];
    if (epub?.excerpt && epub.excerpt.paragraphs.length > 0) {
      excerpt = {
        heading: epub.excerpt.heading,
        paragraphs: epub.excerpt.paragraphs,
        source: "epub",
      };
    } else if (llmOpeningScene.length >= 24) {
      excerpt = {
        heading: "开篇情境与看点",
        paragraphs: splitBlurbIntoParagraphs(llmOpeningScene, 2),
        source: "guide",
      };
    } else if (userQuotes.length > 0) {
      excerpt = {
        heading: "我的馆藏划线",
        paragraphs: userQuotes.map((q) => `「${q.quote}」`),
        source: "highlight",
      };
    }

    const themes =
      llmThemes.length > 0
        ? llmThemes
        : epub?.subjects && epub.subjects.length > 0
          ? epub.subjects.slice(0, 4)
          : [];

    const tagline =
      llmTagline ||
      (officialBlurb
        ? (officialBlurb.split(/[。！？!?\n]/)[0] ?? "").trim().slice(0, 42)
        : "");

    return {
      cacheKey,
      tagline,
      themes,
      synopsis,
      highlights: llmHighlights,
      whyRead: llmWhyRead,
      toc,
      excerpt,
      enrichedMeta: {
        author: bestAuthor || undefined,
        publisher: bestPublisher || undefined,
        publishedYear: bestYear || undefined,
        isbn: bestIsbn || undefined,
        officialBlurb: officialBlurb || undefined,
      },
      userQuotes: userQuotes.length > 0 ? userQuotes : undefined,
      sources,
      generatedAt: new Date().toISOString(),
      cached: false,
    };
  }
}
