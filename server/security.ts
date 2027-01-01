import { AsyncLocalStorage } from "async_hooks";
import { scrypt, randomBytes, timingSafeEqual, createHmac } from "crypto";
import { promisify } from "util";
import type { Request, Response, NextFunction } from "express";

// ---------------------------------------------------------------------------
// Secrets: fail fast in production, ephemeral (with warning) in development.
// No hardcoded fallback values anywhere.
// ---------------------------------------------------------------------------
const ephemeral = new Map<string, string>();
export function requireSecret(name: "SESSION_SECRET" | "ENCRYPTION_KEY"): string {
  const v = process.env[name];
  if (v && v.length >= 16) return v;
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `${name} must be set (min 16 chars) in production. Refusing to start with a fallback secret.`,
    );
  }
  if (!ephemeral.has(name)) {
    ephemeral.set(name, randomBytes(32).toString("hex"));
    console.warn(
      `[security] ${name} not set; generated an ephemeral dev secret. Sessions/encrypted data will not survive restart.`,
    );
  }
  return ephemeral.get(name)!;
}

// ---------------------------------------------------------------------------
// Passwords (scrypt). No plaintext fallback: legacy plaintext rows cannot log
// in and must be reset by an admin (see POST /api/users / PATCH password).
// ---------------------------------------------------------------------------
const scryptAsync = promisify(scrypt);
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const buf = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${buf.toString("hex")}.${salt}`;
}
export function isHashedPassword(stored: string): boolean {
  const [h, salt] = (stored || "").split(".");
  return !!salt && /^[0-9a-f]+$/i.test(h) && h.length === 128;
}
export async function comparePasswords(supplied: string, stored: string): Promise<boolean> {
  if (!isHashedPassword(stored)) return false;
  const [hashed, salt] = stored.split(".");
  const hashedBuf = Buffer.from(hashed, "hex");
  const suppliedBuf = (await scryptAsync(supplied, salt, 64)) as Buffer;
  return hashedBuf.length === suppliedBuf.length && timingSafeEqual(hashedBuf, suppliedBuf);
}

// ---------------------------------------------------------------------------
// Response sanitizers — password / provider secrets never leave the server.
// ---------------------------------------------------------------------------
export function sanitizeUser<T extends Record<string, any>>(user: T): Omit<T, "password"> {
  if (!user) return user;
  const { password: _pw, ...rest } = user as any;
  return rest;
}
export function sanitizeShop<T extends Record<string, any>>(shop: T): T {
  if (!shop) return shop;
  const {
    // Legacy provider credential fields: never exposed, even if an old
    // DB row still carries them.
    whatsappApiKey: _a,
    whatsappAccessToken: _b,
    whatsappInstanceId: _i,
    // Deprecated legacy per-shop subscription fields: never exposed.
    subscriptionType: _st,
    subscriptionExpiresAt: _se,
    maxUsers: _mu,
    currentUserCount: _cuc,
    ...rest
  } = shop as any;
  return {
    ...rest,
    whatsappConfigured: (shop as any).whatsappProvider === "whatsapp_web" && Boolean((shop as any).whatsappEnabled),
  };
}
export function publicShop(shop: any) {
  return {
    id: shop.id,
    name: shop.name,
    tamilName: shop.tamilName,
    city: shop.city ?? null,
    isActive: shop.isActive,
  };
}

// ---------------------------------------------------------------------------
// Roles / tenant + shop access.
// Platform super-admin (Karthick) is users.is_platform_admin, env-seeded and
// separate from tenant admins. The legacy super_admin/superadmin roles confer
// NO cross-tenant access after the SaaS migration (demoted to admin there);
// isLegacySuperRole exists only to reject/strip those roles on write paths.
// ---------------------------------------------------------------------------
export const isLegacySuperRole = (role?: string | null) =>
  role === "super_admin" || role === "superadmin";
export const isPlatformAdmin = (
  userOrCtx?: { isPlatformAdmin?: boolean | null } | null,
) => Boolean(userOrCtx?.isPlatformAdmin);
export const ADMIN_ROLES = ["admin"];
export const MANAGER_ROLES = [...ADMIN_ROLES, "manager"];
export const FINANCE_ROLES = [...MANAGER_ROLES, "accountant"];
export const TENANT_ROLES = ["admin", "manager", "accountant", "cashier", "salesman", "purchase", "collection", "viewer"];

export interface RequestContext {
  userId: number;
  role: string;
  /** Tenant from the DB user (never client input). Null only for platform
   *  admin with no tenant shop selected. */
  tenantId: number | null;
  isPlatformAdmin: boolean;
  /** Effective shop for this request; null = none selected (platform) or
   *  tenant user not assigned a shop. Business routes require a shop. */
  shopId: number | null;
  /** Shops the user may access, already intersected with tenant shops. */
  accessibleShopIds: number[];
  // Entitlements snapshot for the effective tenant (filled by the guard).
  effectiveStatus?: string;
  isReadOnly?: boolean;
  features?: { multiShop: boolean; whatsappWeb: boolean; reportsPdf: boolean; ocr: boolean };
  planCode?: string | null;
}
export const requestContext = new AsyncLocalStorage<RequestContext>();
export const getContext = () => requestContext.getStore();

export function canAccessShopId(ctx: RequestContext, shopId: number): boolean {
  if (ctx.isPlatformAdmin) return ctx.shopId === shopId;
  return ctx.shopId === shopId || ctx.accessibleShopIds.includes(shopId);
}

/**
 * Effective shop: tenant users are pinned to their shop (or an explicitly
 * accessible same-tenant shop — the guard validates tenant membership before
 * this is trusted). Platform admin must explicitly select a tenant shop
 * (session selectedShopId, set via /api/select-shop); a shopId in
 * query/body/params never silently moves anyone.
 */
export function effectiveShopId(req: Request): number | null {
  // After the tenant guard resolves scope, its decision wins (shop admin
  // may select any own branch; consolidated handled by callers).
  const ctx = getContext();
  if (ctx?.shopId != null) return ctx.shopId;
  const user: any = req.user;
  if (!user) return null;
  const selected = (req.session as any)?.selectedShopId;
  const selectedId = selected != null ? parseInt(String(selected), 10) : NaN;
  if (isPlatformAdmin(user)) {
    return Number.isFinite(selectedId) ? selectedId : null;
  }
  const requestedRaw =
    (req.query as any)?.shopId ?? (req.body as any)?.shopId ?? (req.params as any)?.shopId;
  const requested = requestedRaw != null ? parseInt(String(requestedRaw), 10) : NaN;
  if (Number.isFinite(requested) && (user.accessibleShopIds || []).includes(requested)) {
    return requested;
  }
  if (Number.isFinite(selectedId) &&
      (selectedId === user.shopId || (user.accessibleShopIds || []).includes(selectedId))) {
    return selectedId;
  }
  return user.shopId ?? null;
}

// ---------------------------------------------------------------------------
// Money validation / rounding (2dp, finite, server-recomputed totals)
// ---------------------------------------------------------------------------
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
/** SaaS entitlement errors: {error, code, upgradeUrl:"/billing"}. */
export const subscriptionSuspendedError = () =>
  new HttpError(402, "Your subscription is suspended or expired. Renew to make changes; your data remains available to view and export.", "SUBSCRIPTION_SUSPENDED");
export const planLimitError = (what: string) =>
  new HttpError(402, `Plan limit reached for ${what}. Upgrade your plan to continue.`, "PLAN_LIMIT");
export const featureNotInPlanError = (feature: string) =>
  new HttpError(403, `${feature} is not included in your current plan. Upgrade to enable it.`, "FEATURE_NOT_IN_PLAN");
export function saasErrorBody(e: HttpError) {
  return { error: e.message, message: e.message, code: e.code, upgradeUrl: "/billing" };
}
export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const money = (n: number) => round2(n).toFixed(2);
export function numField(value: unknown, field: string, opts: { min?: number; max?: number; exclusiveMin?: boolean } = {}): number {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? ""));
  if (!Number.isFinite(n)) throw new HttpError(400, `${field} must be a finite number`);
  const min = opts.min ?? 0;
  if (opts.exclusiveMin ? n <= min : n < min)
    throw new HttpError(400, `${field} must be ${opts.exclusiveMin ? ">" : ">="} ${min}`);
  if (opts.max != null && n > opts.max) throw new HttpError(400, `${field} must be <= ${opts.max}`);
  return n;
}
export function idempotencyKeyFrom(req: Request): string | null {
  const header = req.get("Idempotency-Key");
  const body = (req.body as any)?.clientRequestId ?? (req.body as any)?.idempotencyKey;
  const key = (header || body || "").toString().trim();
  if (!key) return null;
  if (key.length > 200) throw new HttpError(400, "Idempotency-Key too long");
  return key;
}
export const errMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

// ---------------------------------------------------------------------------
// Login rate limit (in-memory; single-instance deployment assumption)
// ---------------------------------------------------------------------------
const attempts = new Map<string, { count: number; resetAt: number }>();
export function loginRateLimit(req: Request, res: Response, next: NextFunction) {
  const key = `${req.ip}:${String((req.body as any)?.identifier || (req.body as any)?.username || "").toLowerCase()}`;
  const now = Date.now();
  const entry = attempts.get(key);
  if (entry && entry.resetAt > now && entry.count >= 10) {
    return res.status(429).json({ error: "Too many login attempts. Try again in 15 minutes." });
  }
  res.on("finish", () => {
    if (res.statusCode === 401) {
      const cur = attempts.get(key);
      if (!cur || cur.resetAt <= now) attempts.set(key, { count: 1, resetAt: now + 15 * 60_000 });
      else cur.count += 1;
    } else if (res.statusCode === 200) {
      attempts.delete(key);
    }
  });
  next();
}

// ---------------------------------------------------------------------------
// CSRF: SameSite=lax cookie + Origin/Referer must be same-origin on mutating
// /api calls. Browsers always send Origin on POST/PUT/PATCH/DELETE; curl
// tests must send a matching Origin header.
// ---------------------------------------------------------------------------
export function csrfOriginCheck(req: Request, res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  // Razorpay webhook is authenticated by HMAC signature over the raw body,
  // not by cookie. Bot hold is Bearer-secret authenticated likewise.
  const pathOnly = (req.originalUrl || req.url || "").split("?")[0];
  if (req.method === "POST" && (pathOnly === "/api/billing/webhook" || pathOnly.startsWith("/api/payment-links/webhook/") || pathOnly.startsWith("/api/collection-calls/voice/") || pathOnly.startsWith("/api/collection-calls/dtmf/") || pathOnly.startsWith("/api/collection-calls/status/") || pathOnly.startsWith("/api/collection-calls/agent-") || pathOnly === "/api/whatsapp/bot/hold")) return next();
  const origin = req.get("origin");
  const referer = req.get("referer");
  const host = req.get("host");
  const source = origin || referer;
  if (!source || !host) {
    return res.status(403).json({ error: "Missing Origin header (CSRF protection)" });
  }
  try {
    if (new URL(source).host !== host) {
      return res.status(403).json({ error: "Cross-origin request blocked (CSRF protection)" });
    }
  } catch {
    return res.status(403).json({ error: "Invalid Origin header" });
  }
  next();
}

// Signed file URLs (HMAC over key+expiry, secret = SESSION_SECRET)
export function signFileKey(key: string, ttlSec = 86400): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = createHmac("sha256", requireSecret("SESSION_SECRET"))
    .update(`${key}.${exp}`)
    .digest("hex");
  return `/api/files/${encodeURIComponent(key)}?exp=${exp}&sig=${sig}`;
}
export function verifyFileSignature(key: string, exp: string, sig: string): boolean {
  const expN = parseInt(exp, 10);
  if (!Number.isFinite(expN) || expN < Math.floor(Date.now() / 1000)) return false;
  const expected = createHmac("sha256", requireSecret("SESSION_SECRET"))
    .update(`${key}.${expN}`)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(sig || "");
  return a.length === b.length && timingSafeEqual(a, b);
}
