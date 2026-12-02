import React, { useEffect, useMemo, useState } from "react";
import {
  BROWSER_SEARCH_ENGINES,
  DEFAULT_BROWSER_SEARCH_ENGINE_ID,
  isBrowserSearchEngineId,
  type BrowserSearchEngineId,
} from "../app/browserOmnibox";
import type { DockContextMenuItem, OmniboxSuggestionItem } from "../types/desktop";
import {
  IconCheck,
  IconCopy,
  IconExternalLink,
  IconFolder,
  IconGlobe,
  IconKey,
  IconRefresh,
  IconSearch,
  SearchEngineIcon,
  SiteBrandIcon,
} from "./Icons";

type OverlayMode = "more" | "search-engine" | "omnibox-suggest" | "dock-context" | null;

function renderHighlightedText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return text;
  return (
    <>
      {idx > 0 ? text.slice(0, idx) : null}
      <strong>{text.slice(idx, idx + q.length)}</strong>
      {idx + q.length < text.length ? text.slice(idx + q.length) : null}
    </>
  );
}

function renderSuggestionIcon(item: OmniboxSuggestionItem): React.ReactNode {
  if (item.kind === "suggest") {
    return <IconSearch size={13} />;
  }
  if (item.kind === "url") {
    return <IconGlobe size={14} />;
  }
  if (item.iconKey && isBrowserSearchEngineId(item.iconKey)) {
    return <SearchEngineIcon engineId={item.iconKey} size={14} />;
  }
  if (item.kind === "site") {
    return <SiteBrandIcon url={item.url} size={14} />;
  }
  return <IconSearch size={13} />;
}

export const BrowserMenuOverlay: React.FC = () => {
  const [mode, setMode] = useState<OverlayMode>(null);
  const [openSeq, setOpenSeq] = useState(0);
  const [url, setUrl] = useState("");
  const [zoomPercent, setZoomPercent] = useState(100);
  const [currentEngineId, setCurrentEngineId] = useState<BrowserSearchEngineId>(
    DEFAULT_BROWSER_SEARCH_ENGINE_ID,
  );
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [suggestQuery, setSuggestQuery] = useState("");
  const [suggestions, setSuggestions] = useState<OmniboxSuggestionItem[]>([]);
  const [activeSuggestIndex, setActiveSuggestIndex] = useState<number>(-1);
  const [dockItems, setDockItems] = useState<DockContextMenuItem[]>([]);
  const [caretOffsetX, setCaretOffsetX] = useState<number>(103);

  const generalEngines = useMemo(
    () => BROWSER_SEARCH_ENGINES.filter((engine) => engine.group === "general"),
    [],
  );
  const siteEngines = useMemo(
    () => BROWSER_SEARCH_ENGINES.filter((engine) => engine.group === "site"),
    [],
  );
  const orderedEngines = useMemo(
    () => [...generalEngines, ...siteEngines],
    [generalEngines, siteEngines],
  );

  useEffect(() => {
    const applyTheme = (theme: "light" | "dark") => {
      document.documentElement.dataset.theme = theme;
      document.documentElement.classList.toggle("dark", theme === "dark");
      document.documentElement.classList.toggle("light", theme === "light");
    };

    const applyPayload = (data: {
      mode?: "more" | "search-engine" | "omnibox-suggest" | "dock-context";
      openSeq?: number;
      url?: string;
      zoomPercent?: number;
      currentEngineId?: string;
      query?: string;
      items?: OmniboxSuggestionItem[];
      dockItems?: DockContextMenuItem[];
      caretOffsetX?: number;
      activeIndex?: number;
      theme?: "light" | "dark";
    } | null) => {
      if (!data) return;
      if (
        data.mode === "more" ||
        data.mode === "search-engine" ||
        data.mode === "omnibox-suggest" ||
        data.mode === "dock-context"
      ) {
        setMode(data.mode);
      }
      if (typeof data.openSeq === "number") {
        setOpenSeq(data.openSeq);
        setFocusedIndex(-1);
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      }
      if (typeof data.url === "string") setUrl(data.url);
      if (typeof data.zoomPercent === "number") setZoomPercent(data.zoomPercent);
      if (isBrowserSearchEngineId(data.currentEngineId)) {
        setCurrentEngineId(data.currentEngineId);
      }
      if (typeof data.query === "string") setSuggestQuery(data.query);
      if (Array.isArray(data.items)) setSuggestions(data.items);
      if (Array.isArray(data.dockItems)) setDockItems(data.dockItems);
      if (typeof data.caretOffsetX === "number") setCaretOffsetX(data.caretOffsetX);
      if (typeof data.activeIndex === "number") setActiveSuggestIndex(data.activeIndex);
      if (data.theme === "light" || data.theme === "dark") applyTheme(data.theme);
    };

    void window.diandian.browserMenu.getData().then(applyPayload).catch(() => undefined);
    const offData = window.diandian.browserMenu.onData(applyPayload);
    const offTheme = window.diandian.app.onThemeChanged(({ theme }) => applyTheme(theme));

    return () => {
      offData();
      offTheme();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void window.diandian.browserMenu.close();
        return;
      }
      if (mode === "dock-context") {
        const actionable = dockItems.filter(
          (item) => item.type !== "separator" && item.type !== "header" && item.enabled !== false && item.id,
        );
        if (actionable.length === 0) return;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setFocusedIndex((prev) => (prev < 0 ? 0 : (prev + 1) % actionable.length));
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setFocusedIndex((prev) =>
            prev < 0 ? actionable.length - 1 : (prev - 1 + actionable.length) % actionable.length,
          );
        } else if (e.key === "Enter" && focusedIndex >= 0 && focusedIndex < actionable.length) {
          e.preventDefault();
          const chosen = actionable[focusedIndex];
          if (chosen) {
            void window.diandian.browserMenu.pickDockAction(chosen.id);
          }
        }
        return;
      }
      if (mode !== "search-engine" || orderedEngines.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocusedIndex((prev) => {
          if (prev < 0) {
            const cur = orderedEngines.findIndex((item) => item.id === currentEngineId);
            return cur >= 0 ? (cur + 1) % orderedEngines.length : 0;
          }
          return (prev + 1) % orderedEngines.length;
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocusedIndex((prev) => {
          if (prev < 0) {
            const cur = orderedEngines.findIndex((item) => item.id === currentEngineId);
            return cur >= 0 ? (cur - 1 + orderedEngines.length) % orderedEngines.length : orderedEngines.length - 1;
          }
          return (prev - 1 + orderedEngines.length) % orderedEngines.length;
        });
      } else if (e.key === "Enter" && focusedIndex >= 0 && focusedIndex < orderedEngines.length) {
        e.preventDefault();
        const chosen = orderedEngines[focusedIndex];
        if (chosen) {
          void window.diandian.browserMenu.selectEngine(chosen.id);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, orderedEngines, currentEngineId, focusedIndex, dockItems]);

  const hasWebUrl = /^https?:\/\//i.test(url);

  const handleZoom = async (action: "in" | "out" | "reset") => {
    try {
      const res = await window.diandian.browserMenu.zoom(action);
      setZoomPercent(res.zoomPercent);
    } catch {
      // Ignore transient errors
    }
  };

  const runAction = async (
    action: "copy-url" | "open-external" | "import-cookie" | "open-downloads",
  ) => {
    try {
      await window.diandian.browserMenu.runAction(action);
    } catch {
      // Ignore
    }
  };

  const handleSelectEngine = async (engineId: BrowserSearchEngineId) => {
    try {
      await window.diandian.browserMenu.selectEngine(engineId);
    } catch {
      // Ignore
    }
  };

  const handlePickSuggestion = async (targetUrl: string) => {
    try {
      await window.diandian.browserMenu.pickSuggestion(targetUrl);
    } catch {
      // Ignore
    }
  };

  const handlePickDockAction = async (actionId: string) => {
    try {
      await window.diandian.browserMenu.pickDockAction(actionId);
    } catch {
      // Ignore
    }
  };

  if (mode === null) {
    return <div className="bmenu-stage" />;
  }

  if (mode === "dock-context") {
    let actionIdx = 0;
    return (
      <div className="bmenu-stage is-dock-context">
        <div
          key={openSeq}
          className="bmenu-dock-shell"
          style={{ ["--caret-x" as string]: `${caretOffsetX}px` }}
        >
          <div className="bmenu-dock-card" role="menu" aria-label="快捷操作菜单">
            {dockItems.map((item, idx) => {
              if (item.type === "separator") {
                return <div key={`sep-${idx}`} className="bmenu-dock-sep" role="separator" />;
              }
              if (item.type === "header") {
                return (
                  <div key={`hdr-${idx}`} className="bmenu-dock-header" title={item.label}>
                    <span className="bmenu-dock-header-title">{item.label}</span>
                    {item.sublabel && <span className="bmenu-dock-header-sub">{item.sublabel}</span>}
                  </div>
                );
              }
              const disabled = item.enabled === false || !item.id;
              const currentActionIdx = disabled ? -1 : actionIdx++;
              const isFocused = currentActionIdx >= 0 && currentActionIdx === focusedIndex;
              return (
                <button
                  key={`${item.id}-${idx}`}
                  type="button"
                  role="menuitem"
                  disabled={disabled}
                  className={[
                    "bmenu-dock-item",
                    item.tone === "danger" ? "is-danger" : "",
                    isFocused ? "is-focused" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onMouseEnter={() => {
                    if (currentActionIdx >= 0) setFocusedIndex(currentActionIdx);
                  }}
                  onMouseLeave={() => setFocusedIndex(-1)}
                  onClick={() => {
                    if (!disabled) void handlePickDockAction(item.id);
                  }}
                >
                  <span className="bmenu-dock-item-label">{item.label}</span>
                  {item.sublabel && <span className="bmenu-dock-item-sub">{item.sublabel}</span>}
                </button>
              );
            })}
          </div>
          <svg
            className="bmenu-dock-caret"
            width="24"
            height="11"
            viewBox="0 0 24 11"
            fill="none"
            aria-hidden="true"
          >
            <path
              className="bmenu-dock-caret-fill"
              d="M 0 0 L 24 0 L 24 1.5 C 19 1.5, 16.5 4.4, 13.6 9.1 C 12.7 10.6, 11.3 10.6, 10.4 9.1 C 7.5 4.4, 5 1.5, 0 1.5 Z"
            />
            <path
              className="bmenu-dock-caret-stroke"
              d="M 0.5 1.5 C 5.1 1.5, 7.6 4.5, 10.4 9.1 C 11.3 10.6, 12.7 10.6, 13.6 9.1 C 16.4 4.5, 18.9 1.5, 23.5 1.5"
              strokeWidth="1"
            />
          </svg>
        </div>
      </div>
    );
  }

  if (mode === "omnibox-suggest") {
    return (
      <div className="bmenu-stage">
        <div key={openSeq} className="bmenu-card bmenu-suggest-card" role="listbox" aria-label="地址栏搜索建议">
          {suggestions.map((item, idx) => {
            const isActive = idx === activeSuggestIndex;
            return (
              <button
                key={`${item.kind}:${item.url}:${idx}`}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`bmenu-suggest-item ${isActive ? "is-active" : ""}`}
                onMouseEnter={() => setActiveSuggestIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  void handlePickSuggestion(item.url);
                }}
              >
                <span className="bmenu-suggest-icon" aria-hidden="true">
                  {renderSuggestionIcon(item)}
                </span>
                <span className="bmenu-suggest-main">
                  <span className="bmenu-suggest-text">
                    {item.kind === "suggest" ? renderHighlightedText(item.text, suggestQuery) : item.text}
                  </span>
                  {item.subtitle && <span className="bmenu-suggest-sub">{item.subtitle}</span>}
                </span>
                {(item.kind === "site" || item.kind === "url") && (
                  <span className="bmenu-suggest-badge">{item.kind === "site" ? "直达" : "访问"}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (mode === "search-engine") {
    let runningIndex = 0;
    const renderGroup = (title: string, items: typeof generalEngines) => (
      <div className="bmenu-engine-group" role="group" aria-label={title}>
        <div className="bmenu-section-title">{title}</div>
        {items.map((engine) => {
          const itemIndex = runningIndex++;
          const isSelected = engine.id === currentEngineId;
          const isFocused = itemIndex === focusedIndex;
          return (
            <button
              key={engine.id}
              type="button"
              role="menuitemradio"
              aria-checked={isSelected}
              className={`bmenu-engine-item ${isSelected ? "is-selected" : ""} ${isFocused ? "is-focused" : ""}`}
              onMouseEnter={() => setFocusedIndex(itemIndex)}
              onMouseLeave={() => setFocusedIndex(-1)}
              onClick={() => void handleSelectEngine(engine.id)}
            >
              <span className="bmenu-engine-logo-wrap" aria-hidden="true">
                <SearchEngineIcon engineId={engine.id} size={15} />
              </span>
              <span className="bmenu-engine-name">{engine.label}</span>
              {isSelected && <IconCheck size={14} className="bmenu-engine-check" />}
            </button>
          );
        })}
      </div>
    );

    return (
      <div className="bmenu-stage">
        <div key={openSeq} className="bmenu-card bmenu-engine-card" role="menu" aria-label="切换搜索引擎">
          {renderGroup("通用搜索", generalEngines)}
          <div className="bmenu-sep" />
          {renderGroup("站内直搜", siteEngines)}
        </div>
      </div>
    );
  }

  return (
    <div className="bmenu-stage">
      <div key={openSeq} className="bmenu-card" role="menu" aria-label="浏览器更多选项">
        {/* Inline Deta Surf / Chrome-style Zoom Row */}
        <div className="bmenu-zoom-row">
          <span className="bmenu-zoom-label">页面缩放</span>
          <div className="bmenu-zoom-controls">
            <div className="bmenu-zoom-pill">
              <button
                type="button"
                className="bmenu-zoom-step"
                disabled={zoomPercent <= 70}
                onClick={() => void handleZoom("out")}
                title="缩小页面"
              >
                −
              </button>
              <span className="bmenu-zoom-val">{zoomPercent}%</span>
              <button
                type="button"
                className="bmenu-zoom-step"
                disabled={zoomPercent >= 150}
                onClick={() => void handleZoom("in")}
                title="放大页面"
              >
                +
              </button>
            </div>
            <button
              type="button"
              className="bmenu-zoom-reset"
              disabled={zoomPercent === 100}
              onClick={() => void handleZoom("reset")}
              title="重置为 100%"
            >
              <IconRefresh size={12} />
            </button>
          </div>
        </div>

        <div className="bmenu-sep" />

        <button
          type="button"
          role="menuitem"
          className="bmenu-item"
          disabled={!hasWebUrl}
          onClick={() => void runAction("copy-url")}
        >
          <IconCopy size={14} />
          <span>复制当前网址</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="bmenu-item"
          disabled={!hasWebUrl}
          onClick={() => void runAction("open-external")}
        >
          <IconExternalLink size={14} />
          <span>在系统浏览器中打开</span>
        </button>

        <div className="bmenu-sep" />

        <button
          type="button"
          role="menuitem"
          className="bmenu-item"
          onClick={() => void runAction("import-cookie")}
        >
          <IconKey size={14} />
          <span>从本机浏览器导入登录态…</span>
        </button>

        <button
          type="button"
          role="menuitem"
          className="bmenu-item"
          onClick={() => void runAction("open-downloads")}
        >
          <IconFolder size={14} />
          <span>打开下载目录</span>
        </button>
      </div>
    </div>
  );
};
