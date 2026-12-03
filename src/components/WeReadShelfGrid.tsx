import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WeReadShelfBookRecord, WeReadShelfSnapshot } from "../types/desktop";
import { IconBookOpen, IconClose, IconFolder, IconRefresh, IconSearch } from "./Icons";

interface WeReadShelfGridProps {
  onOpenWeReadBook?: (wereadBookId: string) => void;
  onOpenNotesBook?: (localBookId: string) => void;
  onDataChanged?: () => void;
  onNotify: (message: string, tone?: "info" | "success" | "error") => void;
}

type ShelfStatusFilter = "all" | "active" | "reading" | "finished" | "unread";

const MIN_CARD_WIDTH = 122;
const COL_GAP = 16;
const ROW_GAP = 18;
const CARD_META_HEIGHT = 76;
const OVERSCAN_ROWS = 3;

/** Remember already-decoded URLs so scrolling back up renders covers instantly without fade flicker. */
const loadedCoverUrls = new Set<string>();

const ShelfCover = memo(function ShelfCover({
  title,
  coverUrl,
  thumb = false,
}: {
  title: string;
  coverUrl: string;
  thumb?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const validUrl = !failed && /^https?:\/\//i.test(coverUrl) ? coverUrl : "";
  const alreadyLoaded = validUrl ? loadedCoverUrls.has(validUrl) : false;

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      loadedCoverUrls.add(validUrl);
      img.classList.add("is-loaded");
    }
  }, [validUrl]);

  if (!validUrl) {
    return (
      <span className="weread-cover-fallback">
        <span>{title}</span>
      </span>
    );
  }
  return (
    <img
      ref={imgRef}
      className={alreadyLoaded ? "weread-cover-img is-loaded" : "weread-cover-img"}
      src={validUrl}
      alt={title}
      width={thumb ? 64 : 140}
      height={thumb ? 96 : 210}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        loadedCoverUrls.add(validUrl);
        e.currentTarget.classList.add("is-loaded");
      }}
      onError={() => setFailed(true)}
    />
  );
});

const WeReadBookCard = memo(function WeReadBookCard({
  book,
  onOpenWeReadBook,
  onOpenNotesBook,
}: {
  book: WeReadShelfBookRecord;
  onOpenWeReadBook: (wereadBookId: string) => void;
  onOpenNotesBook: (localBookId: string) => void;
}) {
  return (
    <div className="weread-book-card">
      <button
        type="button"
        className="weread-book-cover-btn"
        onClick={() => onOpenWeReadBook(book.bookId)}
        title={`在右侧打开《${book.title}》`}
      >
        <ShelfCover title={book.title} coverUrl={book.coverUrl} />
        {book.readingStatus === "finished" && (
          <span className="weread-status-pill finished">已读完</span>
        )}
        {book.readingStatus === "reading" && (
          <span className="weread-status-pill reading">
            {book.readingProgress > 0 ? `${book.readingProgress}%` : "在读"}
          </span>
        )}
      </button>
      <div className="weread-book-meta">
        <button
          type="button"
          className="weread-book-title-btn"
          onClick={() => onOpenWeReadBook(book.bookId)}
          title={book.title}
        >
          {book.title}
        </button>
        <div className="weread-book-author">{book.author || "未知作者"}</div>
        {book.localBookId && (book.localHighlightCount ?? 0) > 0 && (
          <button
            type="button"
            className="weread-note-link-pill"
            onClick={() => onOpenNotesBook(book.localBookId!)}
            title="跳转到「阅读笔记」查看这本书的划线与想法"
          >
            {book.localHighlightCount} 条笔记
          </button>
        )}
      </div>
    </div>
  );
});

const WeReadFolderCard = memo(function WeReadFolderCard({
  name,
  count,
  previewBooks,
  onOpen,
}: {
  name: string;
  count: number;
  previewBooks: WeReadShelfBookRecord[];
  onOpen: (name: string) => void;
}) {
  return (
    <button
      type="button"
      className="weread-folder-card"
      onClick={() => onOpen(name)}
      title={`打开文件夹 ${name}，${count} 本`}
    >
      <div className="weread-folder-mosaic">
        <span className="weread-folder-icon-badge" aria-hidden="true">
          <IconFolder size={12} />
        </span>
        <span className="weread-folder-count-badge">{count}</span>
        <div className="weread-folder-mosaic-grid">
          {previewBooks.map((pb) => (
            <div key={pb.bookId} className="weread-folder-thumb">
              <ShelfCover title={pb.title} coverUrl={pb.coverUrl} thumb />
            </div>
          ))}
        </div>
      </div>
      <div className="weread-book-title">{name}</div>
      <div className="weread-book-author">{count} 本书</div>
    </button>
  );
});

function formatSyncTime(iso: string): string {
  if (!iso) return "尚未同步";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "已同步";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

export function WeReadShelfGrid({
  onOpenWeReadBook,
  onOpenNotesBook,
  onDataChanged,
  onNotify,
}: WeReadShelfGridProps) {
  const [snapshot, setSnapshot] = useState<WeReadShelfSnapshot>({ books: [], groups: [], syncedAt: "" });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [exportingObsidian, setExportingObsidian] = useState(false);
  const [query, setQuery] = useState("");
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<ShelfStatusFilter>("all");
  const [onlyWithNotes, setOnlyWithNotes] = useState(false);

  // Virtualized grid geometry (keeps GPU tile memory tiny even with 500+ covers on Retina displays).
  const gridHostRef = useRef<HTMLDivElement>(null);
  const [gridMetrics, setGridMetrics] = useState({ width: 760, scrollTop: 0, viewportHeight: 800, hostTop: 0 });

  const openWeReadRef = useRef(onOpenWeReadBook);
  const openNotesRef = useRef(onOpenNotesBook);
  openWeReadRef.current = onOpenWeReadBook;
  openNotesRef.current = onOpenNotesBook;
  const stableOpenWeReadBook = useCallback((id: string) => {
    openWeReadRef.current?.(id);
  }, []);
  const stableOpenNotesBook = useCallback((id: string) => {
    openNotesRef.current?.(id);
  }, []);
  const stableOpenFolder = useCallback((name: string) => {
    setActiveFolder(name);
    const host = gridHostRef.current;
    const scroller = host?.closest(".downloaded-books-content");
    if (scroller) scroller.scrollTop = 0;
  }, []);

  useEffect(() => {
    let active = true;
    void window.diandian.library
      .getWeReadShelf()
      .then((snap) => {
        if (active) setSnapshot(snap);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSyncShelf = async () => {
    setSyncing(true);
    try {
      const next = await window.diandian.library.syncWeReadShelf();
      setSnapshot(next);
      onDataChanged?.();
      onNotify(
        `微信读书书架同步完成：共 ${next.books.length} 本书${next.groups.length > 0 ? `，${next.groups.length} 个分组` : ""}`,
        "success",
      );
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : "同步微信读书书架失败，请确认右侧已登录微信读书", "error");
    } finally {
      setSyncing(false);
    }
  };

  const handleExportObsidianShelf = async () => {
    setExportingObsidian(true);
    try {
      const { vaultPath } = await window.diandian.obsidian.getVault();
      if (!vaultPath) {
        onNotify("请先在「连接与偏好 → 导出到 Obsidian」连接你的笔记库", "info");
        return;
      }
      const res = await window.diandian.obsidian.exportBookshelf();
      onNotify(
        `已更新 Obsidian 书架总览：${res.mdOutcome.writtenRelativePath} 与 ${res.baseRelativePath}`,
        "success",
      );
    } catch (cause) {
      onNotify(cause instanceof Error ? cause.message : "更新 Obsidian 书架失败", "error");
    } finally {
      setExportingObsidian(false);
    }
  };

  const booksById = useMemo(() => {
    const map = new Map<string, WeReadShelfBookRecord>();
    for (const b of snapshot.books) map.set(b.bookId, b);
    return map;
  }, [snapshot.books]);

  const stats = useMemo(() => {
    let withNotes = 0;
    let reading = 0;
    let finished = 0;
    for (const b of snapshot.books) {
      if ((b.localHighlightCount ?? 0) > 0) withNotes++;
      if (b.readingStatus === "reading") reading++;
      else if (b.readingStatus === "finished") finished++;
    }
    return { total: snapshot.books.length, withNotes, reading, finished };
  }, [snapshot.books]);

  const isFiltering = Boolean(
    query.trim() || activeFolder !== null || groupFilter !== "all" || statusFilter !== "all" || onlyWithNotes,
  );

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const targetFolder = activeFolder ?? (groupFilter !== "all" ? groupFilter : null);
    return snapshot.books.filter((b) => {
      if (targetFolder === "__ungrouped__") {
        if (b.shelfGroup) return false;
      } else if (targetFolder) {
        if (b.shelfGroup !== targetFolder) return false;
      }
      if (statusFilter === "active") {
        if (b.readingStatus !== "reading" && b.readingStatus !== "finished") return false;
      } else if (statusFilter !== "all") {
        if (b.readingStatus !== statusFilter) return false;
      }
      if (onlyWithNotes && !(b.localHighlightCount && b.localHighlightCount > 0)) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.shelfGroup.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      );
    });
  }, [snapshot.books, query, activeFolder, groupFilter, statusFilter, onlyWithNotes]);

  const rootUngroupedBooks = useMemo(
    () => (isFiltering ? filteredBooks : snapshot.books.filter((b) => !b.shelfGroup)),
    [isFiltering, filteredBooks, snapshot.books],
  );

  const folderPreviews = useMemo(
    () =>
      snapshot.groups.map((group) => ({
        name: group.name,
        count: group.bookIds.length,
        previewBooks: group.bookIds
          .map((id) => booksById.get(id))
          .filter((b): b is WeReadShelfBookRecord => Boolean(b))
          .slice(0, 4),
      })),
    [snapshot.groups, booksById],
  );

  // Measure scroll viewport & host width cleanly with rAF coalescing.
  useEffect(() => {
    const host = gridHostRef.current;
    if (!host) return;
    const scroller = host.closest(".downloaded-books-content") as HTMLElement | null;
    if (!scroller) return;

    let rafId = 0;
    const measure = () => {
      rafId = 0;
      const width = host.clientWidth || 760;
      const viewportHeight = scroller.clientHeight || 800;
      const scrollTop = scroller.scrollTop;
      const hostRect = host.getBoundingClientRect();
      const scrollerRect = scroller.getBoundingClientRect();
      const hostTop = Math.max(0, hostRect.top - scrollerRect.top + scrollTop);

      setGridMetrics((prev) => {
        if (
          Math.abs(prev.width - width) < 2 &&
          Math.abs(prev.viewportHeight - viewportHeight) < 2 &&
          Math.abs(prev.hostTop - hostTop) < 2 &&
          Math.abs(prev.scrollTop - scrollTop) < 24
        ) {
          return prev;
        }
        return { width, scrollTop, viewportHeight, hostTop };
      });
    };

    const schedule = () => {
      if (!rafId) rafId = requestAnimationFrame(measure);
    };

    measure();
    scroller.addEventListener("scroll", schedule, { passive: true });
    const ro = new ResizeObserver(schedule);
    ro.observe(host);
    ro.observe(scroller);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      scroller.removeEventListener("scroll", schedule);
      ro.disconnect();
    };
  }, [snapshot.books.length, isFiltering, activeFolder]);

  const colCount = Math.max(2, Math.floor((gridMetrics.width + COL_GAP) / (MIN_CARD_WIDTH + COL_GAP)));
  const cardWidth = Math.max(100, (gridMetrics.width - (colCount - 1) * COL_GAP) / colCount);
  const coverHeight = Math.ceil(cardWidth * 1.5);
  const rowContentHeight = coverHeight + CARD_META_HEIGHT;
  const rowStride = rowContentHeight + ROW_GAP;
  const totalRows = Math.ceil(rootUngroupedBooks.length / colCount);

  const relScrollTop = Math.max(0, gridMetrics.scrollTop - gridMetrics.hostTop);
  const startRow = Math.max(0, Math.floor(relScrollTop / rowStride) - OVERSCAN_ROWS);
  const endRow = Math.min(totalRows, Math.ceil((relScrollTop + gridMetrics.viewportHeight) / rowStride) + OVERSCAN_ROWS);

  const windowedBooks = useMemo(
    () => rootUngroupedBooks.slice(startRow * colCount, endRow * colCount),
    [rootUngroupedBooks, startRow, endRow, colCount],
  );
  const padTop = startRow * rowStride;
  const padBottom = Math.max(0, (totalRows - endRow) * rowStride);

  if (loading) {
    return <div className="muted-box">正在加载微信读书书架…</div>;
  }

  if (snapshot.books.length === 0) {
    return (
      <div className="muted-box" style={{ padding: "36px 24px", textAlign: "center" }}>
        <div style={{ fontWeight: 600, fontSize: 14.5, color: "var(--ink)", marginBottom: 8 }}>
          同步你的微信读书全量书架与分组文件夹
        </div>
        <div style={{ fontSize: 12.5, color: "var(--ink-secondary)", maxWidth: 460, margin: "0 auto 16px", lineHeight: 1.65 }}>
          一次拉取书架上的全部书籍、自定义分组（如「经济与投资」等）和阅读进度；同步后既可在这里按封面浏览，也能一键同步到 Obsidian 生成 <code>书架.md</code> 与原生 <code>书架.base</code> 封面墙。
        </div>
        <button type="button" className="btn primary" disabled={syncing} onClick={() => void handleSyncShelf()}>
          <IconRefresh size={14} />
          <span>{syncing ? "正在同步微信读书书架…" : "立即同步微信读书书架"}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="weread-shelf-root">
      <div className="weread-shelf-toolbar">
        <div className="inline-filter-box" style={{ flex: "1 1 200px", maxWidth: 280 }}>
          <IconSearch size={13} />
          <input
            aria-label="搜索微信读书书架"
            placeholder="搜索书名、作者或分组…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" className="inline-filter-clear" aria-label="清空搜索" onClick={() => setQuery("")}>
              <IconClose size={11} />
            </button>
          )}
        </div>

        <select
          className="weread-shelf-select"
          aria-label="按分组筛选"
          value={activeFolder ?? groupFilter}
          onChange={(e) => {
            const val = e.target.value;
            setActiveFolder(null);
            setGroupFilter(val);
          }}
        >
          <option value="all">全部分组 ({snapshot.groups.length})</option>
          {snapshot.groups.map((g) => (
            <option key={g.name} value={g.name}>
              {g.name} ({g.bookIds.length})
            </option>
          ))}
          <option value="__ungrouped__">未分组</option>
        </select>

        <select
          className="weread-shelf-select"
          aria-label="按阅读状态筛选"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ShelfStatusFilter)}
        >
          <option value="all">全部状态</option>
          <option value="active">在读 + 已读完</option>
          <option value="reading">在读 ({stats.reading})</option>
          <option value="finished">已读完 ({stats.finished})</option>
          <option value="unread">未开始</option>
        </select>

        <button
          type="button"
          className="quick-chip"
          style={
            onlyWithNotes
              ? { background: "var(--accent-soft)", color: "var(--accent-hover)", borderColor: "var(--accent-border)" }
              : undefined
          }
          onClick={() => setOnlyWithNotes((v) => !v)}
        >
          有本地笔记 ({stats.withNotes})
        </button>

        <div style={{ display: "flex", gap: 6, marginLeft: "auto" }}>
          <button
            type="button"
            className="btn sm ghost"
            disabled={exportingObsidian}
            onClick={() => void handleExportObsidianShelf()}
            title="立即在已连接的 Obsidian 笔记库中生成或更新 书架.md 和 书架.base"
          >
            <IconBookOpen size={13} />
            <span>{exportingObsidian ? "更新书架…" : "同步书架到 Obsidian"}</span>
          </button>
          <button
            type="button"
            className="btn sm primary"
            disabled={syncing}
            onClick={() => void handleSyncShelf()}
          >
            <IconRefresh size={13} />
            <span>{syncing ? "同步中…" : "同步书架"}</span>
          </button>
        </div>
      </div>

      <div className="weread-shelf-stats">
        <span>书籍 <strong>{stats.total}</strong> 本</span>
        <span>·</span>
        <span>分组 <strong>{snapshot.groups.length}</strong> 个</span>
        <span>·</span>
        <span>本地笔记 <strong>{stats.withNotes}</strong> 本</span>
        <span>·</span>
        <span>在读 <strong>{stats.reading}</strong> · 已读完 <strong>{stats.finished}</strong></span>
        <span>·</span>
        <span>同步于 {formatSyncTime(snapshot.syncedAt)}</span>
      </div>

      {activeFolder && (
        <div className="weread-folder-breadcrumb">
          <button type="button" className="btn sm ghost" onClick={() => setActiveFolder(null)}>
            ← 返回全部书架
          </button>
          <span className="weread-folder-breadcrumb-title">
            <IconFolder size={14} /> {activeFolder}（{filteredBooks.length} 本）
          </span>
        </div>
      )}

      {!isFiltering && folderPreviews.length > 0 && (
        <div className="weread-shelf-grid" style={{ marginBottom: 18 }}>
          {folderPreviews.map((group) => (
            <WeReadFolderCard
              key={group.name}
              name={group.name}
              count={group.count}
              previewBooks={group.previewBooks}
              onOpen={stableOpenFolder}
            />
          ))}
        </div>
      )}

      <div ref={gridHostRef} style={{ width: "100%" }}>
        {rootUngroupedBooks.length === 0 ? (
          <div className="muted-box">当前筛选条件下没有匹配的书架书籍。</div>
        ) : (
          <div
            className="weread-shelf-grid weread-shelf-grid-virtual"
            style={{
              gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
              gridAutoRows: `${rowContentHeight}px`,
              paddingTop: `${padTop}px`,
              paddingBottom: `${padBottom}px`,
            }}
          >
            {windowedBooks.map((book) => (
              <WeReadBookCard
                key={book.bookId}
                book={book}
                onOpenWeReadBook={stableOpenWeReadBook}
                onOpenNotesBook={stableOpenNotesBook}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
