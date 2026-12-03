import crypto from "node:crypto";

function transformWeReadId(id: string): [string, string[]] {
  if (/^\d+$/.test(id)) {
    const chunks: string[] = [];
    for (let i = 0; i < id.length; i += 9) {
      chunks.push(parseInt(id.slice(i, Math.min(i + 9, id.length)), 10).toString(16));
    }
    return ["3", chunks];
  }
  let hex = "";
  for (let i = 0; i < id.length; i++) {
    hex += id.charCodeAt(i).toString(16);
  }
  return ["4", [hex]];
}

/**
 * Encode a raw WeRead numeric or string ID (`bookId` or `chapterUid`) into the
 * obfuscated reader path segment used by `https://weread.qq.com/web/reader/...`.
 */
export function encodeWeReadId(rawId: string): string {
  const id = String(rawId ?? "").trim();
  if (!id) return "";
  const md5 = crypto.createHash("md5").update(id).digest("hex");
  const [prefix, chunks] = transformWeReadId(id);
  let out = md5.slice(0, 3) + prefix + "2" + md5.slice(md5.length - 2);

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    out += chunk.length.toString(16).padStart(2, "0") + chunk;
    if (i < chunks.length - 1) out += "g";
  }

  if (out.length < 20) {
    out += md5.slice(0, 20 - out.length);
  }

  out += crypto.createHash("md5").update(out).digest("hex").slice(0, 3);
  return out;
}

/**
 * Detect whether a reader path segment is already an encoded WeRead reader hash
 * (rather than a raw numeric `bookId` or `CB_`/`MP_WXS_` prefix ID).
 */
export function looksLikeEncodedWeReadBookId(segment: string): boolean {
  const clean = segment.trim();
  if (!clean || /^\d+$/.test(clean) || /^(CB_|MP_)/i.test(clean)) return false;
  return /^[0-9a-f]{3}[34]2[0-9a-f]{2}[0-9a-fg]{13,}$/i.test(clean);
}

/**
 * Extract the WeRead book ID (or encoded reader hash) from `books.source_locator`.
 */
export function extractWeReadBookId(sourceLocator = ""): string | null {
  const trimmed = sourceLocator.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (!/(^|\.)weread\.qq\.com$/i.test(url.hostname)) return null;
    const match = /^\/web\/reader\/([\w-]+)\/?$/i.exec(url.pathname);
    if (!match?.[1]) return null;
    const seg = match[1];
    // Strip an appended encoded chapter segment (`<bookHash>k<chapterHash>`).
    if (looksLikeEncodedWeReadBookId(seg.split("k")[0] ?? "")) {
      return seg.split("k")[0] ?? null;
    }
    return seg;
  } catch {
    return null;
  }
}

export function resolveWeReadEncodedBookId(bookIdOrHash: string): string {
  const clean = bookIdOrHash.trim();
  if (!clean) return "";
  return looksLikeEncodedWeReadBookId(clean) ? clean : encodeWeReadId(clean);
}

export function buildWeReadBookReaderUrl(bookIdOrHash: string): string {
  const encoded = resolveWeReadEncodedBookId(bookIdOrHash);
  if (!encoded) return "https://weread.qq.com/";
  return `https://weread.qq.com/web/reader/${encoded}`;
}

export function buildWeReadChapterReaderUrl(bookIdOrHash: string, chapterUid: number): string {
  const encodedBook = resolveWeReadEncodedBookId(bookIdOrHash);
  if (!encodedBook) return "https://weread.qq.com/";
  if (!Number.isSafeInteger(chapterUid) || chapterUid < 0) {
    return `https://weread.qq.com/web/reader/${encodedBook}`;
  }
  return `https://weread.qq.com/web/reader/${encodedBook}k${encodeWeReadId(String(chapterUid))}`;
}

export interface WeReadLocatePayload {
  quote: string;
  note?: string;
  chapter?: string;
}

/**
 * Build a self-cancelling in-page script executed inside the right-hand WeRead
 * `WebContentsView` to jump directly to a specific highlight or thought.
 *
 * Strategy:
 * 1. Open WeRead's native Note Panel (`.readerControls_item.wr_note`) and click
 *    the matching highlight/thought cell — WeRead natively navigates to the exact
 *    chapter, page, and highlight position (works on both HTML and Canvas books!).
 * 2. Close the note panel overlay cleanly so the passage is unobstructed, and
 *    center/pulse the matched DOM text when available.
 * 3. Fallback: match chapter in TOC (`.readerControls_item.catalog`) + `window.find`.
 */
export function buildWeReadHighlightLocateScript(input: WeReadLocatePayload): string {
  const payload = JSON.stringify({
    quote: (input.quote ?? "").trim(),
    note: (input.note ?? "").trim(),
    chapter: (input.chapter ?? "").trim(),
  });

  return `(async () => {
    const target = ${payload};
    const token = Symbol('diandian-weread-locate');
    window.__diandianWeReadLocateToken = token;
    const active = () => window.__diandianWeReadLocateToken === token;
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const normalize = (text) =>
      String(text || '')
        .replace(/[\\u200b\\u200c\\u200d\\ufeff]/g, '')
        .replace(/[\\u201c\\u201d\\u2018\\u2019「」『』]/g, '"')
        .replace(/[～~]/g, '~')
        .replace(/\\s+/g, '')
        .toLowerCase();

    const quoteNorm = normalize(target.quote);
    const noteNorm = normalize(target.note);
    const chapterNorm = target.chapter && target.chapter !== '书评与想法' ? normalize(target.chapter) : '';

    const isDisplayed = (el) => {
      if (!(el instanceof Element)) return false;
      for (let node = el; node instanceof Element; node = node.parentElement) {
        const s = getComputedStyle(node);
        if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    const notePanelVisible = () =>
      Array.from(document.querySelectorAll('.readerNotePanel, .wr_reader_note_panel, .wr_reader_note_panel_item_cell_wrapper'))
        .some((el) => isDisplayed(el));

    const closeNotePanelIfOpen = async () => {
      if (!notePanelVisible()) return;
      const mask = Array.from(document.querySelectorAll('.wr_mask')).find((el) => isDisplayed(el));
      const closer = mask || document.querySelector('.readerControls_item.wr_note');
      if (closer instanceof HTMLElement) {
        closer.click();
        for (let i = 0; i < 8; i++) {
          await sleep(80);
          if (!active() || !notePanelVisible()) break;
        }
      }
    };

    const scrollToDomSnippet = () => {
      const rawSnippet = target.quote.length >= 4 ? target.quote.slice(0, 28) : '';
      if (!rawSnippet) return false;
      const needle = normalize(rawSnippet);
      if (needle.length < 4) return false;

      const root = document.querySelector('.readerChapterContent, .renderTargetContainer');
      if (root) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const el = node.parentElement;
          if (!el || el.closest('.readerNotePanel, .wr_reader_note_panel, .preRenderContainer')) continue;
          if (normalize(node.textContent).includes(needle)) {
            try {
              el.scrollIntoView({ block: 'center', behavior: 'smooth' });
              const prevBg = el.style.backgroundColor;
              const prevTransition = el.style.transition;
              el.style.transition = 'background-color 0.35s ease';
              el.style.backgroundColor = 'rgba(245, 158, 11, 0.28)';
              setTimeout(() => {
                el.style.backgroundColor = prevBg;
                el.style.transition = prevTransition;
              }, 2200);
              return true;
            } catch (_) {}
          }
        }
      }
      if (typeof window.find === 'function') {
        try {
          window.getSelection()?.removeAllRanges();
          if (window.find(rawSnippet, false, false, true)) return true;
        } catch (_) {}
      }
      return false;
    };

    try {
      // Wait for WeRead web reader shell to mount (SPA hydration).
      for (let i = 0; i < 60; i++) {
        if (!active()) return { mode: 'cancelled' };
        if (document.querySelector('.readerControls_item.wr_note, .readerChapterContent, .renderTargetContainer')) break;
        await sleep(250);
      }
      if (!active()) return { mode: 'cancelled' };

      // 1. Try native WeRead Note Panel jump (works on both HTML and Canvas books).
      const hasSearchKey = quoteNorm.length >= 2 || noteNorm.length >= 4;
      if (hasSearchKey) {
        if (!notePanelVisible()) {
          const noteBtn = document.querySelector('.readerControls_item.wr_note');
          if (noteBtn instanceof HTMLElement) {
            noteBtn.click();
            for (let i = 0; i < 45; i++) {
              if (!active()) return { mode: 'cancelled' };
              if (document.querySelector('.wr_reader_note_panel_item_cell_wrapper')) break;
              await sleep(120);
            }
            // Allow list render to settle.
            await sleep(180);
          }
        }
        if (!active()) return { mode: 'cancelled' };

        const items = Array.from(document.querySelectorAll('.wr_reader_note_panel_item_cell_wrapper'));
        if (items.length > 0) {
          const getChapterForItem = (el) => {
            const section = el.closest('.sectionListItem, .wr_reader_note_panel_chapter_wrapper') || el.parentElement;
            const heading = section?.querySelector('.wr_reader_note_panel_chapter_title, .sectionListItem_title');
            return normalize(heading?.textContent || '');
          };

          const scoreItem = (el) => {
            const fullText = normalize(el.textContent);
            const quoteEl = el.querySelector('.wr_reader_note_panel_item_cell_content_text, .abstract');
            const quoteText = normalize(quoteEl ? quoteEl.textContent : el.textContent);
            let score = 0;

            if (quoteNorm.length >= 4) {
              if (quoteText === quoteNorm) score += 100;
              else if (quoteText.includes(quoteNorm) || fullText.includes(quoteNorm)) score += 85;
              else if (quoteNorm.length >= 12) {
                const head = quoteNorm.slice(0, 24);
                const tail = quoteNorm.slice(-18);
                if (quoteText.includes(head) || fullText.includes(head)) score += 65;
                else if (quoteText.includes(tail) || fullText.includes(tail)) score += 45;
              }
            }

            if (noteNorm.length >= 4) {
              if (fullText.includes(noteNorm)) score += 80;
              else if (noteNorm.length >= 12 && fullText.includes(noteNorm.slice(0, 20))) score += 55;
            }

            // For super-short quotes (e.g. 1-2 chars like '～' or '自戕') without long notes.
            if (score === 0 && quoteNorm.length >= 1 && quoteNorm.length < 4 && quoteText === quoteNorm) {
              score += 50;
            }

            if (score > 0 && chapterNorm) {
              const itemChapter = getChapterForItem(el);
              if (itemChapter && (itemChapter.includes(chapterNorm) || chapterNorm.includes(itemChapter))) {
                score += 15;
              }
            }
            return score;
          };

          let bestEl = null;
          let bestScore = 0;
          for (const el of items) {
            const s = scoreItem(el);
            if (s > bestScore) {
              bestScore = s;
              bestEl = el;
            }
          }

          if (bestEl instanceof HTMLElement && bestScore >= 45) {
            try { bestEl.scrollIntoView({ block: 'center', behavior: 'auto' }); } catch (_) {}
            await sleep(80);
            if (!active()) return { mode: 'cancelled' };
            const clickable = bestEl.querySelector('.wr_reader_note_panel_item_cell_content_text') || bestEl;
            if (clickable instanceof HTMLElement) clickable.click();
            await sleep(450);
            if (!active()) return { mode: 'cancelled' };
            await closeNotePanelIfOpen();
            await sleep(250);
            if (!active()) return { mode: 'cancelled' };
            scrollToDomSnippet();
            return { mode: 'note-panel' };
          }
        }
        await closeNotePanelIfOpen();
      }

      if (!active()) return { mode: 'cancelled' };

      // 2. Fallback: open WeRead TOC and jump to matching chapter title.
      if (chapterNorm.length >= 2) {
        const catalogBtn = document.querySelector('.readerControls_item.catalog');
        if (catalogBtn instanceof HTMLElement) {
          catalogBtn.click();
          for (let i = 0; i < 30; i++) {
            if (!active()) return { mode: 'cancelled' };
            if (document.querySelector('.readerCatalog_list_item, .chapterItem')) break;
            await sleep(100);
          }
          const entries = Array.from(document.querySelectorAll('.readerCatalog_list_item, .chapterItem'));
          const hit = entries.find((el) => {
            const t = normalize(el.textContent);
            return t && (t === chapterNorm || t.includes(chapterNorm) || chapterNorm.includes(t));
          });
          if (hit instanceof HTMLElement) {
            hit.click();
            await sleep(500);
            if (!active()) return { mode: 'cancelled' };
            scrollToDomSnippet();
            return { mode: 'toc-chapter' };
          }
          const mask = Array.from(document.querySelectorAll('.wr_mask')).find((el) => isDisplayed(el));
          if (mask instanceof HTMLElement) mask.click();
        }
      }

      if (scrollToDomSnippet()) return { mode: 'find' };
      return { mode: 'book-only' };
    } catch (_) {
      return active() ? { mode: 'book-only' } : { mode: 'cancelled' };
    }
  })()`;
}
