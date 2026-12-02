import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parseLrcLyrics, type SyncedLyricLine } from "./neteaseClient";

export const SUPPORTED_AUDIO_EXTENSIONS = new Set([
  ".mp3",
  ".flac",
  ".m4a",
  ".wav",
  ".ogg",
  ".aac",
  ".opus",
  ".webm",
]);

export interface LocalAudioTrackRecord {
  id: string;
  filePath: string;
  title: string;
  artist: string;
  album?: string;
  coverDataUrl?: string;
  ext: string;
  addedAt: string;
}

export function getAudioMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".mp3":
      return "audio/mpeg";
    case ".flac":
      return "audio/flac";
    case ".m4a":
      return "audio/mp4";
    case ".wav":
      return "audio/wav";
    case ".ogg":
    case ".opus":
      return "audio/ogg";
    case ".aac":
      return "audio/aac";
    case ".webm":
      return "audio/webm";
    default:
      return "application/octet-stream";
  }
}

export function parseAudioFilename(filePath: string): { title: string; artist: string } {
  const base = path.basename(filePath, path.extname(filePath)).trim();
  const cleaned = base.replace(/^\d{1,3}[\s._-]+/, "").trim() || base;
  const dashSplit = cleaned.split(/\s+-\s+/);
  if (dashSplit.length >= 2) {
    const artist = dashSplit[0]!.trim();
    const title = dashSplit.slice(1).join(" - ").trim();
    if (artist && title) {
      return { title, artist };
    }
  }
  return { title: cleaned || "本地曲目", artist: "本地音乐" };
}

function decodeId3Text(buf: Buffer): string {
  if (buf.length === 0) return "";
  const encoding = buf[0]!;
  const body = buf.subarray(1);
  if (encoding === 0) {
    return body.toString("latin1").replace(/\0+$/g, "").trim();
  }
  if (encoding === 3) {
    return body.toString("utf8").replace(/\0+$/g, "").trim();
  }
  if (encoding === 1 || encoding === 2) {
    try {
      const isBe =
        encoding === 2 || (body.length >= 2 && body[0] === 0xfe && body[1] === 0xff);
      const start =
        body.length >= 2 &&
        ((body[0] === 0xff && body[1] === 0xfe) || (body[0] === 0xfe && body[1] === 0xff))
          ? 2
          : 0;
      const slice = body.subarray(start);
      if (isBe) {
        const swapped = Buffer.allocUnsafe(slice.length - (slice.length % 2));
        for (let i = 0; i < swapped.length; i += 2) {
          swapped[i] = slice[i + 1]!;
          swapped[i + 1] = slice[i]!;
        }
        return swapped.toString("utf16le").replace(/\0+$/g, "").trim();
      }
      return slice.toString("utf16le").replace(/\0+$/g, "").trim();
    } catch {
      return "";
    }
  }
  return body.toString("utf8").replace(/\0+$/g, "").trim();
}

function parseId3v2Metadata(head: Buffer): {
  title?: string;
  artist?: string;
  album?: string;
  coverDataUrl?: string;
} {
  if (head.length < 10 || head.toString("ascii", 0, 3) !== "ID3") return {};
  const version = head[3]!;
  if (version < 3 || version > 4) return {};
  const tagSize =
    ((head[6]! & 0x7f) << 21) |
    ((head[7]! & 0x7f) << 14) |
    ((head[8]! & 0x7f) << 7) |
    (head[9]! & 0x7f);
  const limit = Math.min(head.length, 10 + tagSize);

  let offset = 10;
  let title: string | undefined;
  let artist: string | undefined;
  let album: string | undefined;
  let coverDataUrl: string | undefined;

  while (offset + 10 <= limit) {
    const frameId = head.toString("ascii", offset, offset + 4);
    if (!/^[A-Z0-9]{4}$/.test(frameId)) break;
    const size =
      version === 4
        ? ((head[offset + 4]! & 0x7f) << 21) |
          ((head[offset + 5]! & 0x7f) << 14) |
          ((head[offset + 6]! & 0x7f) << 7) |
          (head[offset + 7]! & 0x7f)
        : head.readUInt32BE(offset + 4);
    offset += 10;
    if (size <= 0 || offset + size > limit) break;
    const payload = head.subarray(offset, offset + size);
    offset += size;

    if (frameId === "TIT2" && !title) {
      title = decodeId3Text(payload) || undefined;
    } else if (frameId === "TPE1" && !artist) {
      artist = decodeId3Text(payload) || undefined;
    } else if (frameId === "TALB" && !album) {
      album = decodeId3Text(payload) || undefined;
    } else if (frameId === "APIC" && !coverDataUrl && payload.length > 16) {
      const enc = payload[0]!;
      const mimeEnd = payload.indexOf(0, 1);
      if (mimeEnd > 1) {
        const mime = payload.toString("ascii", 1, mimeEnd).trim() || "image/jpeg";
        let descPos = mimeEnd + 2; // skip null + picture type byte
        if (enc === 1 || enc === 2) {
          while (descPos + 1 < payload.length && !(payload[descPos] === 0 && payload[descPos + 1] === 0)) {
            descPos += 2;
          }
          descPos += 2;
        } else {
          const descEnd = payload.indexOf(0, descPos);
          descPos = descEnd >= 0 ? descEnd + 1 : payload.length;
        }
        const imgBuf = payload.subarray(descPos);
        if (imgBuf.length > 64 && imgBuf.length <= 320_000 && /^image\/(jpeg|jpg|png|webp)$/i.test(mime)) {
          coverDataUrl = `data:${mime.toLowerCase()};base64,${imgBuf.toString("base64")}`;
        }
      }
    }
  }

  return { title, artist, album, coverDataUrl };
}

function parseFlacMetadata(head: Buffer): {
  title?: string;
  artist?: string;
  album?: string;
  coverDataUrl?: string;
} {
  if (head.length < 8 || head.toString("ascii", 0, 4) !== "fLaC") return {};
  let offset = 4;
  let title: string | undefined;
  let artist: string | undefined;
  let album: string | undefined;
  let coverDataUrl: string | undefined;

  while (offset + 4 <= head.length) {
    const header = head[offset]!;
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const len = (head[offset + 1]! << 16) | (head[offset + 2]! << 8) | head[offset + 3]!;
    offset += 4;
    if (len < 0 || offset + len > head.length) break;
    const block = head.subarray(offset, offset + len);
    offset += len;

    if (blockType === 4 && block.length >= 8) {
      // VORBIS_COMMENT
      let pos = 0;
      const vendorLen = block.readUInt32LE(pos);
      pos += 4 + vendorLen;
      if (pos + 4 <= block.length) {
        const count = block.readUInt32LE(pos);
        pos += 4;
        for (let i = 0; i < count && pos + 4 <= block.length; i++) {
          const cLen = block.readUInt32LE(pos);
          pos += 4;
          if (pos + cLen > block.length) break;
          const entry = block.toString("utf8", pos, pos + cLen);
          pos += cLen;
          const eq = entry.indexOf("=");
          if (eq <= 0) continue;
          const key = entry.slice(0, eq).toUpperCase();
          const val = entry.slice(eq + 1).trim();
          if (key === "TITLE" && val && !title) title = val;
          else if (key === "ARTIST" && val && !artist) artist = val;
          else if (key === "ALBUM" && val && !album) album = val;
        }
      }
    } else if (blockType === 6 && !coverDataUrl && block.length > 32) {
      // PICTURE
      let pos = 4; // skip picture type
      const mimeLen = block.readUInt32BE(pos);
      pos += 4;
      if (pos + mimeLen + 4 <= block.length) {
        const mime = block.toString("ascii", pos, pos + mimeLen).trim();
        pos += mimeLen;
        const descLen = block.readUInt32BE(pos);
        pos += 4 + descLen + 16; // skip description + width/height/depth/colors
        if (pos + 4 <= block.length) {
          const dataLen = block.readUInt32BE(pos);
          pos += 4;
          if (
            dataLen > 64 &&
            dataLen <= 320_000 &&
            pos + dataLen <= block.length &&
            /^image\/(jpeg|jpg|png|webp)$/i.test(mime)
          ) {
            coverDataUrl = `data:${mime.toLowerCase()};base64,${block.subarray(pos, pos + dataLen).toString("base64")}`;
          }
        }
      }
    }

    if (isLast) break;
  }

  return { title, artist, album, coverDataUrl };
}

export function extractLocalTrackRecord(filePath: string): LocalAudioTrackRecord {
  const resolved = path.resolve(filePath);
  const ext = path.extname(resolved).toLowerCase();
  const fallback = parseAudioFilename(resolved);
  let meta: { title?: string; artist?: string; album?: string; coverDataUrl?: string } = {};

  try {
    const fd = fs.openSync(resolved, "r");
    try {
      const buf = Buffer.alloc(Math.min(512 * 1024, fs.fstatSync(fd).size));
      if (buf.length > 0) {
        fs.readSync(fd, buf, 0, buf.length, 0);
        if (ext === ".mp3") {
          meta = parseId3v2Metadata(buf);
        } else if (ext === ".flac") {
          meta = parseFlacMetadata(buf);
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // Fall back to filename metadata on read errors.
  }

  const hash = crypto.createHash("sha256").update(resolved).digest("hex").slice(0, 16);
  return {
    id: `local:${hash}`,
    filePath: resolved,
    title: meta.title || fallback.title,
    artist: meta.artist || fallback.artist,
    album: meta.album,
    coverDataUrl: meta.coverDataUrl,
    ext,
    addedAt: new Date().toISOString(),
  };
}

export function readSiblingLrcFile(audioFilePath: string): { lines: SyncedLyricLine[]; rawLrc: string } {
  const lrcPath = audioFilePath.replace(/\.[^.]+$/, ".lrc");
  if (!fs.existsSync(lrcPath)) return { lines: [], rawLrc: "" };
  try {
    const buf = fs.readFileSync(lrcPath);
    if (buf.length > 512 * 1024) return { lines: [], rawLrc: "" };
    let text = buf.toString("utf8");
    if (text.includes("\uFFFD")) {
      try {
        text = new TextDecoder("gb18030").decode(buf);
      } catch {
        // Keep utf8 text.
      }
    }
    return { lines: parseLrcLyrics(text), rawLrc: text };
  } catch {
    return { lines: [], rawLrc: "" };
  }
}

export function collectAudioFilesFromPaths(inputPaths: readonly string[], maxFiles = 200): string[] {
  const results: string[] = [];
  const seen = new Set<string>();

  const walk = (targetPath: string, depth: number) => {
    if (results.length >= maxFiles || depth > 3) return;
    let stat: fs.Stats;
    try {
      stat = fs.statSync(targetPath);
    } catch {
      return;
    }
    if (stat.isFile()) {
      const ext = path.extname(targetPath).toLowerCase();
      const resolved = path.resolve(targetPath);
      if (SUPPORTED_AUDIO_EXTENSIONS.has(ext) && !seen.has(resolved)) {
        seen.add(resolved);
        results.push(resolved);
      }
      return;
    }
    if (stat.isDirectory()) {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(targetPath, { withFileTypes: true });
      } catch {
        return;
      }
      entries.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
      for (const entry of entries) {
        if (results.length >= maxFiles) break;
        if (entry.name.startsWith(".")) continue;
        walk(path.join(targetPath, entry.name), depth + 1);
      }
    }
  };

  for (const p of inputPaths) {
    if (results.length >= maxFiles) break;
    walk(p, 0);
  }
  return results;
}
