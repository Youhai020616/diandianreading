import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dialog } from "electron";
import { exportAllBooksToObsidian, getObsidianExportConfig } from "../export/obsidianExporter";
import { importNotesIntoDatabase } from "../importers/notesImporter";
import {
  annotateWeReadNotebooksWithLocalState,
  listWeReadNotebooks,
  syncWeReadBooksIntoDatabase,
  syncWeReadShelfIntoDatabase,
  type WeReadNotebookBook,
} from "../importers/wereadSyncService";
import {
  buildWeReadBookReaderUrl,
  buildWeReadChapterReaderUrl,
  extractWeReadBookId,
  resolveWeReadEncodedBookId,
} from "../importers/wereadUrl";
import { searchOnlineBookMetadata, type BookMetadataCandidate } from "../router/metadataService";
import { type BookSource, type HighlightSortOrder } from "../storage/database";
import { state, ipc, metadataLookups, cleanPageBookTitle, getObsidianVault, requireDb } from "../appState";

export function registerLibraryIpc(): void {
  // ---------- Local SQLite Library & Notes ----------

  ipc.handle("library:list-books", (_win, query?: string) => requireDb().listBooks(query ?? ""));

  ipc.handle("library:get-book", (_win, id: string) => requireDb().getBook(id));

  ipc.handle(
    "library:create-book",
    (
      _win,
      input: {
        title: string;
        author?: string;
        isbn?: string;
        publisher?: string;
        publishedYear?: string;
        description?: string;
        tags?: string[];
        coverUrl?: string;
        source?: BookSource;
      },
    ) => requireDb().findOrCreateBook(input),
  );

  ipc.handle(
    "library:update-book",
    (
      _win,
      input: {
        id: string;
        title?: string;
        author?: string;
        isbn?: string;
        publisher?: string;
        publishedYear?: string;
        description?: string;
        tags?: string[];
        coverUrl?: string;
      },
    ) => {
      const { id, ...patch } = input;
      return requireDb().updateBook(id, patch);
    },
  );

  ipc.handle("library:delete-book", (_win, id: string) => {
    requireDb().deleteBook(id);
    return { deleted: true };
  });

  ipc.handle(
    "library:list-highlights",
    (_win, input: { bookId: string; query?: string; sort?: HighlightSortOrder }) =>
      requireDb().listHighlights(input.bookId, input.query ?? "", input.sort ?? "recent"),
  );

  ipc.handle("library:search-highlights", (_win, input: { query: string; limit?: number }) =>
    requireDb().searchAllHighlights(input.query ?? "", input.limit ?? 40),
  );

  ipc.handle(
    "library:add-highlight",
    (
      _win,
      input: {
        bookId: string;
        chapter?: string;
        quote: string;
        note?: string;
        source?: BookSource;
      },
    ) => requireDb().addHighlight(input),
  );

  ipc.handle("library:update-highlight-note", (_win, input: { id: string; note: string }) =>
    requireDb().updateHighlightNote(input.id, input.note),
  );

  ipc.handle("library:delete-highlight", (_win, id: string) => {
    requireDb().deleteHighlight(id);
    return { deleted: true };
  });

  ipc.handle(
    "library:import-notes-text",
    (
      _win,
      input: {
        rawText: string;
        format?: "auto" | "kindle" | "weread";
        fallbackTitle?: string;
        fallbackAuthor?: string;
      },
    ) =>
      importNotesIntoDatabase(requireDb(), input.rawText, {
        format: input.format,
        fallbackTitle: input.fallbackTitle,
        fallbackAuthor: input.fallbackAuthor,
      }),
  );

  ipc.handle(
    "library:import-notes-file",
    async (win, input?: { format?: "auto" | "kindle" | "weread"; fallbackTitle?: string }) => {
      const result = await dialog.showOpenDialog(win, {
        title: "选择 Kindle My Clippings.txt 或微信读书导出的笔记文件",
        properties: ["openFile"],
        filters: [
          { name: "文本与 Markdown 笔记", extensions: ["txt", "md", "markdown"] },
          { name: "所有文件", extensions: ["*"] },
        ],
      });
      if (result.canceled || !result.filePaths[0]) {
        return { canceled: true as const };
      }
      const filePath = result.filePaths[0];
      const rawText = fs.readFileSync(filePath, "utf8");
      const stem = path.basename(filePath, path.extname(filePath));
      const outcome = importNotesIntoDatabase(requireDb(), rawText, {
        format: input?.format ?? "auto",
        fallbackTitle: input?.fallbackTitle,
        fileTitle: stem.toLowerCase() === "my clippings" ? undefined : stem,
      });
      return { canceled: false as const, fileName: path.basename(filePath), ...outcome };
    },
  );

  ipc.handle("library:capture-from-browser", async (_win, input?: { bookId?: string; note?: string }) => {
    if (!state.browserService) throw new Error("内置浏览器未就绪");
    const snap = await state.browserService.readPageContent({ maxChars: 6000 });
    const quote = (snap.selection || "").trim() || snap.text.trim().slice(0, 600);
    if (!quote) {
      throw new Error(
        snap.likelyCanvasReader
          ? "右侧页面似乎为画布渲染，未能读取到文本。请先在页面中选中文字，或切换到微信读书「笔记/划线」页面后再采集。"
          : "右侧当前页面暂无可采集的选中文本或正文内容。",
      );
    }
    const db = requireDb();
    let book = input?.bookId ? db.getBook(input.bookId) : null;
    if (!book) {
      const source: BookSource = snap.url.includes("weread.qq.com") ? "weread" : "manual";
      book = db.findOrCreateBook({
        title: cleanPageBookTitle(snap.title),
        source,
        sourceLocator: snap.url,
      });
    }
    const added = db.addHighlight({
      bookId: book.id,
      chapter: snap.title,
      quote,
      note: input?.note ?? "",
      // Where this highlight came from (the page), not how the book first entered the library.
      source: snap.url.includes("weread.qq.com") ? "weread" : "manual",
    });
    return {
      book,
      highlight: added.record,
      deduplicated: added.deduplicated,
      usedSelection: Boolean(snap.selection.trim()),
    };
  });

  ipc.handle("library:lookup-metadata", async (win, query: string, bookId?: string) => {
    if (!bookId) return searchOnlineBookMetadata(query);
    const book = requireDb().getBook(bookId);
    if (!book) throw new Error("找不到这本书，请重新打开书库。");
    const lookup = { id: crypto.randomUUID(), bookId, candidates: [] as BookMetadataCandidate[] };
    metadataLookups.set(win, lookup);
    const result = await searchOnlineBookMetadata(query, book);
    lookup.candidates = result.candidates;
    return { ...result, lookupId: lookup.id };
  });

  ipc.handle("library:apply-metadata", async (win, bookId: string, lookupId: string, index: number) => {
    const lookup = metadataLookups.get(win);
    const edition = lookup?.candidates[index];
    if (!lookup || lookup.id !== lookupId || lookup.bookId !== bookId || !Number.isInteger(index) || !edition) {
      throw new Error("查询结果已更新，请重新查询并选择版本。");
    }
    const coverReady = edition.coverUrl ? await state.bookCovers.get(edition.coverUrl) : null;
    if (metadataLookups.get(win) !== lookup) throw new Error("查询结果已更新，请重新选择版本。");
    const db = requireDb();
    const book = db.getBook(bookId);
    if (!book) throw new Error("找不到这本书，请重新打开书库。");
    db.updateBook(bookId, {
      author: book.author || edition.author,
      isbn: edition.isbn || undefined,
      publisher: edition.publisher || undefined,
      publishedYear: edition.publishedYear || undefined,
      description: edition.description || undefined,
      coverUrl: coverReady ? edition.coverUrl : undefined,
    }, edition.title);
    metadataLookups.delete(win);
    return { coverUnavailable: Boolean(edition.coverUrl && !coverReady) };
  });

  ipc.handle("library:get-book-cover", (_win, bookId: string) => {
    const coverUrl = requireDb().getBook(bookId)?.coverUrl;
    return coverUrl ? state.bookCovers.get(coverUrl) : null;
  });

  ipc.handle("library:get-cover-by-url", (_win, coverUrl: string) => {
    if (typeof coverUrl !== "string" || !coverUrl.trim()) return null;
    return state.bookCovers.get(coverUrl.trim());
  });

  ipc.handle("library:weread-get-shelf", () => requireDb().getWeReadShelfSnapshot());

  ipc.handle("library:weread-sync-shelf", async () => {
    if (!state.browserService) throw new Error("内置浏览器未就绪");
    const browserService = state.browserService;
    const cookies = await browserService.exportCookiesForOrigin("https://weread.qq.com");
    return syncWeReadShelfIntoDatabase(requireDb(), cookies, {
      onCookiesRefreshed: (updated) => browserService.persistRefreshedCookies(updated),
    });
  });

  ipc.handle("library:open-weread-book-in-browser", async (_win, wereadBookId: string) => {
    if (!state.browserService) throw new Error("内置浏览器未就绪");
    const cleanId = String(wereadBookId ?? "").trim();
    if (!cleanId) throw new Error("缺少微信读书书目 ID");
    const url = buildWeReadBookReaderUrl(cleanId);
    await state.browserService.openUrl(url, { newTab: false });
    return { url };
  });

  ipc.handle("library:weread-list-notebooks", async () => {
    if (!state.browserService) throw new Error("内置浏览器未就绪");
    const browserService = state.browserService;
    const cookies = await browserService.exportCookiesForOrigin("https://weread.qq.com");
    const list = await listWeReadNotebooks(cookies, {
      onCookiesRefreshed: (updated) => browserService.persistRefreshedCookies(updated),
    });
    return annotateWeReadNotebooksWithLocalState(requireDb(), list);
  });

  ipc.handle(
    "library:weread-sync-books",
    async (
      win,
      payload: WeReadNotebookBook[] | { books: WeReadNotebookBook[]; autoExportObsidian?: boolean },
    ) => {
      if (!state.browserService) throw new Error("内置浏览器未就绪");
      const books = Array.isArray(payload) ? payload : payload?.books;
      const autoExportOverride = Array.isArray(payload) ? undefined : payload?.autoExportObsidian;
      if (!Array.isArray(books) || books.length === 0) {
        throw new Error("请至少选择一本书进行同步");
      }
      const sendProgress = (progress: {
        phase: "fetching" | "obsidian" | "done";
        completed: number;
        total: number;
        currentTitle: string;
      }) => {
        if (!win.isDestroyed()) {
          win.webContents.send("library:weread-sync-progress", progress);
        }
      };

      const browserService = state.browserService;
      const db = requireDb();
      const cookies = await browserService.exportCookiesForOrigin("https://weread.qq.com");
      const outcome = await syncWeReadBooksIntoDatabase(
        db,
        cookies,
        books,
        (url) => state.bookCovers.get(url),
        {
          onCookiesRefreshed: (updated) => browserService.persistRefreshedCookies(updated),
          onProgress: sendProgress,
        },
      );

      const vaultPath = getObsidianVault();
      const obsConfig = getObsidianExportConfig(db);
      const shouldExportObsidian =
        Boolean(vaultPath) &&
        outcome.details.length > 0 &&
        (autoExportOverride !== undefined ? autoExportOverride : obsConfig.autoSyncAfterWeRead);

      let obsidianSummary;
      if (shouldExportObsidian) {
        sendProgress({
          phase: "obsidian",
          completed: outcome.details.length,
          total: outcome.details.length,
          currentTitle: "正在同步到 Obsidian 笔记库…",
        });
        try {
          obsidianSummary = exportAllBooksToObsidian(db, vaultPath, {
            bookIds: outcome.details.map((d) => d.localBookId),
            dailyNoteItems: outcome.newHighlights,
          });
        } catch (err) {
          const reason = err instanceof Error ? err.message : "Obsidian 同步失败";
          outcome.warnings = [...(outcome.warnings ?? []), `Obsidian 自动同步失败：${reason}`];
        }
      }

      sendProgress({
        phase: "done",
        completed: books.length,
        total: books.length,
        currentTitle: "",
      });

      const { newHighlights: _ignored, ...publicOutcome } = outcome;
      return {
        ...publicOutcome,
        ...(obsidianSummary ? { obsidianSummary } : {}),
      };
    },
  );

  ipc.handle("library:open-highlight-in-browser", async (_win, highlightId: string) => {
    if (!state.browserService) throw new Error("内置浏览器未就绪");
    const found = requireDb().getHighlightWithBook(highlightId);
    if (!found) throw new Error("找不到这条划线记录");
    const { highlight, book } = found;
    const wereadBookId = extractWeReadBookId(book.sourceLocator);
    if (wereadBookId) {
      const encodedBookId = resolveWeReadEncodedBookId(wereadBookId);
      const targetUrl =
        highlight.wereadChapterUid !== undefined
          ? buildWeReadChapterReaderUrl(wereadBookId, highlight.wereadChapterUid)
          : buildWeReadBookReaderUrl(wereadBookId);
      const located = await state.browserService.locateWeReadHighlight({
        encodedBookId,
        targetUrl,
        quote: highlight.quote,
        note: highlight.note,
        chapter: highlight.chapter,
      });
      return {
        bookTitle: book.title,
        ...located,
      };
    }
    if (/^https?:\/\//i.test(book.sourceLocator)) {
      await state.browserService.openUrl(book.sourceLocator, { newTab: false });
      return {
        bookTitle: book.title,
        mode: "book-only" as const,
        reusedTab: false,
        url: book.sourceLocator,
      };
    }
    throw new Error("这条划线没有关联的微信读书或网页来源链接");
  });

  ipc.handle("library:open-book-in-browser", async (_win, bookId: string) => {
    if (!state.browserService) throw new Error("内置浏览器未就绪");
    const book = requireDb().getBook(bookId);
    if (!book) throw new Error("找不到这本书");
    const wereadBookId = extractWeReadBookId(book.sourceLocator);
    if (wereadBookId) {
      const url = buildWeReadBookReaderUrl(wereadBookId);
      await state.browserService.openUrl(url, { newTab: false });
      return { bookTitle: book.title, url };
    }
    if (/^https?:\/\//i.test(book.sourceLocator)) {
      await state.browserService.openUrl(book.sourceLocator, { newTab: false });
      return { bookTitle: book.title, url: book.sourceLocator };
    }
    throw new Error("这本书没有关联的微信读书或网页原文链接");
  });

  ipc.handle("library:random-recall", (_win, excludeId?: string) =>
    requireDb().getRandomRecallHighlight(excludeId),
  );

  ipc.handle("library:reading-stats", (_win, monthKey?: string) =>
    requireDb().getReadingStats(monthKey),
  );

  ipc.handle("library:find-related-highlights", (_win, input: { text: string; limit?: number }) =>
    requireDb().findRelatedHighlights(String(input?.text ?? ""), input?.limit ?? 4),
  );

  ipc.handle(
    "library:get-book-guide",
    async (
      _win,
      input: {
        title: string;
        author?: string;
        publisher?: string;
        publishedYear?: string;
        isbn?: string;
        description?: string;
        filePath?: string;
        bookId?: string;
        forceRefresh?: boolean;
      },
    ) => {
      if (!state.bookGuideService) {
        throw new Error("导读服务未就绪");
      }
      return state.bookGuideService.getGuide(input);
    },
  );
}
