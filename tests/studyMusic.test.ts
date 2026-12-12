import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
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
import {
  BilibiliAudioClient,
  cleanBilibiliHtmlTitle,
  deriveWbiMixinKey,
  isAllowedBilibiliStreamUrl,
  parseBilibiliDuration,
  parseBilibiliInput,
  selectBilibiliDashAudio,
  signWbiParams,
} from "../electron/music/bilibiliClient";
import {
  isAllowedSpotifyPreviewUrl,
  isValidSpotifyUri,
  parseSpotifyEmbedHtml,
  parseSpotifyInput,
  SpotifyCatalogClient,
} from "../electron/music/spotifyClient";
import {
  isAllowedSpotifyExternalTarget,
  parseMacSpotifyStateOutput,
} from "../electron/music/spotifyDesktopBridge";
import {
  computeTonearmAngle,
  formatSliderPercent,
  isLyricCreditLine,
  pickDisplayLyricWhisper,
  TONEARM_INNER_GROOVE_DEG,
  TONEARM_OUTER_GROOVE_DEG,
  TONEARM_PARKED_DEG,
} from "../src/components/desktop/vinylHelpers";

// The Spotify parsing tests need neither the system shell nor an Electron binary.
vi.mock("electron", () => ({}));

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

describe("Vinyl turntable presentation helpers", () => {
  it("identifies LRC credit metadata lines without filtering real sung lyrics", () => {
    expect(isLyricCreditLine("编曲 : DIESI")).toBe(true);
    expect(isLyricCreditLine("作词/作曲：周杰伦")).toBe(true);
    expect(isLyricCreditLine("Mixed by John Doe")).toBe(true);
    expect(isLyricCreditLine("纯音乐，请欣赏")).toBe(true);
    expect(isLyricCreditLine("   ")).toBe(true);

    expect(isLyricCreditLine("故事的小黄花")).toBe(false);
    expect(isLyricCreditLine("她说：别回头看")).toBe(false);
  });

  it("suppresses intro credit lines in compact lyric whisper while showing sung lyrics", () => {
    const lines = [
      { timeSec: 0, text: "作词 : h3R3" },
      { timeSec: 1.2, text: "编曲 : DIESI" },
      { timeSec: 18.5, text: "忘不掉你的眼睛" },
    ];
    expect(pickDisplayLyricWhisper(lines, -1)).toBe("");
    expect(pickDisplayLyricWhisper(lines, 0)).toBe("");
    expect(pickDisplayLyricWhisper(lines, 1)).toBe("");
    expect(pickDisplayLyricWhisper(lines, 2)).toBe("忘不掉你的眼睛");
  });

  it("tracks tonearm angle from parked armrest through outer to inner vinyl groove", () => {
    expect(computeTonearmAngle(false, 60, 180)).toBe(TONEARM_PARKED_DEG);
    expect(computeTonearmAngle(true, 0, 180)).toBe(TONEARM_OUTER_GROOVE_DEG);
    expect(computeTonearmAngle(true, 90, 180)).toBeCloseTo(
      (TONEARM_OUTER_GROOVE_DEG + TONEARM_INNER_GROOVE_DEG) / 2,
      2,
    );
    expect(computeTonearmAngle(true, 240, 180)).toBe(TONEARM_INNER_GROOVE_DEG);
    expect(computeTonearmAngle(true, 10, 0)).toBe(TONEARM_OUTER_GROOVE_DEG);
  });

  it("clamps and formats custom range slider fill percentages", () => {
    expect(formatSliderPercent(0, 100)).toBe("0.00%");
    expect(formatSliderPercent(36, 100)).toBe("36.00%");
    expect(formatSliderPercent(150, 100)).toBe("100.00%");
    expect(formatSliderPercent(-5, 100)).toBe("0.00%");
    expect(formatSliderPercent(10, 0)).toBe("0%");
  });
});

describe("Bilibili audio & study playlist client", () => {
  it("parses BV, av, shortlink, favlist, UP season, and search keyword inputs", () => {
    expect(parseBilibiliInput("https://www.bilibili.com/video/BV1Pb4y1M7VV/?p=2")).toEqual({
      kind: "bvid",
      bvid: "BV1Pb4y1M7VV",
    });
    expect(parseBilibiliInput("BV1Pb4y1M7VV")).toEqual({ kind: "bvid", bvid: "BV1Pb4y1M7VV" });
    expect(parseBilibiliInput("av170001")).toEqual({ kind: "aid", aid: 170001 });
    expect(parseBilibiliInput("【学习BGM】 https://b23.tv/abc1234")).toEqual({
      kind: "shortlink",
      url: "https://b23.tv/abc1234",
    });
    expect(parseBilibiliInput("https://space.bilibili.com/42/favlist?fid=12345678")).toEqual({
      kind: "favlist",
      mediaId: "12345678",
    });
    expect(parseBilibiliInput("https://www.bilibili.com/medialist/detail/ml98765432")).toEqual({
      kind: "favlist",
      mediaId: "98765432",
    });
    expect(parseBilibiliInput("https://space.bilibili.com/88/lists/556677?type=season")).toEqual({
      kind: "season",
      seasonId: "556677",
      mid: "88",
    });
    expect(parseBilibiliInput("lofi 学习 纯音乐")).toEqual({
      kind: "keyword",
      keyword: "lofi 学习 纯音乐",
    });
  });

  it("derives WBI signatures, cleans search titles, parses durations, and filters stream URLs", () => {
    const imgKey = "7cd084941338484aae1ad9425b84077c";
    const subKey = "4932caff0ff746eab6f01bf08b70ac45";
    const mixin = deriveWbiMixinKey(imgKey, subKey);
    expect(mixin).toHaveLength(32);
    const signed = signWbiParams({ bvid: "BV1Pb4y1M7VV", cid: 123 }, imgKey, subKey, 1700000000);
    expect(signed).toContain("bvid=BV1Pb4y1M7VV&cid=123&wts=1700000000&w_rid=");
    expect(/w_rid=[0-9a-f]{32}$/.test(signed)).toBe(true);

    expect(cleanBilibiliHtmlTitle("【自习】<em class=\"keyword\">Lofi</em> &amp; 钢琴")).toBe("【自习】Lofi & 钢琴");
    expect(parseBilibiliDuration("12:34")).toBe(754);
    expect(parseBilibiliDuration("01:02:03")).toBe(3723);

    expect(isAllowedBilibiliStreamUrl("https://upos-sz-mirrorcos.bilivideo.com/upgcxcode/a.m4s")).toBe(true);
    expect(isAllowedBilibiliStreamUrl("https://127.0.0.1/evil.m4s")).toBe(false);
    expect(isAllowedBilibiliStreamUrl("http://upos-sz-mirrorcos.bilivideo.com/a.m4s")).toBe(false);
    expect(isAllowedBilibiliStreamUrl("https://example.com/a.m4s")).toBe(false);

    const picked = selectBilibiliDashAudio([
      { id: 30216, baseUrl: "https://cn-a.bilivideo.com/low.m4s" },
      { id: 30280, baseUrl: "https://cn-a.bilivideo.com/high.m4s", backupUrl: ["https://cn-b.bilivideo.com/high.m4s"] },
      { id: 30232, baseUrl: "https://cn-a.bilivideo.com/mid.m4s" },
    ]);
    expect(picked).toEqual({
      urls: ["https://cn-a.bilivideo.com/high.m4s", "https://cn-b.bilivideo.com/high.m4s"],
      qualityId: 30280,
      mimeType: "audio/mp4",
    });
  });

  it("auto-expands multi-P videos into playlists and resolves DASH audio via mock fetch", async () => {
    const client = new BilibiliAudioClient(async (url) => {
      if (url.includes("/x/frontend/finger/spi")) {
        return { ok: true, status: 200, json: async () => ({ code: 0, data: { b_3: "test_buvid3" } }) };
      }
      if (url.includes("/x/web-interface/nav")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: -101,
            data: {
              wbi_img: {
                img_url: "https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png",
                sub_url: "https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png",
              },
            },
          }),
        };
      }
      if (url.includes("/x/web-interface/view")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 0,
            data: {
              bvid: "BV1Pb4y1M7VV",
              title: "深夜书房钢琴合集",
              pic: "http://i0.hdslb.com/cover.jpg",
              owner: { name: "书房电台" },
              pages: [
                { cid: 1001, page: 1, part: "雨夜序曲", duration: 240 },
                { cid: 1002, page: 2, part: "暖灯独奏", duration: 310 },
              ],
            },
          }),
        };
      }
      if (url.includes("/x/player/wbi/playurl")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            code: 0,
            data: {
              dash: {
                audio: [{ id: 30280, baseUrl: "https://upos-sz-mirrorcos.bilivideo.com/audio.m4s" }],
              },
            },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ code: 0 }) };
    });

    const playlist = await client.resolveInput("https://www.bilibili.com/video/BV1Pb4y1M7VV");
    expect(playlist.kind).toBe("video");
    expect(playlist.tracks).toHaveLength(2);
    expect(playlist.tracks[0]).toMatchObject({
      bvid: "BV1Pb4y1M7VV",
      cid: 1001,
      page: 1,
      title: "雨夜序曲",
      coverUrl: "https://i0.hdslb.com/cover.jpg",
    });

    const stream = await client.getAudioStreamUrl("BV1Pb4y1M7VV", 1001);
    expect(stream.qualityId).toBe(30280);
    expect(stream.urls).toEqual(["https://upos-sz-mirrorcos.bilivideo.com/audio.m4s"]);
  });
});

describe("Spotify catalog client & macOS desktop bridge helpers", () => {
  it("parses Spotify playlist, album, track URLs, URIs, and validates external targets", () => {
    expect(parseSpotifyInput("https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn?si=abc")).toEqual({
      kind: "playlist",
      id: "37i9dQZF1DWWQRwui0ExPn",
    });
    expect(parseSpotifyInput("https://open.spotify.com/intl-zh/album/4aawyAB9vmqN3uQ7FjRGTy")).toEqual({
      kind: "album",
      id: "4aawyAB9vmqN3uQ7FjRGTy",
    });
    expect(parseSpotifyInput("spotify:track:2iHa9HTZqVoLeGv19VJuz7")).toEqual({
      kind: "track",
      id: "2iHa9HTZqVoLeGv19VJuz7",
    });
    expect(parseSpotifyInput("https://spotify.link/xyz123")).toEqual({
      kind: "shortlink",
      url: "https://spotify.link/xyz123",
    });
    expect(parseSpotifyInput("not-a-spotify-url")).toBeNull();

    expect(isValidSpotifyUri("spotify:track:2iHa9HTZqVoLeGv19VJuz7")).toBe(true);
    expect(isValidSpotifyUri("spotify:track:bad;rm -rf /")).toBe(false);
    expect(isAllowedSpotifyPreviewUrl("https://p.scdn.co/mp3-preview/abc123")).toBe(true);
    expect(isAllowedSpotifyPreviewUrl("https://evil.example.com/a.mp3")).toBe(false);
    expect(isAllowedSpotifyExternalTarget("spotify:playlist:37i9dQZF1DWWQRwui0ExPn")).toBe(true);
    expect(isAllowedSpotifyExternalTarget("https://open.spotify.com/track/2iHa9HTZqVoLeGv19VJuz7")).toBe(true);
    expect(isAllowedSpotifyExternalTarget("javascript:alert(1)")).toBe(false);
  });

  it("extracts tracks, covers, and preview streams from Spotify embed HTML", async () => {
    const mockNextData = {
      props: {
        pageProps: {
          state: {
            data: {
              entity: {
                type: "playlist",
                name: "lofi beats",
                uri: "spotify:playlist:37i9dQZF1DWWQRwui0ExPn",
                visualIdentity: { image: [{ url: "https://image-cdn-fa.spotifycdn.com/image/cover123" }] },
                trackList: [
                  {
                    uri: "spotify:track:2iHa9HTZqVoLeGv19VJuz7",
                    title: "Fan Season",
                    subtitle: "Unmade Bed",
                    duration: 127125,
                    audioPreview: { url: "https://p.scdn.co/mp3-preview/sample1" },
                  },
                ],
              },
            },
          },
        },
      },
    };
    const html = `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(mockNextData)}</script></body></html>`;
    const parsed = parseSpotifyEmbedHtml(html, "playlist", "37i9dQZF1DWWQRwui0ExPn");
    expect(parsed.name).toBe("lofi beats");
    expect(parsed.coverUrl).toBe("https://image-cdn-fa.spotifycdn.com/image/cover123");
    expect(parsed.tracks).toEqual([
      {
        id: "spotify:2iHa9HTZqVoLeGv19VJuz7",
        spotifyTrackId: "2iHa9HTZqVoLeGv19VJuz7",
        spotifyUri: "spotify:track:2iHa9HTZqVoLeGv19VJuz7",
        webUrl: "https://open.spotify.com/track/2iHa9HTZqVoLeGv19VJuz7",
        title: "Fan Season",
        artist: "Unmade Bed",
        album: "lofi beats",
        coverUrl: "https://image-cdn-fa.spotifycdn.com/image/cover123",
        durationSec: 127,
        previewUrl: "https://p.scdn.co/mp3-preview/sample1",
      },
    ]);

    const client = new SpotifyCatalogClient(async () => ({
      ok: true,
      status: 200,
      text: async () => html,
    }));
    const viaClient = await client.getEntityDetail("https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn");
    expect(viaClient.tracks).toHaveLength(1);
  });

  it("parses macOS Spotify AppleScript playback state safely", () => {
    expect(parseMacSpotifyStateOutput("NOT_RUNNING")).toEqual({ running: false, playing: false });
    const raw = [
      "playing",
      "spotify:track:2iHa9HTZqVoLeGv19VJuz7",
      "Fan Season",
      "Unmade Bed",
      "lofi beats",
      "https://i.scdn.co/image/abc",
      "42.5",
      "127125",
      "78",
    ].join("\u001f");
    expect(parseMacSpotifyStateOutput(raw)).toEqual({
      running: true,
      playing: true,
      trackUri: "spotify:track:2iHa9HTZqVoLeGv19VJuz7",
      trackId: "2iHa9HTZqVoLeGv19VJuz7",
      title: "Fan Season",
      artist: "Unmade Bed",
      album: "lofi beats",
      coverUrl: "https://i.scdn.co/image/abc",
      positionSec: 42.5,
      durationSec: 127,
      volume: 0.78,
    });
  });
});
