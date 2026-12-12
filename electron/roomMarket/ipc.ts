import { app, type BrowserWindow } from "electron";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import type { RoomLight, RoomSubmission, RoomUpload } from "../../src/types/desktop/roomMarket";
import { ipc, state } from "../appState";
import { cloudOrigin, readerFetch } from "../cloud/session";
import { checkRoomId, lights, MAX_ROOM_BYTES, validateManifest, validateRoomPackage } from "./package";
import { RoomStore } from "./store";
import { prepareSubmission } from "./upload";

async function request(path: string, init?: RequestInit, accountId?: string): Promise<RoomSubmission[]> {
  const response = await readerFetch(path, init, accountId);
  const data = (await response.json()) as { items?: RoomSubmission[]; message?: string };
  if (!response.ok) throw new Error(data.message || "投稿服务暂时不可用");
  if (!Array.isArray(data.items)) {
    if (init?.method === "POST") return request("/v1/me/submissions", undefined, accountId);
    throw new Error("稿件列表格式有误");
  }
  return data.items;
}

function authorId(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value) throw new Error("请先登录点点账号");
}
function submissionId(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) throw new Error("无效稿件编号");
}

async function submit(input: RoomUpload) {
  authorId(input.accountId);
  if (input.confirmed !== true) throw new Error("请确认素材来源和分发许可");
  if (input.previousSubmissionId !== undefined) submissionId(input.previousSubmissionId);
  submissionId(input.requestId);
  const m = validateManifest(input.manifest);
  if (!["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0"].includes(m.license)) throw new Error("请选择有效的许可协议");
  const files: Record<string, Uint8Array> = {
    "room.json": strToU8(JSON.stringify(m)),
    "LICENSE.txt": strToU8([m.name, m.author, m.source, m.license].join("\n")),
  };
  let size = 0;
  for (const light of lights) {
    const bytes = input.layers[light];
    if (!(bytes instanceof Uint8Array) || (size += bytes.byteLength) > MAX_ROOM_BYTES)
      throw new Error("请将四态图片合计控制在 24 MiB 内");
    files[m.layers[light]] = bytes;
  }
  // Fixed timestamps ensure retrying the same draft yields the same digest.
  const zip = zipSync(files, { level: 0, mtime: new Date(2000, 0, 1) });
  await validateRoomPackage(zip);
  const meta = {
    previousSubmissionId: input.previousSubmissionId,
    author: m.author,
    source: m.source,
    license: m.license,
    confirmed: true,
  };
  const local = !app.isPackaged && cloudOrigin().startsWith("http:");
  const init = await prepareSubmission(readerFetch, input.accountId, input.requestId, meta, zip, local);
  return request("/v1/submissions", init, input.accountId);
}

function catalogKey() {
  if (!app.isPackaged) return process.env.DIANDIAN_MARKET_PUBLIC_KEY || undefined;
  try {
    return readFileSync(join(__dirname, "../assets/market-key.spki"), "utf8").trim() || undefined;
  } catch {
    // A local-only build remains usable, but must refuse remote catalogs.
    return undefined;
  }
}

export function registerRoomMarketIpc() {
  let store: RoomStore | undefined;
  const service = () =>
    (store ??= new RoomStore(
      join(app.getPath("userData"), "room-market"),
      app.isPackaged ? "https://cdn.diandianreading.com" : process.env.DIANDIAN_MARKET_ORIGIN || cloudOrigin(),
      catalogKey(),
      !app.isPackaged,
      (disabled) => {
        const win = state.mainWindow;
        if (win && !win.isDestroyed() && !win.webContents.isDestroyed())
          win.webContents.send("rooms:disabled", disabled);
      },
    ));
  function mainOnly<A extends unknown[], R>(fn: (...args: A) => R) {
    return (win: BrowserWindow, ...args: A) => {
      if (win !== state.mainWindow) throw new Error("仅支持从主工作台访问书房商店");
      return fn(...args);
    };
  }
  ipc.handle(
    "rooms:catalog",
    mainOnly(() => service().catalog()),
  );
  ipc.handle(
    "rooms:preview",
    mainOnly((id: string, light: RoomLight) => service().preview(id, light)),
  );
  ipc.handle(
    "rooms:downloads",
    mainOnly(() => service().downloads()),
  );
  ipc.handle(
    "rooms:install",
    mainOnly((id: string, version: string) => service().install(id, version)),
  );
  ipc.handle(
    "rooms:cancel",
    mainOnly((id: string) => service().cancel(id)),
  );
  ipc.handle(
    "rooms:load",
    mainOnly((id: string) => service().load(id)),
  );
  ipc.handle(
    "rooms:rollback",
    mainOnly((id: string) => service().change(id, "rollback")),
  );
  ipc.handle(
    "rooms:remove",
    mainOnly((id: string) => service().change(id, "remove")),
  );
  ipc.handle("rooms:submit", mainOnly(submit));
  ipc.handle(
    "rooms:submissions",
    mainOnly(() => request("/v1/me/submissions")),
  );
  ipc.handle(
    "rooms:withdraw",
    mainOnly((account: string, id: string) => {
      authorId(account);
      submissionId(id);
      return request("/v1/submissions/" + id + "/withdraw", { method: "POST" }, account);
    }),
  );
  ipc.handle(
    "rooms:unlist",
    mainOnly((account: string, id: string) => {
      authorId(account);
      checkRoomId(id);
      return request("/v1/rooms/" + id + "/unlist", { method: "POST" }, account);
    }),
  );
}
