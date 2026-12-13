import type { OfficialBridge } from "@app/types/desktop/official";

export type Session = { user: { id: string; email: string; aiInvited: boolean }; csrf: string };
export type Providers = { email: boolean; google: boolean };
export type Platform = "darwin" | "win32" | "linux";
export interface Device {
  id: string;
  kind: "desktop" | "web";
  platform: Platform | null;
  current: boolean;
  createdAt: string;
  expiresAt: string;
}
export type Wallet = Awaited<ReturnType<OfficialBridge["wallet"]>>;

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Request failed");
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: { body?: unknown; csrf?: string; idempotencyKey?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const { body, csrf, idempotencyKey, signal } = options;
  const timeout = AbortSignal.timeout(15000);
  const response = await fetch("/v1/web/" + path, {
    credentials: "same-origin",
    mode: "same-origin",
    redirect: "error",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    method: body === undefined ? "GET" : "POST",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: {
      Accept: "application/json",
      ...(body !== undefined && { "Content-Type": "application/json" }),
      ...(csrf && { "x-csrf-token": csrf }),
      ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new ApiError(response.status);
  if (response.status === 204) {
    if (body === undefined) throw new ApiError(502);
    return undefined as T;
  }
  return response.json();
}

function checkedSession(value: Session) {
  const user = value?.user;
  if (typeof value?.csrf !== "string" || !value.csrf || typeof user?.email !== "string" || !user.email ||
    typeof user.id !== "string" || !user.id || typeof user.aiInvited !== "boolean") throw new ApiError(502);
  return value;
}

function checkedItems<T extends { id: string }>(value: { items: T[] }) {
  if (!Array.isArray(value?.items) || value.items.some(item => typeof item?.id !== "string")) throw new ApiError(502);
  return value;
}

export const api = {
  async session(signal: AbortSignal) {
    try {
      return checkedSession(await request<Session>("session/", { signal }));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
  async providers(signal: AbortSignal): Promise<Providers> {
    // Let Resource offer a retry instead of inventing an email option when the
    // provider endpoint times out or returns an incomplete response.
    const providers = await request<Partial<Providers>>("providers/", { signal });
    if (typeof providers?.email !== "boolean" || typeof providers.google !== "boolean")
      throw new ApiError(502);
    return { email: providers.email, google: providers.google };
  },
  startGoogle: (returnTo: string) => request<{ url: unknown }>("google/start/", { body: { returnTo } }),
  code: (email: string) => request("code/", { body: { email } }),
  verify: (email: string, code: string) => request<Session>("verify/", { body: { email, code } }).then(checkedSession),
  logout: (csrf: string) => request("logout/", { body: {}, csrf }),
  authorization: (requestId: string, signal: AbortSignal) =>
    request<{ platform: Platform }>("authorize/?request=" + encodeURIComponent(requestId), { signal }),
  decide: (requestId: string, decision: "allow" | "deny", csrf: string) =>
    request<{ redirectUri: unknown }>("authorize/", { body: { requestId, decision }, csrf }),
  devices: (signal: AbortSignal) => request<{ items: Device[] }>("devices/", { signal }).then(checkedItems<Device>),
  revoke: (id: string, csrf: string) => request("devices/revoke/", { body: { id }, csrf }),
  async wallet(signal?: AbortSignal, cursor?: string) {
    const value = await request<Wallet>("wallet/" + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""), { signal });
    checkedItems({ items: value?.entries });
    return value;
  },
  redeem: (code: string, csrf: string, idempotencyKey: string) =>
    request("wallet/redeem/", { body: { code }, csrf, idempotencyKey }),
};
