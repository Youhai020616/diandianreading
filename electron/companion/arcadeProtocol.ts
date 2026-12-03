/**
 * Isolated custom Electron protocol (`study-arcade://`) for running Companion-generated
 * HTML5 arcade apps inside `<iframe sandbox="allow-scripts" referrerPolicy="no-referrer">`.
 *
 * Why a dedicated protocol instead of `srcdoc`?
 * Chromium inherits the parent `index.html` CSP (`script-src 'self'`) into `srcdoc` iframes,
 * which would block generated inline game scripts unless the parent app weakened its own CSP.
 * Serving generated apps from `study-arcade://` with its own strict offline response CSP header
 * keeps the parent renderer's CSP 100% locked down while giving each game an opaque null origin
 * (`sandbox="allow-scripts"` without `allow-same-origin`) and zero network/IPC/cookie access.
 */
import { protocol, type CustomScheme } from "electron";
import type { CompanionStore } from "../storage/companionStore";

export const STUDY_ARCADE_SCHEME = "study-arcade";

export const ARCADE_PROTOCOL_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none';";

export const PRIVILEGED_STUDY_ARCADE_SCHEMES: CustomScheme[] = [
  {
    scheme: STUDY_ARCADE_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: false,
      corsEnabled: false,
      stream: false,
    },
  },
];

function escapeForJsString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/</g, "\\u003c");
}

function wrapSandboxedArcadeHtml(rawHtml: string, sessionNonce: string): string {
  const safeNonce = escapeForJsString(sessionNonce);
  const stripped = String(rawHtml || "").replace(
    /<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi,
    "",
  );
  const injectedHead = `<meta http-equiv="Content-Security-Policy" content="${ARCADE_PROTOCOL_CSP}" />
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

let registered = false;

export function registerStudyArcadeProtocol(store: CompanionStore): void {
  if (registered) return;
  registered = true;

  protocol.handle(STUDY_ARCADE_SCHEME, (request) => {
    try {
      const parsed = new URL(request.url);
      if (parsed.hostname !== "app") {
        return new Response("Not Found", { status: 404 });
      }
      const appId = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
      const nonce = parsed.searchParams.get("nonce") ?? "";
      const record = store.getArcadeApp(appId);
      if (!record) {
        return new Response("Arcade app not found", { status: 404 });
      }
      const html = wrapSandboxedArcadeHtml(record.htmlCode, nonce);
      return new Response(html, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy": ARCADE_PROTOCOL_CSP,
          "cache-control": "no-store",
        },
      });
    } catch {
      return new Response("Bad Request", { status: 400 });
    }
  });
}
