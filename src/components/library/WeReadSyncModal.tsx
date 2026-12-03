import React, { useEffect, useMemo, useState } from "react";
import type { WeReadNotebookBook, WeReadSyncProgressEvent } from "../../types/desktop";
import { IconCheck, IconClose, IconSearch } from "../Icons";
import { LibraryBookCover } from "../LibraryBookCover";

interface WeReadSyncModalProps {
  onClose(): void;
  /** Called after a successful sync with the first synced book and a summary for the toast. */
  onSynced(firstBookId: string | undefined, summary: string): void;
}

function isArticleBook(book: WeReadNotebookBook): boolean {
  return book.bookType === 3 || book.bookId.startsWith("MP_WXS_");
}

/** Pick WeRead books that have highlights and pull their highlights and notes into the library. */
export const WeReadSyncModal: React.FC<WeReadSyncModalProps> = ({ onClose, onSynced }) => {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [books, setBooks] = useState<WeReadNotebookBook[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filterText, setFilterText] = useState("");
  const [hideArticles, setHideArticles] = useState(false);
  const [obsidianConnected, setObsidianConnected] = useState(false);
  const [autoExportObsidian, setAutoExportObsidian] = useState(false);
  const [progress, setProgress] = useState<WeReadSyncProgressEvent | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [list, vaultRes, obsCfg] = await Promise.all([
          window.diandian.library.listWeReadNotebooks(),
          window.diandian.obsidian.getVault().catch(() => ({ vaultPath: "" })),
          window.diandian.obsidian.getConfig().catch(() => null),
        ]);
        if (!active) return;
        setBooks(list);
        const hasVault = Boolean(vaultRes.vaultPath);
        setObsidianConnected(hasVault);
        setAutoExportObsidian(Boolean(hasVault && obsCfg?.autoSyncAfterWeRead));

        // Incremental default: select only new/updated books if any have already been synced.
        const changed = list.filter((b) => b.syncStatus !== "synced").map((b) => b.bookId);
        const anySynced = list.some((b) => b.syncStatus === "synced");
        setSelectedIds(anySynced ? changed : list.map((b) => b.bookId));
      } catch (cause: unknown) {
        if (!active) return;
        setBooks([]);
        setError(cause instanceof Error ? cause.message : "读取微信读书笔记书单失败");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!syncing) return;
    return window.diandian.library.onWeReadSyncProgress((event) => {
      setProgress(event);
    });
  }, [syncing]);

  const stats = useMemo(() => {
    let bookmarks = 0;
    let reviews = 0;
    let newCount = 0;
    let updatedCount = 0;
    let syncedCount = 0;
    let articleCount = 0;
    for (const b of books) {
      bookmarks += Math.max(b.bookmarkCount, b.noteCount);
      reviews += Math.max(0, b.reviewCount);
      if (b.syncStatus === "synced") syncedCount++;
      else if (b.syncStatus === "updated") updatedCount++;
      else newCount++;
      if (isArticleBook(b)) articleCount++;
    }
    return {
      bookmarks,
      reviews,
      newCount,
      updatedCount,
      changedCount: newCount + updatedCount,
      syncedCount,
      articleCount,
    };
  }, [books]);

  const visibleBooks = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return books.filter((b) => {
      if (hideArticles && isArticleBook(b)) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        (b.category ?? "").toLowerCase().includes(q)
      );
    });
  }, [books, filterText, hideArticles]);

  const syncSelected = async () => {
    const chosen = books.filter((b) => selectedIds.includes(b.bookId));
    if (chosen.length === 0) return;
    setSyncing(true);
    setProgress({ phase: "fetching", completed: 0, total: chosen.length, currentTitle: chosen[0]?.title ?? "" });
    setError("");
    try {
      const res = await window.diandian.library.syncWeReadBooks(chosen, {
        autoExportObsidian: obsidianConnected ? autoExportObsidian : false,
      });
      const parts = [
        `共 ${res.booksSynced} 本书`,
        `新增 ${res.importedCount} 条`,
        ...(res.updatedCount ? [`更新想法 ${res.updatedCount} 条`] : []),
        `去重 ${res.deduplicatedCount} 条`,
      ];
      if (res.obsidianSummary) {
        const obs = res.obsidianSummary;
        const obsParts = [
          obs.writtenCount ? `写入 ${obs.writtenCount}` : "",
          obs.mergedCount ? `无损合并 ${obs.mergedCount}` : "",
          obs.unchangedCount ? `无变化 ${obs.unchangedCount}` : "",
          obs.conflictCount ? `冲突 ${obs.conflictCount}` : "",
        ].filter(Boolean);
        if (obsParts.length > 0) {
          parts.push(`Obsidian ${obsParts.join(" / ")}`);
        }
        if (obs.dailyNotePath) {
          parts.push("已追加 Daily Note");
        }
      }
      if (res.failedBooks?.length) {
        parts.push(`${res.failedBooks.length} 本失败`);
      } else if (res.warnings?.length) {
        parts.push(`${res.warnings.length} 条提醒`);
      }
      const focusBook =
        res.details.find((d) => d.importedCount > 0 || (d.updatedCount ?? 0) > 0)?.localBookId ??
        res.details[0]?.localBookId;
      onSynced(focusBook, `微信读书同步完成：${parts.join("，")}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "同步微信读书失败");
    } finally {
      setSyncing(false);
      setProgress(null);
    }
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  return (
    <div className="modal-backdrop" onClick={() => !syncing && onClose()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: 590 }}>
        <div className="modal-header">
          <h3>同步微信读书划线与想法</h3>
          <button type="button" className="btn icon-only ghost" disabled={syncing} onClick={() => onClose()}>
            <IconClose size={16} />
          </button>
        </div>

        <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "var(--ink-secondary)", lineHeight: 1.55 }}>
          自动对比本地同步快照，优先勾选有新划线或元数据待补全的书目；同步时一并拉取章节顺序、划线颜色、整书书评与阅读进度。
        </p>

        {loading ? (
          <div className="muted-box">正在读取你的微信读书笔记书单并比对增量…</div>
        ) : error ? (
          <div style={{ padding: "12px 14px", borderRadius: 10, background: "var(--danger-soft)", color: "var(--danger)", fontSize: 12.5, lineHeight: 1.6 }}>
            {error}
          </div>
        ) : books.length === 0 ? (
          <div className="muted-box">你的微信读书账号下暂无带划线或想法的书目。</div>
        ) : (
          <>
            {stats.syncedCount > 0 && stats.changedCount === 0 && (
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "var(--accent-soft)",
                  color: "var(--accent-hover)",
                  fontSize: 12.5,
                  marginBottom: 10,
                }}
              >
                全部 {books.length} 本书均已与微信读书保持最新。如需强制重新拉取，可点下方「全选」或单独勾选。
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                共 {books.length} 本（{stats.bookmarks} 划线 · {stats.reviews} 想法）
                {stats.changedCount > 0 ? ` · ${stats.changedCount} 本待更新` : ""}
                {stats.syncedCount > 0 ? ` · ${stats.syncedCount} 本已最新` : ""}
              </span>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {stats.changedCount > 0 && stats.syncedCount > 0 && (
                  <button
                    type="button"
                    className="btn sm ghost"
                    disabled={syncing}
                    onClick={() =>
                      setSelectedIds(
                        books
                          .filter((b) => b.syncStatus !== "synced" && (!hideArticles || !isArticleBook(b)))
                          .map((b) => b.bookId),
                      )
                    }
                  >
                    仅选有变更 ({stats.changedCount})
                  </button>
                )}
                {stats.articleCount > 0 && (
                  <button
                    type="button"
                    className="btn sm ghost"
                    disabled={syncing}
                    style={
                      hideArticles
                        ? { background: "var(--accent-soft)", color: "var(--accent-hover)" }
                        : undefined
                    }
                    onClick={() => {
                      const next = !hideArticles;
                      setHideArticles(next);
                      if (next) {
                        const articleIds = new Set(books.filter(isArticleBook).map((b) => b.bookId));
                        setSelectedIds((prev) => prev.filter((id) => !articleIds.has(id)));
                      }
                    }}
                  >
                    {hideArticles ? `已隐藏公众号 (${stats.articleCount})` : "隐藏公众号"}
                  </button>
                )}
                <button
                  type="button"
                  className="btn sm ghost"
                  disabled={syncing}
                  onClick={() => setSelectedIds(visibleBooks.map((b) => b.bookId))}
                >
                  全选
                </button>
                <button
                  type="button"
                  className="btn sm ghost"
                  disabled={syncing}
                  onClick={() => setSelectedIds([])}
                >
                  清空
                </button>
              </div>
            </div>

            {books.length > 8 && (
              <div className="search-box" style={{ marginBottom: 8 }}>
                <IconSearch size={13} />
                <input
                  className="input"
                  value={filterText}
                  disabled={syncing}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="按书名、作者或分类筛选…"
                />
              </div>
            )}

            <div className="cookie-domain-list" style={{ maxHeight: 300 }}>
              {visibleBooks.map((b) => {
                const checked = selectedIds.includes(b.bookId);
                return (
                  <label key={b.bookId} className={`cookie-domain-row ${checked ? "selected" : ""}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={syncing}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(b.bookId)
                            ? prev.filter((id) => id !== b.bookId)
                            : [...prev, b.bookId],
                        )
                      }
                    />
                    <div className="book-cover-box" style={{ width: 32, height: 44, fontSize: 13 }}>
                      <LibraryBookCover title={b.title} coverUrl={b.coverUrl} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {b.title}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {[b.author || "未知作者", b.category].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    {b.syncStatus === "new" && <span className="badge accent">新书</span>}
                    {b.syncStatus === "updated" && (
                      <span
                        className="badge"
                        style={{ background: "rgba(217, 119, 6, 0.14)", color: "#b45309", borderColor: "rgba(217, 119, 6, 0.25)" }}
                      >
                        待更新
                      </span>
                    )}
                    {b.syncStatus === "synced" && <span className="badge">已最新</span>}
                    <span className="badge mono">{Math.max(b.bookmarkCount, b.noteCount)} 划线</span>
                    {b.reviewCount > 0 && <span className="badge accent">{b.reviewCount} 想法</span>}
                  </label>
                );
              })}
              {visibleBooks.length === 0 && (
                <div className="muted-box" style={{ margin: "6px 0" }}>
                  没有匹配当前筛选条件的微信读书书目
                </div>
              )}
            </div>
          </>
        )}

        {syncing && progress && (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--ink-secondary)" }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "78%" }}>
                {progress.phase === "obsidian"
                  ? progress.currentTitle
                  : `正在同步 ${progress.completed}/${progress.total}${progress.currentTitle ? `：《${progress.currentTitle}》` : ""}`}
              </span>
              <span className="mono">{progressPct}%</span>
            </div>
            <div style={{ height: 5, borderRadius: 99, background: "var(--surface-2, rgba(128,128,128,0.16))", overflow: "hidden" }}>
              <div
                style={{
                  width: `${Math.max(6, progressPct)}%`,
                  height: "100%",
                  borderRadius: 99,
                  background: "var(--accent)",
                  transition: "width 180ms ease",
                }}
              />
            </div>
          </div>
        )}

        <div className="modal-footer" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <div>
            {obsidianConnected && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--ink-secondary)", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={autoExportObsidian}
                  disabled={syncing}
                  onChange={(e) => setAutoExportObsidian(e.target.checked)}
                />
                <span>同步后自动更新 Obsidian</span>
              </label>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn" disabled={syncing} onClick={() => onClose()}>
              关闭
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={syncing || selectedIds.length === 0}
              onClick={() => void syncSelected()}
            >
              <IconCheck size={14} />
              <span>
                {syncing
                  ? `同步中 (${progress?.completed ?? 0}/${selectedIds.length})…`
                  : `同步选中的 ${selectedIds.length} 本书`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
