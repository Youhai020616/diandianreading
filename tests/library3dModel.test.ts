import { describe, expect, it } from "vitest";
import { CURATED_LIBRARY_CATALOG } from "../src/components/library3d/curatedLibraryCatalog";
import {
  buildLibrary3DBooks,
  computeLibraryHallLayout,
  computePhysicalThickness,
  filterLibrary3DBooks,
} from "../src/components/library3d/libraryBookModel";
import { buildGuideBookSheets } from "../src/components/library3d/threeBookFlipScene";
import type { BookRecord, DownloadedBookFile, ZlibBookItem } from "../src/types/desktop";

function makeFile(name: string, sizeBytes: number, modifiedAt: number): DownloadedBookFile {
  return {
    filePath: `/books/${name}`,
    fileName: name,
    format: name.split(".").pop() || "epub",
    sizeBytes,
    modifiedAt,
  };
}

function makeBookRecord(id: string, title: string, highlightCount = 5): BookRecord {
  return {
    id,
    title,
    author: "黑塞",
    isbn: "",
    publisher: "上海译文出版社",
    publishedYear: "2020",
    description: "一部探索内心觉醒的经典小说。",
    tags: [],
    coverUrl: "",
    source: "weread",
    sourceLocator: "",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    highlightCount,
    draftCount: 1,
  };
}

function makeLiveBook(id: string, title: string): ZlibBookItem {
  return {
    bookRef: `ref-${id}`,
    id,
    hash: `h-${id}`,
    title,
    author: "测试作者",
    publisher: "测试出版社",
    coverUrl: `https://static.zlibcdn.com/covers/${id}.jpg`,
    extension: "epub",
    size: "1.2 MB",
    year: "2024",
    language: "chinese",
    description: "一本实时推荐的好书。",
  };
}

describe("Sunlit 3D Indie Bookshop catalog & airy layout", () => {
  it("merges live Discover feeds, curated classics with real ISBN covers, and local EPUBs cleanly", () => {
    const live = [makeLiveBook("1", "长安的荔枝"), makeLiveBook("2", "悉达多")];
    const files = [makeFile("悉达多.epub", 920_000, 2000), makeFile("我的自定义书.epub", 1_400_000, 1500)];
    const records = [makeBookRecord("b1", "《悉达多》", 18)];

    const merged = buildLibrary3DBooks(files, records, live);
    expect(merged.some((b) => b.title === "长安的荔枝" && b.kind === "live" && Boolean(b.zlibBook))).toBe(true);

    const siddhartha = merged.find((b) => b.title === "悉达多");
    expect(siddhartha?.kind).toBe("local");
    expect(siddhartha?.canOpenInline).toBe(true);
    expect(siddhartha?.highlightCount).toBe(18);
    expect(siddhartha?.remoteCoverUrl).toBe("https://static.zlibcdn.com/covers/2.jpg");

    const piranesi = merged.find((b) => b.slug === "piranesi");
    expect(piranesi?.remoteCoverUrl).toContain("covers.openlibrary.org/b/isbn/9781635575637");
    expect(merged.length).toBe(CURATED_LIBRARY_CATALOG.length + 2);
  });

  it("scales physical hardcover thickness realistically with file size and page count", () => {
    const slim = computePhysicalThickness(90_000, 0, 1);
    const hefty = computePhysicalThickness(18_000_000, 0, 1);
    expect(slim).toBeGreaterThanOrEqual(0.022);
    expect(hefty).toBeLessThanOrEqual(0.06);
    expect(hefty).toBeGreaterThan(slim + 0.015);
  });

  it("places books cleanly across the grand 16m sunlit loft hall: 10 open-back bays, 6 paintings, window rack, tables, and lectern", () => {
    const books = buildLibrary3DBooks([], [], [makeLiveBook("1", "实时精选一"), makeLiveBook("2", "实时精选二")]);
    const layout = computeLibraryHallLayout(books);

    expect(layout.hallWidth).toBeGreaterThanOrEqual(15);
    expect(layout.hallDepth).toBeGreaterThanOrEqual(15);
    expect(layout.ceilingHeight).toBeGreaterThanOrEqual(5.4);
    expect(layout.bays).toHaveLength(10);
    expect(layout.paintings).toHaveLength(6);
    expect(layout.placements.some((p) => p.zone === "lectern")).toBe(true);
    expect(layout.placements.filter((p) => p.zone === "table").length).toBeGreaterThanOrEqual(40);
    expect(layout.placements.filter((p) => p.zone === "rack").length).toBe(22);
    expect(layout.placements.filter((p) => p.zone === "shelf").length).toBe(250);
    const uniquePlacementIds = new Set(layout.placements.map((p) => p.placementId));
    expect(uniquePlacementIds.size).toBe(layout.placements.length);
  });

  it("filters books cleanly by department, local ownership, and keyword", () => {
    const books = buildLibrary3DBooks([makeFile("小王子.epub", 420_000, 1000)], []);
    expect(filterLibrary3DBooks(books, "", "local")).toHaveLength(1);
    expect(filterLibrary3DBooks(books, "刘慈欣", "all").some((b) => b.title === "三体")).toBe(true);
  });

  it("builds balanced multi-sheet 3D flipping guide booklets for both live books and curated classics", () => {
    const books = buildLibrary3DBooks([], [], [makeLiveBook("camus", "我身上有个不可战胜的夏天")]);
    const liveBook = books.find((b) => b.title === "我身上有个不可战胜的夏天")!;
    const curatedBook = books.find((b) => b.slug === "piranesi")!;

    for (const target of [liveBook, curatedBook]) {
      const sheets = buildGuideBookSheets(target);
      expect(sheets.length).toBeGreaterThanOrEqual(3);
      expect(sheets[0]!.front.kind).toBe("front-cover");
      expect(sheets[0]!.back.kind).toBe("title-page");
      expect(sheets[1]!.front.kind).toBe("guide");
      expect(sheets[sheets.length - 1]!.back.kind).toBe("back-cover");
    }
  });
});
