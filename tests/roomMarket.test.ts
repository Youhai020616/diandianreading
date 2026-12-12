import { generateKeyPairSync, createHash, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { zipSync } from "fflate";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newDraft } from "../src/components/roomMarket/draft";
import { lights, validateManifest, validateRoomPackage } from "../electron/roomMarket/package";
import { RoomStore, parseCatalog } from "../electron/roomMarket/store";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const key = publicKey.export({ type: "spki", format: "der" }).toString("base64");
const m = {
  ...newDraft().manifest,
  id: "studio.pine",
  name: "松窗夜读",
  source: "自绘",
  license: "CC-BY-4.0",
  description: "窗外的松树",
  author: "测试作者",
};
const temp: string[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const dir of temp.splice(0)) await rm(dir, { recursive: true, force: true });
});
async function files(version: string) {
  const img = await sharp({
    create: { width: 1280, height: 720, channels: 4, background: { r: 100, g: 125, b: 217, alpha: 0.9 } },
  })
    .png()
    .toBuffer();
  const files: Record<string, Uint8Array> = {
    "room.json": Buffer.from(JSON.stringify({ ...m, version })),
    "LICENSE.txt": Buffer.from(m.license),
  };
  for (const light of lights) files[m.layers[light]] = img;
  return files;
}
async function release(revision: number) {
  const version = "1.0." + revision;
  const source = await files(version);
  const bytes = zipSync(source);
  const root = "rooms/" + m.id + "/" + version + "/";
  const previews = Object.fromEntries(lights.map((l) => [l, root + l + ".png"]));
  const room = {
    ...m,
    version,
    file: root + "room.zip",
    previews,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    requires: ["illustrated-v1", "weather-v1"],
  };
  const catalog = Buffer.from(JSON.stringify({ format: "diandian-catalog/1", rooms: [room], revision }));
  const signature = sign(null, catalog, privateKey).toString("base64");
  return { catalog, signature, room, bytes, version, preview: source["day.png"]! };
}
describe("书房包与目录", () => {
  it("checks author metadata, room boundaries and non-overlapping interactions", () => {
    expect(validateManifest(m)).toEqual(m);
    expect(() => validateManifest({ ...m, id: "../../a" })).toThrow();
    expect(() => validateManifest({ ...m, license: "NOASSERTION" })).toThrow();
    expect(() => validateManifest({ ...m, script: "arbitrary" })).toThrow();
    expect(() => validateManifest({ ...m, pet: { ...m.pet, start: [0, 0] } })).toThrow();
    expect(() => validateManifest({ ...m, hotspots: { ...m.hotspots, mug: m.hotspots.laptop } })).toThrow();
    expect(() => validateManifest({ ...m, stage: { ...m.stage, width: 4096 } })).toThrow();
  });
  it("requires exactly four decoded single-frame layers, a manifest and a license", async () => {
    const f = await files("1.0.0");
    await expect(validateRoomPackage(zipSync({ ...f, "extra.bin": new Uint8Array(1) }))).rejects.toThrow();
    await expect(validateRoomPackage(zipSync({ ...f, "day.png": Buffer.from("broken") }))).rejects.toThrow();
    const ok = await validateRoomPackage(zipSync(f));
    expect(ok.manifest.name).toBe("松窗夜读");
  });
  it("verifies signatures before accepting catalog entries and restricts asset paths", async () => {
    const { catalog, signature, room } = await release(1);
    expect(parseCatalog(catalog, signature, key).revision).toBe(1);
    const tampered = Buffer.from(
      JSON.stringify({
        format: "diandian-catalog/1",
        rooms: [{ ...room, file: "https://invalid.example/data.zip" }],
        revision: 2,
      }),
    );
    expect(() => parseCatalog(tampered, signature, key)).toThrow(/签名/);
    expect(() => parseCatalog(tampered, sign(null, tampered, privateKey).toString("base64"), key)).toThrow(/地址/);
  });
  it("installs, survives bad updates, restores previous versions and restarts offline", async () => {
    const path = await mkdtemp(join(tmpdir(), "dd-room-test-"));
    temp.push(path);
    const make = () => new RoomStore(path, "https://cdn.example", key);
    const store = make();
    const one = await release(1);
    const two = await release(2);
    let live = one,
      broken = false;
    vi.stubGlobal("fetch", async (url: URL) => {
      if (url.pathname.endsWith("catalog.json"))
        return new Response(new Uint8Array(live.catalog), { headers: { "X-Catalog-Signature": live.signature } });
      if (url.pathname.endsWith(".png")) return new Response(new Uint8Array(live.preview));
      return new Response(new Uint8Array(broken ? one.bytes : live.bytes));
    });
    await store.install(m.id, one.version);
    expect((await store.preview(m.id, "day")).length).toBe(one.preview.length);
    live = two;
    broken = true;
    await expect(store.install(m.id, two.version)).rejects.toThrow();
    expect((await store.load(m.id)).manifest.version).toEqual(one.version);
    broken = false;
    await store.install(m.id, two.version);
    expect((await store.downloads())[0]?.previousVersion).toBe(one.version);
    live = one;
    const restarted = make();
    const stale = await restarted.catalog();
    expect(stale.stale).toBe(true);
    expect(stale.revision).toBe(2);
    await expect(restarted.install(m.id, two.version)).rejects.toThrow();
    await restarted.change(m.id, "rollback");
    expect((await restarted.load(m.id)).manifest.version).toEqual(one.version);
    await restarted.change(m.id, "rollback");
    await writeFile(join(path, "rooms", m.id, two.version, "room.zip"), "corrupt");
    expect((await make().load(m.id)).manifest.version).toEqual(one.version);
    await store.change(m.id, "remove");
    expect(await store.downloads()).toEqual([]);
  });
});

describe("书房紧急停用", () => {
  function signed(revision: number, rooms: unknown[], disabled: unknown) {
    const catalog = Buffer.from(JSON.stringify({ format: "diandian-catalog/1", revision, rooms, disabled }));
    return { catalog, signature: sign(null, catalog, privateKey).toString("base64") };
  }
  async function createTestStore(development = false) {
    const root = await mkdtemp(join(tmpdir(), "dd-room-revoke-"));
    temp.push(root);
    const changes = vi.fn();
    const make = () =>
      development
        ? new RoomStore(root, "http://127.0.0.1:4318", undefined, true, changes)
        : new RoomStore(root, "https://cdn.example", key, false, changes);
    const one = await release(1);
    const two = await release(2);
    let live: ReturnType<typeof signed> = one;
    const fetcher = vi.fn(async (url: URL) => {
      if (url.pathname.endsWith("public-key")) return new Response(key);
      if (url.pathname.endsWith("catalog.json"))
        return new Response(new Uint8Array(live.catalog), { headers: { "x-catalog-signature": live.signature } });
      return new Response(new Uint8Array(url.pathname.includes(one.version) ? one.bytes : two.bytes));
    });
    vi.stubGlobal("fetch", fetcher);
    const store = make();
    await store.install(m.id, one.version);
    return {
      root,
      make,
      store,
      one,
      two,
      changes,
      fetcher,
      set: (next: ReturnType<typeof signed>) => (live = next),
    };
  }

  it("ignores unsigned changes and keeps normal delistings and other digests locally usable", async () => {
    const { one, store, make, set, changes, fetcher, root } = await createTestStore();
    const target = { id: m.id, version: one.version, sha256: one.room.sha256 };
    const revoked = signed(2, [], [target]);
    set({ ...revoked, signature: one.signature });
    expect((await store.catalog()).stale).toBe(true);
    expect(changes).not.toHaveBeenCalled();
    expect((await store.load(m.id)).manifest.id).toBe(m.id);
    set(signed(2, [], []));
    await store.catalog();
    expect((await store.load(m.id)).manifest.version).toBe(one.version);
    set(signed(3, [], [{ ...target, sha256: "0".repeat(64) }]));
    await store.catalog();
    expect((await make().load(m.id)).manifest.version).toBe(one.version);
    set(signed(4, [], [{ ...target, sha256: "bad" }]));
    expect((await store.catalog()).stale).toBe(true);
    await writeFile(
      join(root, "catalog.json"),
      JSON.stringify({ payload: revoked.catalog.toString("base64"), signature: one.signature }),
    );
    fetcher.mockClear();
    expect((await make().load(m.id)).manifest.version).toBe(one.version);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("restores a safe previous version offline and refuses rollback to the disabled package", async () => {
    const { one, two, store, make, set, changes, fetcher } = await createTestStore();
    set(two);
    await store.install(m.id, two.version);
    const record = { id: m.id, version: two.version, sha256: two.room.sha256 };
    set(signed(3, [two.room], [record]));
    await store.catalog();
    expect(changes).toHaveBeenCalledWith([record]);
    await expect(store.install(m.id, two.version)).rejects.toThrow(/停用/);
    expect((await store.downloads())[0]?.disabled).toBe(true);
    fetcher.mockClear();
    const offline = make();
    const room = await offline.load(m.id);
    expect(room.manifest.version).toBe(one.version);
    expect(room.notice).toContain("紧急停用");
    expect((await offline.downloads())[0]?.previousVersion).toBeUndefined();
    await expect(offline.change(m.id, "rollback")).rejects.toThrow(/停用/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "blocks all affected local copies at startup without contacting a host (dev=%s)",
    async (dev) => {
      const { one, two, make, store, set, fetcher } = await createTestStore(dev);
      set(two);
      await store.install(m.id, two.version);
      const disabled = [one, two].map(({ room }) => ({ id: m.id, version: room.version, sha256: room.sha256 }));
      set(signed(3, [], disabled));
      await store.catalog();
      set(one);
      expect((await store.catalog()).revision).toBe(3);
      fetcher.mockClear();
      await expect(make().load(m.id)).rejects.toThrow(/ROOM_DISABLED/);
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
});
