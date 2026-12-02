import { BrowserWindow, screen } from "electron";
import type { FloatingVinylAction, FloatingVinylStatePayload } from "../../src/types/desktop/music";
import type { TrustedIpcRegistry } from "../security/trustedIpc";
import {
  clampVinylDragPosition,
  computeVinylWindowGeometry,
  extractVinylAnchorFromWindowBounds,
  VINYL_DISC_EDGE_PAD,
  VINYL_DISC_SIZE,
  VINYL_WINDOW_SIZE,
  type VinylAnchorOffset,
} from "./vinylGeometry";

export { VINYL_WINDOW_SIZE, type VinylAnchorOffset };

export interface VinylWindowOptions {
  preloadPath: string;
  getEntryUrl: () => string;
  getParentWindow: () => BrowserWindow | null;
  ipc: TrustedIpcRegistry;
  getSavedAnchor?: () => VinylAnchorOffset | null;
  saveAnchor?: (anchor: VinylAnchorOffset) => void;
  onAction: (action: FloatingVinylAction) => void;
}

interface VinylDragOrigin {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  lastX: number;
  lastY: number;
}

const DEFAULT_ANCHOR: VinylAnchorOffset = {
  offsetRight: 18,
  offsetBottom: 18,
};

const CAPSULE_WIDTH = 352;
const CAPSULE_HEIGHT = 82;
const CAPSULE_EDGE_PAD = 16;
const CAPSULE_TOP_PAD = 16;

function pointInBox(
  px: number,
  py: number,
  x: number,
  y: number,
  w: number,
  h: number,
  pad = 0,
): boolean {
  return px >= x - pad && px <= x + w + pad && py >= y - pad && py <= y + h + pad;
}

/**
 * Fixed-size (392x114) frameless transparent BrowserWindow floating natively above
 * Electron WebContentsView whenever music plays outside the 3D Study Room.
 *
 * Stability guarantees:
 * - Window bounds NEVER change on hover (eliminates macOS AppKit resize race & disc wobble).
 * - Hover & click-through are driven by native `screen.getCursorScreenPoint()` polling (32ms
 *   only while visible), avoiding macOS `{ forward: true }` limitations over WebContentsView
 *   while keeping 100% of the transparent area click-through to the webpage underneath.
 */
export class VinylWindowController {
  private readonly options: VinylWindowOptions;
  private win: BrowserWindow | null = null;
  private readyPromise: Promise<BrowserWindow> | null = null;
  private latestState: FloatingVinylStatePayload | null = null;
  private desiredVisible = false;
  private expandDir: "left" | "right" = "left";
  private hoverExpanded = false;
  private menuOpen = false;
  private ignoreMouse = true;
  private anchor: VinylAnchorOffset;
  private dragOrigin: VinylDragOrigin | null = null;
  private dragTimer: NodeJS.Timeout | null = null;
  private hoverTimer: NodeJS.Timeout | null = null;
  private collapseTimer: NodeJS.Timeout | null = null;

  constructor(options: VinylWindowOptions) {
    this.options = options;
    const saved = options.getSavedAnchor?.();
    this.anchor =
      saved && Number.isFinite(saved.offsetRight) && Number.isFinite(saved.offsetBottom)
        ? {
            offsetRight: Math.max(10, Math.round(saved.offsetRight)),
            offsetBottom: Math.max(10, Math.round(saved.offsetBottom)),
          }
        : { ...DEFAULT_ANCHOR };
  }

  getWindow(): BrowserWindow | null {
    if (!this.win || this.win.isDestroyed()) return null;
    return this.win;
  }

  getLatestState(): FloatingVinylStatePayload | null {
    if (!this.latestState) return null;
    return {
      ...this.latestState,
      expandDir: this.expandDir,
      expanded: this.hoverExpanded,
    };
  }

  private getParentContentBounds(): { x: number; y: number; width: number; height: number } {
    const parent = this.options.getParentWindow();
    if (parent && !parent.isDestroyed()) {
      return parent.getContentBounds();
    }
    return screen.getPrimaryDisplay().workArea;
  }

  private isParentDisplayable(): boolean {
    const parent = this.options.getParentWindow();
    if (!parent || parent.isDestroyed()) return false;
    return parent.isVisible() && !parent.isMinimized();
  }

  private applyPosition(win: BrowserWindow, x: number, y: number): void {
    const cur = win.getBounds();
    if (
      cur.x === x &&
      cur.y === y &&
      cur.width === VINYL_WINDOW_SIZE.width &&
      cur.height === VINYL_WINDOW_SIZE.height
    ) {
      return;
    }
    win.setBounds(
      {
        x,
        y,
        width: VINYL_WINDOW_SIZE.width,
        height: VINYL_WINDOW_SIZE.height,
      },
      false,
    );
    win.setHasShadow(false);
  }

  private applyIgnoreMouse(win: BrowserWindow, ignore: boolean): void {
    if (this.dragOrigin && ignore) return;
    if (this.ignoreMouse === ignore) return;
    this.ignoreMouse = ignore;
    win.setIgnoreMouseEvents(ignore);
  }

  private clearCollapseTimer(): void {
    if (this.collapseTimer) {
      clearTimeout(this.collapseTimer);
      this.collapseTimer = null;
    }
  }

  private stopHoverMonitor(): void {
    this.clearCollapseTimer();
    if (this.hoverTimer) {
      clearInterval(this.hoverTimer);
      this.hoverTimer = null;
    }
  }

  private startHoverMonitor(): void {
    if (this.hoverTimer) return;
    this.hoverTimer = setInterval(() => this.pollHoverCursor(), 32);
  }

  setMenuOpen(open: boolean): void {
    this.menuOpen = open;
    if (open) {
      this.clearCollapseTimer();
    }
  }

  private pollHoverCursor(): void {
    const win = this.getWindow();
    if (!win || !this.desiredVisible || !win.isVisible()) {
      this.stopHoverMonitor();
      return;
    }
    if (this.dragOrigin || this.menuOpen) return;

    // Only react to hover when our app is the active desktop application.
    const appFocused = BrowserWindow.getFocusedWindow() !== null;
    if (!appFocused) {
      if (this.hoverExpanded) {
        this.clearCollapseTimer();
        this.hoverExpanded = false;
        this.applyIgnoreMouse(win, true);
        this.pushStateToWindow(win);
      } else {
        this.applyIgnoreMouse(win, true);
      }
      return;
    }

    const cursor = screen.getCursorScreenPoint();
    const b = win.getBounds();
    const discX =
      this.expandDir === "left"
        ? b.x + b.width - VINYL_DISC_EDGE_PAD - VINYL_DISC_SIZE
        : b.x + VINYL_DISC_EDGE_PAD;
    const discY = b.y + VINYL_DISC_EDGE_PAD;

    const overDisc = pointInBox(cursor.x, cursor.y, discX, discY, VINYL_DISC_SIZE, VINYL_DISC_SIZE, 8);

    const capX =
      this.expandDir === "left"
        ? b.x + b.width - CAPSULE_EDGE_PAD - CAPSULE_WIDTH
        : b.x + CAPSULE_EDGE_PAD;
    const capY = b.y + CAPSULE_TOP_PAD;
    const overCapsule =
      this.hoverExpanded && pointInBox(cursor.x, cursor.y, capX, capY, CAPSULE_WIDTH, CAPSULE_HEIGHT, 6);

    if (overDisc || overCapsule) {
      this.clearCollapseTimer();
      this.applyIgnoreMouse(win, false);
      if (!this.hoverExpanded) {
        this.hoverExpanded = true;
        this.pushStateToWindow(win);
      }
      return;
    }

    if (this.hoverExpanded) {
      if (!this.collapseTimer) {
        this.collapseTimer = setTimeout(() => {
          this.collapseTimer = null;
          const target = this.getWindow();
          if (!target || this.dragOrigin) return;
          this.hoverExpanded = false;
          this.applyIgnoreMouse(target, true);
          this.pushStateToWindow(target);
        }, 220);
      }
    } else {
      this.applyIgnoreMouse(win, true);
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
      const vinylUrl = `${entryUrl.replace(/#.*$/, "")}#mini-vinyl`;
      const parent = this.options.getParentWindow() ?? undefined;
      const geo = computeVinylWindowGeometry(this.getParentContentBounds(), this.anchor);
      this.expandDir = geo.expandDir;

      const win = new BrowserWindow({
        width: geo.width,
        height: geo.height,
        x: geo.x,
        y: geo.y,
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
        if (!parent) {
          win.setAlwaysOnTop(true, "floating");
        }
      } else if (!parent) {
        win.setAlwaysOnTop(true);
      }

      this.ignoreMouse = true;
      win.setIgnoreMouseEvents(true);

      this.win = win;
      this.options.ipc.registerWindow(win, entryUrl);
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

      win.on("closed", () => {
        this.stopDragTimer();
        this.stopHoverMonitor();
        this.dragOrigin = null;
        this.hoverExpanded = false;
        if (this.win === win) {
          this.win = null;
          this.readyPromise = null;
        }
      });

      await win.loadURL(vinylUrl);
      if (!win.isDestroyed()) {
        win.setHasShadow(false);
      }
      return win;
    })();

    return this.readyPromise;
  }

  private pushStateToWindow(win: BrowserWindow): void {
    if (win.isDestroyed() || win.webContents.isDestroyed() || !this.latestState) return;
    win.webContents.send("music:floating-state", {
      ...this.latestState,
      expandDir: this.expandDir,
      expanded: this.hoverExpanded,
    });
  }

  async syncState(payload: FloatingVinylStatePayload): Promise<{ visible: boolean }> {
    this.latestState = payload;
    this.desiredVisible = payload.visible;

    if (!payload.visible || !this.isParentDisplayable()) {
      this.stopDragTimer();
      this.stopHoverMonitor();
      this.dragOrigin = null;
      this.hoverExpanded = false;
      const existing = this.getWindow();
      if (existing) {
        this.applyIgnoreMouse(existing, true);
        this.pushStateToWindow(existing);
        if (existing.isVisible()) {
          existing.hide();
        }
      }
      return { visible: false };
    }

    const win = await this.ensureWindow();
    if (win.isDestroyed() || !this.desiredVisible || !this.isParentDisplayable()) {
      this.stopHoverMonitor();
      if (!win.isDestroyed() && win.isVisible()) {
        win.hide();
      }
      return { visible: false };
    }

    const wasVisible = win.isVisible();
    if (!wasVisible && !this.dragOrigin) {
      const geo = computeVinylWindowGeometry(this.getParentContentBounds(), this.anchor);
      this.expandDir = geo.expandDir;
      this.hoverExpanded = false;
      this.applyPosition(win, geo.x, geo.y);
      this.applyIgnoreMouse(win, true);
    }

    this.pushStateToWindow(win);

    if (!wasVisible) {
      win.setHasShadow(false);
      win.showInactive();
    }
    this.startHoverMonitor();
    return { visible: true };
  }

  handleAction(action: FloatingVinylAction): { ok: boolean } {
    if (action.kind === "open-turntable") {
      this.hoverExpanded = false;
      this.stopHoverMonitor();
      const parent = this.options.getParentWindow();
      if (parent && !parent.isDestroyed()) {
        if (parent.isMinimized()) parent.restore();
        parent.show();
        parent.focus();
      }
    }
    if (action.kind === "dock" || action.kind === "quit") {
      this.hoverExpanded = false;
      this.stopHoverMonitor();
      const win = this.getWindow();
      if (win) {
        this.applyIgnoreMouse(win, true);
        if (win.isVisible()) {
          win.hide();
        }
      }
    }
    this.options.onAction(action);
    return { ok: true };
  }

  syncWithMainWindow(): void {
    if (this.dragOrigin) return;
    const win = this.getWindow();
    if (!win) {
      if (this.desiredVisible && this.isParentDisplayable() && this.latestState) {
        void this.syncState(this.latestState);
      }
      return;
    }
    if (!this.desiredVisible || !this.isParentDisplayable()) {
      this.stopHoverMonitor();
      this.hoverExpanded = false;
      if (win.isVisible()) {
        this.applyIgnoreMouse(win, true);
        win.hide();
      }
      return;
    }
    const geo = computeVinylWindowGeometry(this.getParentContentBounds(), this.anchor);
    const dirChanged = geo.expandDir !== this.expandDir;
    this.expandDir = geo.expandDir;
    this.applyPosition(win, geo.x, geo.y);
    if (dirChanged) {
      this.pushStateToWindow(win);
    }
    if (!win.isVisible()) {
      this.applyIgnoreMouse(win, true);
      win.setHasShadow(false);
      win.showInactive();
    }
    this.startHoverMonitor();
  }

  private stopDragTimer(): void {
    if (this.dragTimer) {
      clearInterval(this.dragTimer);
      this.dragTimer = null;
    }
  }

  private syncDragToCursor(): void {
    const win = this.getWindow();
    const origin = this.dragOrigin;
    if (!win || !origin) {
      this.stopDragTimer();
      return;
    }
    const cursor = screen.getCursorScreenPoint();
    const cb = this.getParentContentBounds();
    const clamped = clampVinylDragPosition(
      cb,
      this.expandDir,
      cursor.x - origin.offsetX,
      cursor.y - origin.offsetY,
    );
    if (clamped.x === origin.lastX && clamped.y === origin.lastY) return;
    origin.lastX = clamped.x;
    origin.lastY = clamped.y;
    win.setBounds({ x: clamped.x, y: clamped.y, width: origin.width, height: origin.height }, false);
    win.setHasShadow(false);
  }

  startDrag(): void {
    const win = this.getWindow();
    if (!win) return;
    this.stopDragTimer();
    this.clearCollapseTimer();
    this.hoverExpanded = false;
    this.applyIgnoreMouse(win, false);
    this.pushStateToWindow(win);
    const b = win.getBounds();
    const cursor = screen.getCursorScreenPoint();
    this.dragOrigin = {
      offsetX: cursor.x - b.x,
      offsetY: cursor.y - b.y,
      width: b.width,
      height: b.height,
      lastX: b.x,
      lastY: b.y,
    };
    this.dragTimer = setInterval(() => this.syncDragToCursor(), 16);
  }

  dragMove(): void {
    this.syncDragToCursor();
  }

  endDrag(): void {
    this.stopDragTimer();
    this.dragOrigin = null;
    const win = this.getWindow();
    if (!win) return;
    const b = win.getBounds();
    const cb = this.getParentContentBounds();
    this.anchor = extractVinylAnchorFromWindowBounds(cb, b, this.expandDir);
    this.options.saveAnchor?.(this.anchor);
    const geo = computeVinylWindowGeometry(cb, this.anchor);
    this.expandDir = geo.expandDir;
    this.applyPosition(win, geo.x, geo.y);
    this.pushStateToWindow(win);
  }

  dispose(): void {
    this.stopDragTimer();
    this.stopHoverMonitor();
    this.dragOrigin = null;
    this.desiredVisible = false;
    this.hoverExpanded = false;
    const target = this.win;
    this.win = null;
    this.readyPromise = null;
    if (target && !target.isDestroyed()) {
      target.destroy();
    }
  }
}
