import type {
  CompanionArcadeCategory,
  CompanionArcadeMount,
  CompanionBoardGameType,
  CompanionMemoryKind,
  CompanionModelOverrideInput,
  CompanionRepairArcadeInput,
  CompanionSendInput,
} from "../../src/types/desktop/companion";
import { ipc, state } from "../appState";

function requireCompanionStore() {
  if (!state.companionStore) {
    throw new Error("书房伙伴存储尚未初始化");
  }
  return state.companionStore;
}

function requireCompanionService() {
  if (!state.companionService) {
    throw new Error("书房伙伴服务尚未初始化");
  }
  return state.companionService;
}

export function registerCompanionIpc(): void {
  ipc.handle("companion:get-history", (_win, avatarId: string) => {
    return requireCompanionService().getHistory(String(avatarId || "shibu"));
  });

  ipc.handle("companion:send", (_win, input: CompanionSendInput) => {
    return requireCompanionService().send(input);
  });

  ipc.handle("companion:abort", () => {
    requireCompanionService().abort();
    return { ok: true };
  });

  ipc.handle("companion:clear-history", (_win, avatarId: string) => {
    requireCompanionService().clearHistory(String(avatarId || "shibu"));
    return { ok: true };
  });

  ipc.handle("companion:list-memories", (_win, avatarId: string) => {
    return requireCompanionStore().listMemories(String(avatarId || "shibu"), 40);
  });

  ipc.handle(
    "companion:add-memory",
    (_win, input: { avatarId: string; kind: CompanionMemoryKind; fact: string; salience?: number }) => {
      return requireCompanionStore().upsertMemory(input);
    },
  );

  ipc.handle("companion:delete-memory", (_win, id: string) => {
    return { deleted: requireCompanionStore().deleteMemory(String(id || "")) };
  });

  ipc.handle("companion:list-arcade-apps", () => {
    return requireCompanionStore().listArcadeApps();
  });

  ipc.handle("companion:get-arcade-app", (_win, id: string) => {
    return requireCompanionStore().getArcadeApp(String(id || ""));
  });

  ipc.handle(
    "companion:save-arcade-app",
    (
      _win,
      input: {
        id?: string;
        title: string;
        description?: string;
        category?: CompanionArcadeCategory;
        mountTarget?: CompanionArcadeMount;
        htmlCode: string;
        createdByAvatar: string;
      },
    ) => {
      return requireCompanionStore().saveArcadeApp(input);
    },
  );

  ipc.handle("companion:delete-arcade-app", (_win, id: string) => {
    return { deleted: requireCompanionStore().deleteArcadeApp(String(id || "")) };
  });

  ipc.handle("companion:toggle-arcade-pin", (_win, input: { id: string; pinned?: boolean }) => {
    return requireCompanionStore().toggleArcadePin(String(input?.id || ""), input?.pinned);
  });

  ipc.handle("companion:mark-arcade-played", (_win, id: string) => {
    return requireCompanionStore().incrementArcadePlayCount(String(id || ""));
  });

  ipc.handle("companion:repair-arcade-app", (_win, input: CompanionRepairArcadeInput) => {
    return requireCompanionService().repairArcadeApp(input);
  });

  ipc.handle("companion:list-game-stats", (_win, avatarId: string) => {
    return requireCompanionStore().listGameStats(String(avatarId || "shibu"));
  });

  ipc.handle(
    "companion:record-game-result",
    (
      _win,
      input: {
        gameType: CompanionBoardGameType;
        avatarId: string;
        winner: "user" | "companion" | "draw";
      },
    ) => {
      return requireCompanionStore().recordGameResult(input);
    },
  );

  ipc.handle("companion:get-model-override", () => {
    return requireCompanionService().getModelOverride();
  });

  ipc.handle("companion:save-model-override", (_win, input: CompanionModelOverrideInput) => {
    return requireCompanionService().saveModelOverride(input);
  });
}
