import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BookGuideService,
  cleanTitleForLookup,
  splitBlurbIntoParagraphs,
} from "../electron/library/bookGuideService";
import { readEpubGuidePreviewFromBuffer } from "../electron/router/epubGuidePreview";
import { buildLibrary3DBooks } from "../src/components/library3d/libraryBookModel";
import { buildGuideBookSheets } from "../src/components/library3d/threeBookFlipScene";
import type { BookGuideContent, ZlibBookItem } from "../src/types/desktop";

function makeSyntheticEpubBuffer(): Buffer {
  const files: Record<string, Uint8Array> = {
    "META-INF/container.xml": Buffer.from(
      '<container version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>',
    ),
    "OEBPS/content.opf": Buffer.from(`<?xml version="1.0" encoding="utf-8"?>
      <package xmlns="http://www.idpf.org/2007/opf" version="3.0">
        <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
          <dc:title>白夜行</dc:title>
          <dc:creator>东野圭吾</dc:creator>
          <dc:publisher>南海出版公司</dc:publisher>
          <dc:date>2013-01-01</dc:date>
          <dc:description>1973年，大阪一栋废弃建筑内发现一具男尸，此后十九年，嫌疑人之女雪穗与被害者之子桐原亮司走上截然不同却彼此缠绕的人生。</dc:description>
          <dc:subject>推理小说</dc:subject>
          <dc:subject>社会派</dc:subject>
        </metadata>
        <manifest>
          <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
          <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
          <item id="ch1" href="ch01.xhtml" media-type="application/xhtml+xml"/>
        </manifest>
        <spine>
          <itemref idref="cover"/>
          <itemref idref="ch1"/>
        </spine>
      </package>`),
    "OEBPS/nav.xhtml": Buffer.from(`<?xml version="1.0" encoding="utf-8"?>
      <html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
        <body>
          <nav epub:type="toc">
            <ol>
              <li><a href="cover.xhtml">封面</a></li>
              <li><a href="copyright.xhtml">版权页</a></li>
              <li><a href="ch01.xhtml">第一章 废弃大楼的暗影</a></li>
              <li><a href="ch02.xhtml">第二章 十九年的追踪</a></li>
              <li><a href="ch03.xhtml">第三章 白夜尽头</a></li>
            </ol>
          </nav>
        </body>
      </html>`),
    "OEBPS/cover.xhtml": Buffer.from(`<html><body><h1>白夜行</h1><p>封面页</p></body></html>`),
    "OEBPS/ch01.xhtml": Buffer.from(`<?xml version="1.0" encoding="utf-8"?>
      <html>
        <body>
          <h1>第一章 废弃大楼的暗影</h1>
          <p>一九七三年十月的大阪街角阴雨绵绵，一栋尚未竣工便被搁置的废弃大楼静静立在旧商店街边缘，昏暗的楼梯间里回荡着滴水声。</p>
          <p>刑警笹垣润三在接到报案后匆匆赶到现场，他在潮湿的水泥地面上发现了那位当铺老板的遗体，也由此开启了横跨十九年的漫长追查。</p>
          <p>案件表面看似一桩寻常的图财害命，却在每一条线索即将闭环之际戛然而止，只留下两个沉默少年在时代洪流中逐渐成长的背影。</p>
        </body>
      </html>`),
  };
  return Buffer.from(zipSync(files));
}

function makeLiveBook(title: string, author = "东野圭吾"): ZlibBookItem {
  return {
    bookRef: `ref-${title}`,
    id: title,
    hash: `h-${title}`,
    title,
    author,
    publisher: "",
    coverUrl: "https://static.zlibcdn.com/covers/byx.jpg",
    extension: "epub",
    size: "1.4 MB",
    year: "2013",
    language: "chinese",
    description: "",
  };
}

describe("BookGuideService & EPUB guide preview", () => {
  let tmpDir: string;
  let downloadDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "book-guide-test-"));
    downloadDir = path.join(tmpDir, "downloads");
    await fs.mkdir(downloadDir, { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("cleans noisy Z-Library edition suffixes before metadata lookup", () => {
    expect(cleanTitleForLookup("克林索尔的最后夏天（黑塞自传式作品）（果麦经典）（赫尔曼·黑塞）")).toBe(
      "克林索尔的最后夏天",
    );
    expect(cleanTitleForLookup("《白夜行》 (东野圭吾).epub")).toBe("白夜行");
  });

  it("extracts OPF metadata, filtered TOC, and real Chapter 1 excerpt from EPUB archives", async () => {
    const preview = await readEpubGuidePreviewFromBuffer(makeSyntheticEpubBuffer());
    expect(preview).not.toBeNull();
    expect(preview!.title).toBe("白夜行");
    expect(preview!.author).toBe("东野圭吾");
    expect(preview!.publisher).toBe("南海出版公司");
    expect(preview!.publishedYear).toBe("2013");
    expect(preview!.subjects).toEqual(["推理小说", "社会派"]);
    expect(preview!.toc).toEqual([
      "第一章 废弃大楼的暗影",
      "第二章 十九年的追踪",
      "第三章 白夜尽头",
    ]);
    expect(preview!.excerpt?.heading).toBe("第一章 废弃大楼的暗影");
    expect(preview!.excerpt?.paragraphs.length).toBeGreaterThanOrEqual(2);
    expect(preview!.excerpt?.paragraphs[0]).toContain("一九七三年十月");
  });

  it("synthesizes rich AI guide grounded in metadata, persists disk cache, and dedupes concurrent calls", async () => {
    const lookupMetadata = vi.fn(async () => ({
      source: "weread" as const,
      title: "白夜行",
      author: "东野圭吾",
      isbn: "9787544258609",
      publisher: "南海出版公司",
      publishedYear: "2013",
      description:
        "只希望能手牵手在太阳下散步。1973年大阪一栋废弃建筑内发现男尸，此后的十九年间，两个少年在阴影与光亮间彼此共生。",
      coverUrl: "",
    }));

    const fetchMock = vi.fn(async () => {
      const llmJson = {
        tagline: "十九年暗夜同行：两个背负秘密的少年，在光与影之间彼此照亮又彼此吞噬。",
        themes: ["社会派推理", "双线叙事", "人性宿命"],
        synopsis: [
          "1973年大阪一栋废弃大楼里发生了一起离奇的当铺老板命案，警方耗尽心力却始终找不到决定性证据，案件最终不了了之。",
          "此后的十九年间，被害者的儿子桐原亮司与嫌疑人的女儿唐泽雪穗走上截然不同的人生道路：一个潜行于城市底层暗影，一个蜕变为优雅耀眼的精英女性，而他们身边却接连发生蹊跷事件。",
          "全书没有正面刻画两人的内心独白，而是借刑警笹垣润三的执着追踪与旁观者视角，层层拼出日本经济高速增长期背后的残酷与悲怆。",
        ],
        highlights: [
          { title: "桐原亮司与唐泽雪穗", detail: "一暗一明、彼此互为太阳与影子的极端共生关系，构成全书最震撼的情感核心。" },
          { title: "全员侧写的冷峻拼图", detail: "东野圭吾刻意剥离两位主角的内心描写，让读者像刑警一样从旁人碎片中拼凑真相。" },
          { title: "十九年日本时代切片", detail: "从七十年代旧商店街到泡沫经济顶峰，时代变迁与个人命运严丝合缝地交织。" },
        ],
        whyRead: [
          "克制冷静的白描笔法赋予悬疑故事史诗般的厚重感，几乎没有多余废笔。",
          "适合喜欢高密度人物群像、宿命感叙事与社会派推理的读者，翻开后极易一口气读完。",
        ],
        openingScene:
          "故事自1973年秋雨中的大阪旧商店街拉开序幕：废弃大楼里的离奇尸体、沉默寡言的当铺男孩，以及一双在阴霾中悄悄注视着一切的眼睛，为长达十九年的暗夜纠葛埋下伏笔。",
      };
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify(llmJson) } }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const service = new BookGuideService({
      userDataDir: tmpDir,
      getModelSettings: () => ({
        provider: "deepseek",
        model: "deepseek-flash",
        baseUrl: "https://api.deepseek.com/v1",
        apiKey: "test-key",
      }),
      getDownloadDir: () => downloadDir,
      getDb: () => null,
      lookupMetadata,
      fetchImpl: fetchMock,
    });

    // Concurrent calls should deduplicate into a single LLM & metadata fetch
    const [first, concurrent] = await Promise.all([
      service.getGuide({ title: "白夜行", author: "东野圭吾" }),
      service.getGuide({ title: "白夜行", author: "东野圭吾" }),
    ]);

    expect(lookupMetadata).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first.sources).toContain("llm");
    expect(first.sources).toContain("online-meta");
    expect(first.synopsis).toHaveLength(3);
    expect(first.highlights).toHaveLength(3);
    expect(first.enrichedMeta?.publisher).toBe("南海出版公司");
    expect(concurrent.tagline).toBe(first.tagline);

    // A brand-new service instance pointing to the same userDataDir should hit disk cache immediately
    const service2 = new BookGuideService({
      userDataDir: tmpDir,
      getModelSettings: () => null,
      getDownloadDir: () => downloadDir,
      getDb: () => null,
      lookupMetadata,
      fetchImpl: fetchMock,
    });
    const fromDisk = await service2.getGuide({ title: "白夜行", author: "东野圭吾" });
    expect(fromDisk.cached).toBe(true);
    expect(fromDisk.highlights).toHaveLength(3);
    expect(lookupMetadata).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back cleanly to real EPUB TOC, Chapter 1 excerpt, and official blurb when offline without LLM", async () => {
    const epubPath = path.join(downloadDir, "白夜行.epub");
    await fs.writeFile(epubPath, makeSyntheticEpubBuffer());

    const service = new BookGuideService({
      userDataDir: tmpDir,
      getModelSettings: () => null,
      getDownloadDir: () => downloadDir,
      getDb: () => null,
      lookupMetadata: async () => null,
    });

    const guide = await service.getGuide({
      title: "白夜行",
      author: "东野圭吾",
      filePath: epubPath,
    });

    expect(guide.sources).toContain("epub");
    expect(guide.synopsis.join("")).toContain("1973年");
    expect(guide.toc).toEqual([
      "第一章 废弃大楼的暗影",
      "第二章 十九年的追踪",
      "第三章 白夜尽头",
    ]);
    expect(guide.excerpt?.source).toBe("epub");
    expect(guide.excerpt?.paragraphs[0]).toContain("一九七三年十月");
  });

  it("builds substantive zero-boilerplate 3D flip book sheets for both online guides and local EPUBs", () => {
    const [liveBook] = buildLibrary3DBooks([], [], [makeLiveBook("白夜行")]);
    expect(liveBook).toBeDefined();

    const onlineGuide: BookGuideContent = {
      cacheKey: "test-key",
      tagline: "十九年暗夜同行：两个背负秘密的少年在光与影间彼此共生。",
      themes: ["社会派推理", "双线叙事"],
      synopsis: [
        "1973年大阪废弃大楼命案成为横跨十九年命运纠葛的起点。",
        "桐原亮司潜行暗处，唐泽雪穗步入上流，刑警笹垣润三紧追不舍。",
      ],
      highlights: [
        { title: "双线暗涌", detail: "两个主角从未在正文中正面交谈，却处处彼此呼应。" },
        { title: "冷峻侧写", detail: "通过数十位配角视角拼出跨越时代的悬疑全景。" },
      ],
      whyRead: ["结构精巧克制，极易一口气读完。", "兼具推理悬念与深刻的人性剖析。"],
      toc: [],
      excerpt: {
        heading: "开篇情境与看点",
        paragraphs: ["1973年秋雨夜的废弃大楼案拉开序幕，所有线索都指向两个沉默的孩子。"],
        source: "guide",
      },
      sources: ["online-meta", "llm"],
      generatedAt: "2026-12-03T00:00:00.000Z",
      cached: false,
    };

    const sheets = buildGuideBookSheets(liveBook!, { guide: onlineGuide });
    expect(sheets).toHaveLength(3); // Cover + 2 rich spreads + Back Cover
    expect(sheets[1]!.front.spreadLabel).toBe("内容简介");
    expect(sheets[2]!.front.spreadLabel).toBe("核心脉络");
    expect(sheets[1]!.back.items).toHaveLength(2);
    expect(sheets[2]!.front.quoteBox?.text).toContain("1973年秋雨夜");

    // Ensure ZERO generic boilerplate text survives anywhere in the generated book!
    const serialized = JSON.stringify(sheets);
    expect(serialized).not.toContain("带着核心问题翻开");
    expect(serialized).not.toContain("边读边留痕");
    expect(serialized).not.toContain("最想回应的时代背景");
    expect(serialized).not.toContain("此刻的阅读随想");

    // With local EPUB TOC + opening excerpt, automatically expands to a 3rd dedicated spread ("目录试读")!
    const epubGuide: BookGuideContent = {
      ...onlineGuide,
      toc: ["第一章 废弃大楼的暗影", "第二章 十九年的追踪"],
      excerpt: {
        heading: "第一章 废弃大楼的暗影",
        paragraphs: ["一九七三年十月的大阪街角阴雨绵绵……"],
        source: "epub",
      },
      sources: ["epub", "llm"],
    };
    const epubSheets = buildGuideBookSheets(liveBook!, { guide: epubGuide });
    expect(epubSheets).toHaveLength(4); // Cover + 3 rich spreads + Back Cover
    expect(epubSheets[2]!.back.tocItems).toEqual(["第一章 废弃大楼的暗影", "第二章 十九年的追踪"]);
    expect(epubSheets[3]!.front.spreadLabel).toBe("目录试读");
    expect(epubSheets[3]!.front.paragraphs?.[0]).toContain("一九七三年十月");
  });

  it("splits dense single-paragraph official blurbs into clean paragraphs", () => {
    const longBlurb =
      "这是一段很长的第一句，用来交代故事发生的背景和年代与地点。第二句话继续展开主角面临的巨大困境与时代变革，让读者进入情境。第三句话引出核心悬念和人物之间千丝万缕的宿命牵绊，留下强烈的阅读期待。第四句话补充说明作者的叙事手法与全书的思想深度。";
    const paras = splitBlurbIntoParagraphs(longBlurb, 3);
    expect(paras.length).toBeGreaterThanOrEqual(2);
    expect(paras.length).toBeLessThanOrEqual(3);
  });
});
