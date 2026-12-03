import { dialog } from "electron";
import type {
  FloatingVinylAction,
  FloatingVinylStatePayload,
  SpotifyDesktopControlAction,
} from "../../src/types/desktop/music";
import { ipc, state } from "../appState";

function requireMusicService() {
  if (!state.studyMusicService) {
    throw new Error("书房音乐服务尚未初始化");
  }
  return state.studyMusicService;
}

export function registerMusicIpc(): void {
  ipc.handle("music:get-library", () => {
    return requireMusicService().getLibrarySnapshot();
  });

  ipc.handle("music:import-local", async (win, mode: "files" | "directory") => {
    const svc = requireMusicService();
    const isDir = mode === "directory";
    const res = await dialog.showOpenDialog(win, {
      title: isDir ? "选择本地音乐文件夹" : "选择本地音频文件（MP3 / FLAC / M4A / WAV）",
      properties: isDir ? ["openDirectory", "multiSelections"] : ["openFile", "multiSelections"],
      ...(isDir
        ? {}
        : {
            filters: [
              {
                name: "音频文件",
                extensions: ["mp3", "flac", "m4a", "wav", "ogg", "aac", "opus", "webm"],
              },
              { name: "所有文件", extensions: ["*"] },
            ],
          }),
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { canceled: true as const, addedCount: 0, tracks: svc.getLibrarySnapshot().localTracks };
    }
    const imported = svc.importLocalPaths(res.filePaths);
    return {
      canceled: false as const,
      addedCount: imported.addedCount,
      tracks: imported.tracks,
    };
  });

  ipc.handle("music:remove-local-track", (_win, trackId: string) => {
    return { tracks: requireMusicService().removeLocalTrack(String(trackId ?? "")) };
  });

  ipc.handle("music:clear-local-tracks", () => {
    return { tracks: requireMusicService().clearLocalTracks() };
  });

  ipc.handle("music:get-local-lyrics", (_win, trackId: string) => {
    return requireMusicService().getLocalTrackLyrics(String(trackId ?? ""));
  });

  ipc.handle("music:netease-qr-start", async () => {
    return requireMusicService().startNeteaseQr();
  });

  ipc.handle("music:netease-qr-poll", async (_win, unikey: string) => {
    return requireMusicService().pollNeteaseQr(String(unikey ?? ""));
  });

  ipc.handle("music:netease-refresh-account", async () => {
    return requireMusicService().refreshNeteaseAccount();
  });

  ipc.handle("music:netease-logout", () => {
    return requireMusicService().logoutNetease();
  });

  ipc.handle("music:netease-user-playlists", async () => {
    return requireMusicService().getNeteaseUserPlaylists();
  });

  ipc.handle(
    "music:netease-playlist-detail",
    async (_win, input: { idOrUrl: string; pin?: boolean }) => {
      return requireMusicService().getNeteasePlaylistDetail(String(input?.idOrUrl ?? ""), {
        pin: input?.pin === true,
      });
    },
  );

  ipc.handle("music:netease-remove-pinned", (_win, playlistId: string) => {
    return { playlists: requireMusicService().removePinnedNeteasePlaylist(String(playlistId ?? "")) };
  });

  ipc.handle("music:netease-recommend", async () => {
    return requireMusicService().getNeteaseRecommendedSongs();
  });

  ipc.handle("music:netease-search", async (_win, query: string) => {
    return requireMusicService().searchNeteaseSongs(String(query ?? ""));
  });

  ipc.handle("music:netease-song-url", async (_win, songId: number) => {
    return requireMusicService().getNeteaseSongUrl(Number(songId));
  });

  ipc.handle("music:netease-song-lyric", async (_win, songId: number) => {
    return requireMusicService().getNeteaseSongLyric(Number(songId));
  });

  ipc.handle(
    "music:bili-resolve",
    async (_win, input: { queryOrUrl: string; pin?: boolean }) => {
      return requireMusicService().resolveBilibiliInput(String(input?.queryOrUrl ?? ""), {
        pin: input?.pin === true,
      });
    },
  );

  ipc.handle("music:bili-search", async (_win, query: string) => {
    return requireMusicService().searchBilibili(String(query ?? ""));
  });

  ipc.handle("music:bili-remove-pinned", (_win, playlistId: string) => {
    return { playlists: requireMusicService().removePinnedBilibiliPlaylist(String(playlistId ?? "")) };
  });

  ipc.handle(
    "music:bili-audio-url",
    async (_win, input: { bvid: string; cid?: number }) => {
      return requireMusicService().getBilibiliAudioUrl(
        String(input?.bvid ?? ""),
        typeof input?.cid === "number" ? input.cid : undefined,
      );
    },
  );

  ipc.handle(
    "music:spotify-playlist-detail",
    async (_win, input: { idOrUrl: string; pin?: boolean }) => {
      return requireMusicService().getSpotifyPlaylistDetail(String(input?.idOrUrl ?? ""), {
        pin: input?.pin === true,
      });
    },
  );

  ipc.handle("music:spotify-remove-pinned", (_win, playlistId: string) => {
    return { playlists: requireMusicService().removePinnedSpotifyPlaylist(String(playlistId ?? "")) };
  });

  ipc.handle("music:spotify-desktop-status", async () => {
    return requireMusicService().getSpotifyDesktopStatus();
  });

  ipc.handle("music:spotify-desktop-state", async () => {
    return requireMusicService().getSpotifyDesktopState();
  });

  ipc.handle(
    "music:spotify-desktop-play",
    async (_win, input: { trackUri: string; contextUri?: string }) => {
      return requireMusicService().playSpotifyDesktopTrack(
        String(input?.trackUri ?? ""),
        typeof input?.contextUri === "string" ? input.contextUri : undefined,
      );
    },
  );

  ipc.handle(
    "music:spotify-desktop-control",
    async (_win, input: { action: SpotifyDesktopControlAction; value?: number }) => {
      return requireMusicService().controlSpotifyDesktop(
        input?.action,
        typeof input?.value === "number" ? input.value : undefined,
      );
    },
  );

  ipc.handle("music:spotify-open-external", async (_win, uriOrUrl: string) => {
    return requireMusicService().openSpotifyExternal(String(uriOrUrl ?? ""));
  });

  ipc.handle("music:floating-sync", async (_win, payload: FloatingVinylStatePayload) => {
    if (!state.vinylWindowController) return { visible: false };
    return state.vinylWindowController.syncState(payload);
  });

  ipc.handle("music:floating-get-state", () => {
    return state.vinylWindowController?.getLatestState() ?? null;
  });

  ipc.handle("music:floating-action", (_win, action: FloatingVinylAction) => {
    if (!state.vinylWindowController || !action || typeof action.kind !== "string") {
      return { ok: false };
    }
    return state.vinylWindowController.handleAction(action);
  });

  ipc.on("music:floating-drag-start", () => {
    state.vinylWindowController?.startDrag();
  });

  ipc.on("music:floating-drag-move", () => {
    state.vinylWindowController?.dragMove();
  });

  ipc.on("music:floating-drag-end", () => {
    state.vinylWindowController?.endDrag();
  });
}
