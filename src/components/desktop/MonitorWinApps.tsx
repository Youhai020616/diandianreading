import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getBrowserSearchEngine,
  loadBrowserSearchEngineId,
  resolveBrowserOmniboxInput,
  subscribeBrowserSearchEngine,
  type BrowserSearchEngineId,
} from "../../app/browserOmnibox";
import { EpubSurface, type EpubSurfaceHandle } from "../../reader/EpubSurface";
import { resolveReaderColors } from "../../reader/themes";
import type { ReaderAppearance } from "../../reader/types";
import { MarkdownText } from "../MarkdownText";
import {
  CHAT_SESSIONS_SYNC_EVENT,
  deriveSessionTitle,
  formatSessionTime,
  getActiveAgentTurnOwner,
  normalizeDisplayTools,
  setActiveAgentTurnOwner,
  summarizeToolTrace,
  type ChatMessage,
  type ChatSessionsSyncDetail,
} from "../askPanel/askPanelShared";
import type {
  AgentEvent,
  BookRecord,
  BrowserStateSnapshot,
  ChatSessionSummary,
  DownloadedBookFile,
  DraftRecord,
  HighlightRecord,
  NotebookRecord,
  OpenReaderBook,
  PublicModelSettings,
  ZlibBookItem,
} from "../../types/desktop";

/* ==================== 1. In-Monitor Live Reading Browser (Electron WebContentsView) ==================== */

interface WinBrowserAppProps {
  active: boolean;
  onOpenExternalFull(): void;
}

const QUICK_SITES = [
  { label: "微信读书", url: "https://weread.qq.com/" },
  { label: "豆瓣读书", url: "https://book.douban.com/" },
  { label: "知乎", url: "https://www.zhihu.com/" },
] as const;

export const WinBrowserApp: React.FC<WinBrowserAppProps> = ({ active, onOpenExternalFull }) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const lastBoundsRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);

  const [browserState, setBrowserState] = useState<BrowserStateSnapshot | null>(null);
  const [urlInput, setUrlInput] = useState("https://weread.qq.com/");
  const [searchEngineId, setSearchEngineId] = useState<BrowserSearchEngineId>(() => loadBrowserSearchEngineId());
  const activeEngine = getBrowserSearchEngine(searchEngineId);

  useEffect(() => subscribeBrowserSearchEngine(setSearchEngineId), []);

  useEffect(() => {
    let alive = true;
    void window.diandian.browser
      .getState()
      .then((snap) => {
        if (!alive) return;
        setBrowserState(snap);
        const tab = snap.tabs.find((t) => t.id === snap.activeTabId) ?? snap.tabs[0];
        if (tab?.url) setUrlInput(tab.url);
      })
      .catch(() => undefined);

    const off = window.diandian.browser.onStateChanged((snap) => {
      if (!alive) return;
      setBrowserState(snap);
      const tab = snap.tabs.find((t) => t.id === snap.activeTabId) ?? snap.tabs[0];
      if (tab?.url) setUrlInput(tab.url);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  // Sync native Electron WebContentsView strictly into this Win10 browser window's inner viewport
  useEffect(() => {
    const el = viewportRef.current;
    if (!active || !el) {
      lastBoundsRef.current = null;
      void window.diandian.browser.setVisible(false).catch(() => undefined);
      return;
    }

    let rafId = 0;
    let disposed = false;

    const pushBounds = () => {
      if (disposed || !viewportRef.current) return;
      const r = viewportRef.current.getBoundingClientRect();
      const next = {
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.max(0, Math.round(r.width)),
        height: Math.max(0, Math.round(r.height)),
      };
      if (next.width < 80 || next.height < 60) return;
      const prev = lastBoundsRef.current;
      if (
        !prev ||
        Math.abs(prev.x - next.x) >= 1 ||
        Math.abs(prev.y - next.y) >= 1 ||
        Math.abs(prev.width - next.width) >= 1 ||
        Math.abs(prev.height - next.height) >= 1
      ) {
        lastBoundsRef.current = next;
        window.diandian.browser.setBounds(next);
      }
    };

    const scheduleSync = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        pushBounds();
      });
    };

    window.diandian.browser.setSuppressed(false);
    pushBounds();
    void window.diandian.browser.setVisible(true).catch(() => undefined);

    const settleTimer = window.setTimeout(pushBounds, 120);
    const ro = new ResizeObserver(scheduleSync);
    ro.observe(el);
    window.addEventListener("resize", scheduleSync);

    return () => {
      disposed = true;
      window.clearTimeout(settleTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("resize", scheduleSync);
      lastBoundsRef.current = null;
      void window.diandian.browser.setVisible(false).catch(() => undefined);
    };
  }, [active]);

  const activeTab = useMemo(() => {
    if (!browserState) return null;
    return browserState.tabs.find((t) => t.id === browserState.activeTabId) ?? browserState.tabs[0] ?? null;
  }, [browserState]);

  const navigateUrl = (raw: string) => {
    try {
      const resolved = resolveBrowserOmniboxInput(raw, searchEngineId);
      if (!resolved) return;
      setUrlInput(resolved.url);
      void window.diandian.browser.openUrl(resolved.url, false).catch(() => undefined);
    } catch {
      // Ignore disallowed non-HTTP schemes in monitor mini-browser.
    }
  };

  return (
    <div className="win10-app-pane">
      <div className="win10-browser-bar">
        <div className="win10-browser-nav">
          <button
            type="button"
            className="win10-mini-btn"
            disabled={!activeTab?.canGoBack}
            onClick={() => void window.diandian.browser.navigate("back")}
            title="后退"
          >
            ←
          </button>
          <button
            type="button"
            className="win10-mini-btn"
            disabled={!activeTab?.canGoForward}
            onClick={() => void window.diandian.browser.navigate("forward")}
            title="前进"
          >
            →
          </button>
          <button
            type="button"
            className="win10-mini-btn"
            onClick={() => void window.diandian.browser.navigate("reload")}
            title="刷新"
          >
            ↻
          </button>
        </div>

        <form
          className="win10-browser-url-form"
          onSubmit={(e) => {
            e.preventDefault();
            navigateUrl(urlInput);
          }}
        >
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            placeholder={`用${activeEngine.shortLabel}搜索，或输入网址…`}
            className="win10-browser-url-input"
            spellCheck={false}
          />
        </form>

        <div className="win10-browser-quick">
          {QUICK_SITES.map((site) => (
            <button
              key={site.url}
              type="button"
              className="win10-mini-btn"
              onClick={() => navigateUrl(site.url)}
            >
              {site.label}
            </button>
          ))}
          <button
            type="button"
            className="win10-mini-btn"
            onClick={onOpenExternalFull}
            title="切到主工作区大窗口阅读"
          >
            ↗ 全屏
          </button>
        </div>
      </div>

      <div ref={viewportRef} className="win10-browser-viewport">
        {!active ? (
          <div className="win10-browser-paused">
            <span>网页已暂停显示（关闭开始菜单或点击此窗口继续浏览）</span>
          </div>
        ) : activeTab?.isLoading ? (
          <div className="win10-browser-paused">
            <span>正在加载网页：{activeTab.url}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
};

/* ==================== 2. In-Monitor Local EPUB Reader ==================== */

interface WinReaderAppProps {
  file: DownloadedBookFile;
  appDark: boolean;
  onOpenExternalFull(): void;
}

export const WinReaderApp: React.FC<WinReaderAppProps> = ({ file, appDark, onOpenExternalFull }) => {
  const surfaceRef = useRef<EpubSurfaceHandle | null>(null);
  const [bookData, setBookData] = useState<OpenReaderBook | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chapterLabel, setChapterLabel] = useState("");
  const [progressPct, setProgressPct] = useState(0);
  const [paperDark, setPaperDark] = useState(appDark);
  const [fontSize, setFontSize] = useState(16);

  const isEpub = /\.epub$/i.test(file.fileName);

  useEffect(() => {
    if (!isEpub) {
      setLoading(false);
      setBookData(null);
      setError(`当前格式（${file.format || "非 EPUB"}）暂不支持屏幕内嵌排版，可点击右上角全屏打开。`);
      return;
    }

    let alive = true;
    setLoading(true);
    setError(null);
    void window.diandian.reader
      .open(file.filePath)
      .then((opened) => {
        if (!alive) return;
        setBookData(opened);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "电子书读取失败");
        setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [file.filePath, file.format, isEpub]);

  const appearance = useMemo<ReaderAppearance>(() => {
    const mode = paperDark ? "dark" : "light";
    return {
      theme: "sepia",
      mode,
      texture: "none",
      fontFamily: "serif",
      fontSize,
      lineHeight: 1.72,
      columns: 1,
      colors: resolveReaderColors("sepia", mode, paperDark),
    };
  }, [paperDark, fontSize]);

  return (
    <div className="win10-app-pane">
      <div className="win10-app-toolbar">
        <span className="win10-toolbar-title">
          {chapterLabel || file.fileName.replace(/\.epub$/i, "")}
          {progressPct > 0 ? ` · ${Math.round(progressPct * 100)}%` : ""}
        </span>
        <div className="win10-app-toolbar-actions">
          <button type="button" className="win10-mini-btn" onClick={() => surfaceRef.current?.prev()}>
            上一页
          </button>
          <button type="button" className="win10-mini-btn" onClick={() => surfaceRef.current?.next()}>
            下一页
          </button>
          <button type="button" className="win10-mini-btn" onClick={() => setFontSize((s) => Math.max(13, s - 1))}>
            A-
          </button>
          <button type="button" className="win10-mini-btn" onClick={() => setFontSize((s) => Math.min(22, s + 1))}>
            A+
          </button>
          <button type="button" className="win10-mini-btn" onClick={() => setPaperDark((v) => !v)}>
            {paperDark ? "暖纸" : "夜读"}
          </button>
          <button type="button" className="win10-mini-btn" onClick={onOpenExternalFull} title="切到主工作区全屏精读">
            ↗ 全屏
          </button>
        </div>
      </div>

      <div className="win10-reader-stage">
        {loading && <div className="win10-empty">正在打开电子书…</div>}
        {!loading && error && (
          <div className="win10-empty">
            <div>{error}</div>
            <button type="button" className="win10-mini-btn primary" onClick={onOpenExternalFull}>
              在主阅读器中打开
            </button>
          </div>
        )}
        {!loading && !error && bookData && (
          <EpubSurface
            ref={surfaceRef}
            bytes={bookData.bytes}
            initialLocator={bookData.location || null}
            appearance={appearance}
            highlights={bookData.annotations.map((a) => ({
              locator: a.cfi,
              isHighlighted: a.isHighlighted,
              color: a.color,
            }))}
            onReady={() => undefined}
            onRelocate={(loc) => {
              if (loc.chapter) setChapterLabel(loc.chapter);
              setProgressPct(loc.fraction);
            }}
            onSelection={() => undefined}
            onFootnote={() => undefined}
            onError={(msg) => setError(msg)}
          />
        )}
      </div>
    </div>
  );
};

/* ==================== 3. In-Monitor 2-Pane Reading Notes Explorer ==================== */

interface WinNotesAppProps {
  books: BookRecord[];
  notebooks: NotebookRecord[];
  initialBookId: string | null;
  onOpenExternalFull(): void;
}

export const WinNotesApp: React.FC<WinNotesAppProps> = ({
  books,
  notebooks,
  initialBookId,
  onOpenExternalFull,
}) => {
  const [selectedBookId, setSelectedBookId] = useState<string | null>(
    () => initialBookId ?? books[0]?.id ?? null,
  );
  const [highlights, setHighlights] = useState<HighlightRecord[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialBookId) setSelectedBookId(initialBookId);
  }, [initialBookId]);

  useEffect(() => {
    if (!selectedBookId) {
      setHighlights([]);
      return;
    }
    let alive = true;
    setLoading(true);
    void window.diandian.library
      .listHighlights(selectedBookId)
      .then((items) => {
        if (!alive) return;
        setHighlights(items);
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setHighlights([]);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedBookId]);

  const selectedBook = books.find((b) => b.id === selectedBookId) ?? null;

  return (
    <div className="win10-app-pane">
      <div className="win10-app-toolbar">
        <span>阅读笔记 · {books.length} 本书 / {notebooks.length} 个主题空间</span>
        <button type="button" className="win10-mini-btn" onClick={onOpenExternalFull}>
          ↗ 主界面打开
        </button>
      </div>
      <div className="win10-split-pane">
        <div className="win10-split-left">
          {books.length === 0 ? (
            <div className="win10-empty">暂无书目</div>
          ) : (
            books.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`win10-split-item ${selectedBookId === b.id ? "active" : ""}`}
                onClick={() => setSelectedBookId(b.id)}
              >
                <span className="win10-split-item-title">{b.title}</span>
                <span className="win10-split-item-sub">{b.highlightCount} 条划线</span>
              </button>
            ))
          )}
        </div>

        <div className="win10-split-right">
          {!selectedBook ? (
            <div className="win10-empty">点击左侧书目查看划线与读书笔记</div>
          ) : loading ? (
            <div className="win10-empty">正在读取《{selectedBook.title}》的划线…</div>
          ) : highlights.length === 0 ? (
            <div className="win10-empty">《{selectedBook.title}》暂时还没有同步划线</div>
          ) : (
            <div className="win10-highlight-list">
              <div className="win10-highlight-bookhead">
                <strong>《{selectedBook.title}》</strong>
                <span>{selectedBook.author || "未知作者"} · {highlights.length} 条摘录</span>
              </div>
              {highlights.map((h) => (
                <div key={h.id} className="win10-highlight-card">
                  {h.chapter && <div className="win10-highlight-chapter">{h.chapter}</div>}
                  <p className="win10-highlight-quote">{h.quote}</p>
                  {h.note && <div className="win10-highlight-note">想法：{h.note}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== 4. In-Monitor 2-Pane Markdown Drafts Editor ==================== */

interface WinDraftsAppProps {
  drafts: DraftRecord[];
  onOpenExternalFull(): void;
}

export const WinDraftsApp: React.FC<WinDraftsAppProps> = ({ drafts, onOpenExternalFull }) => {
  const [localDrafts, setLocalDrafts] = useState<DraftRecord[]>(drafts);
  const [selectedId, setSelectedId] = useState<string | null>(() => drafts[0]?.id ?? null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setLocalDrafts(drafts);
  }, [drafts]);

  useEffect(() => {
    if (!selectedId) {
      setTitle("");
      setContent("");
      return;
    }
    const existing = localDrafts.find((d) => d.id === selectedId);
    if (existing) {
      setTitle(existing.title);
      setContent(existing.latestContent ?? "");
    }
    let alive = true;
    void window.diandian.drafts
      .get(selectedId)
      .then((full) => {
        if (!alive || !full) return;
        setTitle(full.title);
        setContent(full.latestContent ?? "");
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [selectedId, localDrafts]);

  const handleSave = async () => {
    if (!selectedId) return;
    setSaving(true);
    try {
      const updated = await window.diandian.drafts.appendRevision({
        draftId: selectedId,
        title: title.trim() || "未命名草稿",
        authorKind: "human",
        content,
      });
      setLocalDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
      setSavedNotice("已保存 ✓");
      window.setTimeout(() => setSavedNotice(null), 1600);
    } finally {
      setSaving(false);
    }
  };

  const handleNewDraft = async () => {
    setSaving(true);
    try {
      const created = await window.diandian.drafts.create({
        title: "书房随笔",
        kind: "note",
        authorKind: "human",
        content: "",
      });
      setLocalDrafts((prev) => [created, ...prev]);
      setSelectedId(created.id);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="win10-app-pane">
      <div className="win10-app-toolbar">
        <span>创作草稿箱 · {localDrafts.length} 篇文稿</span>
        <div className="win10-app-toolbar-actions">
          <button
            type="button"
            className="win10-mini-btn primary"
            onClick={() => void handleNewDraft()}
            disabled={saving}
          >
            + 新建草稿
          </button>
          <button type="button" className="win10-mini-btn" onClick={onOpenExternalFull}>
            ↗ 主工作台
          </button>
        </div>
      </div>

      <div className="win10-split-pane">
        <div className="win10-split-left">
          {localDrafts.length === 0 ? (
            <div className="win10-empty">暂无草稿</div>
          ) : (
            localDrafts.map((d) => (
              <button
                key={d.id}
                type="button"
                className={`win10-split-item ${selectedId === d.id ? "active" : ""}`}
                onClick={() => setSelectedId(d.id)}
              >
                <span className="win10-split-item-title">{d.title || "未命名草稿"}</span>
                <span className="win10-split-item-sub">{d.bookTitle || d.kind}</span>
              </button>
            ))
          )}
        </div>

        <div className="win10-split-right win10-draft-editor">
          {!selectedId ? (
            <div className="win10-empty">点击左侧草稿开始编辑，或点上方「+ 新建草稿」</div>
          ) : (
            <>
              <div className="win10-draft-head">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="草稿标题…"
                  className="win10-draft-title-input"
                />
                <button
                  type="button"
                  className="win10-mini-btn primary"
                  disabled={saving}
                  onClick={() => void handleSave()}
                >
                  {savedNotice || (saving ? "保存中…" : "保存")}
                </button>
              </div>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="在这里直接撰写书评、摘录与思考…"
                className="win10-draft-textarea"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== 5. In-Monitor Streaming 「问点点」 AI Chat ==================== */

interface WinAiAppProps {
  onOpenExternalFull(): void;
}

const AI_QUICK_PROMPTS = [
  "梳理一下我最近书架里的几本书，帮我推荐下一本该读什么",
  "帮我从最近的读书笔记里提炼 3 个值得写成书评的观点",
] as const;

function latestReasoningLine(reasoning: string): string {
  const lines = reasoning
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const last = lines[lines.length - 1] ?? "";
  return last.length > 72 ? `${last.slice(0, 72)}…` : last;
}

export const WinAiApp: React.FC<WinAiAppProps> = ({ onOpenExternalFull }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [running, setRunning] = useState(false);
  const [engineDetail, setEngineDetail] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [modelSettings, setModelSettings] = useState<PublicModelSettings | null>(null);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const activeAssistantIdRef = useRef<string | null>(null);
  const currentSessionIdRef = useRef<string | null>(null);
  const harnessSessionIdRef = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const pendingPersistRef = useRef<{ sid: string | null; hid?: string | null; exclude?: string } | null>(null);
  const composingRef = useRef(false);

  currentSessionIdRef.current = currentSessionId;

  const refreshSessions = useCallback(async () => {
    try {
      const list = await window.diandian.agent.listSessions(25);
      setSessions(list);
    } catch {
      // Non-fatal
    }
  }, []);

  const persistMessages = useCallback(
    (nextMessages: ChatMessage[], explicitSessionId?: string | null, explicitHarnessId?: string | null) => {
      if (nextMessages.length === 0) return;
      const sid = explicitSessionId ?? currentSessionIdRef.current ?? `chat_${Date.now()}`;
      if (sid !== currentSessionIdRef.current) {
        currentSessionIdRef.current = sid;
        setCurrentSessionId(sid);
      }
      const hid =
        explicitHarnessId !== undefined
          ? explicitHarnessId ?? ""
          : harnessSessionIdRef.current ?? "";
      const title = deriveSessionTitle(nextMessages);
      void window.diandian.agent
        .saveSession({
          id: sid,
          title,
          harnessSessionId: hid,
          contextLabel: "3D 书房电脑",
          messages: nextMessages.map((m) => ({
            id: m.id,
            role: m.role,
            text: m.text,
            reasoning: m.reasoning ?? "",
            contexts: m.contexts ?? [],
            tools: m.tools ?? [],
          })),
        })
        .then(() => {
          void refreshSessions();
          window.dispatchEvent(new CustomEvent<ChatSessionsSyncDetail>(CHAT_SESSIONS_SYNC_EVENT));
        })
        .catch(() => undefined);
    },
    [refreshSessions],
  );

  useEffect(() => {
    let alive = true;
    void window.diandian.settings
      .getModel()
      .then((cfg) => {
        if (alive) setModelSettings(cfg);
      })
      .catch(() => undefined);
    void refreshSessions();
    return () => {
      alive = false;
      if (getActiveAgentTurnOwner() === "monitor") {
        setActiveAgentTurnOwner("main");
      }
    };
  }, [refreshSessions]);

  useEffect(() => {
    const job = pendingPersistRef.current;
    if (!job) return;
    pendingPersistRef.current = null;
    persistMessages(job.exclude ? messages.filter((m) => m.id !== job.exclude) : messages, job.sid, job.hid);
  }, [messages, persistMessages]);

  useEffect(() => {
    if (!running) {
      setElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.max(1, Math.floor((Date.now() - startedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    const off = window.diandian.agent.onEvent((ev: AgentEvent) => {
      if (ev.kind === "engine-state") {
        if (ev.state === "booting" || ev.state === "error") {
          setEngineDetail(ev.detail || (ev.state === "booting" ? "正在启动 AI 引擎…" : "引擎状态异常"));
        } else if (ev.state === "ready") {
          setEngineDetail(null);
        }
        return;
      }
      if (ev.kind === "status") {
        setRunning(ev.running);
        if (ev.running) {
          sendingRef.current = false;
        } else {
          sendingRef.current = false;
          setEngineDetail(null);
          activeAssistantIdRef.current = null;
          setMessages((prev) =>
            prev.some((m) => m.streaming || m.tools?.some((t) => t.status === "running"))
              ? prev.map((m) =>
                  m.streaming || m.tools?.some((t) => t.status === "running")
                    ? {
                        ...m,
                        streaming: false,
                        ...(m.tools ? { tools: m.tools.map((t) => ({ ...t, status: "done" as const })) } : {}),
                      }
                    : m,
                )
              : prev,
          );
        }
        return;
      }
      if (ev.kind === "session-reset") {
        activeAssistantIdRef.current = null;
        return;
      }
      if (getActiveAgentTurnOwner() !== "monitor") {
        return;
      }
      if (ev.kind === "stream") {
        const targetId = activeAssistantIdRef.current;
        if (!targetId) return;
        setEngineDetail(null);
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== targetId) return m;
            if (ev.streamRole === "reasoning") {
              return { ...m, reasoning: `${m.reasoning ?? ""}${ev.text}` };
            }
            return { ...m, text: `${m.text}${ev.text}` };
          }),
        );
        return;
      }
      if (ev.kind === "tool") {
        const targetId = activeAssistantIdRef.current;
        if (!targetId) return;
        setEngineDetail(null);
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== targetId) return m;
            const tools = [...(m.tools ?? [])];
            let nextText = m.text;
            let nextReasoning = m.reasoning;

            if (ev.phase === "start") {
              const trimmedDraft = nextText.trim();
              if (trimmedDraft.length > 0 && trimmedDraft.length <= 240) {
                nextReasoning = nextReasoning
                  ? `${nextReasoning.trimEnd()}\n\n${trimmedDraft}`
                  : trimmedDraft;
                nextText = "";
              }
              tools.push({
                ...(ev.callId ? { callId: ev.callId } : {}),
                name: ev.name,
                status: "running",
              });
            } else {
              let idx = -1;
              if (ev.callId) {
                idx = tools.findIndex((t) => t.callId === ev.callId && t.status === "running");
              }
              if (idx < 0 && ev.name && ev.name !== "tool") {
                idx = tools.findIndex((t) => t.name === ev.name && t.status === "running");
              }
              if (idx < 0) {
                idx = tools.findIndex((t) => t.status === "running");
              }
              if (idx >= 0) {
                const existing = tools[idx]!;
                tools[idx] = {
                  ...existing,
                  name: existing.name && existing.name !== "tool" ? existing.name : ev.name,
                  status: "done",
                };
              } else if (ev.name && ev.name !== "tool") {
                tools.push({
                  ...(ev.callId ? { callId: ev.callId } : {}),
                  name: ev.name,
                  status: "done",
                });
              }
            }
            return { ...m, text: nextText, reasoning: nextReasoning, tools };
          }),
        );
        return;
      }
      if (ev.kind === "final") {
        const targetId = activeAssistantIdRef.current;
        activeAssistantIdRef.current = null;
        setRunning(false);
        setEngineDetail(null);
        if (ev.sessionId) {
          harnessSessionIdRef.current = ev.sessionId;
        }
        pendingPersistRef.current = {
          sid: currentSessionIdRef.current,
          hid: ev.sessionId ?? harnessSessionIdRef.current,
        };
        setMessages((prev) => {
          if (!targetId) {
            return ev.finalResponse
              ? [...prev, { id: `a_${Date.now()}`, role: "assistant", text: ev.finalResponse, streaming: false }]
              : prev;
          }
          return prev.map((m) => {
            if (m.id !== targetId) return m;
            const finalText = (ev.finalResponse || "").trim();
            const streamed = m.text.trim();
            const useFinal =
              Boolean(finalText) &&
              (!streamed ||
                finalText.startsWith(streamed) ||
                streamed.endsWith(finalText) ||
                finalText.length >= streamed.length * 0.55);
            const nextText = useFinal ? finalText : m.text || finalText;
            const doneTools = m.tools?.map((t) => ({ ...t, status: "done" as const }));
            return {
              ...m,
              text: nextText,
              ...(doneTools ? { tools: doneTools } : {}),
              streaming: false,
            };
          });
        });
        return;
      }
      if (ev.kind === "error") {
        setRunning(false);
        sendingRef.current = false;
        setEngineDetail(null);
        activeAssistantIdRef.current = null;
        if (ev.sessionId) {
          harnessSessionIdRef.current = ev.sessionId;
        }
        pendingPersistRef.current = {
          sid: currentSessionIdRef.current,
          hid: ev.sessionId ?? harnessSessionIdRef.current,
        };
        setMessages((prev) => [
          ...prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
          { id: `sys_${Date.now()}`, role: "system", text: ev.message },
        ]);
      }
    });
    return off;
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, engineDetail]);

  const sendPrompt = (text: string) => {
    const clean = text.trim();
    if (!clean || running || sendingRef.current) return;

    if (modelSettings && !modelSettings.hasApiKey) {
      setMessages((prev) => [
        ...prev,
        {
          id: `sys_${Date.now()}`,
          role: "system",
          text: "尚未配置模型 API Key，请先点击主界面的「模型设置」填入 DeepSeek 或 OpenAI 兼容 Key。",
        },
      ]);
      return;
    }

    const sid = currentSessionIdRef.current ?? `chat_${Date.now()}`;
    const isFreshSession = !currentSessionIdRef.current;
    if (isFreshSession) {
      currentSessionIdRef.current = sid;
      setCurrentSessionId(sid);
      harnessSessionIdRef.current = null;
    }

    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: "user", text: clean };
    const assistantId = `a_${Date.now() + 1}`;
    setActiveAgentTurnOwner("monitor");
    activeAssistantIdRef.current = assistantId;
    sendingRef.current = true;
    setRunning(true);
    setHistoryOpen(false);
    setInput("");

    pendingPersistRef.current = { sid, exclude: assistantId };
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: "assistant", text: "", reasoning: "", tools: [], streaming: true },
    ]);

    void window.diandian.agent
      .send(clean, {
        newSession: isFreshSession,
        sessionId: isFreshSession ? null : harnessSessionIdRef.current,
      })
      .catch((err: unknown) => {
        activeAssistantIdRef.current = null;
        sendingRef.current = false;
        setRunning(false);
        setEngineDetail(null);
        const msg = err instanceof Error ? err.message : "发送失败，请检查模型配置";
        pendingPersistRef.current = { sid };
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== assistantId),
          { id: `sys_${Date.now()}`, role: "system", text: msg },
        ]);
      });
  };

  const handleNewChat = async () => {
    if (running) return;
    if (messages.length > 0 && currentSessionIdRef.current) {
      persistMessages(messages, currentSessionIdRef.current, harnessSessionIdRef.current);
    }
    await window.diandian.agent.reset();
    activeAssistantIdRef.current = null;
    currentSessionIdRef.current = null;
    harnessSessionIdRef.current = null;
    setCurrentSessionId(null);
    setMessages([]);
    setHistoryOpen(false);
  };

  const handleOpenSession = async (sessionId: string) => {
    if (running) return;
    try {
      const detail = await window.diandian.agent.getSession(sessionId);
      if (!detail) return;
      currentSessionIdRef.current = detail.id;
      harnessSessionIdRef.current = detail.harnessSessionId || null;
      activeAssistantIdRef.current = null;
      setCurrentSessionId(detail.id);
      setMessages(
        detail.messages.map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
          reasoning: m.reasoning || undefined,
          contexts: m.contexts.length > 0 ? m.contexts : undefined,
          tools: m.tools.length > 0 ? m.tools : undefined,
          streaming: false,
        })),
      );
      await window.diandian.agent.selectSession(detail.harnessSessionId || null);
      setHistoryOpen(false);
    } catch {
      // Ignore load failure
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleOpenExternal = () => {
    if (currentSessionIdRef.current) {
      window.dispatchEvent(
        new CustomEvent<ChatSessionsSyncDetail>(CHAT_SESSIONS_SYNC_EVENT, {
          detail: { openSessionId: currentSessionIdRef.current },
        }),
      );
    }
    onOpenExternalFull();
  };

  return (
    <div className="win10-app-pane win10-ai-pane">
      <div className="win10-app-toolbar">
        <span className="win10-toolbar-title">
          问点点 AI{modelSettings?.model ? ` · ${modelSettings.model}` : ""}
        </span>
        <div className="win10-app-toolbar-actions">
          <button
            type="button"
            className="win10-mini-btn"
            disabled={running}
            onClick={() => void handleNewChat()}
            title="开启新对话"
          >
            + 新对话
          </button>
          <button
            type="button"
            className={`win10-mini-btn ${historyOpen ? "primary" : ""}`}
            onClick={() => {
              if (!historyOpen) void refreshSessions();
              setHistoryOpen((v) => !v);
            }}
            title="查看历史对话"
          >
            历史{sessions.length > 0 ? ` (${sessions.length})` : ""}
          </button>
          {running && (
            <button
              type="button"
              className="win10-mini-btn"
              onClick={() => void window.diandian.agent.stop()}
            >
              停止
            </button>
          )}
          <button type="button" className="win10-mini-btn" onClick={handleOpenExternal}>
            ↗ 全屏对话
          </button>
        </div>
      </div>

      {historyOpen && (
        <div className="win10-ai-history-drawer">
          {sessions.length === 0 ? (
            <div className="win10-ai-history-empty">暂无历史对话</div>
          ) : (
            sessions.slice(0, 14).map((s) => (
              <button
                key={s.id}
                type="button"
                className={`win10-ai-history-row ${s.id === currentSessionId ? "active" : ""}`}
                onClick={() => void handleOpenSession(s.id)}
              >
                <span className="win10-ai-history-title">{s.title}</span>
                <span className="win10-ai-history-time">{formatSessionTime(s.updatedAt)}</span>
              </button>
            ))
          )}
        </div>
      )}

      <div ref={scrollRef} className="win10-ai-thread">
        {messages.length === 0 ? (
          <div className="win10-ai-empty">
            <div className="win10-ai-empty-title">✦ 直接在书房电脑里和点点聊书</div>
            <div className="win10-ai-empty-sub">
              已接入本地书库、划线笔记与当前阅读上下文，支持实时查阅与深度思考
            </div>
            <div className="win10-ai-prompts">
              {AI_QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="win10-ai-prompt-chip"
                  onClick={() => sendPrompt(q)}
                >
                  {q}
                </button>
              ))}
            </div>
            {sessions.length > 0 && (
              <button
                type="button"
                className="win10-ai-resume-btn"
                onClick={() => void handleOpenSession(sessions[0]!.id)}
              >
                继续上次对话：{sessions[0]!.title}
              </button>
            )}
          </div>
        ) : (
          messages.map((m) => {
            if (m.role === "user") {
              return (
                <div key={m.id} className="win10-ai-msg is-user">
                  <div className="win10-ai-bubble">{m.text}</div>
                </div>
              );
            }
            if (m.role === "system") {
              return (
                <div key={m.id} className="win10-ai-msg is-system">
                  <div className="win10-ai-bubble is-error">{m.text}</div>
                </div>
              );
            }

            const displayTools = normalizeDisplayTools(m.tools, Boolean(m.streaming));
            const trace =
              displayTools.length > 0 ? summarizeToolTrace(displayTools, Boolean(m.streaming)) : null;
            const reasoningPreview = m.reasoning ? latestReasoningLine(m.reasoning) : "";

            return (
              <div key={m.id} className="win10-ai-msg is-assistant">
                <div className="win10-ai-bubble">
                  {trace && (
                    <details className={`win10-ai-trace ${trace.isActive ? "is-active" : ""}`}>
                      <summary className="win10-ai-trace-summary">
                        <span className="win10-ai-trace-dot" aria-hidden="true">
                          {trace.isActive ? "✦" : "✓"}
                        </span>
                        <span>{trace.headline}</span>
                      </summary>
                      <div className="win10-ai-trace-steps">
                        {trace.grouped.map((step, idx) => (
                          <div
                            key={`${step.rawName}-${idx}`}
                            className={`win10-ai-trace-step ${step.status}`}
                          >
                            <span>{step.status === "done" ? "✓" : "⋯"}</span>
                            <span>{step.label}</span>
                            {step.count > 1 && <em>×{step.count}</em>}
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  {m.reasoning && (
                    <details className="win10-ai-reasoning">
                      <summary className="win10-ai-reasoning-summary">
                        <span>
                          {m.streaming && !m.text
                            ? `正在深度思考…（已思考 ${m.reasoning.length} 字${elapsedSec > 0 ? ` · ${elapsedSec}s` : ""}）`
                            : `深度思考过程（${m.reasoning.length} 字）`}
                        </span>
                      </summary>
                      <pre className="win10-ai-reasoning-body">{m.reasoning}</pre>
                    </details>
                  )}

                  {m.streaming && !m.text && reasoningPreview && (
                    <div className="win10-ai-live-preview">{reasoningPreview}</div>
                  )}

                  {m.text ? (
                    <div className="win10-ai-md">
                      <MarkdownText content={m.text} />
                      {m.streaming && <span className="win10-ai-cursor" aria-hidden="true" />}
                    </div>
                  ) : m.streaming ? (
                    <div className="win10-ai-status">
                      <span className="win10-ai-pulse" aria-hidden="true" />
                      <span>
                        {engineDetail ||
                          (trace?.isActive
                            ? trace.headline
                            : m.reasoning
                              ? "思考完成，即将组织回答…"
                              : "正在连接点点引擎并查阅书库…")}
                        {elapsedSec > 0 ? ` (${elapsedSec}s)` : ""}
                      </span>
                    </div>
                  ) : (
                    <div className="win10-ai-status is-muted">（本次回复已中断）</div>
                  )}

                  {!m.streaming && m.text.trim() && (
                    <div className="win10-ai-msg-actions">
                      <button
                        type="button"
                        className="win10-ai-action-btn"
                        onClick={() => void handleCopy(m.id, m.text)}
                      >
                        {copiedId === m.id ? "✓ 已复制" : "复制回复"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      <form
        className="win10-ai-composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (composingRef.current) return;
          sendPrompt(input);
        }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          placeholder={running ? "点点正在查阅书库并思考中…" : "问点点任何读书、笔记或写作问题…"}
          className="win10-ai-input"
        />
        <button type="submit" className="win10-mini-btn primary" disabled={running || !input.trim()}>
          发送
        </button>
      </form>
    </div>
  );
};

/* ==================== 6. In-Monitor Live Book Discover & Download ==================== */

interface WinDiscoverAppProps {
  onReadDownloaded(file: DownloadedBookFile): void;
  onOpenExternalFull(): void;
}

export const WinDiscoverApp: React.FC<WinDiscoverAppProps> = ({
  onReadDownloaded,
  onOpenExternalFull,
}) => {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ZlibBookItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [downloadingRef, setDownloadingRef] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void window.diandian.router
      .recommended(false)
      .then((list) => {
        if (!alive) return;
        setResults(list.slice(0, 16));
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const runSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setStatusMsg(null);
    try {
      const list = await window.diandian.router.search({ query: q, limit: 16 });
      setResults(list);
      if (list.length === 0) setStatusMsg("未找到匹配书目，可以换个关键词试试。");
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : "搜书服务暂不可用（请先在连接与偏好中登录 Z-Library）");
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async (item: ZlibBookItem) => {
    setDownloadingRef(item.bookRef);
    setStatusMsg(null);
    try {
      const res = await window.diandian.router.download(item.bookRef, {
        title: item.title,
        author: item.author,
        coverUrl: item.coverUrl,
      });
      if (res.filePath) {
        const fileName = res.filePath.split(/[\\/]/).pop() || `${item.title}.${item.extension || "epub"}`;
        onReadDownloaded({
          filePath: res.filePath,
          fileName,
          format: item.extension || "epub",
          sizeBytes: 0,
          modifiedAt: Date.now(),
        });
      } else {
        setStatusMsg(`已下载《${item.title}》到本地书库`);
      }
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : "下载失败，请检查 Z-Library 连接状态");
    } finally {
      setDownloadingRef(null);
    }
  };

  return (
    <div className="win10-app-pane">
      <div className="win10-app-toolbar">
        <form
          className="win10-discover-form"
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入书名、作者或 ISBN 搜索电子书…"
            className="win10-browser-url-input"
          />
          <button type="submit" className="win10-mini-btn primary" disabled={loading}>
            {loading ? "搜索中…" : "搜书"}
          </button>
        </form>
        <button type="button" className="win10-mini-btn" onClick={onOpenExternalFull}>
          ↗ 完整页
        </button>
      </div>

      {statusMsg && <div className="win10-discover-banner">{statusMsg}</div>}

      <div className="win10-list-scroll">
        {loading && results.length === 0 ? (
          <div className="win10-empty">正在加载推荐书单…</div>
        ) : results.length === 0 ? (
          <div className="win10-empty">输入书名开始在屏幕内直接搜书</div>
        ) : (
          results.map((item) => (
            <div key={item.bookRef || item.id} className="win10-file-row">
              <span className="win10-file-icon">📘</span>
              <div className="win10-discover-meta">
                <span className="win10-file-name">{item.title}</span>
                <span className="win10-split-item-sub">
                  {[item.author, item.extension?.toUpperCase(), item.size].filter(Boolean).join(" · ")}
                </span>
              </div>
              <button
                type="button"
                className="win10-mini-btn primary"
                disabled={downloadingRef === item.bookRef}
                onClick={() => void handleDownload(item)}
              >
                {downloadingRef === item.bookRef ? "下载中…" : "下载并阅读"}
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
