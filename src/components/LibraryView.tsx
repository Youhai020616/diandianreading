import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  BookRecord,
  HighlightRecord,
  HighlightSortOrder,
} from "../types/desktop";
import { ObsidianExportAction } from "./ObsidianExportAction";
import { LibraryBookCover } from "./LibraryBookCover";
import { ActionMenu } from "./ActionMenu";
import { ListPicker } from "./ListPicker";
import { ReadingPosterModal } from "./ReadingPosterModal";
import { ImportNotesModal } from "./library/ImportNotesModal";
import { MetadataLookupModal } from "./library/MetadataLookupModal";
import { NewBookModal } from "./library/NewBookModal";
import { WeReadSyncModal } from "./library/WeReadSyncModal";
import {
  IconBookOpen,
  IconCard,
  IconEye,
  IconMoreHorizontal,
  IconPenLine,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSparkles,
  IconTrash,
  IconUpload,
  IconWand,
} from "./Icons";

const SOURCE_LABELS: Record<string, string> = {
  weread: "微信读书",
  kindle: "Kindle",
  local: "本地阅读",
  zlib: "Z-Library",
  manual: "手动记录",
};

const WEREAD_COLOR_META: Record<number, { label: string; color: string }> = {
  1: { label: "红色", color: "#e05252" },
  2: { label: "紫色", color: "#9065e8" },
  3: { label: "蓝色", color: "#3b82f6" },
  4: { label: "绿色", color: "#22a06b" },
  5: { label: "黄色", color: "#eab308" },
};

function formatReadingTimeShort(seconds?: number): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${Math.max(1, mins)} 分钟`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
}

interface LibraryViewProps {
  onOpenOriginal: (highlightId: string) => void;
  onOpenHighlightInBrowser?: (highlightId: string) => Promise<void> | void;
  onOpenBookInBrowser?: (bookId: string) => Promise<void> | void;
  refreshSignal: number;
  selectedBookId?: string | null;
  onSelectBookId?: (bookId: string | null) => void;
  viewMode?: "shelf" | "collision";
  onViewModeChange?: (mode: "shelf" | "collision") => void;
  onDataChanged?: () => void;
  onModalToggle: (open: boolean) => void;
  onSendToChat: (prompt: string, options?: { standalone?: boolean }) => void;
  onSendToDraft: (payload: { quote: string; comment: string; bookTitle: string; author: string }) => void;
  onNotify: (msg: string, tone?: "info" | "success" | "error") => void;
  /** One-shot command from the native app menu (文件 → 新建书目 / 导入笔记). */
  menuCommand?: { kind: "new-book" | "import-notes"; nonce: number } | null;
  onMenuCommandHandled?: () => void;
}

type GlobalSearchFilter = "all" | "with-note" | "weread" | "local";

export const LibraryView: React.FC<LibraryViewProps> = ({
  onOpenOriginal,
  onOpenHighlightInBrowser,
  onOpenBookInBrowser,
  refreshSignal,
  selectedBookId: controlledBookId,
  onSelectBookId,
  viewMode: controlledViewMode,
  onViewModeChange,
  onDataChanged,
  onModalToggle,
  onSendToChat,
  onSendToDraft,
  onNotify,
  menuCommand,
  onMenuCommandHandled,
}) => {
  const [internalViewMode, setInternalViewMode] = useState<"shelf" | "collision">("shelf");
  const viewMode = controlledViewMode ?? internalViewMode;
  const setViewMode = (mode: "shelf" | "collision") => {
    onViewModeChange?.(mode);
    setInternalViewMode(mode);
  };

  const [books, setBooks] = useState<BookRecord[]>([]);
  const [internalSelectedBookId, setInternalSelectedBookId] = useState<string | null>(null);
  const selectedBookId = controlledBookId !== undefined ? controlledBookId : internalSelectedBookId;
  const activeBookId = useRef(selectedBookId);
  useEffect(() => { activeBookId.current = selectedBookId; }, [selectedBookId]);
  const setSelectedBookId = useCallback(
    (next: string | null) => {
      activeBookId.current = next;
      setInternalSelectedBookId(next);
      onSelectBookId?.(next);
    },
    [onSelectBookId],
  );
  const [highlights, setHighlights] = useState<HighlightRecord[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [locatingHighlightId, setLocatingHighlightId] = useState<string | null>(null);

  // Global highlight search (replaces legacy collision wall)
  const [themeQuery, setThemeQuery] = useState("");
  const [searchFilter, setSearchFilter] = useState<GlobalSearchFilter>("all");
  const [visibleSearchCount, setVisibleSearchCount] = useState(40);
  const [collisionHits, setCollisionHits] = useState<
    Array<HighlightRecord & { bookTitle: string; bookAuthor: string }>
  >([]);
  const [collisionLoading, setCollisionLoading] = useState(false);
  const searchSeqRef = useRef(0);
  const [bookHighlightQuery, setBookHighlightQuery] = useState("");
  const [bookSortOrder, setBookSortOrder] = useState<HighlightSortOrder>("book");
  const [bookFilter, setBookFilter] = useState<string>("all");
  const [syncingAllObsidian, setSyncingAllObsidian] = useState(false);
  useEffect(() => {
    setBookHighlightQuery("");
    setBookFilter("all");
  }, [selectedBookId]);
  useEffect(() => setVisibleSearchCount(40), [themeQuery, searchFilter]);

  // Add highlight inline
  const [newQuote, setNewQuote] = useState("");
  const [newNote, setNewNote] = useState("");
  const [newChapter, setNewChapter] = useState("");
  const [showAddHighlight, setShowAddHighlight] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  useEffect(() => setDescriptionExpanded(false), [selectedBookId]);

  // Inline note edit
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState("");

  // Modals (their form state lives in src/components/library/*)
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [newBookModalOpen, setNewBookModalOpen] = useState(false);
  const [metaModalOpen, setMetaModalOpen] = useState(false);
  const [wereadModalOpen, setWeReadModalOpen] = useState(false);

  // Monthly reading poster modal
  const [posterModalOpen, setPosterModalOpen] = useState(false);

  useEffect(() => {
    if (!menuCommand) return;
    if (menuCommand.kind === "new-book") setNewBookModalOpen(true);
    else setImportModalOpen(true);
    onMenuCommandHandled?.();
  }, [menuCommand, onMenuCommandHandled]);

  const anyModalOpen = importModalOpen || newBookModalOpen || metaModalOpen || wereadModalOpen || posterModalOpen;
  useEffect(() => {
    onModalToggle(anyModalOpen);
    return () => {
      if (anyModalOpen) onModalToggle(false);
    };
  }, [anyModalOpen, onModalToggle]);

  const listRequest = useRef(0);
  const loadBooks = useCallback(
    async () => {
      const request = ++listRequest.current;
      const list = await window.diandian.library.listBooks();
      if (request !== listRequest.current) return;
      setBooks(list);
      if (!list.some(book => book.id === activeBookId.current)) {
        setSelectedBookId(list[0]?.id ?? null);
      }
    },
    [setSelectedBookId],
  );

  const loadHighlights = useCallback(async (bookId: string | null, sort: HighlightSortOrder = bookSortOrder) => {
    if (!bookId) {
      setHighlights([]);
      return;
    }
    const list = await window.diandian.library.listHighlights(bookId, "", sort);
    setHighlights(list);
  }, [bookSortOrder]);

  useEffect(() => {
    void loadBooks();
  }, [loadBooks, refreshSignal]);

  useEffect(() => {
    void loadHighlights(selectedBookId, bookSortOrder);
  }, [selectedBookId, bookSortOrder, loadHighlights, refreshSignal]);

  const runCollisionSearch = useCallback(async (q: string) => {
    const seq = ++searchSeqRef.current;
    setCollisionLoading(true);
    try {
      const rows = await window.diandian.library.searchHighlights(q.trim(), 2000);
      if (seq === searchSeqRef.current) {
        setCollisionHits(rows);
      }
    } finally {
      if (seq === searchSeqRef.current) {
        setCollisionLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (viewMode === "collision") {
      void runCollisionSearch(themeQuery);
    }
  }, [viewMode, themeQuery, runCollisionSearch, refreshSignal]);

  const filteredSearchHits = useMemo(() => {
    if (searchFilter === "all") return collisionHits;
    if (searchFilter === "with-note") return collisionHits.filter((item) => Boolean(item.note.trim()));
    if (searchFilter === "weread") return collisionHits.filter((item) => item.source === "weread");
    return collisionHits.filter((item) => item.source !== "weread");
  }, [collisionHits, searchFilter]);

  const groupedCollision = useMemo(() => {
    const map = new Map<
      string,
      { bookId: string; bookTitle: string; bookAuthor: string; items: Array<HighlightRecord & { bookTitle: string; bookAuthor: string }> }
    >();
    for (const item of filteredSearchHits) {
      const existing = map.get(item.bookId);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.bookId, {
          bookId: item.bookId,
          bookTitle: item.bookTitle,
          bookAuthor: item.bookAuthor,
          items: [item],
        });
      }
    }
    return [...map.values()].sort((a, b) => b.items.length - a.items.length);
  }, [filteredSearchHits]);

  const availableBookColors = useMemo(() => {
    const found = new Set<number>();
    for (const h of highlights) {
      if (h.colorStyle !== undefined && WEREAD_COLOR_META[h.colorStyle]) {
        found.add(h.colorStyle);
      }
    }
    return [...found].sort((a, b) => a - b);
  }, [highlights]);

  const bookReviewCount = useMemo(
    () => highlights.filter((h) => h.entryKind === "review").length,
    [highlights],
  );

  const visibleHighlights = useMemo(() => {
    let list = highlights;
    if (bookFilter === "with-note") {
      list = list.filter((h) => Boolean(h.note.trim()));
    } else if (bookFilter === "review") {
      list = list.filter((h) => h.entryKind === "review");
    } else if (bookFilter.startsWith("color:")) {
      const targetColor = Number(bookFilter.slice(6));
      list = list.filter((h) => h.colorStyle === targetColor);
    }
    const q = bookHighlightQuery.trim().toLowerCase();
    if (!q) return list;
    const terms = q.split(/\s+/).filter(Boolean);
    return list.filter((h) => {
      const hay = `${h.chapter}\n${h.quote}\n${h.note}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [highlights, bookHighlightQuery, bookFilter]);

  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const selectedBook = books.find((b) => b.id === selectedBookId) ?? null;
  const selectedBookHasWebLocator = Boolean(selectedBook && /^https?:\/\//i.test(selectedBook.sourceLocator));

  const handleJumpHighlightToBrowser = async (highlightId: string) => {
    if (!onOpenHighlightInBrowser) return;
    setLocatingHighlightId(highlightId);
    try {
      await onOpenHighlightInBrowser(highlightId);
    } finally {
      setLocatingHighlightId((current) => (current === highlightId ? null : current));
    }
  };

  const handleBatchExportObsidian = async () => {
    setSyncingAllObsidian(true);
    try {
      const { vaultPath } = await window.diandian.obsidian.getVault();
      if (!vaultPath) {
        onNotify("请先在「连接与偏好 → 导出到 Obsidian」或单本书中连接 Obsidian 笔记库", "info");
        return;
      }
      const res = await window.diandian.obsidian.exportAllBooks();
      const parts = [
        `共 ${res.totalBooks} 本`,
        res.writtenCount ? `写入 ${res.writtenCount}` : "",
        res.mergedCount ? `无损合并 ${res.mergedCount}` : "",
        res.unchangedCount ? `未变化跳过 ${res.unchangedCount}` : "",
        res.conflictCount ? `冲突 ${res.conflictCount}` : "",
      ].filter(Boolean);
      onNotify(
        `Obsidian 批量同步完成：${parts.join("，")}`,
        res.errors.length > 0 || res.conflictCount > 0 ? "info" : "success",
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "批量同步到 Obsidian 失败", "error");
    } finally {
      setSyncingAllObsidian(false);
    }
  };

  const handleOpenWeReadSync = () => setWeReadModalOpen(true);

  /** After a modal added or changed books: refresh, tell the app, and focus the affected book. */
  const afterLibraryChange = async (focusBookId: string | undefined, message: string) => {
    await loadBooks();
    onDataChanged?.();
    if (focusBookId) setSelectedBookId(focusBookId);
    onNotify(message, "success");
  };

  const handleCaptureBrowser = async () => {
    setCapturing(true);
    try {
      const res = await window.diandian.library.captureFromBrowser({});
      await loadBooks();
      onDataChanged?.();
      setSelectedBookId(res.book.id);
      await loadHighlights(res.book.id);
      onNotify(
        res.deduplicated
          ? `这条划线已在《${res.book.title}》中，已自动去重`
          : `已采集到《${res.book.title}》（${res.usedSelection ? "选中段落" : "当前页正文"}）`,
        "success",
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "采集失败", "error");
    } finally {
      setCapturing(false);
    }
  };

  const openImport = () => setImportModalOpen(true);

  const handleAddHighlight = async () => {
    if (!selectedBook || !newQuote.trim()) return;
    try {
      const res = await window.diandian.library.addHighlight({
        bookId: selectedBook.id,
        chapter: newChapter.trim(),
        quote: newQuote.trim(),
        note: newNote.trim(),
        source: "manual",
      });
      setNewQuote("");
      setNewNote("");
      setNewChapter("");
      setShowAddHighlight(false);
      await loadBooks();
      onDataChanged?.();
      await loadHighlights(selectedBook.id);
      onNotify(res.deduplicated ? "已有相同划线，自动去重" : "已保存划线", "success");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "保存失败", "error");
    }
  };

  const handleSaveNote = async (id: string) => {
    try {
      await window.diandian.library.updateHighlightNote(id, editingNoteText);
      setEditingNoteId(null);
      await loadHighlights(selectedBookId);
      onNotify("想法已更新", "success");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "更新失败", "error");
    }
  };

  const handleOpenMetaLookup = () => {
    if (selectedBook) setMetaModalOpen(true);
  };

  const handleDeleteBook = async () => {
    if (!selectedBook) return;
    await window.diandian.library.deleteBook(selectedBook.id);
    setSelectedBookId(null);
    await loadBooks();
    onDataChanged?.();
    onNotify(`已删除《${selectedBook.title}》`, "info");
  };

  const handleGenerateCollisionReport = () => {
    if (groupedCollision.length === 0) return;
    const topicLabel = themeQuery.trim() || "我近期关注的核心主题";
    const snippet = groupedCollision
      .slice(0, 6)
      .map((g) => {
        const lines = g.items
          .slice(0, 4)
          .map((it) => `  - 「${it.quote.slice(0, 140)}」${it.note ? `（我的想法：${it.note}）` : ""}`)
          .join("\n");
        return `《${g.bookTitle}》${g.bookAuthor ? `（${g.bookAuthor}）` : ""}：\n${lines}`;
      })
      .join("\n\n");

    onSendToChat(
      `请围绕主题「${topicLabel}」，对我的阅读笔记里来自 ${groupedCollision.length} 本不同书籍的划线做一次深度「跨书观点碰撞分析」，严格遵守我的 STYLE.md 风格：\n1. 这些书之间有哪些**核心共识与互相印证**？\n2. 哪几本书的观点存在**明显分歧或适用边界张力**？\n3. 结合我写下的个人批注，提炼一个属于我自己的判断框架，并调用 draft_create_or_revise 存成一篇专题主题对照草稿（kind: "note"）。\n\n以下是命中的跨书划线：\n\n${snippet}`,
      // The prompt lists every matched highlight; the book selected earlier would only mislead the agent.
      { standalone: true },
    );
  };

  return (
    <div className="chat-view">
      <header className="view-header">
        <div className="view-header-left">
          <h1 className="view-title">阅读笔记</h1>
          {viewMode === "shelf" && books.length > 0 ? (
            <ListPicker
              label="全部书目"
              icon={<IconBookOpen size={13} />}
              searchPlaceholder="按书名、作者或标签查找…"
              activeId={selectedBookId}
              onSelect={setSelectedBookId}
              items={books.map((book) => ({
                id: book.id,
                title: book.title,
                meta: [book.author || "作者待补全", `${book.highlightCount} 条笔记`].join(" · "),
                keywords: [book.isbn, ...book.tags].join(" "),
              }))}
            />
          ) : (
            <span className="badge">{books.length} 个书目</span>
          )}
        </div>
        <div className="view-header-right">
          <ActionMenu
            label="添加笔记"
            icon={<IconPlus size={13} />}
            ariaLabel="添加笔记"
            triggerClassName="btn sm primary"
            items={[
              { key: "weread", label: "同步微信读书划线", icon: <IconRefresh size={14} />, onSelect: () => void handleOpenWeReadSync() },
              {
                key: "capture",
                label: capturing ? "正在采集右侧页面…" : "采集右侧页面的划线",
                icon: <IconEye size={14} />,
                disabled: capturing,
                onSelect: () => void handleCaptureBrowser(),
              },
              { key: "import", label: "导入 Kindle / 文本笔记", icon: <IconUpload size={14} />, onSelect: openImport },
              { key: "new-book", label: "手动新建书目", icon: <IconPlus size={14} />, onSelect: () => setNewBookModalOpen(true) },
            ]}
          />
        </div>
      </header>

      <div className="library-subbar">
        <div className="section-tabs">
          <button
            type="button"
            className={`section-tab ${viewMode === "shelf" ? "active" : ""}`}
            onClick={() => setViewMode("shelf")}
          >
            按书查看
          </button>
          <button
            type="button"
            className={`section-tab ${viewMode === "collision" ? "active" : ""}`}
            onClick={() => setViewMode("collision")}
          >
            全部划线检索
          </button>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {books.length > 0 && (
            <button
              type="button"
              className="btn sm ghost"
              disabled={syncingAllObsidian}
              onClick={() => void handleBatchExportObsidian()}
              title="将全部带笔记书目增量同步到已连接的 Obsidian 笔记库（自动保留手写内容）"
            >
              <IconRefresh size={13} />
              <span>{syncingAllObsidian ? "同步 Obsidian…" : "全部同步到 Obsidian"}</span>
            </button>
          )}
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => setPosterModalOpen(true)}
            title="生成本月跨源阅读月报海报"
          >
            <IconCard size={13} />
            <span>阅读月报</span>
          </button>
        </div>
      </div>

      {viewMode === "collision" ? (
        <div className="studio-scroll">
          <div className="surf-doc-container">
            <section className="surf-plain-section" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="search-row">
                <div className="search-box">
                  <IconSearch size={14} />
                  <input
                    className="input"
                    value={themeQuery}
                    onChange={(e) => setThemeQuery(e.target.value)}
                    placeholder={`在全部 ${books.length} 本书里搜划线、想法或章节（支持空格多词）…`}
                    autoFocus
                  />
                </div>
                {themeQuery && (
                  <button type="button" className="btn sm ghost" onClick={() => setThemeQuery("")}>
                    清空
                  </button>
                )}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  {(
                    [
                      { id: "all", label: "全部" },
                      { id: "with-note", label: "仅看有想法" },
                      { id: "weread", label: "微信读书" },
                      { id: "local", label: "本地与手动" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`quick-chip ${searchFilter === opt.id ? "active" : ""}`}
                      style={
                        searchFilter === opt.id
                          ? { background: "var(--accent-soft)", color: "var(--accent-hover)", borderColor: "var(--accent-border)" }
                          : undefined
                      }
                      onClick={() => setSearchFilter(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {themeQuery.trim() && groupedCollision.length >= 2 && (
                  <button
                    type="button"
                    className="btn sm soft"
                    onClick={handleGenerateCollisionReport}
                    title="让 AI 基于检索到的多书划线整理一份观点对比笔记"
                  >
                    <IconSparkles size={12} />
                    <span>AI 对比这 {groupedCollision.length} 本书</span>
                  </button>
                )}
              </div>
            </section>

            {collisionLoading ? (
              <div className="muted-box">正在检索全部划线与想法…</div>
            ) : filteredSearchHits.length === 0 ? (
              <div className="muted-box">
                {themeQuery.trim()
                  ? `没有找到包含「${themeQuery.trim()}」的划线或想法。`
                  : "当前筛选条件下暂无划线记录。"}
              </div>
            ) : (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 12.5, color: "var(--ink-muted)", marginBottom: 8 }}>
                  <span>
                    共 <strong style={{ color: "var(--ink)" }}>{filteredSearchHits.length}</strong> 条划线 · 来自{" "}
                    <strong style={{ color: "var(--ink)" }}>{groupedCollision.length}</strong> 本书
                    {!themeQuery.trim() && collisionHits.length >= 2000 ? "（默认展示最近 2000 条，输入关键词可全文检索）" : ""}
                  </span>
                </div>

                <div className="highlight-list">
                  {filteredSearchHits.slice(0, visibleSearchCount).map((item) => {
                    const groupBook = booksById.get(item.bookId);
                    const canJumpBrowser = Boolean(
                      onOpenHighlightInBrowser && groupBook && /^https?:\/\//i.test(groupBook.sourceLocator),
                    );
                    return (
                      <article key={item.id} className="highlight-card">
                        <div className="highlight-chapter">
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="btn sm ghost"
                              style={{ padding: "0 4px", height: "auto", fontWeight: 600, color: "var(--ink)" }}
                              onClick={() => {
                                setSelectedBookId(item.bookId);
                                setViewMode("shelf");
                              }}
                              title="切到这本书的全部笔记"
                            >
                              《{item.bookTitle}》
                            </button>
                            {item.chapter && <span style={{ color: "var(--ink-muted)" }}>· {item.chapter}</span>}
                          </span>
                          <span className="badge">{SOURCE_LABELS[item.source] ?? item.source}</span>
                        </div>

                        <blockquote className="highlight-quote">{item.quote}</blockquote>

                        {item.note && (
                          <div className="highlight-note">
                            <strong style={{ color: "var(--accent)", marginRight: 6 }}>我的想法</strong>
                            {item.note}
                          </div>
                        )}

                        <div className="highlight-footer">
                          {item.cfi ? (
                            <button type="button" className="btn sm ghost" onClick={() => onOpenOriginal(item.id)}>
                              <IconBookOpen size={12} />回到原文
                            </button>
                          ) : canJumpBrowser ? (
                            <button
                              type="button"
                              className="btn sm ghost"
                              onClick={() => void handleJumpHighlightToBrowser(item.id)}
                              title="在右侧内置浏览器跳到这条划线的位置"
                            >
                              <IconBookOpen size={12} />
                              <span>{locatingHighlightId === item.id ? "定位中…" : "右侧定位"}</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="btn sm ghost"
                            onClick={() =>
                              onSendToDraft({
                                quote: item.quote,
                                comment: item.note,
                                bookTitle: item.bookTitle,
                                author: item.bookAuthor,
                              })
                            }
                          >
                            <IconPenLine size={12} />
                            <span>写入草稿</span>
                          </button>
                          <button
                            type="button"
                            className="btn sm ghost"
                            onClick={() =>
                              onSendToChat(
                                `我在《${item.bookTitle}》里读到这句话：\n\n> ${item.quote}\n${item.note ? `\n我的想法：${item.note}\n` : ""}\n请帮我深度拆解并延伸讨论。`,
                              )
                            }
                          >
                            <IconSparkles size={12} />
                            <span>共读</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {filteredSearchHits.length > visibleSearchCount && (
                  <div style={{ display: "flex", justifyContent: "center", marginTop: 14 }}>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => setVisibleSearchCount((n) => n + 60)}
                    >
                      加载更多（剩余 {filteredSearchHits.length - visibleSearchCount} 条）
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="studio-scroll">
          <div className="surf-doc-container">
            {books.length === 0 ? (
                <div className="muted-box" style={{ padding: "36px 20px" }}>
                  <div style={{ marginBottom: 8, color: "var(--ink)", fontWeight: 600 }}>阅读笔记里还没有书目</div>
                  <div style={{ marginBottom: 14 }}>
                    可以一键同步微信读书的整书划线与想法，或导入 Kindle{" "}
                    <span className="code-inline">My Clippings.txt</span>，也可以在右侧选中一段文字，点击「存入阅读笔记」。
                  </div>
                  <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 8 }}>
                    <button type="button" className="btn sage" onClick={() => void handleOpenWeReadSync()}>
                      <IconRefresh size={14} />
                      一键同步微信读书书架笔记
                    </button>
                    <button type="button" className="btn primary" onClick={openImport}>
                      <IconUpload size={14} />
                      导入 Kindle / 文本笔记
                    </button>
                    <button type="button" className="btn" onClick={() => setNewBookModalOpen(true)}>
                      <IconPlus size={14} />
                      手动建档
                    </button>
                  </div>
                </div>
            ) : (
              <>
                {selectedBook && (
                  <>
                    <section className="surf-plain-section">
                    <div className="book-hero">
                      <div className="book-cover-box">
                        <LibraryBookCover key={selectedBook.updatedAt} bookId={selectedBook.id}
                          title={selectedBook.title} coverUrl={selectedBook.coverUrl} />
                      </div>
                      <div className="book-hero-info">
                        <h2 className="book-hero-title">{selectedBook.title}</h2>
                        <div className="book-hero-meta">
                          <span>{selectedBook.author || "作者待补全"}</span>
                          {selectedBook.publisher && <span>· {selectedBook.publisher}</span>}
                          {selectedBook.publishedYear && <span>· {selectedBook.publishedYear}</span>}
                          <span className="badge">{selectedBook.highlightCount} 条笔记</span>
                          {selectedBook.category && <span className="badge">{selectedBook.category}</span>}
                          {selectedBook.readingStatus === "finished" && (
                            <span className="badge sage">
                              已读完{selectedBook.finishedAt ? ` · ${selectedBook.finishedAt}` : ""}
                            </span>
                          )}
                          {selectedBook.readingStatus === "reading" && (
                            <span className="badge accent">
                              在读{selectedBook.readingProgress ? ` ${selectedBook.readingProgress}%` : ""}
                            </span>
                          )}
                          {Boolean(selectedBook.readingTimeSec) && (
                            <span className="badge">读了 {formatReadingTimeShort(selectedBook.readingTimeSec)}</span>
                          )}
                        </div>
                        {selectedBook.description && (
                          <div className="book-hero-description">
                            <p className={descriptionExpanded ? "" : "clamped"}>{selectedBook.description}</p>
                            {selectedBook.description.length > 90 && (
                              <button type="button" onClick={() => setDescriptionExpanded((v) => !v)}>
                                {descriptionExpanded ? "收起简介" : "展开简介"}
                              </button>
                            )}
                          </div>
                        )}
                        <div className="book-hero-actions">
                          <button
                            type="button"
                            className="btn sm primary"
                            onClick={() =>
                              onSendToChat(
                                `请读取阅读笔记中《${selectedBook.title}》（bookId: ${selectedBook.id}）的全部划线和我的想法，按照我的 STYLE.md 风格提炼 1 篇有个人立场的书评初稿，并存入创作工作台。`,
                              )
                            }
                          >
                            <IconSparkles size={12} />
                            <span>AI 基于划线起草</span>
                          </button>
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => setShowAddHighlight((v) => !v)}
                          >
                            <IconPlus size={12} />
                            <span>记一条划线</span>
                          </button>
                          {selectedBookHasWebLocator && onOpenBookInBrowser && (
                            <button
                              type="button"
                              className="btn sm"
                              onClick={() => void onOpenBookInBrowser(selectedBook.id)}
                              title="在右侧内置浏览器打开这本书"
                            >
                              <IconBookOpen size={12} />
                              <span>右侧读原书</span>
                            </button>
                          )}
                          <ObsidianExportAction key={selectedBook.id} kind="book" itemId={selectedBook.id} title={selectedBook.title} />
                          <ActionMenu
                            icon={<IconMoreHorizontal size={15} />}
                            ariaLabel={`《${selectedBook.title}》的更多操作`}
                            triggerClassName="btn sm ghost icon-only"
                            items={[
                              { key: "metadata", label: "补全书籍信息", icon: <IconWand size={14} />, onSelect: handleOpenMetaLookup },
                              {
                                key: "delete",
                                label: "删除这本书",
                                confirmLabel: selectedBook.highlightCount
                                  ? `确认删除，连同 ${selectedBook.highlightCount} 条笔记`
                                  : "确认删除这本书",
                                icon: <IconTrash size={14} />,
                                danger: true,
                                onSelect: () => void handleDeleteBook(),
                              },
                            ]}
                          />
                        </div>

                      </div>
                    </div>
                  </section>

                  {showAddHighlight && (
                    <section className="editorial-card">
                      <div className="field-group">
                        <label className="field-label">原文划线 / 金句</label>
                        <textarea
                          className="textarea"
                          rows={3}
                          value={newQuote}
                          onChange={(e) => setNewQuote(e.target.value)}
                          placeholder="粘贴或输入书中的关键段落…"
                        />
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div className="field-group">
                          <label className="field-label">章节（可选）</label>
                          <input
                            className="input"
                            value={newChapter}
                            onChange={(e) => setNewChapter(e.target.value)}
                            placeholder="如：第三章 系统惯性"
                          />
                        </div>
                        <div className="field-group">
                          <label className="field-label">我的想法（可选）</label>
                          <input
                            className="input"
                            value={newNote}
                            onChange={(e) => setNewNote(e.target.value)}
                            placeholder="这一句触动了你什么？"
                          />
                        </div>
                      </div>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                        <button type="button" className="btn sm" onClick={() => setShowAddHighlight(false)}>
                          取消
                        </button>
                        <button type="button" className="btn sm primary" onClick={() => void handleAddHighlight()}>
                          保存划线
                        </button>
                      </div>
                    </section>
                  )}

                  {highlights.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                          <button
                            type="button"
                            className="quick-chip"
                            style={
                              bookFilter === "all"
                                ? { background: "var(--accent-soft)", color: "var(--accent-hover)", borderColor: "var(--accent-border)" }
                                : undefined
                            }
                            onClick={() => setBookFilter("all")}
                          >
                            全部 ({highlights.length})
                          </button>
                          <button
                            type="button"
                            className="quick-chip"
                            style={
                              bookFilter === "with-note"
                                ? { background: "var(--accent-soft)", color: "var(--accent-hover)", borderColor: "var(--accent-border)" }
                                : undefined
                            }
                            onClick={() => setBookFilter("with-note")}
                          >
                            有想法
                          </button>
                          {bookReviewCount > 0 && (
                            <button
                              type="button"
                              className="quick-chip"
                              style={
                                bookFilter === "review"
                                  ? { background: "var(--accent-soft)", color: "var(--accent-hover)", borderColor: "var(--accent-border)" }
                                  : undefined
                              }
                              onClick={() => setBookFilter("review")}
                            >
                              整书书评 ({bookReviewCount})
                            </button>
                          )}
                          {availableBookColors.map((c) => {
                            const meta = WEREAD_COLOR_META[c]!;
                            const active = bookFilter === `color:${c}`;
                            return (
                              <button
                                key={c}
                                type="button"
                                className="quick-chip"
                                style={
                                  active
                                    ? { background: "var(--accent-soft)", color: "var(--accent-hover)", borderColor: "var(--accent-border)" }
                                    : undefined
                                }
                                onClick={() => setBookFilter(active ? "all" : `color:${c}`)}
                                title={`按微信读书${meta.label}划线筛选`}
                              >
                                <span
                                  style={{
                                    display: "inline-block",
                                    width: 8,
                                    height: 8,
                                    borderRadius: "50%",
                                    background: meta.color,
                                    marginRight: 4,
                                  }}
                                />
                                {meta.label}
                              </button>
                            );
                          })}
                        </div>

                        <div style={{ display: "inline-flex", gap: 4 }}>
                          <button
                            type="button"
                            className={`btn sm ${bookSortOrder === "book" ? "soft" : "ghost"}`}
                            onClick={() => setBookSortOrder("book")}
                            title="按原书章节与正文先后顺序展示"
                          >
                            按章节顺序
                          </button>
                          <button
                            type="button"
                            className={`btn sm ${bookSortOrder === "recent" ? "soft" : "ghost"}`}
                            onClick={() => setBookSortOrder("recent")}
                            title="按划线创建时间从新到旧展示"
                          >
                            按最新时间
                          </button>
                        </div>
                      </div>

                      {highlights.length >= 8 && (
                        <div className="search-row" style={{ marginBottom: 0 }}>
                          <div className="search-box">
                            <IconSearch size={14} />
                            <input
                              className="input"
                              value={bookHighlightQuery}
                              onChange={(e) => setBookHighlightQuery(e.target.value)}
                              placeholder={`在本书 ${highlights.length} 条划线与想法中搜索…`}
                            />
                          </div>
                          {bookHighlightQuery && (
                            <button type="button" className="btn sm ghost" onClick={() => setBookHighlightQuery("")}>
                              清空 ({visibleHighlights.length}/{highlights.length})
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="highlight-list">
                    {highlights.length === 0 ? (
                      <div className="muted-box">这本书还没有划线。可以从右上角「添加笔记」同步微信读书或采集右侧页面，也可以点「记一条划线」手动记录。</div>
                    ) : visibleHighlights.length === 0 ? (
                      <div className="muted-box">当前筛选或搜索条件下没有匹配的划线或想法。</div>
                    ) : (
                      visibleHighlights.map((h) => {
                        const colorMeta = h.colorStyle !== undefined ? WEREAD_COLOR_META[h.colorStyle] : undefined;
                        return (
                        <article key={h.id} className="highlight-card">
                          <div className="highlight-chapter">
                            <span>{h.chapter || (h.entryKind === "review" ? "整书书评" : "未标注章节")}</span>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              {h.entryKind === "review" && <span className="badge accent">整书书评</span>}
                              {colorMeta && (
                                <span
                                  title={`微信读书${colorMeta.label}划线`}
                                  style={{
                                    display: "inline-block",
                                    width: 8,
                                    height: 8,
                                    borderRadius: "50%",
                                    background: colorMeta.color,
                                  }}
                                />
                              )}
                              <span className="badge">{SOURCE_LABELS[h.source] ?? h.source}</span>
                            </span>
                          </div>
                          <blockquote
                            className="highlight-quote"
                            style={colorMeta ? { borderLeftColor: colorMeta.color } : undefined}
                          >
                            {h.quote}
                          </blockquote>

                          {editingNoteId === h.id ? (
                            <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                              <textarea
                                className="textarea"
                                rows={2}
                                value={editingNoteText}
                                onChange={(e) => setEditingNoteText(e.target.value)}
                                placeholder="写下你的个人思考或反驳…"
                              />
                              <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
                                <button type="button" className="btn sm" onClick={() => setEditingNoteId(null)}>
                                  取消
                                </button>
                                <button type="button" className="btn sm primary"
                                  disabled={h.isHighlighted === false && !editingNoteText.trim()}
                                  onClick={() => void handleSaveNote(h.id)}>
                                  保存想法
                                </button>
                              </div>
                            </div>
                          ) : h.note ? (
                            <div className="highlight-note">
                              <strong style={{ color: "var(--accent)", marginRight: 6 }}>我的想法</strong>
                              {h.note}
                            </div>
                          ) : null}

                          <div className="highlight-footer">
                            {h.cfi ? (
                              <button type="button" className="btn sm ghost" onClick={() => onOpenOriginal(h.id)}>
                                <IconBookOpen size={12} />回到原文
                              </button>
                            ) : selectedBookHasWebLocator && onOpenHighlightInBrowser ? (
                              <button
                                type="button"
                                className="btn sm ghost"
                                onClick={() => void handleJumpHighlightToBrowser(h.id)}
                                title="在右侧内置浏览器跳到这条划线的位置"
                              >
                                <IconBookOpen size={12} />
                                <span>{locatingHighlightId === h.id ? "定位中…" : "右侧定位"}</span>
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn sm ghost"
                              onClick={() => {
                                setEditingNoteId(h.id);
                                setEditingNoteText(h.note);
                              }}
                            >
                              {h.note ? "编辑想法" : "+ 写想法"}
                            </button>
                            <button
                              type="button"
                              className="btn sm ghost"
                              onClick={() =>
                                onSendToDraft({
                                  quote: h.quote,
                                  comment: h.note,
                                  bookTitle: selectedBook.title,
                                  author: selectedBook.author,
                                })
                              }
                            >
                              <IconPenLine size={12} />
                              <span>写入草稿</span>
                            </button>
                            <button
                              type="button"
                              className="btn sm ghost"
                              onClick={() =>
                                onSendToChat(
                                  `我在《${selectedBook.title}》里读到这句话：\n\n> ${h.quote}\n${h.note ? `\n我的想法：${h.note}\n` : ""}\n请帮我深度拆解并延伸讨论。`,
                                )
                              }
                            >
                              <IconSparkles size={12} />
                              <span>共读</span>
                            </button>
                            <button
                              type="button"
                              className="btn sm ghost"
                              onClick={async () => {
                                await window.diandian.library.deleteHighlight(h.id);
                                await loadBooks();
                                onDataChanged?.();
                                await loadHighlights(selectedBook.id);
                              }}
                              title={h.note ? "删除这条笔记及想法" : "删除划线"}
                            >
                              <IconTrash size={12} />
                            </button>
                          </div>
                        </article>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </>
          )}
          </div>
        </div>
      )}

      {wereadModalOpen && (
        <WeReadSyncModal
          onClose={() => setWeReadModalOpen(false)}
          onSynced={(bookId, summary) => {
            setWeReadModalOpen(false);
            void afterLibraryChange(bookId, summary);
          }}
        />
      )}

      {importModalOpen && (
        <ImportNotesModal
          onClose={() => setImportModalOpen(false)}
          onImported={(bookIds, summary) => {
            setImportModalOpen(false);
            void afterLibraryChange(bookIds[0], summary);
          }}
        />
      )}

      {newBookModalOpen && (
        <NewBookModal
          onClose={() => setNewBookModalOpen(false)}
          onCreated={(book) => {
            setNewBookModalOpen(false);
            void afterLibraryChange(book.id, `已新建书目《${book.title}》`);
          }}
          onError={(message) => onNotify(message, "error")}
        />
      )}

      {metaModalOpen && selectedBook && (
        <MetadataLookupModal
          book={selectedBook}
          onClose={() => setMetaModalOpen(false)}
          onApplied={(coverUnavailable) => {
            void loadBooks();
            onNotify(coverUnavailable ? "已保存书籍资料。这个版本的封面暂时无法下载。" : "已补全书籍信息",
              coverUnavailable ? "info" : "success");
          }}
          onError={(message) => onNotify(message, "error")}
        />
      )}

      <ReadingPosterModal
        open={posterModalOpen}
        onClose={() => setPosterModalOpen(false)}
        onNotify={onNotify}
      />
    </div>
  );
};
