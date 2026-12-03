import { dialog } from "electron";
import { ipc, state } from "../appState";

function requireFlashService() {
  if (!state.studyFlashService) {
    throw new Error("书房 Flash 游戏服务尚未初始化");
  }
  return state.studyFlashService;
}

export function registerFlashIpc(): void {
  ipc.handle("flash:list-games", () => {
    return requireFlashService().listGames();
  });

  ipc.handle("flash:curated-catalog", () => {
    return requireFlashService().getCuratedCatalog();
  });

  ipc.handle("flash:search-archive", async (_win, query: string) => {
    return requireFlashService().searchArchiveGames(String(query ?? ""));
  });

  ipc.handle(
    "flash:install-archive",
    async (_win, input: { identifier: string; title?: string }) => {
      return requireFlashService().installArchiveGame(
        String(input?.identifier ?? ""),
        typeof input?.title === "string" ? input.title : undefined,
      );
    },
  );

  ipc.handle("flash:import-local", async (win, mode: "files" | "directory") => {
    const svc = requireFlashService();
    const isDir = mode === "directory";
    const res = await dialog.showOpenDialog(win, {
      title: isDir ? "选择包含 .swf 的 Flash 游戏文件夹" : "选择本地 Flash (.swf) 文件",
      properties: isDir ? ["openDirectory", "multiSelections"] : ["openFile", "multiSelections"],
      ...(isDir
        ? {}
        : {
            filters: [
              { name: "Flash 动画 / 游戏 (.swf)", extensions: ["swf"] },
              { name: "所有文件", extensions: ["*"] },
            ],
          }),
    });
    if (res.canceled || res.filePaths.length === 0) {
      return {
        canceled: true as const,
        addedCount: 0,
        firstAddedId: null,
        games: svc.listGames(),
      };
    }
    const imported = svc.importLocalPaths(res.filePaths);
    return {
      canceled: false as const,
      addedCount: imported.addedCount,
      firstAddedId: imported.firstAddedId,
      games: imported.games,
    };
  });

  ipc.handle(
    "flash:import-buffer",
    (_win, input: { fileName: string; bytes: Uint8Array }) => {
      if (!input || !input.bytes) {
        throw new Error("缺少 SWF 文件数据");
      }
      return requireFlashService().importDroppedBuffer(String(input.fileName ?? "game.swf"), input.bytes);
    },
  );

  ipc.handle(
    "flash:add-url",
    async (_win, input: { url: string; title?: string; progressKey?: string }) => {
      return requireFlashService().addRemoteUrl(
        String(input?.url ?? ""),
        typeof input?.title === "string" ? input.title : undefined,
        typeof input?.progressKey === "string" ? input.progressKey : undefined,
      );
    },
  );

  ipc.handle("flash:cancel-download", () => {
    return requireFlashService().cancelActiveDownload();
  });

  ipc.handle("flash:toggle-pin", (_win, gameId: string) => {
    return { games: requireFlashService().togglePin(String(gameId ?? "")) };
  });

  ipc.handle("flash:rename-game", (_win, input: { gameId: string; title: string }) => {
    return { games: requireFlashService().renameGame(String(input?.gameId ?? ""), String(input?.title ?? "")) };
  });

  ipc.handle("flash:mark-played", (_win, gameId: string) => {
    return { games: requireFlashService().markPlayed(String(gameId ?? "")) };
  });

  ipc.handle("flash:remove-game", (_win, gameId: string) => {
    return { games: requireFlashService().removeGame(String(gameId ?? "")) };
  });
}
