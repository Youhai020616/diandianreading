import React, { useEffect, useRef, useState } from "react";
import { measureLayoutViewportRect } from "../app/browserBounds";
import type { ModulePaneId } from "../app/workspaceLayout";
import type { BrowserStateSnapshot } from "../types/desktop";
import {
  IconArrowLeft,
  IconArrowRight,
  IconClose,
  IconMoreHorizontal,
  IconRefresh,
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

  useEffect(() => {
    setUrlInput(formatAddressUrl(activeTab?.url));
    setDockBackdrop(null);
  }, [activeTab?.id, activeTab?.url]);

  useEffect(() => {
    return () => {
      if (clearBackdropTimerRef.current !== null) {
        window.clearTimeout(clearBackdropTimerRef.current);
        clearBackdropTimerRef.current = null;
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
      // Fixed 240px half-width covers both the porcelain Dock pill (~236px) and any outermost hover tooltip.
      const dockHalfW = 240;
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
    const target = urlInput.trim();
    if (!target) return;
    try {
      await window.diandian.browser.openUrl(target, false);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "网址格式受限", "error");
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
          <input
            className="browser-url-input"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="输入网址（如 weread.qq.com）…"
          />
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
