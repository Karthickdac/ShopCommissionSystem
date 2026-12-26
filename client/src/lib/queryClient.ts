import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { newIdempotencyKey } from "@/types/api";

export { newIdempotencyKey };

/** Structured API error: { error, code?, upgradeUrl? } from the backend. */
export class ApiError extends Error {
  status: number;
  code?: string;
  upgradeUrl?: string;
  constructor(status: number, message: string, code?: string, upgradeUrl?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.upgradeUrl = upgradeUrl;
  }
  get isPlanLimit() {
    return this.code === "PLAN_LIMIT" || this.code === "FEATURE_NOT_IN_PLAN";
  }
  get isSubscriptionBlocked() {
    return this.code === "SUBSCRIPTION_SUSPENDED" || this.status === 402;
  }
}

/** Last plan/subscription enforcement error, for the subscription banner. */
export interface UpgradeErrorInfo {
  message: string;
  code?: string;
  upgradeUrl: string;
  at: number;
}
let lastUpgradeError: UpgradeErrorInfo | null = null;
export const getLastUpgradeError = () => lastUpgradeError;
export function clearLastUpgradeError() {
  lastUpgradeError = null;
}

const PUBLIC_PATHS = ["/", "/auth", "/pricing", "/signup"];
let redirectingToLogin = false;
export function handleUnauthorized() {
  if (typeof window === "undefined" || redirectingToLogin) return;
  // Public marketing/auth pages must never bounce to /auth on a stray 401.
  if (PUBLIC_PATHS.includes(window.location.pathname)) return;
  redirectingToLogin = true;
  queryClient.setQueryData(["/api/user"], null);
  window.location.replace("/auth");
}

async function parseError(res: Response): Promise<ApiError> {
  const text = await res.text().catch(() => "");
  let message = res.statusText || `Request failed (${res.status})`;
  let code: string | undefined;
  let upgradeUrl: string | undefined;
  if (text) {
    try {
      const body = JSON.parse(text) as Record<string, unknown>;
      message = String(body.error ?? body.message ?? message);
      code = typeof body.code === "string" ? body.code : undefined;
      upgradeUrl = typeof body.upgradeUrl === "string" ? body.upgradeUrl : undefined;
    } catch {
      // Legacy plain-text errors: keep the "status: text" shape some UI parses.
      message = `${res.status}: ${text}`;
    }
  }
  return new ApiError(res.status, message, code, upgradeUrl);
}

function noteEnforcementError(err: ApiError) {
  if ((err.status === 402 || err.status === 403) && (err.upgradeUrl || err.code)) {
    lastUpgradeError = {
      message: err.message,
      code: err.code,
      upgradeUrl: err.upgradeUrl ?? "/billing",
      at: Date.now(),
    };
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("saas:upgrade-required", { detail: lastUpgradeError }));
    }
  }
}

async function throwIfResNotOk(res: Response, suppressUnauthorizedRedirect = false) {
  if (!res.ok) {
    const err = await parseError(res);
    if (res.status === 401 && !suppressUnauthorizedRedirect) handleUnauthorized();
    noteEnforcementError(err);
    throw err;
  }
}

export interface ApiRequestOptions {
  /** Pass a stable key to make retries of the same attempt idempotent. */
  idempotencyKey?: string;
  headers?: Record<string, string>;
  /** Login/signup: a 401/409 is a form error, not a session expiry. */
  suppressUnauthorizedRedirect?: boolean;
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown,
  options?: ApiRequestOptions,
): Promise<Response> {
  const isWrite = !["GET", "HEAD"].includes(method.toUpperCase());
  const headers: Record<string, string> = { ...(options?.headers ?? {}) };
  if (data) headers["Content-Type"] = "application/json";
  // Money-creating endpoints dedupe on this header server-side.
  if (isWrite && /\/(sales|collections|supplier-payments|online-payments|payments)(\/|$|\?)/.test(url)) {
    headers["Idempotency-Key"] = options?.idempotencyKey ?? newIdempotencyKey();
  } else if (options?.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }
  const res = await fetch(url, {
    method,
    headers,
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
  });
  await throwIfResNotOk(res, options?.suppressUnauthorizedRedirect);
  return res;
}

/** Convenience: apiRequest + JSON body. */
export async function apiJson<T = unknown>(
  method: string,
  url: string,
  data?: unknown,
  options?: ApiRequestOptions,
): Promise<T> {
  const res = await apiRequest(method, url, data, options);
  return (await res.json().catch(() => null)) as T;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    const res = await fetch(queryKey.join("/") as string, { credentials: "include" });
    if (res.status === 401) {
      if (unauthorizedBehavior === "returnNull") return null;
      handleUnauthorized();
    }
    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
      retry: false,
    },
    mutations: { retry: false },
  },
});
