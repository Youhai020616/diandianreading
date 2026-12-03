/**
 * Completely isolated SQLite persistence for the 3D Study Room Companion Agent,
 * its long-term memories, tabletop board game rivalries, and generated arcade apps.
 * Never reads or writes `chat_sessions` / `chat_messages`.
 */
import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type {
  CompanionArcadeAppRecord,
  CompanionArcadeCategory,
  CompanionArcadeMount,
  CompanionBoardGameType,
  CompanionEmbodiedAction,
  CompanionGameStatsRecord,
  CompanionMemoryKind,
  CompanionMemoryRecord,
  CompanionMessageRecord,
} from "../../src/types/desktop/companion";
import { nowIso } from "./sqlite";

function normalizeAvatarId(avatarId: string): string {
  const clean = String(avatarId || "shibu").trim().toLowerCase();
  return clean.slice(0, 40) || "shibu";
}

function makeSlug(title: string): string {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${ascii || "arcade"}-${suffix}`;
}

function safeParseActions(raw: unknown): CompanionEmbodiedAction[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CompanionEmbodiedAction[]) : [];
  } catch {
    return [];
  }
}

export class CompanionStore {
  constructor(private readonly db: DatabaseSync) {}

  listMessages(avatarId: string, limit = 60): CompanionMessageRecord[] {
    const cleanAvatar = normalizeAvatarId(avatarId);
    const cap = Math.max(1, Math.min(200, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT id, avatar_id, role, content, actions_json, created_at
         FROM (
           SELECT id, avatar_id, role, content, actions_json, created_at, rowid
           FROM companion_messages
           WHERE avatar_id = ?
           ORDER BY created_at DESC, rowid DESC
           LIMIT ?
         )
         ORDER BY created_at ASC, rowid ASC`,
      )
      .all(cleanAvatar, cap) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: String(row.id),
      avatarId: String(row.avatar_id),
      role: row.role === "assistant" ? "assistant" : "user",
      content: String(row.content ?? ""),
      actions: safeParseActions(row.actions_json),
      createdAt: String(row.created_at),
    }));
  }

  appendMessage(input: {
    avatarId: string;
    role: "user" | "assistant";
    content: string;
    actions?: CompanionEmbodiedAction[];
  }): CompanionMessageRecord {
    const id = `cmsg_${crypto.randomUUID()}`;
    const avatarId = normalizeAvatarId(input.avatarId);
    const createdAt = nowIso();
    const actions = Array.isArray(input.actions) ? input.actions : [];
    const content = String(input.content ?? "").trim();

    this.db
      .prepare(
        `INSERT INTO companion_messages (id, avatar_id, role, content, actions_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, avatarId, input.role, content, JSON.stringify(actions), createdAt);

    return {
      id,
      avatarId,
      role: input.role,
      content,
      actions,
      createdAt,
    };
  }

  clearMessages(avatarId: string): void {
    const cleanAvatar = normalizeAvatarId(avatarId);
    this.db.prepare(`DELETE FROM companion_messages WHERE avatar_id = ?`).run(cleanAvatar);
  }

  listMemories(avatarId: string, limit = 30): CompanionMemoryRecord[] {
    const cleanAvatar = normalizeAvatarId(avatarId);
    const cap = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT id, avatar_id, kind, fact, salience, created_at, updated_at
         FROM companion_memories
         WHERE avatar_id = ?
         ORDER BY salience DESC, updated_at DESC
         LIMIT ?`,
      )
      .all(cleanAvatar, cap) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: String(row.id),
      avatarId: String(row.avatar_id),
      kind: this.normalizeMemoryKind(row.kind),
      fact: String(row.fact ?? ""),
      salience: Number(row.salience ?? 5),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    }));
  }

  upsertMemory(input: {
    avatarId: string;
    kind: CompanionMemoryKind;
    fact: string;
    salience?: number;
  }): CompanionMemoryRecord {
    const avatarId = normalizeAvatarId(input.avatarId);
    const kind = this.normalizeMemoryKind(input.kind);
    const fact = String(input.fact ?? "").trim().slice(0, 260);
    if (!fact) {
      throw new Error("Memory fact cannot be empty");
    }
    const salience = Math.max(1, Math.min(10, Math.round(input.salience ?? 6)));
    const now = nowIso();

    const existing = this.db
      .prepare(
        `SELECT id, created_at FROM companion_memories
         WHERE avatar_id = ? AND lower(trim(fact)) = lower(trim(?))
         LIMIT 1`,
      )
      .get(avatarId, fact) as { id: string; created_at: string } | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE companion_memories
           SET kind = ?, salience = MAX(salience, ?), updated_at = ?
           WHERE id = ?`,
        )
        .run(kind, salience, now, existing.id);
      return {
        id: existing.id,
        avatarId,
        kind,
        fact,
        salience,
        createdAt: existing.created_at,
        updatedAt: now,
      };
    }

    const id = `cmem_${crypto.randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO companion_memories (id, avatar_id, kind, fact, salience, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, avatarId, kind, fact, salience, now, now);

    return {
      id,
      avatarId,
      kind,
      fact,
      salience,
      createdAt: now,
      updatedAt: now,
    };
  }

  deleteMemory(id: string): boolean {
    const res = this.db.prepare(`DELETE FROM companion_memories WHERE id = ?`).run(id);
    return Number(res.changes ?? 0) > 0;
  }

  listArcadeApps(): CompanionArcadeAppRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, slug, title, description, category, mount_target, html_code,
                version, created_by_avatar, play_count, pinned, created_at, updated_at
         FROM companion_arcade_apps
         ORDER BY pinned DESC, updated_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    return rows.map((row) => this.mapArcadeRow(row));
  }

  getArcadeApp(id: string): CompanionArcadeAppRecord | null {
    const row = this.db
      .prepare(
        `SELECT id, slug, title, description, category, mount_target, html_code,
                version, created_by_avatar, play_count, pinned, created_at, updated_at
         FROM companion_arcade_apps
         WHERE id = ?`,
      )
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapArcadeRow(row) : null;
  }

  saveArcadeApp(input: {
    id?: string;
    title: string;
    description?: string;
    category?: CompanionArcadeCategory;
    mountTarget?: CompanionArcadeMount;
    htmlCode: string;
    createdByAvatar: string;
  }): CompanionArcadeAppRecord {
    const title = String(input.title || "未命名小游戏").trim().slice(0, 64);
    const description = String(input.description ?? "").trim().slice(0, 240);
    const category: CompanionArcadeCategory =
      input.category === "scene" || input.category === "tool" ? input.category : "game";
    const mountTarget: CompanionArcadeMount =
      input.mountTarget === "tabletop" ? "tabletop" : "monitor";
    const htmlCode = String(input.htmlCode ?? "");
    const createdByAvatar = normalizeAvatarId(input.createdByAvatar);
    const now = nowIso();

    if (input.id) {
      const existing = this.getArcadeApp(input.id);
      if (existing) {
        const nextVersion = existing.version + 1;
        this.db
          .prepare(
            `UPDATE companion_arcade_apps
             SET title = ?, description = ?, category = ?, mount_target = ?,
                 html_code = ?, version = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            title,
            description || existing.description,
            category,
            mountTarget,
            htmlCode,
            nextVersion,
            now,
            existing.id,
          );
        return {
          ...existing,
          title,
          description: description || existing.description,
          category,
          mountTarget,
          htmlCode,
          version: nextVersion,
          updatedAt: now,
        };
      }
    }

    const id = `arc_${crypto.randomUUID()}`;
    const slug = makeSlug(title);
    this.db
      .prepare(
        `INSERT INTO companion_arcade_apps (
          id, slug, title, description, category, mount_target, html_code,
          version, created_by_avatar, play_count, pinned, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 0, 0, ?, ?)`,
      )
      .run(id, slug, title, description, category, mountTarget, htmlCode, createdByAvatar, now, now);

    return {
      id,
      slug,
      title,
      description,
      category,
      mountTarget,
      htmlCode,
      version: 1,
      createdByAvatar,
      playCount: 0,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
  }

  incrementArcadePlayCount(id: string): CompanionArcadeAppRecord | null {
    const existing = this.getArcadeApp(id);
    if (!existing) return null;
    const now = nowIso();
    this.db
      .prepare(
        `UPDATE companion_arcade_apps
         SET play_count = play_count + 1, updated_at = ?
         WHERE id = ?`,
      )
      .run(now, id);
    return {
      ...existing,
      playCount: existing.playCount + 1,
      updatedAt: now,
    };
  }

  toggleArcadePin(id: string, pinned?: boolean): CompanionArcadeAppRecord | null {
    const existing = this.getArcadeApp(id);
    if (!existing) return null;
    const nextPinned = typeof pinned === "boolean" ? pinned : !existing.pinned;
    this.db
      .prepare(`UPDATE companion_arcade_apps SET pinned = ? WHERE id = ?`)
      .run(nextPinned ? 1 : 0, id);
    return { ...existing, pinned: nextPinned };
  }

  deleteArcadeApp(id: string): boolean {
    const res = this.db.prepare(`DELETE FROM companion_arcade_apps WHERE id = ?`).run(id);
    return Number(res.changes ?? 0) > 0;
  }

  listGameStats(avatarId: string): CompanionGameStatsRecord[] {
    const cleanAvatar = normalizeAvatarId(avatarId);
    const rows = this.db
      .prepare(
        `SELECT game_type, avatar_id, user_wins, companion_wins, draws, last_played_at
         FROM companion_game_stats
         WHERE avatar_id = ?
         ORDER BY last_played_at DESC`,
      )
      .all(cleanAvatar) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      gameType: this.normalizeGameType(row.game_type),
      avatarId: String(row.avatar_id),
      userWins: Number(row.user_wins ?? 0),
      companionWins: Number(row.companion_wins ?? 0),
      draws: Number(row.draws ?? 0),
      lastPlayedAt: String(row.last_played_at),
    }));
  }

  recordGameResult(input: {
    gameType: CompanionBoardGameType;
    avatarId: string;
    winner: "user" | "companion" | "draw";
  }): CompanionGameStatsRecord {
    const gameType = this.normalizeGameType(input.gameType);
    const avatarId = normalizeAvatarId(input.avatarId);
    const now = nowIso();
    const uInc = input.winner === "user" ? 1 : 0;
    const cInc = input.winner === "companion" ? 1 : 0;
    const dInc = input.winner === "draw" ? 1 : 0;

    this.db
      .prepare(
        `INSERT INTO companion_game_stats (game_type, avatar_id, user_wins, companion_wins, draws, last_played_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(game_type, avatar_id) DO UPDATE SET
           user_wins = user_wins + excluded.user_wins,
           companion_wins = companion_wins + excluded.companion_wins,
           draws = draws + excluded.draws,
           last_played_at = excluded.last_played_at`,
      )
      .run(gameType, avatarId, uInc, cInc, dInc, now);

    const row = this.db
      .prepare(
        `SELECT game_type, avatar_id, user_wins, companion_wins, draws, last_played_at
         FROM companion_game_stats
         WHERE game_type = ? AND avatar_id = ?`,
      )
      .get(gameType, avatarId) as Record<string, unknown>;

    return {
      gameType,
      avatarId,
      userWins: Number(row.user_wins ?? 0),
      companionWins: Number(row.companion_wins ?? 0),
      draws: Number(row.draws ?? 0),
      lastPlayedAt: String(row.last_played_at),
    };
  }

  private normalizeMemoryKind(raw: unknown): CompanionMemoryKind {
    if (raw === "preference" || raw === "shared_moment" || raw === "game_rivalry" || raw === "note") {
      return raw;
    }
    return "note";
  }

  private normalizeGameType(raw: unknown): CompanionBoardGameType {
    if (raw === "xiangqi" || raw === "chess") return raw;
    return "gomoku";
  }

  private mapArcadeRow(row: Record<string, unknown>): CompanionArcadeAppRecord {
    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      description: String(row.description ?? ""),
      category:
        row.category === "scene" || row.category === "tool" ? row.category : "game",
      mountTarget: row.mount_target === "tabletop" ? "tabletop" : "monitor",
      htmlCode: String(row.html_code ?? ""),
      version: Number(row.version ?? 1),
      createdByAvatar: String(row.created_by_avatar ?? "shibu"),
      playCount: Number(row.play_count ?? 0),
      pinned: Number(row.pinned ?? 0) === 1,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }
}
