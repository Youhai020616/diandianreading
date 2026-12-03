import React, { useEffect, useMemo, useRef, useState } from "react";
import type { CompanionArcadeAppRecord } from "../../../types/desktop";
import { IconClose, IconRefresh } from "../../Icons";
import {
  buildSandboxedArcadeSrcDoc,
  buildStudyArcadeFrameUrl,
  createArcadeEventRateLimiter,
  parseArcadeSandboxMessage,
  type ArcadeGameEventKind,
} from "./arcadeSandboxProtocol";

export interface GenerativeArcadeFrameProps {
  app: CompanionArcadeAppRecord;
  avatarName: string;
  compact?: boolean;
  onBackToCabinet?: () => void;
  onClose?: () => void;
  onIteratePrompt: (app: CompanionArcadeAppRecord, instruction: string) => void;
  onAutoRepair?: (app: CompanionArcadeAppRecord, errorMessage: string) => Promise<CompanionArcadeAppRecord | null>;
  onTogglePin?: (appId: string) => void;
  onGameEvent?: (event: {
    app: CompanionArcadeAppRecord;
    kind: ArcadeGameEventKind;
    score?: number;
    detail?: string;
  }) => void;
}

export const GenerativeArcadeFrame: React.FC<GenerativeArcadeFrameProps> = ({
  app,
  avatarName,
  compact = false,
  onBackToCabinet,
  onClose,
  onIteratePrompt,
  onAutoRepair,
  onTogglePin,
  onGameEvent,
}) => {
  const [reloadSeq, setReloadSeq] = useState(0);
  const [showCode, setShowCode] = useState(false);
  const [iterateText, setIterateText] = useState("");
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [repairing, setRepairing] = useState(false);

  const repairedVersionRef = useRef<string>("");
  const rateLimiterRef = useRef(createArcadeEventRateLimiter(1600));
  const callbacksRef = useRef({ onAutoRepair, onGameEvent, app });
  callbacksRef.current = { onAutoRepair, onGameEvent, app };

  const sessionNonce = useMemo(
    () => `arc_${app.id}_v${app.version}_r${reloadSeq}_${Math.random().toString(36).slice(2, 8)}`,
    [app.id, app.version, reloadSeq],
  );

  const useArcadeProtocol =
    typeof window !== "undefined" && Boolean(window.diandian?.companion);

  const iframeSrc = useMemo(
    () => (useArcadeProtocol ? buildStudyArcadeFrameUrl(app.id, app.version, sessionNonce) : undefined),
    [useArcadeProtocol, app.id, app.version, sessionNonce],
  );

  const srcDoc = useMemo(
    () => (useArcadeProtocol ? undefined : buildSandboxedArcadeSrcDoc(app.htmlCode, sessionNonce)),
    [useArcadeProtocol, app.htmlCode, sessionNonce],
  );

  useEffect(() => {
    setRuntimeError(null);
    setRepairing(false);
    rateLimiterRef.current = createArcadeEventRateLimiter(1600);
  }, [app.id, app.version, reloadSeq]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const parsed = parseArcadeSandboxMessage(ev.data, sessionNonce);
      if (!parsed) return;

      if (parsed.kind === "ready") {
        setRuntimeError(null);
        return;
      }

      if (parsed.kind === "game_event") {
        if (!rateLimiterRef.current(parsed)) return;
        callbacksRef.current.onGameEvent?.({
          app: callbacksRef.current.app,
          kind: parsed.event,
          score: parsed.score,
          detail: parsed.detail,
        });
        return;
      }

      if (parsed.kind === "runtime_error") {
        setRuntimeError(parsed.message);
        const curApp = callbacksRef.current.app;
        const attemptKey = `${curApp.id}:v${curApp.version}`;
        if (callbacksRef.current.onAutoRepair && repairedVersionRef.current !== attemptKey) {
          repairedVersionRef.current = attemptKey;
          setRepairing(true);
          void callbacksRef.current
            .onAutoRepair(curApp, parsed.message)
            .catch(() => null)
            .finally(() => setRepairing(false));
        }
      }
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [sessionNonce]);

  const submitIteration = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = iterateText.trim();
    if (!clean) return;
    setIterateText("");
    onIteratePrompt(app, clean);
  };

  return (
    <div className={`arcade-frame-shell ${compact ? "is-compact" : ""}`}>
      <div className="arcade-frame-toolbar">
        <div className="arcade-frame-left">
          {onBackToCabinet && (
            <button type="button" className="arcade-tool-btn" onClick={onBackToCabinet}>
              ← 游戏柜
            </button>
          )}
          <strong className="arcade-frame-title" title={app.description || app.title}>
            {app.title}
          </strong>
          <span className="arcade-version-badge">v{app.version}</span>
          <span className="arcade-sandbox-badge" title="完全隔离沙盒：禁用同源、Cookie、外网与本地文件访问">
            沙盒安全运行
          </span>
        </div>

        <div className="arcade-frame-right">
          {onTogglePin && (
            <button
              type="button"
              className={`arcade-tool-btn ${app.pinned ? "is-pinned" : ""}`}
              onClick={() => onTogglePin(app.id)}
              title={app.pinned ? "取消置顶收藏" : "置顶收藏到游戏柜"}
            >
              {app.pinned ? "★ 已收藏" : "☆ 收藏"}
            </button>
          )}
          <button
            type="button"
            className={`arcade-tool-btn ${showCode ? "is-active" : ""}`}
            onClick={() => setShowCode((v) => !v)}
          >
            {showCode ? "返回画面" : "查看源码"}
          </button>
          <button
            type="button"
            className="arcade-tool-btn"
            onClick={() => setReloadSeq((s) => s + 1)}
            title="重新启动游戏"
          >
            <IconRefresh size={11} />
            <span>重开</span>
          </button>
          {onClose && (
            <button
              type="button"
              className="companion-icon-close"
              onClick={onClose}
              aria-label="关闭游戏窗口"
            >
              <IconClose size={13} />
            </button>
          )}
        </div>
      </div>

      {(runtimeError || repairing) && (
        <div className={`arcade-error-strip ${repairing ? "is-repairing" : ""}`}>
          <span>
            {repairing
              ? `检测到沙盒脚本报错，${avatarName} 正在自动修复代码并热更新…`
              : `沙盒报错：${runtimeError}`}
          </span>
          {!repairing && runtimeError && (
            <button
              type="button"
              className="arcade-tool-btn"
              onClick={() => onIteratePrompt(app, `帮我修复这个运行报错：${runtimeError}`)}
            >
              让 {avatarName} 修复
            </button>
          )}
        </div>
      )}

      <div className="arcade-frame-viewport">
        {showCode ? (
          <pre className="arcade-code-viewer">
            <code>{app.htmlCode}</code>
          </pre>
        ) : (
          <iframe
            key={sessionNonce}
            className="arcade-sandbox-iframe"
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            src={iframeSrc}
            srcDoc={srcDoc}
            title={app.title}
          />
        )}
      </div>

      <form className="arcade-iterate-bar" onSubmit={submitIteration}>
        <input
          type="text"
          className="arcade-iterate-input"
          value={iterateText}
          onChange={(e) => setIterateText(e.target.value)}
          placeholder={`继续让 ${avatarName} 魔改《${app.title}》，例如「加双倍道具和粒子特效」「改成暖色画风」…`}
        />
        <button type="submit" className="arcade-iterate-btn" disabled={!iterateText.trim()}>
          实时魔改
        </button>
      </form>
    </div>
  );
};
