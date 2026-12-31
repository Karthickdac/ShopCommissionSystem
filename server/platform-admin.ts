// Platform-admin helpers: per-tenant feature/limit overrides, global
// platform settings, announcements window logic, CSV + temp passwords.
// Pure helpers are unit-tested in tests/platform-admin.test.ts.
import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { platformSettings, type PlatformAnnouncement } from "@shared/schema";
import { normalizeFeatures, type PlanFeatures, type PlanLimits } from "@shared/saas";
import { HttpError } from "./security";

export const FEATURE_FLAG_KEYS = [
  "multiShop", "whatsappWeb", "reportsPdf", "ocr",
  "staffLabour", "vehicles", "profitLoss", "prioritySupport",
] as const;
export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number];

export const LIMIT_OVERRIDE_KEYS = [
  "maxShops", "maxUsers", "maxBillsPerMonth", "maxWhatsappPerMonth",
] as const;
export type LimitOverrideKey = (typeof LIMIT_OVERRIDE_KEYS)[number];

export type FeatureOverrides = Partial<Record<FeatureFlagKey, boolean>>;
export type LimitOverrides = Partial<Record<LimitOverrideKey, number | null>>;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Merge flag overrides over plan features. Only keys PRESENT in the
 *  override win (true grants, false revokes); absent keys keep the plan. */
export function mergeFeatureOverrides(
  planFeatures: unknown,
  overrides: unknown,
): PlanFeatures {
  const merged = normalizeFeatures(planFeatures);
  if (!isRecord(overrides)) return merged;
  for (const key of FEATURE_FLAG_KEYS) {
    if (key in overrides) merged[key] = Boolean(overrides[key]);
  }
  // multiBranch is the domain alias of multiShop.
  if ("multiBranch" in overrides && !("multiShop" in overrides)) {
    merged.multiShop = Boolean(overrides.multiBranch);
  }
  return merged;
}

/** Merge limit overrides over plan limits. A present key wins; a present
 *  null means UNLIMITED (overrides a finite plan limit). Absent = plan. */
export function mergeLimitOverrides(
  planLimits: PlanLimits,
  overrides: unknown,
): PlanLimits {
  const merged: PlanLimits = { ...planLimits };
  if (!isRecord(overrides)) return merged;
  for (const key of LIMIT_OVERRIDE_KEYS) {
    if (key in overrides) {
      const v = overrides[key];
      merged[key] = v == null ? null : Number(v);
    }
  }
  if ("maxBranches" in overrides && !("maxShops" in overrides)) {
    const v = overrides.maxBranches;
    merged.maxShops = v == null ? null : Number(v);
  }
  return merged;
}

/** Validate/normalize a flags patch from the platform console. Unknown keys
 *  are rejected so a typo never silently does nothing. */
export function sanitizeFeatureOverrides(input: unknown): FeatureOverrides {
  if (input == null) return {};
  if (!isRecord(input)) throw new HttpError(400, "flags must be an object");
  const out: FeatureOverrides = {};
  for (const [k, v] of Object.entries(input)) {
    const key = k === "multiBranch" ? "multiShop" : k;
    if (!(FEATURE_FLAG_KEYS as readonly string[]).includes(key)) {
      throw new HttpError(400, `Unknown feature flag: ${k}`);
    }
    if (typeof v !== "boolean") throw new HttpError(400, `flags.${k} must be true or false`);
    out[key as FeatureFlagKey] = v;
  }
  return out;
}

export function sanitizeLimitOverrides(input: unknown): LimitOverrides {
  if (input == null) return {};
  if (!isRecord(input)) throw new HttpError(400, "limits must be an object");
  const out: LimitOverrides = {};
  for (const [k, v] of Object.entries(input)) {
    const key = k === "maxBranches" ? "maxShops" : k;
    if (!(LIMIT_OVERRIDE_KEYS as readonly string[]).includes(key)) {
      throw new HttpError(400, `Unknown limit: ${k}`);
    }
    if (v === null) { out[key as LimitOverrideKey] = null; continue; } // unlimited
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0) {
      throw new HttpError(400, `limits.${k} must be a non-negative integer or null (unlimited)`);
    }
    out[key as LimitOverrideKey] = n;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Global platform settings (platform_settings key/value jsonb rows)
// ---------------------------------------------------------------------------
export interface PlatformSettingsValues {
  signupEnabled: boolean;
  maintenanceMode: boolean;
  whatsappEnabled: boolean;
}
export const DEFAULT_PLATFORM_SETTINGS: PlatformSettingsValues = {
  signupEnabled: true,
  maintenanceMode: false,
  whatsappEnabled: true,
};
export const PLATFORM_SETTING_KEYS = Object.keys(DEFAULT_PLATFORM_SETTINGS) as
  Array<keyof PlatformSettingsValues>;

export function mergePlatformSettings(
  rows: Array<{ key: string; value: unknown }> | null | undefined,
): PlatformSettingsValues {
  const out = { ...DEFAULT_PLATFORM_SETTINGS };
  for (const row of rows ?? []) {
    if ((PLATFORM_SETTING_KEYS as string[]).includes(row.key) && typeof row.value === "boolean") {
      out[row.key as keyof PlatformSettingsValues] = row.value;
    }
  }
  return out;
}

export async function getPlatformSettings(): Promise<PlatformSettingsValues> {
  const rows = await db.select().from(platformSettings);
  return mergePlatformSettings(rows);
}

/** Fail OPEN: a settings-table error must never block signup. */
export async function isSignupEnabled(): Promise<boolean> {
  try {
    const [row] = await db.select().from(platformSettings)
      .where(eq(platformSettings.key, "signupEnabled")).limit(1);
    return row ? row.value !== false : true;
  } catch {
    return true;
  }
}

export async function setPlatformSettings(
  patch: Partial<PlatformSettingsValues>,
  updatedBy?: number | null,
): Promise<PlatformSettingsValues> {
  for (const key of PLATFORM_SETTING_KEYS) {
    if (patch[key] === undefined) continue;
    await db.insert(platformSettings)
      .values({ key, value: patch[key], updatedBy: updatedBy ?? null, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { value: patch[key], updatedBy: updatedBy ?? null, updatedAt: new Date() },
      });
  }
  return getPlatformSettings();
}

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------
export function isAnnouncementActive(
  a: { isActive?: boolean | null; startsAt?: Date | string | null; endsAt?: Date | string | null },
  now: Date = new Date(),
): boolean {
  if (!a.isActive) return false;
  const t = now.getTime();
  if (a.startsAt && new Date(a.startsAt).getTime() > t) return false;
  if (a.endsAt && new Date(a.endsAt).getTime() < t) return false;
  return true;
}

export const serializeAnnouncement = (a: PlatformAnnouncement) => ({
  id: a.id, title: a.title, body: a.body, message: a.body,
  level: a.level, type: a.level, severity: a.level,
  isActive: a.isActive, active: a.isActive,
  startsAt: a.startsAt, endsAt: a.endsAt,
  createdBy: a.createdBy, createdAt: a.createdAt, updatedAt: a.updatedAt,
});

// ---------------------------------------------------------------------------
// Misc pure helpers
// ---------------------------------------------------------------------------
/** Readable one-time password, e.g. "Sb-7Kq2-9xPm-4dRt". Shown once. */
export function generateTempPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const pick = () => alphabet[randomBytes(1)[0] % alphabet.length];
  const group = () => Array.from({ length: 4 }, pick).join("");
  return `Sb-${group()}-${group()}-${group()}`;
}

/** Accept amountPaise (integer) or amountRupees/amount (rupees, may be
 *  decimal). Returns paise or null when neither is present/valid. */
export function parseAmountPaise(body: Record<string, unknown> | null | undefined): number | null {
  if (!body) return null;
  if (body.amountPaise != null && body.amountPaise !== "") {
    const n = Number(body.amountPaise);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
  }
  const rupees = body.amountRupees ?? body.amount;
  if (rupees != null && rupees !== "") {
    const n = Number(rupees);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
  }
  return null;
}

export function csvEscape(value: unknown): string {
  if (value == null) return "";
  let s = value instanceof Date ? value.toISOString()
    : typeof value === "object" ? JSON.stringify(value)
    : String(value);
  // Formula injection: spreadsheet apps execute cells starting with
  // = + - @ (also after leading space/tab/CR, or | / %). Neutralise with
  // a leading apostrophe — except plain numbers ("-123.45" stays numeric).
  if (typeof value !== "number" &&
      !/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s.trim()) &&
      /^[\s\t\r]*[=+\-@|%]/.test(s)) {
    s = `'${s}`;
  }
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const lines = [headers.map((h) => csvEscape(h)).join(",")];
  for (const row of rows) lines.push(headers.map((h) => csvEscape(row[h])).join(","));
  return lines.join("\r\n") + "\r\n";
}

/** Filter tenant summaries (platform list) by status / plan / tradeType. */
export function filterTenantSummaries<T extends {
  effectiveStatus?: string;
  plan?: { code?: string } | null;
  tenant?: { tradeType?: string; status?: string } | null;
}>(summaries: T[], filters: { status?: string; plan?: string; tradeType?: string }): T[] {
  return summaries.filter((s) => {
    if (filters.status && s.effectiveStatus !== filters.status &&
        s.tenant?.status !== filters.status) return false;
    if (filters.plan && (s.plan?.code ?? "none") !== filters.plan) return false;
    if (filters.tradeType && s.tenant?.tradeType !== filters.tradeType) return false;
    return true;
  });
}
