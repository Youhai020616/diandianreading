import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { StudyTvChannel, StudyTvStateSnapshot } from "../../types/desktop";
import { IconClose, IconGlobe, IconPlus, IconRefresh, IconTrash, SiteBrandIcon } from "../Icons";

export type SmartTvMode = "launcher" | "web";

interface BuiltinTvChannel {
  id: string;
  name: string;
  subtitle: string;
  url: string;
  gradient: string;
  badge: string;
}

const BUILTIN_TV_CHANNELS: readonly BuiltinTvChannel[] = [
  {
    id: "builtin-kubb",
    name: "酷播",
    subtitle: "高清视频",
    url: "https://www.kubb.tv/",
    gradient: "linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)",
    badge: "视频",
  },
  {
    id: "builtin-bilibili",
    name: "哔哩哔哩",
    subtitle: "番剧 · 纪录片 · 读书视频",
    url: "https://www.bilibili.com/",
    gradient: "linear-gradient(135deg, #fb7299 0%, #f43f5e 100%)",
    badge: "视频",
  },
  {
    id: "builtin-youtube",
    name: "YouTube",
    subtitle: "纪录片 · 访谈 · 伴读直播",
    url: "https://www.youtube.com/",
    gradient: "linear-gradient(135deg, #dc2626 0%, #ef4444 100%)",
    badge: "视频",
  },
  {
    id: "builtin-cctv",
    name: "央视频",
    subtitle: "新闻 · 频道直播 · 纪录片",
    url: "https://www.yangshipin.cn/",
    gradient: "linear-gradient(135deg, #b91c1c 0%, #f97316 100%)",
    badge: "直播",
  },
  {
    id: "builtin-iqiyi",
    name: "爱奇艺",
    subtitle: "剧集 · 电影 · 综艺",
    url: "https://www.iqiyi.com/",
    gradient: "linear-gradient(135deg, #059669 0%, #10b981 100%)",
    badge: "影视",
  },
  {
    id: "builtin-qqvideo",
    name: "腾讯视频",
    subtitle: "剧集 · 纪录片 · 动漫",
    url: "https://v.qq.com/",
    gradient: "linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)",
    badge: "影视",
  },
  {
    id: "builtin-douban-movie",
    name: "豆瓣电影",
    subtitle: "影评 · 榜单 · 选片灵感",
    url: "https://movie.douban.com/",
    gradient: "linear-gradient(135deg, #15803d 0%, #22c55e 100%)",
    badge: "影评",
  },
];

interface SmartTvOverlayProps {
  visible: boolean;
  dockVisible: boolean;
  tvState: StudyTvStateSnapshot | null;
  onExit: () => void;
  onNotify?: (msg: string, tone?: "info" | "success" | "error") => void;
}

function getHostnameLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, "");
  } catch {
    return rawUrl;
  }
}

/**
 * Full-featured Smart TV OS mounted pixel-locked inside the 3D Study Room's TV bezel.
 * - Real native Electron WebContentsView for hardware-accelerated HTML5 web video playback
 * - Built-in legitimate video channels + 「点点搜书」 built-in TV app
 * - Custom local channel pinning & free URL address bar so users can add any HTTPS video site
 */
export const SmartTvOverlay: React.FC<SmartTvOverlayProps> = ({
  visible,
  dockVisible,
  tvState,
  onExit,
  onNotify,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  // Always open on the channel launcher first so users can pick a channel or click "▶ 继续观看" deliberately
  const [mode, setMode] = useState<SmartTvMode>("launcher");
  const [urlDraft, setUrlDraft] = useState(tvState?.url ?? "");
  const [addingChannel, setAddingChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelUrl, setNewChannelUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Keep URL input synced with live navigation when user isn't typing in it
  useEffect(() => {
    if (document.activeElement !== urlInputRef.current && tvState?.url) {
      setUrlDraft(tvState.url);
    }
  }, [tvState?.url]);

  // If TV was powered off externally while in web mode, return smoothly to launcher
  useEffect(() => {
    if (mode === "web" && tvState && !tvState.active) {
      setMode("launcher");
    }
  }, [mode, tvState]);

  const isPinnedCurrentUrl = useMemo(() => {
    if (!tvState?.url) return false;
    return tvState.customChannels.some((c) => c.url === tvState.url);
  }, [tvState?.customChannels, tvState?.url]);

  // Sync exact WebContentsView bounds inside the 3D TV viewport (trims cleanly if floating Dock rises)
  const syncWebBounds = useCallback(() => {
    const showWeb = visible && mode === "web" && (Boolean(tvState?.active) || submitting);
    const el = viewportRef.current;
    if (!showWeb || !el) {
      window.diandian.tv.setBounds({ x: 0, y: 0, width: 0, height: 0, visible: false });
      return;
    }
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.round(rect.left));
    const y = Math.max(0, Math.round(rect.top));
    const width = Math.max(0, Math.min(Math.round(rect.width), window.innerWidth - x));
    let height = Math.max(0, Math.min(Math.round(rect.height), window.innerHeight - y));

    if (dockVisible) {
      const dockTop = window.innerHeight - 102;
      const bottom = y + height;
      if (bottom > dockTop) {
        height = Math.max(0, dockTop - y);
      }
    }

    window.diandian.tv.setBounds({
      x,
      y,
      width,
      height,
      visible: width > 40 && height > 40,
    });
  }, [dockVisible, mode, submitting, tvState?.active, visible]);

  // Always keep a ref to the latest syncWebBounds so async callbacks/timers never run a stale
  // "launcher" closure that accidentally detaches the newly opened WebContentsView!
  const syncWebBoundsRef = useRef(syncWebBounds);
  syncWebBoundsRef.current = syncWebBounds;

  useLayoutEffect(() => {
    syncWebBounds();
    const el = viewportRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => syncWebBoundsRef.current());
    ro.observe(el);
    const onWinResize = () => syncWebBoundsRef.current();
    window.addEventListener("resize", onWinResize);
    // Also re-sync as the 3D TV camera finishes gliding into place (left/top shifts don't fire ResizeObserver)
    const rafId = window.requestAnimationFrame(() => syncWebBoundsRef.current());
    const t1 = window.setTimeout(() => syncWebBoundsRef.current(), 140);
    const t2 = window.setTimeout(() => syncWebBoundsRef.current(), 360);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro.disconnect();
      window.removeEventListener("resize", onWinResize);
    };
  }, [syncWebBounds]);

  // Always detach native WebContentsView cleanly on unmount
  useEffect(() => {
    return () => {
      window.diandian.tv.setBounds({ x: 0, y: 0, width: 0, height: 0, visible: false });
    };
  }, []);

  const handleOpenWebChannel = useCallback(
    async (rawUrl: string) => {
      const clean = rawUrl.trim();
      if (!clean) return;
      setSubmitting(true);
      try {
        setMode("web");
        setUrlDraft(clean);
        await window.diandian.tv.openUrl(clean);
        window.requestAnimationFrame(() => syncWebBoundsRef.current());
      } catch (err) {
        setMode("launcher");
        onNotify?.(err instanceof Error ? err.message : "无法打开该电视频道网址", "error");
      } finally {
        setSubmitting(false);
      }
    },
    [onNotify],
  );

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = urlDraft.trim();
    if (!clean) return;
    urlInputRef.current?.blur();
    void handleOpenWebChannel(clean);
  };

  const handlePinCurrentSite = async () => {
    if (!tvState?.url) return;
    try {
      await window.diandian.tv.addChannel({
        name: tvState.title || getHostnameLabel(tvState.url),
        url: tvState.url,
        subtitle: getHostnameLabel(tvState.url),
      });
      onNotify?.(`已将「${tvState.title || getHostnameLabel(tvState.url)}」固定到我的电视频道`, "success");
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "固定频道失败", "error");
    }
  };

  const handleAddCustomChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = newChannelUrl.trim();
    if (!rawUrl) return;
    setSubmitting(true);
    try {
      await window.diandian.tv.addChannel({
        name: newChannelName.trim() || undefined,
        url: rawUrl,
      });
      setAddingChannel(false);
      setNewChannelName("");
      setNewChannelUrl("");
      onNotify?.("已添加到「我的自选频道」，正在打开…", "success");
      await handleOpenWebChannel(rawUrl);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "请输入有效的 https:// 网址", "error");
      setSubmitting(false);
    }
  };

  const handleRemoveCustomChannel = async (e: React.MouseEvent, channel: StudyTvChannel) => {
    e.stopPropagation();
    try {
      await window.diandian.tv.removeChannel(channel.id);
      onNotify?.(`已移除自选频道「${channel.name}」`, "info");
    } catch {
      // Ignore
    }
  };

  const handlePowerOff = async () => {
    setMode("launcher");
    setUrlDraft("");
    await window.diandian.tv.powerOff().catch(() => undefined);
  };

  const customChannels = tvState?.customChannels ?? [];

  return (
    <div className={`smart-tv-root ${visible ? "is-open" : ""}`}>
      {/* Slim Dark-Glass Smart TV Remote Control Header */}
      <header className="smart-tv-bar">
        <div className="smart-tv-bar-left">
          <button
            type="button"
            className="smart-tv-exit-btn"
            onClick={onExit}
            title="退回 3D 书房全景 (Esc)"
          >
            ← 返回书房
          </button>

          {mode === "web" && (
            <div className="smart-tv-nav-group">
              <button
                type="button"
                className="smart-tv-icon-btn"
                disabled={!tvState?.canGoBack}
                onClick={() => void window.diandian.tv.navigate("back")}
                title="后退"
                aria-label="后退"
              >
                ←
              </button>
              <button
                type="button"
                className="smart-tv-icon-btn"
                disabled={!tvState?.canGoForward}
                onClick={() => void window.diandian.tv.navigate("forward")}
                title="前进"
                aria-label="前进"
              >
                →
              </button>
              <button
                type="button"
                className="smart-tv-icon-btn"
                onClick={() =>
                  void window.diandian.tv.navigate(tvState?.isLoading ? "stop" : "reload")
                }
                title={tvState?.isLoading ? "停止加载" : "刷新频道"}
                aria-label={tvState?.isLoading ? "停止加载" : "刷新频道"}
              >
                {tvState?.isLoading ? <IconClose size={11} /> : <IconRefresh size={11} />}
              </button>
            </div>
          )}
        </div>

        {/* Center Free URL Address Bar */}
        <form className="smart-tv-url-form" onSubmit={handleUrlSubmit}>
          <IconGlobe size={12} className="smart-tv-url-icon" />
          <input
            ref={urlInputRef}
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="输入任意视频网站网址直接观看（如 bilibili.com / https://...）"
            spellCheck={false}
          />
          {mode === "web" && tvState?.url && (
            <button
              type="button"
              className={`smart-tv-pin-btn ${isPinnedCurrentUrl ? "is-pinned" : ""}`}
              onClick={() => void handlePinCurrentSite()}
              title={isPinnedCurrentUrl ? "已固定到我的自选频道" : "将当前网站固定到我的自选频道"}
            >
              {isPinnedCurrentUrl ? "★ 已固定" : "☆ 固定频道"}
            </button>
          )}
        </form>

        {/* Right Controls: Mute, Background Play, Power Off, Channels */}
        <div className="smart-tv-bar-right">
          {tvState?.active && (
            <>
              <button
                type="button"
                className={`smart-tv-pill-btn ${tvState.muted ? "is-muted" : ""}`}
                onClick={() => void window.diandian.tv.setMuted(!tvState.muted)}
                title={tvState.muted ? "取消静音" : "电视静音"}
              >
                {tvState.muted ? "🔇" : "🔊"}
              </button>
              <button
                type="button"
                className={`smart-tv-pill-btn ${tvState.keepPlayingInBackground ? "active" : ""}`}
                onClick={() =>
                  void window.diandian.tv.setBackgroundPlay(!tvState.keepPlayingInBackground)
                }
                title={
                  tvState.keepPlayingInBackground
                    ? "后台播放已开启：返回书房全景后电视声音继续播放"
                    : "退回书房全景时自动暂停电视（点击可开启后台播放）"
                }
              >
                后台播
              </button>
              <button
                type="button"
                className="smart-tv-pill-btn is-power"
                onClick={() => void handlePowerOff()}
                title="关闭当前电视节目并回到频道桌面"
              >
                关机
              </button>
            </>
          )}
          <button
            type="button"
            className={`smart-tv-tab ${mode === "launcher" ? "active" : ""}`}
            onClick={() => setMode("launcher")}
            title="智能电视主桌面与自选频道"
          >
            <span className="smart-tv-live-dot" aria-hidden="true" />
            <span>频道</span>
          </button>
        </div>
      </header>

      {/* Main TV Screen Body */}
      <div className="smart-tv-body">
        {mode === "launcher" && (
          <div className="smart-tv-launcher">
            {/* Resume Active Show Hero Card */}
            {tvState?.active && (
              <div className="smart-tv-resume-card">
                <div className="smart-tv-resume-thumb">
                  {tvState.previewDataUrl ? (
                    <img src={tvState.previewDataUrl} alt="" draggable={false} />
                  ) : (
                    <span className="smart-tv-resume-fallback">TV</span>
                  )}
                </div>
                <div className="smart-tv-resume-info">
                  <span className="smart-tv-resume-eyebrow">正在放映 · RESUME</span>
                  <strong>{tvState.title || getHostnameLabel(tvState.url)}</strong>
                  <small>{getHostnameLabel(tvState.url)}</small>
                </div>
                <div className="smart-tv-resume-actions">
                  <button
                    type="button"
                    className="smart-tv-primary-btn"
                    onClick={() => setMode("web")}
                  >
                    ▶ 继续观看
                  </button>
                  <button
                    type="button"
                    className="smart-tv-ghost-btn"
                    onClick={() => void handlePowerOff()}
                  >
                    关闭节目
                  </button>
                </div>
              </div>
            )}

            {/* User Custom Pinned Channels Section */}
            <section className="smart-tv-section">
              <div className="smart-tv-section-head">
                <div>
                  <h3>我的自选频道</h3>
                  <span>添加任意 https:// 视频网站，仅保存在你的本机配置</span>
                </div>
                <button
                  type="button"
                  className="smart-tv-add-btn"
                  onClick={() => setAddingChannel((v) => !v)}
                >
                  <IconPlus size={12} />
                  <span>{addingChannel ? "收起表单" : "添加自定义频道"}</span>
                </button>
              </div>

              {addingChannel && (
                <form className="smart-tv-add-form" onSubmit={(e) => void handleAddCustomChannel(e)}>
                  <input
                    value={newChannelName}
                    onChange={(e) => setNewChannelName(e.target.value)}
                    placeholder="频道名称（可选，默认自动识别）"
                    className="smart-tv-input-name"
                  />
                  <input
                    value={newChannelUrl}
                    onChange={(e) => setNewChannelUrl(e.target.value)}
                    placeholder="粘贴视频网址，例如 https://example.com/"
                    className="smart-tv-input-url"
                    autoFocus
                    spellCheck={false}
                  />
                  <button
                    type="submit"
                    className="smart-tv-primary-btn"
                    disabled={submitting || !newChannelUrl.trim()}
                  >
                    {submitting ? "打开中…" : "保存并观看"}
                  </button>
                </form>
              )}

              <div className="smart-tv-grid">
                {customChannels.map((ch) => (
                  <div
                    key={ch.id}
                    className="smart-tv-tile is-custom"
                    role="button"
                    tabIndex={0}
                    onClick={() => void handleOpenWebChannel(ch.url)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        void handleOpenWebChannel(ch.url);
                      }
                    }}
                    title={`${ch.name} (${ch.url})`}
                  >
                    <div className="smart-tv-tile-top">
                      <span className="smart-tv-tile-icon">
                        <SiteBrandIcon url={ch.url} size={18} />
                      </span>
                      <button
                        type="button"
                        className="smart-tv-tile-del"
                        onClick={(e) => void handleRemoveCustomChannel(e, ch)}
                        title={`移除 ${ch.name}`}
                        aria-label={`移除 ${ch.name}`}
                      >
                        <IconTrash size={11} />
                      </button>
                    </div>
                    <strong className="smart-tv-tile-name">{ch.name}</strong>
                    <span className="smart-tv-tile-sub">{ch.subtitle || getHostnameLabel(ch.url)}</span>
                  </div>
                ))}

                <button
                  type="button"
                  className="smart-tv-tile is-add-slot"
                  onClick={() => setAddingChannel(true)}
                >
                  <span className="smart-tv-add-plus" aria-hidden="true">
                    <IconPlus size={18} />
                  </span>
                  <strong className="smart-tv-tile-name">添加网站频道</strong>
                  <span className="smart-tv-tile-sub">粘贴网址一键固定</span>
                </button>
              </div>
            </section>

            {/* Built-in Featured Channels Section */}
            <section className="smart-tv-section">
              <div className="smart-tv-section-head">
                <div>
                  <h3>精选内置频道</h3>
                  <span>硬件解码播放 · 支持全屏、弹幕与登录态记忆</span>
                </div>
              </div>

              <div className="smart-tv-grid">
                {BUILTIN_TV_CHANNELS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className="smart-tv-tile"
                    onClick={() => void handleOpenWebChannel(ch.url)}
                  >
                    <div className="smart-tv-tile-top">
                      <span className="smart-tv-tile-swatch" style={{ background: ch.gradient }}>
                        <SiteBrandIcon url={ch.url} size={16} />
                      </span>
                      <span className="smart-tv-tile-badge">{ch.badge}</span>
                    </div>
                    <strong className="smart-tv-tile-name">{ch.name}</strong>
                    <span className="smart-tv-tile-sub">{ch.subtitle}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {mode === "web" && (
          <div ref={viewportRef} className="smart-tv-web-viewport">
            <div className="smart-tv-web-placeholder">
              <span className="smart-tv-signal-dot" aria-hidden="true" />
              <strong>{tvState?.isLoading ? "正在调台加载视频信号…" : tvState?.title || "点点客厅电视"}</strong>
              <small>{tvState?.url || "在上方输入网址或切换频道"}</small>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
