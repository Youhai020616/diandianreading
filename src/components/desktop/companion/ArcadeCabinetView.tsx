import React, { useState } from "react";
import type {
  CompanionArcadeAppRecord,
  CompanionBoardGameType,
} from "../../../types/desktop";
import { IconClose } from "../../Icons";
import { GenerativeArcadeFrame } from "./GenerativeArcadeFrame";
import type { ArcadeGameEventKind } from "./arcadeSandboxProtocol";

export interface ArcadeCabinetViewProps {
  apps: CompanionArcadeAppRecord[];
  activeAppId: string | null;
  avatarName: string;
  compact?: boolean;
  onSelectApp: (appId: string | null) => void;
  onDeleteApp: (appId: string) => void;
  onTogglePin: (appId: string) => void;
  onRequestNewGame: (promptText: string) => void;
  onIterateApp: (app: CompanionArcadeAppRecord, instruction: string) => void;
  onAutoRepair?: (
    app: CompanionArcadeAppRecord,
    errorMessage: string,
  ) => Promise<CompanionArcadeAppRecord | null>;
  onOpenBoardGame?: (game: CompanionBoardGameType) => void;
  onOpenFlashPlayer?: () => void;
  onGameEvent?: (event: {
    app: CompanionArcadeAppRecord;
    kind: ArcadeGameEventKind;
    score?: number;
    detail?: string;
  }) => void;
  onClose?: () => void;
}

const BUILTIN_BOARD_SHORTCUTS: ReadonlyArray<{
  id: CompanionBoardGameType;
  title: string;
  desc: string;
  badge: string;
}> = [
  { id: "gomoku", title: "五子棋", desc: "15×15 经典木盘，支持 3 档棋力与悔棋", badge: "内置桌游" },
  { id: "xiangqi", title: "中国象棋", desc: "楚河汉界完整规则，将军实时语音吐槽", badge: "内置桌游" },
  { id: "chess", title: "国际象棋", desc: "王车易位 / 过路兵 / 升变完整对弈", badge: "内置桌游" },
];

const QUICK_CREATE_IDEAS = [
  "帮我写一个炫酷霓虹打砖块小游戏放到书房电脑里",
  "帮我写一个极简高级配色的 2048 益智小游戏",
  "帮我写一个复古像素太空躲避弹幕小游戏",
  "帮我写一个治愈星空雨声点击涟漪互动场景",
];

export const ArcadeCabinetView: React.FC<ArcadeCabinetViewProps> = ({
  apps,
  activeAppId,
  avatarName,
  compact = false,
  onSelectApp,
  onDeleteApp,
  onTogglePin,
  onRequestNewGame,
  onIterateApp,
  onAutoRepair,
  onOpenBoardGame,
  onOpenFlashPlayer,
  onGameEvent,
  onClose,
}) => {
  const [customIdea, setCustomIdea] = useState("");
  const activeApp = activeAppId ? apps.find((a) => a.id === activeAppId) ?? null : null;

  if (activeApp) {
    return (
      <GenerativeArcadeFrame
        app={activeApp}
        avatarName={avatarName}
        compact={compact}
        onBackToCabinet={() => onSelectApp(null)}
        onClose={onClose}
        onIteratePrompt={onIterateApp}
        onAutoRepair={onAutoRepair}
        onTogglePin={onTogglePin}
        onGameEvent={onGameEvent}
      />
    );
  }

  const handleIdeaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customIdea.trim();
    if (!clean) return;
    setCustomIdea("");
    onRequestNewGame(`帮我现写一个放到书房游戏柜的新作品：${clean}`);
  };

  return (
    <div className={`arcade-cabinet-shell ${compact ? "is-compact" : ""}`}>
      <div className="arcade-cabinet-header">
        <div>
          <h3>书房游戏柜 · Generative Arcade</h3>
          <p>和 {avatarName} 对话现写的每一款小游戏与互动场景，都会安全保存在这里随时重玩或继续魔改。</p>
        </div>
        {onClose && (
          <button
            type="button"
            className="companion-icon-close"
            onClick={onClose}
            aria-label="关闭游戏柜"
          >
            <IconClose size={14} />
          </button>
        )}
      </div>

      <form className="arcade-create-bar" onSubmit={handleIdeaSubmit}>
        <input
          type="text"
          value={customIdea}
          onChange={(e) => setCustomIdea(e.target.value)}
          placeholder={`报个点子让 ${avatarName} 现场敲代码：例如「像素俄罗斯方块」「霓虹节奏打字」…`}
        />
        <button type="submit" disabled={!customIdea.trim()}>
          让 {avatarName} 现写
        </button>
      </form>

      <div className="arcade-idea-pills">
        {QUICK_CREATE_IDEAS.map((idea) => (
          <button
            key={idea}
            type="button"
            className="arcade-idea-pill"
            onClick={() => onRequestNewGame(idea)}
          >
            ✨ {idea.replace(/^帮我写一个/, "")}
          </button>
        ))}
      </div>

      <div className="arcade-cabinet-scroll">
        <section className="arcade-section">
          <h4>自制小游戏与互动场景 ({apps.length})</h4>
          {apps.length === 0 ? (
            <div className="arcade-empty-card">
              <span>游戏柜还是空的～点上面任一灵感胶囊，或在对话里让 {avatarName} 现写第一款专属游戏吧！</span>
            </div>
          ) : (
            <div className="arcade-card-grid">
              {apps.map((app) => (
                <div key={app.id} className="arcade-card">
                  <div className="arcade-card-top">
                    <span className="arcade-card-cat">
                      {app.category === "scene" ? "互动场景" : app.category === "tool" ? "书房工具" : "自制游戏"}
                    </span>
                    <span className="arcade-card-ver">v{app.version}</span>
                  </div>
                  <strong className="arcade-card-title">{app.title}</strong>
                  <p className="arcade-card-desc">{app.description || "由书房伙伴现场编写的沙盒作品"}</p>
                  <div className="arcade-card-actions">
                    <button
                      type="button"
                      className="arcade-play-btn"
                      onClick={() => onSelectApp(app.id)}
                    >
                      ▶ 启动游玩
                    </button>
                    <button
                      type="button"
                      className="arcade-mini-icon"
                      onClick={() => onTogglePin(app.id)}
                      title={app.pinned ? "取消收藏" : "置顶收藏"}
                    >
                      {app.pinned ? "★" : "☆"}
                    </button>
                    <button
                      type="button"
                      className="arcade-mini-icon danger"
                      onClick={() => onDeleteApp(app.id)}
                      title="从游戏柜删除"
                    >
                      🗑
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {onOpenFlashPlayer && (
          <section className="arcade-section">
            <h4>经典 Flash 怀旧模拟器（Ruffle WASM 离线引擎）</h4>
            <div className="arcade-card-grid">
              <div className="arcade-card builtin">
                <div className="arcade-card-top">
                  <span className="arcade-card-cat">Flash · SWF</span>
                  <span className="arcade-card-ver">Ruffle</span>
                </div>
                <strong className="arcade-card-title">Flash 游戏机 · 离线卡带库</strong>
                <p className="arcade-card-desc">
                  支持拖入或导入本地 .swf 经典小游戏与公开 .swf 链接，内置试机卡带即刻畅玩。
                </p>
                <div className="arcade-card-actions">
                  <button
                    type="button"
                    className="arcade-play-btn"
                    onClick={onOpenFlashPlayer}
                  >
                    ▶ 打开 Flash 游戏机
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {onOpenBoardGame && (
          <section className="arcade-section">
            <h4>内置茶几棋类（零延迟离线对弈）</h4>
            <div className="arcade-card-grid">
              {BUILTIN_BOARD_SHORTCUTS.map((bg) => (
                <div key={bg.id} className="arcade-card builtin">
                  <div className="arcade-card-top">
                    <span className="arcade-card-cat">{bg.badge}</span>
                  </div>
                  <strong className="arcade-card-title">{bg.title}</strong>
                  <p className="arcade-card-desc">{bg.desc}</p>
                  <div className="arcade-card-actions">
                    <button
                      type="button"
                      className="arcade-play-btn warm"
                      onClick={() => onOpenBoardGame(bg.id)}
                    >
                      ♟️ 去茶几开局
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
