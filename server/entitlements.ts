// SaaS entitlements: effective subscription status, plan limits/features,
// usage counters and audit logging.
//
// Enforcement mode: SAAS_ENFORCEMENT=enforce (default) | log.
// In log mode violations are logged + audited but allowed (rollout aid);
// read-only/limit/feature errors are only thrown in enforce mode.
import { and, eq, sql } from "drizzle-orm";
import { db } from "./db";
import {
  auditLog, plans, shops, subscriptions, tenantFeatureFlags, tenants,
  usageCounters, users,
  type Plan, type Subscription, type Tenant,
} from "@shared/schema";
import {
  deriveEffectiveStatus, isReadOnlyStatus, istPeriodStart, normalizeFeatures,
  PRICES_ARE_PLACEHOLDERS, type EffectiveStatus, type PlanFeature, type PlanFeatures,
} from "@shared/saas";
import {
  featureNotInPlanError, getContext, HttpError, planLimitError,
  subscriptionSuspendedError,
} from "./security";
import {
  mergeFeatureOverrides, mergeLimitOverrides,
  type FeatureOverrides, type LimitOverrides,
} from "./platform-admin";

export const enforcementMode = (): "enforce" | "log" =>
  process.env.SAAS_ENFORCEMENT === "log" ? "log" : "enforce";

// ---------------------------------------------------------------------------
// Audit (metadata sanitized: no secrets/passwords/tokens/QR/session values)
// ---------------------------------------------------------------------------
const SECRET_KEY = /pass|secret|token|key|qr|session|credential|authorization|cookie/i;
export function sanitizeAuditMetadata(meta: Record<string, unknown> | undefined) {
  if (!meta) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SECRET_KEY.test(k)) continue;
    if (v == null || ["string", "number", "boolean"].includes(typeof v)) {
      out[k] = typeof v === "string" ? v.slice(0, 500) : v;
    } else if (Array.isArray(v)) {
      out[k] = v.slice(0, 50).map((x) => (typeof x === "string" ? x.slice(0, 200) : x));
    }
  }
  return out;
}

export async function writeAudit(entry: {
  tenantId?: number | null;
  actorUserId?: number | null;
  actorRole?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | number | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
}, tx?: any): Promise<void> {
  const ctx = getContext();
  const row = {
    tenantId: entry.tenantId ?? ctx?.tenantId ?? null,
    actorUserId: entry.actorUserId ?? ctx?.userId ?? null,
    actorRole: entry.actorRole ?? (ctx?.isPlatformAdmin ? "platform_admin" : ctx?.role ?? null),
    action: entry.action,
    entityType: entry.entityType ?? null,
    entityId: entry.entityId != null ? String(entry.entityId) : null,
    metadata: sanitizeAuditMetadata(entry.metadata),
    ip: entry.ip ?? null,
  };
  try {
    await (tx ?? db).insert(auditLog).values(row);
  } catch (e) {
    // Audit must never break a money flow; surface in logs instead.
    if (tx) throw e; // inside a tx the caller decides (signup/billing)
    console.error("[audit] write failed:", e instanceof Error ? e.message : e);
  }
}

// ---------------------------------------------------------------------------
// Entitlements snapshot (cached 60s per tenant; single-instance assumption —
// invalidate on every subscription/plan/tenant mutation in this process)
// ---------------------------------------------------------------------------
export interface UsageSnapshot { bills: number; whatsapp: number; ocr: number; shops: number; users: number; periodStart: string }
export interface Entitlements {
  tenant: Tenant;
  subscription: Subscription | null;
  plan: Plan | null;
  effectiveStatus: EffectiveStatus;
  isReadOnly: boolean;
  features: PlanFeatures;
  limits: { maxShops: number | null; maxUsers: number | null; maxBillsPerMonth: number | null; maxWhatsappPerMonth: number | null };
  /** Raw per-tenant overrides merged over the plan (platform console). */
  featureOverrides: FeatureOverrides;
  limitOverrides: LimitOverrides;
  usage: UsageSnapshot;
}

const cache = new Map<number, { at: number; value: Entitlements }>();
export function invalidateEntitlements(tenantId?: number | null) {
  if (tenantId == null) cache.clear();
  else cache.delete(tenantId);
}

async function loadEntitlements(tenantId: number): Promise<Entitlements | null> {
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  if (!tenant) return null;
  const [subscription] = await db.select().from(subscriptions)
    .where(eq(subscriptions.tenantId, tenantId)).limit(1);
  const [plan] = subscription
    ? await db.select().from(plans).where(eq(plans.code, subscription.planCode)).limit(1)
    : [undefined];
  const periodStart = istPeriodStart();
  const [usageRow] = await db.select().from(usageCounters)
    .where(and(eq(usageCounters.tenantId, tenantId), eq(usageCounters.periodStart, periodStart)))
    .limit(1);
  const [shopCount] = await db.select({ count: sql<number>`count(*)::int` })
    .from(shops).where(and(eq(shops.tenantId, tenantId), eq(shops.isActive, true)));
  const [userCount] = await db.select({ count: sql<number>`count(*)::int` })
    .from(users).where(and(eq(users.tenantId, tenantId), eq(users.isActive, true)));
  // Per-tenant overrides (migration 0013). Safe before the table exists:
  // any error just means "no overrides" so entitlements never break boot.
  let featureOverrides: FeatureOverrides = {};
  let limitOverrides: LimitOverrides = {};
  try {
    const [overrideRow] = await db.select().from(tenantFeatureFlags)
      .where(eq(tenantFeatureFlags.tenantId, tenantId)).limit(1);
    if (overrideRow) {
      featureOverrides = (overrideRow.flags || {}) as FeatureOverrides;
      limitOverrides = (overrideRow.limits || {}) as LimitOverrides;
    }
  } catch { /* table not migrated yet */ }
  const effectiveStatus = deriveEffectiveStatus(tenant, subscription ?? null);
  // Opportunistically persist a derived transition (trial/active -> past_due
  // or -> suspended) + audit, once. Never blocks the request on failure.
  if (subscription && subscription.status !== effectiveStatus &&
      ["trial", "active", "past_due"].includes(subscription.status) &&
      tenant.status !== "suspended") {
    db.update(subscriptions)
      .set({ status: effectiveStatus, updatedAt: new Date(),
             ...(effectiveStatus === "suspended" ? { suspendedAt: new Date(), suspendedReason: "Subscription expired beyond grace period" } : {}) })
      .where(eq(subscriptions.id, subscription.id))
      .then(() => writeAudit({
        tenantId, action: "subscription.status_derived", entityType: "subscription",
        entityId: subscription.id, metadata: { from: subscription.status, to: effectiveStatus },
      }))
      .catch(() => undefined);
    (subscription as any).status = effectiveStatus;
  }
  return {
    tenant,
    subscription: subscription ?? null,
    plan: plan ?? null,
    effectiveStatus,
    isReadOnly: isReadOnlyStatus(effectiveStatus),
    features: mergeFeatureOverrides(plan?.features, featureOverrides),
    limits: mergeLimitOverrides({
      maxShops: plan?.maxShops ?? null,
      maxUsers: plan?.maxUsers ?? null,
      maxBillsPerMonth: plan?.maxBillsPerMonth ?? null,
      maxWhatsappPerMonth: plan?.maxWhatsappPerMonth ?? null,
    }, limitOverrides),
    featureOverrides,
    limitOverrides,
    usage: {
      bills: usageRow?.billsCount ?? 0,
      whatsapp: usageRow?.whatsappCount ?? 0,
      ocr: usageRow?.ocrCount ?? 0,
      shops: shopCount?.count ?? 0,
      users: userCount?.count ?? 0,
      periodStart,
    },
  };
}

export async function getEntitlements(tenantId: number): Promise<Entitlements | null> {
  const hit = cache.get(tenantId);
  if (hit && Date.now() - hit.at < 60_000) {
    // Re-derive time-based status on cache hit so expiry takes effect
    // promptly even within the 60s cache window.
    const effectiveStatus = deriveEffectiveStatus(hit.value.tenant, hit.value.subscription);
    return { ...hit.value, effectiveStatus, isReadOnly: isReadOnlyStatus(effectiveStatus) };
  }
  const value = await loadEntitlements(tenantId);
  if (value) cache.set(tenantId, { at: Date.now(), value });
  return value;
}

/** Entitlements for the request's effective tenant (null for platform w/o shop). */
export async function contextEntitlements(): Promise<Entitlements | null> {
  const ctx = getContext();
  if (!ctx?.tenantId) return null;
  return getEntitlements(ctx.tenantId);
}

// ---------------------------------------------------------------------------
// Enforcement helpers. In log mode: log + audit, allow. Platform admin acting
// on a tenant shop (support) is still bound by that tenant's read-only state
// for business mutations — platform endpoints are the way to fix billing.
// ---------------------------------------------------------------------------
async function violation(err: HttpError, tenantId: number | null, what: string): Promise<void> {
  if (enforcementMode() === "enforce") throw err;
  console.warn(`[saas:log] would block ${what} for tenant ${tenantId}: ${err.code} ${err.message}`);
  await writeAudit({ tenantId, action: "saas.enforcement_log", metadata: { what, code: err.code ?? "" } });
}

export async function assertWritable(tenantId?: number | null): Promise<Entitlements | null> {
  const tid = tenantId ?? getContext()?.tenantId ?? null;
  if (!tid) return null;
  const ent = await getEntitlements(tid);
  if (ent?.isReadOnly) await violation(subscriptionSuspendedError(), tid, "mutation while read-only");
  return ent;
}

export async function assertFeature(feature: PlanFeature, label: string, tenantId?: number | null) {
  const tid = tenantId ?? getContext()?.tenantId ?? null;
  if (!tid) return null;
  const ent = await getEntitlements(tid);
  if (ent && !ent.features[feature]) {
    await violation(featureNotInPlanError(label), tid, `feature ${feature}`);
  }
  return ent;
}

/** Live-count limit (shops/users). Downgrade grandfathers existing rows:
 *  only creating/reactivating beyond the limit is blocked. */
export async function assertLiveLimit(kind: "shops" | "users", tenantId?: number | null) {
  const tid = tenantId ?? getContext()?.tenantId ?? null;
  if (!tid) return null;
  const ent = await getEntitlements(tid);
  if (!ent) return null;
  const limit = kind === "shops" ? ent.limits.maxShops : ent.limits.maxUsers;
  const current = kind === "shops" ? ent.usage.shops : ent.usage.users;
  if (kind === "shops" && current >= 1 && !ent.features.multiShop) {
    await violation(featureNotInPlanError("Multiple shops"), tid, "second shop without multiShop");
    return ent;
  }
  if (limit != null && current >= limit) {
    await violation(planLimitError(kind), tid, `${kind} limit ${limit}`);
  }
  return ent;
}

// ---------------------------------------------------------------------------
// Atomic usage claims (inside the caller's transaction).
// Claim = INSERT ... ON CONFLICT DO UPDATE ... WHERE count < limit.
// Returns false when the monthly limit is already reached.
// ---------------------------------------------------------------------------
type CounterColumn = "bills_count" | "whatsapp_count" | "ocr_count";

export async function claimUsageTx(
  tx: any, tenantId: number, column: CounterColumn, limit: number | null,
): Promise<boolean> {
  const period = istPeriodStart();
  const col = sql.raw(column);
  if (limit != null && limit <= 0 && enforcementMode() === "enforce") return false;
  if (limit == null || enforcementMode() === "log") {
    await tx.execute(sql`
      INSERT INTO usage_counters (tenant_id, period_start, ${col})
      VALUES (${tenantId}, ${period}::date, 1)
      ON CONFLICT (tenant_id, period_start)
      DO UPDATE SET ${col} = usage_counters.${col} + 1, updated_at = now()`);
    if (limit != null) {
      const rows: any = await tx.execute(sql`
        SELECT ${col} AS c FROM usage_counters
        WHERE tenant_id = ${tenantId} AND period_start = ${period}::date`);
      const c = Number((rows as any)[0]?.c ?? 0);
      if (c > limit) {
        console.warn(`[saas:log] usage ${column} ${c} exceeds limit ${limit} for tenant ${tenantId}`);
      }
    }
    return true;
  }
  const rows: any = await tx.execute(sql`
    INSERT INTO usage_counters (tenant_id, period_start, ${col})
    VALUES (${tenantId}, ${period}::date, 1)
    ON CONFLICT (tenant_id, period_start)
    DO UPDATE SET ${col} = usage_counters.${col} + 1, updated_at = now()
    WHERE usage_counters.${col} < ${limit}
    RETURNING ${col} AS c`);
  return Array.isArray(rows) && rows.length > 0;
}

export async function incrementUsage(tenantId: number, column: CounterColumn): Promise<void> {
  const period = istPeriodStart();
  const col = sql.raw(column);
  await db.execute(sql`
    INSERT INTO usage_counters (tenant_id, period_start, ${col})
    VALUES (${tenantId}, ${period}::date, 1)
    ON CONFLICT (tenant_id, period_start)
    DO UPDATE SET ${col} = usage_counters.${col} + 1, updated_at = now()`);
  invalidateEntitlements(tenantId);
}

// ---------------------------------------------------------------------------
// Serializers for the frontend contract
// ---------------------------------------------------------------------------
export function serializePlan(plan: Plan | null) {
  if (!plan) return null;
  const features = normalizeFeatures(plan.features);
  return {
    code: plan.code, name: plan.name, description: plan.description,
    priceMonthlyPaise: plan.priceMonthlyPaise, priceYearlyPaise: plan.priceYearlyPaise,
    // maxShops = max branches per shop/business (domain alias maxBranches).
    maxShops: plan.maxShops, maxBranches: plan.maxShops, maxUsers: plan.maxUsers,
    maxBillsPerMonth: plan.maxBillsPerMonth, maxWhatsappPerMonth: plan.maxWhatsappPerMonth,
    features: { ...features, multiBranch: features.multiShop },
    isActive: plan.isActive, sortOrder: plan.sortOrder,
  };
}
export const withFeatureAliases = (f: PlanFeatures) => ({ ...f, multiBranch: f.multiShop });
export const withLimitAliases = (l: Entitlements["limits"]) => ({ ...l, maxBranches: l.maxShops });
export const withUsageAliases = (u: UsageSnapshot) => ({ ...u, branches: u.shops, branchesCount: u.shops });
export function serializeTenant(tenant: Tenant | null) {
  if (!tenant) return null;
  return {
    id: tenant.id, name: tenant.name, slug: tenant.slug,
    ownerName: tenant.ownerName, email: tenant.email, mobile: tenant.mobile,
    gstNumber: tenant.gstNumber, address: tenant.address, city: tenant.city,
    state: tenant.state, logoUrl: tenant.logoUrl, brandColor: tenant.brandColor,
    status: tenant.status, suspendedReason: tenant.suspendedReason,
    tradeType: (tenant as any).tradeType ?? "general_commission",
    customTradeName: (tenant as any).customTradeName ?? null,
    productLabel: (tenant as any).productLabel ?? null,
  };
}
export function serializeSubscription(ent: Entitlements | null) {
  if (!ent?.subscription) return null;
  const s = ent.subscription;
  return {
    id: s.id, status: s.status, effectiveStatus: ent.effectiveStatus,
    planCode: s.planCode, billingCycle: s.billingCycle,
    trialEndsAt: s.trialEndsAt, currentPeriodStart: s.currentPeriodStart,
    currentPeriodEnd: s.currentPeriodEnd, graceEndsAt: s.graceEndsAt,
    cancelAtPeriodEnd: s.cancelAtPeriodEnd, cancelledAt: s.cancelledAt,
    suspendedAt: s.suspendedAt, suspendedReason: s.suspendedReason,
  };
}

/** Extended user payload: GET /api/user, login and signup all return this. */
export async function buildUserPayload(user: any, selectedShopId: number | null) {
  let ent: Entitlements | null = null;
  let tenantId: number | null = user.tenantId ?? null;
  let supportShop: { id: number; name: string; tamilName: string | null; tenantId: number } | null = null;
  if (user.isPlatformAdmin && selectedShopId) {
    const [shop] = await db.select({ id: shops.id, name: shops.name, tamilName: shops.tamilName, tenantId: shops.tenantId }).from(shops)
      .where(eq(shops.id, selectedShopId)).limit(1);
    supportShop = shop ?? null;
    tenantId = shop?.tenantId ?? null;
  }
  if (tenantId) ent = await getEntitlements(tenantId).catch(() => null);
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    shopId: user.shopId ?? null,
    tenantId: user.tenantId ?? null,
    isPlatformAdmin: Boolean(user.isPlatformAdmin),
    email: user.email ?? null,
    mobile: user.mobile ?? null,
    fullName: user.fullName ?? null,
    accessibleShopIds: user.accessibleShopIds || [],
    canAccessMultipleShops: Boolean(user.canAccessMultipleShops),
    isActive: Boolean(user.isActive),
    mustChangePassword: Boolean(user.mustChangePassword),
    permissions: user.permissions || [],
    selectedShopId,
    // Platform-admin shop access ("Open Shop"): explicit, session-scoped,
    // server-derived. Null for shop users and platform console (no shop).
    supportView: supportShop ? {
      active: true,
      tenantId: supportShop.tenantId,
      tenantName: ent?.tenant?.name ?? null,
      shopName: ent?.tenant?.name ?? supportShop.name,
      branchId: supportShop.id,
      branchName: supportShop.name,
      branchTamilName: supportShop.tamilName ?? null,
    } : null,
    // Domain aliases: tenant = shop/business, shop = branch.
    selectedBranchId: selectedShopId,
    branchId: user.shopId ?? null,
    businessId: user.tenantId ?? null,
    tenant: serializeTenant(ent?.tenant ?? null),
    business: serializeTenant(ent?.tenant ?? null),
    shop: serializeTenant(ent?.tenant ?? null),
    subscription: serializeSubscription(ent),
    plan: serializePlan(ent?.plan ?? null),
    features: withFeatureAliases(ent?.features ?? { multiShop: false, whatsappWeb: false, reportsPdf: false, ocr: false }),
    limits: withLimitAliases(ent?.limits ?? { maxShops: null, maxUsers: null, maxBillsPerMonth: null, maxWhatsappPerMonth: null }),
    usage: withUsageAliases(ent?.usage ?? { bills: 0, whatsapp: 0, ocr: 0, shops: 0, users: 0, periodStart: istPeriodStart() }),
    isReadOnly: ent?.isReadOnly ?? false,
    pricesArePlaceholders: PRICES_ARE_PLACEHOLDERS,
  };
}
