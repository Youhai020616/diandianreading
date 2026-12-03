import { posix } from "node:path";
import { SaxesParser } from "saxes";
import { fromBufferPromise, openPromise, type Entry, type ZipFile } from "yauzl";

const XML_LIMIT = 1024 * 1024;
const CHAPTER_LIMIT = 512 * 1024;
const MAX_ENTRIES = 12_000;
const DIRECTORY_LIMIT = 8 * 1024 * 1024;

export interface EpubGuidePreview {
  title?: string;
  author?: string;
  publisher?: string;
  publishedYear?: string;
  description?: string;
  subjects: string[];
  toc: string[];
  excerpt?: {
    heading: string;
    paragraphs: string[];
  };
}

function resolveHref(documentPath: string, href: string): string | null {
  const localPart = href.trim().split(/[?#]/, 1)[0];
  if (!localPart) return null;
  let relative: string;
  try {
    relative = decodeURIComponent(localPart);
  } catch {
    return null;
  }
  if (/^(?:[a-z][a-z0-9+.-]*:|\/)|[\\\u0000]/i.test(relative)) return null;
  const resolved = posix.join(posix.dirname(documentPath), relative);
  return resolved === ".." || resolved.startsWith("../") ? null : resolved;
}

function decodeXmlBuffer(bytes: Buffer): string {
  const bom = bytes.length >= 2 ? bytes.readUInt16BE(0) : 0;
  const encoding = bom === 0xfffe ? "utf-16le" : bom === 0xfeff ? "utf-16be" : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "…")
    .replace(/&ldquo;/gi, "“")
    .replace(/&rdquo;/gi, "”")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    });
}

function stripTagsClean(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

async function readEntry(zip: ZipFile, entry: Entry | undefined, limit: number): Promise<Buffer | null> {
  if (
    !entry ||
    !entry.canDecodeFileData() ||
    !entry.uncompressedSize ||
    entry.uncompressedSize > limit ||
    entry.compressedSize > limit + 65536
  ) {
    return null;
  }
  const stream = await zip.openReadStreamPromise(entry);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

interface ManifestItem {
  id: string;
  href: string;
  mediaType: string;
  properties: string;
}

interface ParsedOpf {
  title: string;
  author: string;
  publisher: string;
  publishedYear: string;
  description: string;
  subjects: string[];
  manifest: Map<string, ManifestItem>;
  spineIds: string[];
  spineTocId: string;
  navItem?: ManifestItem;
  ncxItem?: ManifestItem;
}

function parseOpf(bytes: Buffer): ParsedOpf {
  const manifest = new Map<string, ManifestItem>();
  const spineIds: string[] = [];
  const subjects: string[] = [];
  let title = "";
  let author = "";
  let publisher = "";
  let publishedYear = "";
  let description = "";
  let spineTocId = "";
  let navItem: ManifestItem | undefined;
  let ncxItem: ManifestItem | undefined;

  const stack: string[] = [];
  let captureTag = "";
  let captureBuf = "";

  const parser = new SaxesParser();
  parser.on("opentag", (tag) => {
    const local = tag.name.slice(tag.name.lastIndexOf(":") + 1).toLowerCase();
    stack.push(local);
    if (local === "item" && tag.attributes.id && tag.attributes.href) {
      const item: ManifestItem = {
        id: tag.attributes.id,
        href: tag.attributes.href,
        mediaType: tag.attributes["media-type"] ?? "",
        properties: tag.attributes.properties ?? "",
      };
      manifest.set(item.id, item);
      if (item.properties.split(/\s+/).includes("nav")) navItem ??= item;
      if (item.mediaType === "application/x-dtbncx+xml") ncxItem ??= item;
    } else if (local === "spine" && tag.attributes.toc) {
      spineTocId = tag.attributes.toc;
    } else if (local === "itemref" && tag.attributes.idref) {
      if (tag.attributes.linear !== "no") spineIds.push(tag.attributes.idref);
    } else if (
      stack.includes("metadata") &&
      (local === "title" ||
        local === "creator" ||
        local === "publisher" ||
        local === "date" ||
        local === "description" ||
        local === "subject")
    ) {
      captureTag = local;
      captureBuf = "";
    }
  });
  parser.on("text", (text) => {
    if (captureTag) captureBuf += text;
  });
  parser.on("cdata", (text) => {
    if (captureTag) captureBuf += text;
  });
  parser.on("closetag", () => {
    const popped = stack.pop();
    if (popped && popped === captureTag) {
      const value = stripTagsClean(captureBuf);
      if (value) {
        if (captureTag === "title" && !title) title = value;
        else if (captureTag === "creator" && !author) author = value;
        else if (captureTag === "publisher" && !publisher) publisher = value;
        else if (captureTag === "date" && !publishedYear) {
          publishedYear = /\b(1\d{3}|20\d{2})\b/.exec(value)?.[1] ?? "";
        } else if (captureTag === "description" && value.length > description.length) {
          description = value.slice(0, 1200);
        } else if (captureTag === "subject" && subjects.length < 4 && value.length <= 24) {
          if (!subjects.includes(value)) subjects.push(value);
        }
      }
      captureTag = "";
      captureBuf = "";
    }
  });

  try {
    parser.write(decodeXmlBuffer(bytes)).close();
  } catch {
    // Tolerate slightly malformed OPF tails while keeping parsed metadata
  }

  return {
    title,
    author,
    publisher,
    publishedYear,
    description,
    subjects,
    manifest,
    spineIds,
    spineTocId,
    navItem,
    ncxItem,
  };
}

const FRONT_MATTER_TOC_RE =
  /^(?:封面|封底|版权|版权页|版权信息|扉页|书名页|目录|总目录|插图|前勒口|后勒口|制作说明|电子书制作|cover|title\s*page|copyright|table\s*of\s*contents|contents|colophon|front\s*matter)$/i;

function cleanTocEntries(rawItems: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawItems) {
    const clean = raw.replace(/\s+/g, " ").trim();
    if (!clean || clean.length > 64) continue;
    if (FRONT_MATTER_TOC_RE.test(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

function parseNavToc(bytes: Buffer): string[] {
  const html = decodeXmlBuffer(bytes);
  const navMatch =
    /<nav\b[^>]*epub:type\s*=\s*["'][^"']*toc[^"']*["'][^>]*>([\s\S]*?)<\/nav>/i.exec(html) ??
    /<nav\b[^>]*>([\s\S]*?)<\/nav>/i.exec(html);
  const scope = navMatch?.[1] ?? html;
  const labels: string[] = [];
  const linkRe = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = linkRe.exec(scope)) !== null) {
    const text = stripTagsClean(match[1] ?? "");
    if (text) labels.push(text);
    if (labels.length >= 40) break;
  }
  return cleanTocEntries(labels);
}

function parseNcxToc(bytes: Buffer): string[] {
  const xml = decodeXmlBuffer(bytes);
  const labels: string[] = [];
  const labelRe = /<navLabel\b[^>]*>[\s\S]*?<text\b[^>]*>([\s\S]*?)<\/text>[\s\S]*?<\/navLabel>/gi;
  let match: RegExpExecArray | null;
  while ((match = labelRe.exec(xml)) !== null) {
    const text = stripTagsClean(match[1] ?? "");
    if (text) labels.push(text);
    if (labels.length >= 40) break;
  }
  return cleanTocEntries(labels);
}

const SKIP_SPINE_HREF_RE =
  /(?:^|\/|[_-])(?:cover|titlepage|title|copyright|colophon|toc|nav|contents|catalog|dedication|frontmatter|halftitle|imprint)(?:[_.\d-]|$)/i;

const COPYRIGHT_NOISE_RE = /(?:ISBN\s*[\d-]{9,}|图书在版编目|CIP\s*数据|版权所有|侵权必究|All\s+rights\s+reserved)/i;

function extractChapterExcerpt(bytes: Buffer): { heading: string; paragraphs: string[] } | null {
  const raw = decodeXmlBuffer(bytes)
    .replace(/<head\b[\s\S]*?<\/head>/gi, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "");

  const headingMatch = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(raw);
  const heading = headingMatch ? stripTagsClean(headingMatch[1] ?? "").slice(0, 48) : "";

  const rawParagraphs: string[] = [];
  const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  while ((match = pRe.exec(raw)) !== null) {
    const text = stripTagsClean(match[1] ?? "");
    if (text.length >= 12) rawParagraphs.push(text);
    if (rawParagraphs.length >= 24) break;
  }

  // Some EPUBs use <div> blocks instead of <p>
  if (rawParagraphs.length < 2) {
    const divRe = /<div\b[^>]*>([^<]{20,})<\/div>/gi;
    while ((match = divRe.exec(raw)) !== null) {
      const text = stripTagsClean(match[1] ?? "");
      if (text.length >= 20) rawParagraphs.push(text);
      if (rawParagraphs.length >= 16) break;
    }
  }

  const joinedCheck = rawParagraphs.slice(0, 6).join(" ");
  if (COPYRIGHT_NOISE_RE.test(joinedCheck)) return null;

  const selected: string[] = [];
  let totalChars = 0;
  for (const para of rawParagraphs) {
    if (para === heading) continue;
    if (COPYRIGHT_NOISE_RE.test(para)) continue;
    // Trim overly long single paragraphs gently at sentence boundary
    let snippet = para;
    if (snippet.length > 260) {
      const cut = snippet.slice(0, 250);
      const lastStop = Math.max(cut.lastIndexOf("。"), cut.lastIndexOf("！"), cut.lastIndexOf("？"), cut.lastIndexOf(". "));
      snippet = lastStop >= 100 ? cut.slice(0, lastStop + 1) : `${cut.trim()}…`;
    }
    selected.push(snippet);
    totalChars += snippet.length;
    if (totalChars >= 440 || selected.length >= 5) break;
  }

  if (totalChars < 130) return null;
  return {
    heading: heading || "正文试读",
    paragraphs: selected,
  };
}

async function previewFromArchive(zip: ZipFile): Promise<EpubGuidePreview | null> {
  if (zip.entryCount > MAX_ENTRIES) return null;
  const entries = new Map<string, Entry>();
  let directoryBytes = 0;
  for await (const entry of zip.eachEntry()) {
    directoryBytes += 46 + entry.fileNameLength + entry.extraFieldLength + entry.fileCommentLength;
    if (directoryBytes > DIRECTORY_LIMIT) return null;
    entries.set(entry.fileName, entry);
  }

  const container = await readEntry(zip, entries.get("META-INF/container.xml"), XML_LIMIT);
  if (!container) return null;

  let rootPath = "";
  const containerParser = new SaxesParser();
  containerParser.on("opentag", (tag) => {
    const local = tag.name.slice(tag.name.lastIndexOf(":") + 1).toLowerCase();
    if (local === "rootfile" && tag.attributes["full-path"]) {
      rootPath ||= resolveHref("", tag.attributes["full-path"]) ?? "";
    }
  });
  try {
    containerParser.write(decodeXmlBuffer(container)).close();
  } catch {
    return null;
  }

  const opfBytes = await readEntry(zip, entries.get(rootPath), XML_LIMIT);
  if (!opfBytes) return null;
  const opf = parseOpf(opfBytes);

  // 1. Extract real Table of Contents (EPUB 3 nav -> EPUB 2 NCX)
  let toc: string[] = [];
  if (opf.navItem) {
    const navPath = resolveHref(rootPath, opf.navItem.href);
    const navBytes = navPath ? await readEntry(zip, entries.get(navPath), XML_LIMIT) : null;
    if (navBytes) toc = parseNavToc(navBytes);
  }
  if (toc.length === 0) {
    const ncxItem = (opf.spineTocId ? opf.manifest.get(opf.spineTocId) : undefined) ?? opf.ncxItem;
    if (ncxItem) {
      const ncxPath = resolveHref(rootPath, ncxItem.href);
      const ncxBytes = ncxPath ? await readEntry(zip, entries.get(ncxPath), XML_LIMIT) : null;
      if (ncxBytes) toc = parseNcxToc(ncxBytes);
    }
  }

  // 2. Extract real opening narrative excerpt from first substantive spine document
  let excerpt: { heading: string; paragraphs: string[] } | undefined;
  let inspectedChapters = 0;
  for (const idref of opf.spineIds) {
    if (inspectedChapters >= 10) break;
    const item = opf.manifest.get(idref);
    if (!item) continue;
    if (item.properties.split(/\s+/).includes("nav")) continue;
    const resolved = resolveHref(rootPath, item.href);
    if (!resolved) continue;
    if (SKIP_SPINE_HREF_RE.test(resolved) || SKIP_SPINE_HREF_RE.test(idref)) continue;
    inspectedChapters += 1;
    const chapterBytes = await readEntry(zip, entries.get(resolved), CHAPTER_LIMIT);
    if (!chapterBytes) continue;
    const extracted = extractChapterExcerpt(chapterBytes);
    if (extracted) {
      // Fall back to first TOC chapter title if chapter HTML omitted <h1>
      if (extracted.heading === "正文试读" && toc[0]) {
        extracted.heading = toc[0];
      }
      excerpt = extracted;
      break;
    }
  }

  return {
    title: opf.title || undefined,
    author: opf.author || undefined,
    publisher: opf.publisher || undefined,
    publishedYear: opf.publishedYear || undefined,
    description: opf.description || undefined,
    subjects: opf.subjects,
    toc,
    excerpt,
  };
}

/** Safely extracts OPF metadata, real chapter TOC, and opening text excerpt from an EPUB buffer. */
export async function readEpubGuidePreviewFromBuffer(bytes: Buffer): Promise<EpubGuidePreview | null> {
  let zip: ZipFile | undefined;
  try {
    zip = await fromBufferPromise(bytes, { autoClose: false, strictFileNames: true });
    return await previewFromArchive(zip);
  } catch {
    return null;
  } finally {
    zip?.close();
  }
}

/** Safely extracts OPF metadata, real chapter TOC, and opening text excerpt from an EPUB file on disk. */
export async function readEpubGuidePreview(filePath: string): Promise<EpubGuidePreview | null> {
  let zip: ZipFile | undefined;
  try {
    zip = await openPromise(filePath, { autoClose: false, strictFileNames: true });
    return await previewFromArchive(zip);
  } catch {
    return null;
  } finally {
    zip?.close();
  }
}
