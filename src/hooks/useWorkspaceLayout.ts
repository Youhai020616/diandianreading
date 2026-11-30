import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_RAIL_WIDTH,
  MAX_RAIL_WIDTH,
  MIN_RAIL_WIDTH,
  SPLIT_HANDLE_WIDTH,
} from "../app/workspace";
import {
  computePanePixelWidths,
  DEFAULT_PANE_WEIGHTS,
  getVisiblePanes,
  loadPersistedLayout,
  movePaneByStep,
  reorderPaneToTarget,
  resizeAdjacentPanePair,
  savePersistedLayout,
  type ModulePaneId,
  type PaneOpenState,
  type PaneWeights,
} from "../app/workspaceLayout";
import { usePaneDrag } from "./usePaneDrag";

/**
 * Modular tiling layout manager: controls far-left rail, dynamic pane order,
 * minimize-to-Dock open flags, proportional split widths, scene presets, and persistence.
 */
export function useWorkspaceLayout() {
  const initial = useMemo(() => loadPersistedLayout(DEFAULT_RAIL_WIDTH), []);

  const [railOpen, setRailOpen] = useState<boolean>(initial.railOpen);
  const [railWidth, setRailWidth] = useState<number>(initial.railWidth);
  const [paneOrder, setPaneOrder] = useState<ModulePaneId[]>(initial.order);
  const [paneOpen, setPaneOpen] = useState<PaneOpenState>(initial.open);
  const [paneWeights, setPaneWeights] = useState<PaneWeights>(initial.weights);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1440,
  );

  // Track active pair start snapshot during a resize drag so weights adjust smoothly without drift.
  const activeResizePairRef = useRef<{
    leftId: ModulePaneId;
    rightId: ModulePaneId;
    startLeftPx: number;
    startRightPx: number;
    startWeights: PaneWeights;
  } | null>(null);

  useEffect(() => {
    let rafId = 0;
    const onResize = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const nextW = window.innerWidth;
        setViewportWidth((prev) => (prev === nextW ? prev : nextW));
      });
    };
    setViewportWidth((prev) => (prev === window.innerWidth ? prev : window.innerWidth));
    window.addEventListener("resize", onResize);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    savePersistedLayout({
      order: paneOrder,
      open: paneOpen,
      weights: paneWeights,
      railOpen,
      railWidth,
    });
  }, [paneOrder, paneOpen, paneWeights, railOpen, railWidth]);

  const workspaceOpen = paneOpen.workspace;
  const browserOpen = paneOpen.browser;
  const aiOpen = paneOpen.ai;

  const setPaneOpenValue = useCallback(
    (id: ModulePaneId, next: boolean | ((prev: boolean) => boolean)) => {
      setPaneOpen((curr) => {
        const desired = typeof next === "function" ? next(curr[id]) : next;
        if (curr[id] === desired) return curr;
        return { ...curr, [id]: desired };
      });
    },
    [],
  );

  const setWorkspaceOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => setPaneOpenValue("workspace", next),
    [setPaneOpenValue],
  );
  const setBrowserOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => setPaneOpenValue("browser", next),
    [setPaneOpenValue],
  );
  const setAiOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => setPaneOpenValue("ai", next),
    [setPaneOpenValue],
  );

  const togglePane = useCallback(
    (id: ModulePaneId) => {
      setPaneOpenValue(id, (prev) => !prev);
    },
    [setPaneOpenValue],
  );

  const minimizePane = useCallback(
    (id: ModulePaneId) => {
      setPaneOpenValue(id, false);
    },
    [setPaneOpenValue],
  );

  const movePane = useCallback((id: ModulePaneId, delta: -1 | 1) => {
    setPaneOrder((curr) => movePaneByStep(curr, id, delta, paneOpen));
  }, [paneOpen]);

  const reorderPane = useCallback(
    (draggedId: ModulePaneId, targetId: ModulePaneId, placement: "before" | "after" = "before") => {
      setPaneOrder((curr) => reorderPaneToTarget(curr, draggedId, targetId, placement));
    },
    [],
  );

  const resetWeights = useCallback(() => {
    setPaneWeights({ ...DEFAULT_PANE_WEIGHTS });
  }, []);

  const visiblePanes = useMemo(() => getVisiblePanes(paneOrder, paneOpen), [paneOrder, paneOpen]);
  const stageWidth = Math.max(360, viewportWidth - (railOpen ? railWidth : 0));
  const panePixelWidths = useMemo(
    () => computePanePixelWidths(visiblePanes, paneWeights, stageWidth, SPLIT_HANDLE_WIDTH),
    [visiblePanes, paneWeights, stageWidth],
  );

  const railDrag = usePaneDrag((clientX, start, end) => {
    const desired = start.width + (clientX - start.x);
    if (desired < 108) {
      end();
      setRailWidth(DEFAULT_RAIL_WIDTH);
      setRailOpen(false);
      return;
    }
    const maxAllowed = Math.min(MAX_RAIL_WIDTH, Math.max(MIN_RAIL_WIDTH, window.innerWidth - 420));
    setRailWidth(Math.max(MIN_RAIL_WIDTH, Math.min(maxAllowed, Math.round(desired))));
  });

  const makeSplitDrag = () =>
    usePaneDrag(
      (clientX, start, end) => {
        const pair = activeResizePairRef.current;
        if (!pair) return;
        const outcome = resizeAdjacentPanePair({
          weights: pair.startWeights,
          leftId: pair.leftId,
          rightId: pair.rightId,
          startLeftPx: pair.startLeftPx,
          startRightPx: pair.startRightPx,
          deltaX: clientX - start.x,
        });
        if (outcome.collapse) {
          end();
          activeResizePairRef.current = null;
          setPaneOpenValue(outcome.collapse, false);
          return;
        }
        setPaneWeights(outcome.weights);
      },
      { endWhenHidden: true },
    );

  // At most 2 split handles exist between 3 modular panes (slot 0↔1 and slot 1↔2).
  const handle0Drag = makeSplitDrag();
  const handle1Drag = makeSplitDrag();

  const startPairDragProps = (handleIndex: 0 | 1, leftId: ModulePaneId, rightId: ModulePaneId) => {
    const drag = handleIndex === 0 ? handle0Drag : handle1Drag;
    const base = drag.handleProps(panePixelWidths[leftId]);
    return {
      ...base,
      onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
        activeResizePairRef.current = {
          leftId,
          rightId,
          startLeftPx: panePixelWidths[leftId],
          startRightPx: panePixelWidths[rightId],
          startWeights: { ...paneWeights },
        };
        base.onPointerDown(e);
      },
    };
  };

  return {
    railOpen,
    setRailOpen,
    railWidth,
    setRailWidth,
    paneOrder,
    paneOpen,
    visiblePanes,
    paneWeights,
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
    handle0Dragging: handle0Drag.dragging,
    handle1Dragging: handle1Drag.dragging,
    startPairDragProps,
  };
}
