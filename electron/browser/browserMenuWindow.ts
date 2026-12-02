import { BrowserWindow, screen } from "electron";
import type { DockContextMenuItem } from "../../src/types/desktop/app";
import type { TrustedIpcRegistry } from "../security/trustedIpc";
import type { OmniboxSuggestionItem } from "./searchEngines";

export type BrowserMenuMode = "more" | "search-engine" | "omnibox-suggest" | "dock-context";

export type BrowserMenuPayload =
  | {
      mode: "more";
      openSeq: number;
      url: string;
      zoomPercent: number;
      theme: "light" | "dark";
    }
  | {
      mode: "search-engine";
      openSeq: number;
      currentEngineId: string;
      theme: "light" | "dark";
    }
  | {
      mode: "omnibox-suggest";
      openSeq: number;
      query: string;
      items: OmniboxSuggestionItem[];
      activeIndex: number;
      theme: "light" | "dark";
    }
  | {
      mode: "dock-context";
      openSeq: number;
      dockItems: DockContextMenuItem[];
      caretOffsetX: number;
      theme: "light" | "dark";
    };

export interface BrowserMenuWindowOptions {
  preloadPath: string;
  getEntryUrl: () => string;
  getParentWindow: () => BrowserWindow | null;
  ipc: TrustedIpcRegistry;
  onAction: (action: {
    kind: "import-cookie" | "open-settings" | "notified" | "suggestion-picked";
    message?: string;
  }) => void;
}

const MORE_MENU_WIDTH = 284;
const MORE_MENU_HEIGHT = 262;
const ENGINE_MENU_WIDTH = 236;
const ENGINE_MENU_HEIGHT = 362;
const DOCK_MENU_CARD_WIDTH = 212;
const STAGE_PAD_X = 10;
const DOCK_STAGE_PAD_X = 24;
const DOCK_MENU_WIDTH = DOCK_MENU_CARD_WIDTH + DOCK_STAGE_PAD_X * 2;
const TOGGLE_DEBOUNCE_MS = 180;

/**
 * Lightweight frameless transparent BrowserWindow that paints our custom
 * design-system React popovers (overflow menu, search-engine picker, and
 * non-focus-stealing omnibox suggestions) cleanly ABOVE native WebContentsView
 * with zero flicker or webpage blanking.
 */
export class BrowserMenuWindowController {
  private readonly options: BrowserMenuWindowOptions;
  private win: BrowserWindow | null = null;
  private readyPromise: Promise<BrowserWindow> | null = null;
  private latestPayload: BrowserMenuPayload | null = null;
  private openSeq = 0;
  private activeMode: BrowserMenuMode | null = null;
  private lastHiddenMode: BrowserMenuMode | null = null;
  private lastHiddenAt = 0;
  private pendingEngineResolver: ((result: { selectedId: string | null }) => void) | null = null;
  private pendingDockResolver: ((result: { action: string | null }) => void) | null = null;
  private parentBlurAttached = false;

  constructor(options: BrowserMenuWindowOptions) {
    this.options = options;
  }

  private settlePendingEngine(selectedId: string | null): void {
    const resolver = this.pendingEngineResolver;
    this.pendingEngineResolver = null;
    if (resolver) {
      resolver({ selectedId });
    }
  }

  private settlePendingDock(action: string | null): void {
    const resolver = this.pendingDockResolver;
    this.pendingDockResolver = null;
    if (resolver) {
      resolver({ action });
    }
  }

  private async ensureWindow(): Promise<BrowserWindow> {
    if (this.win && !this.win.isDestroyed()) {
      return this.win;
    }
    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = (async () => {
      const entryUrl = this.options.getEntryUrl();
      const menuUrl = `${entryUrl.replace(/#.*$/, "")}#browser-menu`;
      const parent = this.options.getParentWindow() ?? undefined;

      const win = new BrowserWindow({
        width: MORE_MENU_WIDTH,
        height: MORE_MENU_HEIGHT,
        show: false,
        frame: false,
        transparent: true,
        backgroundColor: "#00000000",
        hasShadow: false,
        resizable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        parent,
        webPreferences: {
          preload: this.options.preloadPath,
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });

      if (process.platform === "darwin") {
        win.setHasShadow(false);
        win.setAlwaysOnTop(true, "pop-up-menu");
      } else {
        win.setAlwaysOnTop(true);
      }

      this.win = win;
      this.options.ipc.registerWindow(win, entryUrl);
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

      win.on("blur", () => {
        if (!win.isDestroyed() && win.isVisible() && this.activeMode !== "omnibox-suggest") {
          this.lastHiddenMode = this.activeMode;
          this.lastHiddenAt = Date.now();
          this.activeMode = null;
          this.settlePendingEngine(null);
          this.settlePendingDock(null);
          win.hide();
        }
      });

      if (parent && !parent.isDestroyed() && !this.parentBlurAttached) {
        this.parentBlurAttached = true;
        parent.on("blur", () => {
          if (this.activeMode !== "omnibox-suggest") return;
          setTimeout(() => {
            if (this.activeMode !== "omnibox-suggest") return;
            if (!this.win || this.win.isDestroyed() || !this.win.isVisible()) return;
            const focused = BrowserWindow.getFocusedWindow();
            if (focused !== parent && focused !== this.win) {
              this.activeMode = null;
              this.win.hide();
            }
          }, 150);
        });
      }

      win.on("closed", () => {
        this.activeMode = null;
        this.settlePendingEngine(null);
        this.settlePendingDock(null);
        if (this.win === win) {
          this.win = null;
          this.readyPromise = null;
        }
      });

      await win.loadURL(menuUrl);
      return win;
    })();

    return this.readyPromise;
  }

  private positionAndShow(
    win: BrowserWindow,
    anchorX: number,
    anchorBottomY: number,
    width: number,
    height: number,
    align: "left" | "right",
    payload: BrowserMenuPayload,
    focusWindow: boolean,
  ): void {
    const parent = this.options.getParentWindow();
    const contentBounds =
      parent && !parent.isDestroyed() ? parent.getContentBounds() : { x: 0, y: 0, width: 1200, height: 800 };
    const zoom = parent && !parent.isDestroyed() ? parent.webContents.getZoomFactor() : 1;

    const screenAnchorX = contentBounds.x + Math.round(anchorX * zoom);
    const screenAnchorBottom = contentBounds.y + Math.round(anchorBottomY * zoom);

    const display = screen.getDisplayNearestPoint({ x: screenAnchorX, y: screenAnchorBottom });
    const wa = display.workArea;

    const rawX = align === "right" ? screenAnchorX - width + STAGE_PAD_X : screenAnchorX - STAGE_PAD_X;
    const rawY = screenAnchorBottom;
    const clampedX = Math.max(wa.x + 6, Math.min(wa.x + wa.width - width - 6, rawX));
    const clampedY = Math.max(wa.y + 6, Math.min(wa.y + wa.height - height - 6, rawY));

    this.latestPayload = payload;
    this.activeMode = payload.mode;
    win.webContents.send("browser-menu:data", payload);

    const nextBounds = {
      x: Math.round(clampedX),
      y: Math.round(clampedY),
      width: Math.round(width),
      height: Math.round(height),
    };
    const cur = win.getBounds();
    if (
      cur.x !== nextBounds.x ||
      cur.y !== nextBounds.y ||
      cur.width !== nextBounds.width ||
      cur.height !== nextBounds.height
    ) {
      win.setResizable(true);
      win.setBounds(nextBounds, false);
      win.setResizable(false);
    }
    win.setHasShadow(false);
    if (focusWindow) {
      win.show();
      win.focus();
    } else if (!win.isVisible()) {
      win.showInactive();
    }
  }

  async openAt(
    anchorRightX: number,
    anchorBottomY: number,
    payload: { url: string; zoomPercent: number; theme: "light" | "dark" },
  ): Promise<void> {
    if (this.lastHiddenMode === "more" && Date.now() - this.lastHiddenAt < TOGGLE_DEBOUNCE_MS) {
      this.lastHiddenMode = null;
      return;
    }

    const win = await this.ensureWindow();
    if (win.isDestroyed()) return;

    this.settlePendingEngine(null);

    if (win.isVisible() && this.activeMode === "more") {
      this.activeMode = null;
      win.hide();
      return;
    }

    const nextPayload: BrowserMenuPayload = {
      mode: "more",
      openSeq: ++this.openSeq,
      ...payload,
    };
    this.positionAndShow(
      win,
      anchorRightX,
      anchorBottomY,
      MORE_MENU_WIDTH,
      MORE_MENU_HEIGHT,
      "right",
      nextPayload,
      true,
    );
  }

  async openSearchEnginePicker(
    anchorLeftX: number,
    anchorBottomY: number,
    payload: { currentEngineId: string; theme: "light" | "dark" },
  ): Promise<{ selectedId: string | null }> {
    if (this.lastHiddenMode === "search-engine" && Date.now() - this.lastHiddenAt < TOGGLE_DEBOUNCE_MS) {
      this.lastHiddenMode = null;
      return { selectedId: null };
    }

    const win = await this.ensureWindow();
    if (win.isDestroyed()) return { selectedId: null };

    this.settlePendingEngine(null);

    if (win.isVisible() && this.activeMode === "search-engine") {
      this.activeMode = null;
      win.hide();
      return { selectedId: null };
    }

    return new Promise<{ selectedId: string | null }>((resolve) => {
      this.pendingEngineResolver = resolve;
      const nextPayload: BrowserMenuPayload = {
        mode: "search-engine",
        openSeq: ++this.openSeq,
        ...payload,
      };
      this.positionAndShow(
        win,
        anchorLeftX,
        anchorBottomY,
        ENGINE_MENU_WIDTH,
        ENGINE_MENU_HEIGHT,
        "left",
        nextPayload,
        true,
      );
    });
  }

  async showOmniboxSuggestions(
    anchorLeftX: number,
    anchorBottomY: number,
    anchorWidth: number,
    payload: {
      query: string;
      items: OmniboxSuggestionItem[];
      activeIndex: number;
      theme: "light" | "dark";
    },
  ): Promise<void> {
    if (!payload.items.length) {
      this.hideOmniboxSuggestions();
      return;
    }

    const win = await this.ensureWindow();
    if (win.isDestroyed()) return;

    // Do not interrupt an actively open search-engine or overflow menu.
    if (win.isVisible() && this.activeMode && this.activeMode !== "omnibox-suggest") {
      return;
    }

    const isFreshOpen = !win.isVisible() || this.activeMode !== "omnibox-suggest";
    const openSeq = isFreshOpen ? ++this.openSeq : this.openSeq;
    const width = Math.max(280, Math.min(560, Math.round(anchorWidth) + STAGE_PAD_X * 2));
    const itemCount = Math.min(8, payload.items.length);
    const height = Math.min(368, itemCount * 38 + 34);

    const nextPayload: BrowserMenuPayload = {
      mode: "omnibox-suggest",
      openSeq,
      query: payload.query,
      items: payload.items.slice(0, 8),
      activeIndex: payload.activeIndex,
      theme: payload.theme,
    };
    this.positionAndShow(win, anchorLeftX, anchorBottomY, width, height, "left", nextPayload, false);
  }

  hideOmniboxSuggestions(): void {
    if (this.activeMode !== "omnibox-suggest") return;
    this.activeMode = null;
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide();
    }
  }

  async openDockContextMenu(
    callerWin: BrowserWindow,
    anchorCenterX: number,
    anchorTopY: number,
    payload: { items: DockContextMenuItem[]; theme: "light" | "dark" },
  ): Promise<{ action: string | null }> {
    const cleanItems = payload.items.slice(0, 14);
    if (cleanItems.length === 0) return { action: null };

    const win = await this.ensureWindow();
    if (win.isDestroyed()) return { action: null };

    this.settlePendingEngine(null);
    this.settlePendingDock(null);

    // Compute tight card height + generous invisible shadow clearance + curved downward macOS Dock beak
    let bodyHeight = 12; // 6px top + 6px bottom card padding
    for (const item of cleanItems) {
      if (item.type === "separator") bodyHeight += 9;
      else if (item.type === "header") bodyHeight += 26;
      else bodyHeight += 31;
    }
    const topPad = 20;
    const bottomCaretAndShadowPad = 30;
    const totalHeight = Math.min(480, bodyHeight + topPad + bottomCaretAndShadowPad);
    const totalWidth = DOCK_MENU_WIDTH;

    const cb = !callerWin.isDestroyed()
      ? callerWin.getContentBounds()
      : screen.getPrimaryDisplay().workArea;
    const zoom = !callerWin.isDestroyed() ? callerWin.webContents.getZoomFactor() : 1;

    const screenCenterX = cb.x + Math.round(anchorCenterX * zoom);
    const screenAnchorTopY = cb.y + Math.round(anchorTopY * zoom);

    const display = screen.getDisplayNearestPoint({ x: screenCenterX, y: screenAnchorTopY });
    const wa = display.workArea;

    const rawX = screenCenterX - Math.round(totalWidth / 2);
    // Beak tip sits at (totalHeight - 20) from top of window, hovering cleanly above anchorTopY
    const rawY = screenAnchorTopY - (totalHeight - 20);

    const clampedX = Math.max(wa.x + 6, Math.min(wa.x + wa.width - totalWidth - 6, rawX));
    const clampedY = Math.max(wa.y + 6, Math.min(wa.y + wa.height - totalHeight - 6, rawY));
    const caretOffsetX = Math.max(
      24,
      Math.min(DOCK_MENU_CARD_WIDTH - 24, Math.round(screenCenterX - (clampedX + DOCK_STAGE_PAD_X))),
    );

    return new Promise<{ action: string | null }>((resolve) => {
      this.pendingDockResolver = resolve;
      const nextPayload: BrowserMenuPayload = {
        mode: "dock-context",
        openSeq: ++this.openSeq,
        dockItems: cleanItems,
        caretOffsetX,
        theme: payload.theme,
      };
      this.latestPayload = nextPayload;
      this.activeMode = "dock-context";
      win.webContents.send("browser-menu:data", nextPayload);

      const nextBounds = {
        x: Math.round(clampedX),
        y: Math.round(clampedY),
        width: Math.round(totalWidth),
        height: Math.round(totalHeight),
      };
      const cur = win.getBounds();
      if (
        cur.x !== nextBounds.x ||
        cur.y !== nextBounds.y ||
        cur.width !== nextBounds.width ||
        cur.height !== nextBounds.height
      ) {
        win.setResizable(true);
        win.setBounds(nextBounds, false);
        win.setResizable(false);
      }
      win.setHasShadow(false);
      win.show();
      win.focus();
    });
  }

  completeDockAction(actionId: string): void {
    const cleanId = typeof actionId === "string" ? actionId.trim().slice(0, 64) : "";
    this.activeMode = null;
    this.lastHiddenMode = null;
    this.settlePendingDock(cleanId || null);
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide();
    }
  }

  completeSearchEngineSelection(engineId: string): void {
    const cleanId = typeof engineId === "string" ? engineId.trim().slice(0, 32) : "";
    this.activeMode = null;
    this.lastHiddenMode = null;
    this.settlePendingEngine(cleanId || null);
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide();
    }
  }

  getLatestData(): BrowserMenuPayload | null {
    return this.latestPayload;
  }

  updateData(payload: { theme?: "light" | "dark"; url?: string; zoomPercent?: number }): void {
    if (this.latestPayload) {
      this.latestPayload = {
        ...this.latestPayload,
        ...(payload.theme ? { theme: payload.theme } : {}),
      } as BrowserMenuPayload;
    }
    if (this.win && !this.win.isDestroyed()) {
      this.win.webContents.send("browser-menu:data", payload);
    }
  }

  hide(): void {
    this.activeMode = null;
    this.lastHiddenMode = null;
    this.settlePendingEngine(null);
    this.settlePendingDock(null);
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.win.hide();
    }
  }

  dispatchToMain(action: {
    kind: "import-cookie" | "open-settings" | "notified" | "suggestion-picked";
    message?: string;
  }): void {
    this.options.onAction(action);
  }

  dispose(): void {
    this.activeMode = null;
    this.settlePendingEngine(null);
    this.settlePendingDock(null);
    const target = this.win;
    this.win = null;
    this.readyPromise = null;
    if (target && !target.isDestroyed()) {
      target.destroy();
    }
  }
}
