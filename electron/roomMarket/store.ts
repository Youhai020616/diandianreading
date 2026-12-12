import { createHash, createPublicKey, randomUUID, verify } from "node:crypto";
import { readFile, writeFile, rename, mkdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import type {
  RoomCatalog,
  DisabledRoom,
  RoomData,
  RoomInstallation,
  RoomLight,
  RoomListing,
} from "../../src/types/desktop/roomMarket";
import { checkRoomId, checkVersion, lights, MAX_ROOM_BYTES, validateImage, validateRoomPackage } from "./package";

const digest = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const known = new Set(["illustrated-v1", "weather-v1", "pixel-v1"]);
const CACHE_LIMIT = 2 * 1024 * 1024;
const PREVIEW_LIMIT = 8 * 1024 * 1024;

interface Envelope {
  payload: string;
  signature: string;
}
interface Release {
  version: string;
  sha256: string;
  name: string;
  author: string;
}
interface Installation {
  id: string;
  current: Release;
  previous?: Release;
}

async function atomicWrite(file: string, data: Buffer | string) {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temp, data, { flag: "wx", mode: 0o600 });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}

async function readLimited(response: Response, limit: number): Promise<Buffer> {
  if (!response.ok || !response.body) throw new Error("书房资源暂不可用");
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body.cancel();
    throw new Error("书房资源过大");
  }
  const data: Buffer[] = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { value: bytes, done } = await reader.read();
      if (done) break;
      if ((size += bytes.length) > limit) {
        await reader.cancel();
        throw new Error("书房资源过大");
      }
      data.push(Buffer.from(bytes));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(data);
}

function assetPath(room: RoomListing, name: string, preview = false) {
  const dir = "rooms/" + room.id + "/" + room.version + "/";
  if (
    typeof name !== "string" ||
    !name.startsWith(dir) ||
    !(preview ? /^[a-zA-Z0-9_-]+\.(png|webp)$/ : /^[a-zA-Z0-9_.-]+\.zip$/).test(name.slice(dir.length))
  ) {
    throw new Error("目录中的书房资源地址无效");
  }
  return name;
}

export function parseCatalog(bytes: Buffer, signature: string, spki: string): RoomCatalog {
  const key = createPublicKey({ key: Buffer.from(spki, "base64"), type: "spki", format: "der" });
  if (key.asymmetricKeyType !== "ed25519" || !verify(null, bytes, key, Buffer.from(signature, "base64"))) {
    throw new Error("书房目录签名无效");
  }
  const catalog = JSON.parse(bytes.toString("utf8")) as RoomCatalog & { format: string };
  if (
    catalog.format !== "diandian-catalog/1" ||
    !Number.isSafeInteger(catalog.revision) ||
    catalog.revision < 0 ||
    !Array.isArray(catalog.rooms)
  )
    throw new Error("书房目录格式无效");
  const ids = new Set<string>();
  for (const room of catalog.rooms) {
    checkRoomId(room.id);
    checkVersion(room.version);
    if (
      ids.has(room.id) ||
      !Number.isSafeInteger(room.bytes) ||
      room.bytes <= 0 ||
      room.bytes > MAX_ROOM_BYTES ||
      ![room.author, room.name, room.description, room.license, room.sha256].every((t) => typeof t === "string") ||
      !Array.isArray(room.requires) ||
      !room.requires.every((t) => typeof t === "string") ||
      !/^[a-f0-9]{64}$/.test(room.sha256) ||
      !["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0"].includes(room.license)
    ) {
      throw new Error("书房目录作品条目无效");
    }
    ids.add(room.id);
    assetPath(room, room.file);
    for (const light of lights) assetPath(room, room.previews[light], true);
  }
  const disabled = catalog.disabled === undefined ? [] : catalog.disabled;
  if (!Array.isArray(disabled)) throw new Error("停用清单格式无效");
  for (const record of disabled) {
    checkRoomId(record.id);
    checkVersion(record.version);
    if (typeof record.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(record.sha256)) {
      throw new Error("停用清单摘要无效");
    }
  }
  return { revision: catalog.revision, rooms: catalog.rooms, disabled };
}

function isDisabled(catalog: RoomCatalog | undefined, id: string, r: Pick<Release, "version" | "sha256">) {
  return catalog?.disabled?.some((d) => d.id === id && d.version === r.version && d.sha256 === r.sha256) ?? false;
}

export class RoomStore {
  private readonly base: URL;
  private readonly index: string;
  private readonly cache: string;
  private readonly active = new Map<string, AbortController>();
  private current?: RoomCatalog;
  private signature?: string;
  private cached?: Promise<void>;
  private readonly localTrust?: string;
  private refresh?: Promise<RoomCatalog>;
  private writing: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly root: string,
    origin: string,
    private key: string | undefined,
    allowLocal = false,
    private readonly changed?: (disabled: DisabledRoom[]) => void,
  ) {
    const base = new URL("/market/v1/", origin);
    const local = allowLocal && base.protocol === "http:" && ["127.0.0.1", "localhost"].includes(base.hostname);
    if (base.protocol !== "https:" && !local) throw new Error("书房市场需要安全连接");
    if (!local && !key) this.key = ""; // Never bootstrap trust from a remote catalog.
    if (local && !key) this.localTrust = join(root, "dev-key-" + digest(Buffer.from(base.origin)));
    this.base = base;
    this.index = join(root, "installed.json");
    this.cache = join(root, "catalog.json");
  }

  private request(file: string, signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(file.endsWith(".zip") ? 90000 : 12000);
    return fetch(new URL(file, this.base), {
      credentials: "omit",
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  }

  // Startup and local recovery depend only on a verified, previously downloaded
  // envelope. The developer-only localhost key is pinned on first successful use.
  private restoreCatalog() {
    return (this.cached ??= (async () => {
      if (this.localTrust) this.key = await readFile(this.localTrust, "utf8").catch(() => undefined);
      if (!this.key) return;
      try {
        const old: Envelope = JSON.parse(await readFile(this.cache, "utf8"));
        this.current = {
          ...parseCatalog(Buffer.from(old.payload, "base64"), old.signature, this.key),
          stale: true,
        };
        this.signature = old.signature;
      } catch {
        // Ignore invalid cache data, including any unauthenticated disable list.
      }
    })());
  }
  private async updateCatalog(): Promise<RoomCatalog> {
    await this.restoreCatalog();
    if (this.key === undefined) {
      this.key = (await readLimited(await this.request("public-key"), 1024)).toString().trim();
    }
    if (!this.key) throw new Error("当前版本尚未配置书房市场公钥，已下载的书房仍可离线使用");
    const cached = this.current;
    try {
      const response = await this.request("catalog.json");
      const bytes = await readLimited(response, CACHE_LIMIT);
      const signature = response.headers.get("x-catalog-signature") ?? "";
      const next = parseCatalog(bytes, signature, this.key);
      if (
        cached &&
        (next.revision < cached.revision || (next.revision === cached.revision && signature !== this.signature))
      )
        throw new Error("书房目录版本过旧");
      await mkdir(this.root, { recursive: true });
      if (this.localTrust) await atomicWrite(this.localTrust, this.key);
      await this.serial(async () => {
        await atomicWrite(this.cache, JSON.stringify({ payload: bytes.toString("base64"), signature }));
        this.current = next;
        this.signature = signature;
      });
      if (next.disabled?.length && next.revision !== cached?.revision) {
        // A renderer closing during publication must not invalidate the trusted cache.
        try {
          this.changed?.(next.disabled);
        } catch {
          /* next local load rechecks it */
        }
      }
      return next;
    } catch (e) {
      if (!cached) throw e;
      this.current = { ...cached, stale: true };
      return this.current;
    }
  }

  catalog() {
    return (this.refresh ??= this.updateCatalog().finally(() => {
      this.refresh = undefined;
    }));
  }

  async preview(id: string, light: RoomLight) {
    const room = this.current?.rooms.find((r) => r.id === id);
    if (!room || isDisabled(this.current, id, room) || !lights.includes(light)) throw new Error("书房预览不存在");
    const name = assetPath(room, room.previews[light], true);
    const bytes = await readLimited(await this.request(name), PREVIEW_LIMIT);
    await validateImage(bytes, undefined, name);
    return bytes;
  }

  private async entries(): Promise<Installation[]> {
    let text: string;
    try {
      text = await readFile(this.index, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw e;
    }
    const entries: Installation[] = JSON.parse(text);
    for (const entry of entries) {
      checkRoomId(entry.id);
      checkVersion(entry.current.version);
      if (entry.previous) checkVersion(entry.previous.version);
    }
    return entries;
  }

  async downloads(): Promise<RoomInstallation[]> {
    await this.restoreCatalog();
    return (await this.entries()).map(({ id, current, previous }) => ({
      id,
      version: current.version,
      author: current.author,
      name: current.name,
      disabled: isDisabled(this.current, id, current),
      previousVersion: previous && !isDisabled(this.current, id, previous) ? previous.version : undefined,
    }));
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.writing.then(fn, fn);
    this.writing = result.catch(() => undefined);
    return result;
  }

  private file(id: string, version: string) {
    checkRoomId(id);
    checkVersion(version);
    return join(this.root, "rooms", id, version, "room.zip");
  }

  private async readVersion(id: string, release: Release): Promise<RoomData> {
    if (isDisabled(this.current, id, release)) throw new Error("[ROOM_DISABLED] 该版本已紧急停用");
    const file = this.file(id, release.version);
    if ((await stat(file)).size > MAX_ROOM_BYTES) throw new Error("书房包过大");
    const bytes = await readFile(file);
    if (digest(bytes) !== release.sha256) throw new Error("本机书房文件已损坏，请重新下载");
    const { manifest, layers } = await validateRoomPackage(bytes);
    if (manifest.id !== id || manifest.version !== release.version) throw new Error("本机书房版本不符");
    return { manifest, layers, sha256: release.sha256 };
  }

  async load(id: string) {
    await this.restoreCatalog();
    return this.serial(async () => {
      const entries = await this.entries();
      const item = entries.find((t) => t.id === id);
      if (!item) throw new Error("这间书房尚未下载");
      try {
        return await this.readVersion(id, item.current);
      } catch (error) {
        if (!item.previous) throw error;
        const disabled = isDisabled(this.current, id, item.current);
        const restored = await this.readVersion(id, item.previous).catch(() => {
          throw error;
        });
        restored.notice =
          (disabled ? "原书房版本已紧急停用" : "原书房文件已损坏") + "，已回退到 v" + item.previous.version;
        [item.current, item.previous] = [item.previous, item.current];
        if (!disabled) delete item.previous;
        await atomicWrite(this.index, JSON.stringify(entries));
        return restored;
      }
    });
  }

  cancel(id: string) {
    this.active.get(id)?.abort();
  }

  async install(id: string, version: string) {
    checkRoomId(id);
    checkVersion(version);
    if (this.active.has(id)) throw new Error("正在下载这间书房");
    const task = new AbortController();
    this.active.set(id, task);
    try {
      const catalog = await this.catalog();
      const room = catalog.rooms.find((r) => r.id === id && r.version === version);
      if (room && isDisabled(catalog, id, room)) throw new Error("该版本已紧急停用");
      if (catalog.stale || !room) throw new Error("无法确认当前版本，请联网刷新商店");
      if (room.requires.some((k) => !known.has(k))) throw new Error("请升级点点读书后再下载");
      const bytes = await readLimited(await this.request(assetPath(room, room.file), task.signal), room.bytes);
      if (bytes.length !== room.bytes || digest(bytes) !== room.sha256) throw new Error("书房下载校验失败");
      const { manifest } = await validateRoomPackage(bytes);
      if (
        manifest.id !== id ||
        manifest.version !== version ||
        manifest.license !== room.license ||
        manifest.name !== room.name ||
        manifest.author !== room.author
      )
        throw new Error("书房内容与目录不一致");
      return await this.serial(async () => {
        task.signal.throwIfAborted();
        if (isDisabled(this.current, id, room)) throw new Error("该版本已紧急停用");
        if (!this.current?.rooms.some((r) => r.id === id && r.version === version && r.sha256 === room.sha256)) {
          throw new Error("下载期间目录发生变更，请刷新后重试");
        }
        const entries = await this.entries();
        const old = entries.find((e) => e.id === id);
        const previous = old?.current.version === version ? old.previous : old?.current;
        const current = { version, sha256: room.sha256, name: room.name, author: room.author };
        if (old && [old.current, old.previous].some((v) => v?.version === version && v.sha256 !== room.sha256)) {
          throw new Error("同一版本的书房内容发生变更，拒绝覆盖");
        }
        await mkdir(join(this.root, "rooms", id, version), { recursive: true });
        await atomicWrite(this.file(id, version), bytes);
        await atomicWrite(
          this.index,
          JSON.stringify([...entries.filter((i) => i !== old), { id, current, previous }]),
        );
        if (old?.previous && old.previous.version !== previous?.version && old.previous.version !== version) {
          await rm(this.file(id, old.previous.version), { force: true }).catch(() => undefined);
        }
        return this.downloads();
      });
    } finally {
      this.active.delete(id);
    }
  }

  change(id: string, mode: "remove" | "rollback") {
    checkRoomId(id);
    return this.serial(async () => {
      await this.restoreCatalog();
      const entries = await this.entries();
      const item = entries.find((i) => i.id === id);
      if (!item || this.active.has(id)) throw new Error("暂时无法修改该书房");
      if (mode === "rollback") {
        if (!item.previous) throw new Error("没有可回退的版本");
        await this.readVersion(id, item.previous);
        [item.current, item.previous] = [item.previous, item.current];
      } else entries.splice(entries.indexOf(item), 1);
      await atomicWrite(this.index, JSON.stringify(entries));
      if (mode === "remove") await rm(join(this.root, "rooms", id), { recursive: true, force: true });
      return this.downloads();
    });
  }
}
