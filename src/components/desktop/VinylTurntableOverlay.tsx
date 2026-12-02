import React, { useEffect, useMemo, useRef, useState } from "react";
import type { NeteasePlaylistSummary } from "../../types/desktop";
import { IconClose, IconFolder, IconPlus, IconQrCode, IconRefresh, IconSearch, IconTrash } from "../Icons";
import {
  CURATED_TRACKS,
  formatAudioTime,
  QUICK_NETEASE_PLAYLISTS,
  SOURCE_LABELS,
  useStudyMusic,
} from "./StudyMusicContext";

export type {
  VinylNowPlayingSnapshot,
  VinylPlayMode,
  VinylSourceTab,
  VinylTrackItem,
} from "./StudyMusicContext";

interface VinylTurntableOverlayProps {
  visible: boolean;
  onExit: () => void;
}

/**
 * Boutique 3D-Laptop Interactive Vinyl Turntable UI.
 * Pure synchronized view over the persistent App-level <StudyMusicProvider>, so leaving
 * the 3D Study Room never interrupts playback, queue, lyrics, NetEase sessions, or ambient audio.
 */
export const VinylTurntableOverlay: React.FC<VinylTurntableOverlayProps> = ({
  visible,
  onExit,
}) => {
  const {
    activeTab,
    setActiveTab,
    currentTrack,
    isPlaying,
    isLoadingTrack,
    currentTime,
    duration,
    volume,
    setVolume,
    playMode,
    cyclePlayMode,
    lyrics,
    activeLyricIndex,
    activeLyricText,
    playTrack,
    togglePlayPause,
    stepTrack,
    seekTo,
    localTracks,
    importingLocal,
    importLocal,
    removeLocalTrack,
    neteaseAccount,
    pinnedPlaylists,
    userPlaylists,
    activePlaylistName,
    activePlaylistId,
    neteaseTracks,
    neteaseInput,
    setNeteaseInput,
    neteaseLoading,
    qrState,
    loadNeteasePlaylist,
    submitNeteaseInput,
    startNeteaseQr,
    cancelNeteaseQr,
    logoutNetease,
    removePinnedPlaylist,
  } = useStudyMusic();

  const lyricListRef = useRef<HTMLDivElement | null>(null);
  const [leftView, setLeftView] = useState<"vinyl" | "lyrics">("vinyl");

  useEffect(() => {
    if (leftView !== "lyrics" || activeLyricIndex < 0) return;
    const container = lyricListRef.current;
    const target = container?.children[activeLyricIndex] as HTMLElement | undefined;
    if (target && container) {
      const top = target.offsetTop - container.clientHeight * 0.42 + target.clientHeight * 0.5;
      container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }, [activeLyricIndex, leftView]);

  const allNeteaseChips = useMemo(() => {
    const merged: NeteasePlaylistSummary[] = [];
    const seen = new Set<string>();
    for (const pl of [...userPlaylists, ...pinnedPlaylists]) {
      if (seen.has(pl.id)) continue;
      seen.add(pl.id);
      merged.push(pl);
    }
    return merged;
  }, [pinnedPlaylists, userPlaylists]);

  return (
    <div className={`vinyl-deck-root ${visible ? "is-open" : ""}`}>
      {/* Top Header Bar */}
      <header className="vinyl-topbar">
        <div className="vinyl-brand">
          <span className={`vinyl-brand-dot ${isPlaying ? "is-playing" : ""}`} aria-hidden="true" />
          <strong>点点黑胶台</strong>
        </div>

        <nav className="vinyl-tabs" role="tablist" aria-label="音乐来源">
          {(
            [
              { id: "curated", label: "书房精选" },
              { id: "local", label: `本地音乐${localTracks.length > 0 ? ` (${localTracks.length})` : ""}` },
              { id: "netease", label: "网易云" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`vinyl-tab ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          className="vinyl-exit-btn"
          onClick={onExit}
          title="返回 3D 书房全景（音乐会在后台继续播放 · Esc）"
        >
          ← 返回书房
        </button>
      </header>

      {/* Main Split Stage: Left Vinyl Turntable / Lyrics, Right Tracklist */}
      <div className="vinyl-body">
        {/* Left: Spinning Vinyl Turntable & Controls */}
        <section className="vinyl-stage-left">
          <div className="vinyl-view-toggle">
            <button
              type="button"
              className={`vinyl-mini-pill ${leftView === "vinyl" ? "active" : ""}`}
              onClick={() => setLeftView("vinyl")}
            >
              黑胶唱盘
            </button>
            <button
              type="button"
              className={`vinyl-mini-pill ${leftView === "lyrics" ? "active" : ""}`}
              onClick={() => setLeftView("lyrics")}
            >
              歌词{lyrics.length > 0 ? ` (${lyrics.length})` : ""}
            </button>
          </div>

          {leftView === "vinyl" ? (
            <div
              className="vinyl-platter-area"
              onClick={togglePlayPause}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  togglePlayPause();
                }
              }}
              title={isPlaying ? "点击暂停唱片" : "点击放下唱针开始播放"}
            >
              <div className={`vinyl-platter-ring ${isPlaying ? "is-playing" : ""}`}>
                <div className={`vinyl-disc ${isPlaying ? "is-spinning" : ""}`}>
                  <div className="vinyl-grooves" aria-hidden="true" />
                  <div className="vinyl-sheen" aria-hidden="true" />
                  <div className="vinyl-label">
                    {currentTrack?.coverUrl ? (
                      <img src={currentTrack.coverUrl} alt="" className="vinyl-cover-img" draggable={false} />
                    ) : (
                      <div className="vinyl-label-fallback">
                        <span>点点</span>
                        <small>VINYL</small>
                      </div>
                    )}
                    <span className="vinyl-spindle" aria-hidden="true" />
                  </div>
                </div>
              </div>

              {/* Articulated Brass Tonearm */}
              <div className={`vinyl-tonearm ${isPlaying ? "is-engaged" : ""}`} aria-hidden="true">
                <span className="vinyl-tonearm-pivot" />
                <span className="vinyl-tonearm-rod" />
                <span className="vinyl-tonearm-head" />
              </div>
            </div>
          ) : (
            <div ref={lyricListRef} className="vinyl-lyrics-box">
              {lyrics.length > 0 ? (
                lyrics.map((line, idx) => (
                  <button
                    key={`${line.timeSec}-${idx}`}
                    type="button"
                    className={`vinyl-lyric-line ${idx === activeLyricIndex ? "is-active" : ""}`}
                    onClick={() => seekTo(line.timeSec)}
                  >
                    {line.text}
                  </button>
                ))
              ) : (
                <div className="vinyl-lyrics-empty">
                  <span>{currentTrack ? "当前曲目暂无同步歌词" : "选择一首曲目开始聆听"}</span>
                  <small>本地音频支持自动读取同名 .lrc 歌词文件</small>
                </div>
              )}
            </div>
          )}

          {/* Now Playing Track Info + Active Lyric Whisper */}
          <div className="vinyl-now-meta">
            <div className="vinyl-now-title" title={currentTrack?.title || "点点书房 · 黑胶音乐台"}>
              {isLoadingTrack ? "正在加载音源…" : currentTrack?.title || "选择一张唱片开始播放"}
            </div>
            <div className="vinyl-now-sub">
              <span>
                {currentTrack
                  ? `${currentTrack.artist} · ${SOURCE_LABELS[currentTrack.source]}`
                  : "书房精选 · 本地无损 · 网易云"}
              </span>
            </div>
            {leftView === "vinyl" && activeLyricText && (
              <div className="vinyl-lyric-whisper" title={activeLyricText}>
                {activeLyricText}
              </div>
            )}
          </div>

          {/* Seek Scrubber */}
          <div className="vinyl-progress-row">
            <span className="vinyl-time">{formatAudioTime(currentTime)}</span>
            <input
              type="range"
              className="vinyl-scrubber"
              min={0}
              max={Math.max(1, duration)}
              step={0.5}
              value={Math.min(currentTime, Math.max(1, duration))}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="播放进度"
            />
            <span className="vinyl-time">{formatAudioTime(duration)}</span>
          </div>

          {/* Primary Transport Controls */}
          <div className="vinyl-controls">
            <button
              type="button"
              className="vinyl-ctrl-btn subtle"
              onClick={cyclePlayMode}
              title={playMode === "list" ? "列表循环" : playMode === "single" ? "单曲循环" : "随机播放"}
            >
              {playMode === "list" ? "↻" : playMode === "single" ? "①" : "⤮"}
            </button>
            <button type="button" className="vinyl-ctrl-btn" onClick={() => stepTrack(-1)} title="上一首">
              ⏮
            </button>
            <button
              type="button"
              className="vinyl-play-btn"
              onClick={togglePlayPause}
              title={isPlaying ? "暂停" : "播放"}
            >
              {isPlaying ? "❚❚" : "▶"}
            </button>
            <button type="button" className="vinyl-ctrl-btn" onClick={() => stepTrack(1)} title="下一首">
              ⏭
            </button>
            <div className="vinyl-vol-wrap" title={`唱片音量 ${Math.round(volume * 100)}%`}>
              <span className="vinyl-vol-icon" aria-hidden="true">♪</span>
              <input
                type="range"
                className="vinyl-vol-slider"
                min={0}
                max={1}
                step={0.04}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="黑胶音乐音量"
              />
            </div>
          </div>
        </section>

        {/* Right: Source Browser & Tracklist */}
        <section className="vinyl-stage-right">
          {activeTab === "curated" && (
            <div className="vinyl-pane">
              <div className="vinyl-pane-head">
                <div>
                  <h3>书房精选唱片</h3>
                  <p>内置 5 首免联网书房氛围曲目，点击即可播放</p>
                </div>
              </div>
              <div className="vinyl-track-list">
                {CURATED_TRACKS.map((track, idx) => {
                  const isCurrent = currentTrack?.id === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      className={`vinyl-track-row ${isCurrent ? "is-current" : ""}`}
                      onClick={() => void playTrack(track, CURATED_TRACKS)}
                    >
                      <span className="vinyl-track-idx">
                        {isCurrent && isPlaying ? "♪" : String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="vinyl-track-meta">
                        <strong>{track.title}</strong>
                        <span>{track.artist}</span>
                      </span>
                      <span className="vinyl-track-tag">{track.formatLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "local" && (
            <div className="vinyl-pane">
              <div className="vinyl-pane-head">
                <div>
                  <h3>我的本地曲库</h3>
                  <p>支持 MP3 / FLAC / M4A / WAV，自动识别内嵌封面与同名 .lrc 歌词</p>
                </div>
                <div className="vinyl-head-actions">
                  <button
                    type="button"
                    className="vinyl-action-btn primary"
                    disabled={importingLocal}
                    onClick={() => void importLocal("files")}
                  >
                    <IconPlus size={12} />
                    <span>选文件</span>
                  </button>
                  <button
                    type="button"
                    className="vinyl-action-btn"
                    disabled={importingLocal}
                    onClick={() => void importLocal("directory")}
                  >
                    <IconFolder size={12} />
                    <span>选文件夹</span>
                  </button>
                </div>
              </div>

              {localTracks.length === 0 ? (
                <div className="vinyl-empty-state">
                  <div className="vinyl-empty-disc" aria-hidden="true">♫</div>
                  <strong>还没有导入本地唱片</strong>
                  <p>点击右上角导入电脑里的 MP3 / FLAC 无损音频，纯离线保存在本地。</p>
                </div>
              ) : (
                <div className="vinyl-track-list">
                  {localTracks.map((track, idx) => {
                    const isCurrent = currentTrack?.id === track.id;
                    return (
                      <div key={track.id} className={`vinyl-track-row-wrap ${isCurrent ? "is-current" : ""}`}>
                        <button
                          type="button"
                          className={`vinyl-track-row ${isCurrent ? "is-current" : ""}`}
                          onClick={() => void playTrack(track, localTracks)}
                        >
                          {track.coverUrl ? (
                            <img src={track.coverUrl} alt="" className="vinyl-row-cover" />
                          ) : (
                            <span className="vinyl-track-idx">
                              {isCurrent && isPlaying ? "♪" : String(idx + 1).padStart(2, "0")}
                            </span>
                          )}
                          <span className="vinyl-track-meta">
                            <strong>{track.title}</strong>
                            <span>{track.artist}</span>
                          </span>
                          <span className="vinyl-track-tag">{track.formatLabel}</span>
                        </button>
                        <button
                          type="button"
                          className="vinyl-row-del"
                          onClick={() => void removeLocalTrack(track.id)}
                          title="从黑胶库移除"
                          aria-label={`移除 ${track.title}`}
                        >
                          <IconTrash size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === "netease" && (
            <div className="vinyl-pane">
              <div className="vinyl-pane-head">
                <div className="vinyl-netease-account">
                  {neteaseAccount.loggedIn ? (
                    <>
                      {neteaseAccount.avatarUrl && (
                        <img src={neteaseAccount.avatarUrl} alt="" className="vinyl-ne-avatar" />
                      )}
                      <div>
                        <h3>{neteaseAccount.nickname || "网易云已登录"}</h3>
                        <p>已同步个人歌单 · Cookie 仅本地加密保存</p>
                      </div>
                    </>
                  ) : (
                    <div>
                      <h3>网易云音乐</h3>
                      <p>可直接搜歌 / 贴公开歌单链接，或扫码同步「我喜欢的音乐」</p>
                    </div>
                  )}
                </div>
                <div className="vinyl-head-actions">
                  {neteaseAccount.loggedIn ? (
                    <button type="button" className="vinyl-action-btn" onClick={() => void logoutNetease()}>
                      退出登录
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="vinyl-action-btn netease"
                      onClick={() => void startNeteaseQr()}
                    >
                      <IconQrCode size={12} />
                      <span>扫码登录</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Search Songs OR Paste Playlist Link */}
              <form
                className="vinyl-ne-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitNeteaseInput();
                }}
              >
                <IconSearch size={13} className="vinyl-ne-search-icon" />
                <input
                  value={neteaseInput}
                  onChange={(e) => setNeteaseInput(e.target.value)}
                  placeholder="搜歌名/歌手，或粘贴网易云歌单链接 / ID…"
                  spellCheck={false}
                />
                <button type="submit" className="vinyl-ne-go" disabled={neteaseLoading || !neteaseInput.trim()}>
                  {neteaseLoading ? "…" : "加载"}
                </button>
              </form>

              {/* Playlists Ribbon (Personal + Pinned + Quick Charts) */}
              <div className="vinyl-ne-chips">
                {allNeteaseChips.map((pl) => {
                  const isPinnedOnly = !userPlaylists.some((u) => u.id === pl.id);
                  return (
                    <span key={pl.id} className={`vinyl-ne-chip ${activePlaylistId === pl.id ? "active" : ""}`}>
                      <button
                        type="button"
                        className="vinyl-ne-chip-main"
                        onClick={() => void loadNeteasePlaylist(pl.id, false)}
                      >
                        {pl.isLiked ? "♥ " : ""}
                        {pl.name}
                      </button>
                      {isPinnedOnly && (
                        <button
                          type="button"
                          className="vinyl-ne-chip-x"
                          onClick={() => void removePinnedPlaylist(pl.id)}
                          aria-label={`移除收藏歌单 ${pl.name}`}
                        >
                          <IconClose size={10} />
                        </button>
                      )}
                    </span>
                  );
                })}
                {QUICK_NETEASE_PLAYLISTS.filter((q) => !allNeteaseChips.some((c) => c.id === q.id)).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className={`vinyl-ne-chip vinyl-ne-chip-main ${activePlaylistId === q.id ? "active" : ""}`}
                    onClick={() => void loadNeteasePlaylist(q.id, false)}
                  >
                    {q.name}
                  </button>
                ))}
              </div>

              {/* In-Deck QR Login Panel */}
              {qrState?.open ? (
                <div className="vinyl-qr-card">
                  <div className="vinyl-qr-img-wrap">
                    <img src={qrState.qrDataUrl} alt="网易云登录二维码" className="vinyl-qr-img" />
                    {qrState.expired && (
                      <button
                        type="button"
                        className="vinyl-qr-refresh"
                        onClick={() => void startNeteaseQr()}
                      >
                        <IconRefresh size={14} />
                        <span>点击刷新</span>
                      </button>
                    )}
                  </div>
                  <strong>{qrState.message}</strong>
                  <button
                    type="button"
                    className="vinyl-action-btn"
                    onClick={cancelNeteaseQr}
                  >
                    取消扫码
                  </button>
                </div>
              ) : neteaseTracks.length === 0 ? (
                <div className="vinyl-empty-state">
                  <div className="vinyl-empty-disc is-netease" aria-hidden="true">♪</div>
                  <strong>{neteaseLoading ? "正在从网易云加载曲目…" : "点上方歌单或搜索曲目开始听"}</strong>
                  <p>支持直接搜索曲目、粘贴公开歌单链接，或扫码登录同步自己的红心歌单。</p>
                </div>
              ) : (
                <>
                  {activePlaylistName && (
                    <div className="vinyl-ne-subbar">
                      <span>{activePlaylistName}</span>
                      <small>{neteaseTracks.length} 首</small>
                    </div>
                  )}
                  <div className="vinyl-track-list">
                    {neteaseTracks.map((track, idx) => {
                      const isCurrent = currentTrack?.id === track.id;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          className={`vinyl-track-row ${isCurrent ? "is-current" : ""}`}
                          onClick={() => void playTrack(track, neteaseTracks)}
                        >
                          {track.coverUrl ? (
                            <img src={`${track.coverUrl}?param=72y72`} alt="" className="vinyl-row-cover" />
                          ) : (
                            <span className="vinyl-track-idx">
                              {isCurrent && isPlaying ? "♪" : String(idx + 1).padStart(2, "0")}
                            </span>
                          )}
                          <span className="vinyl-track-meta">
                            <strong>{track.title}</strong>
                            <span>{track.artist}</span>
                          </span>
                          {track.fee === 1 && <span className="vinyl-track-tag is-vip">VIP</span>}
                          {track.durationSec && (
                            <span className="vinyl-track-dur">{formatAudioTime(track.durationSec)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
