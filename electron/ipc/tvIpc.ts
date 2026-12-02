import type { StudyTvBounds } from "../../src/types/desktop/tv";
import { ipc, state } from "../appState";

function requireTvService() {
  if (!state.studyTvService) {
    throw new Error("书房智能电视服务尚未初始化");
  }
  return state.studyTvService;
}

export function registerTvIpc(): void {
  ipc.handle("tv:get-state", () => {
    return requireTvService().getState();
  });

  ipc.handle("tv:open-url", async (_win, url: string) => {
    return requireTvService().openUrl(String(url ?? ""));
  });

  ipc.on("tv:set-bounds", (_win, bounds: StudyTvBounds) => {
    if (!bounds || typeof bounds !== "object") return;
    state.studyTvService?.setBounds(bounds);
  });

  ipc.handle("tv:navigate", async (_win, action: "back" | "forward" | "reload" | "stop") => {
    const clean =
      action === "back" || action === "forward" || action === "reload" || action === "stop"
        ? action
        : "reload";
    return requireTvService().navigate(clean);
  });

  ipc.handle("tv:set-muted", (_win, muted: boolean) => {
    return requireTvService().setMuted(muted === true);
  });

  ipc.handle("tv:set-background-play", (_win, enabled: boolean) => {
    return requireTvService().setBackgroundPlay(enabled === true);
  });

  ipc.handle("tv:power-off", () => {
    return requireTvService().powerOff();
  });

  ipc.handle(
    "tv:add-channel",
    (_win, input: { name?: string; url: string; subtitle?: string }) => {
      return requireTvService().addCustomChannel({
        name: typeof input?.name === "string" ? input.name : undefined,
        url: String(input?.url ?? ""),
        subtitle: typeof input?.subtitle === "string" ? input.subtitle : undefined,
      });
    },
  );

  ipc.handle("tv:remove-channel", (_win, id: string) => {
    return requireTvService().removeCustomChannel(String(id ?? ""));
  });
}
