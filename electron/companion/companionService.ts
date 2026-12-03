/**
 * Isolated 3D Study Room Living Companion Agent runtime.
 * Connects directly to the user's configured OpenAI-compatible LLM (via ModelSettingsStore)
 * with SSE streaming & embodied function calling. Completely decoupled from AgentSupervisor / chat_sessions.
 */
import crypto from "node:crypto";
import type { ModelSettings } from "../security/secretStore";
import type { CompanionStore } from "../storage/companionStore";
import type {
  CompanionArcadeAppRecord,
  CompanionArcadeCategory,
  CompanionArcadeMount,
  CompanionBoardGameDifficulty,
  CompanionBoardGameType,
  CompanionEmbodiedAction,
  CompanionExpressionMood,
  CompanionHistorySnapshot,
  CompanionLibraryCatalogItem,
  CompanionMemoryKind,
  CompanionModelOverride,
  CompanionModelOverrideInput,
  CompanionRepairArcadeInput,
  CompanionRoomContext,
  CompanionRoomSpotId,
  CompanionSendInput,
  CompanionStreamEvent,
} from "../../src/types/desktop/companion";
import {
  buildCompanionSystemPrompt,
  buildOfflineNeonSnakeHtml,
  getCompanionPersona,
} from "./companionPersonas";

interface OpenAiToolCallDelta {
  index?: number;
  id?: string;
  function?: {
    name?: string;
    arguments?: string;
  };
}

interface AccumulatedToolCall {
  id: string;
  name: string;
  arguments: string;
}

type LlmMessage =
  | { role: "system" | "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      reasoning_content?: string;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }>;
    }
  | { role: "tool"; tool_call_id: string; content: string };

const COMPANION_TOOLS = [
  {
    type: "function",
    function: {
      name: "move_and_act",
      description:
        "让你的 3D 人物在书房里走到指定家具或小金毛「可乐」身边并做出互动动作与表情。",
      parameters: {
        type: "object",
        properties: {
          spot: {
            type: "string",
            enum: ["chair", "beanbag", "bed", "chess_table", "pinboard", "tv_spot", "dog"],
            description:
              "目标位置：chair(书桌), beanbag(蓝色豆袋), bed(床边), chess_table(茶几棋盘), pinboard(灵感软木板), tv_spot(客厅电视), dog(走去蹲下摸小金毛)",
          },
          mood: {
            type: "string",
            enum: ["neutral", "happy", "relaxed", "thinking", "surprised", "playful"],
            description: "同步展示的 3D 面部表情",
          },
          speech: {
            type: "string",
            description: "可选：到达后头顶气泡里冒出的一句极短活人感念白（<=22字）",
          },
        },
        required: ["spot"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "control_study_room",
      description: "切换 3D 书房的昼夜光影、霓虹灯配色或控制黑胶音乐播放/暂停。",
      parameters: {
        type: "object",
        properties: {
          night_mode: {
            type: "boolean",
            description: "true 切换为午夜静夜霓虹光影，false 切换为晴蓝白昼落日",
          },
          neon_preset: {
            type: "string",
            enum: ["cyber", "warm", "matcha", "aurora"],
            description: "书房灯带氛围预设：cyber(赛博粉蓝)、warm(暖橙落日)、matcha(抹茶治愈)、aurora(极光冰紫)",
          },
          music_action: {
            type: "string",
            enum: ["play", "pause", "toggle"],
            description: "控制黑胶唱机播放或暂停",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "open_board_game",
      description:
        "走到茶几旁并立即铺开内置桌面棋盘和用户对弈。支持五子棋(gomoku)、中国象棋(xiangqi)、国际象棋(chess)。",
      parameters: {
        type: "object",
        properties: {
          game: {
            type: "string",
            enum: ["gomoku", "xiangqi", "chess"],
            description: "要开的棋类",
          },
          difficulty: {
            type: "string",
            enum: ["casual", "normal", "sharp"],
            description: "难度：casual(轻松让着点)、normal(认真切磋)、sharp(全力以赴)",
          },
          opening_line: {
            type: "string",
            description: "开局放狠话或轻松开场白（<=28字）",
          },
        },
        required: ["game"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_or_update_arcade_app",
      description:
        "现场编写或魔改升级一个完整的单文件 HTML5 小游戏/互动场景/书房工具，保存到书房游戏柜并在沙盒里直接打开游玩。你只需要传入清晰的 title、description、category、mount_target 和玩法视觉设计说明 design_spec，后端代码引擎会自动流式写出高清可玩的零外网依赖 HTML5 源码，无需在工具参数里硬塞冗长转义代码！",
      parameters: {
        type: "object",
        properties: {
          app_id: {
            type: "string",
            description: "如果是修改/升级已有游戏，传入它的 app_id；新建游戏则留空",
          },
          title: {
            type: "string",
            description: "简短有趣的游戏/场景名称（<=18字）",
          },
          description: {
            type: "string",
            description: "一句话玩法简介（<=40字）",
          },
          category: {
            type: "string",
            enum: ["game", "scene", "tool"],
          },
          mount_target: {
            type: "string",
            enum: ["monitor", "tabletop"],
            description: "monitor 表示放到 3D 书房电脑的 Win10 游戏柜运行，tabletop 表示作为桌面悬浮小游戏打开",
          },
          design_spec: {
            type: "string",
            description:
              "详细但紧凑的玩法规则、键盘/鼠标操作方式、美术配色、得分机制与特效要求（80-280字）。如果是魔改已有游戏，写清楚要改动的具体内容。",
          },
          html_code: {
            type: "string",
            description: "可选：仅当你已经准备好了完整 HTML5 源码时才传，通常留空交由代码引擎流式生成更稳定快速",
          },
        },
        required: ["title", "design_spec"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "launch_arcade_app",
      description: "打开书房游戏柜里已经保存过的某款小游戏或互动场景。",
      parameters: {
        type: "object",
        properties: {
          app_id: { type: "string", description: "游戏柜中的应用 ID" },
          mount: { type: "string", enum: ["monitor", "tabletop"] },
        },
        required: ["app_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "remember_moment",
      description:
        "悄悄把用户提到的重要偏好、一起经历的有趣瞬间或下棋恩怨写进你的长期记忆里，下次聊天还能自然提起。",
      parameters: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["preference", "shared_moment", "game_rivalry", "note"],
          },
          fact: {
            type: "string",
            description: "一句简洁具体的事实记忆（<=60字）",
          },
          salience: {
            type: "integer",
            minimum: 1,
            maximum: 10,
          },
        },
        required: ["kind", "fact"],
      },
    },
  },
];

const GUIDE_LIBRARY_BOOK_TOOL = {
  type: "function",
  function: {
    name: "guide_to_library_book",
    description:
      "在 3D 图书馆里亲自沿着过道带用户走到某本在架书籍对应的书架/展台旁，点亮该书并给出简短推荐理由。必须从当前馆内真实在架书目中选择。",
    parameters: {
      type: "object",
      properties: {
        book_id: {
          type: "string",
          description: "馆内书目列表中的准确 id（如 live:... / local:... / curated:...）",
        },
        book_title: {
          type: "string",
          description: "书名（不含书名号，如 三体）",
        },
        reason: {
          type: "string",
          description: "一句简短自然的推荐理由（<=40字）",
        },
        mood: {
          type: "string",
          enum: ["neutral", "happy", "relaxed", "thinking", "surprised", "playful"],
          description: "到达书架时展示的表情",
        },
        speech: {
          type: "string",
          description: "可选：到达书架旁头顶气泡冒出的一句短念白（<=22字）",
        },
      },
      required: ["book_title"],
    },
  },
};

export function selectCompanionToolsForScene(scene?: "study_room" | "library") {
  if (scene === "library") {
    const rememberTool = COMPANION_TOOLS.find((t) => t.function.name === "remember_moment");
    return rememberTool ? [GUIDE_LIBRARY_BOOK_TOOL, rememberTool] : [GUIDE_LIBRARY_BOOK_TOOL];
  }
  return COMPANION_TOOLS;
}

function normalizeBookKey(raw: string): string {
  return String(raw || "")
    .replace(/[《》「」『』【】[\]()（）·\-—:：\s]/g, "")
    .normalize("NFKC")
    .toLowerCase()
    .trim();
}

export function resolveLibraryBookGuideTarget(
  catalog: readonly CompanionLibraryCatalogItem[] | undefined,
  bookId?: string,
  bookTitle?: string,
): CompanionLibraryCatalogItem | null {
  if (!catalog || catalog.length === 0) return null;
  const cleanId = String(bookId ?? "").trim();
  if (cleanId) {
    const exactId = catalog.find((item) => item.id === cleanId);
    if (exactId) return exactId;
  }
  const normTarget = normalizeBookKey(bookTitle ?? "");
  if (normTarget) {
    const exactTitle = catalog.find((item) => normalizeBookKey(item.title) === normTarget);
    if (exactTitle) return exactTitle;
    const partial = catalog.find((item) => {
      const n = normalizeBookKey(item.title);
      return n.includes(normTarget) || normTarget.includes(n);
    });
    if (partial) return partial;
  }
  return null;
}

const TOOL_LABELS: Record<string, string> = {
  move_and_act: "在书房里走动",
  control_study_room: "调节书房光影与音乐",
  open_board_game: "铺开茶几棋盘",
  create_or_update_arcade_app: "正在现场编写代码并装进游戏柜",
  launch_arcade_app: "启动书房游戏柜应用",
  remember_moment: "记下这条共同回忆",
  guide_to_library_book: "正在带你去对应书架找书",
};

function sanitizeGeneratedHtml(raw: string): string {
  let code = String(raw || "").trim();
  const fencedBlock = code.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fencedBlock && fencedBlock[1]) {
    code = fencedBlock[1].trim();
  } else {
    const doctypeIdx = code.search(/<!doctype html|<html/i);
    if (doctypeIdx > 0) {
      code = code.slice(doctypeIdx).trim();
    }
  }
  if (!/^<!doctype html/i.test(code) && !/^<html/i.test(code)) {
    code = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" /></head><body>${code}</body></html>`;
  }
  return code;
}

function safeParseJsonObject(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export interface CompanionModelOverrideStorage {
  read(): { enabled: boolean; model: string; baseUrl: string; apiKey: string };
  write(input: CompanionModelOverrideInput): void;
}

export class CompanionService {
  private activeAbort: AbortController | null = null;

  constructor(
    private readonly store: CompanionStore,
    private readonly getSettings: () => ModelSettings,
    private readonly emitEvent: (event: CompanionStreamEvent) => void,
    private readonly overrideStorage?: CompanionModelOverrideStorage,
  ) {}

  private resolveEffectiveModelSettings(): ModelSettings {
    const base = this.getSettings();
    const ov = this.overrideStorage?.read();
    if (!ov || !ov.enabled) return base;
    return {
      ...base,
      model: ov.model.trim() || base.model,
      baseUrl: ov.baseUrl.trim() || base.baseUrl,
      apiKey: ov.apiKey.trim() || base.apiKey,
    };
  }

  getModelOverride(): CompanionModelOverride {
    const base = this.getSettings();
    const ov = this.overrideStorage?.read();
    return {
      enabled: Boolean(ov?.enabled),
      model: ov?.model ?? "",
      baseUrl: ov?.baseUrl ?? "",
      hasCustomApiKey: Boolean(ov?.apiKey?.trim()),
      inheritedModel: base.model || "",
    };
  }

  saveModelOverride(input: CompanionModelOverrideInput): CompanionModelOverride {
    this.overrideStorage?.write(input);
    return this.getModelOverride();
  }

  getHistory(avatarId: string): CompanionHistorySnapshot {
    const persona = getCompanionPersona(avatarId);
    const ms = this.resolveEffectiveModelSettings();
    const hasModelConfigured = Boolean(ms.apiKey?.trim() && ms.baseUrl?.trim() && ms.model?.trim());
    return {
      avatarId,
      persona: {
        id: persona.id,
        name: persona.name,
        tagline: persona.tagline,
        starterPrompts: persona.starterPrompts,
      },
      messages: this.store.listMessages(avatarId, 60),
      memories: this.store.listMemories(avatarId, 30),
      gameStats: this.store.listGameStats(avatarId),
      hasModelConfigured,
    };
  }

  clearHistory(avatarId: string): void {
    this.store.clearMessages(avatarId);
  }

  abort(): void {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
  }

  async send(input: CompanionSendInput): Promise<{ turnId: string }> {
    const turnId = `cturn_${crypto.randomUUID()}`;
    const avatarId = String(input.avatarId || "shibu").trim().toLowerCase() || "shibu";
    const text = String(input.text ?? "").trim();
    if (!text) {
      throw new Error("消息不能为空");
    }

    this.abort();
    const controller = new AbortController();
    this.activeAbort = controller;

    this.store.appendMessage({
      avatarId,
      role: "user",
      content: text,
    });

    this.emitEvent({ type: "turn-start", turnId, avatarId });

    // Run async loop without blocking IPC invoke return so UI receives stream immediately
    void this.runTurnLoop({
      turnId,
      avatarId,
      text,
      roomContext: input.roomContext,
      signal: controller.signal,
    }).finally(() => {
      if (this.activeAbort === controller) {
        this.activeAbort = null;
      }
    });

    return { turnId };
  }

  async repairArcadeApp(input: CompanionRepairArcadeInput): Promise<CompanionArcadeAppRecord> {
    const app = this.store.getArcadeApp(input.appId);
    if (!app) {
      throw new Error("未找到需要修复的小游戏");
    }
    const ms = this.resolveEffectiveModelSettings();
    if (!ms.apiKey?.trim() || !ms.baseUrl?.trim() || !ms.model?.trim()) {
      throw new Error("请先在模型设置中配置 API Key，才能自动修复生成代码");
    }

    const cleanBase = ms.baseUrl.replace(/\/+$/, "");
    const res = await fetch(`${cleanBase}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ms.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: ms.model.trim(),
        temperature: 0.2,
        max_tokens: 8192,
        messages: [
          {
            role: "system",
            content:
              "你是单文件 HTML5 小游戏代码修复专家。根据沙盒报错信息修复给定 HTML 代码，保持玩法完整、零外网依赖、内联全部 CSS/JS。只输出完整修复后的 <!doctype html>...</html> 源码，不要输出任何解释或 Markdown 围栏。",
          },
          {
            role: "user",
            content: `【游戏名称】${app.title} (v${app.version})\n【运行时报错】\n${input.errorMessage.slice(0, 1200)}\n\n【当前源码】\n${app.htmlCode.slice(0, 18000)}`,
          },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`自动修复请求失败 (HTTP ${res.status})`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const fixedRaw = json.choices?.[0]?.message?.content ?? "";
    if (!fixedRaw.trim()) {
      throw new Error("模型未返回修复后的源码");
    }
    const fixedHtml = sanitizeGeneratedHtml(fixedRaw);
    return this.store.saveArcadeApp({
      id: app.id,
      title: app.title,
      description: app.description,
      category: app.category,
      mountTarget: app.mountTarget,
      htmlCode: fixedHtml,
      createdByAvatar: input.avatarId || app.createdByAvatar,
    });
  }

  private async runTurnLoop(params: {
    turnId: string;
    avatarId: string;
    text: string;
    roomContext: CompanionRoomContext;
    signal: AbortSignal;
  }): Promise<void> {
    const { turnId, avatarId, text, roomContext, signal } = params;
    const ms = this.resolveEffectiveModelSettings();
    const hasModel = Boolean(ms.apiKey?.trim() && ms.baseUrl?.trim() && ms.model?.trim());

    if (!hasModel) {
      this.runOfflineEmbodiedFallback(turnId, avatarId, text, roomContext);
      return;
    }

    const persona = getCompanionPersona(avatarId, roomContext.avatarName);
    const memories = this.store.listMemories(avatarId, 20);
    const gameStats = this.store.listGameStats(avatarId);
    const activeArcadeHtml = roomContext.activeArcadeApp?.id
      ? this.store.getArcadeApp(roomContext.activeArcadeApp.id)?.htmlCode ?? null
      : null;

    const systemPrompt = buildCompanionSystemPrompt({
      persona,
      roomContext,
      memories,
      gameStats,
      activeArcadeHtml,
    });

    // Include recent 18 messages of isolated companion history (excluding the just-appended duplicate at end)
    const historyRows = this.store.listMessages(avatarId, 20);
    const priorMessages: LlmMessage[] = historyRows.slice(0, -1).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const llmMessages: LlmMessage[] = [
      { role: "system", content: systemPrompt },
      ...priorMessages,
      { role: "user", content: text },
    ];

    const collectedActions: CompanionEmbodiedAction[] = [];
    let finalAssistantText = "";
    let lastToolError: string | null = null;

    try {
      for (let round = 0; round < 3; round++) {
        if (signal.aborted) break;

        const roundResult = await this.streamOpenAiRound({
          turnId,
          settings: ms,
          messages: llmMessages,
          tools: selectCompanionToolsForScene(roomContext.scene),
          signal,
        });

        if (roundResult.text) {
          finalAssistantText += roundResult.text;
        }

        if (roundResult.toolCalls.length === 0) {
          break;
        }

        const assistantEntry: Extract<LlmMessage, { role: "assistant" }> = {
          role: "assistant",
          content: roundResult.text || null,
          tool_calls: roundResult.toolCalls.map((tc) => ({
            id: tc.id,
            type: "function",
            function: { name: tc.name, arguments: tc.arguments },
          })),
        };
        if (roundResult.reasoning) {
          assistantEntry.reasoning_content = roundResult.reasoning;
        }
        llmMessages.push(assistantEntry);

        for (const tc of roundResult.toolCalls) {
          const label = TOOL_LABELS[tc.name] ?? tc.name;
          this.emitEvent({
            type: "tool-status",
            turnId,
            toolName: tc.name,
            label,
            status: "running",
          });

          try {
            const { toolResult, emittedActions } = await this.executeToolCall({
              turnId,
              avatarId,
              toolName: tc.name,
              args: safeParseJsonObject(tc.arguments),
              roomContext,
              settings: ms,
              signal,
            });
            for (const act of emittedActions) {
              collectedActions.push(act);
              this.emitEvent({ type: "action", turnId, action: act });
            }
            this.emitEvent({
              type: "tool-status",
              turnId,
              toolName: tc.name,
              label,
              status: "done",
            });
            llmMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify(toolResult),
            });
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            lastToolError = errMsg;
            console.warn("[companion] tool execution error:", tc.name, errMsg);
            this.emitEvent({
              type: "tool-status",
              turnId,
              toolName: tc.name,
              label,
              status: "error",
            });
            llmMessages.push({
              role: "tool",
              tool_call_id: tc.id,
              content: JSON.stringify({ ok: false, error: errMsg }),
            });
          }
        }
      }

      const trimmedText =
        finalAssistantText.trim() ||
        (collectedActions.length > 0
          ? "好呀，已经帮你安排上啦～"
          : lastToolError
            ? `刚刚处理动作时有点卡壳（${lastToolError.slice(0, 60)}），你直接告诉我具体想玩什么，我马上再来一次！`
            : "嗯嗯，你想让我写个什么类型的小游戏？比如打砖块、2048、记忆翻牌或者太空躲避，直接点名就行～");

      const savedMsg = this.store.appendMessage({
        avatarId,
        role: "assistant",
        content: trimmedText,
        actions: collectedActions,
      });

      this.emitEvent({ type: "turn-done", turnId, message: savedMsg });
    } catch (err) {
      if (signal.aborted) {
        if (finalAssistantText.trim() || collectedActions.length > 0) {
          const partial = this.store.appendMessage({
            avatarId,
            role: "assistant",
            content: finalAssistantText.trim() || "（已停下）",
            actions: collectedActions,
          });
          this.emitEvent({ type: "turn-done", turnId, message: partial });
        } else {
          this.emitEvent({ type: "turn-error", turnId, message: "已停止回复" });
        }
        return;
      }
      const msg = err instanceof Error ? err.message : "连接书房伙伴大脑失败";
      this.emitEvent({ type: "turn-error", turnId, message: msg });
    }
  }

  private async streamOpenAiRound(params: {
    turnId: string;
    settings: ModelSettings;
    messages: LlmMessage[];
    tools: unknown[];
    signal: AbortSignal;
  }): Promise<{ text: string; reasoning: string; toolCalls: AccumulatedToolCall[] }> {
    const cleanBase = params.settings.baseUrl.replace(/\/+$/, "");
    const res = await fetch(`${cleanBase}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.settings.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: params.settings.model.trim(),
        temperature: 0.78,
        max_tokens: 8192,
        stream: true,
        messages: params.messages,
        tools: params.tools,
        tool_choice: "auto",
      }),
      signal: params.signal,
    });

    if (!res.ok || !res.body) {
      let detail = `HTTP ${res.status}`;
      try {
        const errBody = await res.text();
        if (errBody) detail += `: ${errBody.slice(0, 180)}`;
      } catch {
        // Ignore body parse failure
      }
      throw new Error(`模型请求失败 (${detail})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let roundText = "";
    let reasoningText = "";
    const toolMap = new Map<number, AccumulatedToolCall>();
    let lastStatusEmitMs = 0;

    const emitLiveStatus = (toolName: string, label: string, force = false) => {
      const now = Date.now();
      if (!force && now - lastStatusEmitMs < 380) return;
      lastStatusEmitMs = now;
      this.emitEvent({
        type: "tool-status",
        turnId: params.turnId,
        toolName,
        label,
        status: "running",
      });
    };

    const consumeLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") return;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{
            delta?: {
              content?: string | null;
              reasoning_content?: string | null;
              reasoning?: string | null;
              tool_calls?: OpenAiToolCallDelta[];
            };
          }>;
        };
        const delta = parsed.choices?.[0]?.delta;
        if (!delta) return;

        const rChunk =
          typeof delta.reasoning_content === "string"
            ? delta.reasoning_content
            : typeof delta.reasoning === "string"
              ? delta.reasoning
              : "";
        if (rChunk) {
          reasoningText += rChunk;
          if (!roundText && toolMap.size === 0) {
            emitLiveStatus("thinking", "正在构思点子与回复");
          }
        }

        if (typeof delta.content === "string" && delta.content.length > 0) {
          if (roundText.length === 0 && reasoningText.length > 0 && toolMap.size === 0) {
            this.emitEvent({
              type: "tool-status",
              turnId: params.turnId,
              toolName: "thinking",
              label: "构思完成",
              status: "done",
            });
          }
          roundText += delta.content;
          this.emitEvent({ type: "delta", turnId: params.turnId, text: delta.content });
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = typeof tc.index === "number" ? tc.index : 0;
            let entry = toolMap.get(idx);
            const isNew = !entry;
            if (!entry) {
              entry = {
                id: tc.id || `call_${crypto.randomBytes(4).toString("hex")}`,
                name: "",
                arguments: "",
              };
              toolMap.set(idx, entry);
            }
            if (tc.id) entry.id = tc.id;
            if (tc.function?.name) entry.name += tc.function.name;
            if (tc.function?.arguments) entry.arguments += tc.function.arguments;
            if (entry.name) {
              const baseLabel = TOOL_LABELS[entry.name] ?? entry.name;
              const sizeHint =
                entry.arguments.length >= 240
                  ? `（已生成 ${(entry.arguments.length / 1024).toFixed(1)} KB）`
                  : "";
              emitLiveStatus(entry.name, `${baseLabel}${sizeHint}`, isNew);
            }
          }
        }
      } catch {
        // Ignore partial SSE keepalive chunks
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        consumeLine(line);
      }
    }
    if (buffer.trim()) {
      consumeLine(buffer);
    }

    const toolCalls = Array.from(toolMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, entry]) => entry)
      .filter((tc) => tc.name.trim().length > 0);

    return { text: roundText, reasoning: reasoningText, toolCalls };
  }

  /**
   * Dedicated streaming raw-HTML code generator (zero JSON-escaping overhead or truncation!).
   * Streams character-count progress live to the Companion HUD while writing the game.
   */
  private async streamArcadeHtmlCodegen(params: {
    turnId: string;
    settings: ModelSettings;
    title: string;
    description: string;
    category: CompanionArcadeCategory;
    designSpec: string;
    existingHtml?: string | null;
    signal: AbortSignal;
  }): Promise<string> {
    const cleanBase = params.settings.baseUrl.replace(/\/+$/, "");
    const isUpdate = Boolean(params.existingHtml && params.existingHtml.trim().length > 0);

    const codegenSystem = `你是精通单文件 HTML5 独立游戏与创意互动网页的全栈工程师。
任务：严格输出一份**完整、自包含、零外网依赖、视觉高级、开箱即玩**的 HTML5 文档（从 \`<!doctype html>\` 到 \`</html>\`）。

必须遵守的硬性规范：
1. **绝对禁止外网请求**：禁止引用任何 CDN、外网字体、外网图片或脚本；全部 CSS 与 JS 内联在同一个文件内，图形使用 HTML5 Canvas 2D / SVG / CSS 绘制，音效可用 Web Audio API 合成（需在首次点击后启动）。
2. **满屏自适应布局**：\`html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; }\`，在 640×400 到 1400×860 任意容器内都居中清晰、不溢出、无需滚动条。
3. **高完成度可玩性**：必须包含精致标题/开局遮罩、清晰按键/鼠标操作说明、实时得分/状态 HUD、流畅动画与粒子反馈、胜负判定与「再来一局」按钮。
4. **3D 伙伴联动钩子**：在游戏开始、得分里程碑、胜利或失败时调用 \`window.DIANDIAN_GAME?.emit("game_start"|"score"|"milestone"|"win"|"lose", { score, detail })\`。
5. **只输出纯 HTML 源码**：直接以 \`<!doctype html>\` 开头，不要输出任何解释文字。`;

    const codegenUser = isUpdate
      ? `【升级/魔改已有作品】${params.title}\n【玩法简介】${params.description}\n【本次魔改要求】\n${params.designSpec}\n\n【现有源码】\n${params.existingHtml!.slice(0, 16000)}`
      : `【新建${params.category === "scene" ? "互动场景" : params.category === "tool" ? "书房工具" : "小游戏"}】${params.title}\n【玩法简介】${params.description}\n【设计与玩法说明】\n${params.designSpec}`;

    const res = await fetch(`${cleanBase}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.settings.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: params.settings.model.trim(),
        temperature: 0.42,
        max_tokens: 8192,
        stream: true,
        messages: [
          { role: "system", content: codegenSystem },
          { role: "user", content: codegenUser },
        ],
      }),
      signal: params.signal,
    });

    if (!res.ok || !res.body) {
      throw new Error(`代码生成请求失败 (HTTP ${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let htmlOut = "";
    let lastEmit = 0;

    const emitProgress = (force = false) => {
      const now = Date.now();
      if (!force && now - lastEmit < 320) return;
      lastEmit = now;
      const kb = (htmlOut.length / 1024).toFixed(1);
      this.emitEvent({
        type: "tool-status",
        turnId: params.turnId,
        toolName: "create_or_update_arcade_app",
        label: htmlOut.length > 0
          ? `正在现场编写《${params.title}》代码（${kb} KB）`
          : `正在构思《${params.title}》代码结构`,
        status: "running",
      });
    };

    emitProgress(true);

    const consumeLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") return;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string | null; reasoning_content?: string | null } }>;
        };
        const delta = parsed.choices?.[0]?.delta;
        if (typeof delta?.content === "string" && delta.content.length > 0) {
          htmlOut += delta.content;
          emitProgress();
        } else if (typeof delta?.reasoning_content === "string" && delta.reasoning_content.length > 0) {
          emitProgress();
        }
      } catch {
        // Ignore SSE keepalive chunks
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) consumeLine(line);
    }
    if (buffer.trim()) consumeLine(buffer);

    const clean = sanitizeGeneratedHtml(htmlOut);
    if (clean.length < 180) {
      throw new Error("生成的代码内容为空或过短");
    }
    return clean;
  }

  private async executeToolCall(params: {
    turnId: string;
    avatarId: string;
    toolName: string;
    args: Record<string, unknown>;
    roomContext: CompanionRoomContext;
    settings: ModelSettings;
    signal: AbortSignal;
  }): Promise<{ toolResult: Record<string, unknown>; emittedActions: CompanionEmbodiedAction[] }> {
    const { turnId, avatarId, toolName, args, roomContext, settings, signal } = params;
    if (toolName === "guide_to_library_book") {
      const catalog = roomContext.libraryContext?.catalogSample;
      const reqId = typeof args.book_id === "string" ? args.book_id.trim() : "";
      const reqTitle = typeof args.book_title === "string" ? args.book_title.trim() : "";
      const matched = resolveLibraryBookGuideTarget(catalog, reqId, reqTitle);
      if (!matched) {
        return {
          toolResult: {
            ok: false,
            error: `当前书架上没有找到《${reqTitle || reqId}》，请从真实在架书目里重新挑选一本。`,
          },
          emittedActions: [],
        };
      }
      const mood = (args.mood as CompanionExpressionMood | undefined) ?? "happy";
      const reason = typeof args.reason === "string" ? args.reason.trim().slice(0, 80) : undefined;
      const speech =
        typeof args.speech === "string" && args.speech.trim()
          ? args.speech.trim().slice(0, 40)
          : `《${matched.title}》就在这边书架上～`;
      const action: CompanionEmbodiedAction = {
        type: "guide_to_library_book",
        bookId: matched.id,
        bookTitle: matched.title,
        author: matched.author,
        reason,
        mood,
        speech,
      };
      return {
        toolResult: {
          ok: true,
          bookId: matched.id,
          bookTitle: matched.title,
          author: matched.author ?? "",
        },
        emittedActions: [action],
      };
    }

    if (toolName === "move_and_act") {
      const validSpots = new Set<CompanionRoomSpotId>([
        "chair",
        "beanbag",
        "bed",
        "chess_table",
        "pinboard",
        "tv_spot",
        "dog",
      ]);
      const spot = validSpots.has(args.spot as CompanionRoomSpotId)
        ? (args.spot as CompanionRoomSpotId)
        : "chair";
      const mood = args.mood as CompanionExpressionMood | undefined;
      const speech = typeof args.speech === "string" ? args.speech.trim().slice(0, 60) : undefined;
      const action: CompanionEmbodiedAction = { type: "move_and_act", spot, mood, speech };
      return {
        toolResult: { ok: true, movedTo: spot },
        emittedActions: [action],
      };
    }

    if (toolName === "control_study_room") {
      const nightMode = typeof args.night_mode === "boolean" ? args.night_mode : undefined;
      const neonPreset =
        args.neon_preset === "cyber" ||
        args.neon_preset === "warm" ||
        args.neon_preset === "matcha" ||
        args.neon_preset === "aurora"
          ? args.neon_preset
          : undefined;
      const musicAction =
        args.music_action === "play" ||
        args.music_action === "pause" ||
        args.music_action === "toggle"
          ? args.music_action
          : undefined;
      const action: CompanionEmbodiedAction = {
        type: "control_study_room",
        nightMode,
        neonPreset,
        musicAction,
      };
      return {
        toolResult: { ok: true, applied: action },
        emittedActions: [action],
      };
    }

    if (toolName === "open_board_game") {
      const game: CompanionBoardGameType =
        args.game === "xiangqi" || args.game === "chess" ? args.game : "gomoku";
      const difficulty: CompanionBoardGameDifficulty =
        args.difficulty === "casual" || args.difficulty === "sharp" ? args.difficulty : "normal";
      const openingLine =
        typeof args.opening_line === "string" ? args.opening_line.trim().slice(0, 60) : undefined;
      const action: CompanionEmbodiedAction = {
        type: "open_board_game",
        game,
        difficulty,
        openingLine,
      };
      return {
        toolResult: { ok: true, openedGame: game, difficulty },
        emittedActions: [action],
      };
    }

    if (toolName === "create_or_update_arcade_app") {
      const appId =
        typeof args.app_id === "string" && args.app_id.trim() ? args.app_id.trim() : undefined;
      const existingApp = appId ? this.store.getArcadeApp(appId) : null;
      const title = String(args.title ?? existingApp?.title ?? "书房自制小游戏").trim() || "书房自制小游戏";
      const description = String(args.description ?? existingApp?.description ?? "").trim();
      const category: CompanionArcadeCategory =
        args.category === "scene" || args.category === "tool"
          ? args.category
          : existingApp?.category ?? "game";
      const mountTarget: CompanionArcadeMount =
        args.mount_target === "tabletop"
          ? "tabletop"
          : args.mount_target === "monitor"
            ? "monitor"
            : existingApp?.mountTarget ?? "monitor";

      const inlineHtml = typeof args.html_code === "string" ? args.html_code.trim() : "";
      const hasCompleteInlineHtml =
        inlineHtml.length >= 260 && /<\/html>/i.test(inlineHtml);

      const htmlCode = hasCompleteInlineHtml
        ? sanitizeGeneratedHtml(inlineHtml)
        : await this.streamArcadeHtmlCodegen({
            turnId,
            settings,
            title,
            description: description || `${title} — 书房伙伴现场制作`,
            category,
            designSpec:
              String(args.design_spec ?? "").trim() ||
              `制作一款精美、高可玩性、操作直观的单文件 HTML5 ${title}，带粒子特效、实时计分与重开功能。`,
            existingHtml: existingApp?.htmlCode ?? null,
            signal,
          });

      const saved = this.store.saveArcadeApp({
        id: appId,
        title,
        description: description || `${title} — 书房伙伴现场制作`,
        category,
        mountTarget,
        htmlCode,
        createdByAvatar: avatarId,
      });
      const action: CompanionEmbodiedAction = {
        type: "arcade_app_saved",
        app: saved,
        autoLaunch: true,
        mount: mountTarget,
      };
      return {
        toolResult: {
          ok: true,
          appId: saved.id,
          title: saved.title,
          version: saved.version,
          mountTarget: saved.mountTarget,
        },
        emittedActions: [action],
      };
    }

    if (toolName === "launch_arcade_app") {
      const appId = String(args.app_id ?? "").trim();
      const found = this.store.getArcadeApp(appId);
      if (!found) {
        throw new Error(`未找到游戏柜应用: ${appId}`);
      }
      this.store.incrementArcadePlayCount(appId);
      const mount: CompanionArcadeMount | undefined =
        args.mount === "monitor" || args.mount === "tabletop" ? args.mount : found.mountTarget;
      const action: CompanionEmbodiedAction = { type: "launch_arcade_app", appId, mount };
      return {
        toolResult: { ok: true, launched: found.title },
        emittedActions: [action],
      };
    }

    if (toolName === "remember_moment") {
      const kind: CompanionMemoryKind =
        args.kind === "preference" ||
        args.kind === "shared_moment" ||
        args.kind === "game_rivalry" ||
        args.kind === "note"
          ? args.kind
          : "note";
      const fact = String(args.fact ?? "").trim();
      const salience = typeof args.salience === "number" ? args.salience : 6;
      const memory = this.store.upsertMemory({ avatarId, kind, fact, salience });
      const action: CompanionEmbodiedAction = { type: "memory_saved", memory };
      return {
        toolResult: { ok: true, memoryId: memory.id },
        emittedActions: [action],
      };
    }

    return { toolResult: { ok: false, error: `Unknown tool: ${toolName}` }, emittedActions: [] };
  }

  /**
   * Graceful deterministic offline behavior when user hasn't configured an LLM API key yet.
   * Ensures board games, room roaming, lighting, and a sample generated arcade game still work out-of-the-box!
   */
  private runOfflineEmbodiedFallback(
    turnId: string,
    avatarId: string,
    text: string,
    roomContext?: CompanionRoomContext,
  ): void {
    const persona = getCompanionPersona(avatarId);
    const actions: CompanionEmbodiedAction[] = [];
    let reply = "";

    if (roomContext?.scene === "library") {
      const catalog = roomContext.libraryContext?.catalogSample ?? [];
      const quoted = text.match(/《([^》]+)》/)?.[1];
      const byName =
        (quoted ? resolveLibraryBookGuideTarget(catalog, undefined, quoted) : null) ??
        catalog.find((b) => text.toLowerCase().includes(b.title.toLowerCase())) ??
        (/推荐|挑一本|找书|看什么|哪本|带我/.test(text) && catalog.length > 0
          ? catalog[Math.floor(Math.random() * Math.min(12, catalog.length))]
          : null);
      if (byName) {
        actions.push({
          type: "guide_to_library_book",
          bookId: byName.id,
          bookTitle: byName.title,
          author: byName.author,
          mood: "happy",
          speech: `跟我来，《${byName.title}》就在这边！`,
        });
        reply = `走，我带你过去看看《${byName.title}》${byName.author ? `（${byName.author}）` : ""}！我已经点亮它所在的书架了，直接点书就能拿起来翻阅～`;
      } else {
        reply = `我是${persona.name}，正陪你在阳光书店里逛呢～可以直接让我「推荐一本书」或者说「带我找《书名》」，配置模型 API 后还能和你深度聊馆内每本书的看点！`;
      }

      for (const action of actions) {
        this.emitEvent({ type: "action", turnId, action });
      }
      this.emitEvent({ type: "delta", turnId, text: reply });
      const savedMsg = this.store.appendMessage({
        avatarId,
        role: "assistant",
        content: reply,
        actions,
      });
      this.emitEvent({ type: "turn-done", turnId, message: savedMsg });
      return;
    }

    if (/五子棋/.test(text)) {
      actions.push({ type: "open_board_game", game: "gomoku", difficulty: "normal" });
      reply = "五子棋走起！我已经把茶几棋盘铺好啦，你先落黑子～";
    } else if (/中国象棋|象棋/.test(text) && !/国际象棋/.test(text)) {
      actions.push({ type: "open_board_game", game: "xiangqi", difficulty: "normal" });
      reply = "来一盘中国象棋！楚河汉界摆好了，红方先走，请赐教。";
    } else if (/国际象棋|chess/i.test(text)) {
      actions.push({ type: "open_board_game", game: "chess", difficulty: "normal" });
      reply = "国际象棋安排上！你执白先开局，看看这盘谁能先将军。";
    } else if (/下棋/.test(text)) {
      actions.push({ type: "move_and_act", spot: "chess_table", mood: "playful" });
      reply = "我先坐到茶几边等你啦！想下五子棋、中国象棋还是国际象棋？直接点名就行～";
    } else if (/贪吃蛇|写个.*游戏|做个.*游戏|小游戏|打砖块|俄罗斯方块|2048/.test(text)) {
      const saved = this.store.saveArcadeApp({
        title: "霓虹书房贪吃蛇",
        description: "内置离线体验版霓虹贪吃蛇，配置模型 API 后可让伙伴现写任意新游戏",
        category: "game",
        mountTarget: "monitor",
        htmlCode: buildOfflineNeonSnakeHtml(),
        createdByAvatar: avatarId,
      });
      actions.push({
        type: "arcade_app_saved",
        app: saved,
        autoLaunch: true,
        mount: "monitor",
      });
      reply =
        "先把我压箱底的「霓虹书房贪吃蛇」装进游戏柜给你玩！等你在右上角设置里填好模型 API Key，不管你想玩什么奇思妙想的小游戏，我都能现场给你敲代码做出来。";
    } else if (/豆袋/.test(text)) {
      actions.push({ type: "move_and_act", spot: "beanbag", mood: "relaxed" });
      reply = "好嘞，我去蓝色豆袋上窝着歇会儿～";
    } else if (/床/.test(text)) {
      actions.push({ type: "move_and_act", spot: "bed", mood: "relaxed" });
      reply = "走，去床边坐着喘口气。";
    } else if (/狗|金毛|可乐/.test(text)) {
      actions.push({ type: "move_and_act", spot: "dog", mood: "happy" });
      reply = "我去蹲下揉揉可乐的毛绒大耳朵！";
    } else if (/书桌|回来/.test(text)) {
      actions.push({ type: "move_and_act", spot: "chair", mood: "neutral" });
      reply = "坐回书桌前啦，随时陪你。";
    } else if (/夜|关灯|霓虹/.test(text)) {
      actions.push({ type: "control_study_room", nightMode: true, neonPreset: "aurora" });
      reply = "帮你把书房切到静夜极光模式啦，这个氛围是不是更舒服？";
    } else if (/白天|开灯|阳光/.test(text)) {
      actions.push({ type: "control_study_room", nightMode: false });
      reply = "拉开窗帘切回晴蓝白昼光影咯！";
    } else {
      reply = `我是${persona.name}呀～现在还没连上模型 API，所以我先只能响应「下五子棋 / 象棋 / 国际象棋」「去豆袋 / 床边 / 摸可乐」「切白天 / 静夜」或者「写个贪吃蛇」这些书房动作。去设置里填上 API Key，就能跟我畅聊并让我现场写任意游戏啦！`;
    }

    for (const action of actions) {
      this.emitEvent({ type: "action", turnId, action });
    }
    this.emitEvent({ type: "delta", turnId, text: reply });
    const savedMsg = this.store.appendMessage({
      avatarId,
      role: "assistant",
      content: reply,
      actions,
    });
    this.emitEvent({ type: "turn-done", turnId, message: savedMsg });
  }
}
