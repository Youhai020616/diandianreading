import { app, nativeTheme } from "electron";
import type { DockContextMenuRequest } from "../../src/types/desktop/app";
import { state, ipc, sendToAll } from "../appState";
import { getLocalWeather } from "../services/weatherService";

export function registerAppIpc(): void {
  ipc.handle("app:take-menu-action", () => {
    const action = state.pendingMenuAction;
    state.pendingMenuAction = null;
    return action ? { action } : null;
  });

  ipc.handle("app:info", () => ({
    name: app.getName(),
    version: app.getVersion(),
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
  }));

  ipc.handle("app:set-theme", (win, mode: "light" | "dark") => {
    const clean = mode === "dark" ? "dark" : "light";
    state.currentAppTheme = clean;
    nativeTheme.themeSource = clean;
    if (!win.isDestroyed()) {
      win.setBackgroundColor(clean === "dark" ? "#12161f" : "#ffffff");
    }
    sendToAll("app:theme-changed", { theme: clean });
    state.browserMenuController?.updateData({ theme: clean });
    state.browserService?.syncThemeBackground(clean === "dark");
    return { theme: clean };
  });

  ipc.handle(
    "app:capture-pane",
    async (
      win,
      input: {
        kind: "window" | "browser" | "browser-bottom";
        rect: { x: number; y: number; width: number; height: number };
        toolbarHeight?: number;
      },
    ): Promise<{ dataUrl: string | null; toolbarDataUrl?: string | null }> => {
      if (win.isDestroyed() || !input?.rect) return { dataUrl: null };
      if (input.kind === "browser-bottom") {
        const stripH = Math.max(20, Math.min(260, Math.round(input.rect.height)));
        const dataUrl =
          (await state.browserService?.captureActiveBottomStrip(stripH)) ?? null;
        return { dataUrl };
      }
      const maxWidth = 760;
      const x = Math.max(0, Math.round(input.rect.x));
      const y = Math.max(0, Math.round(input.rect.y));
      const width = Math.max(1, Math.round(input.rect.width));
      const height = Math.max(1, Math.round(input.rect.height));

      const captureWindowRegion = async (region: { x: number; y: number; width: number; height: number }) => {
        try {
          const shot = await win.webContents.capturePage(region);
          const size = shot.getSize();
          if (size.width <= 0 || size.height <= 0) return null;
          const resized = size.width > maxWidth ? shot.resize({ width: maxWidth, quality: "good" }) : shot;
          return `data:image/jpeg;base64,${resized.toJPEG(84).toString("base64")}`;
        } catch {
          return null;
        }
      };

      if (input.kind === "browser") {
        const toolbarH = Math.max(24, Math.min(height, Math.round(input.toolbarHeight ?? 38)));
        const [toolbarDataUrl, pageDataUrl] = await Promise.all([
          captureWindowRegion({ x, y, width, height: toolbarH }),
          state.browserService?.captureActivePagePreview(maxWidth) ?? Promise.resolve(null),
        ]);
        return { dataUrl: pageDataUrl, toolbarDataUrl };
      }

      const dataUrl = await captureWindowRegion({ x, y, width, height });
      return { dataUrl };
    },
  );

  ipc.handle(
    "app:get-local-weather",
    async (_win, input?: { city?: string; forceRefresh?: boolean }) => {
      return getLocalWeather({
        city: typeof input?.city === "string" ? input.city.slice(0, 48) : undefined,
        forceRefresh: Boolean(input?.forceRefresh),
      });
    },
  );

  ipc.handle(
    "app:show-dock-menu",
    async (win, input: DockContextMenuRequest): Promise<{ action: string | null }> => {
      if (
        win.isDestroyed() ||
        !state.browserMenuController ||
        !input ||
        !Array.isArray(input.items) ||
        input.items.length === 0
      ) {
        return { action: null };
      }

      const [contentW = 1280, contentH = 800] = win.getContentSize();
      const anchorCenterX = Number.isFinite(input.anchorCenterX)
        ? Math.max(0, Math.min(contentW, input.anchorCenterX))
        : contentW / 2;
      const anchorTopY = Number.isFinite(input.anchorTopY)
        ? Math.max(0, Math.min(contentH, input.anchorTopY))
        : contentH - 64;

      const cleanItems = input.items.slice(0, 14).map((item) => ({
        id: String(item?.id ?? "").slice(0, 64),
        label: typeof item?.label === "string" ? item.label.slice(0, 80) : undefined,
        sublabel: typeof item?.sublabel === "string" ? item.sublabel.slice(0, 40) : undefined,
        enabled: item?.enabled !== false,
        type:
          item?.type === "separator" || item?.type === "header"
            ? item.type
            : ("normal" as const),
        tone: item?.tone === "danger" ? ("danger" as const) : ("default" as const),
      }));

      state.vinylWindowController?.setMenuOpen(true);
      try {
        const res = await state.browserMenuController.openDockContextMenu(
          win,
          anchorCenterX,
          anchorTopY,
          {
            items: cleanItems,
            theme: state.currentAppTheme,
          },
        );
        if (res.action === "__quit_app__") {
          setImmediate(() => app.quit());
        }
        return res;
      } finally {
        state.vinylWindowController?.setMenuOpen(false);
      }
    },
  );
}
