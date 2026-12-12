import { createHash, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_ROOM_BYTES } from "../electron/roomMarket/package";
import { prepareSubmission } from "../electron/roomMarket/upload";

const account = randomUUID();
const requestId = randomUUID();
const meta = { author: "作者", license: "CC0-1.0", source: "自绘", confirmed: true };
const bytes = new Uint8Array([1, 2, 3, 4]);
const capabilities = {
  upload: "supabase-signed-v1",
  projectRef: "abcdefghijklmnopqrst",
  bucket: "rooms-test",
  maxBytes: MAX_ROOM_BYTES,
};
const name = Date.now() + "-" + randomUUID() + ".zip";
const key = capabilities.bucket + "/staging/" + name;
const uploadUrl = "https://" + capabilities.projectRef + ".supabase.co/storage/v1/object/upload/sign/" + key + "?token=mock.jwt.token";
const ticket = "opaque-ticket";
const signed = { uploadUrl, ticket };

afterEach(() => vi.unstubAllGlobals());

function api(config: object = capabilities, signature: object = signed) {
  return vi.fn(async (path: string, _init?: RequestInit, _account?: string) => {
    if (path === "/v1/submissions/capabilities") return Response.json(config);
    if (path === "/v1/submissions/upload") return Response.json(signature);
    throw new Error("unexpected URL");
  });
}

describe("书房直传", () => {
  it("只向指定临时对象发送 ZIP，向登录服务发送摘要与确认凭证，两次沿用同一账号和幂等键", async () => {
    const reader = api();
    const put = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ Key: key }));
    vi.stubGlobal("fetch", put);
    const zip = new Uint8Array(MAX_ROOM_BYTES);
    const init = await prepareSubmission(reader, account, requestId, meta, zip, false);
    expect(reader.mock.calls).toHaveLength(2);
    expect(reader.mock.calls[0]).toEqual(["/v1/submissions/capabilities", undefined, account]);
    const auth = reader.mock.calls[1]!;
    expect(auth[0]).toBe("/v1/submissions/upload");
    expect(auth[2]).toBe(account);
    expect(JSON.parse(String(auth[1]!.body))).toEqual({
      bytes: MAX_ROOM_BYTES, sha256: createHash("sha256").update(zip).digest("hex"),
    });
    expect(auth[1]!.headers).toEqual(init.headers);
    expect(init).toEqual({
      method: "POST",
      headers: {
        "Idempotency-Key": requestId,
        "X-Submission-Meta": Buffer.from(JSON.stringify(meta)).toString("base64url"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ticket }),
    });
    expect(put.mock.calls).toHaveLength(1);
    const [url, options] = put.mock.calls[0]!;
    expect(url).toBe(uploadUrl);
    expect(options.method).toBe("PUT");
    expect(options.credentials).toBe("omit");
    expect(options.redirect).toBe("error");
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.headers).toEqual({ "Content-Type": "application/zip", "Cache-Control": "no-store", "x-upsert": "false" });
    expect((options.body as Uint8Array).byteLength).toBe(zip.byteLength);
  });

  it("拒绝错误项目、错误桶、跳转、凭据、额外参数和非临时目录", async () => {
    const put = vi.fn();
    vi.stubGlobal("fetch", put);
    for (const url of [
      uploadUrl.replace("https:", "http:"),
      uploadUrl.replace(".co/", ".co.example/"),
      uploadUrl.replace("https://", "https://user:password@"),
      uploadUrl.replace(capabilities.projectRef, "z".repeat(20)),
      uploadUrl.replace(capabilities.bucket, "other-bucket"),
      uploadUrl.replace("staging/", "rooms/"),
      uploadUrl.replace("staging/", "staging/../"),
      uploadUrl.replace("staging/", "staging/%2e%2e/"),
      uploadUrl + "#fragment",
      uploadUrl + "&extra=bad",
      uploadUrl.split("?")[0],
    ]) {
      const reader = api(capabilities, { ticket, uploadUrl: url });
      await expect(prepareSubmission(reader, account, requestId, meta, bytes, false)).rejects.toThrow(/地址/);
    }
    expect(put).not.toHaveBeenCalled();
  });

  it("上传失败、重定向或回执路径异常时不确认，不外泄签名地址", async () => {
    const put = vi.fn()
      .mockRejectedValueOnce(new Error(uploadUrl))
      .mockResolvedValueOnce(Response.redirect("https://bad.example"))
      .mockResolvedValueOnce(Response.json({ Key: key + ".other" }));
    vi.stubGlobal("fetch", put);
    for (let index = 0; index < 3; index++)
      await expect(prepareSubmission(api(), account, requestId, meta, bytes, false)).rejects.toThrow(/^书房文件上传失败，请稍后重试$/);
  });

  it("仅兼容明确声明的普通上传或旧版的小文件及本机服务，未知能力和服务异常都不降级", async () => {
    const large = new Uint8Array(5 * 1024 * 1024);
    const legacy = vi.fn(async () => new Response(null, { status: 404 }));
    const put = vi.fn();
    vi.stubGlobal("fetch", put);
    await expect(prepareSubmission(legacy, account, requestId, meta, large, false)).rejects.toThrow(/大文件/);
    await expect(prepareSubmission(api({ ...capabilities, upload: "unknown" }), account, requestId, meta, bytes, false)).rejects.toThrow();
    await expect(prepareSubmission(async () => new Response(null, { status: 503 }), account, requestId, meta, bytes, false)).rejects.toThrow();
    const compatible = api({ upload: "inline", maxBytes: MAX_ROOM_BYTES });
    for (const [reader, zip, local] of [[legacy, bytes, false], [legacy, large, true], [compatible, large, false]] as const) {
      const init = await prepareSubmission(reader, account, requestId, meta, zip, local);
      expect(new Headers(init.headers).get("content-type")).toBe("application/zip");
      expect((init.body as Uint8Array).byteLength).toBe(zip.byteLength);
    }
    expect(put).not.toHaveBeenCalled();
  });
});
