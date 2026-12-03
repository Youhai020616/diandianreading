import React, { useCallback, useEffect, useState } from "react";
import type { FloatingVinylActionKind, FloatingVinylStatePayload } from "../types/desktop";
import { formatAudioTime } from "./desktop/StudyMusicContext";

const DEFAULT_STATE: FloatingVinylStatePayload = {
  visible: true,
  theme: "light",
  title: "点点黑胶台",
  artist: "书房音乐",
  sourceLabel: "黑胶台",
  playing: false,
  isLoading: false,
  progress: 0,
  currentTimeSec: 0,
  durationSec: 0,
  lyric: "",
  soundOpen: false,
  soundLabel: "雨声",
  hasTrack: false,
  expandDir: "left",
  expanded: false,
};

const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Standalone transparent bottom-right Floating Vinyl Disc child window (#mini-vinyl).
 * Fixed 392x114 window with native main-process cursor tracking:
 * - Zero window resizing on hover (100% wobble-free spinning platter)
 * - 100% click-through outside the disc/capsule so webpages underneath stay fully interactive
 * - Works reliably over Electron WebContentsView on both macOS and Windows
 */
export const FloatingVinylOverlay: React.FC = () => {
  const [state, setState] = useState<FloatingVinylStatePayload>(DEFAULT_STATE);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    let alive = true;
    const applyState = (next: FloatingVinylStatePayload | null) => {
      if (!alive || !next) return;
      setState(next);
      document.documentElement.dataset.theme = next.theme;
      document.documentElement.classList.toggle("dark", next.theme === "dark");
      document.documentElement.classList.toggle("light", next.theme === "light");
    };

    void window.diandian.music.getFloatingState().then(applyState).catch(() => undefined);
    const off = window.diandian.music.onFloatingState(applyState);
    return () => {
      alive = false;
      off();
    };
  }, []);

  const sendAction = useCallback((kind: FloatingVinylActionKind) => {
    void window.diandian.music.sendFloatingAction({ kind }).catch(() => undefined);
  }, []);

  const handleContextMenu = useCallback(
    async (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const showMenu = window.diandian?.app?.showDockMenu;
      if (!showMenu) return;
      const discEl = e.currentTarget.querySelector(".fvinyl-disc-anchor") as HTMLElement | null;
      const rect = discEl?.getBoundingClientRect() ?? e.currentTarget.getBoundingClientRect();
      const res = await showMenu({
        anchorCenterX: rect.left + rect.width / 2,
        anchorTopY: rect.top - 4,
        items: [
          { id: "hdr", type: "header", label: state.title, sublabel: state.sourceLabel },
          { id: "sep-1", type: "separator" },
          { id: "toggle-play", label: state.playing ? "暂停播放" : "继续播放" },
          ...(state.hasTrack
            ? [
                { id: "prev", label: "上一首" },
                { id: "next", label: "下一首" },
              ]
            : []),
          { id: "open-turntable", label: "回到 3D 黑胶台" },
          { id: "dock", label: "收起到侧栏与底栏" },
          { id: "sep-2", type: "separator" },
          { id: "quit", label: "退出黑胶台", tone: "danger" },
        ],
      }).catch(() => ({ action: null }));
      const act = res?.action;
      if (
        act === "toggle-play" ||
        act === "prev" ||
        act === "next" ||
        act === "open-turntable" ||
        act === "dock" ||
        act === "quit"
      ) {
        sendAction(act);
      }
    },
    [sendAction, state.hasTrack, state.playing, state.sourceLabel, state.title],
  );

  const handleDiscPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();

      const startX = e.screenX;
      const startY = e.screenY;
      let startedDrag = false;

      const onMove = (ev: PointerEvent) => {
        const dist = Math.hypot(ev.screenX - startX, ev.screenY - startY);
        if (!startedDrag && dist >= 5) {
          startedDrag = true;
          setIsDragging(true);
          window.diandian.music.floatingDragStart();
        }
        if (startedDrag) {
          window.diandian.music.floatingDragMove();
        }
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        if (startedDrag) {
          setIsDragging(false);
          window.diandian.music.floatingDragEnd();
          return;
        }
        sendAction("toggle-play");
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    },
    [sendAction],
  );

  const expandDir = state.expandDir === "right" ? "right" : "left";
  const expanded = Boolean(state.expanded) && !isDragging;
  const ringOffset = RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, state.progress || 0)));
  const subtitle = state.lyric ? `♪ ${state.lyric}` : state.artist || "点点书房音乐";
  const timeText =
    state.durationSec > 0
      ? `${formatAudioTime(state.currentTimeSec)} / ${formatAudioTime(state.durationSec)}`
      : "";

  return (
    <div
      className={[
        "fvinyl-stage",
        `dir-${expandDir}`,
        expanded ? "is-expanded" : "is-compact",
        isDragging ? "is-dragging" : "",
        state.theme === "dark" ? "is-dark" : "is-light",
      ]
        .filter(Boolean)
        .join(" ")}
      onContextMenu={(e) => void handleContextMenu(e)}
    >
      {/* Smooth CSS-Only Hover Control Capsule (zero window resize!) */}
      <div
        className={`fvinyl-capsule dir-${expandDir} ${expanded ? "is-visible" : ""}`}
        role="region"
        aria-label="迷你黑胶播放器控制栏"
        aria-hidden={!expanded}
      >
        <div className="fvinyl-cap-top">
          <div className="fvinyl-cap-title-row">
            <span className={`fvinyl-cap-dot ${state.playing ? "is-live" : ""}`} aria-hidden="true" />
            <strong className="fvinyl-cap-title" title={state.title}>
              {state.isLoading ? "加载音源…" : state.title}
            </strong>
            <span className="fvinyl-cap-badge">{state.sourceLabel}</span>
          </div>
          <div className="fvinyl-cap-util">
            <button
              type="button"
              className="fvinyl-icon-btn"
              onClick={() => sendAction("open-turntable")}
              title="回到 3D 书房黑胶台"
              aria-label="回到 3D 书房黑胶台"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5 9.8V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.8" />
              </svg>
            </button>
            <button
              type="button"
              className="fvinyl-icon-btn"
              onClick={() => sendAction("dock")}
              title="收起到侧栏与底栏（音乐继续播放）"
              aria-label="收起悬浮黑胶盘"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 15l6 6 6-6" />
                <path d="M12 3v18" />
              </svg>
            </button>
          </div>
        </div>

        <div className={`fvinyl-cap-sub ${state.lyric ? "is-lyric" : ""}`} title={subtitle}>
          {subtitle}
        </div>

        <div className="fvinyl-cap-controls">
          <div className="fvinyl-transport">
            <button
              type="button"
              className="fvinyl-ctrl-btn"
              onClick={() => sendAction("prev")}
              title="上一首"
              aria-label="上一首"
            >
              ⏮
            </button>
            <button
              type="button"
              className={`fvinyl-play-btn ${state.playing ? "is-playing" : ""}`}
              onClick={() => sendAction("toggle-play")}
              title={state.playing ? "暂停" : "播放"}
              aria-label={state.playing ? "暂停" : "播放"}
            >
              {state.playing ? "❚❚" : "▶"}
            </button>
            <button
              type="button"
              className="fvinyl-ctrl-btn"
              onClick={() => sendAction("next")}
              title="下一首"
              aria-label="下一首"
            >
              ⏭
            </button>
          </div>

          {timeText && <span className="fvinyl-time">{timeText}</span>}
        </div>
      </div>

      {/* Stationary Pixel-Locked Spinning Miniature Vinyl Platter + Articulated Brass Tonearm */}
      <div
        className={`fvinyl-disc-anchor dir-${expandDir}`}
        onPointerDown={handleDiscPointerDown}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            sendAction("toggle-play");
          }
        }}
        title={
          state.playing
            ? `正在播放：${state.title}（点击暂停 · 拖动换位）`
            : `${state.title}（点击播放 · 拖动换位）`
        }
        aria-label={state.playing ? `暂停 ${state.title}` : `播放 ${state.title}`}
      >
        <div className={`fvinyl-platter ${state.playing ? "is-playing" : ""}`}>
          {/* Circular Progress Halo */}
          <svg className="fvinyl-progress-svg" viewBox="0 0 66 66" aria-hidden="true">
            <circle className="fvinyl-ring-track" cx="33" cy="33" r={RING_RADIUS} />
            <circle
              className="fvinyl-ring-fill"
              cx="33"
              cy="33"
              r={RING_RADIUS}
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={ringOffset}
            />
          </svg>

          {/* Rotating Micro-Groove Vinyl Record (strictly even integer dimensions for wobble-free spin) */}
          <div className={`fvinyl-record ${state.playing ? "is-spinning" : ""}`}>
            <div className="fvinyl-grooves" aria-hidden="true" />
            <div className="fvinyl-sheen" aria-hidden="true" />
            <div className="fvinyl-label">
              {state.coverUrl ? (
                <img src={state.coverUrl} alt="" className="fvinyl-cover" referrerPolicy="no-referrer" draggable={false} />
              ) : (
                <div className="fvinyl-label-fallback">
                  <span>点点</span>
                </div>
              )}
              <span className="fvinyl-spindle" aria-hidden="true" />
            </div>
          </div>

          {/* Articulated Miniature Brass Tonearm */}
          <div className={`fvinyl-tonearm ${state.playing ? "is-engaged" : ""}`} aria-hidden="true">
            <span className="fvinyl-arm-pivot" />
            <span className="fvinyl-arm-rod" />
            <span className="fvinyl-arm-head" />
          </div>
        </div>
      </div>
    </div>
  );
};
