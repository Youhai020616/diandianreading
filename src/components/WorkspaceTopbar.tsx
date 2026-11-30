import React from "react";
import { TAB_LABELS, type StudioTab } from "../app/workspace";
import type { ModulePaneId } from "../app/workspaceLayout";
import { IconChevronRight } from "./Icons";
import { PaneDragGrip, PaneWindowControls } from "./PaneWindowControls";

interface WorkspaceTopbarProps {
  padTrafficLights: boolean;
  activeTab: StudioTab;
  breadcrumbDetail: string | null;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  canMinimize: boolean;
  onSelectTab(tab: StudioTab): void;
  onMoveLeft(): void;
  onMoveRight(): void;
  onMinimize(): void;
  onDragStart(id: ModulePaneId, e: React.PointerEvent<HTMLButtonElement>): void;
}

/** Breadcrumbs and modular pane controls above the workspace module. */
export const WorkspaceTopbar: React.FC<WorkspaceTopbarProps> = ({
  padTrafficLights,
  activeTab,
  breadcrumbDetail,
  canMoveLeft,
  canMoveRight,
  canMinimize,
  onSelectTab,
  onMoveLeft,
  onMoveRight,
  onMinimize,
  onDragStart,
}) => (
  <div className={`surf-topbar ${padTrafficLights ? "rail-collapsed" : ""}`}>
    <div className="surf-topbar-left">
      <PaneDragGrip paneId="workspace" label="工作台" onDragStart={onDragStart} />

      <div className="surf-breadcrumbs">
        <span className="surf-crumb-root">点点读书</span>
        <span className="surf-crumb-sep">
          <IconChevronRight size={12} />
        </span>
        <span className="surf-crumb-mid" onClick={() => onSelectTab(activeTab)}>
          {TAB_LABELS[activeTab]}
        </span>
        {breadcrumbDetail && (
          <>
            <span className="surf-crumb-sep">
              <IconChevronRight size={12} />
            </span>
            <span className="surf-crumb-current">{breadcrumbDetail}</span>
          </>
        )}
      </div>
    </div>

    <div className="surf-topbar-drag" />

    <div className="surf-topbar-right">
      <PaneWindowControls
        paneLabel="工作台"
        shortcut="⌘⇧B"
        canMoveLeft={canMoveLeft}
        canMoveRight={canMoveRight}
        canMinimize={canMinimize}
        onMoveLeft={onMoveLeft}
        onMoveRight={onMoveRight}
        onMinimize={onMinimize}
      />
    </div>
  </div>
);
