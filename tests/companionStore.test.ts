import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KnowledgeDatabase } from "../electron/storage/database";
import { CompanionStore } from "../electron/storage/companionStore";
import { CompanionService } from "../electron/companion/companionService";
import type { CompanionStreamEvent } from "../src/types/desktop/companion";

const tempDirs: string[] = [];

function createTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "diandian-companion-test-"));
  tempDirs.push(dir);
  const db = new KnowledgeDatabase(path.join(dir, "knowledge.sqlite"));
  const store = new CompanionStore(db.getRawDb());
  return { db, store };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("CompanionStore isolation and persistence", () => {
  it("stores messages per avatar completely isolated from outside reading chat_sessions", () => {
    const { db, store } = createTempDb();

    // Outside reader chat session
    db.upsertChatSession({
      id: "reader_sess_1",
      title: "阅读问答会话",
      messages: [
        { id: "rm1", role: "user", text: "总结这本书第三章" },
        { id: "rm2", role: "assistant", text: "第三章主要讨论..." },
      ],
    });

    store.appendMessage({
      avatarId: "shibu",
      role: "user",
      content: "走去茶几下盘五子棋吧",
    });
    store.appendMessage({
      avatarId: "shibu",
      role: "assistant",
      content: "好啊，让你先落黑子！",
      actions: [{ type: "open_board_game", game: "gomoku", difficulty: "normal" }],
    });
    store.appendMessage({
      avatarId: "haru",
      role: "user",
      content: "晴，今天想下象棋",
    });

    const shibuMsgs = store.listMessages("shibu");
    expect(shibuMsgs).toHaveLength(2);
    expect(shibuMsgs[1]!.actions).toEqual([
      { type: "open_board_game", game: "gomoku", difficulty: "normal" },
    ]);

    const haruMsgs = store.listMessages("haru");
    expect(haruMsgs).toHaveLength(1);
    expect(haruMsgs[0]!.content).toBe("晴，今天想下象棋");

    // Verify outside reading chat sessions are untouched and zero leakage occurred
    const readerSessions = db.listChatSessions();
    expect(readerSessions).toHaveLength(1);
    expect(readerSessions[0]!.id).toBe("reader_sess_1");

    store.clearMessages("shibu");
    expect(store.listMessages("shibu")).toHaveLength(0);
    expect(db.listChatSessions()).toHaveLength(1);
    db.close();
  });

  it("deduplicates and manages long-term companion memories", () => {
    const { db, store } = createTempDb();

    const m1 = store.upsertMemory({
      avatarId: "fumiriya",
      kind: "preference",
      fact: "喜欢晚上开极光霓虹灯听黑胶",
      salience: 7,
    });
    const m2 = store.upsertMemory({
      avatarId: "fumiriya",
      kind: "preference",
      fact: "喜欢晚上开极光霓虹灯听黑胶",
      salience: 9,
    });
    expect(m2.id).toBe(m1.id);
    expect(m2.salience).toBe(9);

    const list = store.listMemories("fumiriya");
    expect(list).toHaveLength(1);
    expect(store.deleteMemory(m1.id)).toBe(true);
    expect(store.listMemories("fumiriya")).toHaveLength(0);
    db.close();
  });

  it("persists generative arcade apps with version bumps, pinning, and play count", () => {
    const { db, store } = createTempDb();

    const v1 = store.saveArcadeApp({
      title: "霓虹贪吃蛇",
      description: "v1 初始版本",
      category: "game",
      mountTarget: "monitor",
      htmlCode: "<!doctype html><html><body>v1</body></html>",
      createdByAvatar: "vita",
    });
    expect(v1.version).toBe(1);
    expect(v1.playCount).toBe(0);

    const v2 = store.saveArcadeApp({
      id: v1.id,
      title: "霓虹贪吃蛇·彩虹版",
      description: "v2 加了彩虹拖尾",
      htmlCode: "<!doctype html><html><body>v2</body></html>",
      createdByAvatar: "vita",
    });
    expect(v2.id).toBe(v1.id);
    expect(v2.version).toBe(2);
    expect(v2.title).toBe("霓虹贪吃蛇·彩虹版");

    const played = store.incrementArcadePlayCount(v1.id);
    expect(played?.playCount).toBe(1);

    const pinned = store.toggleArcadePin(v1.id, true);
    expect(pinned?.pinned).toBe(true);

    expect(store.listArcadeApps()).toHaveLength(1);
    expect(store.deleteArcadeApp(v1.id)).toBe(true);
    expect(store.listArcadeApps()).toHaveLength(0);
    db.close();
  });

  it("records cumulative board game win/loss/draw stats per avatar and game", () => {
    const { db, store } = createTempDb();

    store.recordGameResult({ gameType: "gomoku", avatarId: "shibu", winner: "user" });
    store.recordGameResult({ gameType: "gomoku", avatarId: "shibu", winner: "companion" });
    store.recordGameResult({ gameType: "gomoku", avatarId: "shibu", winner: "user" });
    store.recordGameResult({ gameType: "xiangqi", avatarId: "shibu", winner: "draw" });

    const stats = store.listGameStats("shibu");
    const gomoku = stats.find((s) => s.gameType === "gomoku");
    const xiangqi = stats.find((s) => s.gameType === "xiangqi");
    expect(gomoku?.userWins).toBe(2);
    expect(gomoku?.companionWins).toBe(1);
    expect(gomoku?.draws).toBe(0);
    expect(xiangqi?.draws).toBe(1);
    db.close();
  });

  it("streams two-stage arcade codegen with live progress and preserves reasoning_content across tool rounds", async () => {
    const { db, store } = createTempDb();
    const events: CompanionStreamEvent[] = [];
    const seenRequests: Array<Record<string, unknown>> = [];

    const makeSseResponse = (chunks: unknown[]) => {
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });
      return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      seenRequests.push(parsed);
      const callIdx = seenRequests.length;
      if (callIdx === 1) {
        // Round 1: reasoning + lightweight create_or_update_arcade_app (design_spec, no giant html_code JSON)
        return makeSseResponse([
          { choices: [{ delta: { reasoning_content: "想做一个打砖块" } }] },
          {
            choices: [
              {
                delta: {
                  tool_calls: [
                    {
                      index: 0,
                      id: "call_arc_1",
                      function: {
                        name: "create_or_update_arcade_app",
                        arguments: JSON.stringify({
                          title: "霓虹打砖块",
                          description: "复古弹球打砖块",
                          category: "game",
                          mount_target: "monitor",
                          design_spec: "键盘左右移动挡板，击碎发光砖块并计分",
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          },
        ]);
      }
      if (callIdx === 2) {
        // Dedicated raw-HTML codegen stream (no JSON escaping!)
        const html =
          "<!doctype html><html><head><title>霓虹打砖块</title><style>body{margin:0;background:#111;}</style></head>" +
          "<body><canvas id='c' width='400' height='300'></canvas><script>console.log('ready');window.DIANDIAN_GAME?.emit('game_start',{});</script></body></html>";
        return makeSseResponse([
          { choices: [{ delta: { content: html.slice(0, 120) } }] },
          { choices: [{ delta: { content: html.slice(120) } }] },
        ]);
      }
      // Round 2: assistant confirms creation
      return makeSseResponse([
        { choices: [{ delta: { content: "《霓虹打砖块》写好啦，快到书房电脑试试手气！" } }] },
      ]);
    });

    try {
      const svc = new CompanionService(
        store,
        () => ({
          provider: "deepseek",
          model: "deepseek-reasoner",
          baseUrl: "https://api.deepseek.com/v1",
          apiKey: "sk-test",
        }),
        (ev) => events.push(ev),
      );

      await svc.send({
        avatarId: "shibu",
        text: "帮我写个打砖块游戏",
        roomContext: {
          avatarId: "shibu",
          avatarName: "点点",
          currentSpot: "chair",
          isWalking: false,
          isNight: false,
          musicPlaying: false,
        },
      });

      await vi.waitFor(() => {
        expect(events.some((e) => e.type === "turn-done")).toBe(true);
      });

      expect(seenRequests).toHaveLength(3);
      // Verify reasoning_content was preserved on assistant tool_call message in Round 2 (DeepSeek spec)
      const round2Messages = seenRequests[2]!.messages as Array<Record<string, unknown>>;
      const assistantToolMsg = round2Messages.find((m) => m.role === "assistant");
      expect(assistantToolMsg?.reasoning_content).toBe("想做一个打砖块");

      // Verify arcade app was persisted & action emitted
      const apps = store.listArcadeApps();
      expect(apps).toHaveLength(1);
      expect(apps[0]!.title).toBe("霓虹打砖块");
      expect(apps[0]!.htmlCode).toContain("<!doctype html>");
      expect(events.some((e) => e.type === "action" && e.action.type === "arcade_app_saved")).toBe(true);
      expect(events.some((e) => e.type === "tool-status" && e.label.includes("霓虹打砖块"))).toBe(true);
    } finally {
      fetchSpy.mockRestore();
      db.close();
    }
  });
});
