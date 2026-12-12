import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDemoTestCartridgeSwf,
  deriveFlashGameTitle,
  isAllowedRemoteSwfUrl,
  parseSwfHeader,
} from "../electron/flash/swfValidator";
import {
  CURATED_FLASH_CATALOG,
  FlashCatalogClient,
  normalizeArchiveSearchQuery,
  pickPrimaryArchiveSwfFile,
} from "../electron/flash/flashCatalogClient";
import {
  buildFlashPlayerHtml,
  BUILTIN_DEMO_FLASH_ID,
  StudyFlashService,
} from "../electron/flash/studyFlashService";
import viteConfig from "../vite.config";

// Test local Flash data without registering a protocol or installing Electron.
vi.mock("electron", () => ({}));

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "diandian-flash-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("SWF binary validator & original demo cartridge generator", () => {
  it("builds a spec-valid uncompressed FWS v6 demo cartridge with exact dimensions and End tag", () => {
    const buf = buildDemoTestCartridgeSwf();
    expect(buf.subarray(0, 3).toString("ascii")).toBe("FWS");
    expect(buf.readUInt32LE(4)).toBe(buf.length);
    expect(buf.readUInt16LE(buf.length - 2)).toBe(0);

    const meta = parseSwfHeader(buf);
    expect(meta).toEqual({
      compression: "FWS",
      version: 6,
      uncompressedLength: buf.length,
      stageWidth: 640,
      stageHeight: 400,
      frameRate: 30,
      frameCount: 90,
    });
  });

  it("parses zlib-compressed CWS headers and rejects non-SWF payloads", () => {
    const fws = buildDemoTestCartridgeSwf();
    const compressedBody = zlib.deflateSync(fws.subarray(8));
    const cwsHeader = Buffer.alloc(8);
    cwsHeader.write("CWS", 0, "ascii");
    cwsHeader.writeUInt8(10, 3);
    cwsHeader.writeUInt32LE(fws.length, 4);
    const cws = Buffer.concat([cwsHeader, compressedBody]);

    const meta = parseSwfHeader(cws);
    expect(meta).toMatchObject({
      compression: "CWS",
      version: 10,
      stageWidth: 640,
      stageHeight: 400,
      frameRate: 30,
      frameCount: 90,
    });

    expect(parseSwfHeader(Buffer.from("<html>not a swf</html>"))).toBeNull();
    expect(parseSwfHeader(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBeNull();
  });

  it("enforces strict HTTPS SSRF allowlist for remote SWF URLs and derives clean titles", () => {
    expect(isAllowedRemoteSwfUrl("https://cdn.example.org/games/castle.swf")).toBe(true);
    expect(isAllowedRemoteSwfUrl("http://cdn.example.org/games/castle.swf")).toBe(false);
    expect(isAllowedRemoteSwfUrl("https://localhost/game.swf")).toBe(false);
    expect(isAllowedRemoteSwfUrl("https://127.0.0.1/game.swf")).toBe(false);
    expect(isAllowedRemoteSwfUrl("https://192.168.1.10/game.swf")).toBe(false);
    expect(isAllowedRemoteSwfUrl("file:///tmp/game.swf")).toBe(false);

    expect(deriveFlashGameTitle("/Users/demo/超级玛丽_经典版.swf")).toBe("超级玛丽 经典版");
    expect(deriveFlashGameTitle("https://example.com/swf/%E9%BB%84%E9%87%91%E7%9F%BF%E5%B7%A5.swf?v=2")).toBe(
      "黄金矿工",
    );
  });
});

describe("StudyFlashService library persistence & CSP", () => {
  it("imports local and dropped SWFs, pins/renames them, and safely removes without deleting original user files", () => {
    const userData = makeTempDir();
    const gamesDir = makeTempDir();
    const userSwfPath = path.join(gamesDir, "gold_miner.swf");
    fs.writeFileSync(userSwfPath, buildDemoTestCartridgeSwf());
    fs.writeFileSync(path.join(gamesDir, "fake.swf"), Buffer.from("not-a-valid-swf-file"));

    const svc = new StudyFlashService(userData);
    expect(svc.listGames().map((g) => g.id)).toEqual([BUILTIN_DEMO_FLASH_ID]);

    const imported = svc.importLocalPaths([gamesDir]);
    expect(imported.addedCount).toBe(1);
    expect(imported.firstAddedId).toMatch(/^local:[0-9a-f]{16}$/);
    const localId = imported.firstAddedId!;

    svc.renameGame(localId, "黄金矿工怀旧版");
    svc.togglePin(localId);

    const dropped = svc.importDroppedBuffer("alien_hominid.swf", new Uint8Array(buildDemoTestCartridgeSwf()));
    expect(dropped.game.id).toMatch(/^local:drop:[0-9a-f]{16}$/);

    // Reload from disk with a fresh service instance
    const reloaded = new StudyFlashService(userData);
    const list = reloaded.listGames();
    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({ id: localId, title: "黄金矿工怀旧版", pinned: true });

    // Removing the user-linked local game must NOT delete their original file
    reloaded.removeGame(localId);
    expect(fs.existsSync(userSwfPath)).toBe(true);
    expect(reloaded.listGames()).toHaveLength(2);
    expect(reloaded.cancelActiveDownload()).toEqual({ canceled: false });
  });

  it("allows study-flash: in production renderer frame-src CSP and stages Ruffle runtime files", () => {
    const plugins = (viteConfig.plugins ?? []).flat();
    const cspPlugin = plugins.find(
      (plugin): plugin is { name: string; transformIndexHtml: (html: string, ctx: { path: string }) => { tags: Array<{ attrs?: Record<string, string> }> } } =>
        Boolean(plugin && typeof plugin === "object" && "name" in plugin && plugin.name === "diandian:inject-csp-meta"),
    );
    expect(cspPlugin).toBeDefined();
    const transformed = cspPlugin!.transformIndexHtml("<html><head></head></html>", {
      path: "/index.html",
    });
    const cspContent =
      transformed.tags.find((t) => t.attrs?.["http-equiv"] === "Content-Security-Policy")?.attrs?.content ?? "";
    const frameSrc = cspContent
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("frame-src "));
    expect(frameSrc).toContain("study-flash:");

    const pkgDir = path.resolve(__dirname, "../node_modules/@ruffle-rs/ruffle");
    expect(fs.existsSync(path.join(pkgDir, "ruffle.js"))).toBe(true);
    const wasmFiles = fs.readdirSync(pkgDir).filter((f) => f.endsWith(".wasm"));
    expect(wasmFiles.length).toBeGreaterThan(0);

    // Ensure generated player HTML inline scripts parse cleanly with zero syntax errors
    const html = buildFlashPlayerHtml("fl_test_nonce_12345");
    expect(html).toContain("splashScreen: true");
    expect(html).toContain('addEventListener("loadeddata"');
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
    expect(scripts.length).toBeGreaterThanOrEqual(2);
    for (const code of scripts) {
      expect(() => new vm.Script(code)).not.toThrow();
    }
  });
});

describe("Flash curated catalog & Internet Archive search client", () => {
  it("maps Chinese game aliases and picks primary root SWF over nested preloaders", () => {
    expect(CURATED_FLASH_CATALOG.length).toBeGreaterThanOrEqual(16);
    for (const item of CURATED_FLASH_CATALOG) {
      expect(isAllowedRemoteSwfUrl(item.swfUrl)).toBe(true);
      expect(item.category.length).toBeGreaterThan(0);
      expect(item.sizeLabel.length).toBeGreaterThan(0);
    }
    expect(normalizeArchiveSearchQuery("黄金矿工")).toBe("gold miner");
    expect(normalizeArchiveSearchQuery("俄罗斯方块")).toBe("tetris");
    expect(normalizeArchiveSearchQuery("Alien Hominid")).toBe("Alien Hominid");

    const picked = pickPrimaryArchiveSwfFile([
      { name: "readme.txt", size: "100" },
      { name: "sub/main.swf", size: "500000" },
      { name: "preloader.swf", size: "200000" },
      { name: "gold01.swf", size: "298764" },
    ]);
    expect(picked).toEqual({ name: "gold01.swf", sizeBytes: 298764 });
  });

  it("filters giant Archive bundles (>55MB), ranks fast classics (<=12MB) first, and resolves SWF URL", async () => {
    const client = new FlashCatalogClient(async (url) => {
      if (url.includes("/advancedsearch.php")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            response: {
              docs: [
                {
                  identifier: "SuperMarioCrossoverOffline",
                  title: "Super Mario Crossover Offline",
                  downloads: 99000,
                  item_size: 132 * 1024 * 1024,
                },
                {
                  identifier: "heavy_mario_remix",
                  title: "Heavy Mario Remix",
                  downloads: 20000,
                  item_size: 28 * 1024 * 1024,
                },
                {
                  identifier: "gold01_202103_flash",
                  title: "Gold Miner",
                  creator: "GameRival",
                  downloads: 5400,
                  item_size: 300_000,
                },
              ],
            },
          }),
        };
      }
      if (url.includes("/metadata/gold01_202103_flash")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            metadata: { title: "Gold Miner" },
            files: [{ name: "gold01.swf", size: "298764" }],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });

    const hits = await client.searchArchiveGames("黄金矿工");
    expect(hits).toEqual([
      {
        identifier: "gold01_202103_flash",
        title: "Gold Miner",
        creator: "GameRival",
        downloads: 5400,
        sizeBytes: 300_000,
      },
      {
        identifier: "heavy_mario_remix",
        title: "Heavy Mario Remix",
        creator: undefined,
        downloads: 20000,
        sizeBytes: 28 * 1024 * 1024,
      },
    ]);

    const resolved = await client.resolveArchiveSwfUrl("gold01_202103_flash");
    expect(resolved).toEqual({
      swfUrl: "https://archive.org/download/gold01_202103_flash/gold01.swf",
      title: "Gold Miner",
    });
  });
});
