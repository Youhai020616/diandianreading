import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { shell } from "electron";
import type {
  SpotifyDesktopControlAction,
  SpotifyDesktopPlaybackState,
  SpotifyDesktopStatus,
} from "../../src/types/desktop/music";
import { isValidSpotifyUri } from "./spotifyClient";

const RECORD_SEP = "\u001f";

function runOsascript(script: string, args: string[] = [], timeoutMs = 2800): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "osascript",
      ["-e", script, "--", ...args],
      { timeout: timeoutMs, maxBuffer: 256 * 1024 },
      (err, stdout) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(String(stdout ?? "").trim());
      },
    );
  });
}

function isSpotifyAppInstalledDarwin(): boolean {
  const candidates = [
    "/Applications/Spotify.app",
    path.join(os.homedir(), "Applications", "Spotify.app"),
  ];
  return candidates.some((p) => fs.existsSync(p));
}

export function isAllowedSpotifyExternalTarget(raw: string): boolean {
  const trimmed = raw.trim();
  if (isValidSpotifyUri(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "open.spotify.com" || host === "www.spotify.com";
  } catch {
    return false;
  }
}

export function parseMacSpotifyStateOutput(raw: string): SpotifyDesktopPlaybackState {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "NOT_RUNNING") {
    return { running: false, playing: false };
  }
  const parts = trimmed.split(RECORD_SEP);
  if (parts.length < 9) {
    return { running: true, playing: false };
  }
  const [playerState, trackUri, title, artist, album, artworkUrl, posStr, durMsStr, volStr] = parts;
  const posSec = Number(posStr);
  const durMs = Number(durMsStr);
  const volNum = Number(volStr);
  const cleanUri = trackUri?.trim() || undefined;
  const trackIdMatch = cleanUri ? /^spotify:track:([A-Za-z0-9]{15,30})$/.exec(cleanUri) : null;

  return {
    running: true,
    playing: playerState === "playing",
    trackUri: cleanUri,
    trackId: trackIdMatch?.[1],
    title: title?.trim() || undefined,
    artist: artist?.trim() || undefined,
    album: album?.trim() || undefined,
    coverUrl: artworkUrl?.trim().startsWith("http") ? artworkUrl.trim().replace(/^http:\/\//i, "https://") : undefined,
    positionSec: Number.isFinite(posSec) && posSec >= 0 ? posSec : 0,
    durationSec: Number.isFinite(durMs) && durMs > 0 ? Math.round(durMs / 1000) : 0,
    volume: Number.isFinite(volNum) ? Math.max(0, Math.min(1, volNum / 100)) : undefined,
  };
}

/**
 * Native local Spotify Desktop bridge:
 * - macOS: detects Spotify.app and provides zero-config full-track AppleScript control
 *   (play URI in context, play/pause, next/prev, seek, volume, live playback state polling)
 *   without ever auto-launching Spotify on status polls.
 * - Windows / Linux: exposes clean external launch into local Spotify client / web player.
 */
export class SpotifyDesktopBridge {
  private readonly platform: NodeJS.Platform;

  constructor(platform: NodeJS.Platform = process.platform) {
    this.platform = platform;
  }

  async getStatus(): Promise<SpotifyDesktopStatus> {
    if (this.platform !== "darwin") {
      return {
        platform: this.platform,
        installed: false,
        running: false,
        canRemoteControl: false,
      };
    }

    const installed = isSpotifyAppInstalledDarwin();
    if (!installed) {
      return {
        platform: "darwin",
        installed: false,
        running: false,
        canRemoteControl: false,
      };
    }

    let running = false;
    try {
      const out = await runOsascript(
        'if application "Spotify" is running then return "1"\nreturn "0"',
        [],
        1800,
      );
      running = out === "1";
    } catch {
      running = false;
    }

    return {
      platform: "darwin",
      installed: true,
      running,
      canRemoteControl: true,
    };
  }

  async getPlaybackState(): Promise<SpotifyDesktopPlaybackState> {
    if (this.platform !== "darwin" || !isSpotifyAppInstalledDarwin()) {
      return { running: false, playing: false };
    }

    const script = [
      'if application "Spotify" is not running then return "NOT_RUNNING"',
      'tell application "Spotify"',
      "  set st to player state as string",
      '  set tid to ""',
      '  set tname to ""',
      '  set tartist to ""',
      '  set talbum to ""',
      '  set tart to ""',
      "  set tdur to 0",
      "  try",
      "    set tid to id of current track",
      "    set tname to name of current track",
      "    set tartist to artist of current track",
      "    set talbum to album of current track",
      "    set tart to artwork url of current track",
      "    set tdur to duration of current track",
      "  end try",
      "  set ppos to player position",
      "  set svol to sound volume",
      '  set sep to ASCII character 31',
      "  return st & sep & tid & sep & tname & sep & tartist & sep & talbum & sep & tart & sep & (ppos as string) & sep & (tdur as string) & sep & (svol as string)",
      "end tell",
    ].join("\n");

    try {
      const out = await runOsascript(script, [], 2200);
      return parseMacSpotifyStateOutput(out);
    } catch {
      return { running: false, playing: false };
    }
  }

  async playTrack(trackUri: string, contextUri?: string): Promise<SpotifyDesktopPlaybackState> {
    const cleanTrackUri = trackUri.trim();
    if (!isValidSpotifyUri(cleanTrackUri)) {
      throw new Error("无效的 Spotify 曲目 URI");
    }
    const cleanContextUri =
      contextUri && isValidSpotifyUri(contextUri.trim()) ? contextUri.trim() : "";

    if (this.platform !== "darwin" || !isSpotifyAppInstalledDarwin()) {
      await this.openExternal(cleanTrackUri);
      return { running: false, playing: false };
    }

    const script = [
      "on run argv",
      "  set trackUri to item 1 of argv",
      "  set ctxUri to item 2 of argv",
      '  tell application "Spotify"',
      '    if ctxUri is not "" then',
      "      play track trackUri in context ctxUri",
      "    else",
      "      play track trackUri",
      "    end if",
      "  end tell",
      "end run",
    ].join("\n");

    await runOsascript(script, [cleanTrackUri, cleanContextUri], 6000);
    return this.getPlaybackState();
  }

  async control(
    action: SpotifyDesktopControlAction,
    value?: number,
  ): Promise<SpotifyDesktopPlaybackState> {
    if (this.platform !== "darwin" || !isSpotifyAppInstalledDarwin()) {
      return { running: false, playing: false };
    }

    let body = "";
    const args: string[] = [];
    if (action === "play") {
      body = "play";
    } else if (action === "pause") {
      body = "pause";
    } else if (action === "toggle") {
      body = "playpause";
    } else if (action === "next") {
      body = "next track";
    } else if (action === "previous") {
      body = "previous track";
    } else if (action === "seek") {
      const sec = Math.max(0, Number(value ?? 0));
      args.push(String(Math.round(sec * 10) / 10));
      body = "set player position to (item 1 of argv as number)";
    } else if (action === "volume") {
      const pct = Math.max(0, Math.min(100, Math.round(Number(value ?? 0.7) * 100)));
      args.push(String(pct));
      body = "set sound volume to (item 1 of argv as integer)";
    } else {
      return this.getPlaybackState();
    }

    const script = [
      "on run argv",
      '  if application "Spotify" is not running then return "NOT_RUNNING"',
      '  tell application "Spotify"',
      `    ${body}`,
      "  end tell",
      '  return "OK"',
      "end run",
    ].join("\n");

    try {
      await runOsascript(script, args, 2800);
    } catch {
      // Fall through to state query
    }
    return this.getPlaybackState();
  }

  async openExternal(uriOrUrl: string): Promise<{ opened: boolean }> {
    const trimmed = uriOrUrl.trim();
    if (!isAllowedSpotifyExternalTarget(trimmed)) {
      throw new Error("不支持打开非 Spotify 链接");
    }
    try {
      await shell.openExternal(trimmed);
      return { opened: true };
    } catch {
      // Fallback from spotify: URI to https://open.spotify.com/... if app scheme is unregistered
      const m = /^spotify:(track|album|playlist):([A-Za-z0-9]{15,30})$/.exec(trimmed);
      if (m) {
        await shell.openExternal(`https://open.spotify.com/${m[1]}/${m[2]}`);
        return { opened: true };
      }
      return { opened: false };
    }
  }
}
