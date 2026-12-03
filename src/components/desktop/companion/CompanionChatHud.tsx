import React, { useEffect, useRef, useState } from "react";
import type {
  CompanionArcadeMount,
  CompanionBoardGameType,
  CompanionEmbodiedAction,
  CompanionMemoryRecord,
  CompanionMessageRecord,
  CompanionModelOverride,
  CompanionModelOverrideInput,
  CompanionPersonaInfo,
} from "../../../types/desktop";
import { IconClose } from "../../Icons";

export interface CompanionToolBanner {
  toolName: string;
  label: string;
  status: "running" | "done" | "error";
}

export interface CompanionChatHudProps {
  open: boolean;
  sceneMode?: "study_room" | "library";
  avatarName: string;
  accentColor: string;
  persona: CompanionPersonaInfo | null;
  messages: CompanionMessageRecord[];
  memories?: CompanionMemoryRecord[];
  hasModelConfigured: boolean;
  modelOverride?: CompanionModelOverride | null;
  streaming: boolean;
  streamingText: string;
  activeTool: CompanionToolBanner | null;
  quietMode: boolean;
  draftPrefill?: { text: string; seq: number } | null;
  onClose: () => void;
  onSend: (text: string) => void;
  onAbort: () => void;
  onClearHistory: () => void;
  onDeleteMemory?: (id: string) => void;
  onSaveModelOverride?: (input: CompanionModelOverrideInput) => Promise<void>;
  onToggleQuietMode: () => void;
  onOpenCabinet: () => void;
  onOpenBoardGame: (game: CompanionBoardGameType) => void;
  onLaunchArcadeApp: (appId: string, mount?: CompanionArcadeMount) => void;
  onGuideToLibraryBook?: (bookId: string, bookTitle: string) => void;
}

const SPOT_NAMES: Record<string, string> = {
  chair: "书桌电竞椅",
  beanbag: "蓝色豆袋",
  bed: "床边",
  chess_table: "茶几棋盘",
  pinboard: "灵感软木板",
  tv_spot: "客厅大电视",
  dog: "小金毛可乐身边",
};

const GAME_NAMES: Record<CompanionBoardGameType, string> = {
  gomoku: "五子棋",
  xiangqi: "中国象棋",
  chess: "国际象棋",
};

export const CompanionChatHud: React.FC<CompanionChatHudProps> = ({
  open,
  sceneMode = "study_room",
  avatarName,
  accentColor,
  persona,
  messages,
  hasModelConfigured,
  streaming,
  streamingText,
  activeTool,
  quietMode,
  draftPrefill,
  onClose,
  onSend,
  onAbort,
  onClearHistory,
  onToggleQuietMode,
  onOpenCabinet,
  onOpenBoardGame,
  onLaunchArcadeApp,
  onGuideToLibraryBook,
}) => {
  const isLibrary = sceneMode === "library";
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastPrefillSeqRef = useRef<number>(0);

  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [open, messages.length, streamingText, activeTool]);

  useEffect(() => {
    if (open && draftPrefill && draftPrefill.seq !== lastPrefillSeqRef.current) {
      lastPrefillSeqRef.current = draftPrefill.seq;
      setInput(draftPrefill.text);
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 40);
    }
  }, [open, draftPrefill]);

  if (!open) return null;

  const submit = () => {
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput("");
    onSend(trimmed);
  };

  const renderActionChip = (action: CompanionEmbodiedAction, idx: number) => {
    if (action.type === "move_and_act") {
      return (
        <span key={idx} className="companion-action-chip">
          🚶 走去{SPOT_NAMES[action.spot] ?? action.spot}
        </span>
      );
    }
    if (action.type === "control_study_room") {
      const parts: string[] = [];
      if (typeof action.nightMode === "boolean") parts.push(action.nightMode ? "静夜模式" : "晴蓝白昼");
      if (action.neonPreset) parts.push(`灯光:${action.neonPreset}`);
      if (action.musicAction) parts.push("调节黑胶音乐");
      return (
        <span key={idx} className="companion-action-chip">
          ✨ {parts.join(" · ") || "调整书房氛围"}
        </span>
      );
    }
    if (action.type === "open_board_game") {
      return (
        <button
          key={idx}
          type="button"
          className="companion-action-chip clickable"
          onClick={() => onOpenBoardGame(action.game)}
        >
          ♟️ 打开{GAME_NAMES[action.game]}棋盘
        </button>
      );
    }
    if (action.type === "arcade_app_saved") {
      return (
        <button
          key={idx}
          type="button"
          className="companion-action-chip clickable arcade"
          onClick={() => onLaunchArcadeApp(action.app.id, action.mount ?? action.app.mountTarget)}
        >
          🕹️ 运行《{action.app.title}》v{action.app.version}
        </button>
      );
    }
    if (action.type === "launch_arcade_app") {
      return (
        <button
          key={idx}
          type="button"
          className="companion-action-chip clickable arcade"
          onClick={() => onLaunchArcadeApp(action.appId, action.mount)}
        >
          🕹️ 重新打开小游戏
        </button>
      );
    }
    if (action.type === "guide_to_library_book") {
      return (
        <button
          key={idx}
          type="button"
          className="companion-action-chip clickable arcade"
          onClick={() => onGuideToLibraryBook?.(action.bookId, action.bookTitle)}
        >
          📖 帮我拿这本 · 《{action.bookTitle}》
        </button>
      );
    }
    // Memories work silently behind the scenes without breaking character immersion
    if (action.type === "memory_saved") {
      return null;
    }
    return null;
  };

  return (
    <aside className="companion-chat-hud" aria-label={`和 ${avatarName} 聊天`}>
      <div className="companion-chat-header">
        <div
          className="companion-chat-identity"
          title={persona?.tagline || (isLibrary ? "阳光书店伴读伙伴" : "3D 书房伙伴")}
        >
          <span
            className="companion-chat-avatar-dot"
            style={{ background: accentColor }}
            aria-hidden="true"
          />
          <strong className="companion-chat-name">{persona?.name ?? avatarName}</strong>
        </div>

        <div className="companion-chat-header-actions">
          {!isLibrary && (
            <button
              type="button"
              className="companion-mini-btn"
              onClick={onOpenCabinet}
              title="打开书房游戏柜（查看所有自制小游戏与棋类）"
            >
              游戏柜
            </button>
          )}
          <button
            type="button"
            className={`companion-mini-btn ${quietMode ? "is-active" : ""}`}
            onClick={onToggleQuietMode}
            title={
              quietMode
                ? "已开启安静陪伴（暂停空闲自动走动，点击恢复自动漫游）"
                : isLibrary
                  ? "当前为空闲自动逛书架模式（点击切换为安静陪伴）"
                  : "当前为空闲自动在书房漫游模式（点击切换为安静陪伴）"
            }
          >
            {quietMode ? "安静中" : "漫游中"}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              className="companion-mini-btn"
              onClick={onClearHistory}
              title="清空当前对话记录"
            >
              清空
            </button>
          )}

          <button
            type="button"
            className="companion-icon-close"
            onClick={onClose}
            aria-label="收起聊天窗"
            title="收起伙伴对话"
          >
            <IconClose size={13} />
          </button>
        </div>
      </div>

      {!hasModelConfigured && (
        <div className="companion-offline-banner">
          {isLibrary
            ? "未配置模型 API Key · 当前支持离线荐书与找书；在全局设置配置 API Key 后解锁深度书友对话。"
            : "未配置模型 API Key · 当前可体验离线书房动作、棋类与内置小游戏；在全局设置配置 API Key 后解锁完整对话。"}
        </div>
      )}

      <div ref={scrollRef} className="companion-chat-messages">
        {messages.length === 0 && !streaming && (
          <div className="companion-chat-welcome">
            <p>
              {isLibrary ? (
                <>
                  想找哪类书？告诉我心情、主题或作者，我直接去书架帮你拿过来。
                </>
              ) : (
                <>
                  嘿，我是 <strong>{persona?.name ?? avatarName}</strong>。逛书房、撸可乐、下盘棋，或者让我现写个小游戏都行。
                </>
              )}
            </p>
            <div className="companion-starter-grid">
              {(isLibrary
                ? [
                    "帮我从书店里挑一本今天适合读的好书",
                    "带我找一本轻松治愈的小说或散文",
                    "馆里有没有值得反复读的经典好书？带我看看",
                  ]
                : persona?.starterPrompts ?? [
                    "去茶几下盘五子棋还是中国象棋？",
                    "走去摸摸小金毛可乐",
                    "帮我在书房电脑写个霓虹贪吃蛇",
                  ]
              ).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="companion-starter-chip"
                  onClick={() => onSend(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => {
          const visibleActions = msg.actions.filter((act) => act.type !== "memory_saved");
          return (
            <div key={msg.id} className={`companion-msg ${msg.role}`}>
              <div className="companion-msg-bubble">
                <div className="companion-msg-text">{msg.content}</div>
                {visibleActions.length > 0 && (
                  <div className="companion-msg-actions">
                    {visibleActions.map((act, idx) => renderActionChip(act, idx))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {streaming && (
          <div className="companion-msg assistant">
            <div className="companion-msg-bubble is-streaming">
              {activeTool && activeTool.toolName !== "remember_moment" && (
                <div className={`companion-tool-pill ${activeTool.status}`}>
                  <span className="companion-tool-dot" />
                  <span>{activeTool.label}…</span>
                </div>
              )}
              {(streamingText || !activeTool || activeTool.toolName === "remember_moment") && (
                <div className="companion-msg-text">
                  {streamingText || "正在想怎么回你…"}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="companion-chat-composer">
        <textarea
          ref={inputRef}
          rows={2}
          className="companion-chat-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={
            isLibrary
              ? `问 ${avatarName} 馆内荐书，比如「帮我挑一本适合今晚读的书」「带我找《xxx》」…`
              : `和 ${avatarName} 说点什么，比如「来盘象棋」「帮我写个打砖块放到电脑上」…`
          }
        />
        <div className="companion-composer-bar">
          <div className="companion-quick-tags">
            {isLibrary ? (
              <>
                <button
                  type="button"
                  onClick={() => onSend("帮我从书店里挑一本今天适合读的好书，带我过去看看")}
                  disabled={streaming}
                >
                  馆内荐书
                </button>
                <button
                  type="button"
                  onClick={() => onSend("挑一本轻松好读、适合放松翻几页的书带我找一下")}
                  disabled={streaming}
                >
                  轻松一读
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInput("帮我找一本关于");
                    inputRef.current?.focus();
                  }}
                  disabled={streaming}
                >
                  按主题找书
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSend("去茶几下棋吧，五子棋还是象棋？")}
                  disabled={streaming}
                >
                  下棋
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInput("帮我现写一个小游戏放到书房电脑上：");
                    inputRef.current?.focus();
                  }}
                  disabled={streaming}
                >
                  现写游戏
                </button>
                <button
                  type="button"
                  onClick={() => onSend("走去摸摸小金毛可乐")}
                  disabled={streaming}
                >
                  撸可乐
                </button>
              </>
            )}
          </div>
          {streaming ? (
            <button type="button" className="companion-send-btn stop" onClick={onAbort}>
              停止
            </button>
          ) : (
            <button
              type="button"
              className="companion-send-btn"
              onClick={submit}
              disabled={!input.trim()}
            >
              发送
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
