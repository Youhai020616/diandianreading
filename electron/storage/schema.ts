/** Tables, additive column migrations and the highlight search index. */
import type { SqlContext } from "./sqlite";

export function applySchema(ctx: SqlContext): void {
  ctx.db.exec(`
    CREATE TABLE IF NOT EXISTS app_kv (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS books (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      isbn TEXT NOT NULL DEFAULT '',
      publisher TEXT NOT NULL DEFAULT '',
      published_year TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      cover_url TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual',
      source_locator TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS book_identity (
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (book_id, kind, value)
    );
    CREATE INDEX IF NOT EXISTS idx_book_identity_lookup ON book_identity(kind, value);

    CREATE TABLE IF NOT EXISTS highlights (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      chapter TEXT NOT NULL DEFAULT '',
      quote TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual',
      fingerprint TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_highlights_book ON highlights(book_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS reader_documents (
      id TEXT PRIMARY KEY,
      file_path TEXT NOT NULL,
      byte_length INTEGER NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      book_id TEXT REFERENCES books(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS reader_file_revisions (
      content_hash TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES reader_documents(id) ON DELETE CASCADE,
      byte_length INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reader_revisions_document ON reader_file_revisions(document_id, byte_length);

    CREATE TABLE IF NOT EXISTS reader_translation_cache (
      cache_key TEXT PRIMARY KEY,
      translation TEXT NOT NULL,
      used_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reader_translation_used ON reader_translation_cache(used_at);

    CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY,
      book_id TEXT REFERENCES books(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'review',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_drafts_updated ON drafts(updated_at DESC);

    CREATE TABLE IF NOT EXISTS draft_revisions (
      id TEXT PRIMARY KEY,
      draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
      revision_no INTEGER NOT NULL,
      author_kind TEXT NOT NULL CHECK (author_kind IN ('ai', 'human')),
      content TEXT NOT NULL,
      source_highlight_ids_json TEXT NOT NULL DEFAULT '[]',
      prompt_summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(draft_id, revision_no)
    );

    CREATE TABLE IF NOT EXISTS obsidian_export_map (
      stable_id TEXT NOT NULL,
      vault_path TEXT NOT NULL,
      relative_path TEXT NOT NULL,
      last_exported_sha256 TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (stable_id, vault_path)
    );

    CREATE TABLE IF NOT EXISTS notebooks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '✦',
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notebook_items (
      id TEXT PRIMARY KEY,
      notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
      item_kind TEXT NOT NULL CHECK (item_kind IN ('book', 'draft', 'web')),
      item_ref TEXT NOT NULL,
      title TEXT NOT NULL,
      meta TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(notebook_id, item_kind, item_ref)
    );
    CREATE INDEX IF NOT EXISTS idx_notebook_items_nb ON notebook_items(notebook_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS weread_shelf_books (
      book_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      cover_url TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT '',
      shelf_group TEXT NOT NULL DEFAULT '',
      intro TEXT NOT NULL DEFAULT '',
      publisher TEXT NOT NULL DEFAULT '',
      isbn TEXT NOT NULL DEFAULT '',
      published_year TEXT NOT NULL DEFAULT '',
      reading_status TEXT NOT NULL DEFAULT '',
      reading_progress INTEGER NOT NULL DEFAULT 0,
      reading_time_sec INTEGER NOT NULL DEFAULT 0,
      finished_at TEXT NOT NULL DEFAULT '',
      update_time INTEGER NOT NULL DEFAULT 0,
      book_type INTEGER NOT NULL DEFAULT 0,
      format TEXT NOT NULL DEFAULT '',
      synced_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_weread_shelf_group ON weread_shelf_books(shelf_group, update_time DESC);

    CREATE TABLE IF NOT EXISTS weread_shelf_groups (
      name TEXT PRIMARY KEY,
      book_ids_json TEXT NOT NULL DEFAULT '[]',
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      harness_session_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chat_sessions_updated ON chat_sessions(updated_at DESC);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
      text TEXT NOT NULL,
      reasoning TEXT NOT NULL DEFAULT '',
      contexts_json TEXT NOT NULL DEFAULT '[]',
      tools_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, seq ASC);

    -- Isolated 3D Study Room Living Companion Agent & Generative Arcade tables
    -- Completely separate from chat_sessions / chat_messages (outside reading AI)
    CREATE TABLE IF NOT EXISTS companion_messages (
      id TEXT PRIMARY KEY,
      avatar_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      actions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_companion_messages_avatar ON companion_messages(avatar_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS companion_memories (
      id TEXT PRIMARY KEY,
      avatar_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('preference', 'shared_moment', 'game_rivalry', 'note')),
      fact TEXT NOT NULL,
      salience INTEGER NOT NULL DEFAULT 5,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_companion_memories_avatar ON companion_memories(avatar_id, salience DESC, updated_at DESC);

    CREATE TABLE IF NOT EXISTS companion_arcade_apps (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL CHECK (category IN ('game', 'scene', 'tool')),
      mount_target TEXT NOT NULL DEFAULT 'monitor' CHECK (mount_target IN ('monitor', 'tabletop')),
      html_code TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      created_by_avatar TEXT NOT NULL,
      play_count INTEGER NOT NULL DEFAULT 0,
      pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_companion_arcade_updated ON companion_arcade_apps(pinned DESC, updated_at DESC);

    CREATE TABLE IF NOT EXISTS companion_game_stats (
      game_type TEXT NOT NULL CHECK (game_type IN ('gomoku', 'xiangqi', 'chess')),
      avatar_id TEXT NOT NULL,
      user_wins INTEGER NOT NULL DEFAULT 0,
      companion_wins INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0,
      last_played_at TEXT NOT NULL,
      PRIMARY KEY (game_type, avatar_id)
    );
  `);

  ctx.transaction(() => {
    const bookColumns = ctx.db.prepare("PRAGMA table_info(books)").all();
    const addBookColumn = (name: string, ddl: string) => {
      if (!bookColumns.some((column) => column.name === name)) {
        ctx.db.exec(`ALTER TABLE books ADD COLUMN ${name} ${ddl}`);
      }
    };
    addBookColumn("category", "TEXT NOT NULL DEFAULT ''");
    addBookColumn("shelf_group", "TEXT NOT NULL DEFAULT ''");
    addBookColumn("reading_status", "TEXT NOT NULL DEFAULT ''");
    addBookColumn("reading_progress", "INTEGER NOT NULL DEFAULT 0");
    addBookColumn("reading_time_sec", "INTEGER NOT NULL DEFAULT 0");
    addBookColumn("finished_at", "TEXT NOT NULL DEFAULT ''");
    addBookColumn("weread_sync_sort_time", "INTEGER NOT NULL DEFAULT 0");
    addBookColumn("weread_sync_bookmark_count", "INTEGER NOT NULL DEFAULT 0");
    addBookColumn("weread_sync_review_count", "INTEGER NOT NULL DEFAULT 0");
    addBookColumn("last_synced_at", "TEXT NOT NULL DEFAULT ''");

    const columns = ctx.db.prepare("PRAGMA table_info(highlights)").all();
    if (!columns.some(column => column.name === "reader_document_id")) {
      ctx.db.exec("ALTER TABLE highlights ADD COLUMN reader_document_id TEXT REFERENCES reader_documents(id)");
      ctx.db.exec("ALTER TABLE highlights ADD COLUMN reader_cfi TEXT");
    }
    if (!columns.some(column => column.name === "reader_highlighted")) {
      ctx.db.exec("ALTER TABLE highlights ADD COLUMN reader_highlighted INTEGER NOT NULL DEFAULT 1 CHECK (reader_highlighted IN (0, 1))");
    }
    if (!columns.some(column => column.name === "reader_color")) {
      ctx.db.exec("ALTER TABLE highlights ADD COLUMN reader_color TEXT");
    }
    if (!columns.some(column => column.name === "weread_chapter_uid")) {
      ctx.db.exec("ALTER TABLE highlights ADD COLUMN weread_chapter_uid INTEGER");
    }
    const addHighlightColumn = (name: string, ddl: string) => {
      if (!columns.some((column) => column.name === name)) {
        ctx.db.exec(`ALTER TABLE highlights ADD COLUMN ${name} ${ddl}`);
      }
    };
    addHighlightColumn("chapter_idx", "INTEGER");
    addHighlightColumn("chapter_level", "INTEGER");
    addHighlightColumn("range_start", "INTEGER");
    addHighlightColumn("color_style", "INTEGER");
    addHighlightColumn("mark_style", "INTEGER");
    addHighlightColumn("entry_kind", "TEXT NOT NULL DEFAULT 'highlight'");
    addHighlightColumn("external_id", "TEXT NOT NULL DEFAULT ''");

    const obsidianColumns = ctx.db.prepare("PRAGMA table_info(obsidian_export_map)").all();
    if (!obsidianColumns.some((column) => column.name === "last_exported_block_sha256")) {
      ctx.db.exec("ALTER TABLE obsidian_export_map ADD COLUMN last_exported_block_sha256 TEXT NOT NULL DEFAULT ''");
    }

    const sessionColumns = ctx.db.prepare("PRAGMA table_info(chat_sessions)").all();
    if (!sessionColumns.some(column => column.name === "context_label")) {
      ctx.db.exec("ALTER TABLE chat_sessions ADD COLUMN context_label TEXT NOT NULL DEFAULT ''");
    }
    ctx.db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_reader_highlight_location
      ON highlights(reader_document_id, reader_cfi) WHERE reader_document_id IS NOT NULL`);
    ctx.db.exec(`CREATE INDEX IF NOT EXISTS idx_highlights_external
      ON highlights(book_id, external_id) WHERE external_id != ''`);
  });
}

/** Create the FTS5 trigram index for highlights; returns false when SQLite lacks FTS5 (search falls back to LIKE). */
export function installHighlightsSearch(ctx: SqlContext): boolean {
  let available = false;
  // SQLite FTS5 trigram full-text index for fast Chinese substring search (inspired by MoreCut)
  try {
    ctx.db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS highlights_fts USING fts5(
        highlight_id UNINDEXED,
        quote,
        note,
        book_title,
        tokenize='trigram'
      );
    `);
    available = true;
  } catch {
    available = false;
  }
  if (!available) return false;
  installHighlightsFtsTriggers(ctx);
  return true;
}

/**
 * Keep highlights_fts in step with highlights and book titles inside the same statement, so a
 * failed index write fails the change itself instead of leaving the search index silently stale.
 */
function installHighlightsFtsTriggers(ctx: SqlContext): void {
  const titleOf = "COALESCE((SELECT title FROM books WHERE id = new.book_id), '')";
  ctx.transaction(() => {
    ctx.db.exec(`
      CREATE TRIGGER IF NOT EXISTS highlights_fts_after_insert AFTER INSERT ON highlights BEGIN
        INSERT INTO highlights_fts (highlight_id, quote, note, book_title)
        VALUES (new.id, new.quote, new.note, ${titleOf});
      END;
      CREATE TRIGGER IF NOT EXISTS highlights_fts_after_update AFTER UPDATE OF quote, note, book_id ON highlights BEGIN
        DELETE FROM highlights_fts WHERE highlight_id = old.id;
        INSERT INTO highlights_fts (highlight_id, quote, note, book_title)
        VALUES (new.id, new.quote, new.note, ${titleOf});
      END;
      CREATE TRIGGER IF NOT EXISTS highlights_fts_after_delete AFTER DELETE ON highlights BEGIN
        DELETE FROM highlights_fts WHERE highlight_id = old.id;
      END;
      CREATE TRIGGER IF NOT EXISTS books_title_fts_after_update AFTER UPDATE OF title ON books BEGIN
        UPDATE highlights_fts SET book_title = new.title
        WHERE highlight_id IN (SELECT id FROM highlights WHERE book_id = new.id);
      END;
    `);
    const version = "schema.highlights-fts-triggers.v1";
    // Indexes built before the triggers may be stale (e.g. book titles were never updated).
    if (!ctx.getSetting(version) || !highlightsFtsCountsMatch(ctx)) {
      if (ctx.getSetting(version)) console.warn("[diandian] highlights_fts was out of step; rebuilding the search index.");
      rebuildHighlightsFts(ctx);
      ctx.setSetting(version, "1");
    }
  });
}

function highlightsFtsCountsMatch(ctx: SqlContext): boolean {
  const count = (table: string) => Number((ctx.db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c);
  return count("highlights") === count("highlights_fts");
}

function rebuildHighlightsFts(ctx: SqlContext): void {
  ctx.db.exec("DELETE FROM highlights_fts");
  ctx.db.exec(`INSERT INTO highlights_fts (highlight_id, quote, note, book_title)
    SELECT h.id, h.quote, h.note, COALESCE(b.title, '') FROM highlights h LEFT JOIN books b ON b.id = h.book_id`);
}
