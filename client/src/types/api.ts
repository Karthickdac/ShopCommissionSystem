import type { Customer, Party, Purchase } from "@shared/schema";

/** Customer as returned by the API: balances are ledger-derived server-side. */
export type CustomerWithBalance = Customer & {
  currentBalance?: string | number | null;
  openingBalance?: string | number | null;
  balance?: string | number | null;
};
export type PartyWithMeta = Party & { gstNumber?: string | null };
export type PurchaseWithRelations = Purchase & {
  product?: { id: number; tamilName: string; englishName: string; price: string; unit: string } | null;
  party?: PartyWithMeta | null;
  otherCharges?: string | number | null;
};

/* ------------------------------------------------------------------ */
/* SaaS model                                                          */
/* ------------------------------------------------------------------ */

export type PlanCode = "trial" | "starter" | "growth" | "enterprise" | (string & {});
export type SubscriptionStatus =
  | "trialing" | "trial" | "active" | "past_due" | "grace" | "suspended"
  | "cancelled" | "canceled" | "expired" | "read_only" | (string & {});

export interface PlanFeatures {
  multiShop: boolean;
  whatsappWeb: boolean;
  reportsPdf: boolean;
  ocr: boolean;
  staffLabour?: boolean;
  vehicles?: boolean;
  profitLoss?: boolean;
  prioritySupport?: boolean;
}

export interface PlanLimits {
  maxShops: number | null;
  maxUsers: number | null;
  maxBillsPerMonth: number | null;
  maxWhatsappPerMonth: number | null;
}

export interface Plan extends PlanLimits {
  code: PlanCode;
  name: string;
  description?: string | null;
  priceMonthlyPaise: number;
  priceYearlyPaise: number;
  features: PlanFeatures;
  isActive: boolean;
  sortOrder: number;
}

export interface TenantInfo {
  id: number;
  name: string;
  slug?: string | null;
  logoUrl?: string | null;
  brandColor?: string | null;
  status?: string | null;
  ownerName?: string | null;
  email?: string | null;
  mobile?: string | null;
  gstNumber?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  tradeType?: string | null;
  customTradeName?: string | null;
  productLabel?: string | null;
  createdAt?: string | null;
}

export interface SubscriptionInfo {
  id?: number;
  status?: SubscriptionStatus | null;
  effectiveStatus?: SubscriptionStatus | null;
  planCode?: PlanCode | null;
  trialEndsAt?: string | null;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  graceEndsAt?: string | null;
  cancelAtPeriodEnd?: boolean | null;
  billingCycle?: string | null;
}

export interface UsageInfo {
  bills: number;
  whatsapp: number;
  ocr: number;
  shops: number;
  users: number;
  periodStart?: string | null;
}

/**
 * Sanitized session user from GET /api/user (and login/signup responses).
 * Deliberately standalone (not the DB row) so password hashes and other
 * server-only columns can never leak into the client type. Legacy role
 * values super_admin/superadmin mean Platform Admin.
 */
export interface SessionUser {
  id: number;
  username: string;
  role: string;
  shopId: number | null;
  tenantId?: number | null;
  isPlatformAdmin?: boolean;
  email?: string | null;
  mobile?: string | null;
  fullName?: string | null;
  permissions?: string[] | null;
  accessibleShopIds?: number[] | null;
  canAccessMultipleShops?: boolean | null;
  isActive?: boolean;
  lastLoginAt?: string | null;
  createdAt?: string | null;
  selectedShopId?: number | null;
  supportView?: {
    active: boolean; tenantId: number; tenantName?: string | null;
    shopName?: string | null; branchId: number; branchName?: string | null;
    branchTamilName?: string | null;
  } | null;
  tenant?: TenantInfo | null;
  subscription?: SubscriptionInfo | null;
  plan?: Plan | null;
  features?: PlanFeatures | null;
  limits?: PlanLimits | null;
  usage?: UsageInfo | null;
  isReadOnly?: boolean;
  pricesArePlaceholders?: boolean;
}

export const isPlatformRole = (role?: string | null): boolean =>
  role === "platform_admin" || role === "super_admin" || role === "superadmin";

export const isPlatformUser = (user?: SessionUser | null): boolean =>
  !!user && (user.isPlatformAdmin === true || isPlatformRole(user.role));

export const isTenantAdminUser = (user?: SessionUser | null): boolean =>
  !!user && ((user.role === "admin" && !isPlatformUser(user)) ||
    // Platform Admin inside a shop ("Open Shop") acts as that shop's admin:
    // Shop Settings / Billing & Plan included. Console (no shop) is not.
    (isPlatformUser(user) && !!user.selectedShopId));

/* Defensive normalizers: backend payloads may use snake_case feature keys,
   wrap lists in an envelope, or omit optional fields entirely. */

type Raw = Record<string, unknown> | null | undefined;
const asRecord = (v: unknown): Raw =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const bool = (v: unknown): boolean => v === true || v === 1 || v === "true";

export function normalizeFeatures(raw: unknown): PlanFeatures {
  const f = asRecord(raw) ?? {};
  return {
    multiShop: bool(f.multiShop ?? f.multi_shop ?? f.multiShops),
    whatsappWeb: bool(f.whatsappWeb ?? f.whatsapp_web ?? f.whatsapp),
    reportsPdf: bool(f.reportsPdf ?? f.reports_pdf ?? f.pdfReports),
    ocr: bool(f.ocr),
    staffLabour: bool(f.staffLabour ?? f.staff_labour),
    vehicles: bool(f.vehicles),
    profitLoss: bool(f.profitLoss ?? f.profit_loss),
    prioritySupport: bool(f.prioritySupport ?? f.priority_support),
  };
}

export function normalizeLimits(raw: unknown, planRaw?: unknown): PlanLimits {
  const l = asRecord(raw) ?? {};
  const p = asRecord(planRaw) ?? {};
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = num(l[k] ?? p[k]);
      if (v !== null) return v <= 0 ? null : v;
    }
    return null;
  };
  return {
    maxShops: pick("maxShops", "max_shops", "shops"),
    maxUsers: pick("maxUsers", "max_users", "users"),
    maxBillsPerMonth: pick("maxBillsPerMonth", "max_bills_per_month", "billsPerMonth", "bills"),
    maxWhatsappPerMonth: pick("maxWhatsappPerMonth", "max_whatsapp_per_month", "whatsappPerMonth", "whatsapp"),
  };
}

export function normalizePlan(raw: unknown): Plan | null {
  const p = asRecord(raw);
  if (!p) return null;
  const code = String(p.code ?? p.planCode ?? p.id ?? "");
  if (!code) return null;
  return {
    code,
    name: String(p.name ?? code),
    description: (p.description as string | null) ?? null,
    priceMonthlyPaise: num(p.priceMonthlyPaise ?? p.price_monthly_paise) ?? 0,
    priceYearlyPaise: num(p.priceYearlyPaise ?? p.price_yearly_paise) ?? 0,
    ...normalizeLimits(p),
    features: normalizeFeatures(p.features),
    isActive: p.isActive === undefined && p.is_active === undefined ? true : bool(p.isActive ?? p.is_active),
    sortOrder: num(p.sortOrder ?? p.sort_order) ?? 0,
  };
}

export function normalizePlans(payload: unknown): Plan[] {
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(asRecord(payload)?.plans)
      ? (asRecord(payload)!.plans as unknown[])
      : [];
  return list
    .map(normalizePlan)
    .filter((p): p is Plan => !!p)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function normalizeUsage(raw: unknown): UsageInfo | null {
  const u = asRecord(raw);
  if (!u) return null;
  return {
    bills: num(u.bills ?? u.billsThisMonth) ?? 0,
    whatsapp: num(u.whatsapp ?? u.whatsappThisMonth) ?? 0,
    ocr: num(u.ocr) ?? 0,
    shops: num(u.shops) ?? 0,
    users: num(u.users) ?? 0,
    periodStart: (u.periodStart as string | null) ?? null,
  };
}

export function normalizeSessionUser(raw: unknown): SessionUser | null {
  const u = asRecord(raw);
  if (!u || u.id === undefined) return null;
  // Some endpoints may wrap the user: { user: {...} }
  const inner = asRecord(u.user);
  const src = inner && inner.id !== undefined ? { ...u, ...inner } : u;
  const plan = normalizePlan(src.plan);
  const user = src as unknown as SessionUser;
  return {
    ...user,
    accessibleShopIds: Array.isArray(src.accessibleShopIds) ? (src.accessibleShopIds as number[]) : [],
    permissions: Array.isArray(src.permissions) ? (src.permissions as string[]) : [],
    isPlatformAdmin: bool(src.isPlatformAdmin) || isPlatformRole(src.role as string),
    plan,
    features: src.features ? normalizeFeatures(src.features) : plan?.features ?? null,
    limits: src.limits || plan ? normalizeLimits(src.limits, src.plan) : null,
    usage: normalizeUsage(src.usage),
    isReadOnly: bool(src.isReadOnly),
    pricesArePlaceholders: src.pricesArePlaceholders !== false,
  };
}

/** Shops list may be a bare array or { shops: [...] }. */
export function normalizeList<T>(payload: unknown, key: string): T[] {
  if (Array.isArray(payload)) return payload as T[];
  const rec = asRecord(payload);
  if (rec && Array.isArray(rec[key])) return rec[key] as T[];
  return [];
}

/**
 * Fallback shown ONLY when GET /api/plans is unavailable — same approved
 * SandhaiBook prices as the server seeds (Basic ₹999 / Pro ₹1,999 /
 * Premium ₹2,999; yearly = 10 months, 2 months free).
 */
export const FALLBACK_PLANS: Plan[] = [
  { code: "trial", name: "Free Trial", description: "14 days, full access to evaluate", priceMonthlyPaise: 0, priceYearlyPaise: 0, maxShops: 1, maxUsers: 3, maxBillsPerMonth: 300, maxWhatsappPerMonth: 100, features: { multiShop: true, whatsappWeb: true, reportsPdf: true, ocr: true, staffLabour: true, vehicles: true, profitLoss: true, prioritySupport: false }, isActive: true, sortOrder: 0 },
  { code: "starter", name: "Basic", description: "1 branch — POS, bills, collections & WhatsApp bills", priceMonthlyPaise: 99900, priceYearlyPaise: 999000, maxShops: 1, maxUsers: 5, maxBillsPerMonth: 1000, maxWhatsappPerMonth: 500, features: { multiShop: false, whatsappWeb: true, reportsPdf: true, ocr: false, staffLabour: false, vehicles: false, profitLoss: false, prioritySupport: false }, isActive: true, sortOrder: 1 },
  { code: "growth", name: "Pro", description: "Multi-branch + staff/labour, vehicles, reports & P&L", priceMonthlyPaise: 199900, priceYearlyPaise: 1999000, maxShops: 3, maxUsers: 15, maxBillsPerMonth: 5000, maxWhatsappPerMonth: 3000, features: { multiShop: true, whatsappWeb: true, reportsPdf: true, ocr: true, staffLabour: true, vehicles: true, profitLoss: true, prioritySupport: false }, isActive: true, sortOrder: 2 },
  { code: "enterprise", name: "Premium", description: "Everything unlimited + priority support", priceMonthlyPaise: 299900, priceYearlyPaise: 2999000, maxShops: null, maxUsers: null, maxBillsPerMonth: null, maxWhatsappPerMonth: null, features: { multiShop: true, whatsappWeb: true, reportsPdf: true, ocr: true, staffLabour: true, vehicles: true, profitLoss: true, prioritySupport: true }, isActive: true, sortOrder: 3 },
];

export const balanceOf = (c?: CustomerWithBalance | null): number =>
  Number(c?.currentBalance ?? c?.balance ?? c?.openingBalance ?? 0) || 0;
export const formatINR = (v: string | number | null | undefined): string =>
  `₹${(Number(v) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Paise -> ₹, dropping ".00" for whole rupees. */
export const formatPaise = (paise: number | null | undefined): string => {
  const rupees = (Number(paise) || 0) / 100;
  return `₹${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};
export const formatDate = (d: string | Date | null | undefined): string => {
  if (!d) return "-";
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
/** Whole days from now until `d` (ceil); null when unknown/past handled by sign. */
export const daysUntil = (d: string | Date | null | undefined): number | null => {
  if (!d) return null;
  const time = (d instanceof Date ? d : new Date(d)).getTime();
  if (Number.isNaN(time)) return null;
  return Math.ceil((time - Date.now()) / 86_400_000);
};
/** One idempotency key per submit attempt; reuse the same key on retry. */
export const newIdempotencyKey = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
