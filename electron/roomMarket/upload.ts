import { createHash } from "node:crypto";
import { MAX_ROOM_BYTES } from "./package";

type ReaderFetch = (path: string, init?: RequestInit, accountId?: string) => Promise<Response>;

const signedName = /^\d{13}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.zip\?token=[\w.-]{1,8192}$/;
const maxLegacyBytes = 4 * 1024 * 1024;

async function json(response: Response) {
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) throw new Error(typeof data?.message === "string" ? data.message : "投稿服务暂时不可用");
  if (!data || typeof data !== "object") throw new Error("投稿服务响应无效");
  return data;
}

// Only the authenticated API chooses the project and bucket. The signed
// request itself carries neither the desktop session nor the submission data.
async function putZip(uploadUrl: unknown, projectRef: unknown, bucket: unknown, zip: Uint8Array) {
  const invalid = new Error("书房直传地址无效");
  if (
    typeof uploadUrl !== "string" ||
    typeof projectRef !== "string" || !/^[a-z0-9]{20}$/.test(projectRef) ||
    typeof bucket !== "string" || !/^[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?$/.test(bucket)
  ) throw invalid;
  const prefix = `https://${projectRef}.supabase.co/storage/v1/object/upload/sign/${bucket}/staging/`;
  if (!uploadUrl.startsWith(prefix) || !signedName.test(uploadUrl.slice(prefix.length))) throw invalid;
  const expected = bucket + "/staging/" + uploadUrl.slice(prefix.length).split("?")[0];
  try {
    const response = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/zip", "Cache-Control": "no-store", "x-upsert": "false" },
      body: new Uint8Array(zip),
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(90_000),
    });
    if (response.ok && (await json(response)).Key === expected) return;
  } catch {
    // Never surface a signed URL or upstream diagnostics through renderer IPC.
  }
  throw new Error("书房文件上传失败，请稍后重试");
}

// Return the final request for the existing /v1/submissions idempotency path.
export async function prepareSubmission(
  readerFetch: ReaderFetch,
  accountId: string,
  requestId: string,
  meta: object,
  zip: Uint8Array,
  local: boolean,
): Promise<RequestInit> {
  if (!zip.byteLength || zip.byteLength > MAX_ROOM_BYTES) throw new Error("书房包大小需在 24 MiB 内");
  const headers = {
    "Idempotency-Key": requestId,
    "X-Submission-Meta": Buffer.from(JSON.stringify(meta)).toString("base64url"),
  };
  const response = await readerFetch("/v1/submissions/capabilities", undefined, accountId);
  const legacy = response.status === 404 || response.status === 405;
  if (legacy && !local && zip.byteLength > maxLegacyBytes)
    throw new Error("当前投稿服务暂不支持大文件，请稍后重试");
  const capabilities: Record<string, unknown> = legacy ? { upload: "inline", maxBytes: MAX_ROOM_BYTES } : await json(response);
  if (typeof capabilities.maxBytes !== "number" || !Number.isSafeInteger(capabilities.maxBytes) || capabilities.maxBytes < zip.byteLength)
    throw new Error("书房大小超过投稿服务限制");
  if (capabilities.upload === "inline")
    return {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/zip" },
      body: new Uint8Array(zip),
    };
  if (capabilities.upload !== "supabase-signed-v1") throw new Error("当前投稿方式暂不支持，请升级点点读书");
  const post = (body: object): RequestInit => ({
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const sha256 = createHash("sha256").update(zip).digest("hex");
  const signed = await json(await readerFetch("/v1/submissions/upload", post({ bytes: zip.byteLength, sha256 }), accountId));
  if (typeof signed.ticket !== "string" || !signed.ticket || signed.ticket.length > 1024)
    throw new Error("书房上传凭证无效");
  await putZip(signed.uploadUrl, capabilities.projectRef, capabilities.bucket, zip);
  return post({ ticket: signed.ticket });
}
