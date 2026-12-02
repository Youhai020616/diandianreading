import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { BrowserWindow, session, WebContentsView } from "electron";
import type { StudyTvBounds, StudyTvChannel, StudyTvStateSnapshot } from "../../src/types/desktop/tv";
import { deriveChannelNameFromUrl, normalizeTvWebUrl } from "./tvUrlUtils";

export { deriveChannelNameFromUrl, normalizeTvWebUrl };

const TV_PARTITION = "persist:diandian-study-tv";
const MAX_CUSTOM_CHANNELS = 32;

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tempPath, filePath);
}

/**
 * Isolated Chromium WebContentsView controller for the 3D Study Room's Smart TV.
 * - Renders true hardware-accelerated HTML5 web video pixel-locked inside the 3D TV bezel
 * - Keeps cookies & login state isolated in `persist:diandian-study-tv`
 * - Enforces HTTP(S)-only URL policy and prevents popup window spam
 * - Captures a live frame preview when leaving TV view to paint back onto the 3D TV model
 */
export class StudyTvService {
  private readonly getWindow: () => BrowserWindow | null;
  private readonly onStateChanged: (snapshot: StudyTvStateSnapshot) => void;
  private readonly channelsFilePath: string;

  private view: WebContentsView | null = null;
  private attached = false;
  private active = false;
  private visible = false;
  private url = "";
  private title = "点点客厅电视";
  private faviconUrl: string | undefined = undefined;
  private isLoading = false;
  private muted = false;
  private keepPlayingInBackground = false;
  private previewDataUrl: string | null = null;
  private customChannels: StudyTvChannel[] = [];
  private channelsLoaded = false;
  private lastBounds: StudyTvBounds = { x: 0, y: 0, width: 0, height: 0, visible: false };

  constructor(
    getWindow: () => BrowserWindow | null,
    onStateChanged: (snapshot: StudyTvStateSnapshot) => void,
    userDataDir: string,
  ) {
    this.getWindow = getWindow;
    this.onStateChanged = onStateChanged;
    this.channelsFilePath = path.join(userDataDir, "state", "study-tv-channels.json");
  }

  private loadChannelsOnce(): void {
    if (this.channelsLoaded) return;
    this.channelsLoaded = true;
    try {
      if (!fs.existsSync(this.channelsFilePath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.channelsFilePath, "utf8")) as unknown;
      if (!Array.isArray(parsed)) return;
      const valid: StudyTvChannel[] = [];
      for (const raw of parsed) {
        if (!raw || typeof raw !== "object") continue;
        const rec = raw as Record<string, unknown>;
        const rawUrl = typeof rec.url === "string" ? rec.url : "";
        try {
          const safeUrl = normalizeTvWebUrl(rawUrl);
          valid.push({
            id: typeof rec.id === "string" && rec.id ? rec.id : `tv-${crypto.randomUUID().slice(0, 8)}`,
            name:
              typeof rec.name === "string" && rec.name.trim()
                ? rec.name.trim().slice(0, 32)
                : deriveChannelNameFromUrl(safeUrl),
            url: safeUrl,
            subtitle:
              typeof rec.subtitle === "string" && rec.subtitle.trim()
                ? rec.subtitle.trim().slice(0, 48)
                : undefined,
            addedAt: typeof rec.addedAt === "string" ? rec.addedAt : undefined,
          });
        } catch {
          // Skip invalid entries
        }
        if (valid.length >= MAX_CUSTOM_CHANNELS) break;
      }
      this.customChannels = valid;
    } catch {
      this.customChannels = [];
    }
  }

  private saveChannels(): void {
    try {
      writeJsonAtomic(this.channelsFilePath, this.customChannels);
    } catch {
      // Non-fatal persistence error
    }
  }

  getState(): StudyTvStateSnapshot {
    this.loadChannelsOnce();
    const wc = this.view && !this.view.webContents.isDestroyed() ? this.view.webContents : null;
    return {
      active: this.active,
      visible: this.visible && this.attached,
      url: this.url,
      title: this.title,
      ...(this.faviconUrl ? { faviconUrl: this.faviconUrl } : {}),
      isLoading: this.isLoading,
      canGoBack: wc ? wc.navigationHistory.canGoBack() : false,
      canGoForward: wc ? wc.navigationHistory.canGoForward() : false,
      muted: this.muted,
      keepPlayingInBackground: this.keepPlayingInBackground,
      previewDataUrl: this.previewDataUrl,
      customChannels: [...this.customChannels],
    };
  }

  private pushState(): void {
    this.onStateChanged(this.getState());
  }

  private ensureView(): WebContentsView {
    if (this.view && !this.view.webContents.isDestroyed()) {
      return this.view;
    }

    const ses = session.fromPartition(TV_PARTITION);
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    view.setBackgroundColor("#0c1018");

    const wc = view.webContents;
    wc.setAudioMuted(this.muted);

    // Keep clicked video episodes / target="_blank" links inside the TV screen instead of opening stray popups.
    wc.setWindowOpenHandler(({ url }) => {
      try {
        const safe = normalizeTvWebUrl(url);
        void wc.loadURL(safe).catch(() => undefined);
      } catch {
        // Deny unsafe schemes
      }
      return { action: "deny" };
    });

    wc.on("will-navigate", (event, nextUrl) => {
      if (nextUrl === "about:blank") return;
      try {
        normalizeTvWebUrl(nextUrl);
      } catch {
        event.preventDefault();
      }
    });

    const syncMeta = () => {
      if (wc.isDestroyed()) return;
      const curUrl = wc.getURL();
      if (curUrl && curUrl !== "about:blank") {
        this.url = curUrl;
      }
      const curTitle = wc.getTitle();
      if (curTitle && curTitle !== "about:blank") {
        this.title = curTitle;
      }
      this.pushState();
    };

    wc.on("did-start-loading", () => {
      if (!this.active) return;
      this.isLoading = true;
      this.pushState();
    });
    wc.on("did-stop-loading", () => {
      this.isLoading = false;
      syncMeta();
    });
    wc.on("did-fail-load", () => {
      this.isLoading = false;
      this.pushState();
    });
    wc.on("did-navigate", syncMeta);
    wc.on("did-navigate-in-page", syncMeta);
    wc.on("page-title-updated", (_e, nextTitle) => {
      if (nextTitle && this.active) {
        this.title = nextTitle;
        this.pushState();
      }
    });
    wc.on("page-favicon-updated", (_e, favicons) => {
      const first = favicons[0];
      if (first && /^https?:\/\//i.test(first)) {
        this.faviconUrl = first;
        this.pushState();
      }
    });

    this.view = view;
    return view;
  }

  private attachView(): void {
    const win = this.getWindow();
    if (!win || win.isDestroyed() || !this.view || this.view.webContents.isDestroyed()) return;
    if (!this.attached) {
      win.contentView.addChildView(this.view);
      this.attached = true;
    }
  }

  private detachView(): void {
    const win = this.getWindow();
    if (this.attached && win && !win.isDestroyed() && this.view) {
      try {
        win.contentView.removeChildView(this.view);
      } catch {
        // Ignore if already detached
      }
    }
    this.attached = false;
  }

  private async capturePreviewFrame(): Promise<void> {
    if (!this.view || this.view.webContents.isDestroyed() || !this.attached || !this.active) return;
    if (this.lastBounds.width < 80 || this.lastBounds.height < 60) return;
    try {
      const image = await this.view.webContents.capturePage();
      const size = image.getSize();
      if (size.width <= 0 || size.height <= 0) return;
      const resized = size.width > 640 ? image.resize({ width: 640, quality: "good" }) : image;
      this.previewDataUrl = `data:image/jpeg;base64,${resized.toJPEG(80).toString("base64")}`;
      this.pushState();
    } catch {
      // Non-fatal capture failure
    }
  }

  private pausePageMedia(): void {
    if (!this.view || this.view.webContents.isDestroyed()) return;
    const wc = this.view.webContents;
    wc.setAudioMuted(true);
    void wc
      .executeJavaScript(
        `document.querySelectorAll("video,audio").forEach((el) => { try { el.pause(); } catch {} });`,
        true,
      )
      .catch(() => undefined);
  }

  async openUrl(rawUrl: string): Promise<StudyTvStateSnapshot> {
    const safeUrl = normalizeTvWebUrl(rawUrl);
    const view = this.ensureView();
    this.active = true;
    this.url = safeUrl;
    this.title = deriveChannelNameFromUrl(safeUrl);
    this.faviconUrl = undefined;
    this.isLoading = true;
    view.webContents.setAudioMuted(this.muted);

    if (this.lastBounds.visible && this.lastBounds.width > 20 && this.lastBounds.height > 20) {
      this.attachView();
      this.visible = true;
      view.setBounds({
        x: Math.round(this.lastBounds.x),
        y: Math.round(this.lastBounds.y),
        width: Math.round(this.lastBounds.width),
        height: Math.round(this.lastBounds.height),
      });
    }

    this.pushState();
    void view.webContents.loadURL(safeUrl).catch(() => {
      this.isLoading = false;
      this.pushState();
    });
    return this.getState();
  }

  setBounds(next: StudyTvBounds): void {
    const clean: StudyTvBounds = {
      x: Math.max(0, Math.round(Number.isFinite(next.x) ? next.x : 0)),
      y: Math.max(0, Math.round(Number.isFinite(next.y) ? next.y : 0)),
      width: Math.max(0, Math.round(Number.isFinite(next.width) ? next.width : 0)),
      height: Math.max(0, Math.round(Number.isFinite(next.height) ? next.height : 0)),
      visible: Boolean(next.visible),
    };
    const wasVisible = this.visible && this.attached;
    this.lastBounds = clean;

    const shouldShow = clean.visible && this.active && clean.width > 20 && clean.height > 20;
    if (!shouldShow) {
      if (wasVisible) {
        // Capture current frame for the 3D TV model texture before detaching
        void this.capturePreviewFrame().finally(() => {
          if (!this.lastBounds.visible || !this.active) {
            this.detachView();
            this.visible = false;
            if (!this.keepPlayingInBackground) {
              this.pausePageMedia();
            }
            this.pushState();
          }
        });
      } else {
        this.detachView();
        this.visible = false;
      }
      return;
    }

    const view = this.ensureView();
    view.webContents.setAudioMuted(this.muted);
    this.attachView();
    this.visible = true;
    view.setBounds({
      x: clean.x,
      y: clean.y,
      width: clean.width,
      height: clean.height,
    });
    if (!wasVisible) {
      this.pushState();
    }
  }

  async navigate(action: "back" | "forward" | "reload" | "stop"): Promise<StudyTvStateSnapshot> {
    const wc = this.view && !this.view.webContents.isDestroyed() ? this.view.webContents : null;
    if (!wc) return this.getState();
    if (action === "back" && wc.navigationHistory.canGoBack()) {
      wc.navigationHistory.goBack();
    } else if (action === "forward" && wc.navigationHistory.canGoForward()) {
      wc.navigationHistory.goForward();
    } else if (action === "reload") {
      wc.reload();
    } else if (action === "stop") {
      wc.stop();
      this.isLoading = false;
    }
    this.pushState();
    return this.getState();
  }

  setMuted(nextMuted: boolean): StudyTvStateSnapshot {
    this.muted = nextMuted;
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.setAudioMuted(this.muted);
    }
    this.pushState();
    return this.getState();
  }

  setBackgroundPlay(enabled: boolean): StudyTvStateSnapshot {
    this.keepPlayingInBackground = enabled;
    if (this.view && !this.view.webContents.isDestroyed()) {
      if (enabled && !this.muted) {
        this.view.webContents.setAudioMuted(false);
      } else if (!enabled && !this.visible) {
        this.pausePageMedia();
      }
    }
    this.pushState();
    return this.getState();
  }

  powerOff(): StudyTvStateSnapshot {
    this.active = false;
    this.visible = false;
    this.isLoading = false;
    this.url = "";
    this.title = "点点客厅电视";
    this.faviconUrl = undefined;
    this.previewDataUrl = null;
    this.detachView();
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.pausePageMedia();
      void this.view.webContents.loadURL("about:blank").catch(() => undefined);
    }
    this.pushState();
    return this.getState();
  }

  addCustomChannel(input: { name?: string; url: string; subtitle?: string }): StudyTvStateSnapshot {
    this.loadChannelsOnce();
    const safeUrl = normalizeTvWebUrl(input.url);
    const cleanName =
      typeof input.name === "string" && input.name.trim()
        ? input.name.trim().slice(0, 32)
        : deriveChannelNameFromUrl(safeUrl);
    const hostSub = (() => {
      try {
        return new URL(safeUrl).hostname.replace(/^www\./i, "");
      } catch {
        return "";
      }
    })();
    const cleanSub =
      typeof input.subtitle === "string" && input.subtitle.trim()
        ? input.subtitle.trim().slice(0, 48)
        : hostSub;

    // Deduplicate by normalized origin+pathname so re-pinning updates the existing channel cleanly
    const existingIdx = this.customChannels.findIndex((c) => c.url === safeUrl);
    const record: StudyTvChannel = {
      id: existingIdx >= 0 ? this.customChannels[existingIdx]!.id : `tv-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      url: safeUrl,
      subtitle: cleanSub || undefined,
      addedAt: new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      this.customChannels[existingIdx] = record;
    } else {
      this.customChannels = [record, ...this.customChannels].slice(0, MAX_CUSTOM_CHANNELS);
    }
    this.saveChannels();
    this.pushState();
    return this.getState();
  }

  removeCustomChannel(id: string): StudyTvStateSnapshot {
    this.loadChannelsOnce();
    this.customChannels = this.customChannels.filter((c) => c.id !== id);
    this.saveChannels();
    this.pushState();
    return this.getState();
  }

  dispose(): void {
    this.detachView();
    this.active = false;
    this.visible = false;
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.close();
    }
    this.view = null;
  }
}
