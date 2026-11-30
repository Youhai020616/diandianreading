import React, { useEffect, useMemo, useState } from "react";
import type {
  BookRecord,
  BrowserTabSummary,
  DraftRecord,
  NotebookItemKind,
  NotebookItemRecord,
  NotebookRecord,
} from "../types/desktop";
import {
  IconBookOpen,
  IconClose,
  IconExternalLink,
  IconFileText,
  IconGlobe,
  IconPenLine,
  IconPlus,
  IconSparkles,
  IconTrash,
} from "./Icons";
import { FrostedFolderLookbook, type FolderSheet } from "./ui/frosted-folder-lookbook";

interface NotebookViewProps {
  notebook: NotebookRecord;
  books: BookRecord[];
  drafts: DraftRecord[];
  activeBrowserTab: BrowserTabSummary | null;
  theme?: "light" | "dark";
  embedded?: boolean;
  onClose?: () => void;
  onOpenInWorkspace?: () => void;
  onAddItem: (
    notebookId: string,
    item: { itemKind: NotebookItemKind; itemRef: string; title: string; meta?: string },
  ) => Promise<void>;
  onRemoveItem: (notebookId: string, itemId: string) => Promise<void>;
  onDeleteNotebook: (notebookId: string) => Promise<void>;
  onOpenBook: (bookId: string) => void;
  onOpenDraft: (draftId: string) => void;
  onOpenWebUrl: (url: string) => void;
  onAskNotebook: (notebook: NotebookRecord) => void;
}

function extractDomainLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "");
  } catch {
    return "参考网页";
  }
}

export const NotebookView: React.FC<NotebookViewProps> = ({
  notebook,
  books,
  drafts,
  activeBrowserTab,
  theme = "light",
  embedded = false,
  onClose,
  onOpenInWorkspace,
  onAddItem,
  onRemoveItem,
  onDeleteNotebook,
  onOpenBook,
  onOpenDraft,
  onOpenWebUrl,
  onAskNotebook,
}) => {
  const [pickerMode, setPickerMode] = useState<"book" | "draft" | null>(null);
  const [showFolderStage, setShowFolderStage] = useState(true);
  const [bookCovers, setBookCovers] = useState<Record<string, string>>({});

  const bookItems = useMemo(() => notebook.items.filter((i) => i.itemKind === "book"), [notebook.items]);
  const draftItems = useMemo(() => notebook.items.filter((i) => i.itemKind === "draft"), [notebook.items]);
  const webItems = useMemo(() => notebook.items.filter((i) => i.itemKind === "web"), [notebook.items]);

  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const draftsById = useMemo(() => new Map(drafts.map((d) => [d.id, d])), [drafts]);

  const linkedBookIds = new Set(bookItems.map((i) => i.itemRef));
  const linkedDraftIds = new Set(draftItems.map((i) => i.itemRef));

  const availableBooks = books.filter((b) => !linkedBookIds.has(b.id));
  const availableDrafts = drafts.filter((d) => !linkedDraftIds.has(d.id));

  const canPinWeb = Boolean(activeBrowserTab?.url && /^https?:\/\//i.test(activeBrowserTab.url));

  // Prioritize books first (real covers), then drafts, then web links for the 4 featured folder prints.
  const featuredItems = useMemo<NotebookItemRecord[]>(
    () => [...bookItems, ...draftItems, ...webItems].slice(0, 4),
    [bookItems, draftItems, webItems],
  );

  // Load cached local book covers for featured books (and drafts linked to a book).
  const featuredBookIdsKey = useMemo(() => {
    const ids = new Set<string>();
    for (const item of featuredItems) {
      if (item.itemKind === "book") {
        ids.add(item.itemRef);
      } else if (item.itemKind === "draft") {
        const draft = draftsById.get(item.itemRef);
        if (draft?.bookId) ids.add(draft.bookId);
      }
    }
    return [...ids].sort().join(",");
  }, [featuredItems, draftsById]);

  useEffect(() => {
    const ids = featuredBookIdsKey ? featuredBookIdsKey.split(",") : [];
    if (ids.length === 0) return;
    let active = true;
    const loadCovers = async () => {
      const updates: Record<string, string> = {};
      await Promise.all(
        ids.map(async (bookId) => {
          const book = booksById.get(bookId);
          const remote = book?.coverUrl && /^https?:\/\//i.test(book.coverUrl) ? book.coverUrl : "";
          const cached = await window.diandian.library.getBookCover(bookId).catch(() => null);
          const resolved = cached || remote;
          if (resolved) updates[bookId] = resolved;
        }),
      );
      if (active && Object.keys(updates).length > 0) {
        setBookCovers((prev) => ({ ...prev, ...updates }));
      }
    };
    void loadCovers();
    return () => {
      active = false;
    };
  }, [featuredBookIdsKey, booksById]);

  const folderSheets = useMemo<FolderSheet[]>(() => {
    if (featuredItems.length === 0) {
      return [
        {
          id: "guide:book",
          code: "STEP 01",
          eyebrow: "BOOK ARCHIVE",
          title: "关联第一本书目",
          detail: "把相关书目与划线装进档案袋",
          tone: "guide",
        },
        {
          id: "guide:draft",
          code: "STEP 02",
          eyebrow: "DRAFT STUDIO",
          title: "收入创作草稿",
          detail: "围绕主题沉淀文章与书评",
          tone: "draft",
        },
        {
          id: "guide:web",
          code: "STEP 03",
          eyebrow: "WEB CLIPPING",
          title: canPinWeb ? "收录当前右侧网页" : "收藏豆瓣 / 微信读书页",
          detail: canPinWeb && activeBrowserTab ? extractDomainLabel(activeBrowserTab.url) : "点上方按钮一键加入",
          tone: "web",
        },
      ];
    }

    return featuredItems.map((item, idx): FolderSheet => {
      const indexTag = String(idx + 1).padStart(2, "0");
      if (item.itemKind === "book") {
        const book = booksById.get(item.itemRef);
        const cover = bookCovers[item.itemRef];
        return {
          id: item.id,
          image: cover,
          code: `书目 ${indexTag}`,
          eyebrow: book?.author || "阅读笔记",
          title: `《${item.title}》`,
          detail: book
            ? `${book.author ? `${book.author} · ` : ""}${book.highlightCount} 条划线`
            : item.meta || "点击查看阅读笔记",
          tone: "book",
        };
      }
      if (item.itemKind === "draft") {
        const draft = draftsById.get(item.itemRef);
        const linkedCover = draft?.bookId ? bookCovers[draft.bookId] : undefined;
        return {
          id: item.id,
          image: linkedCover,
          code: `草稿 ${indexTag}`,
          eyebrow: draft?.bookTitle ? `《${draft.bookTitle}》` : "创作草稿",
          title: item.title,
          detail: draft ? `修订版 v${draft.latestRevisionNo} · 点击继续写作` : item.meta || "点击打开草稿",
          tone: "draft",
        };
      }
      const domain = extractDomainLabel(item.itemRef);
      return {
        id: item.id,
        code: `网页 ${indexTag}`,
        eyebrow: domain,
        title: item.title,
        detail: `${domain} · 点击在阅读窗打开`,
        tone: "web",
      };
    });
  }, [featuredItems, booksById, draftsById, bookCovers, canPinWeb, activeBrowserTab]);

  const handleFolderSheetClick = (sheet: FolderSheet) => {
    if (sheet.id === "guide:book") {
      setPickerMode("book");
      return;
    }
    if (sheet.id === "guide:draft") {
      setPickerMode("draft");
      return;
    }
    if (sheet.id === "guide:web") {
      if (canPinWeb && activeBrowserTab) {
        void onAddItem(notebook.id, {
          itemKind: "web",
          itemRef: activeBrowserTab.url,
          title: activeBrowserTab.title || activeBrowserTab.url,
          meta: activeBrowserTab.url,
        });
      }
      return;
    }
    const matched = featuredItems.find((item) => item.id === sheet.id);
    if (!matched) return;
    if (matched.itemKind === "book") onOpenBook(matched.itemRef);
    else if (matched.itemKind === "draft") onOpenDraft(matched.itemRef);
    else onOpenWebUrl(matched.itemRef);
  };

  const folderYear = useMemo(() => {
    const d = new Date(notebook.updatedAt || notebook.createdAt || Date.now());
    return Number.isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
  }, [notebook.updatedAt, notebook.createdAt]);

  const folderSubtitle =
    notebook.items.length === 0
      ? "点击翻开 · 收纳书目、草稿与网页"
      : [
          bookItems.length > 0 ? `${bookItems.length} 本书` : null,
          draftItems.length > 0 ? `${draftItems.length} 篇草稿` : null,
          webItems.length > 0 ? `${webItems.length} 网页` : null,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <div className={`chat-view ${embedded ? "is-embedded" : ""}`}>
      <header className={`view-header ${embedded ? "is-embedded" : ""}`}>
        <div className="view-header-left">
          <span className="nb-header-icon">{notebook.icon || "✦"}</span>
          <div className="nb-header-title-wrap">
            <div className="nb-header-title-row">
              <h1 className="view-title">{notebook.name}</h1>
              <span className="badge">{notebook.items.length} 项素材</span>
            </div>
            {notebook.description?.trim() && (
              <p className="nb-header-desc">{notebook.description.trim()}</p>
            )}
          </div>
        </div>
        <div className="view-header-right">
          <button
            type="button"
            className="btn sm primary"
            onClick={() => onAskNotebook(notebook)}
            title="将此主题空间里的全部书目、草稿与网页打包交给问点点分析"
          >
            <IconSparkles size={13} />
            <span>以此主题问点点</span>
          </button>
          {onOpenInWorkspace && (
            <button
              type="button"
              className="btn icon-only ghost"
              onClick={onOpenInWorkspace}
              title="在工作台整页打开"
            >
              <IconExternalLink size={14} />
            </button>
          )}
          <button
            type="button"
            className="btn icon-only ghost"
            onClick={() => void onDeleteNotebook(notebook.id)}
            title="删除该主题档案袋，保留原阅读笔记和草稿"
          >
            <IconTrash size={14} />
          </button>
          {onClose && (
            <button
              type="button"
              className="btn icon-only ghost"
              onClick={onClose}
              title="关闭档案袋 (Esc)"
              aria-label="关闭档案袋"
            >
              <IconClose size={14} />
            </button>
          )}
        </div>
      </header>

      <div className="studio-scroll">
        <div className="surf-doc-container nb-container">
          <div className="nb-toolbar">
            <button
              type="button"
              className={`btn sm ${pickerMode === "book" ? "soft" : "ghost"}`}
              onClick={() => setPickerMode((m) => (m === "book" ? null : "book"))}
            >
              <IconBookOpen size={13} />
              <span>+ 关联书目</span>
            </button>
            <button
              type="button"
              className={`btn sm ${pickerMode === "draft" ? "soft" : "ghost"}`}
              onClick={() => setPickerMode((m) => (m === "draft" ? null : "draft"))}
            >
              <IconPenLine size={13} />
              <span>+ 关联草稿</span>
            </button>
            {canPinWeb && activeBrowserTab && (
              <button
                type="button"
                className="btn sm ghost"
                onClick={() =>
                  void onAddItem(notebook.id, {
                    itemKind: "web",
                    itemRef: activeBrowserTab.url,
                    title: activeBrowserTab.title || activeBrowserTab.url,
                    meta: activeBrowserTab.url,
                  })
                }
              >
                <IconGlobe size={13} />
                <span>+ 收录当前右侧网页</span>
              </button>
            )}
            <button
              type="button"
              className={`btn sm nb-folder-toggle ${showFolderStage ? "soft" : "ghost"}`}
              onClick={() => setShowFolderStage((v) => !v)}
              title={showFolderStage ? "收起 3D 磨砂档案袋展示台" : "展开 3D 磨砂档案袋展示台"}
            >
              <span>{showFolderStage ? "隐藏档案袋" : "3D 档案袋"}</span>
            </button>
          </div>

          {pickerMode === "book" && (
            <div className="nb-picker-card">
              <div className="nb-picker-head">
                <span>从阅读笔记中选择要关联的书目</span>
                <button type="button" className="btn icon-only ghost" onClick={() => setPickerMode(null)}>
                  <IconClose size={13} />
                </button>
              </div>
              {availableBooks.length === 0 ? (
                <div className="nb-picker-empty">阅读笔记中暂无可关联的书目。</div>
              ) : (
                <div className="nb-picker-list">
                  {availableBooks.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      className="nb-picker-item"
                      onClick={() =>
                        void onAddItem(notebook.id, {
                          itemKind: "book",
                          itemRef: b.id,
                          title: b.title,
                          meta: `${b.author ? `${b.author} · ` : ""}${b.highlightCount} 条划线`,
                        })
                      }
                    >
                      <IconBookOpen size={13} />
                      <span className="nb-picker-title">《{b.title}》</span>
                      <span className="nb-picker-meta">{b.highlightCount} 条划线</span>
                      <IconPlus size={12} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {pickerMode === "draft" && (
            <div className="nb-picker-card">
              <div className="nb-picker-head">
                <span>选择要加入此主题的创作草稿</span>
                <button type="button" className="btn icon-only ghost" onClick={() => setPickerMode(null)}>
                  <IconClose size={13} />
                </button>
              </div>
              {availableDrafts.length === 0 ? (
                <div className="nb-picker-empty">草稿箱里的文章都已收录或暂为空。</div>
              ) : (
                <div className="nb-picker-list">
                  {availableDrafts.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="nb-picker-item"
                      onClick={() =>
                        void onAddItem(notebook.id, {
                          itemKind: "draft",
                          itemRef: d.id,
                          title: d.title,
                          meta: `v${d.latestRevisionNo}`,
                        })
                      }
                    >
                      <IconFileText size={13} />
                      <span className="nb-picker-title">{d.title}</span>
                      <span className="nb-picker-meta">v{d.latestRevisionNo}</span>
                      <IconPlus size={12} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3D Interactive Frosted Folder Showcase for this Topic Space */}
          {showFolderStage && (
            <section className={`nb-folder-stage ${theme === "dark" ? "is-dark" : "is-light"}`} aria-label="主题档案袋 3D 预览">
              <FrostedFolderLookbook
                key={notebook.id}
                title={notebook.name}
                subtitle={folderSubtitle}
                line={`主题档案袋 · ${folderYear}`}
                footer={notebook.items.length > 0 ? `共 ${notebook.items.length} 项素材` : "点点读书"}
                wordmark="Folio"
                sheets={folderSheets}
                openLabel={notebook.items.length > 0 ? "翻开档案袋" : "翻开引导卡"}
                closeLabel="合上档案袋"
                tint={theme === "dark" ? "#5bc2d6" : "#6ea8ff"}
                paper={theme === "dark" ? "#eef4f8" : "#f8fbff"}
                background={theme === "dark" ? "#090d14" : "#111f35"}
                onSheetClick={handleFolderSheetClick}
                height={embedded ? "320px" : "400px"}
              />
              {notebook.items.length > 4 && (
                <div className="nb-folder-overflow-badge">
                  档案袋展示前 4 项精选，完整 {notebook.items.length} 项见下方清单
                </div>
              )}
            </section>
          )}

          {notebook.items.length === 0 ? (
            <div className="muted-box" style={{ padding: "20px 18px" }}>
              <div style={{ fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>
                把同一主题的书、草稿与网页收纳进这个档案袋
              </div>
              <div>
                点击上方按钮或翻开档案袋内的引导卡，将书目、文章与参考页加入「{notebook.name}」；打开「问点点」时会自动打包整个主题作为跨书上下文。
              </div>
            </div>
          ) : (
            <div className="nb-sections">
              {bookItems.length > 0 && (
                <section className="nb-section">
                  <div className="nb-section-label">
                    <IconBookOpen size={12} />
                    <span>关联书目 ({bookItems.length})</span>
                  </div>
                  <div className="nb-grid">
                    {bookItems.map((item) => (
                      <div key={item.id} className="nb-item-card" onClick={() => onOpenBook(item.itemRef)}>
                        <div className="nb-item-icon book">
                          <IconBookOpen size={14} />
                        </div>
                        <div className="nb-item-text">
                          <div className="nb-item-title">《{item.title}》</div>
                          {item.meta && <div className="nb-item-meta">{item.meta}</div>}
                        </div>
                        <button
                          type="button"
                          className="nb-item-remove"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onRemoveItem(notebook.id, item.id);
                          }}
                          title="移出主题空间"
                        >
                          <IconClose size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {draftItems.length > 0 && (
                <section className="nb-section">
                  <div className="nb-section-label">
                    <IconPenLine size={12} />
                    <span>主题草稿 ({draftItems.length})</span>
                  </div>
                  <div className="nb-grid">
                    {draftItems.map((item) => (
                      <div key={item.id} className="nb-item-card" onClick={() => onOpenDraft(item.itemRef)}>
                        <div className="nb-item-icon draft">
                          <IconFileText size={14} />
                        </div>
                        <div className="nb-item-text">
                          <div className="nb-item-title">{item.title}</div>
                          {item.meta && <div className="nb-item-meta">{item.meta}</div>}
                        </div>
                        <button
                          type="button"
                          className="nb-item-remove"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onRemoveItem(notebook.id, item.id);
                          }}
                          title="移出主题空间"
                        >
                          <IconClose size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {webItems.length > 0 && (
                <section className="nb-section">
                  <div className="nb-section-label">
                    <IconGlobe size={12} />
                    <span>收录网页与参考页 ({webItems.length})</span>
                  </div>
                  <div className="nb-grid">
                    {webItems.map((item) => (
                      <div key={item.id} className="nb-item-card" onClick={() => onOpenWebUrl(item.itemRef)}>
                        <div className="nb-item-icon web">
                          <IconGlobe size={14} />
                        </div>
                        <div className="nb-item-text">
                          <div className="nb-item-title">{item.title}</div>
                          <div className="nb-item-meta">{item.meta || item.itemRef}</div>
                        </div>
                        <button
                          type="button"
                          className="nb-item-remove"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onRemoveItem(notebook.id, item.id);
                          }}
                          title="移出主题空间"
                        >
                          <IconClose size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
