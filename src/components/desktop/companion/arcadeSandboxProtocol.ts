/**
 * Strict sandbox isolation & postMessage protocol for Companion-generated HTML5 arcade apps.
 * Generated apps run inside `<iframe sandbox="allow-scripts" referrerPolicy="no-referrer">`
 * with NO `allow-same-origin` and NO access to `window.diandian`, cookies, localStorage, or network.
 */

export const STUDY_ARCADE_PROTOCOL_SCHEME = "study-arcade";

export const ARCADE_SANDBOX_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none';";

export function buildStudyArcadeFrameUrl(
  appId: string,
  version: number,
  sessionNonce: string,
): string {
  return `${STUDY_ARCADE_PROTOCOL_SCHEME}://app/${encodeURIComponent(appId)}?v=${encodeURIComponent(String(version))}&nonce=${encodeURIComponent(sessionNonce)}`;
}

export type ArcadeGameEventKind = "game_start" | "score" | "milestone" | "win" | "lose";

export type ParsedArcadeMessage =
  | { kind: "ready" }
  | { kind: "runtime_error"; message: string }
  | { kind: "game_event"; event: ArcadeGameEventKind; score?: number; detail?: string };

const ALLOWED_EVENTS = new Set<ArcadeGameEventKind>([
  "game_start",
  "score",
  "milestone",
  "win",
  "lose",
]);

function escapeForJsString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/</g, "\\u003c");
}

/**
 * Strips any author-supplied CSP meta tags (so untrusted code cannot relax CSP),
 * then injects our strict offline CSP + `window.DIANDIAN_GAME` event/error bridge.
 */
export function buildSandboxedArcadeSrcDoc(rawHtml: string, sessionNonce: string): string {
  const safeNonce = escapeForJsString(sessionNonce);
  const stripped = String(rawHtml || "").replace(
    /<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi,
    "",
  );

  const injectedHead = `<meta http-equiv="Content-Security-Policy" content="${ARCADE_SANDBOX_CSP}" />
<script>
(function(){
  var NONCE = "${safeNonce}";
  function safePost(msg){
    try { window.parent.postMessage(Object.assign({ __diandianArcade: true, nonce: NONCE }, msg), "*"); } catch (e) {}
  }
  var msgListeners = [];
  window.addEventListener("message", function(ev){
    var d = ev && ev.data;
    if (d && d.__diandianCompanion === true && d.nonce === NONCE) {
      msgListeners.forEach(function(fn){ try { fn(d.payload); } catch (e) {} });
    }
  });
  function emitEvent(event, payload){
    var p = (payload && typeof payload === "object") ? payload : {};
    safePost({
      kind: "game_event",
      event: String(event || ""),
      score: typeof p.score === "number" && isFinite(p.score) ? p.score : undefined,
      detail: typeof p.detail === "string" ? p.detail.slice(0, 120) : undefined
    });
  }
  window.DIANDIAN_GAME = Object.freeze({
    emit: emitEvent,
    reportEvent: function(name, detail){
      var mapped = (name === "game_start" || name === "score" || name === "milestone" || name === "win" || name === "lose") ? name : "milestone";
      emitEvent(mapped, { detail: typeof detail === "string" ? detail : String(name || "") });
    },
    reportScore: function(score, detail){
      emitEvent("score", { score: Number(score), detail: detail });
    },
    reportOutcome: function(outcome, note){
      var evName = outcome === "win" ? "win" : outcome === "lose" ? "lose" : "milestone";
      emitEvent(evName, { detail: typeof note === "string" ? note : undefined });
    },
    onCompanionMessage: function(cb){
      if (typeof cb === "function") msgListeners.push(cb);
      return function(){
        var idx = msgListeners.indexOf(cb);
        if (idx >= 0) msgListeners.splice(idx, 1);
      };
    }
  });
  window.addEventListener("error", function(ev){
    var msg = (ev && ev.message) ? String(ev.message) : "Runtime script error";
    if (ev && ev.lineno) msg += " (line " + ev.lineno + ")";
    safePost({ kind: "runtime_error", message: msg.slice(0, 400) });
  });
  window.addEventListener("unhandledrejection", function(ev){
    var reason = ev && ev.reason ? (ev.reason.message || String(ev.reason)) : "Unhandled promise rejection";
    safePost({ kind: "runtime_error", message: String(reason).slice(0, 400) });
  });
  window.addEventListener("DOMContentLoaded", function(){
    safePost({ kind: "ready" });
  });
})();
</script>`;

  if (/<head\b[^>]*>/i.test(stripped)) {
    return stripped.replace(/<head\b[^>]*>/i, (match) => `${match}\n${injectedHead}\n`);
  }
  if (/<html\b[^>]*>/i.test(stripped)) {
    return stripped.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>\n${injectedHead}\n</head>`);
  }
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" />\n${injectedHead}\n</head><body>${stripped}</body></html>`;
}

export function parseArcadeSandboxMessage(
  data: unknown,
  expectedNonce: string,
): ParsedArcadeMessage | null {
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;
  if (obj.__diandianArcade !== true) return null;
  if (typeof obj.nonce !== "string" || obj.nonce !== expectedNonce) return null;

  if (obj.kind === "ready") {
    return { kind: "ready" };
  }
  if (obj.kind === "runtime_error") {
    const message = typeof obj.message === "string" ? obj.message.trim().slice(0, 400) : "Unknown error";
    return { kind: "runtime_error", message };
  }
  if (obj.kind === "game_event") {
    const event = obj.event as ArcadeGameEventKind;
    if (!ALLOWED_EVENTS.has(event)) return null;
    const score = typeof obj.score === "number" && Number.isFinite(obj.score) ? obj.score : undefined;
    const detail = typeof obj.detail === "string" ? obj.detail.trim().slice(0, 120) : undefined;
    return { kind: "game_event", event, score, detail };
  }
  return null;
}

export function createArcadeEventRateLimiter(minScoreIntervalMs = 1500): (msg: ParsedArcadeMessage) => boolean {
  let lastScoreAt = 0;
  return (msg) => {
    if (msg.kind !== "game_event" || msg.event !== "score") return true;
    const now = Date.now();
    if (now - lastScoreAt < minScoreIntervalMs) return false;
    lastScoreAt = now;
    return true;
  };
}
