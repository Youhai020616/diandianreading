import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type {
  ObsidianBatchExportOutcome,
  ObsidianExportConfig,
  ObsidianExportOutcome,
  ObsidianFolderMode,
  ObsidianTemplatePreset,
} from "../../src/types/desktop/library";
import { buildWeReadBookReaderUrl, extractWeReadBookId } from "../importers/wereadUrl";
import type { BookRecord, DraftRecord, HighlightRecord, KnowledgeDatabase, WeReadShelfBookRecord } from "../storage/database";
import { resolveObsidianVaultRoot } from "./obsidianVaults";

export type { ObsidianBatchExportOutcome, ObsidianExportConfig, ObsidianExportOutcome };

export const OBSIDIAN_CONFIG_KEY = "obsidian.export_config";
export const MANAGED_BLOCK_START = "<!-- diandian:start -->";
export const MANAGED_BLOCK_END = "<!-- diandian:end -->";

export const DEFAULT_CUSTOM_BOOK_TEMPLATE = `{{cover}}

> 作者：{{author}} · 分类：{{category}} · 进度：{{reading_status}} {{reading_progress}} · 时长：{{reading_time}}
> {{weread_url}}

{{description}}

{{reviews}}

{{highlights}}`;

export const DEFAULT_OBSIDIAN_EXPORT_CONFIG: ObsidianExportConfig = {
  booksSubdir: "DiandianReading/Books",
  draftsSubdir: "DiandianReading/Drafts",
  folderMode: "flat",
  templatePreset: "callout",
  customTemplate: DEFAULT_CUSTOM_BOOK_TEMPLATE,
  includeCover: true,
  includeColorStyle: true,
  includeWeReadLink: true,
  autoSyncAfterWeRead: false,
  generateBookshelfIndex: true,
  exportShelfWithoutNotes: false,
  dailyNoteEnabled: false,
  dailyNoteFolder: "Daily Notes",
  dailyNoteDateFormat: "YYYY-MM-DD",
};

const COLOR_STYLE_META: Record<number, { label: string; emoji: string; callout: string }> = {
  1: { label: "红色重点", emoji: "🔴", callout: "important" },
  2: { label: "紫色思考", emoji: "🟣", callout: "example" },
  3: { label: "蓝色灵感", emoji: "🔵", callout: "info" },
  4: { label: "绿色摘录", emoji: "🟢", callout: "success" },
  5: { label: "黄色金句", emoji: "🟡", callout: "tip" },
};

const READING_STATUS_LABELS: Record<string, string> = {
  finished: "已读完",
  reading: "在读",
  unread: "未开始",
};

function sha256(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

/**
 * Sanitize a file or folder stem safely for macOS/Windows/Linux and Obsidian.
 */
export function safeVaultSegment(raw: string, fallback = "Untitled"): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 72);
  return cleaned || fallback;
}

export function sanitizeVaultSubdir(raw: string, fallback: string): string {
  const parts = raw
    .replace(/\\/g, "/")
    .split("/")
    .map((p) => p.trim())
    .filter((p) => p && p !== "." && p !== "..")
    .map((p) => safeVaultSegment(p, ""))
    .filter(Boolean);
  return parts.length > 0 ? parts.join("/") : fallback;
}

export function normalizeObsidianExportConfig(raw?: Partial<ObsidianExportConfig> | null): ObsidianExportConfig {
  const input = raw ?? {};
  const folderMode: ObsidianFolderMode =
    input.folderMode === "flat" ||
    input.folderMode === "shelf-group" ||
    input.folderMode === "category" ||
    input.folderMode === "author" ||
    input.folderMode === "book-folder"
      ? input.folderMode
      : DEFAULT_OBSIDIAN_EXPORT_CONFIG.folderMode;
  const templatePreset: ObsidianTemplatePreset =
    input.templatePreset === "callout" ||
    input.templatePreset === "classic" ||
    input.templatePreset === "custom"
      ? input.templatePreset
      : DEFAULT_OBSIDIAN_EXPORT_CONFIG.templatePreset;
  const dailyNoteDateFormat =
    input.dailyNoteDateFormat === "YYYY/MM/YYYY-MM-DD" ? "YYYY/MM/YYYY-MM-DD" : "YYYY-MM-DD";

  return {
    booksSubdir: sanitizeVaultSubdir(
      typeof input.booksSubdir === "string" ? input.booksSubdir : "",
      DEFAULT_OBSIDIAN_EXPORT_CONFIG.booksSubdir,
    ),
    draftsSubdir: sanitizeVaultSubdir(
      typeof input.draftsSubdir === "string" ? input.draftsSubdir : "",
      DEFAULT_OBSIDIAN_EXPORT_CONFIG.draftsSubdir,
    ),
    folderMode,
    templatePreset,
    customTemplate:
      typeof input.customTemplate === "string" && input.customTemplate.trim()
        ? input.customTemplate
        : DEFAULT_CUSTOM_BOOK_TEMPLATE,
    includeCover: input.includeCover !== false,
    includeColorStyle: input.includeColorStyle !== false,
    includeWeReadLink: input.includeWeReadLink !== false,
    autoSyncAfterWeRead: input.autoSyncAfterWeRead === true,
    generateBookshelfIndex: input.generateBookshelfIndex !== false,
    exportShelfWithoutNotes: input.exportShelfWithoutNotes === true,
    dailyNoteEnabled: input.dailyNoteEnabled === true,
    dailyNoteFolder: sanitizeVaultSubdir(
      typeof input.dailyNoteFolder === "string" ? input.dailyNoteFolder : "",
      DEFAULT_OBSIDIAN_EXPORT_CONFIG.dailyNoteFolder,
    ),
    dailyNoteDateFormat,
  };
}

export function getObsidianExportConfig(db: KnowledgeDatabase): ObsidianExportConfig {
  const raw = db.getSetting(OBSIDIAN_CONFIG_KEY);
  if (!raw) return { ...DEFAULT_OBSIDIAN_EXPORT_CONFIG };
  try {
    const parsed = JSON.parse(raw) as Partial<ObsidianExportConfig>;
    return normalizeObsidianExportConfig(parsed);
  } catch {
    return { ...DEFAULT_OBSIDIAN_EXPORT_CONFIG };
  }
}

export function saveObsidianExportConfig(
  db: KnowledgeDatabase,
  patch: Partial<ObsidianExportConfig>,
): ObsidianExportConfig {
  const merged = normalizeObsidianExportConfig({
    ...getObsidianExportConfig(db),
    ...patch,
  });
  db.setSetting(OBSIDIAN_CONFIG_KEY, JSON.stringify(merged));
  return merged;
}

function resolveInsideVault(vaultRealRoot: string, relativePath: string): string {
  const normalizedRel = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalizedRel || normalizedRel.split("/").some((seg) => seg === "" || seg === "." || seg === "..")) {
    throw new Error(`非法的 Vault 相对路径: ${relativePath}`);
  }
  const full = path.resolve(vaultRealRoot, normalizedRel);
  if (!full.startsWith(vaultRealRoot + path.sep)) {
    throw new Error("导出路径越界，已拒绝写入 Vault 外部");
  }
  // Check existing ancestors for symlinks.
  let cursor = vaultRealRoot;
  for (const part of normalizedRel.split("/")) {
    cursor = path.join(cursor, part);
    if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink()) {
      throw new Error(`导出路径包含符号链接，已拒绝: ${part}`);
    }
  }
  return full;
}

function yamlScalar(value: string | number): string {
  return typeof value === "number" ? String(value) : JSON.stringify(value);
}

type FrontmatterFields = Record<string, string | number | string[]>;

function renderFrontmatterFieldLines(key: string, value: string | number | string[]): string[] {
  if (Array.isArray(value)) {
    if (value.length === 0) return [];
    return [`${key}:`, ...value.map((item) => `  - ${yamlScalar(item)}`)];
  }
  if (typeof value === "string" && value === "") return [];
  return [`${key}: ${yamlScalar(value)}`];
}

function buildFrontmatter(fields: FrontmatterFields): string {
  const lines = ["---"];
  for (const [k, v] of Object.entries(fields)) {
    lines.push(...renderFrontmatterFieldLines(k, v));
  }
  lines.push("---", "");
  return lines.join("\n");
}

function parseYamlArrayValues(blockLines: string[]): string[] {
  const values: string[] = [];
  if (blockLines.length === 0) return values;
  const first = blockLines[0] ?? "";
  const colonIdx = first.indexOf(":");
  if (colonIdx >= 0) {
    const inline = first.slice(colonIdx + 1).trim();
    if (inline.startsWith("[") && inline.endsWith("]")) {
      const inner = inline.slice(1, -1).trim();
      if (inner) {
        for (const piece of inner.split(",")) {
          const clean = piece.trim().replace(/^['"]|['"]$/g, "");
          if (clean) values.push(clean);
        }
      }
      return values;
    }
  }
  for (let i = 1; i < blockLines.length; i++) {
    const line = blockLines[i] ?? "";
    const match = /^\s*-\s+(.+)$/.exec(line);
    if (!match || !match[1]) continue;
    const raw = match[1].trim();
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (typeof parsed === "string" && parsed.trim()) values.push(parsed.trim());
      else values.push(raw.replace(/^['"]|['"]$/g, ""));
    } catch {
      values.push(raw.replace(/^['"]|['"]$/g, ""));
    }
  }
  return values;
}

/**
 * Update Diandian-managed YAML frontmatter keys in place while preserving EVERY user-added
 * property (e.g. aliases, rating, cssclasses) and merging user-added tags without deletion.
 */
function mergeFrontmatterPreservingCustomKeys(markdown: string, managedFields: FrontmatterFields): string {
  if (!markdown.startsWith("---\n")) {
    return `${buildFrontmatter(managedFields)}${markdown}`;
  }
  const end = markdown.indexOf("\n---\n", 4);
  if (end < 0) {
    return `${buildFrontmatter(managedFields)}${markdown}`;
  }

  const rawFm = markdown.slice(4, end);
  const rest = markdown.slice(end + 5);
  const lines = rawFm.split("\n");

  const blocks: Array<{ key: string | null; lines: string[] }> = [];
  for (const line of lines) {
    const keyMatch = /^([A-Za-z0-9_-]+):/.exec(line);
    if (keyMatch && keyMatch[1]) {
      blocks.push({ key: keyMatch[1], lines: [line] });
    } else if (blocks.length > 0) {
      blocks[blocks.length - 1]!.lines.push(line);
    } else {
      blocks.push({ key: null, lines: [line] });
    }
  }

  const managedKeys = new Set(Object.keys(managedFields));
  const seenManaged = new Set<string>();
  const outLines: string[] = ["---"];

  for (const block of blocks) {
    if (!block.key || !managedKeys.has(block.key)) {
      outLines.push(...block.lines);
      continue;
    }
    seenManaged.add(block.key);
    const nextVal = managedFields[block.key]!;
    if (block.key === "tags" && Array.isArray(nextVal)) {
      const existingTags = parseYamlArrayValues(block.lines);
      const mergedTags = [...new Set([...existingTags, ...nextVal])];
      outLines.push(...renderFrontmatterFieldLines("tags", mergedTags));
    } else if (typeof nextVal === "string" && nextVal === "") {
      // Preserve a value the user manually entered in Obsidian when Diandian has none.
      outLines.push(...block.lines);
    } else {
      outLines.push(...renderFrontmatterFieldLines(block.key, nextVal));
    }
  }

  for (const [k, v] of Object.entries(managedFields)) {
    if (seenManaged.has(k)) continue;
    outLines.push(...renderFrontmatterFieldLines(k, v));
  }

  outLines.push("---");
  return `${outLines.join("\n")}\n${rest}`;
}

function extractManagedBlockSlice(markdown: string): { start: number; end: number; block: string } | null {
  const start = markdown.indexOf(MANAGED_BLOCK_START);
  if (start < 0) return null;
  const endMarker = markdown.indexOf(MANAGED_BLOCK_END, start + MANAGED_BLOCK_START.length);
  if (endMarker < 0) return null;
  const end = endMarker + MANAGED_BLOCK_END.length;
  return { start, end, block: markdown.slice(start, end) };
}

function extractDiandianId(markdown: string): string | null {
  if (!markdown.startsWith("---\n")) return null;
  const end = markdown.indexOf("\n---\n", 4);
  if (end < 0) return null;
  const fm = markdown.slice(4, end);
  const match = /^diandian_id:\s*(.+)$/m.exec(fm);
  if (!match || !match[1]) return null;
  const raw = match[1].trim();
  try {
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === "string" ? parsed : raw;
  } catch {
    return raw.replace(/^['"]|['"]$/g, "");
  }
}

/**
 * Scan the Vault for a file carrying the matching `diandian_id` frontmatter key
 * so user renames/moves inside Obsidian are reconciled without duplicates.
 */
function findExistingByStableId(vaultRealRoot: string, stableId: string): string | null {
  const stack = [vaultRealRoot];
  let visited = 0;
  const MAX_FILES = 4000;

  while (stack.length > 0 && visited < MAX_FILES) {
    const dir = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile() && entry.name.endsWith(".md") && !entry.name.endsWith(".diandian-conflict.md")) {
        visited++;
        try {
          const head = fs.readFileSync(full, "utf8").slice(0, 1600);
          if (extractDiandianId(head) === stableId) {
            return path.relative(vaultRealRoot, full).replace(/\\/g, "/");
          }
        } catch {
          // Ignore unreadable files.
        }
      }
    }
  }
  return null;
}

export function buildObsidianDeepLink(vaultRealRoot: string, relativePath: string): string {
  const notePath = path.join(vaultRealRoot, relativePath);
  return `obsidian://open?path=${encodeURIComponent(notePath)}`;
}

function writeAtomic(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, content, "utf8");
  fs.renameSync(tempPath, filePath);
}

interface ManagedWriteOptions {
  managedBlock?: string;
  managedFrontmatter?: FrontmatterFields;
}

function reconcileAndWrite(
  db: KnowledgeDatabase,
  vaultPath: string,
  stableId: string,
  defaultRelativePath: string,
  content: string,
  managed?: ManagedWriteOptions,
): ObsidianExportOutcome {
  const vaultRoot = resolveObsidianVaultRoot(vaultPath);
  const nextHash = sha256(content);
  const nextBlockHash = managed?.managedBlock ? sha256(managed.managedBlock) : "";
  const existingMap = db.getObsidianMapping(stableId, vaultRoot);

  // 1. Reconcile location: prefer existing file matching stable_id even if renamed/moved.
  let targetRel = defaultRelativePath;
  if (existingMap) {
    const mappedFull = resolveInsideVault(vaultRoot, existingMap.relativePath);
    if (fs.existsSync(mappedFull)) {
      targetRel = existingMap.relativePath;
    } else {
      const relocated = findExistingByStableId(vaultRoot, stableId);
      if (relocated) targetRel = relocated;
    }
  } else {
    const discovered = findExistingByStableId(vaultRoot, stableId);
    if (discovered) targetRel = discovered;
  }

  const targetFull = resolveInsideVault(vaultRoot, targetRel);

  if (fs.existsSync(targetFull)) {
    const diskContent = fs.readFileSync(targetFull, "utf8");
    const diskHash = sha256(diskContent);
    if (diskHash === nextHash) {
      db.saveObsidianMapping({
        stableId,
        vaultPath: vaultRoot,
        relativePath: targetRel,
        lastExportedSha256: nextHash,
        lastExportedBlockSha256: nextBlockHash,
      });
      return {
        status: "unchanged",
        stableId,
        targetRelativePath: targetRel,
        writtenRelativePath: targetRel,
        deepLink: buildObsidianDeepLink(vaultRoot, targetRel),
        message: "内容未变化，已跳过写入",
      };
    }

    const ownedByUs = existingMap !== null && existingMap.lastExportedSha256 === diskHash;

    if (!ownedByUs) {
      // Check if we can cleanly merge ONLY the managed block while preserving ALL user edits outside it!
      if (managed?.managedBlock && existingMap?.lastExportedBlockSha256) {
        const diskSlice = extractManagedBlockSlice(diskContent);
        if (diskSlice && sha256(diskSlice.block) === existingMap.lastExportedBlockSha256) {
          const spliced =
            diskContent.slice(0, diskSlice.start) +
            managed.managedBlock +
            diskContent.slice(diskSlice.end);
          const merged = managed.managedFrontmatter
            ? mergeFrontmatterPreservingCustomKeys(spliced, managed.managedFrontmatter)
            : spliced;
          const mergedHash = sha256(merged);

          if (mergedHash === diskHash) {
            db.saveObsidianMapping({
              stableId,
              vaultPath: vaultRoot,
              relativePath: targetRel,
              lastExportedSha256: mergedHash,
              lastExportedBlockSha256: nextBlockHash,
            });
            return {
              status: "unchanged",
              stableId,
              targetRelativePath: targetRel,
              writtenRelativePath: targetRel,
              deepLink: buildObsidianDeepLink(vaultRoot, targetRel),
              message: "同步内容未变化，已保留你的手写笔记",
              preservedUserEdits: true,
            };
          }

          writeAtomic(targetFull, merged);
          db.saveObsidianMapping({
            stableId,
            vaultPath: vaultRoot,
            relativePath: targetRel,
            lastExportedSha256: mergedHash,
            lastExportedBlockSha256: nextBlockHash,
          });
          return {
            status: "merged",
            stableId,
            targetRelativePath: targetRel,
            writtenRelativePath: targetRel,
            deepLink: buildObsidianDeepLink(vaultRoot, targetRel),
            message: `已合并更新 ${targetRel} 的同步区块，并完整保留了你在 Obsidian 中的手写内容`,
            preservedUserEdits: true,
          };
        }
      }

      // User manually edited inside the managed block (or a legacy marker-less note) — NEVER silently overwrite!
      const conflictRel = targetRel.replace(/\.md$/i, ".diandian-conflict.md");
      const conflictFull = resolveInsideVault(vaultRoot, conflictRel);
      writeAtomic(conflictFull, content);
      return {
        status: "conflict",
        stableId,
        targetRelativePath: targetRel,
        writtenRelativePath: conflictRel,
        deepLink: buildObsidianDeepLink(vaultRoot, conflictRel),
        message: `检测到你在 Obsidian 中修改了 ${targetRel} 的同步正文区域，已保留原文件并输出冲突副本 ${conflictRel}`,
      };
    }
  }

  writeAtomic(targetFull, content);
  db.saveObsidianMapping({
    stableId,
    vaultPath: vaultRoot,
    relativePath: targetRel,
    lastExportedSha256: nextHash,
    lastExportedBlockSha256: nextBlockHash,
  });
  return {
    status: "written",
    stableId,
    targetRelativePath: targetRel,
    writtenRelativePath: targetRel,
    deepLink: buildObsidianDeepLink(vaultRoot, targetRel),
    message: `已同步写入 ${targetRel}`,
  };
}

export function formatReadingDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)} 分钟`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} 小时 ${mins} 分钟` : `${hours} 小时`;
}

function resolveWeReadReaderUrl(book: BookRecord): string {
  const wereadId = extractWeReadBookId(book.sourceLocator);
  if (wereadId) return buildWeReadBookReaderUrl(wereadId);
  if (/^https?:\/\//i.test(book.sourceLocator)) return book.sourceLocator;
  return "";
}

interface ChapterGroup {
  title: string;
  level: number;
  items: HighlightRecord[];
}

function groupHighlightsByChapter(highlights: HighlightRecord[]): ChapterGroup[] {
  const groups = new Map<string, ChapterGroup>();
  for (const h of highlights) {
    const title = h.chapter.trim();
    const key = title
      ? `${h.chapterIdx ?? h.wereadChapterUid ?? ""}::${title}`
      : "__ungrouped__";
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(h);
    } else {
      groups.set(key, {
        title,
        level: h.chapterLevel && h.chapterLevel >= 2 ? 4 : 3,
        items: [h],
      });
    }
  }
  return [...groups.values()];
}

function renderReviewsSection(reviews: HighlightRecord[], preset: ObsidianTemplatePreset): string {
  if (reviews.length === 0) return "";
  const lines: string[] = [`## 整书书评（共 ${reviews.length} 条）`, ""];
  for (const rev of reviews) {
    if (preset === "callout") {
      lines.push("> [!summary] 书评");
      for (const l of rev.quote.split("\n")) {
        lines.push(`> ${l}`);
      }
      lines.push("");
    } else {
      for (const l of rev.quote.split("\n")) {
        lines.push(`> ${l}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n").trimEnd();
}

function renderHighlightsSection(
  highlights: HighlightRecord[],
  preset: ObsidianTemplatePreset,
  includeColorStyle: boolean,
): string {
  const lines: string[] = [`## 划线与想法（共 ${highlights.length} 条）`, ""];
  if (highlights.length === 0) {
    lines.push("_暂无划线记录。_");
    return lines.join("\n");
  }

  const groups = groupHighlightsByChapter(highlights);
  for (const group of groups) {
    if (group.title) {
      lines.push(`${"#".repeat(group.level)} ${group.title}`, "");
    }
    for (const h of group.items) {
      const colorInfo =
        includeColorStyle && h.colorStyle !== undefined ? COLOR_STYLE_META[h.colorStyle] : undefined;
      if (preset === "callout") {
        const calloutType = colorInfo ? colorInfo.callout : "quote";
        const calloutTitle = colorInfo ? ` ${colorInfo.emoji} ${colorInfo.label}` : "";
        lines.push(`> [!${calloutType}]${calloutTitle}`);
        for (const l of h.quote.split("\n")) {
          lines.push(`> ${l}`);
        }
        if (h.note) {
          lines.push(">");
          lines.push("> > [!note] 我的想法");
          for (const l of h.note.split("\n")) {
            lines.push(`> > ${l}`);
          }
        }
        lines.push("");
      } else {
        const prefix = colorInfo ? `${colorInfo.emoji} ` : "";
        const quoteLines = h.quote.split("\n");
        quoteLines.forEach((l, idx) => {
          lines.push(`> ${idx === 0 ? prefix : ""}${l}`);
        });
        lines.push("");
        if (h.note) {
          lines.push(`**我的想法**：${h.note}`, "");
        }
      }
    }
  }
  return lines.join("\n").trimEnd();
}

export interface RenderedBookDocument {
  markdown: string;
  managedBlock: string;
  managedFrontmatter: FrontmatterFields;
}

export function renderBookDocument(
  book: BookRecord,
  highlights: HighlightRecord[],
  configInput?: Partial<ObsidianExportConfig>,
): RenderedBookDocument {
  const config = normalizeObsidianExportConfig(configInput);
  const reviews = highlights.filter((h) => h.entryKind === "review");
  const bodyHighlights = highlights.filter((h) => h.entryKind !== "review");
  const noteCount = bodyHighlights.filter((h) => Boolean(h.note.trim())).length;
  const wereadUrl = config.includeWeReadLink ? resolveWeReadReaderUrl(book) : "";
  const statusLabel = book.readingStatus ? (READING_STATUS_LABELS[book.readingStatus] ?? book.readingStatus) : "";
  const durationLabel = book.readingTimeSec ? formatReadingDuration(book.readingTimeSec) : "";
  const progressLabel = book.readingProgress && book.readingProgress > 0 ? `${book.readingProgress}%` : "";
  const baseTags = book.tags.length > 0 ? [...book.tags] : ["reading", "diandian"];
  if (book.shelfGroup && !baseTags.includes(book.shelfGroup)) {
    baseTags.push(book.shelfGroup);
  }
  if (book.category && !baseTags.includes(book.category)) {
    baseTags.push(book.category);
  }

  const managedFrontmatter: FrontmatterFields = {
    diandian_id: `book:${book.id}`,
    title: book.title,
    author: book.author,
    shelf_group: book.shelfGroup ?? "",
    category: book.category ?? "",
    isbn: book.isbn,
    publisher: book.publisher,
    published_year: book.publishedYear,
    cover: config.includeCover && /^https?:\/\//i.test(book.coverUrl) ? book.coverUrl : "",
    source: book.source,
    weread_url: wereadUrl,
    reading_status: statusLabel,
    ...(book.readingProgress && book.readingProgress > 0 ? { reading_progress: book.readingProgress } : {}),
    reading_time: durationLabel,
    finished_at: book.finishedAt ?? "",
    highlight_count: bodyHighlights.length,
    note_count: noteCount,
    last_synced_at: book.lastSyncedAt ?? "",
    tags: baseTags,
  };

  const reviewsMd = renderReviewsSection(reviews, config.templatePreset === "classic" ? "classic" : "callout");
  const highlightsMd = renderHighlightsSection(
    bodyHighlights,
    config.templatePreset === "classic" ? "classic" : "callout",
    config.includeColorStyle,
  );
  const coverMd =
    config.includeCover && /^https?:\/\//i.test(book.coverUrl)
      ? `![${book.title}|140](${book.coverUrl})`
      : "";
  const descMd = book.description ? `## 简介\n\n${book.description}` : "";

  let innerBody = "";
  if (config.templatePreset === "custom") {
    const vars: Record<string, string> = {
      title: book.title,
      author: book.author || "未知作者",
      shelf_group: book.shelfGroup || "未分组",
      category: book.category || "未分类",
      publisher: book.publisher || "",
      published_year: book.publishedYear || "",
      isbn: book.isbn || "",
      cover: coverMd,
      reading_status: statusLabel || "未标注",
      reading_progress: progressLabel || "",
      reading_time: durationLabel || "",
      finished_at: book.finishedAt || "",
      weread_url: wereadUrl ? `[在微信读书中打开原书](${wereadUrl})` : "",
      highlight_count: String(bodyHighlights.length),
      note_count: String(noteCount),
      description: descMd,
      reviews: reviewsMd,
      highlights: highlightsMd,
    };
    innerBody = config.customTemplate
      .replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_m, key: string) => vars[key.toLowerCase()] ?? "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } else {
    const sections: string[] = [];
    if (coverMd) sections.push(coverMd);
    const metaParts = [
      book.author ? `**作者**：${book.author}` : "",
      book.shelfGroup ? `**书架分组**：${book.shelfGroup}` : "",
      book.category ? `**分类**：${book.category}` : "",
      book.publisher ? `**出版社**：${book.publisher}` : "",
      book.publishedYear ? `**年份**：${book.publishedYear}` : "",
      book.isbn ? `**ISBN**：${book.isbn}` : "",
    ].filter(Boolean);
    if (metaParts.length > 0) sections.push(metaParts.join(" · "));

    const readingParts = [
      statusLabel ? `**状态**：${statusLabel}` : "",
      progressLabel ? `**进度**：${progressLabel}` : "",
      durationLabel ? `**阅读时长**：${durationLabel}` : "",
      book.finishedAt ? `**读完日期**：${book.finishedAt}` : "",
      wereadUrl ? `[在微信读书中打开](${wereadUrl})` : "",
    ].filter(Boolean);
    if (readingParts.length > 0) sections.push(readingParts.join(" · "));

    if (descMd) sections.push(descMd);
    if (reviewsMd) sections.push(reviewsMd);
    sections.push(highlightsMd);
    innerBody = sections.join("\n\n").trim();
  }

  const managedBlock = `${MANAGED_BLOCK_START}\n${innerBody}\n${MANAGED_BLOCK_END}`;
  const fm = buildFrontmatter(managedFrontmatter);
  const markdown = `${fm}# ${book.title}\n\n${managedBlock}\n`;

  return { markdown, managedBlock, managedFrontmatter };
}

export function renderBookMarkdown(
  book: BookRecord,
  highlights: HighlightRecord[],
  configInput?: Partial<ObsidianExportConfig>,
): string {
  return renderBookDocument(book, highlights, configInput).markdown;
}

export function renderDraftMarkdown(draft: DraftRecord): string {
  const fm = buildFrontmatter({
    diandian_id: `draft:${draft.id}`,
    title: draft.title,
    book: draft.bookTitle,
    draft_kind: draft.kind,
    latest_revision: String(draft.latestRevisionNo),
    latest_author: draft.latestAuthorKind,
    tags: ["diandian-draft", draft.kind],
  });

  return [
    fm,
    `# ${draft.title}`,
    "",
    draft.bookTitle
      ? `> 来源书籍：《${draft.bookTitle}》 · 版本 v${draft.latestRevisionNo}（${draft.latestAuthorKind === "human" ? "人工修订" : "AI 初稿"}）`
      : `> 版本 v${draft.latestRevisionNo}（${draft.latestAuthorKind === "human" ? "人工修订" : "AI 初稿"}）`,
    "",
    draft.latestContent,
    "",
  ].join("\n");
}

function buildBookRelativePath(book: Pick<BookRecord, "id" | "title" | "author" | "category" | "shelfGroup">, config: ObsidianExportConfig): string {
  const stem = safeVaultSegment(book.title, book.id);
  const root = config.booksSubdir;
  if (config.folderMode === "book-folder") {
    return `${root}/${stem}/${stem} - 划线笔记.md`;
  }
  if (config.folderMode === "shelf-group") {
    const group = safeVaultSegment(book.shelfGroup?.trim() || book.category?.trim() || "未分组", "未分组");
    return `${root}/${group}/${stem}.md`;
  }
  if (config.folderMode === "category") {
    const cat = safeVaultSegment(book.category?.trim() || "未分类", "未分类");
    return `${root}/${cat}/${stem}.md`;
  }
  if (config.folderMode === "author") {
    const author = safeVaultSegment(book.author.trim() || "未知作者", "未知作者");
    return `${root}/${author}/${stem}.md`;
  }
  return `${root}/${stem}.md`;
}

function bookshelfRootDir(booksSubdir: string): string {
  const parts = booksSubdir.split("/").filter(Boolean);
  if (parts.length > 1) return parts.slice(0, -1).join("/");
  return parts[0] ?? "DiandianReading";
}

function escapeMdTableCell(raw: string): string {
  return raw.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

export function renderObsidianBookshelfBase(config: ObsidianExportConfig): string {
  const folderExpr = JSON.stringify(config.booksSubdir);
  return [
    "filters:",
    "  and:",
    `    - file.inFolder(${folderExpr})`,
    '    - file.name != "书架"',
    "",
    "properties:",
    "  note.author:",
    '    displayName: "作者"',
    "  note.shelf_group:",
    '    displayName: "书架分组"',
    "  note.category:",
    '    displayName: "分类"',
    "  note.reading_status:",
    '    displayName: "状态"',
    "  note.reading_progress:",
    '    displayName: "进度%"',
    "  note.reading_time:",
    '    displayName: "阅读时长"',
    "  note.highlight_count:",
    '    displayName: "划线数"',
    "  note.note_count:",
    '    displayName: "想法数"',
    "",
    "views:",
    "  - type: cards",
    "    name: 封面书架",
    "    order:",
    "      - file.name",
    "      - author",
    "      - reading_status",
    "      - highlight_count",
    "    image: note.cover",
    "    cardSize: 170",
    "    imageAspectRatio: 1.4",
    "",
    "  - type: cards",
    "    name: 按书架分组",
    "    groupBy:",
    "      property: note.shelf_group",
    "      direction: ASC",
    "    order:",
    "      - file.name",
    "      - author",
    "      - reading_status",
    "      - highlight_count",
    "    image: note.cover",
    "    cardSize: 165",
    "    imageAspectRatio: 1.4",
    "",
    "  - type: cards",
    "    name: 按阅读状态",
    "    groupBy:",
    "      property: note.reading_status",
    "      direction: ASC",
    "    order:",
    "      - file.name",
    "      - author",
    "      - reading_progress",
    "      - highlight_count",
    "    image: note.cover",
    "    cardSize: 165",
    "    imageAspectRatio: 1.4",
    "",
    "  - type: table",
    "    name: 全部书目表格",
    "    order:",
    "      - file.name",
    "      - author",
    "      - shelf_group",
    "      - category",
    "      - reading_status",
    "      - reading_progress",
    "      - reading_time",
    "      - highlight_count",
    "",
  ].join("\n");
}

interface UnifiedShelfEntry {
  key: string;
  title: string;
  author: string;
  shelfGroup: string;
  category: string;
  readingStatus: string;
  readingProgress: number;
  readingTimeSec: number;
  highlightCount: number;
  noteLinkPath?: string;
  wereadUrl: string;
}

function renderShelfTableRows(entries: UnifiedShelfEntry[]): string[] {
  const lines = [
    "| 书名 | 作者 | 状态 / 进度 | 划线 |",
    "| --- | --- | --- | ---: |",
  ];
  for (const item of entries) {
    const titleText = escapeMdTableCell(item.title);
    const link = item.noteLinkPath
      ? `[[${item.noteLinkPath.replace(/\.md$/i, "")}\\|${titleText}]]`
      : item.wereadUrl
        ? `[${titleText}](${item.wereadUrl})`
        : titleText;
    const statusLabel = item.readingStatus
      ? (READING_STATUS_LABELS[item.readingStatus] ?? item.readingStatus)
      : "—";
    const statusCell =
      item.readingStatus === "reading" && item.readingProgress > 0
        ? `${statusLabel} ${item.readingProgress}%`
        : item.readingTimeSec > 0
          ? `${statusLabel} · ${formatReadingDuration(item.readingTimeSec)}`
          : statusLabel;
    lines.push(
      `| ${link} | ${escapeMdTableCell(item.author || "—")} | ${escapeMdTableCell(statusCell)} | ${item.highlightCount > 0 ? item.highlightCount : "—"} |`,
    );
  }
  return lines;
}

/**
 * Generate / merge the Obsidian Bookshelf Dashboard (`书架.md`) and native Obsidian Bases
 * cover gallery (`书架.base`) combining both synced reading-note books and full WeRead shelf folders.
 */
export function exportObsidianBookshelfIndex(
  db: KnowledgeDatabase,
  vaultPath: string,
  configOverride?: Partial<ObsidianExportConfig>,
): { mdOutcome: ObsidianExportOutcome; baseRelativePath: string } {
  const vaultRoot = resolveObsidianVaultRoot(vaultPath);
  const config = configOverride
    ? normalizeObsidianExportConfig({ ...getObsidianExportConfig(db), ...configOverride })
    : getObsidianExportConfig(db);

  const rootDir = bookshelfRootDir(config.booksSubdir);
  const mdRel = `${rootDir}/书架.md`;
  const baseRel = `${rootDir}/书架.base`;

  // 1. Write native Obsidian Bases cover-wall view (`书架.base`).
  const baseFull = resolveInsideVault(vaultRoot, baseRel);
  const baseYaml = renderObsidianBookshelfBase(config);
  if (!fs.existsSync(baseFull) || fs.readFileSync(baseFull, "utf8") !== baseYaml) {
    writeAtomic(baseFull, baseYaml);
  }

  // 2. Build unified bookshelf dataset (local note books + full WeRead shelf snapshot).
  const localBooks = db.listBooks("");
  const shelfSnap = db.getWeReadShelfSnapshot();

  const entries: UnifiedShelfEntry[] = [];
  const seenLocalIds = new Set<string>();
  const seenWeReadIds = new Set<string>();
  const seenTitles = new Set<string>();

  for (const lb of localBooks) {
    const mapped = db.getObsidianMapping(`book:${lb.id}`, vaultRoot);
    const noteLinkPath =
      mapped && fs.existsSync(resolveInsideVault(vaultRoot, mapped.relativePath))
        ? mapped.relativePath
        : undefined;
    const wereadId = extractWeReadBookId(lb.sourceLocator);
    if (wereadId) seenWeReadIds.add(wereadId);
    seenLocalIds.add(lb.id);
    seenTitles.add(lb.title.trim().toLowerCase());

    entries.push({
      key: `book:${lb.id}`,
      title: lb.title,
      author: lb.author,
      shelfGroup: lb.shelfGroup ?? "",
      category: lb.category ?? "",
      readingStatus: lb.readingStatus ?? "",
      readingProgress: lb.readingProgress ?? 0,
      readingTimeSec: lb.readingTimeSec ?? 0,
      highlightCount: lb.highlightCount,
      noteLinkPath,
      wereadUrl: resolveWeReadReaderUrl(lb),
    });
  }

  for (const sb of shelfSnap.books) {
    if (sb.localBookId && seenLocalIds.has(sb.localBookId)) continue;
    if (seenWeReadIds.has(sb.bookId)) continue;
    if (seenTitles.has(sb.title.trim().toLowerCase())) continue;

    const mappedShelf = db.getObsidianMapping(`shelf:weread:${sb.bookId}`, vaultRoot);
    const noteLinkPath =
      mappedShelf && fs.existsSync(resolveInsideVault(vaultRoot, mappedShelf.relativePath))
        ? mappedShelf.relativePath
        : undefined;

    entries.push({
      key: `shelf:${sb.bookId}`,
      title: sb.title,
      author: sb.author,
      shelfGroup: sb.shelfGroup,
      category: sb.category,
      readingStatus: sb.readingStatus,
      readingProgress: sb.readingProgress,
      readingTimeSec: sb.readingTimeSec,
      highlightCount: sb.localHighlightCount ?? 0,
      noteLinkPath,
      wereadUrl: buildWeReadBookReaderUrl(sb.bookId),
    });
  }

  const totalBooks = entries.length;
  const noteBooksCount = entries.filter((e) => e.highlightCount > 0 || Boolean(e.noteLinkPath)).length;
  const totalHighlights = entries.reduce((sum, e) => sum + e.highlightCount, 0);
  const readingEntries = entries.filter((e) => e.readingStatus === "reading");
  const finishedEntries = entries.filter((e) => e.readingStatus === "finished");

  // Group books by WeRead shelf folder name (preserving shelf folder order!).
  const groupOrder = new Map<string, number>();
  shelfSnap.groups.forEach((g, idx) => groupOrder.set(g.name, idx));

  const byGroup = new Map<string, UnifiedShelfEntry[]>();
  const ungrouped: UnifiedShelfEntry[] = [];
  for (const e of entries) {
    if (e.shelfGroup) {
      const list = byGroup.get(e.shelfGroup);
      if (list) list.push(e);
      else byGroup.set(e.shelfGroup, [e]);
    } else {
      ungrouped.push(e);
    }
  }
  const sortedGroups = [...byGroup.entries()].sort((a, b) => {
    const oa = groupOrder.get(a[0]) ?? 9999;
    const ob = groupOrder.get(b[0]) ?? 9999;
    return oa - ob || b[1].length - a[1].length || a[0].localeCompare(b[0]);
  });

  const sections: string[] = [
    "> [!info] 书架概览",
    `> 书架总计 **${totalBooks}** 本 · 已生成笔记 **${noteBooksCount}** 本（共 **${totalHighlights}** 条划线） · 在读 **${readingEntries.length}** 本 · 已读完 **${finishedEntries.length}** 本${sortedGroups.length > 0 ? ` · 书架分组 **${sortedGroups.length}** 个` : ""}`,
    `> 原生封面墙：[[${baseRel}|打开书架封面视图 (Obsidian Bases)]]`,
    "",
    `![[${baseRel}]]`,
  ];

  if (sortedGroups.length > 0) {
    sections.push("", `## 📂 书架分组（${sortedGroups.length} 个分组）`);
    for (const [groupName, items] of sortedGroups) {
      const sortedItems = [...items].sort((a, b) => b.highlightCount - a.highlightCount || b.readingProgress - a.readingProgress);
      sections.push("", `### 📁 ${groupName}（${items.length} 本）`, "", ...renderShelfTableRows(sortedItems));
    }
  }

  if (readingEntries.length > 0) {
    sections.push("", `## 📖 在读中（${readingEntries.length} 本）`, "", ...renderShelfTableRows(readingEntries));
  }

  if (finishedEntries.length > 0) {
    sections.push("", `## ✅ 已读完（${finishedEntries.length} 本）`, "", ...renderShelfTableRows(finishedEntries));
  }

  if (ungrouped.length > 0) {
    const sortedUngrouped = [...ungrouped].sort((a, b) => b.highlightCount - a.highlightCount || b.readingProgress - a.readingProgress);
    sections.push(
      "",
      `## 📚 ${sortedGroups.length > 0 ? "未分组书目" : "全部书目"}（${sortedUngrouped.length} 本）`,
      "",
      ...renderShelfTableRows(sortedUngrouped),
    );
  }

  const managedFrontmatter: FrontmatterFields = {
    diandian_id: "bookshelf:index",
    title: "我的书架",
    total_books: totalBooks,
    note_books: noteBooksCount,
    total_highlights: totalHighlights,
    shelf_groups: sortedGroups.length,
    tags: ["bookshelf", "diandian"],
  };
  const managedBlock = `${MANAGED_BLOCK_START}\n${sections.join("\n").trim()}\n${MANAGED_BLOCK_END}`;
  const fullMd = `${buildFrontmatter(managedFrontmatter)}# 我的书架\n\n${managedBlock}\n`;

  const mdOutcome = reconcileAndWrite(db, vaultPath, "bookshelf:index", mdRel, fullMd, {
    managedBlock,
    managedFrontmatter,
  });

  return { mdOutcome, baseRelativePath: baseRel };
}

function exportWeReadShelfCardToObsidian(
  db: KnowledgeDatabase,
  vaultPath: string,
  shelfBook: WeReadShelfBookRecord,
  config: ObsidianExportConfig,
): ObsidianExportOutcome {
  const virtualBook: BookRecord = {
    id: `weread_${shelfBook.bookId}`,
    title: shelfBook.title,
    author: shelfBook.author,
    isbn: shelfBook.isbn,
    publisher: shelfBook.publisher,
    publishedYear: shelfBook.publishedYear,
    description: shelfBook.intro,
    tags: ["reading", "diandian", "bookshelf"],
    coverUrl: shelfBook.coverUrl,
    source: "weread",
    sourceLocator: `https://weread.qq.com/web/reader/${shelfBook.bookId}`,
    category: shelfBook.category,
    shelfGroup: shelfBook.shelfGroup,
    readingStatus: shelfBook.readingStatus,
    readingProgress: shelfBook.readingProgress,
    readingTimeSec: shelfBook.readingTimeSec,
    finishedAt: shelfBook.finishedAt,
    lastSyncedAt: shelfBook.syncedAt,
    createdAt: shelfBook.syncedAt,
    updatedAt: shelfBook.syncedAt,
    highlightCount: 0,
    draftCount: 0,
  };
  const rel = buildBookRelativePath(virtualBook, config);
  const rendered = renderBookDocument(virtualBook, [], config);
  const stableId = `shelf:weread:${shelfBook.bookId}`;
  const fmWithShelfId: FrontmatterFields = { ...rendered.managedFrontmatter, diandian_id: stableId };
  const markdown = `${buildFrontmatter(fmWithShelfId)}# ${virtualBook.title}\n\n${rendered.managedBlock}\n`;
  return reconcileAndWrite(db, vaultPath, stableId, rel, markdown, {
    managedBlock: rendered.managedBlock,
    managedFrontmatter: fmWithShelfId,
  });
}

export function exportBookToObsidian(
  db: KnowledgeDatabase,
  vaultPath: string,
  bookId: string,
  configOverride?: Partial<ObsidianExportConfig>,
): ObsidianExportOutcome {
  const book = db.getBook(bookId);
  if (!book) throw new Error(`书籍不存在: ${bookId}`);
  const config = configOverride
    ? normalizeObsidianExportConfig({ ...getObsidianExportConfig(db), ...configOverride })
    : getObsidianExportConfig(db);
  const highlights = db.listHighlights(bookId, "", "book");
  const rel = buildBookRelativePath(book, config);
  const rendered = renderBookDocument(book, highlights, config);
  return reconcileAndWrite(db, vaultPath, `book:${book.id}`, rel, rendered.markdown, {
    managedBlock: rendered.managedBlock,
    managedFrontmatter: rendered.managedFrontmatter,
  });
}

export function exportDraftToObsidian(
  db: KnowledgeDatabase,
  vaultPath: string,
  draftId: string,
  configOverride?: Partial<ObsidianExportConfig>,
): ObsidianExportOutcome {
  const draft = db.getDraft(draftId);
  if (!draft) throw new Error(`草稿不存在: ${draftId}`);
  const config = configOverride
    ? normalizeObsidianExportConfig({ ...getObsidianExportConfig(db), ...configOverride })
    : getObsidianExportConfig(db);
  const fileStem = safeVaultSegment(draft.title, draft.id);
  const rel = `${config.draftsSubdir}/${fileStem}.md`;
  return reconcileAndWrite(db, vaultPath, `draft:${draft.id}`, rel, renderDraftMarkdown(draft));
}

export interface DailyNoteHighlightItem {
  highlightId: string;
  bookTitle: string;
  author?: string;
  chapter?: string;
  quote: string;
  note?: string;
}

function formatLocalDailyPath(config: ObsidianExportConfig, date: Date): string {
  const yyyy = String(date.getFullYear());
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const dateStr = `${yyyy}-${mm}-${dd}`;
  if (config.dailyNoteDateFormat === "YYYY/MM/YYYY-MM-DD") {
    return `${config.dailyNoteFolder}/${yyyy}/${mm}/${dateStr}.md`;
  }
  return `${config.dailyNoteFolder}/${dateStr}.md`;
}

/**
 * Append newly synced highlights to today's Obsidian Daily Note without duplicating entries.
 */
export function appendHighlightsToDailyNote(
  vaultPath: string,
  configInput: Partial<ObsidianExportConfig>,
  items: DailyNoteHighlightItem[],
  date = new Date(),
): { relativePath: string; appendedCount: number } | null {
  if (items.length === 0) return null;
  const config = normalizeObsidianExportConfig(configInput);
  const vaultRoot = resolveObsidianVaultRoot(vaultPath);
  const rel = formatLocalDailyPath(config, date);
  const full = resolveInsideVault(vaultRoot, rel);

  const existing = fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "";
  const freshItems = items.filter((item) => {
    const marker = `<!-- diandian:hl:${item.highlightId} -->`;
    return !existing.includes(marker);
  });
  if (freshItems.length === 0) {
    return { relativePath: rel, appendedCount: 0 };
  }

  const entryBlocks = freshItems.map((item) => {
    const marker = `<!-- diandian:hl:${item.highlightId} -->`;
    const header = item.chapter
      ? `- 《[[${safeVaultSegment(item.bookTitle)}]]》· ${item.chapter} ${marker}`
      : `- 《[[${safeVaultSegment(item.bookTitle)}]]》 ${marker}`;
    const quoteLines = item.quote
      .split("\n")
      .map((l) => `  > ${l}`)
      .join("\n");
    const noteLine = item.note?.trim() ? `\n  - 想法：${item.note.trim()}` : "";
    return `${header}\n${quoteLines}${noteLine}`;
  });

  const sectionHeading = "## 点点读书今日摘录";
  const appendedBody = entryBlocks.join("\n\n");
  let nextContent: string;
  if (!existing.trim()) {
    const yyyy = String(date.getFullYear());
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const dd = String(date.getDate()).padStart(2, "0");
    nextContent = `# ${yyyy}-${mm}-${dd}\n\n${sectionHeading}\n\n${appendedBody}\n`;
  } else if (existing.includes(sectionHeading)) {
    nextContent = `${existing.trimEnd()}\n\n${appendedBody}\n`;
  } else {
    nextContent = `${existing.trimEnd()}\n\n${sectionHeading}\n\n${appendedBody}\n`;
  }

  writeAtomic(full, nextContent);
  return { relativePath: rel, appendedCount: freshItems.length };
}

export function exportAllBooksToObsidian(
  db: KnowledgeDatabase,
  vaultPath: string,
  options?: {
    bookIds?: string[];
    includeEmpty?: boolean;
    configOverride?: Partial<ObsidianExportConfig>;
    dailyNoteItems?: DailyNoteHighlightItem[];
  },
): ObsidianBatchExportOutcome {
  // Validate vault upfront before iterating.
  resolveObsidianVaultRoot(vaultPath);
  const config = options?.configOverride
    ? normalizeObsidianExportConfig({ ...getObsidianExportConfig(db), ...options.configOverride })
    : getObsidianExportConfig(db);

  const allBooks = db.listBooks("");
  const targetBooks =
    options?.bookIds && options.bookIds.length > 0
      ? allBooks.filter((b) => options.bookIds!.includes(b.id))
      : allBooks;

  let writtenCount = 0;
  let mergedCount = 0;
  let unchangedCount = 0;
  let conflictCount = 0;
  let skippedEmptyCount = 0;
  const errors: Array<{ bookId: string; title: string; reason: string }> = [];

  for (const book of targetBooks) {
    if (!options?.includeEmpty && !config.exportShelfWithoutNotes && book.highlightCount === 0) {
      skippedEmptyCount++;
      continue;
    }
    try {
      const outcome = exportBookToObsidian(db, vaultPath, book.id, config);
      if (outcome.status === "written") writtenCount++;
      else if (outcome.status === "merged") mergedCount++;
      else if (outcome.status === "unchanged") unchangedCount++;
      else if (outcome.status === "conflict") conflictCount++;
    } catch (error) {
      errors.push({
        bookId: book.id,
        title: book.title,
        reason: error instanceof Error ? error.message : "导出失败",
      });
    }
  }

  let extraShelfExported = 0;
  if (!options?.bookIds && config.exportShelfWithoutNotes) {
    const shelfSnap = db.getWeReadShelfSnapshot();
    const exportedWeReadIds = new Set(
      allBooks.map((b) => extractWeReadBookId(b.sourceLocator)).filter((id): id is string => Boolean(id)),
    );
    const exportedTitles = new Set(allBooks.map((b) => b.title.trim().toLowerCase()));
    for (const sb of shelfSnap.books) {
      if (sb.localBookId || exportedWeReadIds.has(sb.bookId) || exportedTitles.has(sb.title.trim().toLowerCase())) {
        continue;
      }
      extraShelfExported++;
      try {
        const outcome = exportWeReadShelfCardToObsidian(db, vaultPath, sb, config);
        if (outcome.status === "written") writtenCount++;
        else if (outcome.status === "merged") mergedCount++;
        else if (outcome.status === "unchanged") unchangedCount++;
        else if (outcome.status === "conflict") conflictCount++;
      } catch (error) {
        errors.push({
          bookId: `weread:${sb.bookId}`,
          title: sb.title,
          reason: error instanceof Error ? error.message : "导出书架卡片失败",
        });
      }
    }
  }

  let bookshelfMdPath: string | undefined;
  let bookshelfBasePath: string | undefined;
  if (config.generateBookshelfIndex) {
    try {
      const idx = exportObsidianBookshelfIndex(db, vaultPath, config);
      bookshelfMdPath = idx.mdOutcome.writtenRelativePath;
      bookshelfBasePath = idx.baseRelativePath;
    } catch {
      // Bookshelf index generation failure shouldn't fail exported books.
    }
  }

  let dailyNotePath: string | undefined;
  if (config.dailyNoteEnabled && options?.dailyNoteItems && options.dailyNoteItems.length > 0) {
    try {
      const res = appendHighlightsToDailyNote(vaultPath, config, options.dailyNoteItems);
      if (res && res.appendedCount > 0) {
        dailyNotePath = res.relativePath;
      }
    } catch {
      // Daily note write failure shouldn't fail the whole batch export.
    }
  }

  return {
    totalBooks: targetBooks.length - skippedEmptyCount + extraShelfExported,
    writtenCount,
    mergedCount,
    unchangedCount,
    conflictCount,
    skippedEmptyCount,
    errors,
    ...(dailyNotePath ? { dailyNotePath } : {}),
    ...(bookshelfMdPath ? { bookshelfMdPath } : {}),
    ...(bookshelfBasePath ? { bookshelfBasePath } : {}),
  };
}
