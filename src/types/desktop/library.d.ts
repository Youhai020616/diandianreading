/** Books, highlights, drafts, notebooks and Obsidian export. */
import type { ReaderHighlightColor } from "./reader";

export type BookSource = "weread" | "kindle" | "local" | "zlib" | "manual";

export type DraftKind = "review" | "card_copy" | "thread" | "script" | "note";

export type RevisionAuthorKind = "ai" | "human";

export type ReadingStatus = "" | "unread" | "reading" | "finished";

export type HighlightEntryKind = "highlight" | "thought" | "review";

export type HighlightSortOrder = "recent" | "book";

export interface RelatedHighlightItem extends HighlightRecord {
  bookTitle: string;
  bookAuthor: string;
  matchedTerms: string[];
}

export type NotebookItemKind = "book" | "draft" | "web";

export interface NotebookItemRecord {
  id: string;
  notebookId: string;
  itemKind: NotebookItemKind;
  itemRef: string;
  title: string;
  meta: string;
  createdAt: string;
}

export interface NotebookRecord {
  id: string;
  name: string;
  icon: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  items: NotebookItemRecord[];
}

export interface BookRecord {
  id: string;
  title: string;
  author: string;
  isbn: string;
  publisher: string;
  publishedYear: string;
  description: string;
  tags: string[];
  coverUrl: string;
  source: BookSource;
  sourceLocator: string;
  category?: string;
  shelfGroup?: string;
  readingStatus?: ReadingStatus;
  readingProgress?: number;
  readingTimeSec?: number;
  finishedAt?: string;
  wereadSyncSortTime?: number;
  wereadSyncBookmarkCount?: number;
  wereadSyncReviewCount?: number;
  lastSyncedAt?: string;
  createdAt: string;
  updatedAt: string;
  highlightCount: number;
  draftCount: number;
}

export interface HighlightRecord {
  id: string;
  bookId: string;
  chapter: string;
  quote: string;
  note: string;
  source: BookSource;
  fingerprint: string;
  cfi?: string;
  isHighlighted?: boolean;
  color?: ReaderHighlightColor;
  wereadChapterUid?: number;
  chapterIdx?: number;
  chapterLevel?: number;
  rangeStart?: number;
  colorStyle?: number;
  markStyle?: number;
  entryKind?: HighlightEntryKind;
  externalId?: string;
  createdAt: string;
}

export interface DraftRevisionRecord {
  id: string;
  draftId: string;
  revisionNo: number;
  authorKind: RevisionAuthorKind;
  content: string;
  sourceHighlightIds: string[];
  promptSummary: string;
  createdAt: string;
}

export interface DraftRecord {
  id: string;
  bookId: string | null;
  bookTitle: string;
  title: string;
  kind: DraftKind;
  createdAt: string;
  updatedAt: string;
  latestRevisionNo: number;
  latestAuthorKind: RevisionAuthorKind;
  latestContent: string;
  revisions?: DraftRevisionRecord[];
}

export interface ImportNotesResult {
  format: "kindle" | "weread" | "generic";
  booksTouched: number;
  importedCount: number;
  deduplicatedCount: number;
  bookIds: string[];
}

export type BookMetadataSource = "openlibrary" | "google-books" | "weread";

export interface BookMetadataCandidate {
  source: BookMetadataSource;
  title: string;
  author: string;
  isbn: string;
  publisher: string;
  publishedYear: string;
  description: string;
  coverUrl: string;
}

export interface BookMetadataSearchResult {
  candidates: BookMetadataCandidate[];
  issues: Array<{ source: BookMetadataSource; reason: "rate-limited" | "unavailable" }>;
  invalidIsbn?: true;
}

export interface ObsidianVaultCandidate {
  name: string;
  path: string;
  lastOpened: number;
}

export type ObsidianFolderMode = "flat" | "shelf-group" | "category" | "author" | "book-folder";

export type ObsidianTemplatePreset = "callout" | "classic" | "custom";

export interface ObsidianExportConfig {
  booksSubdir: string;
  draftsSubdir: string;
  folderMode: ObsidianFolderMode;
  templatePreset: ObsidianTemplatePreset;
  customTemplate: string;
  includeCover: boolean;
  includeColorStyle: boolean;
  includeWeReadLink: boolean;
  autoSyncAfterWeRead: boolean;
  generateBookshelfIndex: boolean;
  exportShelfWithoutNotes: boolean;
  dailyNoteEnabled: boolean;
  dailyNoteFolder: string;
  dailyNoteDateFormat: "YYYY-MM-DD" | "YYYY/MM/YYYY-MM-DD";
}

export interface ObsidianExportOutcome {
  status: "written" | "merged" | "unchanged" | "conflict";
  stableId: string;
  targetRelativePath: string;
  writtenRelativePath: string;
  deepLink: string;
  message: string;
  preservedUserEdits?: boolean;
}

export interface ObsidianBatchExportOutcome {
  totalBooks: number;
  writtenCount: number;
  mergedCount: number;
  unchangedCount: number;
  conflictCount: number;
  skippedEmptyCount: number;
  errors: Array<{ bookId: string; title: string; reason: string }>;
  dailyNotePath?: string;
  bookshelfMdPath?: string;
  bookshelfBasePath?: string;
}

export interface WeReadShelfBookRecord {
  bookId: string;
  title: string;
  author: string;
  coverUrl: string;
  category: string;
  shelfGroup: string;
  intro: string;
  publisher: string;
  isbn: string;
  publishedYear: string;
  readingStatus: ReadingStatus;
  readingProgress: number;
  readingTimeSec: number;
  finishedAt: string;
  updateTime: number;
  bookType: number;
  format: string;
  syncedAt: string;
  localBookId?: string;
  localHighlightCount?: number;
}

export interface WeReadShelfGroupRecord {
  name: string;
  bookIds: string[];
  sortOrder: number;
  updatedAt: string;
}

export interface WeReadShelfSnapshot {
  books: WeReadShelfBookRecord[];
  groups: WeReadShelfGroupRecord[];
  syncedAt: string;
}

export type WeReadSyncStatus = "new" | "updated" | "synced";

export interface WeReadNotebookBook {
  bookId: string;
  title: string;
  author: string;
  coverUrl: string;
  publisher: string;
  isbn: string;
  intro: string;
  publishedYear: string;
  category?: string;
  noteCount: number;
  reviewCount: number;
  bookmarkCount: number;
  sortTime: number;
  bookType?: number;
  syncStatus?: WeReadSyncStatus;
  localBookId?: string;
  localHighlightCount?: number;
}

export interface WeReadSyncProgressEvent {
  phase: "fetching" | "obsidian" | "done";
  completed: number;
  total: number;
  currentTitle: string;
}

export interface WeReadSyncOutcome {
  booksSynced: number;
  importedCount: number;
  deduplicatedCount: number;
  updatedCount?: number;
  failedBooks?: Array<{
    bookId: string;
    title: string;
    reason: string;
  }>;
  warnings?: string[];
  obsidianSummary?: ObsidianBatchExportOutcome;
  details: Array<{
    bookId: string;
    localBookId: string;
    title: string;
    importedCount: number;
    deduplicatedCount: number;
    updatedCount?: number;
    fetchedCount?: number;
    warning?: string;
  }>;
}

export interface RecallHighlightItem extends HighlightRecord {
  bookTitle: string;
  bookAuthor: string;
  daysAgo: number;
}

export interface ReadingStatsSummary {
  monthKey: string;
  totalBooks: number;
  totalHighlights: number;
  totalDrafts: number;
  monthBooksCount: number;
  monthHighlightsCount: number;
  monthBooks: Array<{ id: string; title: string; author: string; highlightCount: number }>;
  featuredQuotes: Array<{ quote: string; note: string; bookTitle: string; bookAuthor: string }>;
  suggestedKeywords: string[];
}

export interface BookGuideRequest {
  title: string;
  author?: string;
  publisher?: string;
  publishedYear?: string;
  isbn?: string;
  description?: string;
  filePath?: string;
  bookId?: string;
  forceRefresh?: boolean;
}

export interface BookGuideSectionItem {
  title: string;
  detail: string;
}

export type BookGuideSource = "epub" | "online-meta" | "llm" | "local-notes" | "existing";

export interface BookGuideContent {
  cacheKey: string;
  tagline: string;
  themes: string[];
  synopsis: string[];
  highlights: BookGuideSectionItem[];
  whyRead: string[];
  toc: string[];
  excerpt?: {
    heading: string;
    paragraphs: string[];
    source: "epub" | "highlight" | "guide";
  };
  enrichedMeta?: {
    author?: string;
    publisher?: string;
    publishedYear?: string;
    isbn?: string;
    officialBlurb?: string;
  };
  userQuotes?: Array<{ quote: string; chapter?: string }>;
  sources: BookGuideSource[];
  generatedAt: string;
  cached: boolean;
}
