import React, { useState } from "react";
import { isStartPageTabUrl, TAB_LABELS, type StudioTab } from "../app/workspace";
import {
  PANE_LABELS,
  type ModulePaneId,
  type PaneOpenState,
} from "../app/workspaceLayout";
import brandLogoUrl from "../assets/brand/logo-small.svg";
import { SiteBrandIcon } from "./Icons";

interface WorkspaceDockProps {
  visible: boolean;
  railOpen: boolean;
  paneOrder: readonly ModulePaneId[];
  paneOpen: PaneOpenState;
  activeTab: StudioTab;
  readingLocalBook: boolean;
  browserTitle?: string;
  browserUrl?: string;
  browserFavicon?: string;
  aiRunning: boolean;
  registerDockItemRef?: (id: ModulePaneId, el: HTMLButtonElement | null) => void;
  onHotzoneEnter(): void;
  onDockMouseEnter(): void;
  onDockMouseLeave(): void;
  onDockDragStateChange(dragging: boolean): void;
  onToggleRail(): void;
  onTogglePane(id: ModulePaneId): void;
  onReorderPane(draggedId: ModulePaneId, targetId: ModulePaneId, placement: "before" | "after"): void;
}

/** Refined two-tone macOS sidebar glyph inside a porcelain glass squircle. */
const DockSidebarGlyph: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="3" y="4.2" width="18" height="15.6" rx="3.4" fill="currentColor" fillOpacity="0.08" stroke="currentColor" strokeWidth="1.6" />
    <path d="M3.8 7.6C3.8 5.95 5.15 4.8 6.8 4.8H9.2V19.2H6.8C5.15 19.2 3.8 18.05 3.8 16.4V7.6Z" fill="currentColor" fillOpacity="0.22" />
    <path d="M9.4 4.5V19.5" stroke="currentColor" strokeWidth="1.5" />
    <path d="M5.6 8.5H7.5M5.6 11.4H7.5M5.6 14.3H7" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
  </svg>
);

/** Refined Apple Books-inspired layered open-book glyph for the Workspace module. */
const DockWorkspaceGlyph: React.FC = () => (
  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M4 6.4C4 5.2 5 4.4 6.2 4.6C8.3 4.9 10.4 5.6 12 6.8C13.6 5.6 15.7 4.9 17.8 4.6C19 4.4 20 5.2 20 6.4V17.4C20 18.3 19.3 19 18.4 19.1C16.1 19.3 13.8 20 12 21C10.2 20 7.9 19.3 5.6 19.1C4.7 19 4 18.3 4 17.4V6.4Z"
      fill="#3b76f6"
      fillOpacity="0.16"
      stroke="#2563eb"
      strokeWidth="1.65"
      strokeLinejoin="round"
    />
    <path d="M12 6.9V20.6" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M15.4 5.1V11.2L17 9.9L18.6 11.2V4.7" fill="#3b76f6" />
    <path d="M6.8 9.2H9.6M6.8 12.2H9.6" stroke="#2563eb" strokeWidth="1.4" strokeLinecap="round" opacity="0.65" />
  </svg>
);

/** Refined Safari-inspired compass glyph shown when no specific website is active in BrowserPane. */
const DockBrowserFallbackGlyph: React.FC = () => (
  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" fill="#10b981" fillOpacity="0.14" stroke="#0d9468" strokeWidth="1.6" />
    <path d="M15.4 8.6L13.5 13.5L8.6 15.4L10.5 10.5L15.4 8.6Z" fill="#0d9468" fillOpacity="0.24" stroke="#0d9468" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M15.4 8.6L13.5 13.5L10.5 10.5L15.4 8.6Z" fill="#0d9468" />
  </svg>
);

/**
 * Auto-hide floating macOS Porcelain Glass Dock:
 * hidden by default (zero permanent bottom bar), rises smoothly when the cursor moves to the bottom edge.
 * Click icons to minimize/restore with real-pixel Genie warp; drag icons left/right to reorder live panes.
 */
export const WorkspaceDock: React.FC<WorkspaceDockProps> = ({
  visible,
  railOpen,
  paneOrder,
  paneOpen,
  activeTab,
  readingLocalBook,
  browserTitle,
  browserUrl,
  browserFavicon,
  aiRunning,
  registerDockItemRef,
  onHotzoneEnter,
  onDockMouseEnter,
  onDockMouseLeave,
  onDockDragStateChange,
  onToggleRail,
  onTogglePane,
  onReorderPane,
}) => {
  const [dockDragId, setDockDragId] = useState<ModulePaneId | null>(null);
  const [dockHover, setDockHover] = useState<{ id: ModulePaneId; placement: "before" | "after" } | null>(null);

  const visibleCount = Number(paneOpen.workspace) + Number(paneOpen.browser) + Number(paneOpen.ai);
  const hasMinimized = !paneOpen.workspace || !paneOpen.browser || !paneOpen.ai || !railOpen;
  const hasRealBrowserSite = Boolean(browserUrl && !isStartPageTabUrl(browserUrl));

  const paneShortLabel = (id: ModulePaneId): string => {
    if (id === "workspace") return readingLocalBook ? "本地阅读" : `工作台 · ${TAB_LABELS[activeTab]}`;
    if (id === "browser" && browserTitle) {
      const compact = browserTitle.length > 14 ? `${browserTitle.slice(0, 13)}…` : browserTitle;
      return `阅读窗 · ${compact}`;
    }
    return PANE_LABELS[id];
  };

  const paneShortcut = (id: ModulePaneId): string => {
    if (id === "workspace") return "⌘⇧B";
    if (id === "browser") return "⌘\\";
    return "⌘L";
  };

  const paneAriaLabel = (id: ModulePaneId, isOpen: boolean): string => {
    const stateText = isOpen ? "点击收起" : "已收起，点击恢复";
    return `${paneShortLabel(id)}（${paneShortcut(id)}）· ${stateText} · 左右拖动换位`;
  };

  return (
    <>
      {/* Subtle bottom edge hotzone to summon the floating macOS Dock on mouse hover */}
      <div
        className={`dock-hotzone ${visible ? "is-hidden" : ""} ${hasMinimized ? "has-minimized" : ""}`}
        onMouseEnter={onHotzoneEnter}
        onClick={onHotzoneEnter}
        aria-hidden="true"
      >
        <span className="dock-grabber-pill" />
      </div>

      {/* Floating macOS Porcelain Glass Dock Pill */}
      <div
        className={`workspace-dock-float ${visible ? "is-visible" : ""}`}
        onMouseEnter={onDockMouseEnter}
        onMouseLeave={onDockMouseLeave}
      >
        <nav className="macos-dock-tray" aria-label="窗口快捷栏">
          <button
            type="button"
            className={`macos-dock-rail-btn ${railOpen ? "is-open" : "is-minimized"}`}
            onClick={onToggleRail}
            aria-label={railOpen ? "收起左侧导航栏（⌘B）" : "展开左侧导航栏（⌘B）"}
            aria-pressed={railOpen}
          >
            <span className="macos-dock-tooltip" role="tooltip">
              {railOpen ? "收起侧栏" : "展开侧栏"} · ⌘B
            </span>
            <span className="macos-dock-tile kind-rail" aria-hidden="true">
              <DockSidebarGlyph />
            </span>
            <span className={`macos-dock-dot ${railOpen ? "active" : ""}`} aria-hidden="true" />
          </button>

          <span className="macos-dock-divider" aria-hidden="true" />

          {paneOrder.map((id) => {
            const isOpen = readingLocalBook ? (id === "ai" ? paneOpen.ai : id === "workspace") : paneOpen[id];
            const isDropBefore = dockHover?.id === id && dockHover.placement === "before" && dockDragId !== id;
            const isDropAfter = dockHover?.id === id && dockHover.placement === "after" && dockDragId !== id;

            return (
              <button
                key={id}
                ref={(el) => registerDockItemRef?.(id, el)}
                type="button"
                draggable
                className={[
                  "macos-dock-item",
                  `kind-${id}`,
                  isOpen ? "is-open" : "is-minimized",
                  dockDragId === id ? "is-dragging" : "",
                  isDropBefore ? "drop-before" : "",
                  isDropAfter ? "drop-after" : "",
                  id === "ai" && aiRunning ? "is-busy" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-label={paneAriaLabel(id, isOpen)}
                aria-pressed={isOpen}
                onClick={() => onTogglePane(id)}
                onDragStart={(e) => {
                  setDockDragId(id);
                  onDockDragStateChange(true);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", id);
                }}
                onDragOver={(e) => {
                  if (!dockDragId || dockDragId === id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  const rect = e.currentTarget.getBoundingClientRect();
                  const placement: "before" | "after" =
                    e.clientX < rect.left + rect.width / 2 ? "before" : "after";
                  setDockHover((prev) =>
                    prev?.id === id && prev.placement === placement ? prev : { id, placement },
                  );
                }}
                onDragLeave={() => {
                  setDockHover((prev) => (prev?.id === id ? null : prev));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const source = dockDragId;
                  const placement = dockHover?.id === id ? dockHover.placement : "before";
                  setDockDragId(null);
                  setDockHover(null);
                  onDockDragStateChange(false);
                  if (source && source !== id) {
                    onReorderPane(source, id, placement);
                  }
                }}
                onDragEnd={() => {
                  setDockDragId(null);
                  setDockHover(null);
                  onDockDragStateChange(false);
                }}
              >
                <span className="macos-dock-tooltip" role="tooltip">
                  {paneShortLabel(id)} · {paneShortcut(id)}
                </span>
                <span className={`macos-dock-tile kind-${id}`} aria-hidden="true">
                  {id === "workspace" ? (
                    <DockWorkspaceGlyph />
                  ) : id === "browser" ? (
                    hasRealBrowserSite ? (
                      <SiteBrandIcon url={browserUrl} faviconUrl={browserFavicon} size={22} />
                    ) : (
                      <DockBrowserFallbackGlyph />
                    )
                  ) : (
                    <img src={brandLogoUrl} alt="" className="macos-dock-brand-img" draggable={false} />
                  )}
                </span>
                <span className={`macos-dock-dot ${isOpen ? "active" : ""}`} aria-hidden="true" />
              </button>
            );
          })}
        </nav>
      </div>
    </>
  );
};
