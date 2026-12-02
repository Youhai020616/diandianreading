// @refresh reset
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BookRecord, DownloadedBookFile, ZlibBookItem } from "../../types/desktop";
import { DownloadedBooksView, type WeReadImportStatus } from "../DownloadedBooksView";
import { IconClose } from "../Icons";
import { formatUserError } from "../../utils/formatError";
import {
  buildLibrary3DBooks,
  filterLibrary3DBooks,
  type Library3DBook,
} from "./libraryBookModel";
import { BookshopLibraryEngine, type BookshopHoverInfo } from "./bookshopScene";
import { LibrarySpreadReader } from "./LibrarySpreadReader";

export type LibraryViewDisplayMode = "3d" | "list";

const LIBRARY_VIEW_MODE_KEY = "diandian.library.viewMode.v1";
const READING_LIST_STORAGE_KEY = "diandian.library3d.readingList.v1";

// Session-persistent cache for live Discover bookshop feeds so shelves stay rock-steady across tab switches
let cachedLiveBookshopItems: ZlibBookItem[] = [];

function getLiveItemsSignature(items: readonly ZlibBookItem[]): string {
  return items.map((i) => `${i.bookRef || i.id || i.title}|${i.coverUrl || ""}`).join("\n");
}

function loadSavedLibraryViewMode(): LibraryViewDisplayMode {
  try {
    const raw = window.localStorage.getItem(LIBRARY_VIEW_MODE_KEY);
    if (raw === "list" || raw === "3d") return raw;
  } catch {
    // Ignore storage errors
  }
  return "3d";
}

function loadSavedReadingList(): string[] {
  try {
    const raw = window.localStorage.getItem(READING_LIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface BookshopLibraryViewProps {
  theme: "light" | "dark";
  files: DownloadedBookFile[];
  books: BookRecord[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onDiscover: () => void;
  onSearchInDiscover: (query: string) => void;
  onOpenHistoryImport: () => void;
  onRead: (file: DownloadedBookFile) => void;
  onOpenNotesBook: (bookId: string) => void;
  onAskBook: (title: string, author?: string) => void;
  imports: Readonly<Record<string, WeReadImportStatus | undefined>>;
  onImport: (file: DownloadedBookFile) => void;
  onOpenConnections: () => void;
  onOpenWeReadShelf: () => void;
  onNotify: (message: string, tone?: "info" | "success" | "error") => void;
}

export const BookshopLibraryView: React.FC<BookshopLibraryViewProps> = ({
  theme,
  files,
  books,
  loading,
  error,
  onRefresh,
  onDiscover,
  onSearchInDiscover,
  onOpenHistoryImport,
  onRead,
  onOpenNotesBook,
  onAskBook,
  imports,
  onImport,
  onOpenConnections,
  onOpenWeReadShelf,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<LibraryViewDisplayMode>(loadSavedLibraryViewMode);
  const [liveItems, setLiveItems] = useState<ZlibBookItem[]>(() => cachedLiveBookshopItems);
  const [liveRefreshing, setLiveRefreshing] = useState(false);
  const [downloadingBookId, setDownloadingBookId] = useState<string | null>(null);
  const [foleyMuted, setFoleyMuted] = useState(false);

  const [menuOpen, setMenuOpen] = useState(false);
  const [readingListOpen, setReadingListOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hoverInfo, setHoverInfo] = useState<BookshopHoverInfo | null>(null);
  const [heldBook, setHeldBook] = useState<Library3DBook | null>(null);
  const [spreadBook, setSpreadBook] = useState<Library3DBook | null>(null);
  const [readingListIds, setReadingListIds] = useState<string[]>(loadSavedReadingList);
  const [openingAnim, setOpeningAnim] = useState(false);
  const [showWalkHint, setShowWalkHint] = useState(true);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BookshopLibraryEngine | null>(null);
  const mountedBooksRef = useRef<readonly Library3DBook[] | null>(null);

  const isNight = theme === "dark";

  // Pull real Discover feeds (recommended + mostPopular + favorites) quietly so shelves burst with real covers & downloadable books!
  const fetchLiveFeeds = useCallback(async (forceRefresh = false) => {
    const router = window.diandian?.router;
    if (!router) return;
    setLiveRefreshing(true);
    try {
      const [rec, pop, fav] = await Promise.allSettled([
        router.recommended(forceRefresh),
        router.mostPopular(forceRefresh),
        router.favorites(forceRefresh),
      ]);
      const combined: ZlibBookItem[] = [];
      if (rec.status === "fulfilled" && Array.isArray(rec.value)) combined.push(...rec.value);
      if (pop.status === "fulfilled" && Array.isArray(pop.value)) combined.push(...pop.value);
      if (fav.status === "fulfilled" && Array.isArray(fav.value)) combined.push(...fav.value);
      if (combined.length > 0) {
        const nextSig = getLiveItemsSignature(combined);
        if (forceRefresh || nextSig !== getLiveItemsSignature(cachedLiveBookshopItems)) {
          cachedLiveBookshopItems = combined;
          setLiveItems(combined);
        }
      }
    } finally {
      setLiveRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (cachedLiveBookshopItems.length === 0) {
      void fetchLiveFeeds(false);
    }
  }, [fetchLiveFeeds]);

  // Auto-fade bottom walk control whisper after 8s so the 3D bookshop stays completely serene
  useEffect(() => {
    if (viewMode !== "3d") return undefined;
    const t = window.setTimeout(() => setShowWalkHint(false), 8500);
    return () => window.clearTimeout(t);
  }, [viewMode]);

  const allLibraryBooks = useMemo(
    () => buildLibrary3DBooks(files, books, liveItems),
    [files, books, liveItems],
  );

  const searchMatches = useMemo(() => {
    if (!query.trim()) return [];
    return filterLibrary3DBooks(allLibraryBooks, query, "all").slice(0, 8);
  }, [query, allLibraryBooks]);

  const readingListBooks = useMemo(() => {
    const idSet = new Set(readingListIds);
    return allLibraryBooks.filter((b) => idSet.has(b.id));
  }, [allLibraryBooks, readingListIds]);

  const toggleReadingList = (book: Library3DBook) => {
    setReadingListIds((prev) => {
      const exists = prev.includes(book.id);
      const next = exists ? prev.filter((id) => id !== book.id) : [book.id, ...prev];
      try {
        window.localStorage.setItem(READING_LIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      onNotify(
        exists ? `已将《${book.title}》移出书单` : `已将《${book.title}》加入书单`,
        "info",
      );
      return next;
    });
  };

  const switchViewMode = (next: LibraryViewDisplayMode) => {
    setViewMode(next);
    setMenuOpen(false);
    try {
      window.localStorage.setItem(LIBRARY_VIEW_MODE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const executeOpenBook = async (book: Library3DBook) => {
    if (book.file) {
      if (book.canOpenInline) {
        onRead(book.file);
        return;
      }
      try {
        await window.diandian.router.openDownloadedBook(book.file.filePath);
      } catch (cause) {
        onNotify(formatUserError(cause, "打开电子书失败"), "error");
        onRefresh();
      }
      return;
    }
    if (book.samplePages && book.samplePages.length > 0) {
      setSpreadBook(book);
      return;
    }
    if (book.bookRecord) {
      onOpenNotesBook(book.bookRecord.id);
    }
  };

  const triggerAnimatedOpen = (book: Library3DBook) => {
    if (openingAnim) return;
    const engine = engineRef.current;
    if (!engine) {
      void executeOpenBook(book);
      return;
    }
    setOpeningAnim(true);
    engine.openHeldBook((opened) => {
      setOpeningAnim(false);
      void executeOpenBook(opened);
    });
  };

  const handleDownloadAndReadLiveBook = async (book: Library3DBook) => {
    if (!book.zlibBook || downloadingBookId) return;
    setDownloadingBookId(book.id);
    onNotify(`正在下载《${book.title}》…`, "info");
    try {
      const z = book.zlibBook;
      const res = await window.diandian.router.download(z.bookRef, {
        title: z.title,
        author: z.author,
        isbn: z.isbn,
        publisher: z.publisher,
        year: z.year,
        coverUrl: z.coverUrl,
      });
      onRefresh();
      const updatedFiles = await window.diandian.router.listDownloadedBooks().catch(() => []);
      const downloaded =
        (res.filePath && updatedFiles.find((f) => f.filePath === res.filePath)) ||
        updatedFiles[0];
      if (downloaded && downloaded.format.toLowerCase() === "epub") {
        onNotify(`《${book.title}》已入馆，正在为你翻开阅读！`, "success");
        engineRef.current?.putBackBook(true);
        onRead(downloaded);
      } else {
        onNotify(`《${book.title}》已下载到书房。`, "success");
      }
    } catch (cause) {
      onNotify(formatUserError(cause, "下载电子书失败"), "error");
    } finally {
      setDownloadingBookId(null);
    }
  };

  const handleQuickImport = async () => {
    setMenuOpen(false);
    try {
      const result = await window.diandian.router.importLocalBooks("files");
      if (result.canceled) return;
      if (result.added || result.existing) onRefresh();
      const summary = [
        result.added && `已上架 ${result.added} 本新书`,
        result.existing && `${result.existing} 本已在馆中`,
        result.failures.length && `${result.failures.length} 项失败`,
      ]
        .filter(Boolean)
        .join("，");
      onNotify(summary || "未选择支持的电子书。", result.failures.length ? "error" : "success");
    } catch (cause) {
      onNotify(formatUserError(cause, "导入书籍失败"), "error");
    }
  };

  const open3DGuideBook = (book: Library3DBook) => {
    setSpreadBook(book);
  };

  const handlersRef = useRef({ open3DGuideBook });
  handlersRef.current = { open3DGuideBook };

  // Mount Sunlit Open-Back 3D Indie Bookshop
  useEffect(() => {
    if (viewMode !== "3d") return undefined;
    const host = canvasHostRef.current;
    if (!host) return undefined;

    const engine = new BookshopLibraryEngine(host, allLibraryBooks, isNight, {
      onHoverBook: setHoverInfo,
      onHeldBookChange: setHeldBook,
      onOpenBookRequest: (book) => handlersRef.current.open3DGuideBook(book),
    });
    engine.setMuted(foleyMuted);
    engineRef.current = engine;
    mountedBooksRef.current = allLibraryBooks;

    return () => {
      engine.dispose();
      engineRef.current = null;
      mountedBooksRef.current = null;
      setHoverInfo(null);
      setHeldBook(null);
      setOpeningAnim(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, BookshopLibraryEngine]);

  useEffect(() => {
    engineRef.current?.setNightMode(isNight);
  }, [isNight]);

  useEffect(() => {
    engineRef.current?.setMuted(foleyMuted);
  }, [foleyMuted]);

  useEffect(() => {
    engineRef.current?.setPaused(Boolean(spreadBook), Boolean(spreadBook));
  }, [spreadBook]);

  useEffect(() => {
    if (!engineRef.current || mountedBooksRef.current === allLibraryBooks) return;
    mountedBooksRef.current = allLibraryBooks;
    engineRef.current.updateBooks(allLibraryBooks);
  }, [allLibraryBooks]);

  if (viewMode === "list") {
    return (
      <div className="library3d-list-shell">
        <div className="library3d-list-banner">
          <div className="library3d-mode-switch" role="tablist" aria-label="图书馆视图切换">
            <button
              type="button"
              role="tab"
              aria-selected={false}
              className="library3d-mode-btn"
              onClick={() => switchViewMode("3d")}
            >
              ✦ 返回 3D 书店
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={true}
              className="library3d-mode-btn is-active"
              onClick={() => switchViewMode("list")}
            >
              本地文件 ({files.length})
            </button>
          </div>
        </div>
        <div className="library3d-list-body">
          <DownloadedBooksView
            files={files}
            loading={loading}
            error={error}
            onRefresh={onRefresh}
            onDiscover={onDiscover}
            onOpenHistoryImport={onOpenHistoryImport}
            onRead={onRead}
            imports={imports}
            onImport={onImport}
            onOpenConnections={onOpenConnections}
            onOpenWeReadShelf={onOpenWeReadShelf}
            onNotify={onNotify}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`bookshop-stage ${isNight ? "is-night" : "is-day"} ${heldBook ? "is-holding" : ""} ${openingAnim ? "is-opening" : ""}`}
    >
      {/* 100% Pure Unobstructed Sunlit 3D Bookshop Canvas */}
      <div ref={canvasHostRef} className="library3d-canvas-host" />

      {/* Whisper-Thin Center Crosshair (exact 3d-bookshop touch!) */}
      {!heldBook && !spreadBook && (
        <div className="bookshop-crosshair" aria-hidden="true">+</div>
      )}

      {/* Minimalist Top-Right Controls ONLY: ★ LIST & ☰ (leaves room for hanging ceiling lamp!) */}
      {!spreadBook && (
        <div className={`bookshop-topright ${heldBook ? "is-dimmed" : ""}`}>
          <button
            type="button"
            className={`bookshop-hud-btn ${readingListOpen ? "is-active" : ""}`}
            onClick={() => {
              setReadingListOpen((v) => !v);
              setMenuOpen(false);
            }}
          >
            ★ 书单{readingListBooks.length > 0 ? ` (${readingListBooks.length})` : ""}
          </button>

          <button
            type="button"
            className={`bookshop-hud-btn is-icon ${menuOpen ? "is-active" : ""}`}
            onClick={() => {
              setMenuOpen((v) => !v);
              setReadingListOpen(false);
            }}
            aria-label="书店菜单与找书"
            title="找书 / 书店菜单"
          >
            ☰
          </button>
        </div>
      )}

      {/* Sleek Dark Translucent READING LIST Panel (matching 3d-bookshop's exact dark card aesthetic!) */}
      {readingListOpen && !spreadBook && (
        <aside className="bookshop-panel" aria-label="想读书单">
          <div className="bookshop-panel-head">
            <span>READING LIST · 想读书单</span>
            <button
              type="button"
              className="bookshop-panel-close"
              onClick={() => setReadingListOpen(false)}
              aria-label="关闭书单"
            >
              <IconClose size={13} />
            </button>
          </div>
          {readingListBooks.length === 0 ? (
            <p className="bookshop-panel-empty">
              在书架上拿起喜欢的书，点击「加入书单」即可留在这里。
            </p>
          ) : (
            <div className="bookshop-panel-list">
              {readingListBooks.map((b) => (
                <div key={b.id} className="bookshop-list-item">
                  <div className="bookshop-list-info">
                    <strong>{b.title}</strong>
                    <span>{b.author || b.publisher}</span>
                  </div>
                  <div className="bookshop-list-btns">
                    <button
                      type="button"
                      className="bookshop-mini-btn"
                      onClick={() => {
                        setReadingListOpen(false);
                        engineRef.current?.focusBookById(b.id, true);
                      }}
                    >
                      拿起
                    </button>
                    <button
                      type="button"
                      className="bookshop-mini-btn"
                      onClick={() => {
                        setReadingListOpen(false);
                        if (b.file) void executeOpenBook(b);
                        else if (b.zlibBook) void handleDownloadAndReadLiveBook(b);
                        else onSearchInDiscover(b.title);
                      }}
                    >
                      {b.file ? "阅读" : "获取"}
                    </button>
                    <button
                      type="button"
                      className="bookshop-mini-btn is-danger"
                      onClick={() => toggleReadingList(b)}
                    >
                      移除
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      )}

      {/* Sleek Dark Translucent ☰ Menu (Search + Import + Local Files + Reset + Sound) */}
      {menuOpen && !spreadBook && (
        <aside className="bookshop-panel" aria-label="书店菜单">
          <div className="bookshop-panel-head">
            <span>BOOKSHOP · 馆内导航</span>
            <button
              type="button"
              className="bookshop-panel-close"
              onClick={() => setMenuOpen(false)}
              aria-label="关闭菜单"
            >
              <IconClose size={13} />
            </button>
          </div>

          <div className="bookshop-menu-search">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`在 ${allLibraryBooks.length} 本藏书中找书…`}
              aria-label="在书店中找书"
            />
          </div>

          {query.trim() && (
            <div className="bookshop-panel-list is-compact">
              {searchMatches.length === 0 ? (
                <div className="bookshop-list-item">
                  <span className="bookshop-panel-empty">店里未找到《{query.trim()}》</span>
                  <button
                    type="button"
                    className="bookshop-mini-btn"
                    onClick={() => {
                      setMenuOpen(false);
                      onSearchInDiscover(query.trim());
                    }}
                  >
                    搜书
                  </button>
                </div>
              ) : (
                searchMatches.map((b) => (
                  <div key={b.id} className="bookshop-list-item">
                    <div className="bookshop-list-info">
                      <strong>{b.title}</strong>
                      <span>{b.author || b.format}</span>
                    </div>
                    <button
                      type="button"
                      className="bookshop-mini-btn"
                      onClick={() => {
                        setMenuOpen(false);
                        engineRef.current?.focusBookById(b.id, true);
                      }}
                    >
                      飞去拿起
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          <div className="bookshop-menu-rows">
            <button
              type="button"
              className="bookshop-menu-row"
              onClick={() => {
                setMenuOpen(false);
                engineRef.current?.resetCamera();
              }}
            >
              <span>回到书店入口</span>
              <em>RESET</em>
            </button>

            <button
              type="button"
              className="bookshop-menu-row"
              disabled={liveRefreshing}
              onClick={() => void fetchLiveFeeds(true)}
            >
              <span>{liveRefreshing ? "正在更新书架选书…" : "刷新书店实时推荐书"}</span>
              <em>FEED</em>
            </button>

            <button
              type="button"
              className="bookshop-menu-row"
              onClick={() => setFoleyMuted((m) => !m)}
            >
              <span>翻书与拿取音效</span>
              <em>{foleyMuted ? "OFF" : "ON"}</em>
            </button>

            <button
              type="button"
              className="bookshop-menu-row"
              onClick={() => void handleQuickImport()}
            >
              <span>导入本地 EPUB / PDF</span>
              <em>BYOB</em>
            </button>

            <button
              type="button"
              className="bookshop-menu-row"
              onClick={() => switchViewMode("list")}
            >
              <span>切换本地文件清单 ({files.length})</span>
              <em>LIST</em>
            </button>
          </div>
        </aside>
      )}

      {/* Clean Bottom Hover Pill (exact 3d-bookshop #interact-hint feel!) */}
      {hoverInfo && !heldBook && !spreadBook && (
        <div className="bookshop-interact-hint" role="status" aria-live="polite">
          <span>点击拿起 · {hoverInfo.book.title}</span>
        </div>
      )}

      {/* Auto-fading Bottom Control Hint */}
      {showWalkHint && !hoverInfo && !heldBook && !spreadBook && (
        <div className="bookshop-walk-hint" aria-hidden="true">
          WASD · 方向键漫步 · 鼠标拖拽环顾 · 滚轮滑行 · 点击书本拿起
        </div>
      )}

      {/* Holding Book Top & Bottom Minimalist Controls */}
      {heldBook && !openingAnim && !spreadBook && (
        <>
          <div className="bookshop-rotate-hint" aria-hidden="true">
            CLICK TO READ GUIDE · 点击书本翻开 3D 导读 · 拖拽 360° 端详
          </div>

          <div className="bookshop-holding-ui" role="region" aria-label={`正在端详《${heldBook.title}》`}>
            {heldBook.file ? (
              <>
                <button
                  type="button"
                  className="bookshop-hold-btn is-accent"
                  onClick={() => triggerAnimatedOpen(heldBook)}
                >
                  翻开全本阅读
                </button>
                <button
                  type="button"
                  className="bookshop-hold-btn"
                  onClick={() => setSpreadBook(heldBook)}
                >
                  3D 导读
                </button>
              </>
            ) : heldBook.zlibBook ? (
              <>
                <button
                  type="button"
                  className="bookshop-hold-btn is-accent"
                  disabled={downloadingBookId === heldBook.id}
                  onClick={() => void handleDownloadAndReadLiveBook(heldBook)}
                >
                  {downloadingBookId === heldBook.id ? "下载中…" : "下载并阅读"}
                </button>
                <button
                  type="button"
                  className="bookshop-hold-btn"
                  onClick={() => setSpreadBook(heldBook)}
                >
                  翻开 3D 导读
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="bookshop-hold-btn is-accent"
                  onClick={() => setSpreadBook(heldBook)}
                >
                  翻开 3D 导读
                </button>
                <button
                  type="button"
                  className="bookshop-hold-btn"
                  onClick={() => {
                    const title = heldBook.title;
                    engineRef.current?.putBackBook(true);
                    onSearchInDiscover(title);
                  }}
                >
                  获取全本
                </button>
              </>
            )}

            <button
              type="button"
              className={`bookshop-hold-btn ${readingListIds.includes(heldBook.id) ? "is-saved" : ""}`}
              onClick={() => toggleReadingList(heldBook)}
            >
              {readingListIds.includes(heldBook.id) ? "★ 已在书单" : "☆ 加入书单"}
            </button>

            <button
              type="button"
              className="bookshop-hold-btn"
              onClick={() => onAskBook(heldBook.title, heldBook.author || undefined)}
            >
              问点点
            </button>

            <button
              type="button"
              className="bookshop-hold-btn"
              onClick={() => engineRef.current?.putBackBook()}
            >
              放回书架
            </button>
          </div>
        </>
      )}

      {/* Interactive 3D Curved Page-Flip Guide Studio (threejs-book.vercel.app UI!) */}
      {spreadBook && (
        <LibrarySpreadReader
          book={spreadBook}
          initialNight={isNight}
          muted={foleyMuted}
          inReadingList={readingListIds.includes(spreadBook.id)}
          downloading={downloadingBookId === spreadBook.id}
          onToggleReadingList={toggleReadingList}
          onOpenFullBook={(book) => {
            engineRef.current?.putBackBook(true);
            void executeOpenBook(book);
          }}
          onSearchFullBook={(title) => {
            if (spreadBook.zlibBook) {
              setSpreadBook(null);
              void handleDownloadAndReadLiveBook(spreadBook);
            } else {
              setSpreadBook(null);
              engineRef.current?.putBackBook(true);
              onSearchInDiscover(title);
            }
          }}
          onAskBook={onAskBook}
          onClose={() => setSpreadBook(null)}
        />
      )}
    </div>
  );
};
