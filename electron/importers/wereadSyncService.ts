import type { NormalizedCookie } from "../browser/cookieCodec";
import type {
  HighlightEntryKind,
  KnowledgeDatabase,
  ReadingStatus,
  WeReadShelfBookRecord,
  WeReadShelfGroupRecord,
  WeReadShelfSnapshot,
} from "../storage/database";

export type WeReadSyncStatus = "new" | "updated" | "synced";

export interface WeReadNotebookBook {
  bookId: string;
  title: string;
  author: string;
  coverUrl: string;
  publisher: string;
  isbn: string;
  intro: string;
  publishedYear: string;
  category?: string;
  noteCount: number;
  reviewCount: number;
  bookmarkCount: number;
  sortTime: number;
  bookType?: number;
  syncStatus?: WeReadSyncStatus;
  localBookId?: string;
  localHighlightCount?: number;
}

export interface WeReadSyncProgress {
  phase: "fetching" | "obsidian" | "done";
  completed: number;
  total: number;
  currentTitle: string;
}

export interface WeReadSyncNewHighlight {
  highlightId: string;
  bookId: string;
  bookTitle: string;
  author: string;
  chapter: string;
  quote: string;
  note: string;
}

export interface WeReadSyncBookResult {
  bookId: string;
  localBookId: string;
  title: string;
  importedCount: number;
  deduplicatedCount: number;
  updatedCount?: number;
  fetchedCount?: number;
  warning?: string;
}

export interface WeReadSyncOutcome {
  booksSynced: number;
  importedCount: number;
  deduplicatedCount: number;
  updatedCount?: number;
  failedBooks?: Array<{
    bookId: string;
    title: string;
    reason: string;
  }>;
  warnings?: string[];
  newHighlights?: WeReadSyncNewHighlight[];
  details: WeReadSyncBookResult[];
}

export interface WeReadSyncOptions {
  onCookiesRefreshed?: (cookies: NormalizedCookie[]) => void | Promise<void>;
  onProgress?: (progress: WeReadSyncProgress) => void;
}

const WEREAD_ORIGIN = "https://weread.qq.com";
const WEREAD_GATEWAY_URL = "https://i.weread.qq.com/api/agent/gateway";
const WEREAD_SKILL_VERSION = "1.0.6";
const WEREAD_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

const AUTH_ERROR_CODES = new Set([-2010, -2012, -2013]);
const SESSION_EXPIRED_MESSAGE =
  "微信读书网页会话已过期，请在右侧内置浏览器刷新微信读书页面或重新扫码登录。";

class WeReadAuthError extends Error {
  readonly errCode?: number;
  constructor(message = SESSION_EXPIRED_MESSAGE, errCode?: number) {
    super(message);
    this.name = "WeReadAuthError";
    this.errCode = errCode;
  }
}

class WeReadApiError extends Error {
  readonly errCode?: number;
  constructor(message: string, errCode?: number) {
    super(message);
    this.name = "WeReadApiError";
    this.errCode = errCode;
  }
}

function normalizeCookieDomain(raw = ""): string {
  return raw.trim().replace(/^\.+/, "").toLowerCase();
}

function cookieSpecificity(cookie: NormalizedCookie): number {
  const dom = normalizeCookieDomain(cookie.domain);
  const hostBonus = cookie.domain.trim().startsWith(".") ? 0 : 1000;
  const pathLen = (cookie.path || "/").length;
  return dom.length * 10 + hostBonus + pathLen;
}

/**
 * Split a combined `Set-Cookie` header string safely without breaking `Expires=Thu, 03 Dec ...`.
 */
function splitSetCookieHeader(raw: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let inExpires = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (!inExpires && raw.slice(i, i + 8).toLowerCase() === "expires=") {
      inExpires = true;
      continue;
    }
    if (inExpires && ch === ";") {
      inExpires = false;
      continue;
    }
    if (!inExpires && ch === ",") {
      const piece = raw.slice(start, i).trim();
      if (piece) parts.push(piece);
      start = i + 1;
    }
  }
  const tail = raw.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseSetCookieRecord(headerValue: string): NormalizedCookie | null {
  const segments = headerValue.split(";").map((s) => s.trim()).filter(Boolean);
  const first = segments[0];
  if (!first) return null;
  const eq = first.indexOf("=");
  if (eq <= 0) return null;
  const name = first.slice(0, eq).trim();
  const value = first.slice(eq + 1).trim();
  if (!name) return null;

  let domain = "weread.qq.com";
  let path = "/";
  let secure = true;
  let httpOnly = false;
  let expirationDate: number | undefined;

  for (const attr of segments.slice(1)) {
    const idx = attr.indexOf("=");
    const key = (idx >= 0 ? attr.slice(0, idx) : attr).trim().toLowerCase();
    const val = idx >= 0 ? attr.slice(idx + 1).trim() : "";
    if (key === "domain" && val) domain = val;
    else if (key === "path" && val) path = val;
    else if (key === "secure") secure = true;
    else if (key === "httponly") httpOnly = true;
    else if (key === "max-age") {
      const secs = Number(val);
      if (Number.isFinite(secs)) expirationDate = Math.floor(Date.now() / 1000) + secs;
    } else if (key === "expires" && val && expirationDate === undefined) {
      const ms = Date.parse(val);
      if (Number.isFinite(ms)) expirationDate = Math.floor(ms / 1000);
    }
  }

  return {
    name,
    value,
    domain,
    path,
    secure,
    httpOnly,
    ...(expirationDate !== undefined ? { expirationDate } : {}),
  };
}

function extractSetCookieStrings(headers: Headers): string[] {
  const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withGetSetCookie.getSetCookie === "function") {
    try {
      const list = withGetSetCookie.getSetCookie();
      if (Array.isArray(list) && list.length > 0) return list;
    } catch {
      // Fallback to single header read.
    }
  }
  const combined = headers.get("set-cookie");
  return combined ? splitSetCookieHeader(combined) : [];
}

/**
 * In-memory cookie jar that prioritizes exact `weread.qq.com` cookies over broader `.qq.com`
 * cookies, filters expired entries, and absorbs `Set-Cookie` session renewals (`wr_skey`).
 */
class WeReadCookieJar {
  private readonly values = new Map<string, string>();
  private readonly updatedCookies = new Map<string, NormalizedCookie>();
  private _generation = 0;

  get generation(): number {
    return this._generation;
  }

  constructor(cookies: NormalizedCookie[]) {
    const nowSec = Date.now() / 1000;
    const active = cookies
      .filter((c) => {
        if (!c.name) return false;
        if (typeof c.expirationDate === "number" && c.expirationDate > 0 && c.expirationDate <= nowSec) {
          return false;
        }
        return true;
      })
      .sort((a, b) => cookieSpecificity(a) - cookieSpecificity(b));

    for (const c of active) {
      this.values.set(c.name, c.value);
    }
  }

  hasLoginIdentity(): boolean {
    return Boolean(this.values.get("wr_skey") || this.values.get("wr_vid") || this.values.get("wr_rt"));
  }

  toHeader(): string {
    return [...this.values.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  absorb(headers: Headers): boolean {
    const rawList = extractSetCookieStrings(headers);
    if (rawList.length === 0) return false;
    const nowSec = Date.now() / 1000;
    let changed = false;

    for (const line of rawList) {
      const parsed = parseSetCookieRecord(line);
      if (!parsed) continue;
      if (parsed.expirationDate !== undefined && parsed.expirationDate <= nowSec) {
        if (this.values.delete(parsed.name)) changed = true;
        continue;
      }
      const prev = this.values.get(parsed.name);
      if (prev !== parsed.value) {
        this.values.set(parsed.name, parsed.value);
        this.updatedCookies.set(`${normalizeCookieDomain(parsed.domain)}:${parsed.name}`, parsed);
        changed = true;
      }
    }
    if (changed) this._generation++;
    return changed;
  }

  getRefreshedCookies(): NormalizedCookie[] {
    return [...this.updatedCookies.values()];
  }
}

export function extractWeReadError(data: unknown): { code: number; message: string } | null {
  if (!data || typeof data !== "object") return null;
  const rec = data as Record<string, unknown>;
  const nested = rec.data && typeof rec.data === "object" ? (rec.data as Record<string, unknown>) : null;

  const rawCode = rec.errCode ?? rec.errcode ?? nested?.errCode ?? nested?.errcode;
  const code = typeof rawCode === "number" ? rawCode : typeof rawCode === "string" && rawCode.trim() ? Number(rawCode) : 0;
  if (!Number.isFinite(code) || code === 0) return null;

  const rawMsg = rec.errMsg ?? rec.errmsg ?? nested?.errMsg ?? nested?.errmsg ?? rec.message;
  const message = typeof rawMsg === "string" && rawMsg.trim() ? rawMsg.trim() : `errCode=${code}`;
  return { code, message };
}

class WeReadSessionClient {
  readonly jar: WeReadCookieJar;
  private refreshPromise: Promise<boolean> | null = null;
  private refreshedOnce = false;
  private apiKeyPromise: Promise<string | null> | null = null;
  private v2Disabled = false;

  constructor(cookies: NormalizedCookie[]) {
    this.jar = new WeReadCookieJar(cookies);
    if (!this.jar.hasLoginIdentity()) {
      throw new WeReadAuthError("尚未检测到微信读书登录态，请先在右侧内置阅读浏览器打开微信读书并扫码登录。");
    }
  }

  private buildHeaders(includeContentType = false): Record<string, string> {
    return {
      cookie: this.jar.toHeader(),
      referer: `${WEREAD_ORIGIN}/`,
      accept: "application/json, text/plain, */*",
      "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
      "user-agent": WEREAD_UA,
      ...(includeContentType ? { "content-type": "application/json" } : {}),
    };
  }

  /**
   * Renew short-lived `wr_skey` via `HEAD https://weread.qq.com/` and `GET /api/user/notebook`
   * `Set-Cookie` headers (same mechanism used by mature WeRead sync clients).
   */
  async refreshSession(): Promise<boolean> {
    if (this.refreshPromise) return this.refreshPromise;
    if (this.refreshedOnce) return false;
    this.refreshedOnce = true;

    this.refreshPromise = (async () => {
      let updated = false;
      try {
        const headRes = await fetch(`${WEREAD_ORIGIN}/`, {
          method: "HEAD",
          headers: this.buildHeaders(),
          signal: AbortSignal.timeout(10_000),
        });
        if (this.jar.absorb(headRes.headers)) updated = true;
      } catch {
        // Best-effort HEAD renewal.
      }
      try {
        const probeRes = await fetch(`${WEREAD_ORIGIN}/api/user/notebook`, {
          method: "GET",
          headers: this.buildHeaders(),
          signal: AbortSignal.timeout(10_000),
        });
        if (this.jar.absorb(probeRes.headers)) updated = true;
        if (probeRes.ok) return true;
      } catch {
        // Ignore probe failure.
      }
      return updated;
    })();

    try {
      return await this.refreshPromise;
    } finally {
      this.refreshPromise = null;
    }
  }

  async fetchJson(endpointPath: string, allowRetry = true): Promise<Record<string, unknown>> {
    const reqGen = this.jar.generation;
    const res = await fetch(`${WEREAD_ORIGIN}${endpointPath}`, {
      method: "GET",
      headers: this.buildHeaders(),
      signal: AbortSignal.timeout(15_000),
    });

    this.jar.absorb(res.headers);

    let data: Record<string, unknown> | null = null;
    try {
      const parsed = (await res.json()) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      data = null;
    }

    const apiErr = extractWeReadError(data);
    const isAuthFailure =
      res.status === 401 || res.status === 403 || (apiErr !== null && AUTH_ERROR_CODES.has(apiErr.code));

    if (isAuthFailure) {
      if (allowRetry) {
        if (this.jar.generation > reqGen || (await this.refreshSession()) || this.jar.generation > reqGen) {
          return this.fetchJson(endpointPath, false);
        }
      }
      throw new WeReadAuthError(SESSION_EXPIRED_MESSAGE, apiErr?.code ?? res.status);
    }

    if (!res.ok) {
      throw new WeReadApiError(
        apiErr ? `微信读书接口返回异常：${apiErr.message}` : `微信读书接口请求失败 (HTTP ${res.status})`,
        apiErr?.code ?? res.status,
      );
    }

    if (apiErr) {
      throw new WeReadApiError(`微信读书接口返回异常：${apiErr.message}`, apiErr.code);
    }

    if (!data) {
      throw new WeReadApiError("微信读书接口返回了无效的 JSON 响应");
    }

    return data;
  }

  /**
   * Lazily fetch the logged-in user's official WeRead Skills API key (used as a high-reliability
   * fallback for paginated notebooks, bookmarks, and reviews when V1 endpoints throttle or fail).
   */
  async ensureGatewayApiKey(): Promise<string | null> {
    if (this.v2Disabled) return null;
    if (this.apiKeyPromise) return this.apiKeyPromise;

    this.apiKeyPromise = (async () => {
      try {
        const res = await fetch(`${WEREAD_ORIGIN}/api/skills/apikeyGet`, {
          method: "GET",
          headers: this.buildHeaders(true),
          signal: AbortSignal.timeout(10_000),
        });
        this.jar.absorb(res.headers);
        if (!res.ok) return null;
        const data = (await res.json()) as Record<string, unknown>;
        const key = typeof data?.apikey === "string" ? data.apikey.trim() : "";
        return key || null;
      } catch {
        return null;
      }
    })();

    return this.apiKeyPromise;
  }

  async callGateway(
    apiName: string,
    params: Record<string, unknown> = {},
  ): Promise<Record<string, unknown> | null> {
    if (this.v2Disabled) return null;
    const apiKey = await this.ensureGatewayApiKey();
    if (!apiKey) return null;

    try {
      const res = await fetch(WEREAD_GATEWAY_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/plain, */*",
          authorization: `Bearer ${apiKey}`,
          "user-agent": WEREAD_UA,
        },
        body: JSON.stringify({
          ...params,
          api_name: apiName,
          skill_version: WEREAD_SKILL_VERSION,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) this.v2Disabled = true;
        return null;
      }

      const data = (await res.json()) as Record<string, unknown>;
      if (!data || typeof data !== "object" || Array.isArray(data)) return null;
      if (data.upgrade_info) {
        // Protocol version bumped upstream — gracefully disable V2 and stay on V1.
        this.v2Disabled = true;
        return null;
      }
      const err = extractWeReadError(data);
      if (err) {
        if (AUTH_ERROR_CODES.has(err.code)) this.v2Disabled = true;
        return null;
      }
      return data;
    } catch {
      return null;
    }
  }
}

function extractBookCategory(book: Record<string, unknown>): string {
  if (Array.isArray(book.categories)) {
    for (const item of book.categories) {
      if (item && typeof item === "object") {
        const title = String((item as Record<string, unknown>).title ?? "").trim();
        if (title) return title;
      } else if (typeof item === "string" && item.trim()) {
        return item.trim();
      }
    }
  }
  const direct = String(book.category ?? "").trim();
  if (direct) return direct;
  return "";
}

export function parseWeReadNotebooksResponse(data: Record<string, unknown>): WeReadNotebookBook[] {
  const rawBooks = Array.isArray(data.books) ? data.books : [];
  const out: WeReadNotebookBook[] = [];

  for (const entry of rawBooks) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const book = (item.book && typeof item.book === "object" ? item.book : item) as Record<string, unknown>;
    const bookId = String(item.bookId ?? book.bookId ?? "").trim();
    const title = String(book.title ?? "").trim();
    if (!bookId || !title) continue;

    const rawCover = String(book.cover ?? "").trim().replace(/^http:\/\//i, "https://");
    const coverUrl = /^https:\/\//i.test(rawCover) ? rawCover : "";
    const publishMatch = /^(\d{4})/.exec(String(book.publishTime ?? ""));
    const rawBookType = book.type ?? item.bookType;
    const bookType = typeof rawBookType === "number" && Number.isFinite(rawBookType) ? rawBookType : undefined;
    const category = extractBookCategory(book);

    out.push({
      bookId,
      title,
      author: String(book.author ?? "").trim(),
      coverUrl,
      publisher: String(book.publisher ?? "").trim(),
      isbn: String(book.isbn ?? "").trim(),
      intro: String(book.intro ?? "").trim().slice(0, 600),
      publishedYear: publishMatch?.[1] ?? "",
      ...(category ? { category } : {}),
      noteCount: Number(item.noteCount ?? 0),
      reviewCount: Number(item.reviewCount ?? 0),
      bookmarkCount: Number(item.bookmarkCount ?? item.noteCount ?? 0),
      sortTime: Number(item.sort ?? 0),
      ...(bookType !== undefined ? { bookType } : {}),
    });
  }

  return out.sort((a, b) => b.sortTime - a.sortTime);
}

function mergeNotebookLists(primary: WeReadNotebookBook[], extra: WeReadNotebookBook[]): WeReadNotebookBook[] {
  const byId = new Map<string, WeReadNotebookBook>();
  for (const book of [...primary, ...extra]) {
    const prev = byId.get(book.bookId);
    if (!prev) {
      byId.set(book.bookId, { ...book });
    } else {
      byId.set(book.bookId, {
        ...prev,
        title: prev.title || book.title,
        author: prev.author || book.author,
        coverUrl: prev.coverUrl || book.coverUrl,
        publisher: prev.publisher || book.publisher,
        isbn: prev.isbn || book.isbn,
        intro: prev.intro || book.intro,
        publishedYear: prev.publishedYear || book.publishedYear,
        category: prev.category || book.category,
        noteCount: Math.max(prev.noteCount, book.noteCount),
        reviewCount: Math.max(prev.reviewCount, book.reviewCount),
        bookmarkCount: Math.max(prev.bookmarkCount, book.bookmarkCount),
        sortTime: Math.max(prev.sortTime, book.sortTime),
        bookType: prev.bookType ?? book.bookType,
      });
    }
  }
  return [...byId.values()].sort((a, b) => b.sortTime - a.sortTime);
}

/**
 * Compare fetched WeRead notebooks against local SQLite snapshots to enable true incremental sync.
 */
export function annotateWeReadNotebooksWithLocalState(
  db: KnowledgeDatabase,
  notebooks: WeReadNotebookBook[],
): WeReadNotebookBook[] {
  return notebooks.map((book) => {
    const local = db.findBookByWeReadId(book.bookId, book.title);
    if (!local || local.highlightCount === 0) {
      return {
        ...book,
        syncStatus: "new",
        ...(local ? { localBookId: local.id, localHighlightCount: local.highlightCount } : {}),
      };
    }

    const remoteBookmarks = Math.max(book.bookmarkCount, book.noteCount);
    const remoteReviews = Math.max(0, book.reviewCount);
    const prevSort = local.wereadSyncSortTime ?? 0;
    const prevBookmarks = local.wereadSyncBookmarkCount ?? 0;
    const prevReviews = local.wereadSyncReviewCount ?? 0;

    // Books synced prior to snapshot tracking (prevSort === 0) or with newer sortTime / count diffs
    // are flagged as "updated" so one incremental pass backfills chapter order, colors & readinfo.
    const changed =
      prevSort === 0 ||
      (book.sortTime > 0 && book.sortTime > prevSort) ||
      remoteBookmarks !== prevBookmarks ||
      remoteReviews !== prevReviews;

    return {
      ...book,
      syncStatus: changed ? "updated" : "synced",
      localBookId: local.id,
      localHighlightCount: local.highlightCount,
    };
  });
}

export interface ParsedWeReadBookEntry {
  chapter: string;
  chapterUid?: number;
  chapterIdx?: number;
  chapterLevel?: number;
  rangeStart?: number;
  colorStyle?: number;
  markStyle?: number;
  entryKind: HighlightEntryKind;
  externalId?: string;
  quote: string;
  note: string;
  createdAt: string;
}

export interface ParsedWeReadReadInfo {
  readingStatus: ReadingStatus;
  readingProgress: number;
  readingTimeSec: number;
  finishedAt: string;
}

function parseRangeStart(range: string): number | undefined {
  const match = /^(\d+)/.exec(range.trim());
  if (!match || !match[1]) return undefined;
  const n = Number(match[1]);
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

function parseOptionalInt(raw: unknown, min = 0): number | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= min ? n : undefined;
}

export function parseWeReadReadInfoResponse(data: Record<string, unknown> | null | undefined): ParsedWeReadReadInfo | null {
  if (!data || typeof data !== "object") return null;
  const markedStatus = Number(data.markedStatus ?? 0);
  const rawProgress = Number(data.readingProgress ?? 0);
  const readingProgress = Number.isFinite(rawProgress) ? Math.max(0, Math.min(100, Math.round(rawProgress))) : 0;
  const rawTime = Number(data.readingTime ?? 0);
  const readingTimeSec = Number.isFinite(rawTime) ? Math.max(0, Math.round(rawTime)) : 0;
  const finishedEpoch = Number(data.finishedDate ?? 0);
  const finishedAt =
    Number.isFinite(finishedEpoch) && finishedEpoch > 0
      ? new Date(finishedEpoch * 1000).toISOString().slice(0, 10)
      : "";

  let readingStatus: ReadingStatus = "";
  if (markedStatus === 4 || readingProgress >= 100 || finishedAt) {
    readingStatus = "finished";
  } else if (markedStatus === 1 || readingProgress > 0 || readingTimeSec > 0) {
    readingStatus = "reading";
  }

  if (!readingStatus && readingProgress === 0 && readingTimeSec === 0 && !finishedAt) {
    return null;
  }

  return {
    readingStatus,
    readingProgress: readingStatus === "finished" && readingProgress === 0 ? 100 : readingProgress,
    readingTimeSec,
    finishedAt,
  };
}

function normalizeQuoteKey(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function stripBasicHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isArticleBook(book: WeReadNotebookBook): boolean {
  return book.bookType === 3 || book.bookId.startsWith("MP_WXS_");
}

export function mergeWeReadBookmarksAndReviews(
  bookmarksData: Record<string, unknown>,
  reviewsData: Record<string, unknown>,
): ParsedWeReadBookEntry[] {
  interface ChapterMeta {
    title: string;
    chapterIdx?: number;
    level?: number;
  }
  const chapterMap = new Map<number, ChapterMeta>();
  if (Array.isArray(bookmarksData.chapters)) {
    bookmarksData.chapters.forEach((ch, fallbackIndex) => {
      if (!ch || typeof ch !== "object") return;
      const rec = ch as Record<string, unknown>;
      const uid = Number(rec.chapterUid ?? -1);
      const title = String(rec.title ?? "").trim();
      if (Number.isFinite(uid) && uid >= 0) {
        const chapterIdx = parseOptionalInt(rec.chapterIdx, 0) ?? fallbackIndex + 1;
        const level = parseOptionalInt(rec.level, 1);
        chapterMap.set(uid, {
          title,
          chapterIdx,
          ...(level !== undefined ? { level } : {}),
        });
      }
    });
  }

  interface IndexedThought {
    abstract: string;
    note: string;
    chapter: string;
    chapterUid: number;
    chapterIdx?: number;
    chapterLevel?: number;
    range: string;
    rangeStart?: number;
    externalId: string;
    createdAt: string;
    used: boolean;
  }

  const thoughts: IndexedThought[] = [];
  const thoughtByRange = new Map<string, IndexedThought>();
  const thoughtByQuote = new Map<string, IndexedThought>();
  const standaloneReviews: ParsedWeReadBookEntry[] = [];

  if (Array.isArray(reviewsData.reviews)) {
    for (const wrapper of reviewsData.reviews) {
      if (!wrapper || typeof wrapper !== "object") continue;
      const outer = wrapper as Record<string, unknown>;
      const rev = (
        outer.review && typeof outer.review === "object"
          ? outer.review
          : outer
      ) as Record<string, unknown>;
      const plainContent = String(rev.content ?? "").trim();
      const content = plainContent || stripBasicHtml(String(rev.htmlContent ?? ""));
      const abstract = String(rev.abstract ?? "").trim();
      const chapterUid = Number(rev.chapterUid ?? -1);
      const chMeta = Number.isFinite(chapterUid) && chapterUid >= 0 ? chapterMap.get(chapterUid) : undefined;
      const chapter =
        String(rev.chapterTitle ?? rev.chapterName ?? "").trim() ||
        chMeta?.title ||
        "";
      const range = String(rev.range ?? "").trim();
      const rangeStart = parseRangeStart(range);
      const reviewId = String(rev.reviewId ?? outer.reviewId ?? "").trim();
      const createTime = Number(rev.createTime ?? 0);
      const createdAt = createTime > 0 ? new Date(createTime * 1000).toISOString() : new Date().toISOString();

      if (abstract && content) {
        const rangeKey = Number.isFinite(chapterUid) && chapterUid >= 0 && range ? `${chapterUid}:${range}` : "";
        const quoteKey = normalizeQuoteKey(abstract);
        const existing = (rangeKey ? thoughtByRange.get(rangeKey) : undefined) ?? thoughtByQuote.get(quoteKey);
        if (existing) {
          if (!existing.note.includes(content)) {
            existing.note = `${existing.note}\n${content}`;
          }
          if (!existing.chapter && chapter) existing.chapter = chapter;
          if (!existing.externalId && reviewId) existing.externalId = reviewId;
          if (rangeKey && !thoughtByRange.has(rangeKey)) thoughtByRange.set(rangeKey, existing);
          if (!thoughtByQuote.has(quoteKey)) thoughtByQuote.set(quoteKey, existing);
        } else {
          const item: IndexedThought = {
            abstract,
            note: content,
            chapter,
            chapterUid: Number.isFinite(chapterUid) ? chapterUid : -1,
            chapterIdx: chMeta?.chapterIdx,
            chapterLevel: chMeta?.level,
            range,
            rangeStart,
            externalId: reviewId,
            createdAt,
            used: false,
          };
          thoughts.push(item);
          if (rangeKey) thoughtByRange.set(rangeKey, item);
          thoughtByQuote.set(quoteKey, item);
        }
      } else if (content) {
        standaloneReviews.push({
          chapter: chapter || "整书书评",
          ...(Number.isSafeInteger(chapterUid) && chapterUid >= 0 ? { chapterUid } : {}),
          ...(chMeta?.chapterIdx !== undefined ? { chapterIdx: chMeta.chapterIdx } : {}),
          ...(chMeta?.level !== undefined ? { chapterLevel: chMeta.level } : {}),
          entryKind: "review",
          ...(reviewId ? { externalId: reviewId } : {}),
          quote: content,
          note: "",
          createdAt,
        });
      }
    }
  }

  const out: ParsedWeReadBookEntry[] = [];
  const rawBookmarks = Array.isArray(bookmarksData.updated) ? bookmarksData.updated : [];
  for (const bm of rawBookmarks) {
    if (!bm || typeof bm !== "object") continue;
    const rec = bm as Record<string, unknown>;
    const quote = String(rec.markText ?? "").trim();
    if (!quote) continue;
    const chapterUid = Number(rec.chapterUid ?? -1);
    const chMeta = Number.isFinite(chapterUid) && chapterUid >= 0 ? chapterMap.get(chapterUid) : undefined;
    const range = String(rec.range ?? "").trim();
    const rangeStart = parseRangeStart(range);
    const chapter = chMeta?.title || String(rec.chapterName ?? "").trim();
    const colorStyle = parseOptionalInt(rec.colorStyle, 0);
    const markStyle = parseOptionalInt(rec.style, 0);
    const bookmarkId = String(rec.bookmarkId ?? "").trim();
    const createTime = Number(rec.createTime ?? 0);
    const createdAt = createTime > 0 ? new Date(createTime * 1000).toISOString() : new Date().toISOString();

    const rangeKey = Number.isFinite(chapterUid) && chapterUid >= 0 && range ? `${chapterUid}:${range}` : "";
    const quoteKey = normalizeQuoteKey(quote);
    const matchedReview = (rangeKey ? thoughtByRange.get(rangeKey) : undefined) ?? thoughtByQuote.get(quoteKey);
    let note = "";
    if (matchedReview) {
      note = matchedReview.note;
      matchedReview.used = true;
    }

    const resolvedUid =
      Number.isSafeInteger(chapterUid) && chapterUid >= 0
        ? chapterUid
        : matchedReview && Number.isSafeInteger(matchedReview.chapterUid) && matchedReview.chapterUid >= 0
          ? matchedReview.chapterUid
          : undefined;
    const resolvedIdx = chMeta?.chapterIdx ?? matchedReview?.chapterIdx;
    const resolvedLevel = chMeta?.level ?? matchedReview?.chapterLevel;
    const resolvedRangeStart = rangeStart ?? matchedReview?.rangeStart;
    const externalId = bookmarkId || matchedReview?.externalId || "";

    out.push({
      chapter: chapter || matchedReview?.chapter || "",
      ...(resolvedUid !== undefined ? { chapterUid: resolvedUid } : {}),
      ...(resolvedIdx !== undefined ? { chapterIdx: resolvedIdx } : {}),
      ...(resolvedLevel !== undefined ? { chapterLevel: resolvedLevel } : {}),
      ...(resolvedRangeStart !== undefined ? { rangeStart: resolvedRangeStart } : {}),
      ...(colorStyle !== undefined ? { colorStyle } : {}),
      ...(markStyle !== undefined ? { markStyle } : {}),
      entryKind: note ? "thought" : "highlight",
      ...(externalId ? { externalId } : {}),
      quote,
      note,
      createdAt,
    });
  }

  // Append any thoughts attached to quotes not present in bookmarklist.
  for (const rev of thoughts) {
    if (rev.used) continue;
    out.push({
      chapter: rev.chapter,
      ...(Number.isSafeInteger(rev.chapterUid) && rev.chapterUid >= 0 ? { chapterUid: rev.chapterUid } : {}),
      ...(rev.chapterIdx !== undefined ? { chapterIdx: rev.chapterIdx } : {}),
      ...(rev.chapterLevel !== undefined ? { chapterLevel: rev.chapterLevel } : {}),
      ...(rev.rangeStart !== undefined ? { rangeStart: rev.rangeStart } : {}),
      entryKind: "thought",
      ...(rev.externalId ? { externalId: rev.externalId } : {}),
      quote: rev.abstract,
      note: rev.note,
      createdAt: rev.createdAt,
    });
  }
  out.push(...standaloneReviews);

  return out;
}

async function fetchV2AllNotebooks(client: WeReadSessionClient): Promise<WeReadNotebookBook[]> {
  const all: WeReadNotebookBook[] = [];
  const seenCursors = new Set<number>();
  let lastSort: number | undefined;

  for (let pageIndex = 0; pageIndex < 100; pageIndex++) {
    const params: Record<string, unknown> = { count: 300 };
    if (lastSort !== undefined) params.lastSort = lastSort;
    const page = await client.callGateway("/user/notebooks", params);
    if (!page || !Array.isArray(page.books)) break;

    const parsed = parseWeReadNotebooksResponse(page);
    all.push(...parsed);

    if (Number(page.hasMore) !== 1 || page.books.length === 0) break;
    const rawLast = (page.books[page.books.length - 1] as Record<string, unknown> | undefined)?.sort;
    const nextCursor = rawLast === undefined || rawLast === null ? NaN : Number(rawLast);
    if (!Number.isFinite(nextCursor) || seenCursors.has(nextCursor)) break;
    seenCursors.add(nextCursor);
    lastSort = nextCursor;
  }

  return all;
}

async function fetchPaginatedV1Reviews(
  client: WeReadSessionClient,
  bookId: string,
): Promise<Record<string, unknown>> {
  const encodedId = encodeURIComponent(bookId);
  const collected = new Map<string, unknown>();
  const seenCursors = new Set<number>();
  let synckey = 0;
  let seq = 0;

  for (let pageIndex = 0; pageIndex < 100; pageIndex++) {
    seenCursors.add(synckey);
    const page = await client.fetchJson(
      `/web/review/list?bookId=${encodedId}&listType=11&mine=1&synckey=${synckey}`,
    );
    const list = Array.isArray(page.reviews) ? page.reviews : [];
    for (const item of list) {
      const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
      const inner = rec?.review && typeof rec.review === "object" ? (rec.review as Record<string, unknown>) : rec;
      const id = String(inner?.reviewId ?? rec?.reviewId ?? `idx_${seq++}`);
      collected.set(id, item);
    }

    if (Number(page.hasMore) !== 1 || list.length === 0) {
      return { ...page, reviews: [...collected.values()], hasMore: 0 };
    }
    const nextSynckey = page.synckey === undefined || page.synckey === null ? NaN : Number(page.synckey);
    if (!Number.isFinite(nextSynckey) || seenCursors.has(nextSynckey)) {
      return { ...page, reviews: [...collected.values()], hasMore: 0 };
    }
    synckey = nextSynckey;
  }

  return { reviews: [...collected.values()], hasMore: 0 };
}

async function fetchPaginatedV2Reviews(
  client: WeReadSessionClient,
  bookId: string,
): Promise<Record<string, unknown> | null> {
  const collected = new Map<string, unknown>();
  const seenCursors = new Set<number>();
  let synckey = 0;
  let seq = 0;

  for (let pageIndex = 0; pageIndex < 100; pageIndex++) {
    seenCursors.add(synckey);
    const page = await client.callGateway("/review/list/mine", { bookid: bookId, synckey });
    if (!page || !Array.isArray(page.reviews)) {
      return pageIndex === 0 ? null : { reviews: [...collected.values()], hasMore: 0 };
    }

    for (const item of page.reviews) {
      const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
      const inner = rec?.review && typeof rec.review === "object" ? (rec.review as Record<string, unknown>) : rec;
      const id = String(inner?.reviewId ?? rec?.reviewId ?? `v2_${seq++}`);
      collected.set(id, item);
    }

    if (Number(page.hasMore) !== 1 || page.reviews.length === 0) {
      return { ...page, reviews: [...collected.values()], hasMore: 0 };
    }
    const nextSynckey = page.synckey === undefined || page.synckey === null ? NaN : Number(page.synckey);
    if (!Number.isFinite(nextSynckey) || seenCursors.has(nextSynckey)) {
      return { ...page, reviews: [...collected.values()], hasMore: 0 };
    }
    synckey = nextSynckey;
  }

  return { reviews: [...collected.values()], hasMore: 0 };
}

async function fetchBookBookmarksAndReviews(
  client: WeReadSessionClient,
  book: WeReadNotebookBook,
): Promise<{
  bookmarksData: Record<string, unknown>;
  reviewsData: Record<string, unknown>;
  readInfo: ParsedWeReadReadInfo | null;
  warning?: string;
}> {
  const encodedId = encodeURIComponent(book.bookId);
  const article = isArticleBook(book);
  const expectedBookmarks = Math.max(book.bookmarkCount, book.noteCount);

  let bookmarksData: Record<string, unknown> | null = null;
  let bookmarkError: unknown = null;

  try {
    const v1Bm = await client.fetchJson(`/web/book/bookmarklist?bookId=${encodedId}`);
    if (Array.isArray(v1Bm.updated)) {
      bookmarksData = v1Bm;
    } else {
      bookmarkError = new WeReadApiError("微信读书划线接口返回格式异常（缺少 updated 列表）");
    }
  } catch (err) {
    bookmarkError = err;
  }

  const v1UpdatedCount = Array.isArray(bookmarksData?.updated) ? bookmarksData.updated.length : 0;
  if (!article && (!bookmarksData || (expectedBookmarks > 0 && v1UpdatedCount === 0))) {
    const v2Bm = await client.callGateway("/book/bookmarklist", { bookId: book.bookId });
    if (v2Bm && Array.isArray(v2Bm.updated)) {
      if (!bookmarksData || v2Bm.updated.length > v1UpdatedCount) {
        bookmarksData = v2Bm;
        bookmarkError = null;
      }
    }
  }

  if (!bookmarksData) {
    throw bookmarkError instanceof Error
      ? bookmarkError
      : new WeReadApiError(`拉取《${book.title}》划线失败`);
  }

  let reviewsData: Record<string, unknown> | null = null;
  let reviewError: unknown = null;

  try {
    reviewsData = await fetchPaginatedV1Reviews(client, book.bookId);
  } catch (err) {
    reviewError = err;
  }

  const v1ReviewCount = Array.isArray(reviewsData?.reviews) ? reviewsData.reviews.length : 0;
  if (!article && (!reviewsData || (book.reviewCount > 0 && v1ReviewCount === 0))) {
    const v2Rev = await fetchPaginatedV2Reviews(client, book.bookId);
    if (v2Rev && Array.isArray(v2Rev.reviews)) {
      if (!reviewsData || v2Rev.reviews.length > v1ReviewCount) {
        reviewsData = v2Rev;
        reviewError = null;
      }
    }
  }

  // Opportunistically pull reading status, progress %, reading time, and finished date.
  let readInfo: ParsedWeReadReadInfo | null = null;
  if (!article) {
    try {
      const rawInfo = await client.fetchJson(
        `/web/book/readinfo?bookId=${encodedId}&readingDetail=1&readingBookIndex=1&finishedDate=1`,
      );
      readInfo = parseWeReadReadInfoResponse(rawInfo);
    } catch {
      readInfo = null;
    }
  }

  if (!reviewsData) {
    if (reviewError instanceof WeReadAuthError) {
      throw reviewError;
    }
    const reason = reviewError instanceof Error ? reviewError.message : "想法接口请求失败";
    return {
      bookmarksData,
      reviewsData: { reviews: [] },
      readInfo,
      warning: `《${book.title}》的个人想法拉取失败（${reason}），已同步纯划线。`,
    };
  }

  return { bookmarksData, reviewsData, readInfo };
}

export interface ParsedWeReadShelfData {
  books: Array<Omit<WeReadShelfBookRecord, "syncedAt" | "localBookId" | "localHighlightCount">>;
  groups: Array<Omit<WeReadShelfGroupRecord, "updatedAt">>;
}

/**
 * Parse WeRead's `/web/shelf/sync` payload (all shelf books, custom folders in `archive`,
 * and reading progress/duration in `bookProgress`).
 */
export function parseWeReadShelfSyncResponse(data: Record<string, unknown>): ParsedWeReadShelfData {
  const rawArchives = Array.isArray(data.archive) ? data.archive : [];
  const groups: Array<Omit<WeReadShelfGroupRecord, "updatedAt">> = [];
  const bookToGroup = new Map<string, string>();

  rawArchives.forEach((entry, index) => {
    if (!entry || typeof entry !== "object") return;
    const rec = entry as Record<string, unknown>;
    const name = String(rec.name ?? "").trim();
    if (!name) return;
    const rawIds = Array.isArray(rec.bookIds) ? rec.bookIds : [];
    const bookIds = [...new Set(rawIds.map((v) => String(v ?? "").trim()).filter(Boolean))];
    groups.push({ name, bookIds, sortOrder: index });
    for (const id of bookIds) {
      if (!bookToGroup.has(id)) bookToGroup.set(id, name);
    }
  });

  const progressMap = new Map<string, { progress: number; readingTime: number; updateTime: number }>();
  const rawProgress = Array.isArray(data.bookProgress) ? data.bookProgress : [];
  for (const entry of rawProgress) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const bookId = String(rec.bookId ?? "").trim();
    if (!bookId) continue;
    const rawProg = Number(rec.progress ?? 0);
    const progress = Number.isFinite(rawProg) ? Math.max(0, Math.min(100, Math.round(rawProg))) : 0;
    const rawTime = Number(rec.readingTime ?? rec.readTime ?? 0);
    const readingTime = Number.isFinite(rawTime) ? Math.max(0, Math.round(rawTime)) : 0;
    const updateTime = Number.isFinite(Number(rec.updateTime)) ? Math.max(0, Math.round(Number(rec.updateTime))) : 0;
    progressMap.set(bookId, { progress, readingTime, updateTime });
  }

  const rawBooks = Array.isArray(data.books)
    ? data.books
    : Array.isArray(data.updated_book)
      ? data.updated_book
      : [];
  const byBookId = new Map<string, Omit<WeReadShelfBookRecord, "syncedAt" | "localBookId" | "localHighlightCount">>();

  for (const entry of rawBooks) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const nested = item.book && typeof item.book === "object" ? (item.book as Record<string, unknown>) : item;
    const bookId = String(item.bookId ?? nested.bookId ?? "").trim();
    const title = String(nested.title ?? item.title ?? "").trim();
    if (!bookId || !title) continue;

    const rawCover = String(nested.cover ?? item.cover ?? "").trim().replace(/^http:\/\//i, "https://");
    const coverUrl = /^https:\/\//i.test(rawCover) ? rawCover : "";
    const publishMatch = /^(\d{4})/.exec(String(nested.publishTime ?? item.publishTime ?? ""));
    const category = extractBookCategory(nested) || extractBookCategory(item);
    const progEntry = progressMap.get(bookId);

    const directProgress = Number(item.progress ?? nested.progress ?? 0);
    const readingProgress = Math.max(
      Number.isFinite(directProgress) ? Math.max(0, Math.min(100, Math.round(directProgress))) : 0,
      progEntry?.progress ?? 0,
    );
    const directReadTime = Number(item.readTime ?? item.readingTime ?? nested.readTime ?? 0);
    const readingTimeSec = Math.max(
      Number.isFinite(directReadTime) ? Math.max(0, Math.round(directReadTime)) : 0,
      progEntry?.readingTime ?? 0,
    );

    const finishFlag =
      Number(item.finishReading ?? item.finish ?? nested.finishReading ?? 0) === 1 ||
      Number(item.markedStatus ?? nested.markedStatus ?? 0) === 4;
    const finishedEpoch = Number(item.finishedDate ?? nested.finishedDate ?? 0);
    const finishedAt =
      Number.isFinite(finishedEpoch) && finishedEpoch > 0
        ? new Date(finishedEpoch * 1000).toISOString().slice(0, 10)
        : "";

    let readingStatus: ReadingStatus = "unread";
    if (finishFlag || readingProgress >= 100 || finishedAt) {
      readingStatus = "finished";
    } else if (readingProgress > 0 || readingTimeSec > 0 || Number(item.markedStatus ?? 0) === 1) {
      readingStatus = "reading";
    }

    const updateTime = Math.max(
      Number.isFinite(Number(item.readUpdateTime)) ? Math.round(Number(item.readUpdateTime)) : 0,
      Number.isFinite(Number(item.updateTime)) ? Math.round(Number(item.updateTime)) : 0,
      progEntry?.updateTime ?? 0,
    );
    const bookType = Number.isFinite(Number(nested.type ?? item.type ?? 0))
      ? Math.round(Number(nested.type ?? item.type ?? 0))
      : 0;

    const parsed: Omit<WeReadShelfBookRecord, "syncedAt" | "localBookId" | "localHighlightCount"> = {
      bookId,
      title,
      author: String(nested.author ?? item.author ?? "").trim(),
      coverUrl,
      category,
      shelfGroup: bookToGroup.get(bookId) ?? "",
      intro: String(nested.intro ?? item.intro ?? "").trim().slice(0, 600),
      publisher: String(nested.publisher ?? item.publisher ?? "").trim(),
      isbn: String(nested.isbn ?? item.isbn ?? "").trim(),
      publishedYear: publishMatch?.[1] ?? "",
      readingStatus,
      readingProgress: readingStatus === "finished" && readingProgress === 0 ? 100 : readingProgress,
      readingTimeSec,
      finishedAt,
      updateTime,
      bookType,
      format: String(nested.format ?? item.format ?? "").trim(),
    };

    const prev = byBookId.get(bookId);
    if (!prev || parsed.updateTime >= prev.updateTime) {
      byBookId.set(bookId, parsed);
    }
  }

  // Keep only groups that have at least one valid book on the shelf.
  const validIds = new Set(byBookId.keys());
  const filteredGroups = groups
    .map((g) => ({
      ...g,
      bookIds: g.bookIds.filter((id) => validIds.has(id)),
    }))
    .filter((g) => g.bookIds.length > 0);

  const books = [...byBookId.values()].sort((a, b) => b.updateTime - a.updateTime || a.title.localeCompare(b.title));
  return { books, groups: filteredGroups };
}

export async function syncWeReadShelfIntoDatabase(
  db: KnowledgeDatabase,
  cookies: NormalizedCookie[],
  options?: WeReadSyncOptions,
): Promise<WeReadShelfSnapshot> {
  const client = new WeReadSessionClient(cookies);
  try {
    const data = await client.fetchJson("/web/shelf/sync");
    const parsed = parseWeReadShelfSyncResponse(data);
    return db.saveWeReadShelfSnapshot(parsed);
  } finally {
    const refreshed = client.jar.getRefreshedCookies();
    if (refreshed.length > 0 && options?.onCookiesRefreshed) {
      await Promise.resolve(options.onCookiesRefreshed(refreshed)).catch(() => undefined);
    }
  }
}

export async function listWeReadNotebooks(
  cookies: NormalizedCookie[],
  options?: WeReadSyncOptions,
): Promise<WeReadNotebookBook[]> {
  const client = new WeReadSessionClient(cookies);
  try {
    let v1Books: WeReadNotebookBook[] = [];
    let v1Error: unknown = null;

    try {
      const data = await client.fetchJson("/api/user/notebook");
      v1Books = parseWeReadNotebooksResponse(data);
    } catch (err) {
      v1Error = err;
    }

    // Opportunistically fetch full paginated notebooks via WeRead's V2 gateway so accounts with
    // large shelves aren't truncated by V1 limits, then merge with V1 (which also covers 公众号).
    let v2Books: WeReadNotebookBook[] = [];
    try {
      v2Books = await fetchV2AllNotebooks(client);
    } catch {
      v2Books = [];
    }

    if (v1Error && v2Books.length === 0) {
      throw v1Error;
    }

    return mergeNotebookLists(v1Books, v2Books);
  } finally {
    const refreshed = client.jar.getRefreshedCookies();
    if (refreshed.length > 0 && options?.onCookiesRefreshed) {
      await Promise.resolve(options.onCookiesRefreshed(refreshed)).catch(() => undefined);
    }
  }
}

type CacheCover = (url: string) => Promise<string | null>;

async function usableCover(url: string, cacheCover?: CacheCover): Promise<string> {
  if (!url || !cacheCover) return url;
  try {
    return (await cacheCover(url)) ? url : "";
  } catch {
    return "";
  }
}

export async function syncWeReadBooksIntoDatabase(
  db: KnowledgeDatabase,
  cookies: NormalizedCookie[],
  books: WeReadNotebookBook[],
  cacheCover?: CacheCover,
  options?: WeReadSyncOptions,
): Promise<WeReadSyncOutcome> {
  const client = new WeReadSessionClient(cookies);
  const details: WeReadSyncBookResult[] = [];
  const failedBooks: Array<{ bookId: string; title: string; reason: string }> = [];
  const warnings: string[] = [];
  const newHighlights: WeReadSyncNewHighlight[] = [];
  let totalImported = 0;
  let totalUpdated = 0;
  let totalDedup = 0;
  let completedBooks = 0;

  try {
    options?.onProgress?.({
      phase: "fetching",
      completed: 0,
      total: books.length,
      currentTitle: books[0]?.title ?? "",
    });
    // Process in gentle batches of 3 to stay fast on large libraries without triggering rate limits.
    const batchSize = books.length > 1 ? 3 : 1;
    for (let i = 0; i < books.length; i += batchSize) {
      const batch = books.slice(i, i + batchSize);
      const fetchedBatch = await Promise.all(
        batch.map(async (book) => {
          try {
            const [fetched, incomingCover] = await Promise.all([
              fetchBookBookmarksAndReviews(client, book),
              usableCover(book.coverUrl, cacheCover),
            ]);
            return { ok: true as const, book, fetched, incomingCover };
          } catch (error) {
            return { ok: false as const, book, error };
          }
        }),
      );

      for (const item of fetchedBatch) {
        if (!item.ok) {
          if (item.error instanceof WeReadAuthError) {
            throw item.error;
          }
          const reason = item.error instanceof Error ? item.error.message : "同步失败";
          failedBooks.push({ bookId: item.book.bookId, title: item.book.title, reason });
          warnings.push(`《${item.book.title}》同步失败：${reason}`);
          completedBooks++;
          options?.onProgress?.({
            phase: "fetching",
            completed: completedBooks,
            total: books.length,
            currentTitle: item.book.title,
          });
          continue;
        }

        const { book, fetched, incomingCover } = item;
        const entries = mergeWeReadBookmarksAndReviews(fetched.bookmarksData, fetched.reviewsData);
        const expectedTotal = Math.max(book.bookmarkCount, book.noteCount) + Math.max(0, book.reviewCount);
        let bookWarning = fetched.warning;
        if (expectedTotal > 0 && entries.length === 0) {
          bookWarning = `《${book.title}》在微信读书显示有 ${expectedTotal} 条划线/想法，但接口未返回内容，建议刷新微信读书页面后重试。`;
        }
        if (bookWarning) warnings.push(bookWarning);

        const syncedAt = new Date().toISOString();
        const remoteBookmarks = Math.max(book.bookmarkCount, book.noteCount);
        const remoteReviews = Math.max(0, book.reviewCount);

        let previousCover = "";
        const detail = db.transaction(() => {
          const localBook = db.findOrCreateBook({
            title: book.title,
            author: book.author,
            isbn: book.isbn,
            publisher: book.publisher,
            publishedYear: book.publishedYear,
            description: book.intro,
            coverUrl: incomingCover,
            category: book.category,
            ...(fetched.readInfo
              ? {
                  readingStatus: fetched.readInfo.readingStatus,
                  readingProgress: fetched.readInfo.readingProgress,
                  readingTimeSec: fetched.readInfo.readingTimeSec,
                  finishedAt: fetched.readInfo.finishedAt,
                }
              : {}),
            wereadSyncSortTime: book.sortTime,
            wereadSyncBookmarkCount: remoteBookmarks,
            wereadSyncReviewCount: remoteReviews,
            lastSyncedAt: syncedAt,
            source: "weread",
            sourceLocator: `https://weread.qq.com/web/reader/${book.bookId}`,
          });
          previousCover = localBook.coverUrl;

          // Enrich missing metadata & persist fresh sync snapshot + reading progress.
          db.updateBook(localBook.id, {
            coverUrl: localBook.coverUrl || incomingCover,
            publisher: localBook.publisher || book.publisher,
            description: localBook.description || book.intro,
            isbn: localBook.isbn || book.isbn,
            publishedYear: localBook.publishedYear || book.publishedYear,
            category: book.category || localBook.category || "",
            ...(fetched.readInfo
              ? {
                  readingStatus: fetched.readInfo.readingStatus || localBook.readingStatus || "",
                  readingProgress: Math.max(fetched.readInfo.readingProgress, localBook.readingProgress ?? 0),
                  readingTimeSec: Math.max(fetched.readInfo.readingTimeSec, localBook.readingTimeSec ?? 0),
                  finishedAt: fetched.readInfo.finishedAt || localBook.finishedAt || "",
                }
              : {}),
            wereadSyncSortTime: Math.max(book.sortTime, localBook.wereadSyncSortTime ?? 0),
            wereadSyncBookmarkCount: remoteBookmarks,
            wereadSyncReviewCount: remoteReviews,
            lastSyncedAt: syncedAt,
          });

          let importedCount = 0;
          let updatedCount = 0;
          let deduplicatedCount = 0;
          for (const entry of entries) {
            const added = db.upsertHighlightWithNoteUpgrade({
              bookId: localBook.id,
              chapter: entry.chapter,
              quote: entry.quote,
              note: entry.note,
              source: "weread",
              createdAt: entry.createdAt,
              ...(entry.chapterUid !== undefined ? { wereadChapterUid: entry.chapterUid } : {}),
              ...(entry.chapterIdx !== undefined ? { chapterIdx: entry.chapterIdx } : {}),
              ...(entry.chapterLevel !== undefined ? { chapterLevel: entry.chapterLevel } : {}),
              ...(entry.rangeStart !== undefined ? { rangeStart: entry.rangeStart } : {}),
              ...(entry.colorStyle !== undefined ? { colorStyle: entry.colorStyle } : {}),
              ...(entry.markStyle !== undefined ? { markStyle: entry.markStyle } : {}),
              entryKind: entry.entryKind,
              ...(entry.externalId ? { externalId: entry.externalId } : {}),
            });
            if (added.deduplicated) deduplicatedCount++;
            else if (added.updated) updatedCount++;
            else {
              importedCount++;
              newHighlights.push({
                highlightId: added.record.id,
                bookId: localBook.id,
                bookTitle: localBook.title,
                author: localBook.author,
                chapter: added.record.chapter,
                quote: added.record.quote,
                note: added.record.note,
              });
            }
          }

          return {
            bookId: book.bookId,
            localBookId: localBook.id,
            title: book.title,
            importedCount,
            deduplicatedCount,
            updatedCount,
            fetchedCount: entries.length,
            ...(bookWarning ? { warning: bookWarning } : {}),
          };
        });

        if (cacheCover && incomingCover && previousCover && previousCover !== incomingCover) {
          const oldStillUsable = await usableCover(previousCover, cacheCover);
          // A metadata selection in the meantime takes precedence over the shelf refresh.
          if (!oldStillUsable && db.getBook(detail.localBookId)?.coverUrl === previousCover) {
            db.updateBook(detail.localBookId, { coverUrl: incomingCover });
          }
        }
        details.push(detail);
        totalImported += detail.importedCount;
        totalUpdated += detail.updatedCount ?? 0;
        totalDedup += detail.deduplicatedCount;
        completedBooks++;
        options?.onProgress?.({
          phase: "fetching",
          completed: completedBooks,
          total: books.length,
          currentTitle: book.title,
        });
      }
    }

    if (details.length === 0 && failedBooks.length > 0) {
      throw new Error(failedBooks[0]!.reason);
    }

    return {
      booksSynced: details.length,
      importedCount: totalImported,
      deduplicatedCount: totalDedup,
      ...(totalUpdated > 0 ? { updatedCount: totalUpdated } : {}),
      ...(failedBooks.length > 0 ? { failedBooks } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
      ...(newHighlights.length > 0 ? { newHighlights } : {}),
      details,
    };
  } finally {
    const refreshed = client.jar.getRefreshedCookies();
    if (refreshed.length > 0 && options?.onCookiesRefreshed) {
      await Promise.resolve(options.onCookiesRefreshed(refreshed)).catch(() => undefined);
    }
  }
}
