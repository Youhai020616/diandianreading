import { randomUUID } from "node:crypto";
import type { BrowserWindow } from "electron";
import type { Balance, OfficialAsk, OfficialModel, OfficialRun } from "../../src/types/desktop/official";
import { ipc, state } from "../appState";
import { cloudOrigin, onSessionEnd, readerFetch } from "./session";

function mainOnly(win: BrowserWindow) {
  if (win !== state.mainWindow || win.isDestroyed()) throw new Error("仅可从阅读工作台使用官方 AI");
}

function id(value: string) {
  if (typeof value !== "string" || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value))
    throw new Error("记录编号无效");
  return value;
}

async function check(response: Response) {
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string;
      error?: { message?: string };
    } | null;
    throw new Error(body?.message || body?.error?.message || "书豆服务暂时不可用");
  }
}

let sessionEpoch = 0;

async function read<T>(accountId: string, path: string, body?: object, key: string = randomUUID()): Promise<T> {
  const epoch = sessionEpoch;
  const res = await readerFetch(
    path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": key },
          body: JSON.stringify(body),
        }
      : {},
    id(accountId),
  );
  await check(res);
  const result = (await res.json()) as T;
  if (epoch !== sessionEpoch) throw new Error("账号已切换");
  return result;
}

async function* deltas(res: Response) {
  await check(res);
  if (!res.body || !res.headers.get("content-type")?.startsWith("text/event-stream"))
    throw new Error("官方 AI 暂不可用");
  let rest = "";
  const decoder = new TextDecoder();
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { value: chunk, done } = await reader.read();
      if (done) break;
      rest += decoder.decode(chunk, { stream: true });
      const lines = rest.split("\n");
      rest = lines.pop()!;
      if (rest.length > 128000) throw new Error("响应格式错误");
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        const frame = JSON.parse(data);
        if (frame.error) throw new Error("生成中断，请查看结算明细");
        const content = frame.choices?.[0]?.delta?.content;
        if (typeof content === "string" && content) yield content;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  throw new Error("回答未完整接收");
}

// This path deliberately does not enter the BYOK harness. No chat history,
// attachments, local credentials, profile, tools or page content are read.
export function registerOfficialIpc() {
  let active: { turn: string; abort: AbortController } | null = null;
  onSessionEnd(() => {
    sessionEpoch++;
    active?.abort.abort();
  });

  ipc.handle("official:wallet", (win, accountId: string, cursor?: string | null) => {
    mainOnly(win);
    return read(accountId, "/v1/wallet/entries" + (cursor ? "?cursor=" + id(cursor) : ""));
  });
  ipc.handle("official:redeem", (win, accountId: string, code: string) => {
    mainOnly(win);
    if (typeof code !== "string" || !/^[a-f\d]{32}$/i.test(code.trim())) throw new Error("请输入完整的 32 位兑换码");
    return read(accountId, "/v1/wallet/redeem", { code: code.trim() });
  });
  ipc.handle("official:models", async (win, accountId: string) => {
    mainOnly(win);
    const [wallet, price] = await Promise.all([
      read<Balance>(accountId, "/v1/wallet"),
      read<{ aiInvited: boolean; models: OfficialModel[] }>(accountId, "/v1/ai/models"),
    ]);
    return { ...wallet, ...price };
  });
  ipc.handle("official:run", (win, accountId: string, runId: string) => {
    mainOnly(win);
    return read(accountId, "/v1/ai/runs/" + id(runId));
  });
  ipc.handle("official:stop", (win, turn: string) => {
    mainOnly(win);
    if (active && active.turn === id(turn)) active.abort.abort();
  });
  ipc.handle("official:ask", async (win, input: OfficialAsk) => {
    mainOnly(win);
    if (active) throw new Error("请等待上一轮结算");
    const { question, accountId, clientTurnId, modelId, priceVersion, maxMilliBeans } = input;
    if (
      typeof question !== "string" ||
      !question.trim() ||
      question.length > 24000 ||
      typeof modelId !== "string" ||
      typeof priceVersion !== "string" ||
      !/^[1-9]\d{0,8}$/.test(maxMilliBeans)
    )
      throw new Error("请检查本轮输入和上限");
    const startEpoch = sessionEpoch;
    const abort = new AbortController();
    const cancel = () => abort.abort();
    active = { turn: id(clientTurnId), abort };
    const wc = win.webContents;
    wc.once("destroyed", cancel);
    wc.once("did-start-navigation", cancel);
    try {
      const run = await read<{ runToken?: string; runId: string }>(
        accountId,
        "/v1/ai/runs",
        {
          clientTurnId,
          modelId,
          priceVersion,
          maxMilliBeans,
          scene: "ask",
        },
        clientTurnId,
      );
      const path = "/v1/ai/runs/" + id(run.runId);
      if (!run.runToken) return { run: await read<OfficialRun>(accountId, path) };
      const callId = clientTurnId;
      let warning: string | undefined;
      try {
        abort.signal.throwIfAborted();
        const res = await fetch(new URL("/v1/chat/completions", cloudOrigin()), {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(135000)]),
          headers: {
            Authorization: "Bearer " + run.runToken,
            "Content-Type": "application/json",
            "X-Call-Id": callId,
            "Idempotency-Key": callId,
            Accept: "text/event-stream",
          },
          body: JSON.stringify({
            model: modelId,
            stream: true,
            messages: [{ role: "user", content: question.trim() }],
          }),
        });
        for await (const text of deltas(res)) {
          if (abort.signal.aborted || wc.isDestroyed() || state.mainWindow !== win) break;
          wc.send("official:delta", { clientTurnId, text });
        }
      } catch (error) {
        warning = abort.signal.aborted
          ? "本轮已停止"
          : error instanceof Error && !(error instanceof SyntaxError)
            ? error.message
            : "生成未完成";
      }
      if (startEpoch !== sessionEpoch) throw new Error("账号已切换");
      if (abort.signal.aborted) warning = "本轮已停止";
      const closed = await read<OfficialRun>(accountId, path + (abort.signal.aborted ? "/cancel" : "/finish"), {});
      return { run: closed, warning };
    } finally {
      wc.off("destroyed", cancel);
      wc.off("did-start-navigation", cancel);
      active = null;
    }
  });
}
