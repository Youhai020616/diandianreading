import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  FlashArchiveSearchItem,
  FlashCuratedCatalogItem,
  FlashDownloadProgressEvent,
  FlashGameRecord,
  FlashRenderQuality,
  FlashScaleMode,
} from "../../types/desktop";
import { IconClose, IconFolder, IconPlus, IconRefresh, IconSearch, IconTrash } from "../Icons";

interface FlashRuntimeMetadata {
  width?: number;
  height?: number;
  frameRate?: number;
  swfVersion?: number;
  isActionScript3?: boolean;
}

const QUICK_SEARCH_TAGS = ["黄金矿工", "俄罗斯方块", "吃豆人", "贪吃蛇", "超级玛丽", "塔防", "火柴人"] as const;
const CURATED_CATEGORIES = ["全部", "休闲", "动作", "益智", "塔防", "射击", "街机", "动画"] as const;

const GAME_CONTROL_CODES = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  "Enter",
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyZ",
  "KeyX",
  "KeyC",
  "KeyJ",
  "KeyK",
  "KeyP",
  "ShiftLeft",
  "ShiftRight",
]);

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDownloads(n: number | undefined): string {
  if (!n || !Number.isFinite(n) || n <= 0) return "";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万热度`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k 热度`;
  return `${n} 热度`;
}

/**
 * Boutique offline Ruffle (WebAssembly) Flash Player for the 3D Study Room Win10 Desktop.
 * - "发现游戏" tab: curated 1-click playable classics (Ruffle official showcase + Internet Archive
 *   retro hits) plus live search across Internet Archive's Flash Software Library, cached locally
 *   on first launch for instant offline replay.
 * - "我的卡带" tab: local `.swf` file/folder import, drag-and-drop cartridges, custom HTTPS `.swf`
 *   URLs, and an original zero-copyright built-in demo cartridge.
 */
export const FlashPlayerApp: React.FC = () => {
  const [games, setGames] = useState<FlashGameRecord[]>([]);
  const [curated, setCurated] = useState<FlashCuratedCatalogItem[]>([]);
  const [sidebarTab, setSidebarTab] = useState<"discover" | "library">("discover");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>("全部");
  const [importing, setImporting] = useState(false);
  const [installingKey, setInstallingKey] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<FlashDownloadProgressEvent | null>(null);

  // Archive search state
  const [searchDraft, setSearchDraft] = useState("");
  const [searchResults, setSearchResults] = useState<FlashArchiveSearchItem[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Custom URL import state
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [urlTitle, setUrlTitle] = useState("");
  const [urlLoading, setUrlLoading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "info" | "error" } | null>(null);

  // Ruffle player state
  const [engineReady, setEngineReady] = useState(false);
  const [movieLoading, setMovieLoading] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [runtimeMeta, setRuntimeMeta] = useState<FlashRuntimeMetadata | null>(null);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [quality, setQuality] = useState<FlashRenderQuality>("high");
  const [scale, setScale] = useState<FlashScaleMode>("showAll");
  const [reloadSeq, setReloadSeq] = useState(0);
  const [stageFocused, setStageFocused] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const noticeTimerRef = useRef<number | null>(null);

  const sessionNonce = useMemo(
    () => `fl_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`,
    [],
  );

  const iframeSrc = useMemo(
    () => `study-flash://player/index.html?nonce=${encodeURIComponent(sessionNonce)}`,
    [sessionNonce],
  );

  const activeGame = useMemo(
    () => (activeId ? games.find((g) => g.id === activeId) ?? null : null),
    [activeId, games],
  );
  const activeGameId = activeGame?.id ?? null;
  const activeGameFileName = activeGame?.fileName ?? "game.swf";

  const cachedByUrl = useMemo(() => {
    const map = new Map<string, FlashGameRecord>();
    for (const g of games) {
      if (g.sourceUrl) map.set(g.sourceUrl, g);
    }
    return map;
  }, [games]);

  const userGameCount = useMemo(
    () => games.filter((g) => g.source !== "builtin").length,
    [games],
  );

  const flashNotice = useCallback((text: string, tone: "info" | "error" = "info") => {
    setNotice({ text, tone });
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, 3800);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    },
    [],
  );

  const postToPlayer = useCallback(
    (payload: Record<string, unknown>) => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage({ __diandianFlashCmd: true, nonce: sessionNonce, ...payload }, "*");
    },
    [sessionNonce],
  );

  const focusGameStage = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && activeEl !== iframe) {
      activeEl.blur();
    }
    iframe.focus();
    postToPlayer({ action: "focus" });
    setStageFocused(true);
  }, [postToPlayer]);

  // Load saved Flash library + curated classics catalog & subscribe to download progress
  useEffect(() => {
    let alive = true;
    const api = window.diandian?.flash;
    if (!api) return undefined;

    void Promise.all([api.listGames(), api.getCuratedCatalog()])
      .then(([list, catalog]) => {
        if (!alive) return;
        setGames(list);
        setCurated(catalog);
      })
      .catch(() => undefined);

    const offProgress = api.onDownloadProgress?.((ev) => {
      if (!alive) return;
      setDownloadProgress(ev.active ? ev : null);
    });

    return () => {
      alive = false;
      offProgress?.();
    };
  }, []);

  // Listen to Ruffle iframe bridge events
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const d = ev.data as Record<string, unknown> | null;
      if (!d || d.__diandianFlash !== true || d.nonce !== sessionNonce) return;
      const kind = d.kind;
      if (kind === "engine_ready") {
        setEngineReady(true);
      } else if (kind === "loaded") {
        setMovieLoading(false);
        setRuntimeError(null);
        setPlaying(d.playing !== false);
        focusGameStage();
        window.setTimeout(focusGameStage, 90);
      } else if (kind === "focus_changed") {
        setStageFocused(Boolean(d.focused));
      } else if (kind === "metadata") {
        setRuntimeMeta({
          width: typeof d.width === "number" ? d.width : undefined,
          height: typeof d.height === "number" ? d.height : undefined,
          frameRate: typeof d.frameRate === "number" ? d.frameRate : undefined,
          swfVersion: typeof d.swfVersion === "number" ? d.swfVersion : undefined,
          isActionScript3: typeof d.isActionScript3 === "boolean" ? d.isActionScript3 : undefined,
        });
      } else if (kind === "state") {
        setPlaying(Boolean(d.playing));
      } else if (kind === "error") {
        setMovieLoading(false);
        setRuntimeError(typeof d.message === "string" ? d.message : "加载 Flash 失败");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [focusGameStage, sessionNonce]);

  // Automatically hand keyboard focus into the Ruffle iframe on first game keystroke
  // so arrow keys / WASD / Space work immediately without needing an extra canvas click.
  useEffect(() => {
    if (!activeGameId || !engineReady) return undefined;

    const forwardKey = (ev: KeyboardEvent, type: "keydown" | "keyup") => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl === iframeRef.current) return;
      const tag = activeEl?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || activeEl?.isContentEditable) {
        return;
      }
      if (!GAME_CONTROL_CODES.has(ev.code)) return;

      ev.preventDefault();
      ev.stopPropagation();
      if (type === "keydown") {
        focusGameStage();
      }
      postToPlayer({
        action: "syntheticKey",
        type,
        key: ev.key,
        code: ev.code,
        keyCode: ev.keyCode,
        shiftKey: ev.shiftKey,
        ctrlKey: ev.ctrlKey,
        altKey: ev.altKey,
        metaKey: ev.metaKey,
        repeat: ev.repeat,
      });
    };

    const onKeyDown = (ev: KeyboardEvent) => forwardKey(ev, "keydown");
    const onKeyUp = (ev: KeyboardEvent) => forwardKey(ev, "keyup");
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [activeGameId, engineReady, focusGameStage, postToPlayer]);

  // Load selected SWF ONLY when the primitive game ID / quality / scale / reload changes
  // (never re-trigger when `games` array refreshes from markPlayed / togglePin!)
  useEffect(() => {
    if (!engineReady || !activeGameId) return;
    setMovieLoading(true);
    setRuntimeError(null);
    setRuntimeMeta(null);
    postToPlayer({
      action: "load",
      gameId: activeGameId,
      fileName: activeGameFileName,
      quality,
      scale,
      volume: volumeRef.current,
      muted: mutedRef.current,
    });
  }, [activeGameFileName, activeGameId, engineReady, postToPlayer, quality, reloadSeq, scale]);

  // Sync audio without restarting the SWF
  useEffect(() => {
    if (!engineReady || !activeGameId) return;
    postToPlayer({ action: "setVolume", volume });
  }, [activeGameId, engineReady, postToPlayer, volume]);

  useEffect(() => {
    if (!engineReady || !activeGameId) return;
    postToPlayer({ action: "setMuted", muted });
  }, [activeGameId, engineReady, muted, postToPlayer]);

  const launchGame = useCallback((game: FlashGameRecord) => {
    setActiveId(game.id);
    if (game.source !== "builtin") {
      void window.diandian?.flash
        ?.markPlayed(game.id)
        .then((res) => setGames(res.games))
        .catch(() => undefined);
    }
  }, []);

  const handleLaunchCurated = useCallback(
    async (item: FlashCuratedCatalogItem) => {
      const api = window.diandian?.flash;
      if (!api) return;
      const alreadyCached = cachedByUrl.get(item.swfUrl);
      if (alreadyCached) {
        launchGame(alreadyCached);
        return;
      }
      setInstallingKey(item.id);
      try {
        const res = await api.addRemoteUrl({
          url: item.swfUrl,
          title: item.title,
          progressKey: item.id,
        });
        setGames(res.games);
        setActiveId(res.game.id);
        flashNotice(`已离线缓存《${item.title}》，下次可秒开`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : `拉取《${item.title}》失败`;
        if (!msg.includes("已取消下载")) {
          flashNotice(`${item.title} 拉取失败：${msg}`, "error");
        } else {
          flashNotice("已取消下载");
        }
      } finally {
        setInstallingKey(null);
        setDownloadProgress(null);
      }
    },
    [cachedByUrl, flashNotice, launchGame],
  );

  const runArchiveSearch = useCallback(
    async (keyword: string) => {
      const api = window.diandian?.flash;
      const clean = keyword.trim();
      if (!api) return;
      if (!clean) {
        setSearchResults(null);
        return;
      }
      setSearching(true);
      try {
        const list = await api.searchArchiveGames(clean);
        setSearchResults(list);
        if (list.length === 0) {
          flashNotice(`未在 Internet Archive 找到「${clean}」相关 Flash 游戏`);
        }
      } catch (err) {
        flashNotice(err instanceof Error ? err.message : "搜索 Flash 游戏库失败", "error");
      } finally {
        setSearching(false);
      }
    },
    [flashNotice],
  );

  const handleInstallArchive = useCallback(
    async (item: FlashArchiveSearchItem) => {
      const api = window.diandian?.flash;
      if (!api) return;
      setInstallingKey(item.identifier);
      try {
        const res = await api.installArchiveGame({
          identifier: item.identifier,
          title: item.title,
        });
        setGames(res.games);
        setActiveId(res.game.id);
        flashNotice(`已下载并启动《${res.game.title}》（已存入我的卡带）`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "拉取该游戏卡带失败";
        if (!msg.includes("已取消下载")) {
          flashNotice(msg, "error");
        } else {
          flashNotice("已取消下载");
        }
      } finally {
        setInstallingKey(null);
        setDownloadProgress(null);
      }
    },
    [flashNotice],
  );

  const handleCancelDownload = useCallback(() => {
    void window.diandian?.flash?.cancelDownload().catch(() => undefined);
    setDownloadProgress(null);
    setInstallingKey(null);
  }, []);

  const filteredCurated = useMemo(
    () =>
      selectedCategory === "全部"
        ? curated
        : curated.filter((item) => item.category === selectedCategory),
    [curated, selectedCategory],
  );

  const handleImportLocal = useCallback(
    async (mode: "files" | "directory") => {
      const api = window.diandian?.flash;
      if (!api) return;
      setImporting(true);
      try {
        const res = await api.importLocal(mode);
        if (!res.canceled) {
          setGames(res.games);
          setSidebarTab("library");
          if (res.addedCount > 0) {
            flashNotice(`已导入 ${res.addedCount} 个 Flash 卡带`);
          } else {
            flashNotice("未发现新的有效 .swf 文件");
          }
          if (res.firstAddedId) {
            setActiveId(res.firstAddedId);
          }
        }
      } catch (err) {
        flashNotice(err instanceof Error ? err.message : "导入 .swf 失败", "error");
      } finally {
        setImporting(false);
      }
    },
    [flashNotice],
  );

  const handleAddRemoteUrl = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const api = window.diandian?.flash;
      const cleanUrl = urlDraft.trim();
      if (!api || !cleanUrl) return;
      setUrlLoading(true);
      try {
        const res = await api.addRemoteUrl({
          url: cleanUrl,
          title: urlTitle.trim() || undefined,
        });
        setGames(res.games);
        setActiveId(res.game.id);
        setSidebarTab("library");
        setUrlDraft("");
        setUrlTitle("");
        setUrlOpen(false);
        flashNotice(`已缓存并启动「${res.game.title}」`);
      } catch (err) {
        flashNotice(err instanceof Error ? err.message : "加载远程 SWF 失败", "error");
      } finally {
        setUrlLoading(false);
        setDownloadProgress(null);
      }
    },
    [flashNotice, urlDraft, urlTitle],
  );

  const handleDropFiles = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);
      const api = window.diandian?.flash;
      if (!api) return;
      const files = Array.from(e.dataTransfer.files ?? []).filter((f) => /\.swf$/i.test(f.name));
      if (files.length === 0) {
        flashNotice("请拖入 .swf 格式的 Flash 文件", "error");
        return;
      }
      setImporting(true);
      try {
        let latestGame: FlashGameRecord | null = null;
        let latestGames: FlashGameRecord[] = games;
        for (const file of files.slice(0, 12)) {
          const ab = await file.arrayBuffer();
          const res = await api.importDroppedBuffer({
            fileName: file.name,
            bytes: new Uint8Array(ab),
          });
          latestGame = res.game;
          latestGames = res.games;
        }
        setGames(latestGames);
        setSidebarTab("library");
        if (latestGame) {
          setActiveId(latestGame.id);
          flashNotice(`已导入并启动「${latestGame.title}」`);
        }
      } catch (err) {
        flashNotice(err instanceof Error ? err.message : "导入拖入的 SWF 失败", "error");
      } finally {
        setImporting(false);
      }
    },
    [flashNotice, games],
  );

  const handleTogglePin = useCallback(async (e: React.MouseEvent, gameId: string) => {
    e.stopPropagation();
    const res = await window.diandian?.flash?.togglePin(gameId).catch(() => null);
    if (res) setGames(res.games);
  }, []);

  const handleRemoveGame = useCallback(
    async (e: React.MouseEvent, gameId: string) => {
      e.stopPropagation();
      const res = await window.diandian?.flash?.removeGame(gameId).catch(() => null);
      if (res) {
        setGames(res.games);
        if (activeId === gameId) {
          setActiveId(null);
          setRuntimeMeta(null);
          setRuntimeError(null);
        }
      }
    },
    [activeId],
  );

  const togglePlayPause = useCallback(() => {
    if (!activeGame) return;
    const nextPlaying = !playing;
    postToPlayer({ action: nextPlaying ? "play" : "pause" });
    setPlaying(nextPlaying);
    if (nextPlaying) focusGameStage();
  }, [activeGame, focusGameStage, playing, postToPlayer]);

  const handleReload = useCallback(() => {
    if (!activeGame) return;
    setReloadSeq((n) => n + 1);
  }, [activeGame]);

  const metaSummary = useMemo(() => {
    const parts: string[] = [];
    if (runtimeMeta?.isActionScript3 !== undefined) {
      parts.push(runtimeMeta.isActionScript3 ? "AS3" : "AS1/2");
    } else if (activeGame?.swfVersion) {
      parts.push(`SWF v${activeGame.swfVersion}`);
    }
    const w = runtimeMeta?.width ?? activeGame?.stageWidth;
    const h = runtimeMeta?.height ?? activeGame?.stageHeight;
    if (w && h) parts.push(`${w}×${h}`);
    const fps = runtimeMeta?.frameRate ?? activeGame?.frameRate;
    if (fps) parts.push(`${Math.round(fps)}fps`);
    return parts.join(" · ");
  }, [activeGame, runtimeMeta]);

  return (
    <div
      className={`flash-app-root ${dragActive ? "is-dragging" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragActive) setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={(e) => void handleDropFiles(e)}
    >
      {/* Top Toolbar */}
      <header className="flash-toolbar">
        <div className="flash-toolbar-left">
          <button
            type="button"
            className={`flash-tb-btn ${sidebarOpen ? "is-active" : ""}`}
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? "收起左侧面板获得更大游戏视野" : "展开游戏发现与卡带库"}
          >
            {sidebarOpen ? "收起栏" : "游戏库"}
          </button>
          <div className="flash-now-info">
            <strong title={activeGame?.title || "Ruffle 离线 Flash 游戏机"}>
              {activeGame ? activeGame.title : "Ruffle 离线 Flash 游戏机"}
            </strong>
            {metaSummary && <span className="flash-meta-pill">{metaSummary}</span>}
          </div>
        </div>

        <div className="flash-toolbar-right">
          {activeGame && (
            <>
              <button
                type="button"
                className="flash-tb-btn primary"
                onClick={togglePlayPause}
                title={playing ? "暂停画面" : "继续游玩"}
              >
                {playing ? "暂停" : "继续"}
              </button>
              <button
                type="button"
                className="flash-tb-btn"
                onClick={handleReload}
                title="重新启动当前卡带"
              >
                <IconRefresh size={11} />
                <span>重开</span>
              </button>
              <button
                type="button"
                className={`flash-tb-btn ${scale === "exactFit" ? "is-active" : ""}`}
                onClick={() => setScale((s) => (s === "showAll" ? "exactFit" : "showAll"))}
                title="切换缩放比例（自适应留黑边 / 铺满画面）"
              >
                {scale === "showAll" ? "自适应" : "铺满"}
              </button>
              <button
                type="button"
                className="flash-tb-btn"
                onClick={() =>
                  setQuality((q) => (q === "high" ? "medium" : q === "medium" ? "low" : "high"))
                }
                title="切换矢量渲染画质（高 / 中 / 低）"
              >
                画质·{quality === "high" ? "高" : quality === "medium" ? "中" : "低"}
              </button>
              <div className="flash-vol-group" title={`音量 ${muted ? 0 : Math.round(volume * 100)}%`}>
                <button
                  type="button"
                  className={`flash-tb-btn ${muted ? "is-muted" : ""}`}
                  onClick={() => setMuted((m) => !m)}
                >
                  {muted ? "静音" : "声音"}
                </button>
                <input
                  type="range"
                  className="flash-vol-slider"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setVolume(next);
                    if (next > 0 && muted) setMuted(false);
                  }}
                  aria-label="Flash 游戏音量"
                />
              </div>
            </>
          )}
        </div>
      </header>

      {notice && (
        <div className={`flash-notice ${notice.tone === "error" ? "is-error" : ""}`}>
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="关闭提示">
            <IconClose size={11} />
          </button>
        </div>
      )}

      {/* Main Split Area: Left Discover/Library + Right Ruffle Stage */}
      <div className="flash-workspace">
        {sidebarOpen && (
          <aside className="flash-sidebar">
            {/* Sidebar Mode Tabs */}
            <div className="flash-side-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === "discover"}
                className={`flash-side-tab ${sidebarTab === "discover" ? "active" : ""}`}
                onClick={() => setSidebarTab("discover")}
              >
                发现经典
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarTab === "library"}
                className={`flash-side-tab ${sidebarTab === "library" ? "active" : ""}`}
                onClick={() => setSidebarTab("library")}
              >
                我的卡带{userGameCount > 0 ? ` (${userGameCount})` : ""}
              </button>
            </div>

            {sidebarTab === "discover" ? (
              <>
                <form
                  className="flash-search-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void runArchiveSearch(searchDraft);
                  }}
                >
                  <IconSearch size={12} className="flash-search-icon" />
                  <input
                    type="text"
                    value={searchDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSearchDraft(val);
                      if (!val.trim()) setSearchResults(null);
                    }}
                    placeholder="搜经典 Flash（如 黄金矿工 / Mario）…"
                    spellCheck={false}
                  />
                  {searchDraft.length > 0 && (
                    <button
                      type="button"
                      className="flash-search-clear"
                      onClick={() => {
                        setSearchDraft("");
                        setSearchResults(null);
                      }}
                      aria-label="清空搜索"
                    >
                      <IconClose size={10} />
                    </button>
                  )}
                  <button type="submit" className="flash-search-go" disabled={searching || !searchDraft.trim()}>
                    {searching ? "…" : "搜"}
                  </button>
                </form>

                <div className="flash-quick-chips">
                  {QUICK_SEARCH_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`flash-quick-chip ${searchDraft === tag ? "active" : ""}`}
                      onClick={() => {
                        setSearchDraft(tag);
                        void runArchiveSearch(tag);
                      }}
                    >
                      {tag}
                    </button>
                  ))}
                </div>

                <div className="flash-game-list">
                  {searching ? (
                    <div className="flash-search-loading">
                      <span className="flash-spinner" aria-hidden="true" />
                      <strong>正在搜索经典 Flash 馆藏…</strong>
                      <small>自动筛选轻量秒开版本并过滤超大异常包</small>
                    </div>
                  ) : searchResults !== null ? (
                    <>
                      <div className="flash-list-section-head">
                        <span>搜索结果 ({searchResults.length}) · 轻量优先</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchDraft("");
                            setSearchResults(null);
                          }}
                        >
                          回精选
                        </button>
                      </div>
                      {searchResults.length === 0 ? (
                        <div className="flash-empty-hint">
                          换个英文关键词试试（如 tetris / mario / bloons / snake）
                        </div>
                      ) : (
                        searchResults.map((item) => {
                          const isBusy = installingKey === item.identifier;
                          const isHeavy = Boolean(item.sizeBytes && item.sizeBytes > 12 * 1024 * 1024);
                          return (
                            <div
                              key={item.identifier}
                              className={`flash-game-card ${isBusy ? "is-busy" : ""}`}
                              onClick={() => !isBusy && void handleInstallArchive(item)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if ((e.key === "Enter" || e.key === " ") && !isBusy) {
                                  e.preventDefault();
                                  void handleInstallArchive(item);
                                }
                              }}
                            >
                              <div className="flash-game-main">
                                <strong title={item.title}>{item.title}</strong>
                                <span className="flash-game-sub">
                                  <em className={`flash-src-tag ${isHeavy ? "is-heavy" : "is-remote"}`}>
                                    {isBusy
                                      ? "下载中…"
                                      : item.sizeBytes
                                        ? `${formatBytes(item.sizeBytes)}${isHeavy ? " · 较慢" : ""}`
                                        : "Archive"}
                                  </em>
                                  {item.downloads ? <span>{formatDownloads(item.downloads)}</span> : null}
                                  {item.creator && <span>{item.creator}</span>}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flash-cat-pills" role="tablist" aria-label="游戏分类">
                        {CURATED_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            className={`flash-cat-pill ${selectedCategory === cat ? "active" : ""}`}
                            onClick={() => setSelectedCategory(cat)}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      <div className="flash-list-section-head">
                        <span>实测精选 ({filteredCurated.length}) · 缓存后秒开</span>
                      </div>
                      {filteredCurated.map((item) => {
                        const cached = cachedByUrl.get(item.swfUrl);
                        const isCurrent = Boolean(cached && cached.id === activeId);
                        const isBusy = installingKey === item.id;
                        return (
                          <div
                            key={item.id}
                            className={`flash-game-card ${isCurrent ? "is-active" : ""} ${isBusy ? "is-busy" : ""}`}
                            onClick={() => !isBusy && void handleLaunchCurated(item)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if ((e.key === "Enter" || e.key === " ") && !isBusy) {
                                e.preventDefault();
                                void handleLaunchCurated(item);
                              }
                            }}
                          >
                            <div className="flash-game-main">
                              <strong title={item.title}>{item.title}</strong>
                              <span className="flash-game-desc" title={item.subtitle}>
                                {item.subtitle}
                              </span>
                              <span className="flash-game-sub">
                                <em className={`flash-src-tag ${cached ? "is-cached" : "is-builtin"}`}>
                                  {isBusy ? "拉取中…" : cached ? "已缓存" : item.category}
                                </em>
                                <span>{item.sizeLabel}</span>
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flash-import-bar">
                  <button
                    type="button"
                    className="flash-imp-btn primary"
                    disabled={importing}
                    onClick={() => void handleImportLocal("files")}
                    title="选择一个或多个本地 .swf 文件"
                  >
                    <IconPlus size={11} />
                    <span>导入文件</span>
                  </button>
                  <button
                    type="button"
                    className="flash-imp-btn"
                    disabled={importing}
                    onClick={() => void handleImportLocal("directory")}
                    title="递归扫描整个文件夹里的所有 .swf 游戏并批量导入"
                  >
                    <IconFolder size={11} />
                    <span>扫文件夹</span>
                  </button>
                  <button
                    type="button"
                    className={`flash-imp-btn ${urlOpen ? "is-active" : ""}`}
                    onClick={() => setUrlOpen((v) => !v)}
                    title="粘贴公开 HTTPS .swf 链接下载并离线缓存"
                  >
                    <span>贴链接</span>
                  </button>
                </div>

                {urlOpen && (
                  <form className="flash-url-form" onSubmit={(e) => void handleAddRemoteUrl(e)}>
                    <input
                      type="url"
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      placeholder="https://…/game.swf"
                      spellCheck={false}
                      required
                    />
                    <div className="flash-url-row">
                      <input
                        type="text"
                        value={urlTitle}
                        onChange={(e) => setUrlTitle(e.target.value)}
                        placeholder="可选游戏名称…"
                      />
                      <button type="submit" disabled={urlLoading || !urlDraft.trim()}>
                        {urlLoading ? "下载中…" : "拉取"}
                      </button>
                    </div>
                  </form>
                )}

                <div className="flash-game-list">
                  {games.map((game) => {
                    const isCurrent = game.id === activeId;
                    const badge =
                      game.source === "builtin"
                        ? "试机"
                        : game.source === "remote"
                          ? "已缓存"
                          : "本地";
                    return (
                      <div
                        key={game.id}
                        className={`flash-game-card ${isCurrent ? "is-active" : ""}`}
                        onClick={() => launchGame(game)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            launchGame(game);
                          }
                        }}
                      >
                        <div className="flash-game-main">
                          <strong title={game.title}>{game.title}</strong>
                          <span className="flash-game-sub">
                            <em
                              className={`flash-src-tag ${game.source === "remote" ? "is-cached" : `is-${game.source}`}`}
                            >
                              {badge}
                            </em>
                            {game.stageWidth && game.stageHeight && (
                              <span>
                                {game.stageWidth}×{game.stageHeight}
                              </span>
                            )}
                            <span>{formatBytes(game.fileSizeBytes)}</span>
                          </span>
                        </div>
                        {game.source !== "builtin" && (
                          <div className="flash-game-actions">
                            <button
                              type="button"
                              className={`flash-mini-btn ${game.pinned ? "is-pinned" : ""}`}
                              onClick={(e) => void handleTogglePin(e, game.id)}
                              title={game.pinned ? "取消置顶" : "置顶收藏"}
                            >
                              {game.pinned ? "★" : "☆"}
                            </button>
                            <button
                              type="button"
                              className="flash-mini-btn danger"
                              onClick={(e) => void handleRemoveGame(e, game.id)}
                              title="从卡带库移除"
                              aria-label={`移除 ${game.title}`}
                            >
                              <IconTrash size={11} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <div className="flash-sidebar-foot">
              任意本地 <code>.swf</code> 文件可直接拖入窗口游玩 · Ruffle 离线 WASM 驱动
            </div>
          </aside>
        )}

        {/* Right Stage: Isolated study-flash:// Ruffle Player */}
        <section
          className="flash-stage-wrap"
          onPointerDown={() => {
            if (activeGame) focusGameStage();
          }}
        >
          <iframe
            ref={iframeRef}
            src={iframeSrc}
            tabIndex={0}
            title="Ruffle Flash Player"
            className={`flash-stage-iframe ${activeGame ? "is-visible" : ""}`}
            allow="autoplay; fullscreen"
          />

          {activeGame && !movieLoading && !runtimeError && !stageFocused && (
            <button
              type="button"
              className="flash-focus-hint"
              onClick={focusGameStage}
            >
              点击画面激活键盘控制（建议切换英文输入法）
            </button>
          )}

          {!activeGame && (
            <div className="flash-welcome-overlay">
              <div className="flash-welcome-badge">F</div>
              <h3>点点 Flash 怀旧游戏机</h3>
              <p>
                左侧挑一款经典游戏直接开玩（首次自动离线缓存，之后秒开），也支持搜索海量 Flash 博物馆或拖入本地{" "}
                <code>.swf</code> 文件。
              </p>
              <div className="flash-welcome-actions">
                {curated[0] && (
                  <button
                    type="button"
                    className="flash-welcome-btn primary"
                    disabled={installingKey !== null}
                    onClick={() => void handleLaunchCurated(curated[0]!)}
                  >
                    {installingKey === curated[0].id
                      ? "正在加载…"
                      : `▶ 玩一局《${curated[0].title.split(" · ")[0]}》`}
                  </button>
                )}
                {curated[1] && (
                  <button
                    type="button"
                    className="flash-welcome-btn"
                    disabled={installingKey !== null}
                    onClick={() => void handleLaunchCurated(curated[1]!)}
                  >
                    {installingKey === curated[1].id
                      ? "正在加载…"
                      : `▶ 玩《${curated[1].title.split(" · ")[0]}》`}
                  </button>
                )}
                <button
                  type="button"
                  className="flash-welcome-btn"
                  onClick={() => void handleImportLocal("files")}
                >
                  + 导入 .swf
                </button>
              </div>
            </div>
          )}

          {(downloadProgress?.active || installingKey !== null || (activeGame && movieLoading)) && (
            <div className="flash-loading-overlay">
              <div className="flash-loading-card">
                <span className="flash-spinner large" aria-hidden="true" />
                <strong>
                  {downloadProgress?.title || activeGame?.title || "正在加载 Flash 卡带"}
                </strong>
                <p>
                  {downloadProgress?.phase === "resolving"
                    ? "正在解析卡带文件地址…"
                    : downloadProgress?.phase === "downloading"
                      ? downloadProgress.totalBytes > 0
                        ? `正在下载卡带 · ${formatBytes(downloadProgress.loadedBytes)} / ${formatBytes(downloadProgress.totalBytes)} (${downloadProgress.percent ?? 0}%)`
                        : downloadProgress.loadedBytes > 0
                          ? `正在下载卡带 · 已接收 ${formatBytes(downloadProgress.loadedBytes)}…`
                          : "正在连接下载服务器…"
                      : downloadProgress?.phase === "validating"
                        ? "正在校验 SWF 并写入本地离线缓存…"
                        : "正在启动 Ruffle WASM 引擎并解压首帧…"}
                </p>
                <div className="flash-progress-track">
                  <div
                    className={`flash-progress-fill ${downloadProgress?.percent === null || !downloadProgress ? "is-indeterminate" : ""}`}
                    style={
                      downloadProgress?.percent !== null && downloadProgress
                        ? { width: `${Math.max(4, downloadProgress.percent)}%` }
                        : undefined
                    }
                  />
                </div>
                <div className="flash-loading-foot">
                  <span>首次游玩自动缓存到本地，下次 0 秒离线秒开</span>
                  {(downloadProgress?.active || installingKey !== null) && (
                    <button
                      type="button"
                      className="flash-cancel-btn"
                      onClick={handleCancelDownload}
                    >
                      取消下载
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeGame && runtimeError && (
            <div className="flash-error-overlay">
              <strong>无法运行该 Flash 文件</strong>
              <p>{runtimeError}</p>
              <button type="button" className="flash-tb-btn primary" onClick={handleReload}>
                重试加载
              </button>
            </div>
          )}
        </section>
      </div>

      {dragActive && (
        <div className="flash-drop-overlay" aria-hidden="true">
          <div className="flash-drop-box">
            <strong>松手导入并启动 .swf 卡带</strong>
            <span>支持一次拖入多个本地 Flash 文件</span>
          </div>
        </div>
      )}
    </div>
  );
};
