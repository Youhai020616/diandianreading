import React, { useEffect, useMemo, useState } from "react";

export interface StudyMapZoneMeta {
  eyebrow: string;
  areaTitle: string;
  areaSubtitle: string;
  chapterCode: string;
}

const STATIC_STUDY_TIPS: readonly string[] = [
  "点击书桌上的笔记本，可打开黑胶音乐台导入本地无损音频或同步网易云歌单。",
  "双指捏合或滚动滚轮可跟随光标缩放书房细节，右键拖动平移，按 R 或双击空白处回全景。",
  "离开书房去读本地书或逛微信读书时，黑胶音乐与雨声会在右下角继续陪伴你。",
  "按下 ⌘⇧H 可在「点点书房」与你刚才正在阅读的工作区之间一键传送往返。",
  "点击墙面灵感板，可贴入书籍金句与拍立得照片，自由拖拽排版你的阅读记忆墙。",
  "轻点左上角光影切换或台灯，可随时在「晴蓝白昼」与「静夜书房」之间切换氛围。",
  "点击墙上的 3D 书架，可以把下载好的本地电子书像实体书一样翻阅、整理与归档。",
];

// Keep a stable rotating index across entries so each visit shows a fresh tip without flashing on re-render
let tipVisitCursor = Math.floor(Math.random() * STATIC_STUDY_TIPS.length);

export function resolveStudyMapZoneMeta(options: {
  isNight: boolean;
  destination?: "overview" | "laptop";
  now?: Date;
}): StudyMapZoneMeta {
  const { isNight, destination = "overview", now = new Date() } = options;
  if (destination === "laptop") {
    return {
      eyebrow: "DIANDIAN SANCTUARY · VINYL LOUNGE",
      areaTitle: "点点书房 · 黑胶音乐台",
      areaSubtitle: isNight ? "午夜唱片角 · 暖光微醺" : "晴蓝午后 · 黑胶轻旋",
      chapterCode: "ZONE 02",
    };
  }

  const hour = now.getHours();
  if (isNight) {
    const sub =
      hour >= 23 || hour < 5
        ? "子夜静思 · 台灯长明"
        : "静夜书房 · 暖灯微澜";
    return {
      eyebrow: "DIANDIAN SANCTUARY · NIGHT STUDY",
      areaTitle: "点点书房",
      areaSubtitle: sub,
      chapterCode: "HOME · NIGHT",
    };
  }

  const sub =
    hour >= 5 && hour < 11
      ? "晴蓝晨光 · 书页初展"
      : hour >= 11 && hour < 17
        ? "晴蓝午后 · 静谧阅读领地"
        : "暮色暖光 · 归巢读书时分";
  return {
    eyebrow: "DIANDIAN SANCTUARY · DAY STUDY",
    areaTitle: "点点书房",
    areaSubtitle: sub,
    chapterCode: "HOME · DAY",
  };
}

export function pickNextStudyTip(recentBookTitle?: string): string {
  const pool = recentBookTitle
    ? [
        `书桌上仍保留着《${recentBookTitle}》的阅读进度，点开工作台即可接着翻阅。`,
        ...STATIC_STUDY_TIPS,
      ]
    : STATIC_STUDY_TIPS;
  const tip = pool[tipVisitCursor % pool.length] ?? STATIC_STUDY_TIPS[0]!;
  tipVisitCursor = (tipVisitCursor + 1) % 1000;
  return tip;
}

interface StudyRoomMapLoaderProps {
  theme: "light" | "dark";
  progress: number;
  stageText: string;
  destination?: "overview" | "laptop";
  bookCount?: number;
  draftCount?: number;
  notebookCount?: number;
  recentBookTitle?: string;
  exiting?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
}

/**
 * Cozy Game-Map Loading Screen shown when entering the 3D Study Room.
 * Replaces raw technical loading strings with an atmospheric sanctuary map emblem,
 * smooth real-asset progress rail, and rotating reading-world tips.
 */
export const StudyRoomMapLoader: React.FC<StudyRoomMapLoaderProps> = ({
  theme,
  progress,
  stageText,
  destination = "overview",
  bookCount = 0,
  draftCount = 0,
  notebookCount = 0,
  recentBookTitle,
  exiting = false,
  errorMessage = null,
  onRetry,
}) => {
  const isNight = theme === "dark";
  const zone = useMemo(
    () => resolveStudyMapZoneMeta({ isNight, destination }),
    [destination, isNight],
  );
  const [tip] = useState(() => pickNextStudyTip(recentBookTitle));
  const clampedPct = Math.max(6, Math.min(100, Math.round(progress)));

  return (
    <div
      className={`study-map-loader ${isNight ? "is-night" : "is-day"} ${exiting ? "is-exiting" : ""}`}
      role="status"
      aria-live="polite"
      aria-busy={!exiting && !errorMessage}
    >
      {/* Subtle topographic radial glow & soft corner vignette */}
      <div className="study-map-bg-grid" aria-hidden="true" />
      <div className="study-map-bg-glow" aria-hidden="true" />

      {/* Top-Left Game Map Area Pin */}
      <div className="study-map-pin">
        <span className="study-map-pin-diamond" aria-hidden="true" />
        <div className="study-map-pin-text">
          <span className="study-map-pin-code">{zone.chapterCode}</span>
          <strong>{zone.areaSubtitle}</strong>
        </div>
      </div>

      {/* Center Compass Astrolabe Emblem + Destination Title + Smooth Progress Rail */}
      <div className="study-map-center">
        <div className={`study-map-emblem ${errorMessage ? "is-error" : ""}`} aria-hidden="true">
          <svg className="study-map-compass-outer" viewBox="0 0 120 120" fill="none">
            <circle cx="60" cy="60" r="52" stroke="currentColor" strokeWidth="1" strokeDasharray="3 5" opacity="0.45" />
            <circle cx="60" cy="60" r="41" stroke="currentColor" strokeWidth="1.15" opacity="0.28" />
            <path d="M60 4V16M60 104V116M4 60H16M104 60H116" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.72" />
            <path d="M22 22L29 29M91 91L98 98M98 22L91 29M29 91L22 98" stroke="currentColor" strokeWidth="1" strokeLinecap="round" opacity="0.42" />
          </svg>
          <svg className="study-map-compass-inner" viewBox="0 0 72 72" fill="none">
            <path
              d="M36 9L43 29L63 36L43 43L36 63L29 43L9 36L29 29L36 9Z"
              fill="currentColor"
              fillOpacity="0.16"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            <circle cx="36" cy="36" r="4.5" fill="currentColor" />
          </svg>
        </div>

        <span className="study-map-eyebrow">{zone.eyebrow}</span>
        <h2 className="study-map-title">{zone.areaTitle}</h2>

        {errorMessage ? (
          <div className="study-map-error-box">
            <p>未能顺利进入书房：{errorMessage}</p>
            {onRetry && (
              <button type="button" className="study-map-retry-btn" onClick={onRetry}>
                重新推门进入
              </button>
            )}
          </div>
        ) : (
          <div className="study-map-progress-wrap">
            <div className="study-map-progress-track">
              <div className="study-map-progress-fill" style={{ width: `${clampedPct}%` }} />
            </div>
            <div className="study-map-progress-meta">
              <span className="study-map-stage">{stageText}</span>
              <span className="study-map-pct">{clampedPct}%</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom RPG Map Loading Tip Bar & Sanctuary Inventory Stats */}
      <footer className="study-map-footer">
        <div className="study-map-tip">
          <span className="study-map-tip-badge">✦ 书房手记</span>
          <p className="study-map-tip-text">{tip}</p>
        </div>

        {(bookCount > 0 || draftCount > 0 || notebookCount > 0) && (
          <div className="study-map-inventory" aria-hidden="true">
            <span>藏书 {bookCount}</span>
            <i>·</i>
            <span>草稿 {draftCount}</span>
            <i>·</i>
            <span>空间 {notebookCount}</span>
          </div>
        )}
      </footer>
    </div>
  );
};

interface StudyRoomArrivalBannerProps {
  visible: boolean;
  theme: "light" | "dark";
  destination?: "overview" | "laptop";
  bookCount: number;
  playingTitle?: string;
}

/**
 * Non-blocking RPG Area Arrival Banner ("Entered 点点书房") that gently glides in
 * right after the 3D Study Room reveals itself and dissolves naturally after ~2.4s.
 */
export const StudyRoomArrivalBanner: React.FC<StudyRoomArrivalBannerProps> = ({
  visible,
  theme,
  destination = "overview",
  bookCount,
  playingTitle,
}) => {
  const [rendered, setRendered] = useState(false);
  const [fadingOut, setFadingOut] = useState(false);

  const isNight = theme === "dark";
  const zone = useMemo(
    () => resolveStudyMapZoneMeta({ isNight, destination }),
    [destination, isNight],
  );

  useEffect(() => {
    if (!visible) return;
    setRendered(true);
    setFadingOut(false);
    const fadeTimer = window.setTimeout(() => setFadingOut(true), 2100);
    const hideTimer = window.setTimeout(() => setRendered(false), 2680);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, [visible, destination]);

  if (!rendered) return null;

  const caption = playingTitle
    ? `♪ 正在播放《${playingTitle}》`
    : bookCount > 0
      ? `藏书 ${bookCount} 册 · 欢迎回到你的私人阅读领地`
      : "欢迎回到你的私人阅读领地";

  return (
    <div
      className={`study-arrival-banner ${isNight ? "is-night" : "is-day"} ${fadingOut ? "is-fading" : ""}`}
      aria-hidden="true"
    >
      <div className="study-arrival-ornament">
        <span className="study-arrival-line" />
        <span className="study-arrival-star">✦</span>
        <span className="study-arrival-line" />
      </div>
      <span className="study-arrival-eyebrow">{zone.eyebrow}</span>
      <strong className="study-arrival-title">
        {zone.areaTitle}
        <small> · {zone.areaSubtitle}</small>
      </strong>
      <span className="study-arrival-caption">{caption}</span>
    </div>
  );
};
