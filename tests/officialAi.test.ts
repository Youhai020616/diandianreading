import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OfficialAsk } from "../src/types/desktop/official";
import { registerOfficialIpc } from "../electron/cloud/official";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  state: { mainWindow: null as unknown },
  sessionEnd: () => {},
  request: vi.fn(),
}));
vi.mock("../electron/appState", () => ({
  state: mocks.state,
  ipc: {
    handle: (channel: string, callback: (...args: unknown[]) => unknown) => mocks.handlers.set(channel, callback),
  },
}));
vi.mock("../electron/cloud/session", () => ({
  readerFetch: mocks.request,
  cloudOrigin: () => "https://cloud.example.test",
  onSessionEnd: (fn: () => void) => {
    mocks.sessionEnd = fn;
  },
}));

function setup() {
  const wc = Object.assign(new EventEmitter(), { isDestroyed: () => false, send: vi.fn() });
  const win = { isDestroyed: () => false, webContents: wc };
  mocks.state.mainWindow = win;
  const runId = randomUUID();
  const input: OfficialAsk = {
    accountId: randomUUID(),
    clientTurnId: randomUUID(),
    modelId: "reader",
    question: "这句话如何理解？",
    priceVersion: "v1",
    maxMilliBeans: "4000",
  };
  mocks.request.mockImplementation(async (path: string, _: RequestInit, accountId: string) => {
    expect(accountId).toEqual(input.accountId);
    return Response.json(
      path === "/v1/ai/runs"
        ? { runId, runToken: "private-run-token" }
        : { runId, status: "settled", chargedMilliBeans: "1000" },
    );
  });
  const ask = (payload: OfficialAsk = input) => mocks.handlers.get("official:ask")!(win, payload);
  const stop = (turn: string) => mocks.handlers.get("official:stop")!(win, turn);
  return { wc, input, runId, ask, stop };
}

function deferred() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const output = () =>
  new Response('data: {"choices":[{"delta":{"content":"一段流式回答"}}]}\n\ndata: [DONE]\n\n', {
    headers: { "Content-Type": "text/event-stream" },
  });
beforeEach(() => {
  mocks.request.mockReset();
  registerOfficialIpc();
});
afterEach(() => {
  mocks.sessionEnd();
  vi.unstubAllGlobals();
});

describe("official AI trusted main-window handlers", () => {
  it("sends one explicit message, without hidden material, and keeps credentials out of IPC replies", async () => {
    const { ask, input, wc, runId } = setup();
    const send = vi.fn(async (_url: URL, _init: RequestInit) => output());
    vi.stubGlobal("fetch", send);
    const extra = {
      ...input,
      profile: "画像",
      history: "旧提问",
      apiKey: "custom-secret",
      url: "https://ignored.example.test",
    };
    const result = await ask(extra);
    const [url, init] = send.mock.calls[0]!;
    expect(url.href).toBe("https://cloud.example.test/v1/chat/completions");
    expect(JSON.parse(String(init.body))).toEqual({
      stream: true,
      model: "reader",
      messages: [{ role: "user", content: input.question }],
    });
    expect(JSON.stringify(mocks.request.mock.calls)).not.toContain(input.question);
    expect(mocks.request.mock.calls.at(-1)![0]).toBe("/v1/ai/runs/" + runId + "/finish");
    expect(JSON.stringify([wc.send.mock.calls, result])).not.toMatch(/private-run-token|custom-secret|旧提问|画像/);
    expect(wc.send).toHaveBeenCalledWith("official:delta", {
      clientTurnId: input.clientTurnId,
      text: "一段流式回答",
    });
  });

  it("blocks concurrent runs, rejects non-workspace callers, and drops delayed output after stop", async () => {
    const { ask, stop, wc, input, runId } = setup();
    const response = deferred();
    const fetchSpy = vi.fn(() => response.promise);
    vi.stubGlobal("fetch", fetchSpy);
    await expect(mocks.handlers.get("official:ask")!({}, input)).rejects.toThrow("阅读工作台");
    const running = ask();
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    await expect(ask()).rejects.toThrow("上一轮结算");
    stop(input.clientTurnId);
    response.resolve(output());
    await running;
    expect(wc.send).not.toHaveBeenCalled();
    expect(mocks.request.mock.calls.at(-1)![0]).toBe("/v1/ai/runs/" + runId + "/cancel");
    fetchSpy.mockResolvedValueOnce(output());
    const next = { ...input, clientTurnId: randomUUID() };
    const nextRun = ask(next);
    stop(input.clientTurnId);
    await nextRun;
    expect(wc.send).toHaveBeenCalledExactlyOnceWith("official:delta", {
      clientTurnId: next.clientTurnId,
      text: "一段流式回答",
    });
  });

  it("switching account during the stream discards delayed events and never settles as another reader", async () => {
    const { ask, wc } = setup();
    const response = deferred();
    const fetchSpy = vi.fn(() => response.promise);
    vi.stubGlobal("fetch", fetchSpy);
    const result = ask();
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledOnce());
    mocks.sessionEnd();
    response.resolve(output());
    await expect(result).rejects.toThrow("账号已切换");
    expect(wc.send).not.toHaveBeenCalled();
    expect(mocks.request).toHaveBeenCalledOnce();
  });
});
