import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  BookRecord,
  BrowserTabSummary,
  DownloadedBookFile,
  DraftRecord,
  NotebookItemKind,
  NotebookRecord,
  RecallHighlightItem,
} from "../../types/desktop";
import { IconBookOpen, IconClose, IconPlus, IconRefresh, IconSearch } from "../Icons";
import { NotebookView } from "../NotebookView";
import { BookRailShelf, type RailBookItem } from "../ui/book-rail-shelf";

interface StudyBookshelf3DProps {
  theme: "light" | "dark";
  books: BookRecord[];
  downloadFiles: DownloadedBookFile[];
  drafts: DraftRecord[];
  notebooks: NotebookRecord[];
  activeBrowserTab: BrowserTabSummary | null;
  onClose?(): void;
  onReadLocalBook(file: DownloadedBookFile): void;
  onOpenNotesBook(bookId: string): void;
  onAskBook(title: string, author?: string): void;
  onOpenNotebook(notebookId: string): void;
  onCreateNotebook(input: { name: string; icon?: string; description?: string }): Promise<boolean>;
  onAddNotebookItem(
    notebookId: string,
    item: { itemKind: NotebookItemKind; itemRef: string; title: string; meta?: string },
  ): Promise<void>;
  onRemoveNotebookItem(notebookId: string, itemId: string): Promise<void>;
  onDeleteNotebook(notebookId: string): Promise<void>;
  onOpenDraftById(draftId: string): void;
  onOpenWebUrl(url: string): void;
  onAskNotebook(notebook: NotebookRecord): void;
  onOpenDiscover(): void;
  onOpenBrowser(): void;
  onOpenAi(): void;
}

interface ShelfBookRecord {
  key: string;
  title: string;
  author: string;
  description: string;
  tag: string;
  details: string[];
  kind: "local" | "notes";
  file?: DownloadedBookFile;
  book?: BookRecord;
  paletteIndex: number;
}

const SPINE_PALETTES = [
  { bg: "linear-gradient(180deg, #4b749f 0%, #36597e 100%)", ink: "#f7fbff", band: "rgba(255,255,255,0.28)" },
  { bg: "linear-gradient(180deg, #c97d5d 0%, #a86246 100%)", ink: "#fff9f4", band: "rgba(255,244,230,0.32)" },
  { bg: "linear-gradient(180deg, #6e927c 0%, #527360 100%)", ink: "#f6fcf8", band: "rgba(255,255,255,0.26)" },
  { bg: "linear-gradient(180deg, #d7b67c 0%, #b99456 100%)", ink: "#352613", band: "rgba(53,38,19,0.2)" },
  { bg: "linear-gradient(180deg, #65748f 0%, #48566e 100%)", ink: "#f4f7fc", band: "rgba(255,255,255,0.25)" },
  { bg: "linear-gradient(180deg, #a66c7a 0%, #86505e 100%)", ink: "#fff6f8", band: "rgba(255,255,255,0.26)" },
  { bg: "linear-gradient(180deg, #e9e2d5 0%, #d9cfc0 100%)", ink: "#3d3328", band: "rgba(92,74,56,0.24)" },
  { bg: "linear-gradient(180deg, #4f868e 0%, #3a6970 100%)", ink: "#f2fbfc", band: "rgba(255,255,255,0.26)" },
] as const;

const FOLDER_TINTS = ["#60a5fa", "#34d399", "#a78bfa", "#f59e0b", "#38bdf8"] as const;
const FOLDER_MARKS = ["✦", "❖", "◎", "§", "✧"] as const;
const MAX_BOOKS_PER_TIER = 10;

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function cleanLocalTitle(fileName: string): string {
  return fileName.replace(/\.(epub|pdf|mobi|azw3|txt)$/i, "").trim();
}

/** Trim trailing author/edition parentheticals so narrow vertical hardcover spines read cleanly. */
function cleanSpineTitle(title: string): string {
  const stripped = title.replace(/\s*[（(【\[][^）)】\]]*[）)】\]]?\s*$/g, "").trim();
  return stripped.length >= 2 ? stripped : title;
}

/**
 * Distribute books smoothly into balanced multi-tier oak shelves (no awkward 1-book orphan shelf):
 * - <= 8 books: 1 shelf
 * - 9..20 books: 2 balanced shelves (e.g. 13 -> 7 + 6)
 * - > 20 books: Math.ceil(n / 10) balanced shelves
 */
function partitionIntoShelves<T>(list: T[]): T[][] {
  const n = list.length;
  if (n === 0) return [];
  const tierCount = n <= 8 ? 1 : n <= 20 ? 2 : Math.ceil(n / MAX_BOOKS_PER_TIER);
  const perTier = Math.ceil(n / tierCount);
  const shelves: T[][] = [];
  for (let i = 0; i < n; i += perTier) {
    shelves.push(list.slice(i, i + perTier));
  }
  return shelves;
}

/**
 * Multi-tier Nordic white-oak bookcase driven by real user data:
 * - Upper stacked oak tiers: every tier is an independent 60fps spring-collision BookRailShelf
 *   with smooth vertical scrolling inside the cabinet when your library grows to dozens of books.
 * - Bottom oak tier: translucent 3D frosted Topic Space folders + real random reading highlight stand.
 */
export const StudyBookshelf3D: React.FC<StudyBookshelf3DProps> = ({
  theme,
  books,
  downloadFiles,
  drafts,
  notebooks,
  activeBrowserTab,
  onClose,
  onReadLocalBook,
  onOpenNotesBook,
  onAskBook,
  onOpenNotebook,
  onCreateNotebook,
  onAddNotebookItem,
  onRemoveNotebookItem,
  onDeleteNotebook,
  onOpenDraftById,
  onOpenWebUrl,
  onAskNotebook,
  onOpenDiscover,
}) => {
  const [covers, setCovers] = useState<Record<string, string>>({});
  const [activeRailBook, setActiveRailBook] = useState<RailBookItem | null>(null);
  const [recallQuote, setRecallQuote] = useState<RecallHighlightItem | null>(null);
  const [loadingRecall, setLoadingRecall] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [activeFolioId, setActiveFolioId] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderDesc, setNewFolderDesc] = useState("");
  const [newFolderIcon, setNewFolderIcon] = useState<string>(FOLDER_MARKS[0]);
  const [submittingFolder, setSubmittingFolder] = useState(false);
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null);
  const foldersRowRef = useRef<HTMLDivElement | null>(null);
  const prevNotebookIdsRef = useRef<Set<string>>(new Set(notebooks.map((n) => n.id)));

  const activeFolio = useMemo(
    () => (activeFolioId ? notebooks.find((n) => n.id === activeFolioId) ?? null : null),
    [activeFolioId, notebooks],
  );

  const closeCreateFolderModal = () => {
    if (submittingFolder) return;
    setCreatingFolder(false);
    setNewFolderName("");
    setNewFolderDesc("");
    setNewFolderIcon(FOLDER_MARKS[0]);
  };

  // Intercept Escape in capture phase so closing an inner Folio modal never closes the whole bookcase.
  useEffect(() => {
    if (!creatingFolder && !activeFolioId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (creatingFolder) {
          if (!submittingFolder) {
            setCreatingFolder(false);
            setNewFolderName("");
            setNewFolderDesc("");
            setNewFolderIcon(FOLDER_MARKS[0]);
          }
        } else if (activeFolioId) {
          setActiveFolioId(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [creatingFolder, submittingFolder, activeFolioId]);

  // Detect newly created folder appearing on the shelf to play a gentle pop-in and reveal it in view.
  useEffect(() => {
    const prev = prevNotebookIdsRef.current;
    const added = notebooks.find((n) => !prev.has(n.id));
    prevNotebookIdsRef.current = new Set(notebooks.map((n) => n.id));
    if (!added) return;
    setJustCreatedId(added.id);
    requestAnimationFrame(() => {
      const row = foldersRowRef.current;
      if (row) row.scrollTo({ left: row.scrollWidth, behavior: "smooth" });
    });
    const timer = window.setTimeout(() => setJustCreatedId(null), 1100);
    return () => window.clearTimeout(timer);
  }, [notebooks]);

  const submitNewFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean || submittingFolder) return;
    setSubmittingFolder(true);
    try {
      const ok = await onCreateNotebook({
        name: clean,
        icon: newFolderIcon,
        description: newFolderDesc.trim() || undefined,
      });
      if (ok) {
        setNewFolderName("");
        setNewFolderDesc("");
        setNewFolderIcon(FOLDER_MARKS[0]);
        setCreatingFolder(false);
      }
    } finally {
      setSubmittingFolder(false);
    }
  };

  // Merge local EPUBs + reading notes books into real shelf records (matching base titles so
  // downloaded EPUBs carry over their highlightCount & BookRecord instead of hiding notes).
  const allShelfBooks = useMemo<ShelfBookRecord[]>(() => {
    const baseKey = (raw: string) =>
      raw
        .replace(/[（(][^（）()]*[）)]/g, " ")
        .replace(/[【\[][^【\]\[]*[】\]]/g, " ")
        .replace(/[《》「」『』·\-—:：\s]+/g, "")
        .toLowerCase();

    const matchedRecordIds = new Set<string>();
    const findMatchingRecord = (title: string): BookRecord | undefined => {
      const exact = title.trim().toLowerCase();
      const base = baseKey(title);
      return books.find((b) => {
        if (matchedRecordIds.has(b.id)) return false;
        const bt = b.title.trim().toLowerCase();
        if (bt === exact) return true;
        const bb = baseKey(b.title);
        return base.length >= 2 && bb.length >= 2 && bb === base;
      });
    };

    const items: ShelfBookRecord[] = [];
    const seen = new Set<string>();

    for (const file of downloadFiles) {
      const title = cleanLocalTitle(file.fileName);
      const norm = title.toLowerCase();
      if (!title || seen.has(norm)) continue;
      seen.add(norm);
      const matched = findMatchingRecord(title);
      if (matched) matchedRecordIds.add(matched.id);
      const h = hashString(file.filePath);
      const sizeMb = (file.sizeBytes / (1024 * 1024)).toFixed(1);
      items.push({
        key: `local:${file.filePath}`,
        title: matched?.title || title,
        author: matched?.author || "本地电子书",
        description:
          matched?.description?.trim() ||
          (matched && matched.highlightCount > 0
            ? `已下载到本地书库，并关联了 ${matched.highlightCount} 条阅读划线与笔记。`
            : "已下载到本地书库的电子书，点击下方按钮可直接在点点本地阅读器中沉浸精读并划线记笔记。"),
        tag: matched && matched.highlightCount > 0 ? `${matched.highlightCount} 划线` : file.format.toUpperCase(),
        details: [
          file.format.toUpperCase(),
          `${sizeMb} MB`,
          ...(matched && matched.highlightCount > 0 ? [`${matched.highlightCount} 条划线`] : ["离线可读"]),
        ],
        kind: "local",
        file,
        ...(matched ? { book: matched } : {}),
        paletteIndex: h % SPINE_PALETTES.length,
      });
    }

    for (const book of books) {
      if (matchedRecordIds.has(book.id)) continue;
      const norm = book.title.trim().toLowerCase();
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      const h = hashString(book.id);
      const details = [
        book.highlightCount > 0 ? `${book.highlightCount} 条划线` : "阅读笔记",
        book.publisher || null,
        book.publishedYear || null,
        ...book.tags.slice(0, 2),
      ].filter((v): v is string => Boolean(v));
      items.push({
        key: `book:${book.id}`,
        title: book.title,
        author: book.author || "阅读笔记书目",
        description:
          book.description?.trim() ||
          `已收录 ${book.highlightCount} 条阅读划线与笔记，可打开书目回顾重点或和问点点做跨书碰撞。`,
        tag: book.highlightCount > 0 ? `${book.highlightCount} 划线` : "笔记",
        details,
        kind: "notes",
        book,
        paletteIndex: h % SPINE_PALETTES.length,
      });
    }

    return items;
  }, [books, downloadFiles]);

  const booksByKey = useMemo(() => new Map(allShelfBooks.map((b) => [b.key, b])), [allShelfBooks]);

  // Asynchronously resolve real covers across all displayed bookcase tiers.
  const coverLoadKey = useMemo(() => allShelfBooks.map((b) => b.key).join("|"), [allShelfBooks]);
  useEffect(() => {
    if (allShelfBooks.length === 0) return;
    let active = true;
    const load = async () => {
      const updates: Record<string, string> = {};
      await Promise.all(
        allShelfBooks.map(async (item) => {
          if (item.kind === "local" && item.file) {
            const dataUrl = await window.diandian.router
              .getDownloadedBookCover(item.file.filePath)
              .catch(() => null);
            if (dataUrl) updates[item.key] = dataUrl;
          } else if (item.kind === "notes" && item.book) {
            const remote = /^https?:\/\//i.test(item.book.coverUrl) ? item.book.coverUrl : "";
            const cached = await window.diandian.library.getBookCover(item.book.id).catch(() => null);
            const resolved = cached || remote;
            if (resolved) updates[item.key] = resolved;
          }
        }),
      );
      if (active && Object.keys(updates).length > 0) {
        setCovers((prev) => ({ ...prev, ...updates }));
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [coverLoadKey, allShelfBooks]);

  const shelfTiers = useMemo<RailBookItem[][]>(() => {
    const railItems: RailBookItem[] = allShelfBooks.map((item) => {
      const palette = SPINE_PALETTES[item.paletteIndex] ?? SPINE_PALETTES[0];
      return {
        id: item.key,
        title: item.title,
        spineTitle: cleanSpineTitle(item.title),
        author: item.author,
        description: item.description,
        coverImage: covers[item.key],
        spineBg: palette.bg,
        spineInk: palette.ink,
        bandColor: palette.band,
        tag: item.tag,
        details: item.details,
        primaryActionLabel: item.kind === "local" ? "立即阅读电子书" : "打开阅读笔记",
      };
    });
    return partitionIntoShelves(railItems);
  }, [allShelfBooks, covers]);

  const fetchRecall = async (excludeId?: string) => {
    setLoadingRecall(true);
    try {
      const next = await window.diandian.library.randomRecall(excludeId);
      setRecallQuote(next);
    } catch {
      // Non-fatal
    } finally {
      setLoadingRecall(false);
    }
  };

  useEffect(() => {
    void fetchRecall();
  }, [books.length]);

  const handleRailPrimaryAction = (railItem: RailBookItem) => {
    const rec = booksByKey.get(railItem.id);
    if (!rec) return;
    if (rec.kind === "local" && rec.file) {
      onReadLocalBook(rec.file);
    } else if (rec.book) {
      onOpenNotesBook(rec.book.id);
    }
  };

  const handleRailAskBook = (railItem: RailBookItem) => {
    onAskBook(railItem.title, railItem.author);
  };

  const tierMaxHeight = shelfTiers.length >= 2 ? 166 : 210;

  return (
    <section className="study-bookshelf-col" aria-label="我的多层白橡木书柜">
      <div className="oak-bookcase">
        <div className="oak-case-inner">
          {/* Unified Top Oak Bookcase Header Bar (lives cleanly inside the cabinet frame) */}
          <div className="oak-case-header">
            <div className="oak-rail-bar-left">
              <span className="oak-rail-heading">
                我的书柜 · {allShelfBooks.length} 本
              </span>
              <span className="oak-rail-live-title">
                {activeRailBook ? (
                  <>
                    <strong>《{activeRailBook.title}》</strong>
                    {activeRailBook.author ? ` · ${activeRailBook.author}` : ""}
                  </>
                ) : (
                  "划过书脊翻看封面，按住推挤，点击抽出精读"
                )}
              </span>
            </div>
            <div className="oak-rail-bar-actions">
              <button type="button" className="oak-rail-add-btn" onClick={onOpenDiscover}>
                <IconSearch size={11} />
                <span>找新书</span>
              </button>
              {onClose && (
                <button
                  type="button"
                  className="oak-case-close-btn"
                  onClick={onClose}
                  title="回到书房 (Esc)"
                  aria-label="回到书房"
                >
                  <IconClose size={12} />
                  <span>回到书房</span>
                </button>
              )}
            </div>
          </div>

          {/* Vertically Scrollable Multi-Tier Oak Shelves */}
          <div className="oak-case-scroll">
            {shelfTiers.length > 0 ? (
              shelfTiers.map((tierItems, tierIdx) => (
                <div key={`tier-${tierIdx}`} className="oak-shelf-tier is-book-row">
                  <span className="oak-tier-tag" aria-hidden="true">
                    0{tierIdx + 1}
                  </span>
                  <div className="oak-rail-stage-wrap">
                    <BookRailShelf
                      items={tierItems}
                      maxHeight={tierMaxHeight}
                      onActiveChange={setActiveRailBook}
                      onPrimaryAction={handleRailPrimaryAction}
                      onAskBook={handleRailAskBook}
                    />
                  </div>
                  <div className="oak-plank" aria-hidden="true">
                    <div className="oak-plank-surface" />
                    <div className="oak-plank-lip" />
                    <div className="oak-plank-shadow" />
                  </div>
                </div>
              ))
            ) : (
              <div className="oak-shelf-tier is-book-row">
                <div className="oak-rail-empty-wrap">
                  <button type="button" className="oak-empty-book-slot" onClick={onOpenDiscover}>
                    <IconSearch size={16} />
                    <span>书柜还空着，去搜第一本喜欢的书</span>
                  </button>
                </div>
                <div className="oak-plank" aria-hidden="true">
                  <div className="oak-plank-surface" />
                  <div className="oak-plank-lip" />
                  <div className="oak-plank-shadow" />
                </div>
              </div>
            )}

            {/* Bottom Oak Shelf: Translucent 3D Frosted Topic Folders + Today's Reading Quote Stand */}
            <div className="oak-shelf-tier is-lower">
              <div className="oak-shelf-lower-row">
                <div className="oak-folders-group" ref={foldersRowRef}>
                  {notebooks.map((nb, idx) => {
                    const tint = FOLDER_TINTS[idx % FOLDER_TINTS.length] ?? FOLDER_TINTS[0];
                    const descSuffix = nb.description?.trim() ? `\n${nb.description.trim()}` : "";
                    return (
                      <button
                        key={nb.id}
                        type="button"
                        className={`study-mini-folder ${justCreatedId === nb.id ? "is-just-created" : ""}`}
                        style={{ "--folder-tint": tint } as React.CSSProperties}
                        onClick={() => setActiveFolioId(nb.id)}
                        title={`翻开主题档案袋「${nb.name}」（${nb.items.length} 项素材）${descSuffix}`}
                      >
                        <span className="study-mini-folder-paper" aria-hidden="true" />
                        <span className="study-mini-folder-front">
                          <span className="study-mini-folder-clip" aria-hidden="true" />
                          <span className="study-mini-folder-tag">
                            {nb.icon && nb.icon !== "✦" ? `${nb.icon} FOLIO` : "FOLIO"}
                          </span>
                          <span className="study-mini-folder-name">{nb.name}</span>
                          <span className="study-mini-folder-count">{nb.items.length} 项</span>
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className="study-mini-folder is-new"
                    onClick={() => setCreatingFolder(true)}
                    title="新建一个 3D 磨砂主题档案袋"
                  >
                    <IconPlus size={15} />
                    <span>新建档案袋</span>
                  </button>
                </div>

                <div className="study-quote-stand">
                  <div className="study-quote-card">
                    <div className="study-quote-head">
                      <span className="study-quote-kicker">
                        <IconBookOpen size={11} />
                        <span>今日书摘</span>
                      </span>
                      <button
                        type="button"
                        className="study-quote-refresh"
                        onClick={() => void fetchRecall(recallQuote?.id)}
                        disabled={loadingRecall}
                        title="换一条随机书摘"
                      >
                        <IconRefresh size={11} />
                      </button>
                    </div>
                    {recallQuote ? (
                      <>
                        <p
                          className="study-quote-text"
                          onClick={() => onOpenNotesBook(recallQuote.bookId)}
                          title="点击查看原书笔记"
                        >
                          「{recallQuote.quote}」
                        </p>
                        <div className="study-quote-meta">—— 《{recallQuote.bookTitle}》</div>
                      </>
                    ) : (
                      <>
                        <p className="study-quote-text">
                          「在安静的书房里，把每一段触动你的文字留下来，和自己慢慢对话。」
                        </p>
                        <div className="study-quote-meta">—— 点点读书</div>
                      </>
                    )}
                  </div>
                  <div className="study-quote-oak-base" aria-hidden="true" />
                </div>
              </div>

              <div className="oak-plank" aria-hidden="true">
                <div className="oak-plank-surface" />
                <div className="oak-plank-lip" />
                <div className="oak-plank-shadow" />
              </div>
            </div>
          </div>
        </div>

        {/* In-Bookcase Modal Dialog for Creating a New Topic Folio (no navigation jump) */}
        {creatingFolder && (
          <div
            className="folio-create-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="folio-create-title"
            onClick={(e) => {
              e.stopPropagation();
              closeCreateFolderModal();
            }}
          >
            <form
              className="folio-create-dialog"
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void submitNewFolder(e)}
            >
              <div className="folio-create-head">
                <div>
                  <h3 id="folio-create-title" className="folio-create-title">
                    新建主题档案袋
                  </h3>
                  <p className="folio-create-sub">直接安放在书柜下层，随时收纳同主题书籍、划线与灵感</p>
                </div>
                <button
                  type="button"
                  className="folio-create-close"
                  onClick={closeCreateFolderModal}
                  disabled={submittingFolder}
                  aria-label="关闭弹窗"
                >
                  <IconClose size={14} />
                </button>
              </div>

              <div className="folio-create-body">
                <div className="folio-create-preview-stage" aria-hidden="true">
                  <div
                    className="study-mini-folder is-preview"
                    style={
                      {
                        "--folder-tint":
                          FOLDER_TINTS[notebooks.length % FOLDER_TINTS.length] ?? FOLDER_TINTS[0],
                      } as React.CSSProperties
                    }
                  >
                    <span className="study-mini-folder-paper" />
                    <span className="study-mini-folder-front">
                      <span className="study-mini-folder-clip" />
                      <span className="study-mini-folder-tag">
                        {newFolderIcon && newFolderIcon !== "✦" ? `${newFolderIcon} FOLIO` : "FOLIO"}
                      </span>
                      <span className="study-mini-folder-name">
                        {newFolderName.trim() || "未命名主题"}
                      </span>
                      <span className="study-mini-folder-count">0 项</span>
                    </span>
                  </div>
                </div>

                <div className="folio-create-fields">
                  <label className="folio-create-field">
                    <span className="folio-create-label">档案袋名称</span>
                    <input
                      autoFocus
                      className="folio-create-input"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="如：心理学精读、写作灵感、历史书单…"
                      maxLength={28}
                      disabled={submittingFolder}
                    />
                  </label>

                  <label className="folio-create-field">
                    <span className="folio-create-label">简介（可选）</span>
                    <input
                      className="folio-create-input"
                      value={newFolderDesc}
                      onChange={(e) => setNewFolderDesc(e.target.value)}
                      placeholder="一句话说明想归档哪类内容…"
                      maxLength={80}
                      disabled={submittingFolder}
                    />
                  </label>

                  <div className="folio-create-field">
                    <span className="folio-create-label">角标符号</span>
                    <div className="folio-create-marks" role="radiogroup" aria-label="选择档案袋角标符号">
                      {FOLDER_MARKS.map((mark) => (
                        <button
                          key={mark}
                          type="button"
                          className={`folio-mark-chip ${newFolderIcon === mark ? "is-active" : ""}`}
                          aria-pressed={newFolderIcon === mark}
                          onClick={() => setNewFolderIcon(mark)}
                          disabled={submittingFolder}
                        >
                          {mark}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="folio-create-footer">
                <button
                  type="button"
                  className="folio-btn-cancel"
                  onClick={closeCreateFolderModal}
                  disabled={submittingFolder}
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="folio-btn-submit"
                  disabled={!newFolderName.trim() || submittingFolder}
                >
                  {submittingFolder ? "创建中…" : "放到书架上"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* In-Bookcase Folio Detail Modal (inspect & manage folder items without leaving the bookcase) */}
        {activeFolio && (
          <div
            className="folio-detail-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={`主题档案袋：${activeFolio.name}`}
            onClick={(e) => {
              e.stopPropagation();
              setActiveFolioId(null);
            }}
          >
            <div className="folio-detail-dialog" onClick={(e) => e.stopPropagation()}>
              <NotebookView
                notebook={activeFolio}
                books={books}
                drafts={drafts}
                activeBrowserTab={activeBrowserTab}
                theme={theme}
                embedded
                onClose={() => setActiveFolioId(null)}
                onOpenInWorkspace={() => {
                  const targetId = activeFolio.id;
                  setActiveFolioId(null);
                  onOpenNotebook(targetId);
                }}
                onAddItem={onAddNotebookItem}
                onRemoveItem={onRemoveNotebookItem}
                onDeleteNotebook={async (id) => {
                  setActiveFolioId(null);
                  await onDeleteNotebook(id);
                }}
                onOpenBook={(bookId) => {
                  setActiveFolioId(null);
                  onOpenNotesBook(bookId);
                }}
                onOpenDraft={(draftId) => {
                  setActiveFolioId(null);
                  onOpenDraftById(draftId);
                }}
                onOpenWebUrl={(url) => {
                  setActiveFolioId(null);
                  onOpenWebUrl(url);
                }}
                onAskNotebook={(nb) => {
                  setActiveFolioId(null);
                  onAskNotebook(nb);
                }}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
