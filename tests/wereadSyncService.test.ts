import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NormalizedCookie } from "../electron/browser/cookieCodec";
import {
  annotateWeReadNotebooksWithLocalState,
  extractWeReadError,
  listWeReadNotebooks,
  mergeWeReadBookmarksAndReviews,
  parseWeReadNotebooksResponse,
  parseWeReadReadInfoResponse,
  parseWeReadShelfSyncResponse,
  syncWeReadBooksIntoDatabase,
  syncWeReadShelfIntoDatabase,
} from "../electron/importers/wereadSyncService";
import {
  buildWeReadBookReaderUrl,
  buildWeReadChapterReaderUrl,
  buildWeReadHighlightLocateScript,
  encodeWeReadId,
  extractWeReadBookId,
} from "../electron/importers/wereadUrl";
import { KnowledgeDatabase } from "../electron/storage/database";

const tempDirs: string[] = [];

function createTempDb(): KnowledgeDatabase {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "diandian-weread-sync-"));
  tempDirs.push(dir);
  return new KnowledgeDatabase(path.join(dir, "diandian.sqlite3"));
}

function makeCookie(name: string, value: string, overrides: Partial<NormalizedCookie> = {}): NormalizedCookie {
  return {
    name,
    value,
    domain: "weread.qq.com",
    path: "/",
    secure: true,
    httpOnly: true,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("WeRead sync error parsing, cookie renewal, pagination & V2 fallback", () => {
  it("detects camelCase errCode, lowercase errcode, and nested data.errcode", () => {
    expect(extractWeReadError({ errCode: -2012, errMsg: "登录超时" })).toEqual({
      code: -2012,
      message: "登录超时",
    });
    expect(extractWeReadError({ errcode: -2010, errmsg: "用户不存在" })).toEqual({
      code: -2010,
      message: "用户不存在",
    });
    expect(extractWeReadError({ statusCode: 401, data: { errcode: -2012, errmsg: "timeout" } })).toEqual({
      code: -2012,
      message: "timeout",
    });
    expect(extractWeReadError({ updated: [], chapters: [] })).toBeNull();
  });

  it("refreshes wr_skey via Set-Cookie when bookmarklist returns HTTP 200 camelCase errCode -2012 and imports pure highlights", async () => {
    const db = createTempDb();
    const refreshedSink: NormalizedCookie[] = [];
    const seenBookmarkCookies: string[] = [];
    const cookies = [
      makeCookie("wr_skey", "stale_parent", { domain: ".qq.com" }),
      makeCookie("wr_skey", "stale_skey", { domain: "weread.qq.com" }),
      makeCookie("wr_vid", "123456", { domain: "weread.qq.com" }),
      makeCookie("wr_rt", "valid_rt", { domain: "weread.qq.com" }),
      makeCookie("wr_expired", "gone", { expirationDate: 1 }),
    ];
    const [book] = parseWeReadNotebooksResponse({
      books: [
        {
          bookId: "3300077991",
          noteCount: 2,
          reviewCount: 0,
          book: { title: "首先，销售你自己", author: "乔·吉拉德" },
        },
      ],
    });

    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const cookie = headers.get("cookie") ?? "";

      if (init?.method === "HEAD" && url === "https://weread.qq.com/") {
        return new Response(null, {
          status: 200,
          headers: { "set-cookie": "wr_skey=fresh_skey_999; Domain=weread.qq.com; Path=/; Secure; HttpOnly" },
        });
      }
      if (url.includes("/api/user/notebook")) {
        return Response.json({ books: [] });
      }
      if (url.includes("/web/book/bookmarklist")) {
        seenBookmarkCookies.push(cookie);
        if (cookie.includes("wr_skey=fresh_skey_999")) {
          return Response.json({
            chapters: [{ chapterUid: 10, title: "第一章 推销自己" }],
            updated: [
              { chapterUid: 10, range: "10-30", markText: "第一条纯划线", createTime: 1710000000 },
              { chapterUid: 10, range: "50-80", markText: "第二条纯划线", createTime: 1710000100 },
            ],
          });
        }
        // Real WeRead `/web/book/bookmarklist` returns HTTP 200 with camelCase errCode!
        return Response.json({ errCode: -2012, errMsg: "登录超时" }, { status: 200 });
      }
      if (url.includes("/web/review/list")) {
        return Response.json({ reviews: [] });
      }
      return Response.json({});
    });

    try {
      const outcome = await syncWeReadBooksIntoDatabase(db, cookies, [book!], undefined, {
        onCookiesRefreshed: (updated) => {
          refreshedSink.push(...updated);
        },
      });
      expect(seenBookmarkCookies[0]).toContain("wr_skey=stale_skey");
      expect(seenBookmarkCookies[0]).not.toContain("wr_expired=");
      expect(seenBookmarkCookies[1]).toContain("wr_skey=fresh_skey_999");
      expect(outcome.importedCount).toBe(2);
      expect(refreshedSink.some((c) => c.name === "wr_skey" && c.value === "fresh_skey_999")).toBe(true);
      const saved = db.listHighlights(outcome.details[0]!.localBookId);
      expect(saved.map((h) => h.quote).sort()).toEqual(["第一条纯划线", "第二条纯划线"]);
      expect(saved.every((h) => h.chapter === "第一章 推销自己")).toBe(true);
    } finally {
      db.close();
    }
  });

  it("throws a clear session-expired error instead of silently writing 0 highlights when auth remains invalid", async () => {
    const db = createTempDb();
    const cookies = [makeCookie("wr_skey", "dead"), makeCookie("wr_vid", "123")];
    const [book] = parseWeReadNotebooksResponse({
      books: [{ bookId: "3300077991", noteCount: 15, book: { title: "测试书" } }],
    });

    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/web/book/bookmarklist")) {
        return Response.json({ errCode: -2012, errMsg: "登录超时" }, { status: 200 });
      }
      if (url.includes("/api/skills/apikeyGet")) {
        return new Response("unauthorized", { status: 401 });
      }
      return new Response("unauthorized", { status: 401 });
    });

    try {
      await expect(syncWeReadBooksIntoDatabase(db, cookies, [book!])).rejects.toThrow("会话已过期");
      expect(db.listBooks()).toHaveLength(0);
    } finally {
      db.close();
    }
  });

  it("merges paginated V2 notebooks in listWeReadNotebooks and falls back to V2 bookmarklist when V1 returns empty", async () => {
    const db = createTempDb();
    const cookies = [makeCookie("wr_skey", "ok"), makeCookie("wr_vid", "123")];

    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.includes("/api/user/notebook")) {
        return Response.json({
          books: [
            { bookId: "mp_1", sort: 300, noteCount: 2, book: { title: "公众号文章", type: 3 } },
          ],
        });
      }
      if (url.includes("/api/skills/apikeyGet")) {
        return Response.json({ apikey: "wr_key_test" });
      }
      if (url === "https://i.weread.qq.com/api/agent/gateway") {
        const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        if (body.api_name === "/user/notebooks") {
          if (body.lastSort === undefined) {
            return Response.json({
              hasMore: 1,
              books: [{ bookId: "b_page1", sort: 200, noteCount: 10, book: { title: "第一页书" } }],
            });
          }
          return Response.json({
            hasMore: 0,
            books: [{ bookId: "b_page2", sort: 100, noteCount: 5, book: { title: "第二页书" } }],
          });
        }
        if (body.api_name === "/book/bookmarklist" && body.bookId === "b_page1") {
          return Response.json({
            chapters: [{ chapterUid: 1, title: "序言" }],
            updated: [
              { chapterUid: 1, range: "1-20", markText: "来自 V2 网关的纯划线", createTime: 1710000000 },
            ],
          });
        }
        return Response.json({});
      }
      if (url.includes("/web/book/bookmarklist")) {
        // Simulate V1 returning empty despite noteCount: 10
        return Response.json({ updated: [], chapters: [] });
      }
      if (url.includes("/web/review/list")) {
        return Response.json({ reviews: [] });
      }
      return Response.json({});
    });

    try {
      const notebooks = await listWeReadNotebooks(cookies);
      expect(notebooks.map((b) => b.bookId)).toEqual(["mp_1", "b_page1", "b_page2"]);

      const target = notebooks.find((b) => b.bookId === "b_page1")!;
      const outcome = await syncWeReadBooksIntoDatabase(db, cookies, [target]);
      expect(outcome.importedCount).toBe(1);
      expect(db.listHighlights(outcome.details[0]!.localBookId)[0]?.quote).toBe("来自 V2 网关的纯划线");
    } finally {
      db.close();
    }
  });

  it("paginates /web/review/list across multiple pages and pairs thoughts by chapterUid+range before upgrading empty notes", async () => {
    const db = createTempDb();
    const cookies = [makeCookie("wr_skey", "ok"), makeCookie("wr_vid", "123")];
    const [book] = parseWeReadNotebooksResponse({
      books: [{ bookId: "3300195396", noteCount: 2, reviewCount: 2, book: { title: "你越清醒，关系越稳" } }],
    });

    // Seed an existing pure highlight without a note to verify in-place note upgrade on resync.
    const existingBook = db.findOrCreateBook({
      title: "你越清醒，关系越稳",
      source: "weread",
      sourceLocator: "https://weread.qq.com/web/reader/3300195396",
    });
    db.addHighlight({
      bookId: existingBook.id,
      chapter: "",
      quote: "完整划线原文内容。",
      note: "",
      source: "weread",
    });

    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/web/book/bookmarklist")) {
        return Response.json({
          chapters: [],
          updated: [
            {
              chapterUid: 7,
              chapterName: "第七章 清醒边界",
              range: "100-140",
              markText: "完整划线原文内容。",
              createTime: 1710000000,
            },
          ],
        });
      }
      if (url.includes("/web/review/list") && url.includes("synckey=0")) {
        return Response.json({
          hasMore: 1,
          synckey: 42,
          reviews: [
            {
              reviewId: "rev_1",
              review: {
                reviewId: "rev_1",
                chapterUid: 7,
                range: "100-140",
                abstract: "完整划线原文", // slightly truncated abstract — must still match via chapterUid+range!
                content: "后来补写的深度想法",
                createTime: 1710000050,
              },
            },
          ],
        });
      }
      if (url.includes("/web/review/list") && url.includes("synckey=42")) {
        return Response.json({
          hasMore: 0,
          synckey: 42,
          reviews: [
            {
              reviewId: "rev_2",
              review: {
                reviewId: "rev_2",
                abstract: "",
                content: "",
                htmlContent: "<p>第二页的整书书评</p>",
                createTime: 1710000200,
              },
            },
          ],
        });
      }
      return Response.json({});
    });

    try {
      const outcome = await syncWeReadBooksIntoDatabase(db, cookies, [book!]);
      expect(outcome.updatedCount).toBe(1);
      expect(outcome.importedCount).toBe(1);
      const rows = db.listHighlights(existingBook.id);
      expect(rows).toHaveLength(2);
      const upgraded = rows.find((r) => r.quote === "完整划线原文内容。");
      expect(upgraded?.note).toBe("后来补写的深度想法");
      expect(upgraded?.chapter).toBe("第七章 清醒边界");
      const page2Review = rows.find((r) => r.quote === "第二页的整书书评");
      expect(page2Review?.chapter).toBe("整书书评");
      expect(page2Review?.entryKind).toBe("review");
    } finally {
      db.close();
    }
  });

  it("isolates single-book API failures and reports them in failedBooks/warnings", async () => {
    const db = createTempDb();
    const cookies = [makeCookie("wr_skey", "ok"), makeCookie("wr_vid", "123")];
    const books = parseWeReadNotebooksResponse({
      books: [
        { bookId: "good_1", sort: 20, noteCount: 1, book: { title: "正常书籍" } },
        { bookId: "bad_2", sort: 10, noteCount: 3, book: { title: "已下架书籍" } },
      ],
    });

    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("bookId=good_1") && url.includes("bookmarklist")) {
        return Response.json({ updated: [{ markText: "正常划线" }] });
      }
      if (url.includes("bookId=bad_2") && url.includes("bookmarklist")) {
        return Response.json({ errCode: -2041, errMsg: "书籍已下架" }, { status: 200 });
      }
      if (url.includes("/web/review/list")) {
        return Response.json({ reviews: [] });
      }
      return Response.json({});
    });

    try {
      const outcome = await syncWeReadBooksIntoDatabase(db, cookies, books);
      expect(outcome.booksSynced).toBe(1);
      expect(outcome.importedCount).toBe(1);
      expect(outcome.failedBooks).toHaveLength(1);
      expect(outcome.failedBooks?.[0]?.title).toBe("已下架书籍");
      expect(outcome.warnings?.[0]).toContain("书籍已下架");
    } finally {
      db.close();
    }
  });

  it("falls back to chapterName and htmlContent in mergeWeReadBookmarksAndReviews", () => {
    const entries = mergeWeReadBookmarksAndReviews(
      {
        chapters: [],
        updated: [{ chapterUid: 2, chapterName: "第二章 复利", range: "1-10", markText: "时间是好公司的朋友" }],
      },
      {
        reviews: [
          {
            review: {
              chapterUid: 2,
              range: "1-10",
              abstract: "时间是好公司",
              content: "",
              htmlContent: "长期主义<br/>的核心",
            },
          },
        ],
      },
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]?.chapter).toBe("第二章 复利");
    expect(entries[0]?.note).toBe("长期主义\n的核心");
    expect(entries[0]?.chapterUid).toBe(2);
  });

  it("encodes WeRead book & chapter URLs, builds valid locator scripts, and backfills chapterUid on resync", () => {
    expect(encodeWeReadId("3300077991")).toBe("cc132100813ab84f7g01115a");
    expect(encodeWeReadId("3300195396")).toBe("0a032060813abb2d3g016792");
    expect(extractWeReadBookId("https://weread.qq.com/web/reader/3300195396")).toBe("3300195396");
    expect(extractWeReadBookId("https://weread.qq.com/web/reader/0a032060813abb2d3g016792k" + encodeWeReadId("12"))).toBe(
      "0a032060813abb2d3g016792",
    );
    expect(buildWeReadBookReaderUrl("3300195396")).toBe("https://weread.qq.com/web/reader/0a032060813abb2d3g016792");
    expect(buildWeReadChapterReaderUrl("3300195396", 12)).toBe(
      `https://weread.qq.com/web/reader/0a032060813abb2d3g016792k${encodeWeReadId("12")}`,
    );

    const script = buildWeReadHighlightLocateScript({
      quote: "白桦树多生长在海拔400～4100米",
      note: "白桦树是俄罗斯的国树\n'引号测试'",
      chapter: "专题 看看大兴安岭的植物",
    });
    expect(() => new Function(script)).not.toThrow();

    const db = createTempDb();
    try {
      const book = db.findOrCreateBook({
        title: "你越清醒，关系越稳",
        source: "weread",
        sourceLocator: "https://weread.qq.com/web/reader/3300195396",
      });
      const first = db.addHighlight({ bookId: book.id, quote: "旧同步无章节ID的划线", source: "weread" }).record;
      expect(first.wereadChapterUid).toBeUndefined();

      // Re-syncing the same highlight with chapterUid backfills the stored chapterUid cleanly.
      const resynced = db.upsertHighlightWithNoteUpgrade({
        bookId: book.id,
        quote: "旧同步无章节ID的划线",
        source: "weread",
        wereadChapterUid: 15,
      });
      expect(resynced.deduplicated).toBe(true);
      expect(resynced.record.wereadChapterUid).toBe(15);

      const loaded = db.getHighlightWithBook(first.id);
      expect(loaded?.book.sourceLocator).toBe("https://weread.qq.com/web/reader/3300195396");
      expect(loaded?.highlight.wereadChapterUid).toBe(15);
    } finally {
      db.close();
    }
  });

  it("supports incremental diff annotation, readinfo metadata, book-order sorting, and in-place thought edits via externalId", async () => {
    const db = createTempDb();
    const cookies = [makeCookie("wr_skey", "ok"), makeCookie("wr_vid", "123")];
    let thoughtVersion = "第一版想法";

    const rawNotebooks = parseWeReadNotebooksResponse({
      books: [
        {
          bookId: "3300999001",
          sort: 1710005000,
          noteCount: 2,
          reviewCount: 1,
          book: {
            title: "原则",
            author: "瑞·达利欧",
            categories: [{ title: "经济理财" }],
          },
        },
      ],
    });
    expect(rawNotebooks[0]?.category).toBe("经济理财");
    expect(annotateWeReadNotebooksWithLocalState(db, rawNotebooks)[0]?.syncStatus).toBe("new");

    const parsedInfo = parseWeReadReadInfoResponse({
      markedStatus: 4,
      readingProgress: 100,
      readingTime: 10800,
      finishedDate: 1733011200,
    });
    expect(parsedInfo).toEqual({
      readingStatus: "finished",
      readingProgress: 100,
      readingTimeSec: 10800,
      finishedAt: "2024-12-01",
    });

    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/web/book/bookmarklist")) {
        return Response.json({
          chapters: [
            { chapterUid: 10, chapterIdx: 1, level: 1, title: "第一章 拥抱现实" },
            { chapterUid: 20, chapterIdx: 2, level: 2, title: "第二章 五步流程" },
          ],
          updated: [
            {
              bookmarkId: "bm_ch2",
              chapterUid: 20,
              range: "200-240",
              colorStyle: 3,
              style: 1,
              markText: "第二章靠前的划线",
              createTime: 1710000010,
            },
            {
              bookmarkId: "bm_ch1_b",
              chapterUid: 10,
              range: "300-350",
              colorStyle: 5,
              markText: "第一章靠后的划线",
              createTime: 1710000500,
            },
            {
              bookmarkId: "bm_ch1_a",
              chapterUid: 10,
              range: "50-90",
              colorStyle: 1,
              markText: "第一章最前面的划线",
              createTime: 1710000900,
            },
          ],
        });
      }
      if (url.includes("/web/review/list")) {
        return Response.json({
          reviews: [
            {
              reviewId: "rev_ch1_a",
              review: {
                reviewId: "rev_ch1_a",
                chapterUid: 10,
                range: "50-90",
                abstract: "第一章最前面的划线",
                content: thoughtVersion,
                createTime: 1710000950,
              },
            },
          ],
        });
      }
      if (url.includes("/web/book/readinfo")) {
        return Response.json({
          markedStatus: 1,
          readingProgress: 68,
          readingTime: 5400,
        });
      }
      return Response.json({});
    });

    try {
      const progressEvents: number[] = [];
      const first = await syncWeReadBooksIntoDatabase(db, cookies, rawNotebooks, undefined, {
        onProgress: (p) => progressEvents.push(p.completed),
      });
      expect(first.importedCount).toBe(3);
      expect(progressEvents).toContain(1);

      const savedBook = db.getBook(first.details[0]!.localBookId)!;
      expect(savedBook.category).toBe("经济理财");
      expect(savedBook.readingStatus).toBe("reading");
      expect(savedBook.readingProgress).toBe(68);
      expect(savedBook.readingTimeSec).toBe(5400);

      // Book-order listing sorts by chapterIdx then rangeStart (NOT createdAt DESC)!
      const ordered = db.listHighlights(savedBook.id, "", "book");
      expect(ordered.map((h) => h.quote)).toEqual([
        "第一章最前面的划线",
        "第一章靠后的划线",
        "第二章靠前的划线",
      ]);
      expect(ordered[0]?.colorStyle).toBe(1);
      expect(ordered[0]?.externalId).toBe("bm_ch1_a");
      expect(ordered[2]?.chapterLevel).toBe(2);

      // Incremental status is now "synced" for unchanged remote snapshot, "updated" when sortTime increases.
      expect(annotateWeReadNotebooksWithLocalState(db, rawNotebooks)[0]?.syncStatus).toBe("synced");
      const bumped = [{ ...rawNotebooks[0]!, sortTime: rawNotebooks[0]!.sortTime + 60 }];
      expect(annotateWeReadNotebooksWithLocalState(db, bumped)[0]?.syncStatus).toBe("updated");

      // Editing a thought in WeRead updates the existing highlight in place via externalId without duplicating!
      thoughtVersion = "修订后的第二版深度想法";
      const second = await syncWeReadBooksIntoDatabase(db, cookies, bumped);
      expect(second.importedCount).toBe(0);
      expect(second.updatedCount).toBe(1);
      const afterEdit = db.listHighlights(savedBook.id, "", "book");
      expect(afterEdit).toHaveLength(3);
      expect(afterEdit[0]?.note).toBe("修订后的第二版深度想法");
    } finally {
      db.close();
    }
  });

  it("syncs WeRead full bookshelf (/web/shelf/sync) with archive folders, progress, and cross-enriches local books", async () => {
    const db = createTempDb();
    const cookies = [makeCookie("wr_skey", "ok"), makeCookie("wr_vid", "123")];

    // Pre-seed one local Reading Notes book that matches a shelf item.
    const localBook = db.findOrCreateBook({
      title: "纳瓦尔宝典",
      author: "埃里克·乔根森",
      source: "weread",
      sourceLocator: "https://weread.qq.com/web/reader/3300195396",
    });
    db.addHighlight({ bookId: localBook.id, quote: "追求财富而不是地位。", source: "weread" });

    const payload = {
      archive: [
        { archiveId: 1, name: "经济与投资", bookIds: ["3300195396", "3300888001"] },
      ],
      bookProgress: [
        { bookId: "3300195396", progress: 100, readingTime: 7200, updateTime: 1730000100 },
        { bookId: "3300888001", progress: 42, readingTime: 1800, updateTime: 1730000200 },
      ],
      books: [
        {
          bookId: "3300195396",
          title: "纳瓦尔宝典",
          author: "埃里克·乔根森",
          cover: "https://cdn.weread.qq.com/naval.jpg",
          finishReading: 1,
          category: "商业理财",
        },
        {
          bookId: "3300888001",
          title: "经济学原理",
          author: "曼昆",
          cover: "https://cdn.weread.qq.com/mankiw.jpg",
          category: "经济",
        },
        {
          bookId: "3300888002",
          title: "窄门",
          author: "安德烈·纪德",
          cover: "https://cdn.weread.qq.com/narrow.jpg",
          updateTime: 1730000050,
        },
      ],
    };

    const parsed = parseWeReadShelfSyncResponse(payload);
    expect(parsed.groups).toHaveLength(1);
    expect(parsed.groups[0]?.name).toBe("经济与投资");
    expect(parsed.books).toHaveLength(3);

    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/web/shelf/sync")) return Response.json(payload);
      return Response.json({});
    });

    try {
      const snap = await syncWeReadShelfIntoDatabase(db, cookies);
      expect(snap.books).toHaveLength(3);
      expect(snap.groups[0]?.bookIds).toEqual(["3300195396", "3300888001"]);

      const navalShelf = snap.books.find((b) => b.bookId === "3300195396");
      expect(navalShelf?.shelfGroup).toBe("经济与投资");
      expect(navalShelf?.localBookId).toBe(localBook.id);
      expect(navalShelf?.localHighlightCount).toBe(1);

      const mankiwShelf = snap.books.find((b) => b.bookId === "3300888001");
      expect(mankiwShelf?.readingStatus).toBe("reading");
      expect(mankiwShelf?.readingProgress).toBe(42);
      expect(mankiwShelf?.shelfGroup).toBe("经济与投资");

      // Local book in Reading Notes was cross-enriched with shelfGroup & reading status!
      const enrichedLocal = db.getBook(localBook.id)!;
      expect(enrichedLocal.shelfGroup).toBe("经济与投资");
      expect(enrichedLocal.readingStatus).toBe("finished");
      expect(enrichedLocal.readingProgress).toBe(100);
      expect(enrichedLocal.readingTimeSec).toBe(7200);
    } finally {
      db.close();
    }
  });
});
