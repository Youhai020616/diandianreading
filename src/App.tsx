import React, { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  BookRecord,
  BrowserStateSnapshot,
  DownloadedBookFile,
  DraftRecord,
  NotebookItemKind,
  NotebookRecord,
  PublicModelSettings,
  SafetyMode,
} from "./types/desktop";
import { BrowserPane } from "./components/BrowserPane";
import { CookieImportModal } from "./components/CookieImportModal";
import { DiscoverView, WEREAD_SHELF_URL } from "./components/DiscoverView";
import { DownloadedBooksView } from "./components/DownloadedBooksView";
import { playLibraryDoorSfx } from "./components/desktop/studyAmbientAudio";

const loadBookshopLibraryView = () =>
  import("./components/library3d/BookshopLibraryView").then((m) => ({
    default: m.BookshopLibraryView,
  }));

const LazyBookshopLibraryView = React.lazy(loadBookshopLibraryView);
import { useDownloadedBooks } from "./hooks/useDownloadedBooks";
import { useAppTheme } from "./hooks/useAppTheme";
import { useBrowserNavigation } from "./hooks/useBrowserNavigation";
import { useWorkspaceLayout } from "./hooks/useWorkspaceLayout";
import { useToasts } from "./hooks/useToasts";
import { ZlibHistoryImport } from "./components/ZlibHistoryImport";
import type { ContextAttachment } from "./components/DockedAskBar";
import {
  IconBookOpen,
  IconCompass,
  IconLibrary,
  IconPenLine,
  IconSearch,
  IconSquarePen,
} from "./components/Icons";
import { LeftWorkspace, type PendingPromptPayload } from "./components/LeftWorkspace";
import { LibraryView } from "./components/LibraryView";
import { LocalReader } from "./components/LocalReader";
import { NotebookView } from "./components/NotebookView";
import { RouterView } from "./components/RouterView";
import { AccountDialog } from "./components/cloud/AccountDialog";
import { SettingsModal } from "./components/SettingsModal";
import { StudioView } from "./components/StudioView";
import { WeReadQrModal } from "./components/WeReadQrModal";
import { PullCordLamp } from "./components/ui/pull-cord-lamp";
import { SurfRail, type SurfRailNavItem } from "./components/SurfRail";
import { StudyDesktop } from "./components/desktop/StudyDesktop";
import { StudyMusicProvider } from "./components/desktop/StudyMusicContext";
import {
  buildCapturedPaneCanvas,
  buildFallbackPaneCanvas,
  PaneGenieLayer,
  type PaneGenieFlight,
  type RectSnapshot,
} from "./components/PaneGenieLayer";
import { WorkspaceDock } from "./components/WorkspaceDock";
import { WorkspaceTopbar } from "./components/WorkspaceTopbar";
import {
  buildNotebookPromptSummary, DEFAULT_RAIL_WIDTH, isStartPageTabUrl, TAB_LABELS, type StudioTab,
} from "./app/workspace";
import {
  canMovePane,
  MODULE_PANE_IDS,
  movePaneByStep,
  PANE_LABELS,
  reorderPaneToTarget,
  type ModulePaneId,
} from "./app/workspaceLayout";
import { cleanQuoteDraftTitle, prepareDraftFromAssistantReply } from "./lib/draftCleanup";
import type { WeReadAuthRequest } from "./lib/wereadAuth";
import { formatUserError } from "./utils/formatError";

export const App: React.FC = () => {
  const [activeTab, setWorkspaceTab] = useState<StudioTab>("discover");
  const [discoverSearchRequest, setDiscoverSearchRequest] = useState<{ query: string; seq: number } | null>(null);
  const [readerTabs, setReaderTabs] = useState<Array<DownloadedBookFile & { title?: string }>>([]);
  const [readerTarget, setReaderTarget] = useState<{ file: DownloadedBookFile; cfi?: string } | null>(null);
  const reading = readerTarget !== null;
  const readerPath = readerTarget?.file.filePath;
  const readerTitle = readerTabs.find(tab => tab.filePath === readerPath)?.title
    || readerTarget?.file.fileName.replace(/\.epub$/i, "") || "";
  const updateReaderTitle = useCallback((title: string) => {
    if (title) setReaderTabs(tabs => tabs.map(tab => tab.filePath === readerPath ? { ...tab, title } : tab));
  }, [readerPath]);
  const setActiveTab = useCallback((tab: StudioTab) => {
    minimizedReaderRef.current = null;
    setReaderTarget(null);
    setWorkspaceTab(tab);
  }, []);
  const { theme, lampPulse, lampDockRef, handleLampThemeChange } = useAppTheme();
  const [routerInitialSection, setRouterInitialSection] = useState<"twin" | "obsidian" | "router" | "themes">("router");
  const [modelSettings, setModelSettings] = useState<PublicModelSettings | null>(null);
  const [safetyMode, setSafetyMode] = useState<SafetyMode>("confirm");
  const [browserState, setBrowserState] = useState<BrowserStateSnapshot | null>(null);

  // Modular tiling layout: reorderable panes, minimize-to-Dock states & proportional splits
  const {
    railOpen,
    setRailOpen,
    railWidth,
    setRailWidth,
    paneOrder,
    paneOpen,
    visiblePanes,
    panePixelWidths,
    workspaceOpen,
    setWorkspaceOpen,
    browserOpen,
    setBrowserOpen,
    aiOpen,
    setAiOpen,
    togglePane,
    minimizePane,
    movePane,
    reorderPane,
    resetWeights,
    railDrag,
    handle0Dragging,
    handle1Dragging,
    startPairDragProps,
  } = useWorkspaceLayout();

  const [draggingPane, setDraggingPane] = useState<ModulePaneId | null>(null);
  const [browserDragPreview, setBrowserDragPreview] = useState<string | null>(null);
  const [browserDragSettling, setBrowserDragSettling] = useState(false);
  const browserDragSettlingRef = useRef(false);
  browserDragSettlingRef.current = browserDragSettling;
  const [browserBoundsNonce, setBrowserBoundsNonce] = useState(0);
  const browserSettleTimerRef = useRef<number | null>(null);
  const browserSettleSeqRef = useRef(0);
  const swapCaptureSeqRef = useRef(0);
  const flipAnimationsRef = useRef<Partial<Record<ModulePaneId, Animation>>>({});
  const [aiRunning, setAiRunning] = useState(false);

  // Live pointer-driven magnetic FLIP reordering state
  const stageRef = useRef<HTMLElement | null>(null);
  const flipBeforeLeftsRef = useRef<Partial<Record<ModulePaneId, number>> | null>(null);
  const visiblePanesRef = useRef(visiblePanes);
  visiblePanesRef.current = visiblePanes;
  const activePaneDragRef = useRef<{
    id: ModulePaneId;
    pointerId: number;
    startClientX: number;
    prevClientX: number;
    lastSwapAt: number;
    grabOffsetX: number;
    paneWidth: number;
    stageLeft: number;
    stageRight: number;
    activated: boolean;
    currentVisualLeft: number;
  } | null>(null);
  const paneOrderRef = useRef(paneOrder);
  paneOrderRef.current = paneOrder;

  // Real-pixel macOS Dock Genie open/minimize animation state & snapshot cache
  const paneRefs = useRef<Partial<Record<ModulePaneId, HTMLElement | null>>>({});
  const readerPaneRef = useRef<HTMLDivElement | null>(null);
  const minimizedReaderRef = useRef<{ file: DownloadedBookFile; cfi?: string } | null>(null);
  const dockItemRefs = useRef<Partial<Record<ModulePaneId, HTMLButtonElement | null>>>({});
  const paneSnapshotCacheRef = useRef<Partial<Record<ModulePaneId, HTMLCanvasElement>>>({});
  const capturingPaneRef = useRef<Set<ModulePaneId>>(new Set());
  const pendingRestoreGenieRef = useRef<Set<ModulePaneId>>(new Set());
  const genieFlightSeqRef = useRef(1);
  const browserGenieTimerRef = useRef<number | null>(null);
  const [genieFlights, setGenieFlights] = useState<PaneGenieFlight[]>([]);
  const [veiledPanes, setVeiledPanes] = useState<Partial<Record<ModulePaneId, boolean>>>({});
  const [browserGenieRestoring, setBrowserGenieRestoring] = useState(false);
  const [browserGenieHoldBounds, setBrowserGenieHoldBounds] = useState(false);
  const browserHoldTimerRef = useRef<number | null>(null);
  const [portalVeil, setPortalVeil] = useState<{
    phase: "in" | "out";
    direction: "to-library" | "to-room";
  } | null>(null);
  const portalVeilTimersRef = useRef<number[]>([]);

  const clearPortalVeilTimers = useCallback(() => {
    for (const id of portalVeilTimersRef.current) {
      window.clearTimeout(id);
    }
    portalVeilTimersRef.current = [];
  }, []);

  useEffect(() => () => clearPortalVeilTimers(), [clearPortalVeilTimers]);

  // Auto-hide floating macOS Dock: hidden by default, pops up on bottom hover or briefly peeks on minimize/restore
  const [dockHovered, setDockHovered] = useState(false);
  const [dockPeeking, setDockPeeking] = useState(false);
  const [dockIconDragging, setDockIconDragging] = useState(false);
  const dockLeaveTimerRef = useRef<number | null>(null);
  const dockPeekTimerRef = useRef<number | null>(null);

  const handleDockHotzoneEnter = useCallback(() => {
    if (dockLeaveTimerRef.current !== null) {
      window.clearTimeout(dockLeaveTimerRef.current);
      dockLeaveTimerRef.current = null;
    }
    setDockHovered(true);
  }, []);

  const handleDockMouseLeave = useCallback(() => {
    if (dockLeaveTimerRef.current !== null) window.clearTimeout(dockLeaveTimerRef.current);
    dockLeaveTimerRef.current = window.setTimeout(() => {
      dockLeaveTimerRef.current = null;
      setDockHovered(false);
    }, 320);
  }, []);

  const peekDock = useCallback((durationMs = 1050) => {
    if (dockPeekTimerRef.current !== null) window.clearTimeout(dockPeekTimerRef.current);
    setDockPeeking(true);
    dockPeekTimerRef.current = window.setTimeout(() => {
      dockPeekTimerRef.current = null;
      setDockPeeking(false);
    }, durationMs);
  }, []);

  const dockVisible = dockHovered || dockPeeking || dockIconDragging;

  const registerDockItemRef = useCallback((id: ModulePaneId, el: HTMLButtonElement | null) => {
    dockItemRefs.current[id] = el;
  }, []);

  const handleGenieComplete = useCallback((flight: PaneGenieFlight) => {
    setGenieFlights((prev) => prev.filter((item) => item.id !== flight.id));
    if (flight.direction === "restore") {
      setVeiledPanes((prev) => {
        if (!prev[flight.paneId]) return prev;
        const next = { ...prev };
        delete next[flight.paneId];
        return next;
      });
      if (flight.paneId === "browser") {
        if (browserGenieTimerRef.current !== null) {
          window.clearTimeout(browserGenieTimerRef.current);
          browserGenieTimerRef.current = null;
        }
        setBrowserGenieRestoring(false);
      }
    }
  }, []);

  const getDockTargetRect = useCallback((id: ModulePaneId): RectSnapshot | null => {
    const raw = dockItemRefs.current[id]?.getBoundingClientRect();
    if (!raw || raw.width < 8 || raw.height < 8) return null;
    // Clamp top to the Dock's resting visible bottom row so Genie always aims accurately even when Dock starts hidden.
    return {
      left: raw.left,
      top: Math.min(raw.top, window.innerHeight - 58),
      width: raw.width,
      height: raw.height,
    };
  }, []);

  const minimizePaneWithGenie = useCallback(
    async (id: ModulePaneId) => {
      const canClose = reading ? id === "ai" && aiOpen : paneOpen[id];
      if (!canClose) {
        minimizePane(id);
        return;
      }

      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const el = paneRefs.current[id];
      const rawPane = el?.getBoundingClientRect();
      const dockRect = getDockTargetRect(id);

      if (reducedMotion || !rawPane || rawPane.width < 20 || rawPane.height < 20 || !dockRect) {
        minimizePane(id);
        return;
      }

      if (capturingPaneRef.current.has(id)) return;
      capturingPaneRef.current.add(id);

      const paneRect: RectSnapshot = {
        left: rawPane.left,
        top: rawPane.top,
        width: rawPane.width,
        height: rawPane.height,
      };

      const hideDockForCapture = id !== "browser";
      try {
        if (hideDockForCapture) {
          document.body.classList.add("is-capturing-genie");
          // Wait two paint frames so the floating Dock & tooltip disappear before Electron captures pixels
          await new Promise<void>((resolve) =>
            window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())),
          );
        }

        const captured = await window.diandian.app
          .capturePane({
            kind: id === "browser" ? "browser" : "window",
            rect: { x: paneRect.left, y: paneRect.top, width: paneRect.width, height: paneRect.height },
            toolbarHeight: 38,
          })
          .catch(() => ({ dataUrl: null }));

        if (hideDockForCapture) {
          document.body.classList.remove("is-capturing-genie");
        }

        const sourceCanvas = await buildCapturedPaneCanvas(
          paneRect,
          captured,
          PANE_LABELS[id],
          theme === "dark",
        );
        paneSnapshotCacheRef.current[id] = sourceCanvas;

        if (id === "browser") {
          if (browserGenieTimerRef.current !== null) {
            window.clearTimeout(browserGenieTimerRef.current);
            browserGenieTimerRef.current = null;
          }
          setBrowserGenieRestoring(false);
        } else if (paneOpen.browser && !reading) {
          if (browserHoldTimerRef.current !== null) window.clearTimeout(browserHoldTimerRef.current);
          setBrowserGenieHoldBounds(true);
          browserHoldTimerRef.current = window.setTimeout(() => {
            browserHoldTimerRef.current = null;
            setBrowserGenieHoldBounds(false);
          }, 530);
        }

        peekDock(1050);
        const flight: PaneGenieFlight = {
          id: genieFlightSeqRef.current++,
          paneId: id,
          direction: "minimize",
          sourceCanvas,
          paneRect,
          dockRect,
          isDark: theme === "dark",
        };
        setVeiledPanes((prev) => {
          if (!prev[id]) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        setGenieFlights((prev) => [...prev.filter((f) => f.paneId !== id), flight]);
        minimizePane(id);
      } finally {
        if (hideDockForCapture) {
          document.body.classList.remove("is-capturing-genie");
        }
        capturingPaneRef.current.delete(id);
      }
    },
    [aiOpen, getDockTargetRect, minimizePane, paneOpen, peekDock, reading, theme, visiblePanes.length],
  );

  const openPaneWithGenie = useCallback(
    (id: ModulePaneId) => {
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (!reducedMotion) {
        pendingRestoreGenieRef.current.add(id);
        setVeiledPanes((prev) => ({ ...prev, [id]: true }));
        if (id === "browser") {
          if (browserGenieTimerRef.current !== null) window.clearTimeout(browserGenieTimerRef.current);
          setBrowserGenieRestoring(true);
          // Reveal WebContentsView right as the 560ms Genie canvas settles into full window bounds
          browserGenieTimerRef.current = window.setTimeout(() => {
            browserGenieTimerRef.current = null;
            setBrowserGenieRestoring(false);
          }, 515);
        }
      }
      if (id === "workspace") setWorkspaceOpen(true);
      else if (id === "browser") setBrowserOpen(true);
      else setAiOpen(true);
    },
    [setAiOpen, setBrowserOpen, setWorkspaceOpen],
  );

  const minimizeReaderWithGenie = useCallback(async () => {
    if (!readerTarget) return;
    const targetSnapshot = readerTarget;

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const el = readerPaneRef.current;
    const rawPane = el?.getBoundingClientRect();
    const dockRect = getDockTargetRect("workspace");

    if (reducedMotion || !rawPane || rawPane.width < 20 || rawPane.height < 20 || !dockRect) {
      minimizedReaderRef.current = targetSnapshot;
      setReaderTarget(null);
      setWorkspaceOpen(false);
      return;
    }

    if (capturingPaneRef.current.has("workspace")) return;
    capturingPaneRef.current.add("workspace");

    const paneRect: RectSnapshot = {
      left: rawPane.left,
      top: rawPane.top,
      width: rawPane.width,
      height: rawPane.height,
    };

    try {
      document.body.classList.add("is-capturing-genie");
      await new Promise<void>((resolve) =>
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())),
      );

      const captured = await window.diandian.app
        .capturePane({
          kind: "window",
          rect: { x: paneRect.left, y: paneRect.top, width: paneRect.width, height: paneRect.height },
          toolbarHeight: 44,
        })
        .catch(() => ({ dataUrl: null }));

      document.body.classList.remove("is-capturing-genie");

      const sourceCanvas = await buildCapturedPaneCanvas(
        paneRect,
        captured,
        readerTitle || "本地阅读",
        theme === "dark",
      );
      paneSnapshotCacheRef.current.workspace = sourceCanvas;
      minimizedReaderRef.current = targetSnapshot;

      peekDock(1050);
      const flight: PaneGenieFlight = {
        id: genieFlightSeqRef.current++,
        paneId: "workspace",
        direction: "minimize",
        sourceCanvas,
        paneRect,
        dockRect,
        isDark: theme === "dark",
      };
      setGenieFlights((prev) => [...prev.filter((f) => f.paneId !== "workspace"), flight]);
      setReaderTarget(null);
      setWorkspaceOpen(false);
    } finally {
      document.body.classList.remove("is-capturing-genie");
      capturingPaneRef.current.delete("workspace");
    }
  }, [getDockTargetRect, peekDock, readerTarget, readerTitle, setWorkspaceOpen, theme]);

  const restoreMinimizedReaderWithGenie = useCallback(() => {
    const saved = minimizedReaderRef.current;
    if (!saved) return false;
    minimizedReaderRef.current = null;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!reducedMotion) {
      pendingRestoreGenieRef.current.add("workspace");
      setVeiledPanes((prev) => ({ ...prev, workspace: true }));
    }
    setReaderTarget(saved);
    return true;
  }, []);

  const togglePaneWithGenie = useCallback(
    (id: ModulePaneId) => {
      if (paneOpen[id]) {
        void minimizePaneWithGenie(id);
      } else {
        if (id === "workspace" && restoreMinimizedReaderWithGenie()) {
          return;
        }
        openPaneWithGenie(id);
      }
    },
    [minimizePaneWithGenie, openPaneWithGenie, paneOpen, restoreMinimizedReaderWithGenie],
  );

  const isDesktopMode = !reading && visiblePanes.length === 0;

  useEffect(() => {
    return () => {
      if (browserGenieTimerRef.current !== null) {
        window.clearTimeout(browserGenieTimerRef.current);
      }
      if (browserHoldTimerRef.current !== null) {
        window.clearTimeout(browserHoldTimerRef.current);
      }
      if (browserSettleTimerRef.current !== null) {
        window.clearTimeout(browserSettleTimerRef.current);
      }
      for (const anim of Object.values(flipAnimationsRef.current)) {
        try {
          anim?.cancel();
        } catch {
          // Ignore animation cancel errors during unmount
        }
      }
      flipAnimationsRef.current = {};
      if (dockLeaveTimerRef.current !== null) {
        window.clearTimeout(dockLeaveTimerRef.current);
      }
      if (dockPeekTimerRef.current !== null) {
        window.clearTimeout(dockPeekTimerRef.current);
      }
    };
  }, []);

  const scheduleBrowserSettle = useCallback((anims: Array<Animation | null | undefined>, fallbackMs = 340) => {
    if (browserSettleTimerRef.current !== null) {
      window.clearTimeout(browserSettleTimerRef.current);
      browserSettleTimerRef.current = null;
    }
    const seq = ++browserSettleSeqRef.current;
    setBrowserDragSettling(true);

    let finished = false;
    const finishSettle = () => {
      if (finished || browserSettleSeqRef.current !== seq) return;
      if (activePaneDragRef.current?.activated) return;
      finished = true;
      if (browserSettleTimerRef.current !== null) {
        window.clearTimeout(browserSettleTimerRef.current);
        browserSettleTimerRef.current = null;
      }
      setBrowserDragSettling(false);
      setBrowserDragPreview(null);
      setBrowserBoundsNonce((n) => n + 1);
    };

    const running = anims.filter(
      (anim): anim is Animation => Boolean(anim && anim.playState !== "finished" && anim.playState !== "idle"),
    );

    if (running.length === 0) {
      window.requestAnimationFrame(finishSettle);
      return;
    }

    browserSettleTimerRef.current = window.setTimeout(finishSettle, fallbackMs);
    void Promise.allSettled(running.map((anim) => anim.finished)).then(finishSettle);
  }, []);

  const snapshotPaneLeftsForFlip = useCallback(() => {
    const map: Partial<Record<ModulePaneId, number>> = {};
    for (const id of MODULE_PANE_IDS) {
      const el = paneRefs.current[id];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 10) map[id] = rect.left;
    }
    flipBeforeLeftsRef.current = map;
  }, []);

  const runPaneOrderSwapWithPreview = useCallback(
    (computeNextOrder: (curr: ModulePaneId[]) => ModulePaneId[], applyOrder: () => void) => {
      const currentOrder = paneOrderRef.current;
      const nextOrder = computeNextOrder(currentOrder);
      if (
        nextOrder.length === currentOrder.length &&
        nextOrder.every((item, idx) => item === currentOrder[idx])
      ) {
        return;
      }

      // Live pointer drags already suppress WebContentsView and hold a fresh snapshot.
      if (activePaneDragRef.current?.activated) {
        snapshotPaneLeftsForFlip();
        applyOrder();
        return;
      }

      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const prevVis = currentOrder.filter((id) => paneOpen[id]);
      const nextVis = nextOrder.filter((id) => paneOpen[id]);
      const browserSlotChanged =
        paneOpen.browser &&
        !reading &&
        prevVis.indexOf("browser") !== -1 &&
        prevVis.indexOf("browser") !== nextVis.indexOf("browser");

      if (!browserSlotChanged || reducedMotion) {
        snapshotPaneLeftsForFlip();
        applyOrder();
        if (browserSlotChanged) {
          setBrowserBoundsNonce((n) => n + 1);
        }
        return;
      }

      // Rapid repeated clicks while already settling: reuse active preview/suppression immediately.
      if (browserDragSettlingRef.current) {
        swapCaptureSeqRef.current += 1;
        snapshotPaneLeftsForFlip();
        applyOrder();
        return;
      }

      const seq = ++swapCaptureSeqRef.current;
      const browserEl = paneRefs.current.browser;
      const bRect = browserEl?.getBoundingClientRect();
      const capturePromise =
        bRect && bRect.width > 20 && bRect.height > 20
          ? Promise.race([
              window.diandian.app
                .capturePane({
                  kind: "browser",
                  rect: { x: bRect.left, y: bRect.top, width: bRect.width, height: bRect.height },
                  toolbarHeight: 38,
                })
                .then((res) => res?.dataUrl ?? null)
                .catch(() => null),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 80)),
            ])
          : Promise.resolve(null);

      void capturePromise.then((dataUrl) => {
        if (swapCaptureSeqRef.current !== seq) return;
        if (dataUrl) {
          setBrowserDragPreview(dataUrl);
        }
        // Suppress native WebContentsView before the 280ms FLIP slide begins so it never overlays sibling panes.
        setBrowserDragSettling(true);
        void window.diandian.browser.setSuppressed(true);
        snapshotPaneLeftsForFlip();
        applyOrder();
      });
    },
    [paneOpen, reading, snapshotPaneLeftsForFlip],
  );

  const movePaneSmooth = useCallback(
    (id: ModulePaneId, delta: -1 | 1) => {
      runPaneOrderSwapWithPreview(
        (curr) => movePaneByStep(curr, id, delta, paneOpen),
        () => movePane(id, delta),
      );
    },
    [movePane, paneOpen, runPaneOrderSwapWithPreview],
  );

  const reorderPaneSmooth = useCallback(
    (draggedId: ModulePaneId, targetId: ModulePaneId, placement: "before" | "after" = "before") => {
      runPaneOrderSwapWithPreview(
        (curr) => reorderPaneToTarget(curr, draggedId, targetId, placement),
        () => reorderPane(draggedId, targetId, placement),
      );
    },
    [reorderPane, runPaneOrderSwapWithPreview],
  );

  // Smoothly FLIP-slide displaced panes whenever paneOrder changes (during live drag OR ←/→ clicks).
  useLayoutEffect(() => {
    const before = flipBeforeLeftsRef.current;
    if (!before) return;
    flipBeforeLeftsRef.current = null;

    const drag = activePaneDragRef.current;
    const stageLeft = stageRef.current?.getBoundingClientRect().left ?? 0;
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let browserFlipAnim: Animation | null = null;

    for (const id of MODULE_PANE_IDS) {
      const el = paneRefs.current[id];
      const oldLeft = before[id];
      if (!el || oldLeft === undefined) continue;
      if (el.offsetWidth < 10) continue;

      const prevAnim = flipAnimationsRef.current[id];
      if (prevAnim) {
        try {
          prevAnim.cancel();
        } catch {
          // Ignore cancel error on finished animation
        }
        delete flipAnimationsRef.current[id];
      }

      if (drag && drag.activated && drag.id === id) {
        // Keep the grabbed pane glued smoothly under the user's cursor after its flex slot swaps!
        const newSlotLeft = el.offsetLeft + stageLeft;
        const offsetFromNewSlot = drag.currentVisualLeft - newSlotLeft;
        el.style.transform = `translate3d(${offsetFromNewSlot.toFixed(1)}px, 0px, 0) scale(0.985)`;
        continue;
      }

      const newSlotLeft = el.offsetLeft + stageLeft;
      const dx = oldLeft - newSlotLeft;
      if (!reducedMotion && Math.abs(dx) > 2 && typeof el.animate === "function") {
        const anim = el.animate(
          [
            { transform: `translate3d(${dx.toFixed(1)}px, 0px, 0)` },
            { transform: "translate3d(0px, 0px, 0)" },
          ],
          { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
        );
        flipAnimationsRef.current[id] = anim;
        const clearSlot = () => {
          if (flipAnimationsRef.current[id] === anim) {
            delete flipAnimationsRef.current[id];
          }
        };
        anim.addEventListener("finish", clearSlot, { once: true });
        anim.addEventListener("cancel", clearSlot, { once: true });
        if (id === "browser") {
          browserFlipAnim = anim;
        }
      }
    }

    // For non-drag swaps (←/→ click or Dock icon reorder), keep WebContentsView suppressed until
    // the browser pane's 280ms FLIP finishes, then force an exact post-transform bounds sync.
    if (!(drag && drag.activated)) {
      if (paneOpen.browser && !reading) {
        if (browserFlipAnim) {
          scheduleBrowserSettle([browserFlipAnim], 340);
        } else if (browserDragSettlingRef.current) {
          scheduleBrowserSettle([], 60);
        }
      } else if (browserDragSettlingRef.current) {
        setBrowserDragSettling(false);
        setBrowserDragPreview(null);
      }
    }
  }, [paneOrder, paneOpen.browser, reading, scheduleBrowserSettle]);

  const handlePaneDragStart = useCallback(
    (id: ModulePaneId, e: React.PointerEvent<HTMLButtonElement>) => {
      if (reading || visiblePanesRef.current.length < 2) return;
      const paneEl = paneRefs.current[id];
      const stageEl = stageRef.current;
      if (!paneEl || !stageEl) return;

      const paneRect = paneEl.getBoundingClientRect();
      const stageRect = stageEl.getBoundingClientRect();
      const captureTarget = e.currentTarget;

      if (browserSettleTimerRef.current !== null) {
        window.clearTimeout(browserSettleTimerRef.current);
        browserSettleTimerRef.current = null;
        browserSettleSeqRef.current += 1;
        setBrowserDragSettling(false);
      }
      swapCaptureSeqRef.current += 1;

      activePaneDragRef.current = {
        id,
        pointerId: e.pointerId,
        startClientX: e.clientX,
        prevClientX: e.clientX,
        lastSwapAt: 0,
        grabOffsetX: e.clientX - paneRect.left,
        paneWidth: paneRect.width,
        stageLeft: stageRect.left,
        stageRight: stageRect.right,
        activated: false,
        currentVisualLeft: paneRect.left,
      };

      // Pre-capture the live WebContentsView immediately on pointerdown so dragging past or moving
      // the BrowserPane shows a real page preview instead of an empty loader.
      let dragEnded = false;
      if (paneOpen.browser && !reading) {
        const browserEl = paneRefs.current.browser;
        const bRect = browserEl?.getBoundingClientRect();
        if (bRect && bRect.width > 20 && bRect.height > 20) {
          void window.diandian.app
            .capturePane({
              kind: "browser",
              rect: { x: bRect.left, y: bRect.top, width: bRect.width, height: bRect.height },
              toolbarHeight: 38,
            })
            .then((res) => {
              if (!dragEnded && res.dataUrl) {
                setBrowserDragPreview(res.dataUrl);
              }
            })
            .catch(() => undefined);
        }
      }

      const finishDrag = () => {
        if (dragEnded) return;
        dragEnded = true;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        window.removeEventListener("blur", onUp);
        window.removeEventListener("keydown", onKeyDown);
        document.body.classList.remove("is-dragging-pane");
        try {
          if (captureTarget.hasPointerCapture(e.pointerId)) {
            captureTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors if element unmounted
        }

        const drag = activePaneDragRef.current;
        activePaneDragRef.current = null;
        setDraggingPane(null);

        if (drag && drag.activated) {
          const el = paneRefs.current[drag.id];
          let settleAnim: Animation | null = null;
          if (el) {
            const slotLeft = el.offsetLeft + (stageRef.current?.getBoundingClientRect().left ?? 0);
            const remainingDx = drag.currentVisualLeft - slotLeft;
            el.style.transform = "";
            const reducedMotion =
              typeof window !== "undefined" &&
              window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
            if (!reducedMotion && Math.abs(remainingDx) > 2 && typeof el.animate === "function") {
              settleAnim = el.animate(
                [
                  { transform: `translate3d(${remainingDx.toFixed(1)}px, 0px, 0) scale(0.985)` },
                  { transform: "translate3d(0px, 0px, 0) scale(1)" },
                ],
                { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
              );
            }
          }

          // Keep WebContentsView suppressed & showing its crisp snapshot until BOTH the dropped
          // pane's settle animation AND any in-flight browser FLIP animation complete, then force
          // an exact post-transform bounds sync (prevents stale X or 1.5% scale clip).
          const browserFlipAnim = flipAnimationsRef.current.browser ?? null;
          const pendingAnims = [settleAnim, browserFlipAnim].filter(
            (anim): anim is Animation => Boolean(anim && anim.playState !== "finished" && anim.playState !== "idle"),
          );
          if (paneOpen.browser && !reading && pendingAnims.length > 0) {
            scheduleBrowserSettle(pendingAnims, 340);
            return;
          }
          setBrowserDragPreview(null);
          setBrowserBoundsNonce((n) => n + 1);
          return;
        }
        setBrowserDragPreview(null);
      };

      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === "Escape") finishDrag();
      };

      const onMove = (ev: PointerEvent) => {
        const drag = activePaneDragRef.current;
        if (!drag || ev.pointerId !== drag.pointerId) return;

        const stepDx = ev.clientX - drag.prevClientX;
        drag.prevClientX = ev.clientX;

        if (!drag.activated) {
          if (Math.abs(ev.clientX - drag.startClientX) < 5) return;
          drag.activated = true;
          document.body.classList.add("is-dragging-pane");
          setDraggingPane(drag.id);
        }

        const el = paneRefs.current[drag.id];
        if (!el) return;

        // Clamp visual left smoothly within the stage so the dragged pane follows the cursor 1:1
        const rawVisualLeft = ev.clientX - drag.grabOffsetX;
        const minLeft = drag.stageLeft - 14;
        const maxLeft = Math.max(minLeft, drag.stageRight - drag.paneWidth + 14);
        const visualLeft = Math.max(minLeft, Math.min(maxLeft, rawVisualLeft));
        drag.currentVisualLeft = visualLeft;

        // Slot's true un-transformed X coordinate inside the stage
        const liveStageLeft = stageRef.current?.getBoundingClientRect().left ?? drag.stageLeft;
        const slotLeft = el.offsetLeft + liveStageLeft;
        const tx = visualLeft - slotLeft;
        el.style.transform = `translate3d(${tx.toFixed(1)}px, 0px, 0) scale(0.985)`;

        // Live magnetic neighbor swap using direction + cooldown + neighbor slot center
        const now = performance.now();
        if (now - drag.lastSwapAt < 170) return;

        const visible = visiblePanesRef.current;
        const idx = visible.indexOf(drag.id);
        if (idx === -1) return;

        const visualCenter = visualLeft + drag.paneWidth / 2;

        // Swap rightward when moving right and pointer or center crosses right neighbor's threshold
        const rightNeighbor = visible[idx + 1];
        if (rightNeighbor && stepDx > 0) {
          const rightEl = paneRefs.current[rightNeighbor];
          if (rightEl) {
            const rLeft = rightEl.offsetLeft + liveStageLeft;
            const rWidth = rightEl.offsetWidth;
            const triggerX = rLeft + Math.min(rWidth * 0.45, 200);
            if (ev.clientX > triggerX || visualCenter > rLeft + rWidth * 0.5) {
              drag.lastSwapAt = now;
              reorderPaneSmooth(drag.id, rightNeighbor, "after");
              return;
            }
          }
        }

        // Swap leftward when moving left and pointer or center crosses left neighbor's threshold
        const leftNeighbor = visible[idx - 1];
        if (leftNeighbor && stepDx < 0) {
          const leftEl = paneRefs.current[leftNeighbor];
          if (leftEl) {
            const lLeft = leftEl.offsetLeft + liveStageLeft;
            const lWidth = leftEl.offsetWidth;
            const lRight = lLeft + lWidth;
            const triggerX = lRight - Math.min(lWidth * 0.45, 200);
            if (ev.clientX < triggerX || visualCenter < lLeft + lWidth * 0.5) {
              drag.lastSwapAt = now;
              reorderPaneSmooth(drag.id, leftNeighbor, "before");
            }
          }
        }
      };

      const onUp = (ev: Event) => {
        if (ev instanceof PointerEvent && activePaneDragRef.current && ev.pointerId !== activePaneDragRef.current.pointerId) {
          return;
        }
        finishDrag();
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
      window.addEventListener("blur", onUp);
      window.addEventListener("keydown", onKeyDown);
    },
    [paneOpen.browser, reading, reorderPaneSmooth, scheduleBrowserSettle],
  );

  const [petVisible, setPetVisible] = useState(true);
  const [accountIntent, setAccountIntent] = useState<"account" | "resume" | null>(null);
  const accountOpen = accountIntent !== null;
  useEffect(() => {
    const open = (event: Event) =>
      setAccountIntent(event instanceof CustomEvent && event.detail === "resume" ? "resume" : "account");
    window.addEventListener("diandian:login", open);
    const dispose = window.diandian.account?.onChange(() => window.dispatchEvent(new Event("diandian:account")));
    return () => { window.removeEventListener("diandian:login", open); dispose?.(); };
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cookieModalOpen, setCookieModalOpen] = useState(false);
  const [childModalOpen, setChildModalOpen] = useState(false);
  const [historyImportOpen, setHistoryImportOpen] = useState(false);
  const [wereadAuthModal, setWereadAuthModal] = useState<WeReadAuthRequest | null>(null);
  const requestWeReadAuth = useCallback((req: WeReadAuthRequest) => {
    setWereadAuthModal(req);
  }, []);

  // Shared library + draft + Surf notebook summaries
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [drafts, setDrafts] = useState<DraftRecord[]>([]);
  const [notebooks, setNotebooks] = useState<NotebookRecord[]>([]);
  const [activeNotebookId, setActiveNotebookId] = useState<string | null>(null);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [libraryMode, setLibraryMode] = useState<"shelf" | "collision">("shelf");
  const [libraryMenuCommand, setLibraryMenuCommand] = useState<
    { kind: "new-book" | "import-notes"; nonce: number } | null
  >(null);
  const clearLibraryMenuCommand = useCallback(() => setLibraryMenuCommand(null), []);


  // Cross-view handoff states
  const [pendingPrompt, setPendingPrompt] = useState<PendingPromptPayload | null>(null);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [libraryRefreshSignal, setLibraryRefreshSignal] = useState(0);

  const { notify, stack: toastStack } = useToasts(() => {
    setRouterInitialSection("obsidian");
    setActiveTab("router");
    setWorkspaceOpen(true);
  });
  const {
    files: downloadFiles, loading: downloadsLoading, error: downloadError, weReadImports,
    refresh: refreshDownloads, importToWeRead: importDownloadedToWeRead,
  } = useDownloadedBooks(notify, requestWeReadAuth);

  const openWorkspaceTab = (tab: StudioTab) => {
    if (tab === "bookshelf" || tab === "library") void refreshDownloads();
    setActiveTab(tab);
    setWorkspaceOpen(true);
  };

  const handleLibraryPortalTransition = useCallback(
    (phase: "idle" | "walking" | "opening" | "entering") => {
      if (phase === "walking" || phase === "opening") {
        // Preload 3D bookstore bundle & local book catalog while avatar walks to the walnut door
        void loadBookshopLibraryView();
        void refreshDownloads();
      } else if (phase === "entering") {
        clearPortalVeilTimers();
        setPortalVeil({ phase: "in", direction: "to-library" });
        // Failsafe fade-out in case navigation was interrupted
        portalVeilTimersRef.current.push(
          window.setTimeout(() => {
            setPortalVeil((cur) => (cur ? { ...cur, phase: "out" } : null));
            portalVeilTimersRef.current.push(
              window.setTimeout(() => setPortalVeil(null), 400),
            );
          }, 1500),
        );
      }
    },
    [clearPortalVeilTimers, refreshDownloads],
  );

  const handleCompleteEnterLibrary = useCallback(() => {
    clearPortalVeilTimers();
    setPortalVeil({ phase: "in", direction: "to-library" });
    setBrowserOpen(false);
    setAiOpen(false);
    setActiveTab("library");
    setWorkspaceOpen(true);
    void refreshDownloads();
    portalVeilTimersRef.current.push(
      window.setTimeout(() => {
        setPortalVeil({ phase: "out", direction: "to-library" });
        portalVeilTimersRef.current.push(
          window.setTimeout(() => setPortalVeil(null), 400),
        );
      }, 150),
    );
  }, [clearPortalVeilTimers, refreshDownloads, setActiveTab, setAiOpen, setBrowserOpen, setWorkspaceOpen]);

  const handleReturnFromLibraryWithVeil = useCallback(() => {
    clearPortalVeilTimers();
    playLibraryDoorSfx();
    setPortalVeil({ phase: "in", direction: "to-room" });
    portalVeilTimersRef.current.push(
      window.setTimeout(() => {
        setReaderTarget(null);
        setWorkspaceOpen(false);
        setBrowserOpen(false);
        setAiOpen(false);
        portalVeilTimersRef.current.push(
          window.setTimeout(() => {
            setPortalVeil({ phase: "out", direction: "to-room" });
            portalVeilTimersRef.current.push(
              window.setTimeout(() => setPortalVeil(null), 380),
            );
          }, 130),
        );
      }, 220),
    );
  }, [clearPortalVeilTimers, setAiOpen, setBrowserOpen, setWorkspaceOpen]);

  async function handleBookMetadataChanged(previousPath: string, updatedPath: string, title: string) {
    const files = await refreshDownloads();
    const file = files?.find(item => item.filePath === updatedPath);
    if (!file) return;
    setReaderTabs(tabs => tabs.map(tab => tab.filePath === previousPath ? { ...file, title } : tab));
    setReaderTarget(current => current?.file.filePath === previousPath ? { file } : current);
  }

  function readLocalBook(file: DownloadedBookFile, cfi?: string) {
    minimizedReaderRef.current = null;
    setReaderTabs(tabs => tabs.some(tab => tab.filePath === file.filePath) ? tabs : [...tabs, file]);
    setReaderTarget({ file, cfi });
  }

  async function openHighlightInBook(id: string) {
    try {
      const { file, cfi } = await window.diandian.reader.resolveHighlight(id);
      readLocalBook(file, cfi);
    } catch (error) {
      notify(formatUserError(error, "无法定位这条划线的原文"), "error");
    }
  }

  async function openHighlightInRightBrowser(highlightId: string) {
    setReaderTarget(null);
    setBrowserOpen(true);
    try {
      const res = await window.diandian.library.openHighlightInBrowser(highlightId);
      if (res.mode === "cancelled") return;
      if (res.mode === "book-only") {
        notify(`已在右侧打开《${res.bookTitle}》，未自动匹配到该条划线，可点右侧「笔记」查看`, "info");
      } else if (!res.reusedTab) {
        notify(`已在右侧微信读书定位到《${res.bookTitle}》对应位置`, "success");
      }
    } catch (error) {
      notify(formatUserError(error, "无法在右侧打开这条划线的原文"), "error");
    }
  }

  async function openBookInRightBrowser(bookId: string) {
    setReaderTarget(null);
    setBrowserOpen(true);
    try {
      const res = await window.diandian.library.openBookInBrowser(bookId);
      notify(`已在右侧打开《${res.bookTitle}》`, "info");
    } catch (error) {
      notify(formatUserError(error, "无法在右侧打开这本书"), "error");
    }
  }

  const refreshWorkspaceData = useCallback(async () => {
    try {
      const [bookList, draftList, nbList] = await Promise.all([
        window.diandian.library.listBooks(""),
        window.diandian.drafts.list(),
        window.diandian.notebooks.list(),
      ]);
      setBooks(bookList);
      setDrafts(draftList);
      setNotebooks(nbList);
      setSelectedBookId((prev) => {
        if (prev && bookList.some((b) => b.id === prev)) return prev;
        return bookList[0]?.id ?? null;
      });
      setActiveDraftId((prev) => {
        if (prev && draftList.some((d) => d.id === prev)) return prev;
        return draftList[0]?.id ?? null;
      });
      setActiveNotebookId((prev) => {
        if (prev && nbList.some((n) => n.id === prev)) return prev;
        return nbList[0]?.id ?? null;
      });
    } catch {
      // Ignore transient load error during boot
    }
  }, []);

  useEffect(() => {
    void refreshWorkspaceData();
  }, [refreshWorkspaceData, libraryRefreshSignal]);

  const handleSendQuoteToDraft = useCallback(
    async (data: { quote: string; comment?: string; bookTitle?: string; author?: string }) => {
      const cleanQuote = data.quote.trim();
      const title = cleanQuoteDraftTitle(data.bookTitle, cleanQuote);
      const rawBookLabel = (data.bookTitle || "").trim();
      const showBookHeader = rawBookLabel && !/^(微信读书|豆瓣读书|小红书|微信公众号|新标签页)$/i.test(rawBookLabel);
      const lines = [
        showBookHeader ? `## 摘自《${rawBookLabel}》${data.author ? ` · ${data.author}` : ""}` : "## 读书摘录",
        "",
        `> ${cleanQuote}`,
        "",
      ];
      if (data.comment?.trim()) {
        lines.push("## 我的批注", "", data.comment.trim(), "");
      } else {
        lines.push("## 我的思考", "", "在这里写下你的延伸观点或亲身经历…", "");
      }
      try {
        const created = await window.diandian.drafts.create({
          title,
          kind: "thread",
          authorKind: "human",
          content: lines.join("\n"),
          promptSummary: "从书摘一键写入草稿",
        });
        await refreshWorkspaceData();
        setActiveDraftId(created.id);
        setActiveTab("studio");
        setWorkspaceOpen(true);
        notify("已将这段摘录写入创作草稿", "success");
      } catch (error) {
        notify(error instanceof Error ? error.message : "写入草稿失败", "error");
      }
    },
    [notify, refreshWorkspaceData],
  );

  useEffect(() => {
    void window.diandian.settings.getModel().then(setModelSettings);
    void window.diandian.safety.getMode().then((res) => setSafetyMode(res.mode));
    void window.diandian.browser.getState().then(setBrowserState);
    void window.diandian.pet.getState().then((st) => setPetVisible(st.visible));
    const offBrowser = window.diandian.browser.onStateChanged(setBrowserState);
    const offPet = window.diandian.pet.onStateChanged((st) => setPetVisible(st.visible));
    const offConn = window.diandian.router.onConnectionsChanged((ev) => {
      if (ev.autoSynced && ev.snapshot.zlib.loggedIn) {
        notify(
          `检测到右侧 Z-Library 登录成功，已自动同步书源连接（${ev.origin || ev.snapshot.zlib.currentDomain}）`,
          "success",
        );
      }
    });
    const offQuick = window.diandian.app.onQuickAction((ev) => {
      if (ev.kind === "saved") {
        setLibraryRefreshSignal((n) => n + 1);
        notify(
          ev.deduplicated
            ? `该划线已在《${ev.title}》中，已自动去重`
            : `已存入《${ev.title}》的阅读笔记`,
          "success",
        );
      } else if (ev.kind === "draft") {
        void handleSendQuoteToDraft({
          quote: ev.text,
          comment: ev.comment ?? "",
          bookTitle: ev.title,
          author: ev.author ?? "",
        });
      } else if (ev.kind === "ask") {
        // Like every other "问点点" entry: prefill the composer, the user edits or sends it.
        setPendingPrompt({
          text: `关于《${ev.title}》中我选中的这段话：\n\n「${ev.text}」\n\n请帮我深度解读并给一个延伸反问。`,
        });
        setAiOpen(true);
      }
    });
    return () => {
      offBrowser();
      offPet();
      offConn();
      offQuick();
    };
  }, [notify, handleSendQuoteToDraft]);

  // Native app menu (文件 / 偏好设置) → existing renderer actions.
  const selectedBookIdRef = useRef(selectedBookId);
  selectedBookIdRef.current = selectedBookId;
  useEffect(() => {
    return window.diandian.app.onMenuAction(({ action }) => {
      if (action === "preferences") {
        setRouterInitialSection("router");
        setActiveTab("router");
        setWorkspaceOpen(true);
      } else if (action === "new-book" || action === "import-notes") {
        setActiveTab("notes");
        setLibraryMode("shelf");
        setWorkspaceOpen(true);
        setLibraryMenuCommand({ kind: action, nonce: Date.now() });
      } else if (action === "sync-obsidian") {
        const bookId = selectedBookIdRef.current;
        if (!bookId) {
          setActiveTab("notes");
          setWorkspaceOpen(true);
          notify("请先在「阅读笔记」中选中一本书，再同步到 Obsidian", "info");
          return;
        }
        void window.diandian.obsidian
          .exportBook(bookId)
          .then((res) => notify(res.message, res.status === "conflict" ? "info" : "success"))
          .catch((error: unknown) => notify(error instanceof Error ? error.message : "同步到 Obsidian 失败", "error"));
      } else if (action === "open-downloads") {
        void window.diandian.router
          .openDownloadDir()
          .catch((error: unknown) => notify(error instanceof Error ? error.message : "打开下载目录失败", "error"));
      }
    });
  }, [notify]);

  // Native WebContentsView always sits above HTML overlays; suppress whenever ANY modal, drag, or browser Genie restore runs.
  useEffect(() => {
    void window.diandian.browser.setSuppressed(
      reading
      || settingsOpen
      || accountOpen
      || cookieModalOpen
      || childModalOpen
      || historyImportOpen
      || wereadAuthModal !== null
      || draggingPane !== null
      || browserDragSettling
      || browserGenieRestoring,
    );
  }, [
    reading,
    settingsOpen,
    accountOpen,
    cookieModalOpen,
    childModalOpen,
    historyImportOpen,
    wereadAuthModal,
    draggingPane,
    browserDragSettling,
    browserGenieRestoring,
  ]);

  // Sync browser visibility when user toggles minimize/restore.
  useEffect(() => {
    void window.diandian.browser.setVisible(browserOpen);
  }, [browserOpen]);

  // Launch real-pixel Genie restore flight on the exact frame a veiled pane finishes laying out.
  useLayoutEffect(() => {
    if (pendingRestoreGenieRef.current.size === 0) return;
    const ready: ModulePaneId[] = [];
    for (const id of pendingRestoreGenieRef.current) {
      const isVisibleNow = reading
        ? (id === "ai" ? aiOpen : id === "workspace")
        : paneOpen[id];
      if (isVisibleNow) ready.push(id);
    }
    if (ready.length === 0) return;

    const launched: PaneGenieFlight[] = [];
    for (const id of ready) {
      pendingRestoreGenieRef.current.delete(id);
      const targetEl = reading && id === "workspace" ? readerPaneRef.current : paneRefs.current[id];
      const rawTarget = targetEl?.getBoundingClientRect();
      const dockRect = getDockTargetRect(id);
      if (!rawTarget || rawTarget.width < 20 || rawTarget.height < 20 || !dockRect) {
        setVeiledPanes((prev) => {
          if (!prev[id]) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        continue;
      }
      const paneRect: RectSnapshot = {
        left: rawTarget.left,
        top: rawTarget.top,
        width: rawTarget.width,
        height: rawTarget.height,
      };
      const sourceCanvas =
        paneSnapshotCacheRef.current[id]
        ?? buildFallbackPaneCanvas(paneRect, PANE_LABELS[id], theme === "dark");
      peekDock(900);
      launched.push({
        id: genieFlightSeqRef.current++,
        paneId: id,
        direction: "restore",
        sourceCanvas,
        paneRect,
        dockRect,
        isDark: theme === "dark",
      });
    }

    if (launched.length > 0) {
      setGenieFlights((prev) => {
        const replaced = new Set(launched.map((f) => f.paneId));
        return [...prev.filter((f) => !replaced.has(f.paneId)), ...launched];
      });
    }
  }, [aiOpen, getDockTargetRect, paneOpen, paneOrder, panePixelWidths, peekDock, reading, theme]);

  const preRoomLayoutRef = useRef<{
    workspace: boolean;
    browser: boolean;
    ai: boolean;
    readerTarget: { file: DownloadedBookFile; cfi?: string } | null;
  } | null>(null);
  const [studyFocusRequest, setStudyFocusRequest] = useState<{ view: "laptop"; seq: number } | null>(null);

  const handleOpenStudyTurntable = useCallback(() => {
    if (!isDesktopMode) {
      preRoomLayoutRef.current = {
        workspace: paneOpen.workspace,
        browser: paneOpen.browser,
        ai: paneOpen.ai,
        readerTarget,
      };
      void window.diandian.browser.hideOmniboxSuggestions().catch(() => undefined);
      setReaderTarget(null);
      setWorkspaceOpen(false);
      setBrowserOpen(false);
      setAiOpen(false);
    }
    setStudyFocusRequest((prev) => ({ view: "laptop", seq: (prev?.seq ?? 0) + 1 }));
  }, [
    isDesktopMode,
    paneOpen.ai,
    paneOpen.browser,
    paneOpen.workspace,
    readerTarget,
    setAiOpen,
    setBrowserOpen,
    setWorkspaceOpen,
  ]);

  const handleToggleStudyRoom = useCallback(() => {
    if (isDesktopMode) {
      const saved = preRoomLayoutRef.current;
      preRoomLayoutRef.current = null;
      if (saved?.readerTarget) {
        setReaderTarget(saved.readerTarget);
        setAiOpen(saved.ai);
        return;
      }
      if (saved && (saved.workspace || saved.browser || saved.ai)) {
        setWorkspaceOpen(saved.workspace);
        setBrowserOpen(saved.browser);
        setAiOpen(saved.ai);
        return;
      }
      openPaneWithGenie("workspace");
      return;
    }
    preRoomLayoutRef.current = {
      workspace: paneOpen.workspace,
      browser: paneOpen.browser,
      ai: paneOpen.ai,
      readerTarget,
    };
    void window.diandian.browser.hideOmniboxSuggestions().catch(() => undefined);
    setStudyFocusRequest(null);
    setReaderTarget(null);
    setWorkspaceOpen(false);
    setBrowserOpen(false);
    setAiOpen(false);
  }, [
    isDesktopMode,
    openPaneWithGenie,
    paneOpen.ai,
    paneOpen.browser,
    paneOpen.workspace,
    readerTarget,
    setAiOpen,
    setBrowserOpen,
    setWorkspaceOpen,
  ]);

  // Keyboard shortcuts: Cmd/Ctrl + \ toggles browser, Cmd/Ctrl + B toggles left rail,
  // Cmd/Ctrl + Shift + B toggles workspace, Cmd/Ctrl + Shift + H toggles 3D Study Room, Cmd/Ctrl + L toggles AI pane.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        if (reading) {
          setReaderTarget(null);
          openPaneWithGenie("browser");
          return;
        }
        togglePaneWithGenie("browser");
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        if (reading) {
          void minimizeReaderWithGenie();
          return;
        }
        togglePaneWithGenie("workspace");
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "h") {
        e.preventDefault();
        handleToggleStudyRoom();
      } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setRailOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        togglePaneWithGenie("ai");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleToggleStudyRoom, minimizeReaderWithGenie, openPaneWithGenie, reading, setRailOpen, togglePaneWithGenie]);

  const handleDockTogglePane = useCallback(
    (id: ModulePaneId) => {
      if (reading) {
        if (id === "ai") {
          togglePaneWithGenie("ai");
          return;
        }
        if (id === "workspace") {
          void minimizeReaderWithGenie();
          return;
        }
        setReaderTarget(null);
        openPaneWithGenie("browser");
        return;
      }
      togglePaneWithGenie(id);
    },
    [minimizeReaderWithGenie, openPaneWithGenie, reading, togglePaneWithGenie],
  );

  const handleSaveReplyAsDraft = async (content: string): Promise<string | null> => {
    const activeTabNow = browserState?.tabs.find((t) => t.id === browserState.activeTabId) ?? null;
    const prepared = prepareDraftFromAssistantReply(content, {
      bookHint: readerTarget ? readerTitle : selectedBook?.title ?? null,
      pageTitle: !readerTarget && activeTabNow && !isStartPageTabUrl(activeTabNow.url) ? activeTabNow.title : null,
    });
    const matchedBook = prepared.bookTitle
      ? books.find(
          (b) =>
            b.title === prepared.bookTitle
            || b.title.includes(prepared.bookTitle!)
            || prepared.bookTitle!.includes(b.title),
        )
      : undefined;
    try {
      const created = await window.diandian.drafts.create({
        title: prepared.title,
        kind: prepared.kind,
        ...(matchedBook ? { bookId: matchedBook.id } : {}),
        authorKind: "ai",
        content: prepared.content,
        promptSummary: "从共读对话一键沉淀（已自动去除对话寒暄）",
      });
      setActiveDraftId(created.id);
      setActiveTab("studio");
      setWorkspaceOpen(true);
      void refreshWorkspaceData();
      notify(`已存入创作工作台：《${created.title}》`, "success");
      return created.id;
    } catch (error) {
      notify(error instanceof Error ? error.message : "保存草稿失败", "error");
      return null;
    }
  };

  const handleOpenDraftFromChat = (draftId: string) => {
    setActiveDraftId(draftId);
    setActiveTab("studio");
    setWorkspaceOpen(true);
  };

  const handleSelectSafety = useCallback(
    async (mode: SafetyMode) => {
      try {
        const res = await window.diandian.safety.setMode(mode);
        setSafetyMode(res.mode);
        const label = res.mode === "plan" ? "只读规划" : res.mode === "auto" ? "全自动工作流" : "安全确认";
        notify(`工具执行守卫已切换为「${label}」（实时生效）`, "success");
      } catch (error) {
        notify(error instanceof Error ? error.message : "切换安全模式失败", "error");
      }
    },
    [notify],
  );

  const handleSelectModel = useCallback(
    async (nextModelId: string) => {
      if (!modelSettings) return;
      const trimmed = nextModelId.trim();
      if (!trimmed || trimmed === modelSettings.model) return;
      try {
        const saved = await window.diandian.settings.saveModel({
          provider: modelSettings.provider,
          model: trimmed,
          baseUrl: modelSettings.baseUrl,
        });
        setModelSettings(saved);
        notify(`已切换模型为 ${saved.model}`, "success");
      } catch (error) {
        notify(error instanceof Error ? error.message : "切换模型失败", "error");
      }
    },
    [modelSettings, notify],
  );

  const handleSendToChat = (prompt: string, autoSend = false, standalone = false) => {
    setPendingPrompt({ text: prompt, autoSend, standalone });
    setAiOpen(true);
  };

  const {
    openUrl: handleOpenBrowserUrl, openSiteUrl: handleOpenSiteUrl, openQuickSite: handleOpenQuickSite,
  } = useBrowserNavigation({
    browserState,
    showBrowser: () => {
      setReaderTarget(null);
      setBrowserOpen(true);
    },
    notify,
  });

  const selectedBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? null,
    [books, selectedBookId],
  );

  const selectedDraft = useMemo(
    () => drafts.find((d) => d.id === activeDraftId) ?? null,
    [drafts, activeDraftId],
  );

  const selectedNotebook = useMemo(
    () => notebooks.find((n) => n.id === activeNotebookId) ?? null,
    [notebooks, activeNotebookId],
  );

  const handleCreateNotebook = async (
    input: string | { name: string; icon?: string; description?: string; openAfter?: boolean },
  ): Promise<boolean> => {
    const payload = typeof input === "string" ? { name: input } : input;
    const cleanName = payload.name.trim();
    if (!cleanName) return false;
    const shouldOpen = payload.openAfter ?? true;
    try {
      const created = await window.diandian.notebooks.create({
        name: cleanName,
        icon: payload.icon?.trim() || "✦",
        description: payload.description?.trim() || undefined,
      });
      await refreshWorkspaceData();
      if (shouldOpen) {
        setActiveNotebookId(created.id);
        setActiveTab("notebook");
        setWorkspaceOpen(true);
      }
      notify(`已新建主题档案袋「${created.name}」`, "success");
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "新建主题空间失败", "error");
      return false;
    }
  };

  const handleAddNotebookItem = async (
    notebookId: string,
    item: { itemKind: NotebookItemKind; itemRef: string; title: string; meta?: string },
  ) => {
    try {
      await window.diandian.notebooks.addItem({ notebookId, ...item });
      await refreshWorkspaceData();
      notify(`已将「${item.title}」收入主题空间`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "添加素材失败", "error");
    }
  };

  const handleRemoveNotebookItem = async (notebookId: string, itemId: string) => {
    try {
      await window.diandian.notebooks.removeItem(notebookId, itemId);
      await refreshWorkspaceData();
    } catch (error) {
      notify(error instanceof Error ? error.message : "移除失败", "error");
    }
  };

  const handleDeleteNotebook = async (notebookId: string) => {
    try {
      await window.diandian.notebooks.delete(notebookId);
      await refreshWorkspaceData();
      if (activeTab === "notebook" && activeNotebookId === notebookId) {
        setActiveTab("discover");
      }
      notify("主题档案袋已删除", "info");
    } catch (error) {
      notify(error instanceof Error ? error.message : "删除失败", "error");
    }
  };

  const breadcrumbDetail = useMemo(() => {
    if (activeTab === "notes") {
      return libraryMode === "collision" ? "跨书观点碰撞" : selectedBook?.title || null;
    }
    if (activeTab === "studio") {
      return selectedDraft?.title || "草稿箱";
    }
    if (activeTab === "notebook") {
      return selectedNotebook?.name || "主题空间";
    }
    return null;
  }, [activeTab, libraryMode, selectedBook?.title, selectedDraft?.title, selectedNotebook?.name]);

  const activeBrowserTab = useMemo(
    () => browserState?.tabs.find((t) => t.id === browserState.activeTabId) ?? null,
    [browserState?.tabs, browserState?.activeTabId],
  );

  // Dynamic Surf-style "Active Context" chip automatically attached inside the AI drawer
  const autoContext = useMemo<ContextAttachment | null>(() => {
    if (readerTarget) {
      return { id: `reader:${readerTarget.file.filePath}`, kind: "reader", label: `《${readerTitle}》` };
    }
    if (workspaceOpen && activeTab === "notebook" && selectedNotebook) {
      return {
        id: `notebook:${selectedNotebook.id}`,
        kind: "notebook",
        label: `主题：${selectedNotebook.name.slice(0, 14)} (${selectedNotebook.items.length})`,
        promptSummary: buildNotebookPromptSummary(selectedNotebook),
      };
    }
    if (workspaceOpen && activeTab === "studio" && selectedDraft) {
      return {
        id: `draft:${selectedDraft.id}`,
        kind: "draft",
        label: `草稿：${selectedDraft.title.slice(0, 16)}`,
      };
    }
    if (workspaceOpen && activeTab === "notes" && selectedBook) {
      return {
        id: `book:${selectedBook.id}`,
        kind: "book",
        label: `《${selectedBook.title.slice(0, 15)}》`,
      };
    }
    if (browserOpen && activeBrowserTab && !isStartPageTabUrl(activeBrowserTab.url)) {
      const cleanedTitle = (activeBrowserTab.title || "阅读页")
        .replace(/\s*[-–—|]\s*(微信读书|WeRead|豆瓣读书|豆瓣|小红书|知乎|哔哩哔哩).*$/i, "")
        .replace(/^《|》$/g, "")
        .split(/\s+[-–—]\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 2)
        .join(" · ");
      const compactTitle =
        cleanedTitle.length > 20 ? `${cleanedTitle.slice(0, 19).replace(/[·\-—\s]+$/, "")}…` : cleanedTitle;
      return {
        id: `web:${activeBrowserTab.id}`,
        kind: "web",
        label: `当前页：${compactTitle || "阅读页"}`,
        meta: activeBrowserTab.url,
      };
    }
    return null;
  }, [
    readerTarget,
    readerTitle,
    workspaceOpen,
    activeTab,
    selectedNotebook,
    selectedDraft,
    selectedBook,
    browserOpen,
    activeBrowserTab,
  ]);

  const navItems: SurfRailNavItem[] = [
    { id: "discover", label: TAB_LABELS.discover, icon: <IconSearch size={15} /> },
    { id: "bookshelf", label: TAB_LABELS.bookshelf, icon: <IconBookOpen size={15} />, count: downloadError ? undefined : downloadFiles?.length },
    { id: "library", label: TAB_LABELS.library, icon: <IconLibrary size={15} /> },
    { id: "notes", label: TAB_LABELS.notes, icon: <IconSquarePen size={15} />, count: books.length || undefined },
    { id: "studio", label: TAB_LABELS.studio, icon: <IconPenLine size={15} />, count: drafts.length || undefined },
    { id: "router", label: TAB_LABELS.router, icon: <IconCompass size={15} /> },
  ];


  const aiBeforeReader = paneOrder.indexOf("ai") < paneOrder.indexOf("workspace");
  const canMinimizeVisible = true;
  const firstVisiblePane = visiblePanes[0] ?? null;

  const getPaneStyle = (id: ModulePaneId): React.CSSProperties => {
    if (reading) {
      if (id !== "ai" || !aiOpen) return { display: "none" };
      const readerAiWidth = Math.max(320, Math.min(540, panePixelWidths.ai || 380));
      return {
        display: "flex",
        order: aiBeforeReader ? 0 : 2,
        width: `${readerAiWidth}px`,
        flex: "0 0 auto",
      };
    }
    if (!paneOpen[id]) return { display: "none" };
    const visIdx = visiblePanes.indexOf(id);
    if (visIdx === -1) return { display: "none" };
    if (visiblePanes.length === 1) {
      return { display: "flex", order: 0, flex: "1 1 0", width: "auto" };
    }
    const isLast = visIdx === visiblePanes.length - 1;
    return {
      display: "flex",
      order: visIdx * 2,
      ...(isLast
        ? { flex: "1 1 0", width: "auto", minWidth: 0 }
        : { width: `${panePixelWidths[id]}px`, flex: "0 0 auto" }),
    };
  };

  const browserLayoutKey = [
    paneOrder.join(","),
    visiblePanes.join(","),
    panePixelWidths.workspace,
    panePixelWidths.browser,
    panePixelWidths.ai,
    railOpen ? railWidth : 0,
    browserBoundsNonce,
  ].join("|");

  return (
    <StudyMusicProvider
      theme={theme}
      inStudyRoom={isDesktopMode}
      onOpenStudyTurntable={handleOpenStudyTurntable}
      onNotify={notify}
    >
    <div className="app-shell">
      {/* 1. Far-Left Resizable Frosted Cloud-Blue Surf Sidebar (full-height, unchanged style) */}
      {railOpen && (
          <SurfRail
            width={railWidth}
            drag={railDrag}
            onResetWidth={() => setRailWidth(DEFAULT_RAIL_WIDTH)}
            navItems={navItems}
            activeTab={!reading && workspaceOpen ? activeTab : null}
            onOpenTab={openWorkspaceTab}
            notebooks={notebooks}
            activeNotebookId={!reading && workspaceOpen && activeTab === "notebook" ? activeNotebookId : null}
            onSelectNotebook={(id) => {
              setActiveNotebookId(id);
              setActiveTab("notebook");
              setWorkspaceOpen(true);
            }}
            onCreateNotebook={handleCreateNotebook}
            readerTabs={readerTabs}
            currentReaderPath={readerTarget?.file.filePath ?? null}
            onReadBook={(file) => readLocalBook(file)}
            onCloseReaderTab={(file) => {
              setReaderTabs(tabs => tabs.filter(tab => tab.filePath !== file.filePath));
              if (readerTarget?.file.filePath === file.filePath) {
                openWorkspaceTab(activeTab === "library" ? "library" : "bookshelf");
              }
            }}
            browserState={browserState}
            currentBrowserTabId={!reading && browserOpen ? browserState?.activeTabId ?? null : null}
            onSelectBrowserTab={(id) => {
              setReaderTarget(null);
              setBrowserOpen(true);
              void window.diandian.browser.selectTab(id);
            }}
            onCloseBrowserTab={(id) => void window.diandian.browser.closeTab(id)}
            onNewBrowserTab={() => void handleOpenBrowserUrl(undefined, true)}
            onOpenQuickSite={(site) => void handleOpenQuickSite(site)}
            petVisible={petVisible}
            inStudyRoom={isDesktopMode}
            onTogglePet={() => void window.diandian.pet.toggle()}
            onOpenModelSettings={() => setSettingsOpen(true)}
          />
        )}

        {/* 2. Modular Tiling Main Stage (or 3D Study Desktop when all windows are minimized) */}
        <main ref={stageRef} className={`main-stage ${railOpen ? "" : "rail-collapsed"}`}>
          {isDesktopMode && (
            <StudyDesktop
              theme={theme}
              railOpen={railOpen}
              dockVisible={dockVisible}
              genieActive={genieFlights.length > 0}
              focusRequest={studyFocusRequest}
              onConsumeFocusRequest={() => setStudyFocusRequest(null)}
              books={books}
              downloadFiles={downloadFiles ?? []}
              drafts={drafts}
              notebooks={notebooks}
              activeBrowserTab={activeBrowserTab}
              onToggleTheme={handleLampThemeChange}
              onReadLocalBook={(file) => readLocalBook(file)}
              onOpenNotesBook={(bookId) => {
                setSelectedBookId(bookId);
                setLibraryMode("shelf");
                setActiveTab("notes");
                openPaneWithGenie("workspace");
              }}
              onAskBook={(title, author) => {
                setPendingPrompt({
                  text: `我想聊聊《${title}》${author ? `（${author}）` : ""}，请结合我本地的阅读笔记或这本书的核心脉络，给我一个值得深入思考的切入点。`,
                });
                openPaneWithGenie("ai");
              }}
              onOpenNotebook={(notebookId) => {
                setActiveNotebookId(notebookId);
                setActiveTab("notebook");
                openPaneWithGenie("workspace");
              }}
              onCreateNotebook={(payload) => handleCreateNotebook({ ...payload, openAfter: false })}
              onAddNotebookItem={handleAddNotebookItem}
              onRemoveNotebookItem={handleRemoveNotebookItem}
              onDeleteNotebook={handleDeleteNotebook}
              onOpenDraftById={(draftId) => {
                setActiveDraftId(draftId);
                setActiveTab("studio");
                openPaneWithGenie("workspace");
              }}
              onOpenWebUrl={(url) => {
                void handleOpenBrowserUrl(url, false);
                openPaneWithGenie("browser");
              }}
              onAskNotebook={(nb) => {
                handleSendToChat(
                  `请基于主题空间「${nb.name}」的关联素材：\n${buildNotebookPromptSummary(nb)}\n\n帮我做一次跨书与跨素材的结构化整合，梳理核心共识、矛盾观点，并给出一个适合写成深度长文或小红书干货的切入角度。`,
                  false,
                );
                openPaneWithGenie("ai");
              }}
              onOpenDiscover={() => {
                setActiveTab("discover");
                openPaneWithGenie("workspace");
              }}
              onOpenLibrary={handleCompleteEnterLibrary}
              onLibraryPortalTransition={handleLibraryPortalTransition}
              onOpenBrowser={() => openPaneWithGenie("browser")}
              onOpenDrafts={() => {
                setActiveTab("studio");
                openPaneWithGenie("workspace");
              }}
              onOpenNotes={() => {
                setActiveTab("notes");
                openPaneWithGenie("workspace");
              }}
              onOpenAi={() => openPaneWithGenie("ai")}
              onRefreshDownloads={refreshDownloads}
              onBookMetadataChanged={handleBookMetadataChanged}
              onSendToChat={(prompt, autoSend) => handleSendToChat(prompt, autoSend)}
              onOpenSiteUrl={(url) => void handleOpenSiteUrl(url)}
              onOpenRouterSettings={() => {
                setRouterInitialSection("router");
                setActiveTab("router");
                openPaneWithGenie("workspace");
              }}
              onRequestWeReadAuth={requestWeReadAuth}
              onNotify={notify}
            />
          )}

          {/* Module A: Workspace Column (permanently mounted to preserve discover/drafts state) */}
          <div
            ref={(el) => { paneRefs.current.workspace = el; }}
            className={`modular-pane is-workspace-pane ${draggingPane === "workspace" ? "is-dragging-live" : ""} ${veiledPanes.workspace ? "is-genie-veiled" : ""}`}
            style={getPaneStyle("workspace")}
          >
            <div className="workspace-column">
              <WorkspaceTopbar
                padTrafficLights={!railOpen && firstVisiblePane === "workspace"}
                activeTab={activeTab}
                breadcrumbDetail={breadcrumbDetail}
                canMoveLeft={canMovePane(paneOrder, "workspace", -1, paneOpen)}
                canMoveRight={canMovePane(paneOrder, "workspace", 1, paneOpen)}
                canMinimize={canMinimizeVisible}
                onSelectTab={setActiveTab}
                onMoveLeft={() => movePaneSmooth("workspace", -1)}
                onMoveRight={() => movePaneSmooth("workspace", 1)}
                onMinimize={() => void minimizePaneWithGenie("workspace")}
                onDragStart={handlePaneDragStart}
              />

          {/* Body Row: Full-Width Active Canvas */}
          <div className="surf-body-row">
            <div className="surf-canvas-shell">
              {/* Warm Tungsten Aura Bloom Synchronized With Lamp Toggle */}
              {lampPulse && (
                <div
                  key={lampPulse.id}
                  className={`lamp-light-burst ${lampPulse.mode === "on" ? "is-on" : "is-off"}`}
                  aria-hidden="true"
                />
              )}

              {/* Ceiling-Mounted Tactile Pull-Cord Reading Lamp (Light <-> Dark Theme Switch) */}
              <div
                ref={lampDockRef}
                className="theme-lamp-dock"
                title={theme === "light" ? "拉绳关灯 · 切换暗黑夜读模式" : "拉绳开灯 · 切换云蓝白昼模式"}
              >
                <PullCordLamp
                  size="fill"
                  shade="dome"
                  bulb="clear"
                  finish="theme"
                  cord={0.85}
                  warmth={2650}
                  sound
                  on={theme === "light"}
                  onChange={handleLampThemeChange}
                  label={theme === "light" ? "拉绳关灯切换夜间模式" : "拉绳开灯切换白昼模式"}
                />
              </div>

              <div style={{ display: activeTab === "discover" ? "flex" : "none", flexDirection: "column", height: "100%" }}>
                <DiscoverView
                  onDownloadComplete={refreshDownloads}
                  onBookMetadataChanged={handleBookMetadataChanged}
                  onOpenDownloadLibrary={() => openWorkspaceTab("bookshelf")}
                  onSendToChat={(prompt, autoSend) => handleSendToChat(prompt, autoSend)}
                  onOpenBrowserUrl={(url, newTab) => void handleOpenBrowserUrl(url, newTab)}
                  onOpenSiteUrl={(url) => void handleOpenSiteUrl(url)}
                  onEnsureBrowserOpen={() => setBrowserOpen(true)}
                  onOpenRouterSettings={() => {
                    setRouterInitialSection("router");
                    setActiveTab("router");
                  }}
                  onRequestWeReadAuth={requestWeReadAuth}
                  externalSearchRequest={discoverSearchRequest}
                  onNotify={notify}
                />
              </div>

              {activeTab === "bookshelf" && (
                <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                  <DownloadedBooksView
                    files={downloadFiles ?? []}
                    loading={downloadsLoading}
                    error={downloadError}
                    onRefresh={refreshDownloads}
                    onDiscover={() => setActiveTab("discover")}
                    onOpenHistoryImport={() => setHistoryImportOpen(true)}
                    onRead={readLocalBook}
                    imports={weReadImports}
                    onImport={importDownloadedToWeRead}
                    onOpenWeReadShelf={() => void handleOpenBrowserUrl(WEREAD_SHELF_URL)}
                    enableWeReadShelf
                    onOpenWeReadBook={(wereadBookId) => {
                      setReaderTarget(null);
                      setBrowserOpen(true);
                      void window.diandian.library.openWeReadBookInBrowser(wereadBookId).catch((err) => {
                        notify(formatUserError(err, "打开微信读书书目失败"), "error");
                      });
                    }}
                    onOpenNotesBook={(bookId) => {
                      setSelectedBookId(bookId);
                      setLibraryMode("shelf");
                      setActiveTab("notes");
                    }}
                    onDataChanged={() => {
                      setLibraryRefreshSignal((v) => v + 1);
                      void refreshWorkspaceData();
                    }}
                    onOpenConnections={() => {
                      setRouterInitialSection("router");
                      openWorkspaceTab("router");
                    }}
                    onNotify={notify}
                  />
                </div>
              )}

              {workspaceOpen && activeTab === "library" && (
                <Suspense fallback={null}>
                  <LazyBookshopLibraryView
                    theme={theme}
                    books={books}
                    onRead={readLocalBook}
                    onOpenNotesBook={(bookId) => {
                      setSelectedBookId(bookId);
                      setLibraryMode("shelf");
                      setActiveTab("notes");
                    }}
                    onAskBook={(title, author) => {
                      setPendingPrompt({
                        text: `我想聊聊《${title}》${author ? `（${author}）` : ""}，请结合我本地的阅读笔记或这本书的核心脉络，给我一个值得深入思考的切入点。`,
                      });
                      setAiOpen(true);
                    }}
                    files={downloadFiles ?? []}
                    loading={downloadsLoading}
                    error={downloadError}
                    onRefresh={refreshDownloads}
                    onDiscover={() => setActiveTab("discover")}
                    onSearchInDiscover={(q) => {
                      setDiscoverSearchRequest((prev) => ({ query: q, seq: (prev?.seq ?? 0) + 1 }));
                      setActiveTab("discover");
                    }}
                    onOpenHistoryImport={() => setHistoryImportOpen(true)}
                    imports={weReadImports}
                    onImport={importDownloadedToWeRead}
                    onOpenWeReadShelf={() => void handleOpenBrowserUrl(WEREAD_SHELF_URL)}
                    onOpenConnections={() => {
                      setRouterInitialSection("router");
                      openWorkspaceTab("router");
                    }}
                    onReturnToStudyRoom={handleReturnFromLibraryWithVeil}
                    onNotify={notify}
                  />
                </Suspense>
              )}

              {activeTab === "notes" && (
                <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                  <LibraryView
                    onOpenOriginal={openHighlightInBook}
                    onOpenHighlightInBrowser={openHighlightInRightBrowser}
                    onOpenBookInBrowser={openBookInRightBrowser}
                    refreshSignal={libraryRefreshSignal}
                    selectedBookId={selectedBookId}
                    onSelectBookId={setSelectedBookId}
                    viewMode={libraryMode}
                    onViewModeChange={setLibraryMode}
                    onDataChanged={() => void refreshWorkspaceData()}
                    onModalToggle={setChildModalOpen}
                    onSendToChat={(p, options) => handleSendToChat(p, false, options?.standalone)}
                    onSendToDraft={(data) => void handleSendQuoteToDraft(data)}
                    onNotify={notify}
                    menuCommand={libraryMenuCommand}
                    onMenuCommandHandled={clearLibraryMenuCommand}
                  />
                </div>
              )}

              {activeTab === "studio" && (
                <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                  <StudioView
                    activeDraftId={activeDraftId}
                    onSelectDraftId={setActiveDraftId}
                    onDataChanged={() => void refreshWorkspaceData()}
                    onModalToggle={setChildModalOpen}
                    onSendToChat={(p) => handleSendToChat(p, false)}
                    onOpenBrowserUrl={(url) => void handleOpenBrowserUrl(url)}
                    onNotify={notify}
                  />
                </div>
              )}

              {activeTab === "notebook" && selectedNotebook && (
                <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                  <NotebookView
                    notebook={selectedNotebook}
                    books={books}
                    drafts={drafts}
                    activeBrowserTab={activeBrowserTab}
                    theme={theme}
                    onAddItem={handleAddNotebookItem}
                    onRemoveItem={handleRemoveNotebookItem}
                    onDeleteNotebook={handleDeleteNotebook}
                    onOpenBook={(bookId) => {
                      setSelectedBookId(bookId);
                      setLibraryMode("shelf");
                      setActiveTab("notes");
                    }}
                    onOpenDraft={(draftId) => {
                      setActiveDraftId(draftId);
                      setActiveTab("studio");
                    }}
                    onOpenWebUrl={(url) => void handleOpenBrowserUrl(url, false)}
                    onAskNotebook={(nb) => {
                      handleSendToChat(
                        `请基于主题空间「${nb.name}」的关联素材：\n${buildNotebookPromptSummary(nb)}\n\n帮我做一次跨书与跨素材的结构化整合，梳理核心共识、矛盾观点，并给出一个适合写成深度长文或小红书干货的切入角度。`,
                        false,
                      );
                    }}
                  />
                </div>
              )}

              {activeTab === "router" && (
                <RouterView
                  initialSection={routerInitialSection}
                  onBookMetadataChanged={handleBookMetadataChanged}
                  onModalToggle={setChildModalOpen}
                  onEnsureBrowserOpen={() => setBrowserOpen(true)}
                  onPreviewStudyDesktop={() => {
                    setReaderTarget(null);
                    setWorkspaceOpen(false);
                    setBrowserOpen(false);
                    setAiOpen(false);
                  }}
                  onRequestWeReadAuth={requestWeReadAuth}
                  onNotify={notify}
                />
              )}
            </div>
          </div>
            </div>
          </div>

          {/* Local EPUB Reader (replaces Workspace & Browser when active, still pairs with AI) */}
          {readerTarget && (
            <div
              ref={readerPaneRef}
              className={`modular-pane is-reader-pane ${!railOpen && !(aiOpen && aiBeforeReader) ? "is-first-pane" : "not-first-pane"} ${veiledPanes.workspace ? "is-genie-veiled" : ""}`}
              style={{ order: aiOpen && aiBeforeReader ? 2 : 0, flex: "1 1 0" }}
            >
              <LocalReader
                key={readerTarget.file.filePath}
                file={readerTarget.file}
                railOpen={railOpen}
                onToggleRail={() => setRailOpen(open => !open)}
                modelSettings={modelSettings}
                onOpenModelSettings={() => setSettingsOpen(true)}
                initialLocator={readerTarget.cfi}
                onTitle={updateReaderTitle}
                onBack={() => openWorkspaceTab(activeTab === "library" ? "library" : "bookshelf")}
                onMinimize={() => void minimizeReaderWithGenie()}
                onAsk={(quote, title) => handleSendToChat(`我在读《${title}》时选中了这段话：\n\n「${quote}」\n\n请帮我解读这段话。`, false)}
                onNotesChanged={() => setLibraryRefreshSignal(n => n + 1)}
              />
            </div>
          )}

          {/* Module B: Native Reading Browser Pane */}
          <div
            ref={(el) => { paneRefs.current.browser = el; }}
            className={`modular-pane is-browser-pane ${draggingPane === "browser" ? "is-dragging-live" : ""} ${veiledPanes.browser ? "is-genie-veiled" : ""}`}
            style={getPaneStyle("browser")}
          >
            {browserOpen && !reading && (
              <BrowserPane
                browserState={browserState}
                layoutKey={browserLayoutKey}
                dockVisible={dockVisible}
                genieRestoring={browserGenieRestoring}
                genieHoldBounds={browserGenieHoldBounds}
                dragPreviewDataUrl={draggingPane !== null || browserDragSettling ? browserDragPreview : null}
                padTrafficLights={!railOpen && firstVisiblePane === "browser"}
                canMoveLeft={canMovePane(paneOrder, "browser", -1, paneOpen)}
                canMoveRight={canMovePane(paneOrder, "browser", 1, paneOpen)}
                canMinimize={canMinimizeVisible}
                onMoveLeft={() => movePaneSmooth("browser", -1)}
                onMoveRight={() => movePaneSmooth("browser", 1)}
                onMinimize={() => void minimizePaneWithGenie("browser")}
                onDragStart={handlePaneDragStart}
                onOpenCookieImport={() => setCookieModalOpen(true)}
                onOpenRouterSettings={() => {
                  setRouterInitialSection("router");
                  setActiveTab("router");
                  setWorkspaceOpen(true);
                }}
                onNotify={notify}
              />
            )}
          </div>

          {/* Module C: AI Co-Reading Pane (permanently mounted so streams survive minimize & reorder) */}
          <aside
            ref={(el) => { paneRefs.current.ai = el; }}
            className={`modular-pane is-ai-pane ${draggingPane === "ai" ? "is-dragging-live" : ""} ${veiledPanes.ai ? "is-genie-veiled" : ""}`}
            style={getPaneStyle("ai")}
            aria-label="问点点 AI 共读模块"
          >
            <LeftWorkspace
              books={books}
              drafts={drafts}
              browserState={reading ? null : browserState}
              modelSettings={modelSettings}
              safetyMode={safetyMode}
              autoContext={autoContext}
              pendingPrompt={pendingPrompt}
              padTrafficLights={reading ? !railOpen && aiOpen && aiBeforeReader : !railOpen && firstVisiblePane === "ai"}
              canMoveLeft={reading ? !aiBeforeReader : canMovePane(paneOrder, "ai", -1, paneOpen)}
              canMoveRight={reading ? aiBeforeReader : canMovePane(paneOrder, "ai", 1, paneOpen)}
              canMinimize={reading ? true : canMinimizeVisible}
              onMoveLeft={() =>
                reading ? reorderPaneSmooth("ai", "workspace", "before") : movePaneSmooth("ai", -1)
              }
              onMoveRight={() =>
                reading ? reorderPaneSmooth("ai", "workspace", "after") : movePaneSmooth("ai", 1)
              }
              onMinimize={() => void minimizePaneWithGenie("ai")}
              onDragStart={handlePaneDragStart}
              onRunningChange={setAiRunning}
              onConsumePendingPrompt={() => setPendingPrompt(null)}
              onClose={() => void minimizePaneWithGenie("ai")}
              onOpenSettings={() => setSettingsOpen(true)}
              onSelectModel={(modelId) => handleSelectModel(modelId)}
              onSelectSafety={(mode) => void handleSelectSafety(mode)}
              onSaveAsDraft={(text) => handleSaveReplyAsDraft(text)}
              onOpenDraft={handleOpenDraftFromChat}
              onNotify={notify}
            />
          </aside>

          {/* Dynamic Split Handles between adjacent visible modular panes (CSS order 1 & 3) */}
          {!reading && visiblePanes.length >= 2 && (
            <div
              {...startPairDragProps(0, visiblePanes[0]!, visiblePanes[1]!)}
              className={`split-handle ${handle0Dragging ? "dragging" : ""}`}
              style={{ order: 1 }}
              onDoubleClick={resetWeights}
              title="拖动调整相邻窗口宽度（拖至边缘可收起到底栏，双击恢复默认比例）"
            />
          )}
          {!reading && visiblePanes.length === 3 && (
            <div
              {...startPairDragProps(1, visiblePanes[1]!, visiblePanes[2]!)}
              className={`split-handle ${handle1Dragging ? "dragging" : ""}`}
              style={{ order: 3 }}
              onDoubleClick={resetWeights}
              title="拖动调整相邻窗口宽度（拖至边缘可收起到底栏，双击恢复默认比例）"
            />
          )}
          {reading && aiOpen && <div className="split-handle is-static" style={{ order: 1 }} aria-hidden="true" />}
      </main>

      {/* Auto-Hide Floating macOS Icon Dock (hidden by default everywhere, rises on bottom hover) */}
      <WorkspaceDock
        visible={dockVisible}
        inStudyRoom={isDesktopMode}
        railOpen={railOpen}
        paneOrder={paneOrder}
        paneOpen={paneOpen}
        activeTab={activeTab}
        readingLocalBook={reading}
        browserTitle={
          activeBrowserTab && !isStartPageTabUrl(activeBrowserTab.url) ? activeBrowserTab.title : undefined
        }
        browserUrl={activeBrowserTab?.url}
        browserFavicon={activeBrowserTab?.faviconUrl}
        aiRunning={aiRunning}
        registerDockItemRef={registerDockItemRef}
        onHotzoneEnter={handleDockHotzoneEnter}
        onDockMouseEnter={handleDockHotzoneEnter}
        onDockMouseLeave={handleDockMouseLeave}
        onDockDragStateChange={setDockIconDragging}
        onToggleStudyRoom={handleToggleStudyRoom}
        onToggleRail={() => setRailOpen((v) => !v)}
        onTogglePane={handleDockTogglePane}
        onReorderPane={reorderPaneSmooth}
      />

      {draggingPane !== null && <div className="pane-drag-shield" aria-hidden="true" />}
      <PaneGenieLayer flights={genieFlights} onComplete={handleGenieComplete} />

      {portalVeil && (
        <div
          className={`portal-transition-veil is-${portalVeil.phase} ${theme === "dark" ? "is-night" : "is-day"}`}
          aria-hidden="true"
        >
          <div className="portal-transition-badge">
            <span className="portal-transition-glyph">✦</span>
            <span>{portalVeil.direction === "to-library" ? "点点阳光图书馆" : "点点书房"}</span>
          </div>
        </div>
      )}

      {accountOpen && (
        <AccountDialog
          onClose={() => setAccountIntent(null)}
          onSignedIn={accountIntent === "resume" ? (notice) => {
            setAccountIntent(null);
            notify(notice, "success");
          } : undefined}
        />
      )}
      <SettingsModal
        open={settingsOpen}
        initial={modelSettings}
        onClose={() => setSettingsOpen(false)}
        onSaved={(saved) => {
          setModelSettings(saved);
          notify("模型设置已保存", "success");
        }}
      />

      {historyImportOpen && (
        <ZlibHistoryImport onClose={() => setHistoryImportOpen(false)} onImported={refreshDownloads} />
      )}

      <CookieImportModal
        open={cookieModalOpen}
        activeAccountLabel={
          browserState?.accounts.find((a) => a.id === browserState.activeAccountId)?.label ?? "主账号"
        }
        onClose={() => setCookieModalOpen(false)}
        onNotify={notify}
      />

      <WeReadQrModal
        open={wereadAuthModal !== null}
        pendingBookTitle={wereadAuthModal?.bookTitle ?? null}
        expiredRetry={wereadAuthModal?.expired}
        onClose={() => setWereadAuthModal(null)}
        onSuccess={(name) => {
          const pending = wereadAuthModal;
          notify(
            pending?.bookTitle
              ? `已开通微信读书传书通道（${name}），正在自动上传《${pending.bookTitle}》…`
              : `微信读书传书通道已开通：${name}`,
            "success",
          );
          if (pending?.onAuthenticated) {
            setWereadAuthModal(null);
            void pending.onAuthenticated();
          }
        }}
      />

      {toastStack}
    </div>
    </StudyMusicProvider>
  );
};
