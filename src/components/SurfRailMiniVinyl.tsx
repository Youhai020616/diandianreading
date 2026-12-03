import React from "react";
import { useOptionalStudyMusic } from "./desktop/StudyMusicContext";

interface SurfRailMiniVinylProps {
  inStudyRoom: boolean;
}

/**
 * Compact Vinyl Music Bar docked cleanly at the bottom of the left cloud-blue SurfRail
 * (above 小金毛 / 模型). Pure HTML so WebContentsView never occludes it; provides
 * instant play/pause/skip, 1-click jump back to the 3D Vinyl Turntable, and pop-out toggle
 * for the bottom-right transparent floating vinyl disc.
 */
export const SurfRailMiniVinyl: React.FC<SurfRailMiniVinylProps> = ({ inStudyRoom }) => {
  const music = useOptionalStudyMusic();
  if (!music) return null;

  const {
    currentTrack,
    isPlaying,
    isLoadingTrack,
    activeLyricText,
    soundOpen,
    activeSoundLabel,
    sourceLabel,
    hasSession,
    floatingVisible,
    togglePlayPause,
    exitSession,
    stepTrack,
    toggleFloatingVinyl,
    openStudyTurntable,
  } = music;

  if (!hasSession) {
    return (
      <div className="surf-vinyl-idle">
        <button
          type="button"
          className="surf-vinyl-idle-main"
          onClick={openStudyTurntable}
          title="进入 3D 书房黑胶音乐台（支持本地无损 & 网易云）"
        >
          <span className="surf-vinyl-mini-disc is-idle" aria-hidden="true">
            <span className="surf-vinyl-mini-core" />
          </span>
          <span className="surf-vinyl-idle-label">点点黑胶台</span>
        </button>
        <button
          type="button"
          className="surf-vinyl-btn is-play"
          onClick={togglePlayPause}
          title="播放书房精选唱片"
          aria-label="播放书房精选唱片"
        >
          ▶
        </button>
      </div>
    );
  }

  const title = isLoadingTrack
    ? "加载音源…"
    : currentTrack?.title ?? `${activeSoundLabel} · 环境音`;
  const sub = activeLyricText
    ? `♪ ${activeLyricText}`
    : currentTrack?.artist ?? (soundOpen ? "伴读白噪音运行中" : "点点黑胶台");

  const handleCardContextMenu = async (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const showMenu = window.diandian?.app?.showDockMenu;
    if (!showMenu) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const res = await showMenu({
      anchorCenterX: rect.left + rect.width / 2,
      anchorTopY: rect.top - 4,
      items: [
        { id: "hdr", type: "header", label: title, sublabel: sourceLabel },
        { id: "sep-1", type: "separator" },
        { id: "toggle-play", label: isPlaying ? "暂停播放" : "继续播放" },
        ...(currentTrack ? [{ id: "next", label: "下一首" }] : []),
        { id: "open-turntable", label: "进入 3D 黑胶台" },
        ...(!inStudyRoom
          ? [
              {
                id: "toggle-floating",
                label: floatingVisible ? "收起右下角悬浮盘" : "弹出右下角悬浮盘",
              },
            ]
          : []),
        { id: "sep-2", type: "separator" },
        { id: "quit", label: "退出黑胶台", tone: "danger" },
      ],
    }).catch(() => ({ action: null }));
    if (res?.action === "toggle-play") togglePlayPause();
    else if (res?.action === "next") stepTrack(1);
    else if (res?.action === "open-turntable") openStudyTurntable();
    else if (res?.action === "toggle-floating") toggleFloatingVinyl();
    else if (res?.action === "quit") exitSession();
  };

  return (
    <div
      className={`surf-vinyl-card ${isPlaying || soundOpen ? "is-active" : ""}`}
      onContextMenu={(e) => void handleCardContextMenu(e)}
    >
      <button
        type="button"
        className="surf-vinyl-disc-btn"
        onClick={openStudyTurntable}
        title="进入 3D 书房黑胶台查看唱片与歌词"
        aria-label="进入 3D 书房黑胶台"
      >
        <span className={`surf-vinyl-mini-disc ${isPlaying ? "is-spinning" : ""}`}>
          {currentTrack?.coverUrl ? (
            <img src={currentTrack.coverUrl} alt="" className="surf-vinyl-mini-cover" referrerPolicy="no-referrer" draggable={false} />
          ) : (
            <span className="surf-vinyl-mini-core" />
          )}
          <span className="surf-vinyl-mini-spindle" aria-hidden="true" />
        </span>
      </button>

      <button
        type="button"
        className="surf-vinyl-meta"
        onClick={openStudyTurntable}
        title={`${title} · 点击回到 3D 黑胶台`}
      >
        <strong className="surf-vinyl-title">{title}</strong>
        <span className={`surf-vinyl-sub ${activeLyricText ? "is-lyric" : ""}`}>{sub}</span>
      </button>

      <div className="surf-vinyl-actions">
        <button
          type="button"
          className={`surf-vinyl-btn is-play ${isPlaying ? "is-playing" : ""}`}
          onClick={togglePlayPause}
          title={isPlaying ? "暂停" : "播放"}
          aria-label={isPlaying ? "暂停" : "播放"}
        >
          {isPlaying ? "❚❚" : "▶"}
        </button>
        {currentTrack && (
          <button
            type="button"
            className="surf-vinyl-btn"
            onClick={() => stepTrack(1)}
            title="下一首"
            aria-label="下一首"
          >
            ⏭
          </button>
        )}
        {!inStudyRoom && (
          <button
            type="button"
            className={`surf-vinyl-btn is-float-toggle ${floatingVisible ? "active" : ""}`}
            onClick={toggleFloatingVinyl}
            title={floatingVisible ? "收起右下角悬浮黑胶盘" : "弹出右下角悬浮黑胶盘"}
            aria-label={floatingVisible ? "收起右下角悬浮黑胶盘" : "弹出右下角悬浮黑胶盘"}
            aria-pressed={floatingVisible}
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="2.6" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
};
