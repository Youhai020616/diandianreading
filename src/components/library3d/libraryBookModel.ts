import type { BookRecord, DownloadedBookFile, ZlibBookItem } from "../../types/desktop";
import {
  CURATED_LIBRARY_CATALOG,
  type CoverArtArchetype,
  type CuratedCatalogBook,
  type LibraryDepartmentId,
} from "./curatedLibraryCatalog";

export type { CoverArtArchetype, LibraryDepartmentId };

export type Library3DBookKind = "live" | "curated" | "local" | "notes";
export type Library3DPlacementZone = "lectern" | "table" | "rack" | "shelf";
export type GalleryPaintingTheme = "sunflowers" | "blue-tree" | "coastal" | "botanical" | "evening" | "arch";

export interface Library3DBook {
  id: string;
  slug?: string;
  title: string;
  subtitle?: string;
  author: string;
  department: LibraryDepartmentId;
  description: string;
  publisher: string;
  publishedYear: string;
  format: string;
  sizeBytes: number;
  pages: number;
  highlightCount: number;
  draftCount: number;
  kind: Library3DBookKind;
  /** True when user owns a local EPUB file ready for full-book LocalReader */
  canOpenInline: boolean;
  /** Remote photographic cover URL (allowlisted Z-Lib / OpenLibrary / WeRead) proxied via BookCoverCache */
  remoteCoverUrl?: string;
  /** Live catalog reference for 1-click EPUB download right inside the 3D bookshop */
  zlibBook?: ZlibBookItem;
  /** Sample / public-domain spread pages available inside the built-in 2-page spread reader */
  samplePages?: ReadonlyArray<{ heading?: string; paragraphs: readonly string[] }>;
  file?: DownloadedBookFile;
  bookRecord?: BookRecord;
  /** Visual hardcover fallback palette */
  artStyle: CoverArtArchetype;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  inkColor: string;
  /** Physical hardcover dimensions in Three.js meters */
  width: number;
  height: number;
  thickness: number;
  paletteIndex: number;
  modifiedAt: number;
}

export interface LibraryBookPlacement {
  placementId: string;
  book: Library3DBook;
  zone: Library3DPlacementZone;
  sectionId: LibraryDepartmentId;
  bayIndex: number;
  tierIndex: number;
  slotIndex: number;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  focusCameraPos: { x: number; y: number; z: number };
  focusLookAt: { x: number; y: number; z: number };
}

export interface BookcaseBaySpec {
  bayIndex: number;
  wall: "east" | "west" | "south";
  centerX: number;
  centerZ: number;
  rotationY: number;
}

export interface PaintingFrameSpec {
  id: string;
  theme: GalleryPaintingTheme;
  wall: "east" | "west";
  centerX: number;
  centerY: number;
  centerZ: number;
  width: number;
  height: number;
  rotationY: number;
}

export interface LibraryHallLayout {
  placements: LibraryBookPlacement[];
  bays: BookcaseBaySpec[];
  paintings: PaintingFrameSpec[];
  hallWidth: number;
  hallDepth: number;
  ceilingHeight: number;
  northWallZ: number;
  eastWallX: number;
  westWallX: number;
  southWallZ: number;
  shelfTierY: number[];
}

export interface HardcoverPalette {
  cover: string;
  spine: string;
  secondary: string;
  accent: string;
  ink: string;
  name: string;
}

export const HARDCOVER_PALETTES: readonly HardcoverPalette[] = [
  { name: "oxblood", cover: "#6f262a", spine: "#581c20", secondary: "#92393e", accent: "#e3c58f", ink: "#fdf7ec" },
  { name: "forest", cover: "#25463a", spine: "#1b362c", secondary: "#3b6b59", accent: "#d8be89", ink: "#f6faf7" },
  { name: "prussian", cover: "#263d5a", spine: "#1c2e45", secondary: "#3f628a", accent: "#e0c793", ink: "#f5f8fd" },
  { name: "ochre", cover: "#9e6b2e", spine: "#825521", secondary: "#bf8841", accent: "#f8e7c4", ink: "#fffaf0" },
  { name: "slate", cover: "#434c5c", spine: "#333a47", secondary: "#647287", accent: "#d7c39a", ink: "#f5f7fb" },
  { name: "terracotta", cover: "#974832", spine: "#7d3825", secondary: "#ba644b", accent: "#f2d8ae", ink: "#fff8f2" },
  { name: "plum", cover: "#52324c", spine: "#3f243a", secondary: "#754a6d", accent: "#e4caa0", ink: "#faf5f9" },
  { name: "linen", cover: "#cfc4b2", spine: "#b8ab96", secondary: "#7c5c3e", accent: "#6d4f32", ink: "#2d231a" },
  { name: "teal", cover: "#23525b", spine: "#1a3f46", secondary: "#3c7c87", accent: "#e1cb9c", ink: "#f3fbfc" },
  { name: "espresso", cover: "#473428", spine: "#36261d", secondary: "#6e5140", accent: "#dfc18d", ink: "#fbf6ee" },
] as const;

const LIVE_ARCHETYPES: readonly CoverArtArchetype[] = [
  "penguin-band",
  "minimal-frame",
  "swiss-grid",
  "editorial-stripe",
  "horizon-wave",
  "warm-linen",
];

export function hashBookKey(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 167719);
  }
  return Math.abs(h);
}

export function normalizeBookTitleForMatch(raw: string): string {
  return raw
    .replace(/\.(epub|pdf|mobi|azw3|txt|cbz)$/i, "")
    .replace(/[《》「」『』【】[\]()（）·\-—:：]/g, "")
    .replace(/\s+/g, "")
    .normalize("NFKC")
    .toLowerCase()
    .trim();
}

function normalizeBookBaseTitle(raw: string): string {
  const stripped = raw
    .replace(/\.(epub|pdf|mobi|azw3|txt|cbz)$/i, "")
    .replace(/[（(][^（）()]*[）)]/g, " ")
    .replace(/[【\[][^【\]\[]*[】\]]/g, " ")
    .split(/[=＝:：—\-|｜]/)[0] ?? "";
  const norm = normalizeBookTitleForMatch(stripped);
  return norm.length >= 2 ? norm : "";
}

export function cleanFileDisplayTitle(fileName: string): string {
  return fileName.replace(/\.(epub|pdf|mobi|azw3|txt|cbz)$/i, "").trim() || fileName;
}

export function computePhysicalThickness(sizeBytes: number, pagesOrNotes: number, seed: number): number {
  if (sizeBytes > 0) {
    const kb = Math.max(40, sizeBytes / 1024);
    const norm = Math.max(0, Math.min(1, (Math.log10(kb) - 1.6) / 2.7));
    return Number((0.024 + norm * 0.032).toFixed(4));
  }
  if (pagesOrNotes >= 80) {
    const norm = Math.max(0, Math.min(1, (pagesOrNotes - 120) / 680));
    return Number((0.024 + norm * 0.03).toFixed(4));
  }
  const byNotes = Math.min(1, pagesOrNotes / 28);
  const jitter = ((seed % 11) / 10) * 0.014;
  return Number((0.026 + byNotes * 0.016 + jitter).toFixed(4));
}

function buildGeneratedSamplePages(book: {
  title: string;
  author: string;
  publisher: string;
  year: string;
  pages: number;
  blurb: string;
  samplePages?: ReadonlyArray<{ heading?: string; paragraphs: readonly string[] }>;
}): ReadonlyArray<{ heading?: string; paragraphs: readonly string[] }> {
  if (book.samplePages && book.samplePages.length > 0) return book.samplePages;
  return [];
}

/**
 * Builds the real, lively 3D Bookshop collection prioritizing:
 * 1. Live real books from Discover (`recommended` / `mostPopular` / `favorites`) with real photographic covers & 1-click EPUB download!
 * 2. Curated world classics with real Open Library ISBN covers & built-in readable sample chapters!
 * 3. User's own downloaded local EPUBs & reading-note books seamlessly linked so owned books open directly in `LocalReader`!
 */
export function buildLibrary3DBooks(
  downloadFiles: readonly DownloadedBookFile[],
  bookRecords: readonly BookRecord[],
  liveItems: readonly ZlibBookItem[] = [],
): Library3DBook[] {
  const filesByNorm = new Map<string, DownloadedBookFile>();
  const filesByBase = new Map<string, DownloadedBookFile>();
  for (const file of downloadFiles) {
    const display = cleanFileDisplayTitle(file.fileName);
    const norm = normalizeBookTitleForMatch(display);
    if (norm && !filesByNorm.has(norm)) filesByNorm.set(norm, file);
    const base = normalizeBookBaseTitle(display);
    if (base && !filesByBase.has(base)) filesByBase.set(base, file);
  }

  const recordsByNorm = new Map<string, BookRecord>();
  const recordsByBase = new Map<string, BookRecord>();
  for (const rec of bookRecords) {
    const norm = normalizeBookTitleForMatch(rec.title);
    if (norm && !recordsByNorm.has(norm)) recordsByNorm.set(norm, rec);
    const base = normalizeBookBaseTitle(rec.title);
    if (base && !recordsByBase.has(base)) recordsByBase.set(base, rec);
  }

  const findMatchedFile = (title: string): DownloadedBookFile | undefined => {
    const norm = normalizeBookTitleForMatch(title);
    const base = normalizeBookBaseTitle(title);
    return (norm ? filesByNorm.get(norm) : undefined) ?? (base ? filesByBase.get(base) : undefined);
  };
  const findMatchedRecord = (title: string): BookRecord | undefined => {
    const norm = normalizeBookTitleForMatch(title);
    const base = normalizeBookBaseTitle(title);
    return (norm ? recordsByNorm.get(norm) : undefined) ?? (base ? recordsByBase.get(base) : undefined);
  };

  const seenNorm = new Set<string>();
  const matchedFilePaths = new Set<string>();
  const matchedRecordIds = new Set<string>();
  const result: Library3DBook[] = [];

  // 1. Live Discover Books (Real Chinese & global bestsellers with REAL photographic covers + 1-click download!)
  for (const item of liveItems) {
    const cleanTitle = (item.title || "").trim();
    const norm = normalizeBookTitleForMatch(cleanTitle);
    if (!cleanTitle || !norm || seenNorm.has(norm)) continue;
    // Prefer books with real cover images so shelves look 100% photographic like 3d-bookshop!
    if (!item.coverUrl || !/^https:\/\//i.test(item.coverUrl)) continue;
    seenNorm.add(norm);

    const localFile = findMatchedFile(cleanTitle);
    const noteRec = findMatchedRecord(cleanTitle);
    if (localFile) matchedFilePaths.add(localFile.filePath);
    if (noteRec) matchedRecordIds.add(noteRec.id);

    const id = `live:${item.bookRef || item.id || norm}`;
    const seed = hashBookKey(id);
    const pal = HARDCOVER_PALETTES[seed % HARDCOVER_PALETTES.length]!;
    const height = Number((0.228 + ((seed % 19) / 18) * 0.044).toFixed(4));
    const width = Number((height * (0.66 + (((seed >> 4) % 7) / 6) * 0.06)).toFixed(4));
    const thickness = computePhysicalThickness(localFile?.sizeBytes ?? 0, 220 + (seed % 340), seed);
    const ext = (localFile?.format || item.extension || "epub").toUpperCase();

    result.push({
      id,
      title: cleanTitle,
      author: item.author?.trim() || "",
      department: "literature",
      description: item.description?.trim() || "",
      publisher: item.publisher?.trim() || "",
      publishedYear: item.year?.trim() || "",
      format: localFile ? ext : item.extension ? item.extension.toUpperCase() : "EPUB",
      sizeBytes: localFile?.sizeBytes ?? 0,
      pages: 260,
      highlightCount: noteRec?.highlightCount ?? 0,
      draftCount: noteRec?.draftCount ?? 0,
      kind: localFile ? "local" : "live",
      canOpenInline: Boolean(localFile && ext === "EPUB"),
      remoteCoverUrl: item.coverUrl,
      zlibBook: item,
      samplePages: buildGeneratedSamplePages({
        title: cleanTitle,
        author: item.author || "",
        publisher: item.publisher || "",
        year: item.year || "",
        pages: 260,
        blurb: item.description || "",
      }),
      file: localFile,
      bookRecord: noteRec,
      artStyle: LIVE_ARCHETYPES[seed % LIVE_ARCHETYPES.length]!,
      primaryColor: pal.cover,
      secondaryColor: pal.secondary,
      accentColor: pal.accent,
      inkColor: pal.ink,
      width,
      height,
      thickness,
      paletteIndex: seed % HARDCOVER_PALETTES.length,
      modifiedAt: localFile?.modifiedAt ?? 0,
    });
  }

  // 2. Curated World Classics (with real Open Library ISBN covers + rich sample chapters!)
  for (const item of CURATED_LIBRARY_CATALOG) {
    const norm = normalizeBookTitleForMatch(item.title);
    if (seenNorm.has(norm)) continue;
    seenNorm.add(norm);

    const localFile = findMatchedFile(item.title);
    const noteRec = findMatchedRecord(item.title);
    if (localFile) matchedFilePaths.add(localFile.filePath);
    if (noteRec) matchedRecordIds.add(noteRec.id);

    const id = `curated:${item.slug}`;
    const seed = hashBookKey(id);
    const height = Number((0.228 + ((seed % 19) / 18) * 0.046).toFixed(4));
    const width = Number((height * (0.66 + (((seed >> 4) % 7) / 6) * 0.07)).toFixed(4));
    const thickness = computePhysicalThickness(localFile?.sizeBytes ?? 0, item.pages, seed);
    const fmt = localFile
      ? (localFile.format || localFile.fileName.split(".").pop() || "epub").toUpperCase()
      : "馆藏试读";
    const remoteCoverUrl = item.isbn
      ? `https://covers.openlibrary.org/b/isbn/${item.isbn}-L.jpg`
      : undefined;

    result.push({
      id,
      slug: item.slug,
      title: item.title,
      subtitle: item.subtitle,
      author: item.author,
      department: item.department,
      description: item.blurb,
      publisher: item.publisher,
      publishedYear: item.year,
      format: fmt,
      sizeBytes: localFile?.sizeBytes ?? 0,
      pages: item.pages,
      highlightCount: noteRec?.highlightCount ?? 0,
      draftCount: noteRec?.draftCount ?? 0,
      kind: localFile ? "local" : "curated",
      canOpenInline: Boolean(localFile && fmt === "EPUB"),
      remoteCoverUrl,
      samplePages: buildGeneratedSamplePages(item as CuratedCatalogBook),
      file: localFile,
      bookRecord: noteRec,
      artStyle: item.artStyle,
      primaryColor: item.primaryColor,
      secondaryColor: item.secondaryColor,
      accentColor: item.accentColor,
      inkColor: item.inkColor,
      width,
      height,
      thickness,
      paletteIndex: seed % HARDCOVER_PALETTES.length,
      modifiedAt: localFile?.modifiedAt ?? 0,
    });
  }

  // 3. User's remaining local downloaded EPUB/PDF files (always readable in full!)
  const remainingFiles = [...downloadFiles]
    .filter((f) => !matchedFilePaths.has(f.filePath))
    .sort((a, b) => b.modifiedAt - a.modifiedAt);

  for (const file of remainingFiles) {
    const title = cleanFileDisplayTitle(file.fileName);
    const matched = findMatchedRecord(title);
    if (matched) matchedRecordIds.add(matched.id);

    const id = `local:${file.filePath}`;
    const seed = hashBookKey(id);
    const fmt = (file.format || file.fileName.split(".").pop() || "epub").toUpperCase();
    const pal = HARDCOVER_PALETTES[seed % HARDCOVER_PALETTES.length]!;
    const height = Number((0.232 + ((seed % 17) / 16) * 0.04).toFixed(4));
    const width = Number((height * (0.67 + (((seed >> 4) % 7) / 6) * 0.06)).toFixed(4));
    const thickness = computePhysicalThickness(file.sizeBytes, matched?.highlightCount ?? 0, seed);

    result.push({
      id,
      title: matched?.title?.trim() || title,
      author: matched?.author?.trim() || "",
      department: "personal",
      description: matched?.description?.trim() || "",
      publisher: matched?.publisher?.trim() || "本地藏书",
      publishedYear: matched?.publishedYear?.trim() || "",
      format: fmt,
      sizeBytes: file.sizeBytes,
      pages: 260,
      highlightCount: matched?.highlightCount ?? 0,
      draftCount: matched?.draftCount ?? 0,
      kind: "local",
      canOpenInline: fmt === "EPUB",
      remoteCoverUrl: matched?.coverUrl || undefined,
      file,
      bookRecord: matched,
      artStyle: LIVE_ARCHETYPES[seed % LIVE_ARCHETYPES.length]!,
      primaryColor: pal.cover,
      secondaryColor: pal.secondary,
      accentColor: pal.accent,
      inkColor: pal.ink,
      width,
      height,
      thickness,
      paletteIndex: seed % HARDCOVER_PALETTES.length,
      modifiedAt: file.modifiedAt,
    });
  }

  // 4. User's remaining reading-note books (WeRead / Kindle / manual notes without a local EPUB yet)
  const remainingRecords = [...bookRecords]
    .filter((rec) => !matchedRecordIds.has(rec.id))
    .sort((a, b) => b.highlightCount - a.highlightCount || b.updatedAt.localeCompare(a.updatedAt));

  for (const rec of remainingRecords) {
    const norm = normalizeBookTitleForMatch(rec.title);
    if (!norm || seenNorm.has(norm)) continue;
    seenNorm.add(norm);

    const id = `notes:${rec.id}`;
    const seed = hashBookKey(id);
    const pal = HARDCOVER_PALETTES[seed % HARDCOVER_PALETTES.length]!;
    const height = Number((0.230 + ((seed % 17) / 16) * 0.04).toFixed(4));
    const width = Number((height * (0.67 + (((seed >> 4) % 7) / 6) * 0.06)).toFixed(4));
    const thickness = computePhysicalThickness(0, rec.highlightCount, seed);
    const parsedTime = Date.parse(rec.updatedAt);

    result.push({
      id,
      title: rec.title,
      author: rec.author || "",
      department: "personal",
      description: rec.description || "",
      publisher: rec.publisher || (rec.source === "weread" ? "微信读书笔记" : "阅读笔记"),
      publishedYear: rec.publishedYear || "",
      format: rec.source === "weread" ? "微信读书" : rec.source === "kindle" ? "Kindle" : "阅读笔记",
      sizeBytes: 0,
      pages: 220,
      highlightCount: rec.highlightCount,
      draftCount: rec.draftCount,
      kind: "notes",
      canOpenInline: false,
      remoteCoverUrl: /^https:\/\//i.test(rec.coverUrl) ? rec.coverUrl : undefined,
      bookRecord: rec,
      artStyle: LIVE_ARCHETYPES[seed % LIVE_ARCHETYPES.length]!,
      primaryColor: pal.cover,
      secondaryColor: pal.secondary,
      accentColor: pal.accent,
      inkColor: pal.ink,
      width,
      height,
      thickness,
      paletteIndex: seed % HARDCOVER_PALETTES.length,
      modifiedAt: Number.isFinite(parsedTime) ? parsedTime : 0,
    });
  }

  return result;
}

export type Library3DFilter = "all" | "local" | "notes" | LibraryDepartmentId;

export function filterLibrary3DBooks(
  books: readonly Library3DBook[],
  query: string,
  filter: Library3DFilter,
): Library3DBook[] {
  const q = query.trim().normalize("NFKC").toLowerCase();
  return books.filter((b) => {
    if (filter === "local" && b.kind !== "local") return false;
    else if (filter === "notes" && b.highlightCount <= 0 && b.kind !== "notes") return false;
    else if (filter !== "all" && filter !== "local" && filter !== "notes" && b.department !== filter) {
      return false;
    }
    if (!q) return true;
    const hay = `${b.title} ${b.subtitle ?? ""} ${b.author} ${b.publisher} ${b.format}`.normalize("NFKC").toLowerCase();
    return hay.includes(q);
  });
}

export const SHELF_BAY_WIDTH = 2.24;
export const SHELF_TIERS_Y = [0.28, 0.72, 1.16, 1.60, 2.04] as const;

/**
 * Grand sunlit loft independent bookshop hall (15.6m × 16.0m × 5.55m ceiling):
 * - Soaring 5.55m warm caramel-ochre ceiling with crisp white crown molding & long bronze track rails
 * - Full-width North shopfront wall with dark walnut entrance door + glass transom, 3 giant sky-blue
 *   paned storefront windows, and a long 2-tier low slanted wooden book rack hugging the window sill
 * - 10 spaced tall open-back satin walnut wall bookcases (4 East + 4 West + 2 South) displaying books
 *   cleanly face-out against bright cream plaster walls, alternating with 6 framed gallery paintings
 * - Spacious sunlit golden-oak center floor with a foreground right slanted wooden lectern, foreground
 *   4-column stacked discovery table, and a long 6-legged central flat-book gallery table!
 */
export function computeLibraryHallLayout(books: readonly Library3DBook[]): LibraryHallLayout {
  const hallWidth = 15.6;
  const hallDepth = 16.0;
  const ceilingHeight = 5.55;
  const northWallZ = -8.0;
  const southWallZ = 8.0;
  const westWallX = -7.8;
  const eastWallX = 7.8;

  const bays: BookcaseBaySpec[] = [
    // East Sunlit Gallery Wall (4 spaced tall open-back walnut bays, facing -X)
    { bayIndex: 0, wall: "east", centerX: eastWallX, centerZ: -5.1, rotationY: -Math.PI / 2 },
    { bayIndex: 1, wall: "east", centerX: eastWallX, centerZ: -1.15, rotationY: -Math.PI / 2 },
    { bayIndex: 2, wall: "east", centerX: eastWallX, centerZ: 2.8, rotationY: -Math.PI / 2 },
    { bayIndex: 3, wall: "east", centerX: eastWallX, centerZ: 6.2, rotationY: -Math.PI / 2 },
    // West Sunlit Gallery Wall (4 spaced tall open-back walnut bays, facing +X)
    { bayIndex: 4, wall: "west", centerX: westWallX, centerZ: -5.1, rotationY: Math.PI / 2 },
    { bayIndex: 5, wall: "west", centerX: westWallX, centerZ: -1.15, rotationY: Math.PI / 2 },
    { bayIndex: 6, wall: "west", centerX: westWallX, centerZ: 2.8, rotationY: Math.PI / 2 },
    { bayIndex: 7, wall: "west", centerX: westWallX, centerZ: 6.2, rotationY: Math.PI / 2 },
    // South Back Wall (2 tall open-back walnut bays, facing -Z)
    { bayIndex: 8, wall: "south", centerX: -3.2, centerZ: southWallZ, rotationY: Math.PI },
    { bayIndex: 9, wall: "south", centerX: 1.5, centerZ: southWallZ, rotationY: Math.PI },
  ];

  // Framed impressionist gallery paintings hung directly on the cream walls between spaced bookcases
  const paintings: PaintingFrameSpec[] = [
    {
      id: "painting-east-sunflowers",
      theme: "sunflowers",
      wall: "east",
      centerX: eastWallX - 0.03,
      centerY: 1.66,
      centerZ: -7.08,
      width: 0.92,
      height: 1.18,
      rotationY: -Math.PI / 2,
    },
    {
      id: "painting-east-bluetree",
      theme: "blue-tree",
      wall: "east",
      centerX: eastWallX - 0.03,
      centerY: 1.66,
      centerZ: -3.12,
      width: 1.32,
      height: 1.06,
      rotationY: -Math.PI / 2,
    },
    {
      id: "painting-east-coastal",
      theme: "coastal",
      wall: "east",
      centerX: eastWallX - 0.03,
      centerY: 1.66,
      centerZ: 0.82,
      width: 1.24,
      height: 0.98,
      rotationY: -Math.PI / 2,
    },
    {
      id: "painting-west-arch",
      theme: "arch",
      wall: "west",
      centerX: westWallX + 0.03,
      centerY: 1.66,
      centerZ: -7.08,
      width: 0.94,
      height: 1.18,
      rotationY: Math.PI / 2,
    },
    {
      id: "painting-west-botanical",
      theme: "botanical",
      wall: "west",
      centerX: westWallX + 0.03,
      centerY: 1.66,
      centerZ: -3.12,
      width: 1.28,
      height: 1.02,
      rotationY: Math.PI / 2,
    },
    {
      id: "painting-west-evening",
      theme: "evening",
      wall: "west",
      centerX: westWallX + 0.03,
      centerY: 1.66,
      centerZ: 0.82,
      width: 1.26,
      height: 1.0,
      rotationY: Math.PI / 2,
    },
  ];

  // Prioritize books with real photographic covers (live Discover feeds, local EPUBs, ISBN classics)
  const prioritized = [...books].sort((a, b) => {
    const score = (x: Library3DBook) =>
      (x.kind === "live" ? 40 : x.kind === "local" ? 35 : 10) + (x.remoteCoverUrl ? 25 : 0);
    return score(b) - score(a);
  });

  const placements: LibraryBookPlacement[] = [];
  if (prioritized.length === 0) {
    return {
      placements,
      bays,
      paintings,
      hallWidth,
      hallDepth,
      ceilingHeight,
      northWallZ,
      eastWallX,
      westWallX,
      southWallZ,
      shelfTierY: [...SHELF_TIERS_Y],
    };
  }

  let cursor = 0;
  let placementSeq = 0;
  const nextBook = (): Library3DBook => {
    const b = prioritized[cursor % prioritized.length]!;
    cursor++;
    return b;
  };
  const nextId = (prefix: string) => `${prefix}-${placementSeq++}`;

  // 1. Foreground Bottom-Right Slanted Wooden Lectern (thick dramatic hardcover resting on angled top!)
  {
    const book = nextBook();
    const lx = 0.24;
    const lz = 3.16;
    const ly = 1.034 + book.thickness * 0.5;
    placements.push({
      placementId: nextId("lectern"),
      book,
      zone: "lectern",
      sectionId: book.department,
      bayIndex: -1,
      tierIndex: 0,
      slotIndex: 0,
      position: { x: lx, y: Number(ly.toFixed(4)), z: lz },
      // Resting flat on the gentle 14-deg slanted podium deck, white page block facing viewer!
      rotation: { x: -Math.PI / 2 + 0.22, y: -0.24, z: 0.08 },
      focusCameraPos: { x: lx - 0.55, y: 1.62, z: lz + 1.05 },
      focusLookAt: { x: lx, y: ly, z: lz },
    });
  }

  // 2. Foreground Left-Center Discovery Table (x = -1.95, z = 1.65, 1.56m × 0.90m, 4 slender legs)
  //    2 rows × 4 columns of crisp 3-book-tall stacks showing stark white page blocks & vibrant covers!
  {
    const tableX = -1.95;
    const tableZ = 1.65;
    const tableTopY = 0.78;
    const cols = [-0.54, -0.18, 0.18, 0.54];
    const rows = [0.20, -0.22]; // Front row (closer to viewer) + back row
    let slotIdx = 0;
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < cols.length; c++) {
        const book = nextBook();
        const stackHeight = r === 0 ? 3 : 2;
        const baseX = tableX + cols[c]!;
        const baseZ = tableZ + rows[r]!;
        const seed = hashBookKey(book.id);
        const baseYaw = (((seed % 9) - 4) * 0.025);
        for (let copy = 0; copy < stackHeight; copy++) {
          const jitterX = copy === 0 ? 0 : (((seed + copy * 7) % 5) - 2) * 0.004;
          const jitterZ = copy === 0 ? 0 : (((seed + copy * 13) % 5) - 2) * 0.004;
          const jitterYaw = copy === 0 ? baseYaw : baseYaw + (((seed + copy * 11) % 7) - 3) * 0.02;
          const wy = tableTopY + book.thickness * (copy + 0.5) + copy * 0.0018 + 0.002;
          placements.push({
            placementId: nextId("ftable"),
            book,
            zone: "table",
            sectionId: book.department,
            bayIndex: -2,
            tierIndex: copy,
            slotIndex: slotIdx,
            position: {
              x: Number((baseX + jitterX).toFixed(4)),
              y: Number(wy.toFixed(4)),
              z: Number((baseZ + jitterZ).toFixed(4)),
            },
            rotation: { x: -Math.PI / 2, y: 0, z: Number(jitterYaw.toFixed(4)) },
            focusCameraPos: { x: baseX + 0.12, y: 1.56, z: baseZ + 1.08 },
            focusLookAt: { x: baseX, y: wy, z: baseZ },
          });
        }
        slotIdx++;
      }
    }
  }

  // 3. Long Central 6-Legged Gallery Table (x = 1.95, z = -2.25, 5.4m long along Z × 0.92m wide)
  //    2 neat columns × 10 rows of flat-lying books & crisp 2-book stacks!
  {
    const longX = 1.95;
    const longZ = -2.25;
    const tableTopY = 0.78;
    const rowCount = 10;
    const zSpan = 4.75;
    const colOffsets = [-0.22, 0.22];
    let slotIdx = 0;
    for (let row = 0; row < rowCount; row++) {
      const bz = longZ + zSpan * 0.5 - (row / (rowCount - 1)) * zSpan;
      for (let col = 0; col < colOffsets.length; col++) {
        const book = nextBook();
        const bx = longX + colOffsets[col]!;
        const seed = hashBookKey(`${book.id}:${row}:${col}`);
        const stackCopies = (row + col) % 3 === 0 ? 2 : 1;
        const yaw = -Math.PI / 2 + (((seed % 9) - 4) * 0.028);
        for (let copy = 0; copy < stackCopies; copy++) {
          const wy = tableTopY + book.thickness * (copy + 0.5) + copy * 0.0018 + 0.002;
          placements.push({
            placementId: nextId("ltable"),
            book,
            zone: "table",
            sectionId: book.department,
            bayIndex: -3,
            tierIndex: copy,
            slotIndex: slotIdx,
            position: {
              x: Number((bx + copy * 0.003).toFixed(4)),
              y: Number(wy.toFixed(4)),
              z: Number((bz - copy * 0.003).toFixed(4)),
            },
            rotation: { x: -Math.PI / 2, y: 0, z: Number((yaw + copy * 0.02).toFixed(4)) },
            focusCameraPos: {
              x: Number((bx + (col === 0 ? -1.05 : 1.05)).toFixed(4)),
              y: 1.56,
              z: Number((bz + 0.35).toFixed(4)),
            },
            focusLookAt: { x: bx, y: wy, z: bz },
          });
        }
        slotIdx++;
      }
    }
  }

  // 4. Long Low 2-Tier Slanted Display Rack beneath the North Shopfront Windows (x ∈ [-3.6, +6.1], z = -7.50)
  {
    const rackStartX = -3.45;
    const rackEndX = 5.95;
    const perTier = 11;
    const rackTiers = [
      { y: 0.25, z: northWallZ + 0.62 },
      { y: 0.60, z: northWallZ + 0.34 },
    ];
    for (let t = 0; t < rackTiers.length; t++) {
      const tier = rackTiers[t]!;
      for (let s = 0; s < perTier; s++) {
        const book = nextBook();
        const wx = rackStartX + (s / (perTier - 1)) * (rackEndX - rackStartX);
        const wy = tier.y + book.height * 0.48;
        const wz = tier.z;
        placements.push({
          placementId: nextId("rack"),
          book,
          zone: "rack",
          sectionId: book.department,
          bayIndex: -4,
          tierIndex: t,
          slotIndex: s,
          position: { x: Number(wx.toFixed(4)), y: Number(wy.toFixed(4)), z: Number(wz.toFixed(4)) },
          rotation: { x: -0.24, y: 0, z: 0 },
          focusCameraPos: { x: Number(wx.toFixed(4)), y: 1.38, z: Number((wz + 1.25).toFixed(4)) },
          focusLookAt: { x: Number(wx.toFixed(4)), y: Number(wy.toFixed(4)), z: Number(wz.toFixed(4)) },
        });
      }
    }
  }

  // 5. All 10 Spaced Tall Open-Back Walnut Wall Bookcases (5 shelves × 5 crisp face-out books per shelf!)
  //    Populated eye-level tiers first across East bays (hero view!), then West & South bays.
  const booksPerTier = 5;
  const tierFillOrder = [3, 2, 4, 1, 0] as const;

  for (const tierIdx of tierFillOrder) {
    for (const bay of bays) {
      const innerSpan = SHELF_BAY_WIDTH - 0.36;
      const step = innerSpan / booksPerTier;
      for (let slotIdx = 0; slotIdx < booksPerTier; slotIdx++) {
        const book = nextBook();
        const localX = -innerSpan * 0.5 + step * (slotIdx + 0.5);
        const y = (SHELF_TIERS_Y[tierIdx] ?? 1.16) + book.height * 0.5 + 0.019;
        const depthOffset = 0.21;
        const jitterYaw = ((hashBookKey(`${book.id}:${bay.bayIndex}:${tierIdx}:${slotIdx}`) % 7) - 3) * 0.014;

        let wx = bay.centerX;
        let wz = bay.centerZ;
        let focusX = wx;
        let focusZ = wz;
        if (bay.wall === "east") {
          wx = bay.centerX - depthOffset;
          wz = bay.centerZ + localX;
          focusX = wx - 1.35;
          focusZ = wz;
        } else if (bay.wall === "west") {
          wx = bay.centerX + depthOffset;
          wz = bay.centerZ - localX;
          focusX = wx + 1.35;
          focusZ = wz;
        } else {
          // south wall (facing -Z)
          wx = bay.centerX - localX;
          wz = bay.centerZ - depthOffset;
          focusX = wx;
          focusZ = wz - 1.35;
        }

        placements.push({
          placementId: nextId("shelf"),
          book,
          zone: "shelf",
          sectionId: book.department,
          bayIndex: bay.bayIndex,
          tierIndex: tierIdx,
          slotIndex: slotIdx,
          position: { x: Number(wx.toFixed(4)), y: Number(y.toFixed(4)), z: Number(wz.toFixed(4)) },
          // Face-out gallery display with whisper-subtle organic rotation, letting bright cream wall shine behind!
          rotation: { x: -0.05, y: Number((bay.rotationY + jitterYaw).toFixed(4)), z: 0 },
          focusCameraPos: {
            x: Number(focusX.toFixed(4)),
            y: Number(Math.max(1.12, Math.min(1.92, y + 0.04)).toFixed(4)),
            z: Number(focusZ.toFixed(4)),
          },
          focusLookAt: { x: Number(wx.toFixed(4)), y: Number(y.toFixed(4)), z: Number(wz.toFixed(4)) },
        });
      }
    }
  }

  return {
    placements,
    bays,
    paintings,
    hallWidth,
    hallDepth,
    ceilingHeight,
    northWallZ,
    eastWallX,
    westWallX,
    southWallZ,
    shelfTierY: [...SHELF_TIERS_Y],
  };
}
