import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CARD_TEMPLATES, renderReadingCardHtml } from "../electron/cards/cardTemplates";
import {
  appendHighlightsToDailyNote,
  buildObsidianDeepLink,
  exportAllBooksToObsidian,
  exportBookToObsidian,
  exportDraftToObsidian,
  exportObsidianBookshelfIndex,
  saveObsidianExportConfig,
} from "../electron/export/obsidianExporter";
import { availableObsidianVault, listObsidianVaults } from "../electron/export/obsidianVaults";
import { KnowledgeDatabase } from "../electron/storage/database";
import { TwinStore } from "../electron/twin/twinStore";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("Obsidian vault discovery", () => {
  it("lists only available registered folders, ordered by their latest recorded use", async () => {
    const root = fs.realpathSync(makeTempDir("diandian-vaults-"));
    const config = path.join(root, "obsidian");
    const personal = path.join(root, "personal", "笔记");
    const work = path.join(root, "work", "笔记");
    for (const dir of [config, personal, work]) fs.mkdirSync(dir, { recursive: true });
    const registryPath = path.join(config, "obsidian.json");
    fs.writeFileSync(registryPath, JSON.stringify({ vaults: {
      old: { path: personal, ts: 100 },
      second: { path: work, ts: 200 },
      recent: { path: personal + path.sep, ts: 300 },
      stale: { path: path.join(root, "gone"), ts: 900 },
      file: { path: registryPath },
      relative: { path: "personal" },
      malformed: null,
    } }));

    expect(await listObsidianVaults(root)).toEqual([
      { name: "笔记", path: personal, lastOpened: 300 },
      { name: "笔记", path: work, lastOpened: 200 },
    ]);
  });

  it("allows manual or legacy bindings without a readable registry and ignores unavailable bindings", async () => {
    const root = fs.realpathSync(makeTempDir("diandian-vaults-"));
    expect(await listObsidianVaults(root)).toEqual([]);
    fs.mkdirSync(path.join(root, "obsidian"));
    fs.writeFileSync(path.join(root, "obsidian", "obsidian.json"), "{");
    await expect(listObsidianVaults(root)).rejects.toThrow("无法读取");
    expect(availableObsidianVault(root)).toBe(root);
    expect(availableObsidianVault(path.join(root, "moved"))).toBe("");
  });
});

describe("Obsidian incremental exporter", () => {
  it("opens the exact note when multiple vaults have the same name", () => {
    const root = makeTempDir("diandian-vaults-");
    const rel = "读书笔记/第一章 #1.md";
    const links = ["工作 空间", "私人 空间"].map((parent) => {
      const vault = path.join(root, parent, "我的笔记");
      const uri = new URL(buildObsidianDeepLink(vault, rel));
      expect(uri.protocol).toBe("obsidian:");
      expect(uri.hostname).toBe("open");
      expect(uri.searchParams.get("path")).toBe(path.join(vault, rel));
      return uri.href;
    });
    expect(links[0]).not.toBe(links[1]);
  });

  it("tracks user renames via diandian_id and protects manual edits with conflict copy", () => {
    const dir = makeTempDir("diandian-obs-");
    const vault = path.join(dir, "MyVault");
    fs.mkdirSync(vault, { recursive: true });
    const db = new KnowledgeDatabase(path.join(dir, "db.sqlite3"));

    try {
      const book = db.findOrCreateBook({
        title: "思考，快与慢: 双系统",
        author: "丹尼尔·卡尼曼",
      });
      db.addHighlight({
        bookId: book.id,
        quote: "系统一运转得既快又自动，几乎不费力气。",
        note: "直觉陷阱",
      });

      // 1. Initial write
      const r1 = exportBookToObsidian(db, vault, book.id);
      expect(r1.status).toBe("written");
      expect(new URL(r1.deepLink).searchParams.get("path")).toBe(
        path.join(fs.realpathSync(vault), r1.writtenRelativePath),
      );

      // 2. Unchanged skip
      const r2 = exportBookToObsidian(db, vault, book.id);
      expect(r2.status).toBe("unchanged");

      // 3. Simulate user renaming/moving the note inside Obsidian (without changing content)
      const oldAbs = path.join(vault, r1.writtenRelativePath);
      const renamedRel = "ReadingArchive/Kahneman-Fast-Slow.md";
      const renamedAbs = path.join(vault, renamedRel);
      fs.mkdirSync(path.dirname(renamedAbs), { recursive: true });
      fs.renameSync(oldAbs, renamedAbs);

      // Add a new highlight and export again -> should update renamed file in place!
      db.addHighlight({ bookId: book.id, quote: "眼见即为全部（WYSIATI）。" });
      const r3 = exportBookToObsidian(db, vault, book.id);
      expect(r3.status).toBe("written");
      expect(r3.writtenRelativePath).toBe(renamedRel);
      expect(fs.existsSync(oldAbs)).toBe(false);

      // 4. Simulate user adding personal notes outside managed block + custom YAML keys/tags -> seamless merge!
      const beforeUserEdit = fs.readFileSync(renamedAbs, "utf8");
      const withCustomFrontmatter = beforeUserEdit.replace(
        "\n---\n",
        '\nmy_rating: 5\ncustom_note: "keep-me"\n---\n',
      );
      fs.writeFileSync(
        renamedAbs,
        `${withCustomFrontmatter}\n## 我在 Obsidian 里手工补充的段落\n[[心智模型]]\n`,
        "utf8",
      );
      db.addHighlight({ bookId: book.id, quote: "锚定效应无处不在。" });
      const r4 = exportBookToObsidian(db, vault, book.id);
      expect(r4.status).toBe("merged");
      expect(r4.preservedUserEdits).toBe(true);
      const mergedDisk = fs.readFileSync(renamedAbs, "utf8");
      expect(mergedDisk).toContain("我在 Obsidian 里手工补充的段落");
      expect(mergedDisk).toContain("[[心智模型]]");
      expect(mergedDisk).toContain("my_rating: 5");
      expect(mergedDisk).toContain('custom_note: "keep-me"');
      expect(mergedDisk).toContain("锚定效应无处不在。");

      // 5. Simulate user modifying text INSIDE the managed block -> must write conflict copy!
      fs.writeFileSync(renamedAbs, mergedDisk.replace("锚定效应无处不在。", "手工改写了同步正文"), "utf8");
      db.addHighlight({ bookId: book.id, quote: "前景理论决定风险偏好。" });
      const r5 = exportBookToObsidian(db, vault, book.id);
      expect(r5.status).toBe("conflict");
      expect(r5.writtenRelativePath.endsWith(".diandian-conflict.md")).toBe(true);
      expect(fs.readFileSync(renamedAbs, "utf8")).toContain("手工改写了同步正文");
    } finally {
      db.close();
    }
  });

  it("groups chapters in book order, renders templates & folder modes, batch exports, and deduplicates Daily Notes", () => {
    const dir = makeTempDir("diandian-obs-batch-");
    const vault = path.join(dir, "MyVault");
    fs.mkdirSync(vault, { recursive: true });
    const db = new KnowledgeDatabase(path.join(dir, "db.sqlite3"));

    try {
      saveObsidianExportConfig(db, {
        booksSubdir: "Reading/Books",
        folderMode: "category",
        templatePreset: "callout",
        dailyNoteEnabled: true,
        dailyNoteFolder: "Daily",
      });

      const book = db.findOrCreateBook({
        title: "纳瓦尔宝典",
        author: "埃里克·乔根森",
        category: "商业理财",
        readingStatus: "finished",
        readingProgress: 100,
        readingTimeSec: 7500,
        finishedAt: "2026-11-30",
        source: "weread",
        sourceLocator: "https://weread.qq.com/web/reader/3300195396",
      });
      // Insert out of chronological order across chapters to verify chapter grouping & book order.
      const hLaterCh = db.addHighlight({
        bookId: book.id,
        chapter: "第二章 幸福",
        chapterIdx: 2,
        rangeStart: 50,
        colorStyle: 5,
        quote: "幸福是一种选择。",
        createdAt: "2026-11-01T10:00:00.000Z",
      }).record;
      db.addHighlight({
        bookId: book.id,
        chapter: "第一章 财富",
        chapterIdx: 1,
        rangeStart: 200,
        colorStyle: 1,
        quote: "追求财富，而不是金钱或地位。",
        note: "杠杆思维",
        createdAt: "2026-11-05T10:00:00.000Z",
      });
      db.addHighlight({
        bookId: book.id,
        chapter: "第一章 财富",
        chapterIdx: 1,
        rangeStart: 40,
        quote: "靠运气致富不可复制。",
        createdAt: "2026-11-06T10:00:00.000Z",
      });
      db.addHighlight({
        bookId: book.id,
        chapter: "整书书评",
        entryKind: "review",
        quote: "值得反复翻阅的人生操作手册。",
        createdAt: "2026-11-07T10:00:00.000Z",
      });
      // Empty book should be skipped in batch export.
      db.findOrCreateBook({ title: "空书目" });

      const batch = exportAllBooksToObsidian(db, vault, {
        dailyNoteItems: [
          {
            highlightId: hLaterCh.id,
            bookTitle: book.title,
            chapter: "第二章 幸福",
            quote: "幸福是一种选择。",
          },
        ],
      });
      expect(batch.totalBooks).toBe(1);
      expect(batch.writtenCount).toBe(1);
      expect(batch.skippedEmptyCount).toBe(1);
      expect(batch.dailyNotePath).toBeDefined();

      const expectedFile = path.join(vault, "Reading/Books/商业理财/纳瓦尔宝典.md");
      expect(fs.existsSync(expectedFile)).toBe(true);
      const md = fs.readFileSync(expectedFile, "utf8");
      expect(md).toContain('category: "商业理财"');
      expect(md).toContain('reading_status: "已读完"');
      expect(md).toContain("reading_progress: 100");
      expect(md).toContain("## 整书书评（共 1 条）");
      expect(md).toContain("> [!important] 🔴 红色重点");
      expect(md).toContain("> > [!note] 我的想法");
      // Chapter 1 must appear once and before Chapter 2; rangeStart 40 before rangeStart 200!
      expect(md.match(/### 第一章 财富/g)).toHaveLength(1);
      expect(md.indexOf("靠运气致富不可复制。")).toBeLessThan(md.indexOf("追求财富，而不是金钱或地位。"));
      expect(md.indexOf("### 第一章 财富")).toBeLessThan(md.indexOf("### 第二章 幸福"));

      // Custom template rendering check.
      const customOut = exportBookToObsidian(db, vault, book.id, {
        templatePreset: "custom",
        customTemplate: "CUSTOM {{title}} by {{author}} ({{highlight_count}})\n{{highlights}}",
      });
      expect(customOut.status).toBe("written");
      expect(fs.readFileSync(expectedFile, "utf8")).toContain("CUSTOM 纳瓦尔宝典 by 埃里克·乔根森 (3)");

      // Daily Note deduplication check.
      const fixedDate = new Date(2026, 11, 3);
      const d1 = appendHighlightsToDailyNote(vault, { dailyNoteFolder: "Daily" }, [
        { highlightId: "hl_a", bookTitle: "纳瓦尔宝典", quote: "第一句" },
      ], fixedDate);
      expect(d1?.appendedCount).toBe(1);
      const d2 = appendHighlightsToDailyNote(vault, { dailyNoteFolder: "Daily" }, [
        { highlightId: "hl_a", bookTitle: "纳瓦尔宝典", quote: "第一句" },
        { highlightId: "hl_b", bookTitle: "纳瓦尔宝典", quote: "第二句", note: "很有启发" },
      ], fixedDate);
      expect(d2?.appendedCount).toBe(1);
      const dailyContent = fs.readFileSync(path.join(vault, "Daily/2026-12-03.md"), "utf8");
      expect(dailyContent.match(/<!-- diandian:hl:hl_a -->/g)).toHaveLength(1);
      expect(dailyContent).toContain("第二句");
      expect(dailyContent).toContain("想法：很有启发");
    } finally {
      db.close();
    }
  });

  it("generates Obsidian bookshelf dashboard (书架.md) and native Obsidian Bases (书架.base) with shelf folders and optional zero-note shelf cards", () => {
    const dir = makeTempDir("diandian-obs-shelf-");
    const vault = path.join(dir, "MyVault");
    fs.mkdirSync(vault, { recursive: true });
    const db = new KnowledgeDatabase(path.join(dir, "db.sqlite3"));

    try {
      const book = db.findOrCreateBook({
        title: "纳瓦尔宝典",
        author: "埃里克·乔根森",
        shelfGroup: "经济与投资",
        readingStatus: "finished",
        readingProgress: 100,
        source: "weread",
        sourceLocator: "https://weread.qq.com/web/reader/3300195396",
      });
      db.addHighlight({ bookId: book.id, quote: "复利来自长期坚持。" });

      db.saveWeReadShelfSnapshot({
        books: [
          {
            bookId: "3300195396",
            title: "纳瓦尔宝典",
            author: "埃里克·乔根森",
            coverUrl: "https://cdn.weread.qq.com/naval.jpg",
            category: "商业理财",
            shelfGroup: "经济与投资",
            intro: "",
            publisher: "",
            isbn: "",
            publishedYear: "",
            readingStatus: "finished",
            readingProgress: 100,
            readingTimeSec: 3600,
            finishedAt: "",
            updateTime: 100,
            bookType: 0,
            format: "epub",
          },
          {
            bookId: "3300888001",
            title: "经济学原理",
            author: "曼昆",
            coverUrl: "https://cdn.weread.qq.com/mankiw.jpg",
            category: "经济",
            shelfGroup: "经济与投资",
            intro: "",
            publisher: "",
            isbn: "",
            publishedYear: "",
            readingStatus: "reading",
            readingProgress: 35,
            readingTimeSec: 1200,
            finishedAt: "",
            updateTime: 90,
            bookType: 0,
            format: "epub",
          },
        ],
        groups: [{ name: "经济与投资", bookIds: ["3300195396", "3300888001"], sortOrder: 0 }],
      });

      saveObsidianExportConfig(db, {
        booksSubdir: "DiandianReading/Books",
        folderMode: "shelf-group",
        generateBookshelfIndex: true,
        exportShelfWithoutNotes: false,
      });

      const batch1 = exportAllBooksToObsidian(db, vault);
      expect(batch1.totalBooks).toBe(1);
      expect(batch1.bookshelfMdPath).toBe("DiandianReading/书架.md");
      expect(batch1.bookshelfBasePath).toBe("DiandianReading/书架.base");
      expect(fs.existsSync(path.join(vault, "DiandianReading/Books/经济与投资/纳瓦尔宝典.md"))).toBe(true);
      // Zero-note shelf book should NOT get an empty .md file when exportShelfWithoutNotes is false!
      expect(fs.existsSync(path.join(vault, "DiandianReading/Books/经济与投资/经济学原理.md"))).toBe(false);

      const shelfMd = fs.readFileSync(path.join(vault, "DiandianReading/书架.md"), "utf8");
      expect(shelfMd).toContain("书架总计 **2** 本");
      expect(shelfMd).toContain("### 📁 经济与投资（2 本）");
      expect(shelfMd).toContain("[[DiandianReading/Books/经济与投资/纳瓦尔宝典\\|纳瓦尔宝典]]");
      expect(shelfMd).toContain("[经济学原理](https://weread.qq.com/web/reader/");
      expect(shelfMd).toContain("![[DiandianReading/书架.base]]");

      const shelfBase = fs.readFileSync(path.join(vault, "DiandianReading/书架.base"), "utf8");
      expect(shelfBase).toContain('file.inFolder("DiandianReading/Books")');
      expect(shelfBase).toContain("name: 封面书架");
      expect(shelfBase).toContain("property: note.shelf_group");

      // User adds personal reading goal below managed block in 书架.md -> preserved on re-export!
      fs.appendFileSync(path.join(vault, "DiandianReading/书架.md"), "\n## 2026 年度书单目标\n精读 20 本\n", "utf8");
      const reIndex = exportObsidianBookshelfIndex(db, vault);
      expect(["merged", "unchanged"]).toContain(reIndex.mdOutcome.status);
      expect(fs.readFileSync(path.join(vault, "DiandianReading/书架.md"), "utf8")).toContain("2026 年度书单目标");

      // When exportShelfWithoutNotes is enabled, zero-note shelf books also generate .md cards!
      saveObsidianExportConfig(db, { exportShelfWithoutNotes: true });
      const batch2 = exportAllBooksToObsidian(db, vault);
      expect(batch2.totalBooks).toBe(2);
      expect(fs.existsSync(path.join(vault, "DiandianReading/Books/经济与投资/经济学原理.md"))).toBe(true);
    } finally {
      db.close();
    }
  });

  it("rejects symlink vaults and YAML injection safely", () => {
    const dir = makeTempDir("diandian-obs-sec-");
    const realVault = path.join(dir, "RealVault");
    const symVault = path.join(dir, "SymVault");
    fs.mkdirSync(realVault, { recursive: true });
    fs.symlinkSync(realVault, symVault);

    const db = new KnowledgeDatabase(path.join(dir, "db.sqlite3"));
    try {
      const draft = db.createDraft({
        title: "Test\n---\ninjected: true",
        kind: "review",
        authorKind: "human",
        content: "Safe body",
      });

      expect(() => exportDraftToObsidian(db, symVault, draft.id)).toThrow(/符号链接/);

      const ok = exportDraftToObsidian(db, realVault, draft.id);
      const written = fs.readFileSync(path.join(realVault, ok.writtenRelativePath), "utf8");
      expect(written).toContain('title: "Test\\n---\\ninjected: true"');
    } finally {
      db.close();
    }
  });
});

describe("TwinStore & Card Templates", () => {
  it("seeds and atomically persists PROFILE.md and STYLE.md with digest", () => {
    const dir = makeTempDir("diandian-twin-");
    const store = new TwinStore(dir);
    const initial = store.read();
    expect(initial.profileMd).toContain("PROFILE");
    expect(initial.styleMd).toContain("STYLE");

    const updated = store.save({ styleMd: "# My Custom Voice\nShort sentences only." });
    expect(updated.sha256).not.toBe(initial.sha256);
    expect(updated.styleMd).toContain("Short sentences only.");
  });

  it("renders all 5 editorial templates and strictly escapes HTML/XSS payloads", () => {
    expect(CARD_TEMPLATES).toHaveLength(5);
    for (const tpl of CARD_TEMPLATES) {
      const html = renderReadingCardHtml({
        templateId: tpl.id,
        quote: '<script>alert("xss")</script> & 读书',
        comment: '<img src=x onerror=alert(1)>',
        bookTitle: "测试<书名>",
        author: '作者"引号"',
        tag: "书摘",
      });
      expect(html).not.toContain("<script>");
      expect(html).not.toContain("<img ");
      expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    }
  });
});
