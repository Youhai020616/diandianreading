import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  collectAudioFilesFromPaths,
  extractLocalTrackRecord,
  getAudioMimeType,
  parseAudioFilename,
  readSiblingLrcFile,
} from "../electron/music/localAudioScanner";
import {
  encryptWeapiBody,
  mergeCookieHeader,
  NeteaseMusicClient,
  normalizeNeteaseHttpsUrl,
  parseLrcLyrics,
  parseNeteasePlaylistId,
} from "../electron/music/neteaseClient";
import {
  clampVinylDragPosition,
  computeVinylWindowGeometry,
  extractVinylAnchorFromWindowBounds,
  VINYL_DISC_EDGE_PAD,
  VINYL_DISC_SIZE,
  VINYL_WINDOW_SIZE,
} from "../electron/music/vinylGeometry";
import viteConfig from "../vite.config";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "diandian-music-test-"));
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

describe("NetEase Cloud Music helpers & WEAPI client", () => {
  it("parses NetEase playlist IDs from desktop URLs, mobile URLs, and raw IDs", () => {
    expect(parseNeteasePlaylistId("3778678")).toBe("3778678");
    expect(parseNeteasePlaylistId("https://music.163.com/#/playlist?id=3778678")).toBe("3778678");
    expect(parseNeteasePlaylistId("https://y.music.163.com/m/playlist?id=19723756&userid=1234")).toBe(
      "19723756",
    );
    expect(parseNeteasePlaylistId("https://music.163.com/playlist/2884035")).toBe("2884035");
    expect(parseNeteasePlaylistId("not-a-playlist")).toBeNull();
  });

  it("parses LRC synchronized lyrics including multi-timestamp lines", () => {
    const lrc = [
      "[ti:晴天]",
      "[00:01.50] 故事的小黄花",
      "[00:05.200][00:25.00] 从出生那年就飘着",
      "[00:03.00]   ",
    ].join("\n");
    const lines = parseLrcLyrics(lrc);
    expect(lines).toEqual([
      { timeSec: 1.5, text: "故事的小黄花" },
      { timeSec: 5.2, text: "从出生那年就飘着" },
      { timeSec: 25, text: "从出生那年就飘着" },
    ]);
  });

  it("encrypts WEAPI payloads and merges Set-Cookie jars cleanly", () => {
    const encoded = encryptWeapiBody({ id: "3778678" });
    const params = new URLSearchParams(encoded);
    expect(params.get("params")?.length).toBeGreaterThan(20);
    expect(params.get("encSecKey")).toMatch(/^[0-9a-f]{256}$/);

    const merged = mergeCookieHeader("MUSIC_U=old; foo=1", [
      "MUSIC_U=fresh-token; Path=/; HttpOnly",
      "__csrf=abc123; Path=/",
      "foo=; Max-Age=0",
    ]);
    expect(merged).toContain("MUSIC_U=fresh-token");
    expect(merged).toContain("__csrf=abc123");
    expect(merged).not.toContain("foo=");
    expect(normalizeNeteaseHttpsUrl("http://m801.music.126.net/a.mp3")).toBe(
      "https://m801.music.126.net/a.mp3",
    );
  });

  it("handles NetEase QR polling, playlist detail, and HTTPS audio URL normalization via mock fetch", async () => {
    const client = new NeteaseMusicClient(async (url) => {
      if (url.includes("/weapi/login/qrcode/client/login")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ code: 803, message: "ok" }),
          headers: {
            getSetCookie: () => ["MUSIC_U=secret_token; Path=/", "__csrf=csrf_tok; Path=/"],
            get: () => null,
          },
        };
      }
      if (url.includes("/weapi/w/nuser/account/get")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            profile: { userId: 42, nickname: "书房听众", avatarUrl: "http://p1.music.126.net/a.jpg" },
          }),
          headers: { get: () => null },
        };
      }
      if (url.includes("/weapi/song/enhance/player/url/v1")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 200,
            data: [{ url: "http://m801.music.126.net/test.m4a", br: 320000, freeTrialInfo: null }],
          }),
          headers: { get: () => null },
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ code: 200 }),
        headers: { get: () => null },
      };
    });

    const poll = await client.pollQrLogin("test-key");
    expect(poll.status).toBe("confirmed");
    expect(poll.cookie).toContain("MUSIC_U=secret_token");
    expect(poll.profile).toEqual({
      loggedIn: true,
      userId: 42,
      nickname: "书房听众",
      avatarUrl: "https://p1.music.126.net/a.jpg",
    });

    const audio = await client.getSongPlayUrl(12345, poll.cookie);
    expect(audio).toEqual({
      url: "https://m801.music.126.net/test.m4a",
      isTrial: false,
      br: 320000,
    });
  });
});

describe("Local study audio scanner", () => {
  it("parses artist/title from filenames and resolves MIME types", () => {
    expect(parseAudioFilename("/music/01. 久石让 - Summer.flac")).toEqual({
      artist: "久石让",
      title: "Summer",
    });
    expect(parseAudioFilename("/music/NightStudy.mp3")).toEqual({
      artist: "本地音乐",
      title: "NightStudy",
    });
    expect(getAudioMimeType("track.flac")).toBe("audio/flac");
    expect(getAudioMimeType("track.mp3")).toBe("audio/mpeg");
    expect(getAudioMimeType("track.m4a")).toBe("audio/mp4");
  });

  it("scans directories recursively for supported audio and reads sibling .lrc lyrics", () => {
    const dir = makeTempDir();
    const sub = path.join(dir, "album");
    fs.mkdirSync(sub, { recursive: true });
    const mp3Path = path.join(sub, "坂本龙一 - Merry Christmas Mr. Lawrence.mp3");
    const lrcPath = path.join(sub, "坂本龙一 - Merry Christmas Mr. Lawrence.lrc");
    fs.writeFileSync(mp3Path, Buffer.from("fake-mp3-bytes"));
    fs.writeFileSync(path.join(sub, "notes.txt"), "ignore me");
    fs.writeFileSync(lrcPath, "[00:02.00] 纯音乐 · 请欣赏\n", "utf8");

    const found = collectAudioFilesFromPaths([dir]);
    expect(found).toEqual([path.resolve(mp3Path)]);

    const record = extractLocalTrackRecord(mp3Path);
    expect(record.id).toMatch(/^local:[0-9a-f]{16}$/);
    expect(record.artist).toBe("坂本龙一");
    expect(record.title).toBe("Merry Christmas Mr. Lawrence");

    const lyrics = readSiblingLrcFile(mp3Path);
    expect(lyrics.lines).toEqual([{ timeSec: 2, text: "纯音乐 · 请欣赏" }]);
  });
});

describe("Floating corner vinyl window geometry", () => {
  const parentBounds = { x: 100, y: 80, width: 1280, height: 800 };

  it("computes fixed-size bottom-right bounds expanding leftward with exact disc alignment", () => {
    const anchor = { offsetRight: 18, offsetBottom: 18 };
    const geo = computeVinylWindowGeometry(parentBounds, anchor);

    expect(geo.width).toBe(VINYL_WINDOW_SIZE.width);
    expect(geo.height).toBe(VINYL_WINDOW_SIZE.height);
    expect(geo.expandDir).toBe("left");
    expect(geo.discBounds.x + geo.discBounds.width).toBe(parentBounds.x + parentBounds.width - 18);
    expect(geo.discBounds.y + geo.discBounds.height).toBe(parentBounds.y + parentBounds.height - 18);
    expect(geo.x + geo.width - VINYL_DISC_EDGE_PAD).toBe(geo.discBounds.x + geo.discBounds.width);

    const extracted = extractVinylAnchorFromWindowBounds(parentBounds, geo, geo.expandDir);
    expect(extracted).toEqual(anchor);
  });

  it("flips expansion rightward when dragged near the left side and clamps drag to visible disc", () => {
    const anchor = { offsetRight: 1180, offsetBottom: 24 };
    const geo = computeVinylWindowGeometry(parentBounds, anchor);

    expect(geo.expandDir).toBe("right");
    expect(geo.x + VINYL_DISC_EDGE_PAD).toBe(geo.discBounds.x);
    expect(geo.discBounds.width).toBe(VINYL_DISC_SIZE);

    const clamped = clampVinylDragPosition(parentBounds, "left", -500, -500);
    const extracted = extractVinylAnchorFromWindowBounds(
      parentBounds,
      { ...clamped, width: VINYL_WINDOW_SIZE.width, height: VINYL_WINDOW_SIZE.height },
      "left",
    );
    expect(extracted.offsetRight).toBeLessThanOrEqual(parentBounds.width - VINYL_DISC_SIZE - 10);
    expect(extracted.offsetBottom).toBeLessThanOrEqual(parentBounds.height - VINYL_DISC_SIZE - 10);
  });
});

describe("Production renderer CSP for study music", () => {
  it("allows NetEase HTTPS streams and local study-audio:// tracks in media-src", () => {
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
    const mediaSrcDirective = cspContent
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("media-src "));
    expect(mediaSrcDirective).toBeDefined();

    const tokens = new Set((mediaSrcDirective ?? "").split(/\s+/).slice(1));
    expect(tokens.has("'self'")).toBe(true);
    expect(tokens.has("data:")).toBe(true);
    expect(tokens.has("blob:")).toBe(true);
    expect(tokens.has("https:")).toBe(true);

    const serviceSrc = fs.readFileSync(
      path.resolve(__dirname, "../electron/music/studyMusicService.ts"),
      "utf8",
    );
    const schemeMatch = /export const STUDY_AUDIO_SCHEME\s*=\s*"([^"]+)"/.exec(serviceSrc);
    expect(schemeMatch?.[1]).toBe("study-audio");
    expect(tokens.has(`${schemeMatch?.[1]}:`)).toBe(true);
  });
});
