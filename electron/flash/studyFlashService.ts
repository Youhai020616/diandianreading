import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { protocol, type CustomScheme } from "electron";
import type {
  FlashArchiveSearchItem,
  FlashCuratedCatalogItem,
  FlashDownloadProgressEvent,
  FlashGameRecord,
} from "../../src/types/desktop/flash";
import { CURATED_FLASH_CATALOG, FlashCatalogClient } from "./flashCatalogClient";
import {
  buildDemoTestCartridgeSwf,
  deriveFlashGameTitle,
  isAllowedRemoteSwfUrl,
  parseSwfHeader,
} from "./swfValidator";

export const STUDY_FLASH_SCHEME = "study-flash";

export const PRIVILEGED_STUDY_FLASH_SCHEMES: CustomScheme[] = [
  {
    scheme: STUDY_FLASH_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
];

export const BUILTIN_DEMO_FLASH_ID = "builtin:demo-cartridge";

const MAX_SWF_BYTES = 64 * 1024 * 1024;
const RUFFLE_ENGINE_FILE_RE = /^[A-Za-z0-9._-]+\.(?:js|wasm)$/;

const FLASH_PLAYER_CSP = [
  "default-src 'none'",
  "script-src 'self' study-flash: 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' study-flash: blob: data:",
  "img-src 'self' study-flash: data: blob:",
  "media-src 'self' study-flash: data: blob:",
  "worker-src 'self' study-flash: blob:",
  "font-src 'self' data:",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
].join("; ");

interface StoredFlashRecord {
  id: string;
  source: "local" | "remote";
  title: string;
  filePath: string;
  sourceUrl?: string;
  pinned?: boolean;
  swfVersion?: number;
  stageWidth?: number;
  stageHeight?: number;
  frameRate?: number;
  fileSizeBytes: number;
  addedAt: string;
  lastPlayedAt?: string;
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmp, filePath);
}

function collectSwfFiles(inputPaths: readonly string[], maxFiles = 200): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const walk = (target: string, depth: number) => {
    if (out.length >= maxFiles || depth > 5) return;
    let stat: fs.Stats;
    try {
      stat = fs.statSync(target);
    } catch {
      return;
    }
    if (stat.isFile()) {
      const resolved = path.resolve(target);
      if (/\.swf$/i.test(resolved) && !seen.has(resolved)) {
        seen.add(resolved);
        out.push(resolved);
      }
      return;
    }
    if (stat.isDirectory()) {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(target, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        walk(path.join(target, entry.name), depth + 1);
        if (out.length >= maxFiles) break;
      }
    }
  };

  for (const p of inputPaths) {
    walk(p, 0);
  }
  return out;
}

function escapeJsString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/</g, "\\u003c");
}

export function buildFlashPlayerHtml(nonce: string): string {
  const safeNonce = escapeJsString(nonce);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${FLASH_PLAYER_CSP}" />
<title>Ruffle Flash Player</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #0d0b14;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
    user-select: none;
  }
  #stage {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
  }
  ruffle-player {
    width: 100%;
    height: 100%;
    display: block;
    outline: none;
  }
</style>
<script>
  window.RufflePlayer = window.RufflePlayer || {};
  window.RufflePlayer.config = {
    publicPath: "${STUDY_FLASH_SCHEME}://engine/",
    polyfills: false,
    autoplay: "on",
    unmuteOverlay: "hidden",
    splashScreen: true,
    letterbox: "on",
    scale: "showAll",
    quality: "high",
    contextMenu: "on",
    allowScriptAccess: false,
    openUrlMode: "confirm",
    backgroundColor: "#0d0b14",
    logLevel: "error"
  };
</script>
<script src="${STUDY_FLASH_SCHEME}://engine/ruffle.js"></script>
</head>
<body>
<div id="stage"></div>
<script>
(function() {
  var NONCE = "${safeNonce}";
  var stage = document.getElementById("stage");
  var player = null;
  var currentConfig = null;
  var currentVolume = 0.85;
  var currentMuted = false;
  var loadSeq = 0;

  function post(msg) {
    try {
      window.parent.postMessage(Object.assign({ __diandianFlash: true, nonce: NONCE }, msg), "*");
    } catch (e) {}
  }

  function createFreshPlayer() {
    var api = window.RufflePlayer && window.RufflePlayer.newest && window.RufflePlayer.newest();
    if (!api) {
      throw new Error("Ruffle WASM 引擎未初始化");
    }
    if (player) {
      try { player.remove(); } catch (e) {}
      player = null;
    }
    var next = api.createPlayer();
    next.style.width = "100%";
    next.style.height = "100%";
    next.addEventListener("loadedmetadata", function() {
      var meta = next.metadata || {};
      post({
        kind: "metadata",
        width: typeof meta.width === "number" ? meta.width : undefined,
        height: typeof meta.height === "number" ? meta.height : undefined,
        frameRate: typeof meta.frameRate === "number" ? meta.frameRate : undefined,
        swfVersion: typeof meta.swfVersion === "number" ? meta.swfVersion : undefined,
        isActionScript3: typeof meta.isActionScript3 === "boolean" ? meta.isActionScript3 : undefined
      });
    });
    stage.innerHTML = "";
    stage.appendChild(next);
    player = next;
    return next;
  }

  function applyAudio() {
    if (!player) return;
    try {
      player.volume = currentMuted ? 0 : currentVolume;
    } catch (e) {}
  }

  function focusRuffleTarget() {
    if (!player) return;
    try {
      var sr = player.shadowRoot;
      var target = (sr && (sr.querySelector("canvas") || sr.getElementById("container"))) || player;
      if (sr && sr.activeElement === target) return;
      if (typeof target.tabIndex === "number" && target.tabIndex < 0) {
        target.tabIndex = 0;
      }
      target.focus({ preventScroll: true });
    } catch (e) {}
  }

  function dispatchSyntheticKey(d) {
    focusRuffleTarget();
    if (!player) return;
    var sr = player.shadowRoot;
    var target = (sr && (sr.querySelector("canvas") || sr.getElementById("container"))) || player;
    try {
      var ev = new KeyboardEvent(d.type === "keyup" ? "keyup" : "keydown", {
        key: String(d.key || ""),
        code: String(d.code || ""),
        keyCode: Number(d.keyCode || 0),
        which: Number(d.keyCode || 0),
        shiftKey: Boolean(d.shiftKey),
        ctrlKey: Boolean(d.ctrlKey),
        altKey: Boolean(d.altKey),
        metaKey: Boolean(d.metaKey),
        repeat: Boolean(d.repeat),
        bubbles: true,
        cancelable: true,
        composed: true
      });
      target.dispatchEvent(ev);
    } catch (e) {}
  }

  async function loadMovie(payload) {
    var seq = ++loadSeq;
    try {
      var p = createFreshPlayer();
      var url = "${STUDY_FLASH_SCHEME}://swf/" + encodeURIComponent(String(payload.gameId || ""));
      currentConfig = {
        url: url,
        swfFileName: String(payload.fileName || "game.swf"),
        autoplay: "on",
        unmuteOverlay: "hidden",
        splashScreen: true,
        letterbox: "on",
        scale: payload.scale === "exactFit" ? "exactFit" : "showAll",
        quality: payload.quality === "low" || payload.quality === "medium" ? payload.quality : "high",
        allowScriptAccess: false,
        openUrlMode: "confirm",
        backgroundColor: "#0d0b14"
      };
      if (typeof payload.volume === "number" && isFinite(payload.volume)) {
        currentVolume = Math.max(0, Math.min(1, payload.volume));
      }
      if (typeof payload.muted === "boolean") {
        currentMuted = payload.muted;
      }
      var doneNotified = false;
      var fallbackTimer = null;
      function finishLoaded() {
        if (doneNotified || seq !== loadSeq) return;
        doneNotified = true;
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        applyAudio();
        focusRuffleTarget();
        setTimeout(function() { if (seq === loadSeq) focusRuffleTarget(); }, 100);
        post({ kind: "loaded", playing: true });
      }
      p.addEventListener("loadeddata", finishLoaded, { once: true });
      await p.load(currentConfig);
      if (seq !== loadSeq) return;
      applyAudio();
      fallbackTimer = setTimeout(finishLoaded, 8000);
    } catch (err) {
      if (seq !== loadSeq) return;
      post({ kind: "error", message: (err && err.message) ? String(err.message) : String(err || "加载 SWF 失败") });
    }
  }

  window.addEventListener("pointerdown", function() {
    requestAnimationFrame(focusRuffleTarget);
    post({ kind: "focus_changed", focused: true });
  }, true);

  window.addEventListener("focus", function() {
    focusRuffleTarget();
    post({ kind: "focus_changed", focused: true });
  });

  window.addEventListener("blur", function() {
    post({ kind: "focus_changed", focused: false });
  });

  window.addEventListener("message", function(ev) {
    var d = ev && ev.data;
    if (!d || d.__diandianFlashCmd !== true || d.nonce !== NONCE) return;
    if (d.action === "load") {
      void loadMovie(d);
    } else if (d.action === "play" && player) {
      try { player.play(); focusRuffleTarget(); post({ kind: "state", playing: true }); } catch (e) {}
    } else if (d.action === "pause" && player) {
      try { player.pause(); post({ kind: "state", playing: false }); } catch (e) {}
    } else if (d.action === "reload" && player && currentConfig) {
      void loadMovie({
        gameId: d.gameId,
        fileName: currentConfig.swfFileName,
        scale: currentConfig.scale,
        quality: currentConfig.quality,
        volume: currentVolume,
        muted: currentMuted
      });
    } else if (d.action === "setVolume") {
      currentVolume = Math.max(0, Math.min(1, Number(d.volume || 0)));
      if (currentVolume > 0) currentMuted = false;
      applyAudio();
    } else if (d.action === "setMuted") {
      currentMuted = Boolean(d.muted);
      applyAudio();
    } else if (d.action === "focus") {
      focusRuffleTarget();
    } else if (d.action === "syntheticKey") {
      dispatchSyntheticKey(d);
    }
  });

  window.addEventListener("error", function(ev) {
    post({ kind: "error", message: (ev && ev.message) ? String(ev.message) : "Ruffle 运行异常" });
  });

  if (document.readyState === "complete" || document.readyState === "interactive") {
    post({ kind: "engine_ready" });
  } else {
    window.addEventListener("DOMContentLoaded", function() {
      post({ kind: "engine_ready" });
    });
  }
})();
</script>
</body>
</html>`;
}

export class StudyFlashService {
  private readonly userDataDir: string;
  private readonly onDownloadProgress?: (event: FlashDownloadProgressEvent) => void;
  private readonly catalog = new FlashCatalogClient();
  private readonly records = new Map<string, StoredFlashRecord>();
  private activeDownloadController: AbortController | null = null;
  private loaded = false;
  private protocolRegistered = false;

  constructor(
    userDataDir: string,
    onDownloadProgress?: (event: FlashDownloadProgressEvent) => void,
  ) {
    this.userDataDir = userDataDir;
    this.onDownloadProgress = onDownloadProgress;
  }

  private emitProgress(event: FlashDownloadProgressEvent): void {
    try {
      this.onDownloadProgress?.(event);
    } catch {
      // Ignore listener errors
    }
  }

  cancelActiveDownload(): { canceled: boolean } {
    if (!this.activeDownloadController) return { canceled: false };
    const ctrl = this.activeDownloadController;
    this.activeDownloadController = null;
    ctrl.abort();
    this.emitProgress({
      active: false,
      key: "",
      title: "",
      phase: "downloading",
      loadedBytes: 0,
      totalBytes: 0,
      percent: null,
    });
    return { canceled: true };
  }

  private libraryPath(): string {
    return path.join(this.userDataDir, "flash", "library.json");
  }

  private importedDir(): string {
    return path.join(this.userDataDir, "flash", "imported");
  }

  private remoteCacheDir(): string {
    return path.join(this.userDataDir, "flash", "remote-cache");
  }

  private resolveEngineAssetPath(fileName: string): string | null {
    if (!RUFFLE_ENGINE_FILE_RE.test(fileName)) return null;
    const candidates = [
      path.join(__dirname, "..", "ruffle", fileName),
      path.resolve(__dirname, "..", "..", "dist-electron", "ruffle", fileName),
      path.resolve(__dirname, "..", "..", "node_modules", "@ruffle-rs", "ruffle", fileName),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.libraryPath(), "utf8")) as {
        games?: StoredFlashRecord[];
      };
      for (const rec of parsed.games ?? []) {
        if (rec && typeof rec.id === "string" && typeof rec.filePath === "string" && fs.existsSync(rec.filePath)) {
          this.records.set(rec.id, rec);
        }
      }
    } catch {
      // Fresh flash library
    }
  }

  private saveLibrary(): void {
    writeJsonAtomic(this.libraryPath(), {
      version: 1,
      games: [...this.records.values()],
    });
  }

  private buildDemoRecord(): FlashGameRecord {
    const buf = buildDemoTestCartridgeSwf();
    const meta = parseSwfHeader(buf);
    return {
      id: BUILTIN_DEMO_FLASH_ID,
      source: "builtin",
      title: "点点书房 · Flash 试机卡带",
      fileName: "diandian-demo-cartridge.swf",
      pinned: false,
      swfVersion: meta?.version ?? 6,
      stageWidth: meta?.stageWidth ?? 640,
      stageHeight: meta?.stageHeight ?? 400,
      frameRate: meta?.frameRate ?? 30,
      fileSizeBytes: buf.length,
      addedAt: "2026-01-01T00:00:00.000Z",
    };
  }

  private toPublicRecord(rec: StoredFlashRecord): FlashGameRecord {
    return {
      id: rec.id,
      source: rec.source,
      title: rec.title,
      fileName: path.basename(rec.filePath),
      sourceUrl: rec.sourceUrl,
      pinned: Boolean(rec.pinned),
      swfVersion: rec.swfVersion,
      stageWidth: rec.stageWidth,
      stageHeight: rec.stageHeight,
      frameRate: rec.frameRate,
      fileSizeBytes: rec.fileSizeBytes,
      addedAt: rec.addedAt,
      lastPlayedAt: rec.lastPlayedAt,
    };
  }

  registerFlashProtocol(): void {
    if (this.protocolRegistered) return;
    this.protocolRegistered = true;

    protocol.handle(STUDY_FLASH_SCHEME, async (request) => {
      try {
        const parsed = new URL(request.url);
        const host = parsed.hostname.toLowerCase();

        if (host === "player") {
          const nonce = parsed.searchParams.get("nonce") ?? "";
          if (!/^[A-Za-z0-9_-]{8,96}$/.test(nonce)) {
            return new Response("Invalid Player Nonce", { status: 400 });
          }
          return new Response(buildFlashPlayerHtml(nonce), {
            status: 200,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Content-Security-Policy": FLASH_PLAYER_CSP,
              "Cache-Control": "no-store",
            },
          });
        }

        if (host === "engine") {
          const fileName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
          const assetPath = this.resolveEngineAssetPath(fileName);
          if (!assetPath) {
            return new Response("Ruffle Engine Asset Not Found", { status: 404 });
          }
          const data = fs.readFileSync(assetPath);
          const contentType = fileName.endsWith(".wasm")
            ? "application/wasm"
            : "application/javascript; charset=utf-8";
          return new Response(data, {
            status: 200,
            headers: {
              "Content-Type": contentType,
              "Cache-Control": "public, max-age=3600",
            },
          });
        }

        if (host === "swf") {
          this.ensureLoaded();
          const gameId = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
          if (gameId === BUILTIN_DEMO_FLASH_ID) {
            const buf = buildDemoTestCartridgeSwf();
            return new Response(new Uint8Array(buf), {
              status: 200,
              headers: {
                "Content-Type": "application/x-shockwave-flash",
                "Cache-Control": "no-store",
              },
            });
          }
          const rec = this.records.get(gameId);
          if (!rec || !fs.existsSync(rec.filePath)) {
            return new Response("SWF Cartridge Not Found", { status: 404 });
          }
          const data = fs.readFileSync(rec.filePath);
          return new Response(new Uint8Array(data), {
            status: 200,
            headers: {
              "Content-Type": "application/x-shockwave-flash",
              "Cache-Control": "no-store",
            },
          });
        }

        return new Response("Not Found", { status: 404 });
      } catch {
        return new Response("Flash Protocol Error", { status: 500 });
      }
    });
  }

  listGames(): FlashGameRecord[] {
    this.ensureLoaded();
    const userGames = [...this.records.values()]
      .map((r) => this.toPublicRecord(r))
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        const aTime = a.lastPlayedAt ?? a.addedAt;
        const bTime = b.lastPlayedAt ?? b.addedAt;
        return bTime.localeCompare(aTime);
      });
    return [...userGames, this.buildDemoRecord()];
  }

  importLocalPaths(inputPaths: readonly string[]): {
    addedCount: number;
    firstAddedId: string | null;
    games: FlashGameRecord[];
  } {
    this.ensureLoaded();
    const swfFiles = collectSwfFiles(inputPaths, 200);
    let addedCount = 0;
    let firstAddedId: string | null = null;

    for (const filePath of swfFiles) {
      let stat: fs.Stats;
      try {
        stat = fs.statSync(filePath);
      } catch {
        continue;
      }
      if (stat.size <= 0 || stat.size > MAX_SWF_BYTES) continue;

      let headerBuf: Buffer;
      try {
        const fd = fs.openSync(filePath, "r");
        try {
          headerBuf = Buffer.alloc(Math.min(stat.size, 16384));
          fs.readSync(fd, headerBuf, 0, headerBuf.length, 0);
        } finally {
          fs.closeSync(fd);
        }
      } catch {
        continue;
      }

      const meta = parseSwfHeader(headerBuf);
      if (!meta) continue;

      const hash = crypto.createHash("sha256").update(filePath).digest("hex").slice(0, 16);
      const id = `local:${hash}`;
      const existing = this.records.get(id);
      if (!existing) {
        addedCount += 1;
      }
      if (!firstAddedId) firstAddedId = id;

      this.records.set(id, {
        id,
        source: "local",
        title: existing?.title ?? deriveFlashGameTitle(filePath),
        filePath,
        pinned: existing?.pinned ?? false,
        swfVersion: meta.version,
        stageWidth: meta.stageWidth,
        stageHeight: meta.stageHeight,
        frameRate: meta.frameRate,
        fileSizeBytes: stat.size,
        addedAt: existing?.addedAt ?? new Date().toISOString(),
        lastPlayedAt: existing?.lastPlayedAt,
      });
    }

    if (swfFiles.length > 0) {
      this.saveLibrary();
    }

    return {
      addedCount,
      firstAddedId,
      games: this.listGames(),
    };
  }

  importDroppedBuffer(
    rawFileName: string,
    bytes: Uint8Array,
  ): { game: FlashGameRecord; games: FlashGameRecord[] } {
    this.ensureLoaded();
    const buf = Buffer.from(bytes);
    if (buf.length < 12 || buf.length > MAX_SWF_BYTES) {
      throw new Error("SWF 文件大小无效（需小于 64 MB）");
    }
    const meta = parseSwfHeader(buf);
    if (!meta) {
      throw new Error("该文件不是有效的 Flash (.swf) 文件");
    }

    const digest = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 16);
    const id = `local:drop:${digest}`;
    fs.mkdirSync(this.importedDir(), { recursive: true, mode: 0o700 });
    const safeName = `${digest}.swf`;
    const destPath = path.join(this.importedDir(), safeName);
    if (!fs.existsSync(destPath)) {
      fs.writeFileSync(destPath, buf, { mode: 0o600 });
    }

    const existing = this.records.get(id);
    const record: StoredFlashRecord = {
      id,
      source: "local",
      title: existing?.title ?? deriveFlashGameTitle(rawFileName),
      filePath: destPath,
      pinned: existing?.pinned ?? false,
      swfVersion: meta.version,
      stageWidth: meta.stageWidth,
      stageHeight: meta.stageHeight,
      frameRate: meta.frameRate,
      fileSizeBytes: buf.length,
      addedAt: existing?.addedAt ?? new Date().toISOString(),
      lastPlayedAt: new Date().toISOString(),
    };
    this.records.set(id, record);
    this.saveLibrary();

    return {
      game: this.toPublicRecord(record),
      games: this.listGames(),
    };
  }

  async addRemoteUrl(
    rawUrl: string,
    customTitle?: string,
    progressKey?: string,
  ): Promise<{ game: FlashGameRecord; games: FlashGameRecord[] }> {
    this.ensureLoaded();
    const cleanUrl = rawUrl.trim();
    if (!isAllowedRemoteSwfUrl(cleanUrl)) {
      throw new Error("请输入合法的 HTTPS .swf 公开链接（不支持内网或非 HTTPS 地址）");
    }

    const displayTitle = customTitle?.trim() || deriveFlashGameTitle(cleanUrl);
    const pKey = progressKey || cleanUrl;

    const digest = crypto.createHash("sha256").update(cleanUrl).digest("hex").slice(0, 16);
    const id = `remote:${digest}`;
    const existing = this.records.get(id);
    if (existing && fs.existsSync(existing.filePath)) {
      if (customTitle?.trim() && existing.title !== customTitle.trim()) {
        existing.title = customTitle.trim();
      }
      existing.lastPlayedAt = new Date().toISOString();
      this.saveLibrary();
      this.emitProgress({
        active: false,
        key: pKey,
        title: existing.title,
        phase: "validating",
        loadedBytes: existing.fileSizeBytes,
        totalBytes: existing.fileSizeBytes,
        percent: 100,
      });
      return {
        game: this.toPublicRecord(existing),
        games: this.listGames(),
      };
    }

    if (this.activeDownloadController) {
      this.activeDownloadController.abort();
    }
    const controller = new AbortController();
    this.activeDownloadController = controller;
    const timer = setTimeout(() => controller.abort(), 45_000);

    this.emitProgress({
      active: true,
      key: pKey,
      title: displayTitle,
      phase: "downloading",
      loadedBytes: 0,
      totalBytes: 0,
      percent: null,
    });

    let buf: Buffer;
    try {
      const res = await fetch(cleanUrl, {
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`下载 SWF 失败（HTTP ${res.status}）`);
      }
      const totalBytes = Number(res.headers.get("content-length") ?? 0);
      if (Number.isFinite(totalBytes) && totalBytes > MAX_SWF_BYTES) {
        throw new Error("远程 SWF 文件超过 64 MB 上限");
      }

      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const chunks: Uint8Array[] = [];
        let loadedBytes = 0;
        let lastEmitAt = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          loadedBytes += value.byteLength;
          if (loadedBytes > MAX_SWF_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new Error("远程 SWF 文件超过 64 MB 上限");
          }
          chunks.push(value);
          const now = Date.now();
          if (now - lastEmitAt >= 90) {
            lastEmitAt = now;
            this.emitProgress({
              active: true,
              key: pKey,
              title: displayTitle,
              phase: "downloading",
              loadedBytes,
              totalBytes: Number.isFinite(totalBytes) ? totalBytes : 0,
              percent:
                Number.isFinite(totalBytes) && totalBytes > 0
                  ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100))
                  : null,
            });
          }
        }
        buf = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
      } else {
        const ab = await res.arrayBuffer();
        buf = Buffer.from(ab);
      }
    } catch (err) {
      this.emitProgress({
        active: false,
        key: pKey,
        title: displayTitle,
        phase: "downloading",
        loadedBytes: 0,
        totalBytes: 0,
        percent: null,
      });
      if (controller.signal.aborted) {
        throw new Error("已取消下载（或网络超时）");
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (this.activeDownloadController === controller) {
        this.activeDownloadController = null;
      }
    }

    this.emitProgress({
      active: true,
      key: pKey,
      title: displayTitle,
      phase: "validating",
      loadedBytes: buf.length,
      totalBytes: buf.length,
      percent: 100,
    });

    try {
      if (buf.length < 12 || buf.length > MAX_SWF_BYTES) {
        throw new Error("远程文件大小无效");
      }
      const meta = parseSwfHeader(buf);
      if (!meta) {
        throw new Error("链接返回的不是有效的 SWF Flash 文件（可能为网页或防盗链拦截）");
      }

      fs.mkdirSync(this.remoteCacheDir(), { recursive: true, mode: 0o700 });
      const cachePath = path.join(this.remoteCacheDir(), `${digest}.swf`);
      fs.writeFileSync(cachePath, buf, { mode: 0o600 });

      const record: StoredFlashRecord = {
        id,
        source: "remote",
        title: customTitle?.trim() || existing?.title || deriveFlashGameTitle(cleanUrl),
        filePath: cachePath,
        sourceUrl: cleanUrl,
        pinned: existing?.pinned ?? false,
        swfVersion: meta.version,
        stageWidth: meta.stageWidth,
        stageHeight: meta.stageHeight,
        frameRate: meta.frameRate,
        fileSizeBytes: buf.length,
        addedAt: existing?.addedAt ?? new Date().toISOString(),
        lastPlayedAt: new Date().toISOString(),
      };
      this.records.set(id, record);
      this.saveLibrary();

      return {
        game: this.toPublicRecord(record),
        games: this.listGames(),
      };
    } finally {
      this.emitProgress({
        active: false,
        key: pKey,
        title: displayTitle,
        phase: "validating",
        loadedBytes: buf.length,
        totalBytes: buf.length,
        percent: 100,
      });
    }
  }

  getCuratedCatalog(): FlashCuratedCatalogItem[] {
    return [...CURATED_FLASH_CATALOG];
  }

  async searchArchiveGames(query: string): Promise<FlashArchiveSearchItem[]> {
    return this.catalog.searchArchiveGames(query);
  }

  async installArchiveGame(
    identifier: string,
    customTitle?: string,
  ): Promise<{ game: FlashGameRecord; games: FlashGameRecord[] }> {
    const title = customTitle?.trim() || identifier;
    if (this.activeDownloadController) {
      this.activeDownloadController.abort();
    }
    const resolveController = new AbortController();
    this.activeDownloadController = resolveController;

    this.emitProgress({
      active: true,
      key: identifier,
      title,
      phase: "resolving",
      loadedBytes: 0,
      totalBytes: 0,
      percent: null,
    });
    try {
      const resolved = await this.catalog.resolveArchiveSwfUrl(identifier, resolveController.signal);
      if (resolveController.signal.aborted) {
        throw new Error("已取消下载（或网络超时）");
      }
      if (this.activeDownloadController === resolveController) {
        this.activeDownloadController = null;
      }
      return await this.addRemoteUrl(resolved.swfUrl, customTitle?.trim() || resolved.title, identifier);
    } catch (err) {
      if (this.activeDownloadController === resolveController) {
        this.activeDownloadController = null;
      }
      this.emitProgress({
        active: false,
        key: identifier,
        title,
        phase: "resolving",
        loadedBytes: 0,
        totalBytes: 0,
        percent: null,
      });
      if (resolveController.signal.aborted) {
        throw new Error("已取消下载（或网络超时）");
      }
      throw err;
    }
  }

  togglePin(gameId: string): FlashGameRecord[] {
    this.ensureLoaded();
    const rec = this.records.get(gameId);
    if (rec) {
      rec.pinned = !rec.pinned;
      this.saveLibrary();
    }
    return this.listGames();
  }

  renameGame(gameId: string, nextTitle: string): FlashGameRecord[] {
    this.ensureLoaded();
    const rec = this.records.get(gameId);
    const clean = nextTitle.trim().slice(0, 80);
    if (rec && clean) {
      rec.title = clean;
      this.saveLibrary();
    }
    return this.listGames();
  }

  markPlayed(gameId: string): FlashGameRecord[] {
    this.ensureLoaded();
    const rec = this.records.get(gameId);
    if (rec) {
      rec.lastPlayedAt = new Date().toISOString();
      this.saveLibrary();
    }
    return this.listGames();
  }

  removeGame(gameId: string): FlashGameRecord[] {
    this.ensureLoaded();
    const rec = this.records.get(gameId);
    if (rec) {
      this.records.delete(gameId);
      // Clean up cached files we own inside userData/flash/
      const ownedRoots = [path.resolve(this.importedDir()), path.resolve(this.remoteCacheDir())];
      const resolvedFile = path.resolve(rec.filePath);
      if (ownedRoots.some((root) => resolvedFile.startsWith(root + path.sep))) {
        try {
          if (fs.existsSync(resolvedFile)) fs.rmSync(resolvedFile, { force: true });
        } catch {
          // Ignore cleanup errors
        }
      }
      this.saveLibrary();
    }
    return this.listGames();
  }
}
