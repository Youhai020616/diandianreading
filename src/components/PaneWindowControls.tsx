import React from "react";
import type { ModulePaneId } from "../app/workspaceLayout";
import { IconArrowLeft, IconArrowRight, IconGripVertical, IconMinimize } from "./Icons";

interface PaneDragGripProps {
  paneId: ModulePaneId;
  label: string;
  onDragStart(id: ModulePaneId, e: React.PointerEvent<HTMLButtonElement>): void;
}

/** Tactile 6-dot pointer drag grip placed inside each module's topbar for live magnetic reordering. */
export const PaneDragGrip: React.FC<PaneDragGripProps> = ({
  paneId,
  label,
  onDragStart,
}) => (
  <button
    type="button"
    className="pane-drag-grip"
    title={`按住左右拖动「${label}」实时换位`}
    aria-label={`拖动${label}换位`}
    onPointerDown={(e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Non-fatal in synthetic events
      }
      onDragStart(paneId, e);
    }}
  >
    <IconGripVertical size={13} />
  </button>
);

interface PaneWindowControlsProps {
  paneLabel: string;
  shortcut?: string;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  canMinimize: boolean;
  onMoveLeft(): void;
  onMoveRight(): void;
  onMinimize(): void;
}

/** Compact top-right modular controls: move left, move right, and minimize down to the macOS Dock. */
export const PaneWindowControls: React.FC<PaneWindowControlsProps> = ({
  paneLabel,
  shortcut,
  canMoveLeft,
  canMoveRight,
  canMinimize,
  onMoveLeft,
  onMoveRight,
  onMinimize,
}) => (
  <div className="pane-win-controls" role="group" aria-label={`${paneLabel}窗口控制`}>
    {(canMoveLeft || canMoveRight) && (
      <div className="pane-move-pair">
        <button
          type="button"
          className="pane-win-btn"
          disabled={!canMoveLeft}
          onClick={onMoveLeft}
          title={`将「${paneLabel}」向左移动一栏`}
          aria-label={`向左移动${paneLabel}`}
        >
          <IconArrowLeft size={12} />
        </button>
        <button
          type="button"
          className="pane-win-btn"
          disabled={!canMoveRight}
          onClick={onMoveRight}
          title={`将「${paneLabel}」向右移动一栏`}
          aria-label={`向右移动${paneLabel}`}
        >
          <IconArrowRight size={12} />
        </button>
      </div>
    )}
    {canMinimize && (
      <button
        type="button"
        className="pane-win-btn is-minimize"
        onClick={onMinimize}
        title={`收起「${paneLabel}」到底部 Dock${shortcut ? `（${shortcut}）` : ""}`}
        aria-label={`收起${paneLabel}到底部`}
      >
        <IconMinimize size={12} />
      </button>
    )}
  </div>
);
