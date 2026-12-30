// Pure SaaS domain logic shared by server, client and tests.
//
// DOMAIN MODEL (Karthick, 2026-12-26): each SHOP is a separate business and
// can have BRANCHES. Mapping to internal tables (pragmatic, documented):
//   Shop / business  = tenants row (subscription owner, fully isolated)
//   Branch           = shops row (operating location; POS/bills happen here)
//   Shop admin       = tenant admin (sees all own branches + consolidated)
//   Branch staff     = tenant user assigned to specific branch(es)
// API responses alias tenant->business/shop and shop->branch where useful;
// plan limit maxShops means max BRANCHES; feature multiShop = multiBranch.
// No DB / Node-only imports here so the client bundle can use it safely.

import { normalizeTradeType } from "./trade-types";

export type PlanCode = "trial" | "starter" | "growth" | "enterprise";
export type TenantStatus = "active" | "suspended";
export type SubscriptionStatus =
  | "trial" | "active" | "past_due" | "suspended" | "cancelled";
export type EffectiveStatus = SubscriptionStatus;
export type BillingCycle = "monthly" | "yearly";

export interface PlanFeatures {
  /** Multiple branches under one shop/business (alias: multiBranch). */
  multiShop: boolean;
  whatsappWeb: boolean;
  reportsPdf: boolean;
  ocr: boolean;
  staffLabour?: boolean;
  vehicles?: boolean;
  profitLoss?: boolean;
  prioritySupport?: boolean;
}
export type PlanFeature = keyof PlanFeatures;

export interface PlanLimits {
  /** Max branches per shop/business (alias: maxBranches). */
  maxShops: number | null;
  maxUsers: number | null;
  maxBillsPerMonth: number | null;
  maxWhatsappPerMonth: number | null;
}

export interface PlanSeed extends PlanLimits {
  code: PlanCode;
  name: string;
  description: string;
  priceMonthlyPaise: number;
  priceYearlyPaise: number;
  features: PlanFeatures;
  isActive: boolean;
  sortOrder: number;
}

/**
 * Approved SandhaiBook pricing (Karthick, 2026-12-28): Basic ₹999/month,
 * Pro ₹1,999/month, Premium ₹2,999/month. Yearly = 10 monthly payments
 * (2 months free). Internal codes starter/growth/enterprise are retained
 * so existing subscriptions (e.g. YAZN trial) are grandfathered unchanged.
 * Editable later by platform admin (PATCH /api/platform/plans/:code).
 */
export const PRICES_ARE_PLACEHOLDERS = false;
export const PLAN_SEEDS: PlanSeed[] = [
  {
    code: "trial", name: "Trial", description: "14-day free trial, all features",
    priceMonthlyPaise: 0, priceYearlyPaise: 0,
    maxShops: 1, maxUsers: 3, maxBillsPerMonth: 300, maxWhatsappPerMonth: 100,
    features: { multiShop: true, whatsappWeb: true, reportsPdf: true, ocr: true, staffLabour: true, vehicles: true, profitLoss: true, prioritySupport: false },
    isActive: true, sortOrder: 0,
  },
  {
    code: "starter", name: "Basic", description: "1 branch — POS, bills, collections & WhatsApp bills",
    priceMonthlyPaise: 99900, priceYearlyPaise: 999000,
    maxShops: 1, maxUsers: 5, maxBillsPerMonth: 1000, maxWhatsappPerMonth: 500,
    features: { multiShop: false, whatsappWeb: true, reportsPdf: true, ocr: false, staffLabour: false, vehicles: false, profitLoss: false, prioritySupport: false },
    isActive: true, sortOrder: 1,
  },
  {
    code: "growth", name: "Pro", description: "Multi-branch + staff/labour, vehicles, reports & P&L",
    priceMonthlyPaise: 199900, priceYearlyPaise: 1999000,
    maxShops: 3, maxUsers: 15, maxBillsPerMonth: 5000, maxWhatsappPerMonth: 3000,
    features: { multiShop: true, whatsappWeb: true, reportsPdf: true, ocr: true, staffLabour: true, vehicles: true, profitLoss: true, prioritySupport: false },
    isActive: true, sortOrder: 2,
  },
  {
    code: "enterprise", name: "Premium", description: "Everything unlimited + priority support",
    priceMonthlyPaise: 299900, priceYearlyPaise: 2999000,
    maxShops: null, maxUsers: null, maxBillsPerMonth: null, maxWhatsappPerMonth: null,
    features: { multiShop: true, whatsappWeb: true, reportsPdf: true, ocr: true, staffLabour: true, vehicles: true, profitLoss: true, prioritySupport: true },
    isActive: true, sortOrder: 3,
  },
];

export const TRIAL_DAYS = 14;
export const GRACE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface SubscriptionLike {
  status: string;
  trialEndsAt?: Date | string | null;
  currentPeriodStart?: Date | string | null;
  currentPeriodEnd?: Date | string | null;
  graceEndsAt?: Date | string | null;
  cancelAtPeriodEnd?: boolean | null;
}
export interface TenantLike { status: string }

const toMs = (v: Date | string | null | undefined): number | null => {
  if (!v) return null;
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  return Number.isFinite(t) ? t : null;
};

/**
 * Effective subscription status, derived lazily from stored status + dates.
 * - tenant suspended or subscription suspended => suspended (read-only now)
 * - trial/active past period end => past_due through grace (full writes),
 *   then suspended/read-only
 * - cancelled => full access until period end, then read-only (suspended)
 */
export function deriveEffectiveStatus(
  tenant: TenantLike | null | undefined,
  sub: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): EffectiveStatus {
  if (tenant?.status === "suspended") return "suspended";
  if (!sub) return "suspended";
  const t = now.getTime();
  const periodEnd = toMs(sub.currentPeriodEnd) ?? toMs(sub.trialEndsAt);
  const graceEnd = toMs(sub.graceEndsAt) ?? (periodEnd != null ? periodEnd + GRACE_DAYS * DAY_MS : null);
  switch (sub.status) {
    case "suspended":
      return "suspended";
    case "cancelled":
      return periodEnd != null && t <= periodEnd ? "cancelled" : "suspended";
    case "past_due":
      return graceEnd != null && t > graceEnd ? "suspended" : "past_due";
    case "trial":
    case "active": {
      if (periodEnd == null || t <= periodEnd) return sub.status as EffectiveStatus;
      if (graceEnd != null && t <= graceEnd) return "past_due";
      return "suspended";
    }
    default:
      return "suspended";
  }
}

/** Read-only = can view/export/pay, cannot mutate business data. */
export const isReadOnlyStatus = (s: EffectiveStatus) => s === "suspended";

export function normalizeFeatures(raw: unknown): PlanFeatures {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Accept snake_case too so a hand-edited DB row never silently drops features.
  return {
    multiShop: Boolean(r.multiShop ?? r.multi_shop),
    whatsappWeb: Boolean(r.whatsappWeb ?? r.whatsapp_web),
    reportsPdf: Boolean(r.reportsPdf ?? r.reports_pdf),
    ocr: Boolean(r.ocr),
    staffLabour: Boolean(r.staffLabour ?? r.staff_labour),
    vehicles: Boolean(r.vehicles),
    profitLoss: Boolean(r.profitLoss ?? r.profit_loss),
    prioritySupport: Boolean(r.prioritySupport ?? r.priority_support),
  };
}

/** null limit = unlimited. Returns true when `current` may grow by one. */
export function withinLimit(current: number, limit: number | null | undefined): boolean {
  if (limit == null) return true;
  return current < limit;
}
export function limitReached(current: number, limit: number | null | undefined): boolean {
  return !withinLimit(current, limit);
}

/** IST (Asia/Kolkata, UTC+5:30, no DST) calendar-month period start as YYYY-MM-01. */
export function istPeriodStart(now: Date = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

export function slugify(name: string): string {
  const base = String(name || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return base || "business";
}

export const normalizeEmail = (v: unknown): string | null => {
  const s = String(v ?? "").trim().toLowerCase();
  return s || null;
};
export const isValidEmail = (v: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 254;

/** Indian mobile -> 10-digit form, or null. Accepts +91 / 0 prefixes. */
export function normalizeIndianMobile(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

/** Password rule everywhere (signup, change, reset, staff/user create):
 *  AT LEAST 8 characters — 8, 11, 20+ all accepted; never exactly 8. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 200;
export const PASSWORD_RULE_MESSAGE = "Password must be at least 8 characters";
export function validatePassword(password: unknown): string | null {
  const pw = String(password ?? "");
  return pw.length >= PASSWORD_MIN_LENGTH && pw.length <= PASSWORD_MAX_LENGTH
    ? null
    : PASSWORD_RULE_MESSAGE;
}

/**
 * Own-password change: PATCH /users/<own id> with ONLY { password }.
 * Every role (manager, cashier, viewer, ...) may change their own
 * password — the global /users admin guard and viewer read-only guard
 * must exempt exactly this request, nothing wider (Sujitha, Manager,
 * was blocked with "Admin access required" on first-login change).
 */
export function isOwnPasswordChangeRequest(
  method: string, path: string, userId: unknown, body: unknown,
): boolean {
  if (method !== "PATCH" || userId == null) return false;
  if (path !== `/users/${userId}`) return false;
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const keys = Object.keys(body as Record<string, unknown>);
  return keys.length === 1 && keys[0] === "password"
    && typeof (body as Record<string, unknown>).password === "string"
    && ((body as Record<string, unknown>).password as string).length > 0;
}

export interface SignupInput {
  businessName?: unknown; ownerName?: unknown; mobile?: unknown;
  email?: unknown; password?: unknown; city?: unknown;
  shopName?: unknown; tamilName?: unknown;
  tradeType?: unknown; customTradeName?: unknown;
}
export interface ValidatedSignup {
  businessName: string; ownerName: string; mobile: string; email: string;
  password: string; city: string | null; shopName: string; tamilName: string;
  tradeType: string; customTradeName: string | null;
}
export function validateSignup(input: SignupInput):
  | { ok: true; value: ValidatedSignup }
  | { ok: false; error: string } {
  const businessName = String(input.businessName ?? "").trim();
  const ownerName = String(input.ownerName ?? "").trim();
  const email = normalizeEmail(input.email) || "";
  const password = String(input.password ?? "");
  const cityRaw = String(input.city ?? "").trim();
  const shopName = String(input.shopName ?? "").trim() || businessName;
  const tamilName = String(input.tamilName ?? "").trim() || shopName;
  if (businessName.length < 2 || businessName.length > 120)
    return { ok: false, error: "Business name must be 2-120 characters" };
  if (ownerName.length < 2 || ownerName.length > 120)
    return { ok: false, error: "Owner name must be 2-120 characters" };
  const mobile = normalizeIndianMobile(input.mobile);
  if (!mobile) return { ok: false, error: "Enter a valid Indian mobile number" };
  if (!isValidEmail(email)) return { ok: false, error: "Enter a valid email address" };
  const passwordError = validatePassword(password);
  if (passwordError) return { ok: false, error: passwordError };
  if (password === mobile || password === `91${mobile}`)
    return { ok: false, error: "Password cannot be your mobile number" };
  if (cityRaw.length > 80) return { ok: false, error: "City is too long" };
  if (shopName.length > 120 || tamilName.length > 120)
    return { ok: false, error: "Shop name is too long" };
  const tradeType = normalizeTradeType(input.tradeType ?? "general_commission");
  const customTradeName = String(input.customTradeName ?? "").trim() || null;
  if (customTradeName && customTradeName.length > 80)
    return { ok: false, error: "Trade name is too long" };
  if (tradeType === "other" && !customTradeName)
    return { ok: false, error: "Enter your trade / business type name" };
  return {
    ok: true,
    value: { businessName, ownerName, mobile, email, password, city: cityRaw || null, shopName, tamilName, tradeType, customTradeName },
  };
}

export function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0); // e.g. Jan 31 + 1mo -> Feb 28
  return d;
}
export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

/** Monthly-equivalent revenue (paise) for MRR; trial/free excluded by caller. */
export function monthlyEquivalentPaise(
  plan: { priceMonthlyPaise: number; priceYearlyPaise: number },
  cycle: BillingCycle | null | undefined,
): number {
  return cycle === "yearly" ? Math.round(plan.priceYearlyPaise / 12) : plan.priceMonthlyPaise;
}
