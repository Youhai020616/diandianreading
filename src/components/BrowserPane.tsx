import React, { useEffect, useRef, useState } from "react";
import { measureLayoutViewportRect } from "../app/browserBounds";
import {
  buildLocalOmniboxSuggestions,
  getBrowserSearchEngine,
  isBrowserSearchEngineId,
  loadBrowserSearchEngineId,
  resolveBrowserOmniboxInput,
  saveBrowserSearchEngineId,
  subscribeBrowserSearchEngine,
  type BrowserSearchEngineId,
} from "../app/browserOmnibox";
import type { ModulePaneId } from "../app/workspaceLayout";
import type { BrowserStateSnapshot, OmniboxSuggestionItem } from "../types/desktop";
import {
  IconArrowLeft,
  IconArrowRight,
  IconChevronDown,
  IconClose,
  IconMoreHorizontal,
  IconRefresh,
  SearchEngineIcon,
} from "./Icons";
import { OrbitalLoader } from "./OrbitalLoader";
import { PaneDragGrip, PaneWindowControls } from "./PaneWindowControls";

interface BrowserPaneProps {
  browserState: BrowserStateSnapshot | null;
  layoutKey?: string | number;
  dockVisible?: boolean;
  genieRestoring?: boolean;
  genieHoldBounds?: boolean;
  dragPreviewDataUrl?: string | null;
  padTrafficLights: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  canMinimize: boolean;
  onMoveLeft: () => void;
  onMoveRight: () => void;
  onMinimize: () => void;
  onDragStart: (id: ModulePaneId, e: React.PointerEvent<HTMLButtonElement>) => void;
  onOpenCookieImport: () => void;
  onOpenRouterSettings: () => void;
  onNotify: (msg: string, tone?: "info" | "success" | "error") => void;
}

const DOCK_BOTTOM_RESERVE = 108;
const IDLE_BOTTOM_RESERVE = 8;
const DOCK_STRIP_HEIGHT = DOCK_BOTTOM_RESERVE - IDLE_BOTTOM_RESERVE;

export const BrowserPane: React.FC<BrowserPaneProps> = ({
  browserState,
  layoutKey,
  dockVisible = false,
  genieRestoring = false,
  genieHoldBounds = false,
  dragPreviewDataUrl = null,
  padTrafficLights,
  canMoveLeft,
  canMoveRight,
  canMinimize,
  onMoveLeft,
  onMoveRight,
  onMinimize,
  onDragStart,
  onOpenCookieImport,
  onOpenRouterSettings,
  onNotify,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const omniboxRef = useRef<HTMLDivElement | null>(null);
  const engineBtnRef = useRef<HTMLButtonElement | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const selectOnMouseUpRef = useRef(false);
  const suggestSeqRef = useRef(0);
  const suggestDebounceRef = useRef<number | null>(null);
  const suggestBlurTimerRef = useRef<number | null>(null);
  const suggestionsRef = useRef<OmniboxSuggestionItem[]>([]);
  const activeSuggestIdxRef = useRef<number>(-1);
  const suggestionsVisibleRef = useRef(false);
  const lastRemoteEngineRef = useRef<string | null>(null);
  const lastHorizontalRef = useRef<{ x: number; width: number } | null>(null);
  const dockYieldingRef = useRef(false);
  const captureInFlightRef = useRef(false);
  const captureSeqRef = useRef(0);
  const clearBackdropTimerRef = useRef<number | null>(null);
  const lastAppliedRef = useRef<{ x: number; width: number; fullHeight: number; yielded: boolean } | null>(null);
  const lastSentBoundsRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const hasDockBackdropRef = useRef(false);
  const syncBoundsRef = useRef<() => void>(() => undefined);
  const [dockBackdrop, setDockBackdrop] = useState<{
    dataUrl: string;
    x: number;
    top: number;
    height: number;
    width: number;
    fullHeight: number;
  } | null>(null);
  hasDockBackdropRef.current = dockBackdrop !== null;
  const activeTab = browserState?.tabs.find((t) => t.id === browserState.activeTabId) ?? null;
  const formatAddressUrl = (raw?: string | null) =>
    !raw || raw.startsWith("data:") ? "" : raw;
  const [urlInput, setUrlInput] = useState(() => formatAddressUrl(activeTab?.url));
  const [searchEngineId, setSearchEngineId] = useState<BrowserSearchEngineId>(() => loadBrowserSearchEngineId());
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);
  const activeEngine = getBrowserSearchEngine(searchEngineId);

  useEffect(() => {
    setUrlInput(formatAddressUrl(activeTab?.url));
    setDockBackdrop(null);
  }, [activeTab?.id, activeTab?.url]);

  useEffect(() => subscribeBrowserSearchEngine(setSearchEngineId), []);

  // Keep top address bar and New Tab page search engine synced in both directions.
  useEffect(() => {
    const remoteId = browserState?.searchEngineId;
    if (!remoteId || !isBrowserSearchEngineId(remoteId)) return;
    if (lastRemoteEngineRef.current === remoteId) return;
    lastRemoteEngineRef.current = remoteId;
    setSearchEngineId(remoteId);
    saveBrowserSearchEngineId(remoteId);
  }, [browserState?.searchEngineId]);

  const hideSuggestions = () => {
    if (suggestDebounceRef.current !== null) {
      window.clearTimeout(suggestDebounceRef.current);
      suggestDebounceRef.current = null;
    }
    suggestSeqRef.current += 1;
    suggestionsRef.current = [];
    activeSuggestIdxRef.current = -1;
    if (suggestionsVisibleRef.current) {
      suggestionsVisibleRef.current = false;
      void window.diandian.browser.hideOmniboxSuggestions().catch(() => undefined);
    }
  };

  const pushSuggestionsPopover = (query: string, items: OmniboxSuggestionItem[], activeIndex: number) => {
    if (items.length === 0) {
      if (suggestionsVisibleRef.current) {
        suggestionsVisibleRef.current = false;
        void window.diandian.browser.hideOmniboxSuggestions().catch(() => undefined);
      }
      return;
    }
    const anchorRect = omniboxRef.current?.getBoundingClientRect();
    if (!anchorRect) return;
    suggestionsVisibleRef.current = true;
    void window.diandian.browser
      .showOmniboxSuggestions({
        x: anchorRect.left,
        y: anchorRect.bottom + 2,
        width: anchorRect.width,
        query,
        items,
        activeIndex,
      })
      .catch(() => undefined);
  };

  const triggerOmniboxSuggestions = (nextValue: string, engineIdOverride?: BrowserSearchEngineId) => {
    const trimmed = nextValue.trim();
    const targetEngine = engineIdOverride ?? searchEngineId;
    if (suggestDebounceRef.current !== null) {
      window.clearTimeout(suggestDebounceRef.current);
      suggestDebounceRef.current = null;
    }
    if (!trimmed) {
      hideSuggestions();
      return;
    }

    const localItems = buildLocalOmniboxSuggestions(trimmed, targetEngine);
    suggestionsRef.current = localItems;
    activeSuggestIdxRef.current = -1;
    pushSuggestionsPopover(trimmed, localItems, -1);

    const seq = ++suggestSeqRef.current;
    suggestDebounceRef.current = window.setTimeout(() => {
      suggestDebounceRef.current = null;
      void window.diandian.browser
        .getSuggestions({ query: trimmed, engineId: targetEngine })
        .then((remoteItems) => {
          if (suggestSeqRef.current !== seq) return;
          if (document.activeElement !== urlInputRef.current) return;
          if (!Array.isArray(remoteItems) || remoteItems.length === 0) return;
          suggestionsRef.current = remoteItems;
          if (activeSuggestIdxRef.current >= remoteItems.length) {
            activeSuggestIdxRef.current = -1;
          }
          pushSuggestionsPopover(trimmed, remoteItems, activeSuggestIdxRef.current);
        })
        .catch(() => undefined);
    }, 100);
  };

  useEffect(() => {
    return () => {
      if (clearBackdropTimerRef.current !== null) {
        window.clearTimeout(clearBackdropTimerRef.current);
        clearBackdropTimerRef.current = null;
      }
      if (suggestDebounceRef.current !== null) {
        window.clearTimeout(suggestDebounceRef.current);
        suggestDebounceRef.current = null;
      }
      if (suggestBlurTimerRef.current !== null) {
        window.clearTimeout(suggestBlurTimerRef.current);
        suggestBlurTimerRef.current = null;
      }
      if (suggestionsVisibleRef.current) {
        suggestionsVisibleRef.current = false;
        void window.diandian.browser.hideOmniboxSuggestions().catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    const off = window.diandian.browserMenu.onMainAction((act) => {
      if (act.kind === "import-cookie") {
        onOpenCookieImport();
      } else if (act.kind === "open-settings") {
        onOpenRouterSettings();
      } else if (act.kind === "notified" && act.message) {
        onNotify(act.message, "info");
      } else if (act.kind === "suggestion-picked") {
        suggestionsVisibleRef.current = false;
        suggestionsRef.current = [];
        activeSuggestIdxRef.current = -1;
        if (act.message) {
          setUrlInput(act.message);
        }
        urlInputRef.current?.blur();
      }
    });
    return off;
  }, [onOpenCookieImport, onOpenRouterSettings, onNotify]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    let cancelled = false;
    let rafId = 0;
    let applyRaf1 = 0;
    let applyRaf2 = 0;
    let captureFallbackTimer: number | null = null;

    const measure = () => {
      const rect = measureLayoutViewportRect(el);
      let x = Math.max(0, Math.round(rect.left));
      const y = Math.max(0, Math.round(rect.top));
      let width = Math.max(0, Math.min(Math.round(rect.width), window.innerWidth - x));
      // While a sibling HTML pane is minimizing into the Dock via Genie flight, keep WebContentsView
      // inside its previous horizontal slot for ~380ms so it doesn't expand over the flying Genie funnel.
      if (genieHoldBounds && lastHorizontalRef.current && width > lastHorizontalRef.current.width) {
        x = lastHorizontalRef.current.x;
        width = lastHorizontalRef.current.width;
      } else if (!genieHoldBounds && width > 20) {
        lastHorizontalRef.current = { x, width };
      }
      const fullHeight = Math.max(0, Math.min(Math.round(rect.height), window.innerHeight - y));
      // Fixed 296px half-width covers the porcelain Dock pill (including optional spinning Vinyl tile) and outermost hover tooltips.
      const dockHalfW = 296;
      const dockCenterX = window.innerWidth / 2;
      const overlapsDockX = x < dockCenterX + dockHalfW && x + width > dockCenterX - dockHalfW;
      return { x, y, width, fullHeight, overlapsDockX };
    };

    const applyBounds = (m: ReturnType<typeof measure>, yieldDock: boolean) => {
      // Leave a thin 8px bottom hover strip when overlapping the Dock hotzone so moving the cursor
      // to the bottom edge summons the floating Dock; when open, yield 108px so the frosted Dock
      // and tooltip paint above the captured 1:1 webpage strip with zero cutoff bar.
      const bottomReserve = m.overlapsDockX
        ? (yieldDock ? DOCK_BOTTOM_RESERVE : IDLE_BOTTOM_RESERVE)
        : 0;
      const height = Math.max(0, m.fullHeight - bottomReserve);
      lastAppliedRef.current = {
        x: m.x,
        width: m.width,
        fullHeight: m.fullHeight,
        yielded: yieldDock && m.overlapsDockX,
      };
      const prevSent = lastSentBoundsRef.current;
      if (
        prevSent &&
        prevSent.x === m.x &&
        prevSent.y === m.y &&
        prevSent.width === m.width &&
        prevSent.height === height
      ) {
        return;
      }
      lastSentBoundsRef.current = { x: m.x, y: m.y, width: m.width, height };
      window.diandian.browser.setBounds({ x: m.x, y: m.y, width: m.width, height });
    };

    const syncBounds = () => {
      if (cancelled) return;
      const m = measure();
      // Never gate Dock yield on browserState?.suppressed: WebContentsView must ALWAYS yield the
      // bottom Dock zone whenever the Dock is visible so it can never paint over the Dock or tooltips.
      const wantsDockYield = dockVisible && m.overlapsDockX && !genieRestoring;

      if (wantsDockYield) {
        if (clearBackdropTimerRef.current !== null) {
          window.clearTimeout(clearBackdropTimerRef.current);
          clearBackdropTimerRef.current = null;
        }
        if (captureInFlightRef.current) return;

        if (!dockYieldingRef.current) {
          dockYieldingRef.current = true;
          const prev = lastAppliedRef.current;
          const canCaptureSeamless =
            prev !== null &&
            !prev.yielded &&
            !browserState?.suppressed &&
            Math.abs(prev.x - m.x) <= 4 &&
            Math.abs(prev.width - m.width) <= 4 &&
            Math.abs(prev.fullHeight - m.fullHeight) <= 4 &&
            m.fullHeight > DOCK_BOTTOM_RESERVE + 24 &&
            m.width > 40;

          if (canCaptureSeamless) {
            const seq = ++captureSeqRef.current;
            const capturedTop = Math.max(0, m.fullHeight - DOCK_BOTTOM_RESERVE);
            captureInFlightRef.current = true;

            const finishYield = () => {
              if (captureFallbackTimer !== null) {
                window.clearTimeout(captureFallbackTimer);
                captureFallbackTimer = null;
              }
              if (cancelled || captureSeqRef.current !== seq) return;
              captureInFlightRef.current = false;
              applyBounds(measure(), true);
            };

            // Fail-safe: even if Chromium's compositor stalls, yield the Dock zone within 90ms.
            captureFallbackTimer = window.setTimeout(() => {
              captureFallbackTimer = null;
              if (cancelled || captureSeqRef.current !== seq || !captureInFlightRef.current) return;
              captureSeqRef.current += 1;
              captureInFlightRef.current = false;
              applyBounds(measure(), true);
            }, 90);

            void window.diandian.app
              .capturePane({
                kind: "browser-bottom",
                rect: {
                  x: m.x,
                  y: m.y + capturedTop,
                  width: m.width,
                  height: DOCK_STRIP_HEIGHT,
                },
              })
              .then(async (res) => {
                if (cancelled || captureSeqRef.current !== seq) return;
                if (res?.dataUrl) {
                  const preload = new Image();
                  preload.src = res.dataUrl;
                  await preload.decode().catch(() => undefined);
                  if (cancelled || captureSeqRef.current !== seq) return;
                  setDockBackdrop({
                    dataUrl: res.dataUrl,
                    x: m.x,
                    top: capturedTop,
                    height: DOCK_STRIP_HEIGHT,
                    width: m.width,
                    fullHeight: m.fullHeight,
                  });
                  applyRaf1 = requestAnimationFrame(() => {
                    applyRaf2 = requestAnimationFrame(finishYield);
                  });
                  return;
                }
                finishYield();
              })
              .catch(finishYield);
            return;
          }
          applyBounds(m, true);
          return;
        }

        // Already yielding for Dock; drop stale backdrop strip if pane position/dimensions changed.
        setDockBackdrop((cur) => {
          if (!cur) return null;
          if (
            Math.abs(cur.x - m.x) > 4 ||
            Math.abs(cur.width - m.width) > 8 ||
            Math.abs(cur.fullHeight - m.fullHeight) > 8
          ) {
            return null;
          }
          return cur;
        });
        applyBounds(m, true);
        return;
      }

      // Not yielding for Dock: restore full WebContentsView immediately, keep strip briefly to avoid flash.
      dockYieldingRef.current = false;
      captureInFlightRef.current = false;
      captureSeqRef.current += 1;
      if (captureFallbackTimer !== null) {
        window.clearTimeout(captureFallbackTimer);
        captureFallbackTimer = null;
      }
      applyBounds(m, false);
      if (hasDockBackdropRef.current) {
        if (clearBackdropTimerRef.current !== null) {
          window.clearTimeout(clearBackdropTimerRef.current);
        }
        clearBackdropTimerRef.current = window.setTimeout(() => {
          clearBackdropTimerRef.current = null;
          setDockBackdrop(null);
        }, 80);
      }
    };

    syncBoundsRef.current = syncBounds;
    syncBounds();
    rafId = requestAnimationFrame(syncBounds);
    return () => {
      cancelled = true;
      if (captureFallbackTimer !== null) {
        window.clearTimeout(captureFallbackTimer);
        captureFallbackTimer = null;
      }
      if (captureInFlightRef.current) {
        captureInFlightRef.current = false;
        dockYieldingRef.current = false;
      }
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(applyRaf1);
      cancelAnimationFrame(applyRaf2);
    };
  }, [layoutKey, dockVisible, genieHoldBounds, browserState?.suppressed, genieRestoring, dragPreviewDataUrl !== null]);

  // Keep ResizeObserver & window resize listener stably mounted and rAF-coalesced so resizing
  // never tears down observers or spams redundant setBounds IPC calls per frame.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    let resizeRaf = 0;
    const scheduleSync = () => {
      if (resizeRaf) return;
      resizeRaf = window.requestAnimationFrame(() => {
        resizeRaf = 0;
        syncBoundsRef.current();
      });
    };
    const ro = new ResizeObserver(scheduleSync);
    ro.observe(el);
    window.addEventListener("resize", scheduleSync);
    return () => {
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      ro.disconnect();
      window.removeEventListener("resize", scheduleSync);
    };
  }, []);

  const handleOpenUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenIdx = activeSuggestIdxRef.current;
    const chosenSuggestion =
      chosenIdx >= 0 && chosenIdx < suggestionsRef.current.length
        ? suggestionsRef.current[chosenIdx]
        : null;
    hideSuggestions();
    if (chosenSuggestion) {
      setUrlInput(chosenSuggestion.url);
      urlInputRef.current?.blur();
      try {
        await window.diandian.browser.openUrl(chosenSuggestion.url, false);
      } catch (error) {
        onNotify(error instanceof Error ? error.message : "网址格式受限", "error");
      }
      return;
    }
    try {
      const resolved = resolveBrowserOmniboxInput(urlInput, searchEngineId);
      if (!resolved) return;
      setUrlInput(resolved.url);
      urlInputRef.current?.blur();
      await window.diandian.browser.openUrl(resolved.url, false);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "网址格式受限", "error");
    }
  };

  const handlePickSearchEngine = async () => {
    hideSuggestions();
    const anchorRect = omniboxRef.current?.getBoundingClientRect() ?? engineBtnRef.current?.getBoundingClientRect();
    setEngineMenuOpen(true);
    try {
      const res = await window.diandian.browser.pickSearchEngine({
        x: anchorRect ? anchorRect.left : 140,
        y: anchorRect ? anchorRect.bottom + 2 : 38,
        currentId: searchEngineId,
      });
      if (res?.selectedId && isBrowserSearchEngineId(res.selectedId)) {
        const nextId = saveBrowserSearchEngineId(res.selectedId);
        lastRemoteEngineRef.current = nextId;
        setSearchEngineId(nextId);
        void window.diandian.browser.setSearchEngine(nextId).catch(() => undefined);
        const inputEl = urlInputRef.current;
        if (inputEl) {
          const currentTabUrl = formatAddressUrl(activeTab?.url);
          const hasTypedQuery = urlInput.trim().length > 0 && urlInput.trim() !== currentTabUrl.trim();
          inputEl.focus();
          if (hasTypedQuery) {
            const len = inputEl.value.length;
            inputEl.setSelectionRange(len, len);
            triggerOmniboxSuggestions(urlInput, nextId);
          } else {
            inputEl.select();
          }
        }
      }
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "切换搜索引擎失败", "error");
    } finally {
      setEngineMenuOpen(false);
    }
  };

  const handleShowMoreMenu = async () => {
    const rect = moreBtnRef.current?.getBoundingClientRect();
    try {
      await window.diandian.browser.showMoreMenu({
        x: rect ? rect.right : window.innerWidth - 40,
        y: rect ? rect.bottom : 38,
      });
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "打开菜单失败", "error");
    }
  };

  return (
    <section className="browser-pane">
      {/* Ultra-clean 38px toolbar: Drag Grip + Back / Forward / Reload + URL Pill + More (···) + Modular Controls */}
      <div className={`browser-toolbar ${padTrafficLights ? "has-traffic-lights" : ""}`}>
        <PaneDragGrip paneId="browser" label="阅读窗" onDragStart={onDragStart} />

        <button
          type="button"
          className="btn icon-only ghost"
          disabled={!activeTab?.canGoBack}
          onClick={() => void window.diandian.browser.navigate("back")}
          title="后退"
        >
          <IconArrowLeft size={14} />
        </button>
        <button
          type="button"
          className="btn icon-only ghost"
          disabled={!activeTab?.canGoForward}
          onClick={() => void window.diandian.browser.navigate("forward")}
          title="前进"
        >
          <IconArrowRight size={14} />
        </button>
        <button
          type="button"
          className="btn icon-only ghost"
          onClick={() => void window.diandian.browser.navigate(activeTab?.isLoading ? "stop" : "reload")}
          title={activeTab?.isLoading ? "停止加载" : "刷新"}
        >
          {activeTab?.isLoading ? <IconClose size={13} /> : <IconRefresh size={13} />}
        </button>

        <form className="browser-url-form" onSubmit={(e) => void handleOpenUrl(e)}>
          <div ref={omniboxRef} className={`browser-omnibox ${engineMenuOpen ? "is-menu-open" : ""}`}>
            <button
              ref={engineBtnRef}
              type="button"
              className={`browser-engine-btn ${engineMenuOpen ? "is-open" : ""}`}
              aria-expanded={engineMenuOpen}
              aria-haspopup="menu"
              onClick={() => void handlePickSearchEngine()}
              title={`当前默认搜索：${activeEngine.label}（点击切换）`}
              aria-label={`切换搜索引擎，当前为 ${activeEngine.label}`}
            >
              <SearchEngineIcon engineId={activeEngine.id} size={13} />
              <span className="browser-engine-label">{activeEngine.shortLabel}</span>
              <IconChevronDown size={11} className="browser-engine-chevron" />
            </button>
            <span className="browser-omnibox-divider" aria-hidden="true" />
            <input
              ref={urlInputRef}
              className="browser-url-input"
              value={urlInput}
              onChange={(e) => {
                const next = e.target.value;
                setUrlInput(next);
                triggerOmniboxSuggestions(next);
              }}
              onFocus={(e) => {
                if (suggestBlurTimerRef.current !== null) {
                  window.clearTimeout(suggestBlurTimerRef.current);
                  suggestBlurTimerRef.current = null;
                }
                selectOnMouseUpRef.current = true;
                e.currentTarget.select();
              }}
              onBlur={() => {
                if (suggestBlurTimerRef.current !== null) {
                  window.clearTimeout(suggestBlurTimerRef.current);
                }
                suggestBlurTimerRef.current = window.setTimeout(() => {
                  suggestBlurTimerRef.current = null;
                  hideSuggestions();
                }, 160);
              }}
              onMouseUp={(e) => {
                if (selectOnMouseUpRef.current) {
                  selectOnMouseUpRef.current = false;
                  e.preventDefault();
                }
              }}
              onKeyDown={(e) => {
                const list = suggestionsRef.current;
                if (e.key === "ArrowDown" && suggestionsVisibleRef.current && list.length > 0) {
                  e.preventDefault();
                  const nextIdx = (activeSuggestIdxRef.current + 1) % list.length;
                  activeSuggestIdxRef.current = nextIdx;
                  pushSuggestionsPopover(urlInput.trim(), list, nextIdx);
                  return;
                }
                if (e.key === "ArrowUp" && suggestionsVisibleRef.current && list.length > 0) {
                  e.preventDefault();
                  const nextIdx = activeSuggestIdxRef.current <= 0 ? list.length - 1 : activeSuggestIdxRef.current - 1;
                  activeSuggestIdxRef.current = nextIdx;
                  pushSuggestionsPopover(urlInput.trim(), list, nextIdx);
                  return;
                }
                if (e.key === "Escape") {
                  if (suggestionsVisibleRef.current) {
                    e.preventDefault();
                    hideSuggestions();
                    return;
                  }
                  setUrlInput(formatAddressUrl(activeTab?.url));
                  e.currentTarget.blur();
                }
              }}
              placeholder={`用${activeEngine.shortLabel}搜索，或输入网址…`}
              spellCheck={false}
            />
          </div>
        </form>

        <button
          ref={moreBtnRef}
          type="button"
          className="btn icon-only ghost browser-more-btn"
          onClick={() => void handleShowMoreMenu()}
          title="页面缩放、登录态导入与更多"
        >
          <IconMoreHorizontal size={15} />
        </button>

        <PaneWindowControls
          paneLabel="阅读窗"
          shortcut="⌘\\"
          canMoveLeft={canMoveLeft}
          canMoveRight={canMoveRight}
          canMinimize={canMinimize}
          onMoveLeft={onMoveLeft}
          onMoveRight={onMoveRight}
          onMinimize={onMinimize}
        />

        {/* Sleek 2px Shimmer Progress Beam while loading */}
        {activeTab?.isLoading && <div className="browser-progress-beam" aria-hidden="true" />}
      </div>

      {/* Native WebContentsView Mount Viewport (shows crisp page snapshot during live drag reorder) */}
      <div className="browser-viewport" ref={viewportRef}>
        {dragPreviewDataUrl ? (
          <img
            src={dragPreviewDataUrl}
            alt=""
            className="browser-drag-snapshot"
            draggable={false}
          />
        ) : (
          <>
            {!genieRestoring && !browserState?.suppressed && dockBackdrop && (
              <img
                src={dockBackdrop.dataUrl}
                alt=""
                className="browser-dock-backdrop-strip"
                style={{ top: `${dockBackdrop.top}px`, height: `${dockBackdrop.height}px` }}
                draggable={false}
              />
            )}
            {!genieRestoring &&
              ((!dockVisible && !dockBackdrop && (!activeTab || activeTab.isLoading)) ||
                browserState?.suppressed) && (
                <div className="browser-placeholder">
                  <OrbitalLoader url={activeTab?.url || urlInput} suppressed={Boolean(browserState?.suppressed)} />
                </div>
              )}
          </>
        )}
      </div>
    </section>
  );
};
