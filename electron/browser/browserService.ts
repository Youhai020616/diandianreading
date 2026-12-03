import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { WebContentsView, nativeTheme, session, type BrowserWindow } from "electron";
import {
  buildElectronCookieUrl,
  normalizeDomainKey,
  type NormalizedCookie,
} from "./cookieCodec";
import {
  selectZlibAuthSession,
  type ZlibAuthSessionOptions,
  type ZlibAuthSessionSelection,
} from "./zlibAuthSession";
import { buildReadPageScript } from "./pageScripts";
import { buildWeReadHighlightLocateScript } from "../importers/wereadUrl";
import { recognizeCanvasPngLocally } from "./canvasOcr";
import {
  buildSelectionToolbarScript,
  SELECTION_SIGNAL_PREFIX,
  type BrowserSelectionActionEvent,
  type BrowserSelectionActionKind,
} from "./selectionOverlay";
import {
  buildStartPageUrl,
  DEFAULT_READING_URL,
  isStartPageUrl,
  START_PAGE_SIGNAL_PREFIX,
  START_PAGE_TITLE,
} from "./startPage";
import {
  DEFAULT_SEARCH_ENGINE_ID,
  fetchRemoteSearchSuggestions,
  getSearchEngine,
  mergeOmniboxSuggestions,
  type OmniboxSuggestionItem,
  type SearchEngineId,
} from "./searchEngines";
import { normalizeAllowedWebUrl } from "./urlPolicy";
import { TabRevealGate } from "./tabReveal";

export { normalizeAllowedWebUrl };

const DESKTOP_LAYOUT_WIDTH = 1120;
const DEFAULT_ACCOUNT_ID = "default";

export interface BrowserAccount {
  id: string;
  label: string;
  createdAt: string;
}

export interface BrowserTabSummary {
  id: string;
  accountId: string;
  url: string;
  title: string;
  faviconUrl?: string;
  isLoading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
}

export interface BrowserStateSnapshot {
  visible: boolean;
  suppressed: boolean;
  activeAccountId: string;
  activeTabId: string | null;
  searchEngineId: SearchEngineId;
  accounts: BrowserAccount[];
  tabs: BrowserTabSummary[];
}

export interface BrowserBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageContentSnapshot {
  tabId: string;
  accountId: string;
  title: string;
  url: string;
  selection: string;
  text: string;
  textLength: number;
  truncated: boolean;
  likelyCanvasReader: boolean;
  extractionMethod?: "dom" | "canvas-ocr";
  capturedAt: string;
}

interface InternalTab {
  id: string;
  accountId: string;
  view: WebContentsView;
  title: string;
  url: string;
  faviconUrl?: string;
  isLoading: boolean;
  /** Keeps the tab hidden while it navigates to another site (see TabRevealGate). */
  reveal: TabRevealGate;
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tempPath, filePath);
}

export class BrowserService {
  private readonly getWindow: () => BrowserWindow | null;
  private readonly onStateChanged: (snapshot: BrowserStateSnapshot) => void;
  private readonly onSelectionAction?: (event: BrowserSelectionActionEvent) => void;
  private onPageSettledListener?: (url: string) => void;
  private readonly userDataDir: string;

  private readonly accounts = new Map<string, BrowserAccount>();
  private readonly tabs = new Map<string, InternalTab>();
  private activeAccountId = DEFAULT_ACCOUNT_ID;
  private activeTabId: string | null = null;
  private searchEngineId: SearchEngineId = DEFAULT_SEARCH_ENGINE_ID;
  private attachedView: WebContentsView | null = null;
  private visible = true;
  private suppressed = false;
  private userZoomScale = 1;
  private bounds: BrowserBounds = { x: 0, y: 0, width: 0, height: 0 };
  private zoomDebounceTimer: NodeJS.Timeout | null = null;
  private tabSeq = 0;
  private accountsLoaded = false;

  constructor(
    getWindow: () => BrowserWindow | null,
    onStateChanged: (snapshot: BrowserStateSnapshot) => void,
    userDataDir: string,
    onSelectionAction?: (event: BrowserSelectionActionEvent) => void,
  ) {
    this.getWindow = getWindow;
    this.onStateChanged = onStateChanged;
    this.userDataDir = userDataDir;
    this.onSelectionAction = onSelectionAction;
  }

  initialize(initialUrl: string = DEFAULT_READING_URL): BrowserStateSnapshot {
    this.loadAccountsOnce();
    if (this.tabs.size === 0) {
      const tab = this.createTab(this.activeAccountId, initialUrl);
      this.activateTab(tab.id);
    }
    this.pushState();
    return this.getState();
  }

  getState(): BrowserStateSnapshot {
    this.loadAccountsOnce();
    const tabs: BrowserTabSummary[] = [];
    for (const tab of this.tabs.values()) {
      if (tab.view.webContents.isDestroyed()) continue;
      const wc = tab.view.webContents;
      const currentUrl = wc.getURL() || tab.url;
      const isStart = isStartPageUrl(currentUrl);
      const rawTitle = wc.getTitle() || tab.title;
      tabs.push({
        id: tab.id,
        accountId: tab.accountId,
        url: currentUrl,
        title: isStart
          ? START_PAGE_TITLE
          : rawTitle && !rawTitle.startsWith("data:text/html")
            ? rawTitle
            : "新标签页",
        ...(!isStart && tab.faviconUrl ? { faviconUrl: tab.faviconUrl } : {}),
        isLoading: tab.isLoading,
        canGoBack: wc.navigationHistory.canGoBack(),
        canGoForward: wc.navigationHistory.canGoForward(),
      });
    }
    return {
      visible: this.visible,
      suppressed: this.suppressed,
      activeAccountId: this.activeAccountId,
      activeTabId: this.activeTabId,
      searchEngineId: this.searchEngineId,
      accounts: [...this.accounts.values()],
      tabs,
    };
  }

  setBounds(rect: BrowserBounds): boolean {
    if (
      ![rect.x, rect.y, rect.width, rect.height].every((n) => Number.isFinite(n))
      || rect.width <= 0
      || rect.height <= 0
    ) {
      return false;
    }
    const win = this.getWindow();
    const zoom = win && !win.isDestroyed() ? win.webContents.getZoomFactor() : 1;
    const nextBounds: BrowserBounds = {
      x: Math.round(rect.x * zoom),
      y: Math.round(rect.y * zoom),
      width: Math.max(1, Math.round(rect.width * zoom)),
      height: Math.max(1, Math.round(rect.height * zoom)),
    };
    if (
      nextBounds.x === this.bounds.x &&
      nextBounds.y === this.bounds.y &&
      nextBounds.width === this.bounds.width &&
      nextBounds.height === this.bounds.height
    ) {
      return true;
    }
    const widthChanged = nextBounds.width !== this.bounds.width;
    this.bounds = nextBounds;
    this.applyViewGeometry(widthChanged);
    return true;
  }

  setVisible(nextVisible: boolean): BrowserStateSnapshot {
    this.visible = nextVisible;
    this.applyViewVisibility();
    this.pushState();
    return this.getState();
  }

  /**
   * Temporarily hide the native WebContentsView while a DOM modal/drawer is open
   * (native views always paint above HTML DOM).
   */
  setSuppressed(suppressed: boolean): void {
    if (this.suppressed === suppressed) return;
    this.suppressed = suppressed;
    this.applyViewVisibility();
    this.pushState();
  }

  async openUrl(rawUrl?: string, options: { newTab?: boolean } = {}): Promise<BrowserStateSnapshot> {
    this.loadAccountsOnce();
    const targetUrl = rawUrl ? normalizeAllowedWebUrl(rawUrl) : buildStartPageUrl(this.searchEngineId);
    const active = this.getActiveTab();
    if (!active || options.newTab) {
      const created = this.createTab(this.activeAccountId, targetUrl);
      this.activateTab(created.id);
    } else {
      const prevOrigin = (() => {
        try {
          return new URL(active.url).origin;
        } catch {
          return "";
        }
      })();
      const nextOrigin = (() => {
        try {
          return new URL(targetUrl).origin;
        } catch {
          return "";
        }
      })();
      if (
        (prevOrigin && nextOrigin && prevOrigin !== nextOrigin)
        || (isStartPageUrl(active.url) && !isStartPageUrl(targetUrl))
      ) {
        this.deferTabReveal(active, targetUrl);
      }
      await active.view.webContents.loadURL(targetUrl).catch(() => undefined);
      // Covers a navigation that ended without committing even if no stop event followed.
      if (!active.view.webContents.isDestroyed()) active.reveal.stopped(active.view.webContents.isLoading());
    }
    this.visible = true;
    this.applyViewVisibility();
    this.pushState();
    return this.getState();
  }

  /**
   * Jump the right-hand built-in browser directly to a WeRead book and highlight/thought.
   * Reuses an already-open tab for the same book without reloading so switching between
   * highlights in the same book feels instantaneous.
   */
  async locateWeReadHighlight(input: {
    encodedBookId: string;
    targetUrl: string;
    quote: string;
    note?: string;
    chapter?: string;
  }): Promise<{
    mode: "note-panel" | "toc-chapter" | "find" | "book-only" | "cancelled";
    reusedTab: boolean;
    url: string;
  }> {
    this.loadAccountsOnce();
    const safeUrl = normalizeAllowedWebUrl(input.targetUrl);
    const isSameWeReadBook = (rawUrl: string): boolean => {
      if (!rawUrl || !input.encodedBookId) return false;
      try {
        const parsed = new URL(rawUrl);
        if (!/(^|\.)weread\.qq\.com$/i.test(parsed.hostname)) return false;
        const m = /^\/web\/reader\/([^/]+)/i.exec(parsed.pathname);
        if (!m?.[1]) return false;
        const seg = m[1];
        return seg === input.encodedBookId || seg.startsWith(`${input.encodedBookId}k`);
      } catch {
        return false;
      }
    };

    const currentActive = this.getActiveTab();
    const matchingTab =
      (currentActive && isSameWeReadBook(currentActive.view.webContents.getURL() || currentActive.url)
        ? currentActive
        : [...this.tabs.values()].find(
            (t) =>
              t.accountId === this.activeAccountId &&
              !t.view.webContents.isDestroyed() &&
              isSameWeReadBook(t.view.webContents.getURL() || t.url),
          )) ?? null;

    let targetTab = matchingTab;
    let reusedTab = false;

    if (matchingTab) {
      reusedTab = true;
      if (this.activeTabId !== matchingTab.id) {
        this.activateTab(matchingTab.id);
      }
      this.visible = true;
      this.applyViewVisibility();
      this.pushState();
    } else {
      await this.openUrl(safeUrl, { newTab: false });
      targetTab = this.getActiveTab();
    }

    if (!targetTab || targetTab.view.webContents.isDestroyed()) {
      return { mode: "book-only", reusedTab, url: safeUrl };
    }

    const script = buildWeReadHighlightLocateScript({
      quote: input.quote,
      note: input.note,
      chapter: input.chapter,
    });

    try {
      const result = (await targetTab.view.webContents.executeJavaScript(script, true)) as
        | { mode?: string }
        | undefined;
      const mode = result?.mode;
      if (
        mode === "note-panel" ||
        mode === "toc-chapter" ||
        mode === "find" ||
        mode === "book-only" ||
        mode === "cancelled"
      ) {
        return { mode, reusedTab, url: targetTab.view.webContents.getURL() || safeUrl };
      }
    } catch {
      // Fall back to book-only if page navigated away mid-script.
    }
    return { mode: "book-only", reusedTab, url: targetTab.view.webContents.getURL() || safeUrl };
  }

  async navigate(action: "back" | "forward" | "reload" | "stop" | "home" | "weread"): Promise<BrowserStateSnapshot> {
    const active = this.getActiveTab();
    if (!active) {
      return this.openUrl(action === "weread" ? DEFAULT_READING_URL : undefined);
    }
    const wc = active.view.webContents;
    if (action === "back" && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    else if (action === "forward" && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    else if (action === "reload") wc.reload();
    else if (action === "stop") wc.stop();
    else if (action === "home") await wc.loadURL(buildStartPageUrl(this.searchEngineId)).catch(() => undefined);
    else if (action === "weread") await wc.loadURL(DEFAULT_READING_URL).catch(() => undefined);
    this.pushState();
    return this.getState();
  }

  selectTab(tabId: string): BrowserStateSnapshot {
    const tab = this.tabs.get(tabId);
    if (!tab) throw new Error(`标签页不存在: ${tabId}`);
    this.activeAccountId = tab.accountId;
    this.activateTab(tab.id);
    this.pushState();
    return this.getState();
  }

  closeTab(tabId: string): BrowserStateSnapshot {
    const tab = this.tabs.get(tabId);
    if (!tab) return this.getState();
    tab.reveal.dispose();
    if (this.attachedView === tab.view) {
      this.detachCurrentView();
    }
    if (!tab.view.webContents.isDestroyed()) {
      tab.view.webContents.close();
    }
    this.tabs.delete(tabId);

    if (this.activeTabId === tabId) {
      const fallback = [...this.tabs.values()].find((t) => t.accountId === this.activeAccountId)
        ?? [...this.tabs.values()][0]
        ?? null;
      if (fallback) {
        this.activeAccountId = fallback.accountId;
        this.activateTab(fallback.id);
      } else {
        const fresh = this.createTab(this.activeAccountId, buildStartPageUrl(this.searchEngineId));
        this.activateTab(fresh.id);
      }
    }
    this.pushState();
    return this.getState();
  }

  getSearchEngineId(): SearchEngineId {
    this.loadAccountsOnce();
    return this.searchEngineId;
  }

  setSearchEngineId(engineId: string): BrowserStateSnapshot {
    this.loadAccountsOnce();
    const next = getSearchEngine(engineId).id;
    if (next !== this.searchEngineId) {
      this.searchEngineId = next;
      this.savePreferences();
    }
    for (const tab of this.tabs.values()) {
      if (tab.view.webContents.isDestroyed()) continue;
      const currentUrl = tab.view.webContents.getURL() || tab.url;
      if (isStartPageUrl(currentUrl)) {
        void tab.view.webContents
          .executeJavaScript(
            `window.__diandianSetEngine && window.__diandianSetEngine(${JSON.stringify(this.searchEngineId)})`,
            true,
          )
          .catch(() => undefined);
      }
    }
    this.pushState();
    return this.getState();
  }

  async getOmniboxSuggestions(raw: string, engineId?: string): Promise<OmniboxSuggestionItem[]> {
    this.loadAccountsOnce();
    const targetEngine = getSearchEngine(engineId ?? this.searchEngineId).id;
    const ses = session.fromPartition(`persist:reading-browser-${this.activeAccountId}`);
    const remote = await fetchRemoteSearchSuggestions(raw, targetEngine, (url, init) => ses.fetch(url, init));
    return mergeOmniboxSuggestions(raw, targetEngine, remote);
  }

  addAccount(label: string): BrowserStateSnapshot {
    this.loadAccountsOnce();
    const cleaned = label.trim().slice(0, 32);
    if (!cleaned) throw new Error("账号名称不能为空");
    let uniqueLabel = cleaned;
    let suffix = 2;
    while ([...this.accounts.values()].some((a) => a.label === uniqueLabel)) {
      uniqueLabel = `${cleaned} (${suffix++})`;
    }
    const id = `acc-${crypto.randomBytes(4).toString("hex")}`;
    this.accounts.set(id, {
      id,
      label: uniqueLabel,
      createdAt: new Date().toISOString(),
    });
    this.saveAccounts();
    return this.switchAccount(id);
  }

  switchAccount(accountId: string): BrowserStateSnapshot {
    this.loadAccountsOnce();
    if (!this.accounts.has(accountId)) {
      throw new Error(`账号不存在: ${accountId}`);
    }
    this.activeAccountId = accountId;
    const existing = [...this.tabs.values()].find((t) => t.accountId === accountId);
    if (existing) {
      this.activateTab(existing.id);
    } else {
      const created = this.createTab(accountId, DEFAULT_READING_URL);
      this.activateTab(created.id);
    }
    this.pushState();
    return this.getState();
  }

  async readPageContent(options: { maxChars?: number; tabId?: string } = {}): Promise<PageContentSnapshot> {
    const tab = options.tabId ? this.tabs.get(options.tabId) : this.getActiveTab();
    if (!tab || tab.view.webContents.isDestroyed()) {
      throw new Error("当前没有可读取的内置浏览器标签页");
    }
    const maxChars = options.maxChars ?? 14_000;
    const raw = (await tab.view.webContents.executeJavaScript(buildReadPageScript(maxChars), true)) as Omit<
      PageContentSnapshot,
      "tabId" | "accountId" | "extractionMethod"
    > & {
      canvasViewportRatio?: { rx: number; ry: number; rw: number; rh: number } | null;
    };

    let finalText = raw.text;
    let finalLength = raw.textLength;
    let finalTruncated = raw.truncated;
    let extractionMethod: "dom" | "canvas-ocr" = "dom";

    // For Canvas-rendered readers (e.g. WeRead Web Reader), automatically run local on-device Vision OCR
    // on the visible <canvas> snapshot so AI reads the exact text shown on screen without scraping third-party sites.
    if (raw.likelyCanvasReader && raw.selection.length < 20 && process.platform === "darwin") {
      try {
        const shot = await tab.view.webContents.capturePage();
        const size = shot.getSize();
        if (size.width > 0 && size.height > 0) {
          let targetImage = shot;
          const ratio = raw.canvasViewportRatio;
          if (ratio && ratio.rw >= 0.25 && ratio.rh >= 0.25) {
            const cropX = Math.max(0, Math.floor(ratio.rx * size.width));
            const cropY = Math.max(0, Math.floor(ratio.ry * size.height));
            const cropW = Math.min(size.width - cropX, Math.ceil(ratio.rw * size.width));
            const cropH = Math.min(size.height - cropY, Math.ceil(ratio.rh * size.height));
            if (cropW >= 120 && cropH >= 100) {
              targetImage = shot.crop({ x: cropX, y: cropY, width: cropW, height: cropH });
            }
          }

          let ocrText = await recognizeCanvasPngLocally(targetImage.toPNG());
          if (ocrText.length < 40 && targetImage !== shot) {
            ocrText = await recognizeCanvasPngLocally(shot.toPNG());
          }
          if (ocrText.length >= 30) {
            finalLength = ocrText.length;
            finalTruncated = ocrText.length > maxChars;
            finalText = finalTruncated ? ocrText.slice(0, maxChars) : ocrText;
            extractionMethod = "canvas-ocr";
          }
        }
      } catch {
        // Non-fatal: fall back to DOM snapshot
      }
    }

    return {
      tabId: tab.id,
      accountId: tab.accountId,
      title: raw.title,
      url: raw.url,
      selection: raw.selection,
      text: finalText,
      textLength: finalLength,
      truncated: finalTruncated,
      likelyCanvasReader: raw.likelyCanvasReader,
      extractionMethod,
      capturedAt: raw.capturedAt,
    };
  }

  getActiveTabUrl(): string {
    const tab = this.getActiveTab();
    if (!tab) return "";
    return tab.view.webContents.getURL() || tab.url || "";
  }

  /** Capture a lightweight JPEG snapshot of the active WebContentsView for macOS Genie minimize/restore. */
  async captureActivePagePreview(maxWidth = 760): Promise<string | null> {
    const tab = this.getActiveTab();
    if (!tab || tab.view.webContents.isDestroyed()) return null;
    try {
      const shot = await tab.view.webContents.capturePage();
      const size = shot.getSize();
      if (size.width <= 0 || size.height <= 0) return null;
      const resized = size.width > maxWidth ? shot.resize({ width: maxWidth, quality: "good" }) : shot;
      return `data:image/jpeg;base64,${resized.toJPEG(84).toString("base64")}`;
    } catch {
      return null;
    }
  }

  /**
   * Capture a 1:1 native-Retina bottom strip of the active WebContentsView right before yielding
   * the bottom Dock zone, so the webpage continues seamlessly behind the floating glass Dock
   * instead of showing a blank white cutoff bar.
   */
  async captureActiveBottomStrip(stripHeight = 104): Promise<string | null> {
    const tab = this.getActiveTab();
    if (
      !tab ||
      !this.visible ||
      this.suppressed ||
      this.attachedView !== tab.view ||
      tab.view.webContents.isDestroyed()
    ) {
      return null;
    }
    try {
      const bounds = tab.view.getBounds();
      if (bounds.width < 20 || bounds.height < 24) return null;
      const win = this.getWindow();
      const zoom = win && !win.isDestroyed() ? win.webContents.getZoomFactor() : 1;
      const h = Math.max(16, Math.min(bounds.height, Math.round(stripHeight * zoom)));
      const y = Math.max(0, bounds.height - h);
      const shot = await tab.view.webContents.capturePage({
        x: 0,
        y,
        width: bounds.width,
        height: h,
      });
      const size = shot.getSize();
      if (size.width <= 0 || size.height <= 0) return null;
      return `data:image/png;base64,${shot.toPNG().toString("base64")}`;
    } catch {
      return null;
    }
  }

  setPageSettledListener(listener?: (url: string) => void): void {
    this.onPageSettledListener = listener;
  }

  /**
   * Locate an authenticated Z-Library mirror session (`remix_userid` + `remix_userkey`)
   * in the active account partition, automatically following SingleLogin mirror redirects
   * and refusing non-Z-Library sites.
   */
  async findZlibAuthSession(
    preferredUrl?: string,
    options: ZlibAuthSessionOptions = {},
  ): Promise<ZlibAuthSessionSelection> {
    this.loadAccountsOnce();
    const partition = `persist:reading-browser-${this.activeAccountId}`;
    const ses = session.fromPartition(partition);
    const allCookies = await ses.cookies.get({});
    const openTabUrls: string[] = [];
    for (const tab of this.tabs.values()) {
      if (tab.accountId !== this.activeAccountId || tab.view.webContents.isDestroyed()) continue;
      const u = tab.view.webContents.getURL() || tab.url;
      if (u) openTabUrls.push(u);
    }
    return selectZlibAuthSession({
      allCookies,
      activeTabUrl: this.getActiveTabUrl(),
      openTabUrls,
      preferredUrl,
      ...options,
    });
  }

  /**
   * Probe a site through the active account partition, i.e. Chromium's network stack with the
   * same proxy and DNS as the right-hand browser. Node's `fetch` ignores the macOS system proxy
   * and would report mirrors unreachable that the browser can open fine.
   */
  async probeUrlReachable(url: string, timeoutMs: number): Promise<boolean> {
    if (!/^https?:\/\//i.test(url)) return false;
    this.loadAccountsOnce();
    const ses = session.fromPartition(`persist:reading-browser-${this.activeAccountId}`);
    try {
      const res = await ses.fetch(url, {
        method: "GET",
        credentials: "omit",
        signal: AbortSignal.timeout(timeoutMs),
      });
      void res.body?.cancel().catch(() => undefined);
      return res.status > 0 && res.status < 500;
    } catch {
      return false;
    }
  }

  /**
   * Inject parsed cookies into the currently active isolated account partition.
   * Cookie values stay strictly in main process memory.
   */
  async importCookiesIntoActiveAccount(
    cookies: NormalizedCookie[],
  ): Promise<{ accountId: string; imported: number; failed: number; domains: string[] }> {
    this.loadAccountsOnce();
    const partition = `persist:reading-browser-${this.activeAccountId}`;
    const ses = session.fromPartition(partition);

    let imported = 0;
    let failed = 0;
    const touchedDomains = new Set<string>();

    for (const c of cookies) {
      const host = normalizeDomainKey(c.domain);
      if (!host || !c.name) {
        failed++;
        continue;
      }
      try {
        const url = buildElectronCookieUrl(c);
        const isHostCookie = !c.domain.startsWith(".") || c.name.startsWith("__Host-");
        const isSecure = c.secure || c.name.startsWith("__Host-") || c.name.startsWith("__Secure-");
        const safeSameSite =
          c.sameSite === "no_restriction" && !isSecure ? undefined : c.sameSite;
        await ses.cookies.set({
          url,
          name: c.name,
          value: c.value,
          ...(isHostCookie ? {} : { domain: `.${host}` }),
          path: c.name.startsWith("__Host-") ? "/" : c.path || "/",
          secure: isSecure,
          httpOnly: c.httpOnly,
          ...(safeSameSite ? { sameSite: safeSameSite } : {}),
          ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}),
        });
        imported++;
        touchedDomains.add(host);
      } catch {
        failed++;
      }
    }

    // Reload active tab if its host matches any imported domain.
    const activeTab = this.getActiveTab();
    if (activeTab && imported > 0) {
      try {
        const activeHost = normalizeDomainKey(new URL(activeTab.view.webContents.getURL() || activeTab.url).hostname);
        const matches = [...touchedDomains].some(
          (d) => activeHost === d || activeHost.endsWith(`.${d}`) || d.endsWith(`.${activeHost}`),
        );
        if (matches) {
          activeTab.view.webContents.reload();
        }
      } catch {
        // Ignore non-URL start pages.
      }
    }

    return {
      accountId: this.activeAccountId,
      imported,
      failed,
      domains: [...touchedDomains],
    };
  }

  /**
   * Persist refreshed session cookies (e.g. renewed `wr_skey` from `Set-Cookie`)
   * back into the active browser partition without reloading the open tab.
   */
  async persistRefreshedCookies(cookies: NormalizedCookie[]): Promise<void> {
    if (cookies.length === 0) return;
    this.loadAccountsOnce();
    const partition = `persist:reading-browser-${this.activeAccountId}`;
    const ses = session.fromPartition(partition);
    for (const c of cookies) {
      const host = normalizeDomainKey(c.domain);
      if (!host || !c.name) continue;
      try {
        const url = buildElectronCookieUrl(c);
        const isHostCookie = !c.domain.startsWith(".") || c.name.startsWith("__Host-");
        const isSecure = c.secure || c.name.startsWith("__Host-") || c.name.startsWith("__Secure-");
        const safeSameSite =
          c.sameSite === "no_restriction" && !isSecure ? undefined : c.sameSite;
        await ses.cookies.set({
          url,
          name: c.name,
          value: c.value,
          ...(isHostCookie ? {} : { domain: `.${host}` }),
          path: c.name.startsWith("__Host-") ? "/" : c.path || "/",
          secure: isSecure,
          httpOnly: c.httpOnly,
          ...(safeSameSite ? { sameSite: safeSameSite } : {}),
          ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}),
        });
      } catch {
        // Best-effort refresh persistence; ignore malformed individual attributes.
      }
    }
  }

  /**
   * Export cookies strictly in main-process memory for a single target origin
   * (used to bridge right-hand WebContentsView login into local `zlib login --cookies`).
   */
  async exportCookiesForOrigin(originUrl: string): Promise<NormalizedCookie[]> {
    this.loadAccountsOnce();
    const parsed = new URL(originUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("仅支持同步 HTTP/HTTPS 站点的 Cookie");
    }
    const partition = `persist:reading-browser-${this.activeAccountId}`;
    const ses = session.fromPartition(partition);

    const host = normalizeDomainKey(parsed.hostname);
    const all = await ses.cookies.get({});
    const matched = all.filter((c) => {
      const dom = normalizeDomainKey(c.domain ?? "");
      if (!dom) return false;
      return host === dom || host.endsWith(`.${dom}`);
    });

    return matched.map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain ?? host,
      path: c.path ?? "/",
      secure: Boolean(c.secure),
      httpOnly: Boolean(c.httpOnly),
      ...(c.expirationDate ? { expirationDate: c.expirationDate } : {}),
    }));
  }

  dispose(): void {
    if (this.zoomDebounceTimer) {
      clearTimeout(this.zoomDebounceTimer);
      this.zoomDebounceTimer = null;
    }
    this.detachCurrentView();
    for (const tab of this.tabs.values()) {
      if (!tab.view.webContents.isDestroyed()) {
        tab.view.webContents.close();
      }
    }
    this.tabs.clear();
    this.activeTabId = null;
  }

  private getActiveTab(): InternalTab | null {
    if (!this.activeTabId) return null;
    const tab = this.tabs.get(this.activeTabId) ?? null;
    if (!tab || tab.view.webContents.isDestroyed()) return null;
    return tab;
  }

  syncThemeBackground(isDark: boolean): void {
    const bg = isDark ? "#131722" : "#ffffff";
    for (const tab of this.tabs.values()) {
      if (!tab.view.webContents.isDestroyed()) {
        tab.view.setBackgroundColor(bg);
      }
    }
  }

  private createTab(accountId: string, initialUrl: string): InternalTab {
    const partition = `persist:reading-browser-${accountId}`;
    const ses = session.fromPartition(partition);
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    view.setBackgroundColor(nativeTheme.shouldUseDarkColors ? "#131722" : "#ffffff");

    const id = `tab-${++this.tabSeq}`;
    const startPage = isStartPageUrl(initialUrl);
    const record: InternalTab = {
      id,
      accountId,
      view,
      title: startPage ? START_PAGE_TITLE : "加载中…",
      url: initialUrl,
      isLoading: !startPage,
      reveal: new TabRevealGate(startPage, () => this.applyViewVisibility()),
    };
    if (!startPage) record.reveal.defer();

    const wc = view.webContents;
    wc.setWindowOpenHandler(({ url }) => {
      try {
        const safe = normalizeAllowedWebUrl(url);
        const child = this.createTab(accountId, safe);
        this.activateTab(child.id);
        this.pushState();
      } catch {
        // Deny non-HTTP(S) popups.
      }
      return { action: "deny" };
    });

    const sync = () => {
      if (wc.isDestroyed()) return;
      record.url = wc.getURL() || record.url;
      record.title = wc.getTitle() || record.title;
      this.pushState();
    };
    wc.on("did-start-loading", () => {
      record.isLoading = true;
      sync();
    });
    // Readiness signals only count once the *new* document has committed; otherwise the
    // old page's events would briefly re-reveal it (e.g. WeRead flashing before Douban).
    wc.on("dom-ready", () => record.reveal.domReady());
    wc.on("did-fail-load", (_e, errorCode, _desc, _url, isMainFrame) => record.reveal.failed(errorCode, isMainFrame));
    wc.on("did-stop-loading", () => {
      record.isLoading = false;
      record.reveal.stopped(wc.isLoading());
      this.updateZoom(record);
      sync();
      if (!wc.isDestroyed()) {
        const settledUrl = wc.getURL() || record.url;
        if (/^https?:\/\//i.test(settledUrl)) {
          this.onPageSettledListener?.(settledUrl);
        }
      }
    });
    wc.on("did-navigate", (_e, nextUrl) => {
      try {
        const prevOrigin = record.url ? new URL(record.url).origin : "";
        const nextOrigin = nextUrl ? new URL(nextUrl).origin : "";
        if (prevOrigin && nextOrigin && prevOrigin !== nextOrigin) {
          record.faviconUrl = undefined;
        }
      } catch {
        record.faviconUrl = undefined;
      }
      record.url = nextUrl || record.url;
      record.reveal.committed();
      sync();
    });
    wc.on("page-title-updated", (_e, title) => {
      record.title = title;
      sync();
    });
    wc.on("page-favicon-updated", (_e, favicons) => {
      const valid = favicons.find((u) => /^https?:\/\//i.test(u));
      if (valid && valid !== record.faviconUrl) {
        record.faviconUrl = valid;
        sync();
      }
    });
    const tabNonce = crypto.randomBytes(12).toString("hex");
    const onTabFinishedLoad = () => {
      if (wc.isDestroyed()) return;
      const currentUrl = wc.getURL();
      if (isStartPageUrl(currentUrl)) {
        void wc
          .executeJavaScript(
            `window.__diandianInitStartPage && window.__diandianInitStartPage(${JSON.stringify(tabNonce)}, ${JSON.stringify(this.searchEngineId)})`,
            true,
          )
          .catch(() => undefined);
        return;
      }
      if (!/^https?:\/\//i.test(currentUrl)) return;
      void wc.executeJavaScript(buildSelectionToolbarScript(tabNonce), true).catch(() => undefined);
    };

    wc.on("did-finish-load", onTabFinishedLoad);
    wc.on("console-message", (details) => {
      const msg = typeof details?.message === "string" ? details.message : "";
      if (msg.startsWith(START_PAGE_SIGNAL_PREFIX)) {
        if (!isStartPageUrl(wc.getURL() || record.url)) return;
        const rest = msg.slice(START_PAGE_SIGNAL_PREFIX.length);
        const expectedPrefix = `${tabNonce}:`;
        if (!rest.startsWith(expectedPrefix)) return;
        const body = rest.slice(expectedPrefix.length);
        if (body.startsWith("engine:")) {
          const nextId = body.slice("engine:".length).trim();
          this.setSearchEngineId(nextId);
          return;
        }
        if (body.startsWith("open:")) {
          try {
            const target = decodeURIComponent(body.slice("open:".length));
            void this.openUrl(target, { newTab: false }).catch(() => undefined);
          } catch {
            // Ignore malformed encoded URL.
          }
          return;
        }
        if (body.startsWith("suggest:")) {
          const parts = body.slice("suggest:".length).split(":");
          const seq = Number(parts[0]);
          const eng = parts[1] ?? this.searchEngineId;
          const encodedQuery = parts.slice(2).join(":");
          if (!Number.isFinite(seq) || !encodedQuery) return;
          let query = "";
          try {
            query = decodeURIComponent(encodedQuery);
          } catch {
            return;
          }
          void this.getOmniboxSuggestions(query, eng)
            .then((items) => {
              if (wc.isDestroyed() || !isStartPageUrl(wc.getURL() || record.url)) return;
              return wc.executeJavaScript(
                `window.__diandianOnSuggestions && window.__diandianOnSuggestions(${Math.trunc(seq)}, ${JSON.stringify(items)})`,
                true,
              );
            })
            .catch(() => undefined);
          return;
        }
        return;
      }
      if (!msg.startsWith(SELECTION_SIGNAL_PREFIX)) return;
      const rest = msg.slice(SELECTION_SIGNAL_PREFIX.length);
      const expectedPrefix = `${tabNonce}:`;
      if (!rest.startsWith(expectedPrefix)) return;
      const action = rest.slice(expectedPrefix.length) as BrowserSelectionActionKind;
      if (action !== "save" && action !== "ask" && action !== "draft") return;
      void wc
        .executeJavaScript(
          `(() => {
            const txt = String(window.__diandianLastSelection || (window.getSelection ? window.getSelection().toString() : "") || "").trim();
            window.__diandianLastSelection = "";
            return { text: txt.slice(0, 4000), title: document.title || "", url: location.href || "" };
          })()`,
          true,
        )
        .then((res: unknown) => {
          if (!res || typeof res !== "object") return;
          const rec = res as { text?: string; title?: string; url?: string };
          const text = String(rec.text ?? "").trim();
          if (!text) return;
          this.onSelectionAction?.({
            action,
            text,
            title: String(rec.title ?? record.title ?? ""),
            url: String(rec.url ?? record.url ?? ""),
          });
        })
        .catch(() => undefined);
    });

    wc.on("did-navigate", sync);
    wc.on("did-navigate-in-page", sync);

    this.tabs.set(id, record);
    void wc.loadURL(initialUrl).catch(() => undefined);
    return record;
  }

  private activateTab(tabId: string): void {
    const tab = this.tabs.get(tabId);
    if (!tab || tab.view.webContents.isDestroyed()) return;
    const win = this.getWindow();
    if (this.attachedView && this.attachedView !== tab.view) {
      this.detachCurrentView();
    }
    this.activeTabId = tab.id;
    if (win && !win.isDestroyed()) {
      if (this.attachedView !== tab.view) {
        win.contentView.addChildView(tab.view);
        this.attachedView = tab.view;
      }
      this.applyViewGeometry();
      this.applyViewVisibility();
    }
  }

  private detachCurrentView(): void {
    const win = this.getWindow();
    if (win && !win.isDestroyed() && this.attachedView) {
      try {
        win.contentView.removeChildView(this.attachedView);
      } catch {
        // Ignore if already detached.
      }
    }
    this.attachedView = null;
  }

  private applyViewGeometry(deferZoom = false): void {
    const active = this.getActiveTab();
    if (!active || this.bounds.width <= 0 || this.bounds.height <= 0) return;
    active.view.setBounds(this.bounds);
    if (deferZoom) {
      if (this.zoomDebounceTimer) clearTimeout(this.zoomDebounceTimer);
      this.zoomDebounceTimer = setTimeout(() => {
        this.zoomDebounceTimer = null;
        const current = this.getActiveTab();
        if (current) this.updateZoom(current);
      }, 110);
      return;
    }
    this.updateZoom(active);
  }

  private deferTabReveal(tab: InternalTab, nextUrl: string): void {
    tab.reveal.defer();
    tab.isLoading = true;
    tab.url = nextUrl;
    this.applyViewVisibility();
    this.pushState();
  }

  private applyViewVisibility(): void {
    const active = this.getActiveTab();
    if (!active) return;
    const shouldShow =
      this.visible
      && !this.suppressed
      && active.reveal.ready
      && this.bounds.width > 0
      && this.bounds.height > 0;
    active.view.setVisible(shouldShow);
  }

  getZoomPercent(): number {
    return Math.round(this.userZoomScale * 100);
  }

  adjustZoom(action: "in" | "out" | "reset"): number {
    if (action === "reset") {
      this.userZoomScale = 1;
    } else if (action === "in") {
      this.userZoomScale = Math.min(1.5, Math.round((this.userZoomScale + 0.1) * 10) / 10);
    } else {
      this.userZoomScale = Math.max(0.7, Math.round((this.userZoomScale - 0.1) * 10) / 10);
    }
    const active = this.getActiveTab();
    if (active) {
      this.updateZoom(active);
    }
    return this.getZoomPercent();
  }

  private updateZoom(tab: InternalTab): void {
    if (tab.view.webContents.isDestroyed() || this.bounds.width <= 0) return;
    const baseFactor =
      this.bounds.width < DESKTOP_LAYOUT_WIDTH
        ? Math.max(0.68, Math.min(1, this.bounds.width / DESKTOP_LAYOUT_WIDTH))
        : 1;
    const factor = Math.max(0.5, Math.min(2, baseFactor * this.userZoomScale));
    if (Math.abs(tab.view.webContents.getZoomFactor() - factor) < 0.004) return;
    tab.view.webContents.setZoomFactor(factor);
  }

  private accountsFilePath(): string {
    return path.join(this.userDataDir, "browser", "accounts.json");
  }

  private preferencesFilePath(): string {
    return path.join(this.userDataDir, "browser", "preferences.json");
  }

  private loadAccountsOnce(): void {
    if (this.accountsLoaded) return;
    this.accountsLoaded = true;
    try {
      const prefs = JSON.parse(fs.readFileSync(this.preferencesFilePath(), "utf8")) as {
        searchEngineId?: unknown;
      };
      this.searchEngineId = getSearchEngine(
        typeof prefs.searchEngineId === "string" ? prefs.searchEngineId : undefined,
      ).id;
    } catch {
      this.searchEngineId = DEFAULT_SEARCH_ENGINE_ID;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.accountsFilePath(), "utf8")) as {
        accounts?: BrowserAccount[];
      };
      for (const acc of parsed.accounts ?? []) {
        if (acc && typeof acc.id === "string" && acc.id) {
          this.accounts.set(acc.id, acc);
        }
      }
    } catch {
      // Fresh profile.
    }
    if (!this.accounts.has(DEFAULT_ACCOUNT_ID)) {
      this.accounts.set(DEFAULT_ACCOUNT_ID, {
        id: DEFAULT_ACCOUNT_ID,
        label: "默认账号",
        createdAt: new Date().toISOString(),
      });
      this.saveAccounts();
    }
  }

  private saveAccounts(): void {
    writeJsonAtomic(this.accountsFilePath(), {
      version: 1,
      accounts: [...this.accounts.values()],
    });
  }

  private savePreferences(): void {
    writeJsonAtomic(this.preferencesFilePath(), {
      version: 1,
      searchEngineId: this.searchEngineId,
    });
  }

  private pushState(): void {
    this.onStateChanged(this.getState());
  }
}
