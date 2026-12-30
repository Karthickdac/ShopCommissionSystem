// SaaS API routes: public plans, tenant billing, platform console,
// tenant profile/export/audit/onboarding. Registered from routes.ts AFTER
// the global auth/tenant guard (public exceptions are handled there).
import type { Express, Request, Response } from "express";
import { and, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import * as XLSX from "xlsx";
import { db } from "./db";
import {
  auditLog, bankStatementTransactions, billCounters, billingInvoices,
  billingPayments, collections, customers, expenses, fuelLogs,
  labourAdvances, labourMuster, labourPayments, loadTrips, maintenanceLogs,
  parties, paymentLinkPayments, paymentLinks, plans, platformAnnouncements,
  products, purchaseVouchers, purchases, recurringExpenses, sales,
  shopPrintHeaders, shops, staffAdvances, staffAttendance, staffPayrolls,
  stockMovements, stockTransfers, subscriptions, supplierPaymentAllocations,
  supplierPayments, tenantFeatureFlags, tenants, usageCounters, users,
  whatsappMessageLog, whatsappSettings, whatsappSocketLeases,
} from "@shared/schema";
import {
  isValidEmail, monthlyEquivalentPaise, normalizeEmail, normalizeIndianMobile,
  PRICES_ARE_PLACEHOLDERS, addDays, addMonths, istPeriodStart, validatePassword, type BillingCycle,
} from "@shared/saas";
import {
  enforcementMode, getEntitlements as loadEntitlements, invalidateEntitlements as invalidate,
  serializePlan as serPlan, serializeSubscription as serSub,
  serializeTenant as serTenant, withFeatureAliases, withLimitAliases,
  withUsageAliases, writeAudit as audit,
} from "./entitlements";
import {
  billingConfigured, createCheckout, handleWebhookEvent, listInvoices,
  cleanIdempotencyKey, invoiceByIdempotencyKey, manualActivate, newInvoiceNumber,
  razorpayConfig, razorpayWebhookSecret,
  serializeInvoice, verifyCheckout, verifyWebhookSignature,
} from "./billing";
import { onboardingChecklist, signupTenant } from "./saas-service";
import { normalizeTradeType, tradeInfo, TRADE_TYPES } from "@shared/trade-types";
import { getContext, hashPassword, HttpError, isPlatformAdmin, saasErrorBody } from "./security";
import { storage } from "./storage";
import { validateLogoUrl } from "./shop-logo";
import {
  filterTenantSummaries, generateTempPassword, getPlatformSettings,
  isAnnouncementActive, parseAmountPaise, sanitizeFeatureOverrides,
  sanitizeLimitOverrides, serializeAnnouncement, setPlatformSettings, toCsv,
  PLATFORM_SETTING_KEYS, type PlatformSettingsValues,
} from "./platform-admin";

function fail(res: Response, e: unknown) {
  if (e instanceof HttpError) {
    return res.status(e.status).json(e.code ? saasErrorBody(e) : { error: e.message, message: e.message });
  }
  console.error("[saas] route error:", e instanceof Error ? e.message : e);
  return res.status(500).json({ error: "Internal server error" });
}
const requirePlatform = (req: Request, res: Response): boolean => {
  if (!isPlatformAdmin(req.user as any)) {
    res.status(403).json({ error: "Platform admin access required" });
    return false;
  }
  return true;
};
const requireTenantAdmin = (req: Request, res: Response): number | null => {
  const user: any = req.user;
  const ctx = getContext();
  const tenantId = ctx?.tenantId ?? user?.tenantId ?? null;
  if (!tenantId || (!isPlatformAdmin(user) && user.role !== "admin")) {
    res.status(403).json({ error: "Business admin access required" });
    return null;
  }
  return tenantId;
};

async function tenantSummary(tenant: typeof tenants.$inferSelect) {
  const ent = await loadEntitlements(tenant.id);
  return {
    // Domain: tenant = shop/business; shops = its branches.
    tenant: serTenant(tenant),
    business: serTenant(tenant),
    shop: serTenant(tenant),
    subscription: serSub(ent),
    plan: serPlan(ent?.plan ?? null),
    effectiveStatus: ent?.effectiveStatus ?? "suspended",
    isReadOnly: ent?.isReadOnly ?? true,
    usage: ent ? withUsageAliases(ent.usage) : null,
    limits: ent ? withLimitAliases(ent.limits) : null,
    features: ent ? withFeatureAliases(ent.features) : null,
    featureFlags: ent?.featureOverrides ?? {},
    featureOverrides: ent?.featureOverrides ?? {},
    limitOverrides: ent?.limitOverrides ?? {},
    shopsCount: ent?.usage.shops ?? 0,
    branchesCount: ent?.usage.shops ?? 0,
    usersCount: ent?.usage.users ?? 0,
  };
}


const serializePayment = (p: typeof billingPayments.$inferSelect, tenantName?: string | null) => ({
  id: p.id, invoiceId: p.invoiceId, tenantId: p.tenantId,
  ...(tenantName !== undefined ? { tenantName, shopName: tenantName } : {}),
  provider: p.provider, providerPaymentId: p.providerPaymentId,
  providerOrderId: p.providerOrderId, amountPaise: p.amountPaise,
  status: p.status, method: p.method, recordedByUserId: p.recordedByUserId,
  note: (p.raw as any)?.note ?? null, createdAt: p.createdAt,
});

function sendCsv(res: Response, filename: string, csv: string) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
}

/** Full tenant data workbook (tenant self-export + platform export share
 *  this). Photo/Aadhaar blobs are stripped; suppliers = parties. */
async function buildTenantExportWorkbook(tenantId: number) {
  const tenantShops = await storage.getTenantShops(tenantId);
  const shopIds = tenantShops.map((s) => s.id);
  const inShops = (col: any) => shopIds.length ? inArray(col, shopIds) : sql`false`;
  const [customerRows, supplierRows, productRows, saleRows, collectionRows, purchaseRows, paymentRows] =
    await Promise.all([
      db.select().from(customers).where(inShops(customers.shopId)),
      db.select().from(parties).where(inShops(parties.shopId)),
      db.select().from(products).where(inShops(products.shopId)),
      db.select().from(sales).where(inShops(sales.shopId)),
      db.select().from(collections).where(inShops(collections.shopId)),
      db.select().from(purchases).where(inShops(purchases.shopId)),
      db.select().from(supplierPayments).where(inShops(supplierPayments.shopId)),
    ]);
  const strip = (rows: any[]) => rows.map(
    ({ profilePhoto, aadhaarFrontPhoto, aadhaarBackPhoto, ...r }) => r);
  const stripSupplier = (rows: any[]) => rows.map(
    ({ accountNumber, ifscCode, ...r }) => r);
  const wb = XLSX.utils.book_new();
  const sheet = (name: string, rows: any[]) =>
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{}]), name);
  sheet("Customers", strip(customerRows));
  sheet("Suppliers", stripSupplier(supplierRows));
  sheet("Products", productRows);
  sheet("Sales", saleRows);
  sheet("Collections", collectionRows);
  sheet("Purchases", purchaseRows);
  sheet("SupplierPayments", paymentRows);
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return {
    buffer,
    counts: {
      customers: customerRows.length, suppliers: supplierRows.length,
      products: productRows.length, sales: saleRows.length,
      collections: collectionRows.length, purchases: purchaseRows.length,
      supplierPayments: paymentRows.length,
    },
  };
}

export function registerSaasRoutes(app: Express) {
  // ---- Public plans -------------------------------------------------------
  app.get("/api/plans", async (_req, res) => {
    try {
      const rows = await db.select().from(plans)
        .where(eq(plans.isActive, true)).orderBy(plans.sortOrder);
      res.json({ plans: rows.map(serPlan), pricesArePlaceholders: PRICES_ARE_PLACEHOLDERS });
    } catch (e) { fail(res, e); }
  });

  // ---- Billing (tenant admin) ---------------------------------------------
  app.get("/api/billing/subscription", async (req, res) => {
    try {
      const tenantId = requireTenantAdmin(req, res);
      if (!tenantId) return;
      const ent = await loadEntitlements(tenantId);
      const cfg = razorpayConfig();
      const allPlans = await db.select().from(plans)
        .where(eq(plans.isActive, true)).orderBy(plans.sortOrder);
      res.json({
        configured: billingConfigured(),
        testMode: cfg?.testMode ?? false,
        subscription: serSub(ent),
        plan: serPlan(ent?.plan ?? null),
        plans: allPlans.map(serPlan),
        usage: ent ? withUsageAliases(ent.usage) : null,
        limits: ent ? withLimitAliases(ent.limits) : null,
        features: ent ? withFeatureAliases(ent.features) : null,
        invoices: (await listInvoices(tenantId)).map(serializeInvoice),
        effectiveStatus: ent?.effectiveStatus ?? "suspended",
        isReadOnly: ent?.isReadOnly ?? true,
        pricesArePlaceholders: PRICES_ARE_PLACEHOLDERS,
      });
    } catch (e) { fail(res, e); }
  });

  app.post("/api/billing/checkout", async (req, res) => {
    try {
      const tenantId = requireTenantAdmin(req, res);
      if (!tenantId) return;
      const planCode = String(req.body?.planCode || "");
      const cycle: BillingCycle = req.body?.cycle === "yearly" ? "yearly" : "monthly";
      const result = await createCheckout({
        tenantId, planCode, cycle, actorUserId: (req.user as any).id, ip: req.ip,
        idempotencyKey: req.body?.idempotencyKey ?? req.headers["idempotency-key"],
      });
      res.json(result);
    } catch (e) {
      if (e instanceof HttpError && e.status === 501) {
        return res.status(501).json({ configured: false, error: e.message });
      }
      fail(res, e);
    }
  });

  app.post("/api/billing/verify", async (req, res) => {
    try {
      const tenantId = requireTenantAdmin(req, res);
      if (!tenantId) return;
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
      const orderId = String(req.body?.orderId || razorpay_order_id || "");
      const paymentId = String(req.body?.paymentId || razorpay_payment_id || "");
      const signature = String(req.body?.signature || razorpay_signature || "");
      if (!orderId || !paymentId || !signature) {
        return res.status(400).json({ error: "orderId, paymentId and signature are required" });
      }
      const result = await verifyCheckout({
        tenantId, orderId, paymentId, signature,
        actorUserId: (req.user as any).id, ip: req.ip,
      });
      await audit({
        tenantId, action: "billing.verify", entityType: "billing_invoice",
        metadata: { invoiceNumber: result.invoiceNumber, alreadyPaid: result.alreadyPaid }, ip: req.ip,
      });
      res.json(result);
    } catch (e) { fail(res, e); }
  });

  // Razorpay webhook: public + CSRF-exempt, HMAC over raw body (captured in
  // server/index.ts). Bad signature -> 400, no state change.
  app.post("/api/billing/webhook", async (req, res) => {
    try {
      const webhookSecret = razorpayWebhookSecret();
      const signature = String(req.get("x-razorpay-signature") || "");
      const rawBody: Buffer | undefined = (req as any).rawBody;
      if (!webhookSecret || !rawBody ||
          !verifyWebhookSignature(rawBody, signature, webhookSecret)) {
        return res.status(400).json({ error: "Invalid webhook signature" });
      }
      const event = JSON.parse(rawBody.toString("utf8"));
      await handleWebhookEvent(event, req.ip);
      res.json({ received: true });
    } catch (e) {
      console.error("[billing] webhook error:", e instanceof Error ? e.message : e);
      res.status(400).json({ error: "Webhook processing failed" });
    }
  });

  // ---- Tenant onboarding / profile / audit / export -----------------------
  app.get("/api/tenant/onboarding", async (req, res) => {
    try {
      const ctx = getContext();
      const tenantId = ctx?.tenantId ?? (req.user as any)?.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Select a tenant shop first" });
      res.json(await onboardingChecklist(tenantId));
    } catch (e) { fail(res, e); }
  });

  app.get("/api/tenant/profile", async (req, res) => {
    try {
      const tenantId = requireTenantAdmin(req, res);
      if (!tenantId) return;
      const ent = await loadEntitlements(tenantId);
      const tenantShops = await storage.getTenantShops(tenantId);
      const headers = tenantShops.length
        ? await db.select().from(shopPrintHeaders)
            .where(inArray(shopPrintHeaders.shopId, tenantShops.map((s) => s.id)))
        : [];
      res.json({
        tenant: serTenant(ent?.tenant ?? null),
        business: serTenant(ent?.tenant ?? null),
        shop: serTenant(ent?.tenant ?? null),
        subscription: serSub(ent), plan: serPlan(ent?.plan ?? null),
        shops: tenantShops.map((s) => ({
          id: s.id, name: s.name, tamilName: s.tamilName, city: s.city,
          phone: s.phone, email: s.email, gstNumber: s.gstNumber,
          address: s.address, isActive: s.isActive, tenantId: s.tenantId,
        })),
        branches: tenantShops.map((s) => ({
          id: s.id, name: s.name, tamilName: s.tamilName, city: s.city,
          phone: s.phone, email: s.email, gstNumber: s.gstNumber,
          address: s.address, isActive: s.isActive, tenantId: s.tenantId,
        })),
        printHeaders: headers,
      });
    } catch (e) { fail(res, e); }
  });

  app.patch("/api/tenant/profile", async (req, res) => {
    try {
      const tenantId = requireTenantAdmin(req, res);
      if (!tenantId) return;
      const body = req.body || {};
      const updates: Record<string, unknown> = {};
      const str = (key: string, max: number) => {
        if (body[key] === undefined) return;
        const v = body[key] == null ? null : String(body[key]).trim();
        if (v && v.length > max) throw new HttpError(400, `${key} is too long`);
        updates[key] = v || null;
      };
      str("name", 120); str("ownerName", 120); str("gstNumber", 20);
      str("address", 500); str("city", 80); str("state", 80);
      if (body.logoUrl !== undefined) { try { updates.logoUrl = validateLogoUrl(body.logoUrl); } catch (e:any) { throw new HttpError(400, e.message); } } str("brandColor", 32);
      str("customTradeName", 80); str("productLabel", 40);
      if (body.tradeType !== undefined) {
        const tt = String(body.tradeType || "");
        if (!(TRADE_TYPES as readonly string[]).includes(tt))
          throw new HttpError(400, "Unknown trade type");
        updates.tradeType = tt;
      }
      if (updates.name !== undefined && !updates.name) throw new HttpError(400, "Business name is required");
      if (body.email !== undefined) {
        const email = normalizeEmail(body.email);
        if (email && !isValidEmail(email)) throw new HttpError(400, "Enter a valid email address");
        if (email) {
          const [dupe] = await db.select({ id: users.id }).from(users)
            .where(and(eq(users.email, email), sql`${users.tenantId} IS DISTINCT FROM ${tenantId}`))
            .limit(1);
          if (dupe) throw new HttpError(409, "That email is already used by another account");
        }
        updates.email = email;
      }
      if (body.mobile !== undefined) {
        const mobile = body.mobile ? normalizeIndianMobile(body.mobile) : null;
        if (body.mobile && !mobile) throw new HttpError(400, "Enter a valid Indian mobile number");
        if (mobile) {
          const [dupe] = await db.select({ id: users.id }).from(users)
            .where(and(eq(users.mobile, mobile), sql`${users.tenantId} IS DISTINCT FROM ${tenantId}`))
            .limit(1);
          if (dupe) throw new HttpError(409, "That mobile is already used by another account");
        }
        updates.mobile = mobile;
      }
      if (!Object.keys(updates).length) return res.status(400).json({ error: "Nothing to update" });
      const [tenant] = await db.update(tenants)
        .set({ ...updates, updatedAt: new Date() } as any)
        .where(eq(tenants.id, tenantId)).returning();
      if (updates.tradeType) {
        await db.update(shops).set({ businessType: String(updates.tradeType) })
          .where(eq(shops.tenantId, tenantId));
      }
      invalidate(tenantId);
      await audit({
        tenantId, action: "tenant.profile_updated", entityType: "tenant", entityId: tenantId,
        metadata: { fields: Object.keys(updates) }, ip: req.ip,
      });
      res.json({ tenant: serTenant(tenant), business: serTenant(tenant), shop: serTenant(tenant) });
    } catch (e) { fail(res, e); }
  });

  // Import trade template products (missing only; never duplicates/edits rates).
  app.post("/api/tenant/trade-template", async (req, res) => {
    try {
      const tenantId = requireTenantAdmin(req, res);
      if (!tenantId) return;
      const ent = await loadEntitlements(tenantId);
      const tradeType = normalizeTradeType(req.body?.tradeType ?? (ent?.tenant as any)?.tradeType);
      const tenantShops = await storage.getTenantShops(tenantId);
      const wanted = Number(req.body?.shopId) || tenantShops[0]?.id;
      const shop = tenantShops.find((x) => x.id === wanted) ?? tenantShops[0];
      if (!shop) return res.status(400).json({ error: "No branch found" });
      const existing = await db.select().from(products).where(eq(products.shopId, shop.id));
      const have = new Set(existing.map((p) => p.englishName.trim().toLowerCase()));
      const missing = tradeInfo(tradeType).products.filter(
        (p) => !have.has(p.englishName.trim().toLowerCase()));
      if (missing.length) {
        await db.insert(products).values(missing.map((p) => ({
          shopId: shop.id, englishName: p.englishName, tamilName: p.tamilName,
          price: "0", unit: p.unit, category: p.category,
        })));
      }
      await audit({ tenantId, action: "tenant.trade_template_imported",
        entityType: "tenant", entityId: tenantId,
        metadata: { tradeType, added: missing.length, shopId: shop.id }, ip: req.ip });
      res.json({ tradeType, shopId: shop.id, added: missing.length,
        skipped: tradeInfo(tradeType).products.length - missing.length });
    } catch (e) { fail(res, e); }
  });

  app.get("/api/tenant/audit", async (req, res) => {
    try {
      const tenantId = requireTenantAdmin(req, res);
      if (!tenantId) return;
      const limit = Math.min(Math.max(parseInt(String(req.query.limit || "100"), 10) || 100, 1), 500);
      const rows = await db.select().from(auditLog)
        .where(eq(auditLog.tenantId, tenantId))
        .orderBy(desc(auditLog.createdAt)).limit(limit);
      res.json({ entries: rows });
    } catch (e) { fail(res, e); }
  });

  // Data export — allowed while read-only/suspended (never lock out data).
  app.get("/api/tenant/export", async (req, res) => {
    try {
      const tenantId = requireTenantAdmin(req, res);
      if (!tenantId) return;
      const { buffer, counts } = await buildTenantExportWorkbook(tenantId);
      await audit({
        tenantId, action: "tenant.export", entityType: "tenant", entityId: tenantId,
        metadata: { customers: counts.customers, sales: counts.sales, collections: counts.collections },
        ip: req.ip,
      });
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="tenant-${tenantId}-export.xlsx"`);
      res.send(buffer);
    } catch (e) { fail(res, e); }
  });

  // ---- Platform console ----------------------------------------------------
  app.get("/api/platform/overview", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const allTenants = await db.select().from(tenants);
      const byStatus: Record<string, number> = {};
      const byPlan: Record<string, number> = {};
      const byTrade: Record<string, number> = {};
      let mrrPaise = 0;
      const now = new Date();
      const in7d = addDays(now, 7);
      const expiringTrials: Array<Record<string, unknown>> = [];
      let newShops30d = 0;
      for (const tenant of allTenants) {
        const ent = await loadEntitlements(tenant.id);
        const status = ent?.effectiveStatus ?? "suspended";
        byStatus[status] = (byStatus[status] || 0) + 1;
        const code = ent?.plan?.code ?? "none";
        byPlan[code] = (byPlan[code] || 0) + 1;
        const trade = (tenant as any).tradeType || "general_commission";
        byTrade[trade] = (byTrade[trade] || 0) + 1;
        if (tenant.createdAt && new Date(tenant.createdAt) >= addDays(now, -30)) newShops30d++;
        if (ent?.plan && status === "active" && code !== "trial") {
          mrrPaise += monthlyEquivalentPaise(ent.plan, ent.subscription?.billingCycle);
        }
        const trialEnd = ent?.subscription?.trialEndsAt ?? ent?.subscription?.currentPeriodEnd;
        if (status === "trial" && trialEnd) {
          const end = new Date(trialEnd);
          if (end >= now && end <= in7d) {
            expiringTrials.push({
              tenantId: tenant.id, id: tenant.id, name: tenant.name,
              tenantName: tenant.name, planCode: code,
              trialEndsAt: end, currentPeriodEnd: ent?.subscription?.currentPeriodEnd ?? end,
              daysLeft: Math.ceil((end.getTime() - now.getTime()) / 86_400_000),
            });
          }
        }
      }
      // Revenue: captured billing payments, total + current IST month.
      const monthStart = new Date(`${istPeriodStart(now)}T00:00:00+05:30`);
      const [revenueRow] = await db.select({
        total: sql<number>`coalesce(sum(${billingPayments.amountPaise}),0)::bigint`,
        month: sql<number>`coalesce(sum(${billingPayments.amountPaise}) filter (where ${billingPayments.createdAt} >= ${monthStart.toISOString()}::timestamp),0)::bigint`,
      }).from(billingPayments).where(eq(billingPayments.status, "captured"));
      const invoiceRows = await db.select({
        status: billingInvoices.status,
        count: sql<number>`count(*)::int`,
      }).from(billingInvoices).groupBy(billingInvoices.status);
      const invoicesByStatus: Record<string, number> = {};
      for (const r of invoiceRows) invoicesByStatus[r.status] = Number(r.count);
      const [paidTenantRow] = await db.select({
        count: sql<number>`count(distinct ${billingInvoices.tenantId})::int`,
      }).from(billingInvoices).where(eq(billingInvoices.status, "paid"));
      const paidTenants = Number(paidTenantRow?.count ?? 0);
      const trialConversionPercent = allTenants.length
        ? Math.round((paidTenants / allTenants.length) * 1000) / 10 : 0;
      // WhatsApp connected: branch has a paired number or live lease.
      const waRows = await db.select({
        tenantId: shops.tenantId, shopId: shops.id,
        number: whatsappSettings.webConnectedNumber,
        connectionStatus: whatsappSettings.connectionStatus,
        leaseState: whatsappSocketLeases.state,
        leaseExpiresAt: whatsappSocketLeases.expiresAt,
      }).from(shops)
        .leftJoin(whatsappSettings, eq(whatsappSettings.shopId, shops.id))
        .leftJoin(whatsappSocketLeases, eq(whatsappSocketLeases.shopId, shops.id));
      const waConnectedTenants = new Set<number>();
      let waConnectedBranches = 0;
      for (const r of waRows) {
        const leaseLive = r.leaseState === "connected" &&
          (!r.leaseExpiresAt || new Date(r.leaseExpiresAt) > now);
        if (r.number || r.connectionStatus === "connected" || leaseLive) {
          waConnectedBranches++;
          waConnectedTenants.add(r.tenantId);
        }
      }
      const recentAudit = await db.select().from(auditLog)
        .orderBy(desc(auditLog.createdAt)).limit(20);
      res.json({
        tenantsTotal: allTenants.length, byStatus, byPlan, byTrade,
        active: byStatus.active || 0, trial: byStatus.trial || 0,
        pastDue: byStatus.past_due || 0, suspended: byStatus.suspended || 0,
        mrrPaise, pricesArePlaceholders: PRICES_ARE_PLACEHOLDERS, recentAudit,
        revenueCollectedPaise: Number(revenueRow?.total ?? 0),
        revenueThisMonthPaise: Number(revenueRow?.month ?? 0),
        invoicesPending: invoicesByStatus.pending || 0,
        invoicesPaid: invoicesByStatus.paid || 0,
        invoicesByStatus,
        trialConversionPercent,
        trialConversion: {
          paidTenants, totalTenants: allTenants.length,
          percent: trialConversionPercent,
        },
        expiringTrials7d: expiringTrials.length,
        expiringTrials,
        newShops30d, newTenants30d: newShops30d,
        whatsappConnectedShops: waConnectedTenants.size,
        whatsappConnectedBranches: waConnectedBranches,
      });
    } catch (e) { fail(res, e); }
  });

  app.get("/api/platform/tenants", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const search = String(req.query.search || "").trim();
      const rows = search
        ? await db.select().from(tenants).where(or(
            ilike(tenants.name, `%${search}%`), ilike(tenants.slug, `%${search}%`),
            ilike(tenants.email, `%${search}%`), ilike(tenants.mobile, `%${search}%`),
          )).orderBy(desc(tenants.createdAt)).limit(200)
        : await db.select().from(tenants).orderBy(desc(tenants.createdAt)).limit(200);
      const all = await Promise.all(rows.map(tenantSummary));
      const summaries = filterTenantSummaries(all, {
        status: String(req.query.status || "") || undefined,
        plan: String(req.query.plan || req.query.planCode || "") || undefined,
        tradeType: String(req.query.tradeType || "") || undefined,
      });
      res.json({ tenants: summaries, businesses: summaries, shops: summaries });
    } catch (e) { fail(res, e); }
  });

  app.get("/api/platform/tenants/:id", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const id = parseInt(req.params.id, 10);
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
      if (!tenant) return res.status(404).json({ error: "Tenant not found" });
      const summary = await tenantSummary(tenant);
      const ent = await loadEntitlements(id);
      const tenantShops = await storage.getTenantShops(id);
      const shopIds = tenantShops.map((x) => x.id);
      const tenantUsers = await db.select().from(users)
        .where(eq(users.tenantId, id)).orderBy(users.username);
      const auditRows = await db.select().from(auditLog)
        .where(eq(auditLog.tenantId, id)).orderBy(desc(auditLog.createdAt)).limit(50);
      const waSettings = shopIds.length
        ? await db.select().from(whatsappSettings)
            .where(inArray(whatsappSettings.shopId, shopIds)) : [];
      const waLeases = shopIds.length
        ? await db.select().from(whatsappSocketLeases)
            .where(inArray(whatsappSocketLeases.shopId, shopIds)) : [];
      const now = new Date();
      const whatsapp = tenantShops.map((shop) => {
        const settings = waSettings.find((x) => x.shopId === shop.id);
        const lease = waLeases.find((x) => x.shopId === shop.id);
        const leaseLive = lease?.state === "connected" &&
          (!lease.expiresAt || new Date(lease.expiresAt) > now);
        const isConnected = Boolean(settings?.webConnectedNumber) ||
          settings?.connectionStatus === "connected" || leaseLive;
        return {
          shopId: shop.id, branchId: shop.id, shopName: shop.name, branchName: shop.name,
          provider: settings?.provider ?? shop.whatsappProvider ?? "whatsapp_web",
          isEnabled: Boolean(settings?.isEnabled ?? shop.whatsappEnabled),
          status: lease?.state ?? settings?.connectionStatus ?? "untested",
          connectionStatus: settings?.connectionStatus ?? "untested",
          isConnected, connected: isConnected,
          connectedNumber: settings?.webConnectedNumber ?? null,
          number: settings?.webConnectedNumber ?? null,
          connectedName: settings?.webConnectedName ?? null,
          lastConnectedAt: settings?.webLastConnectedAt ?? null,
          lastConnected: settings?.webLastConnectedAt ?? null,
          lastConnectionTest: settings?.lastConnectionTest ?? null,
          lastError: settings?.lastError ?? null,
          lease: lease ? {
            state: lease.state, generation: lease.generation,
            expiresAt: lease.expiresAt, conflictUntil: lease.conflictUntil,
            updatedAt: lease.updatedAt, hasOwner: Boolean(lease.owner),
            isLive: Boolean(lease.expiresAt && new Date(lease.expiresAt) > now),
          } : null,
        };
      });
      const paymentRows = await db.select().from(billingPayments)
        .where(eq(billingPayments.tenantId, id))
        .orderBy(desc(billingPayments.createdAt)).limit(100);
      const branchList = tenantShops.map((x) => ({
        id: x.id, name: x.name, tamilName: x.tamilName, city: x.city,
        address: x.address, phone: x.phone, email: x.email,
        gstNumber: x.gstNumber, isActive: x.isActive,
      }));
      res.json({
        ...summary,
        shops: branchList,
        branches: branchList,
        users: tenantUsers.map((u) => ({
          id: u.id, username: u.username, role: u.role, shopId: u.shopId,
          email: u.email, mobile: u.mobile, fullName: u.fullName, isActive: u.isActive,
          mustChangePassword: u.mustChangePassword,
          failedLoginAttempts: u.failedLoginAttempts, lockedUntil: u.lockedUntil,
          lastLoginAt: u.lastLoginAt,
          accessibleShopIds: u.accessibleShopIds,
        })),
        invoices: (await listInvoices(id)).map(serializeInvoice),
        payments: paymentRows.map((x) => serializePayment(x)),
        whatsapp, whatsappBranches: whatsapp,
        featureFlags: ent?.featureOverrides ?? {},
        featureOverrides: ent?.featureOverrides ?? {},
        limitOverrides: ent?.limitOverrides ?? {},
        overrides: {
          flags: ent?.featureOverrides ?? {},
          limits: ent?.limitOverrides ?? {},
        },
        audit: auditRows,
      });
    } catch (e) { fail(res, e); }
  });

  const platformTenantAction = (action: string, handler: (req: Request, tenantId: number) => Promise<any>) =>
    async (req: Request, res: Response) => {
      try {
        if (!requirePlatform(req, res)) return;
        const id = parseInt(req.params.id, 10);
        const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
        if (!tenant) return res.status(404).json({ error: "Tenant not found" });
        const result = await handler(req, id);
        invalidate(id);
        await audit({
          tenantId: id, actorRole: "platform_admin", action,
          entityType: "tenant", entityId: id,
          metadata: { reason: String(req.body?.reason || "").slice(0, 300) || undefined,
                      planCode: req.body?.planCode, days: req.body?.days, months: req.body?.months },
          ip: req.ip,
        });
        const [fresh] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
        res.json({ success: true, ...(result || {}), ...(await tenantSummary(fresh)) });
      } catch (e) { fail(res, e); }
    };

  app.post("/api/platform/tenants/:id/suspend", platformTenantAction("platform.tenant_suspended", async (req, id) => {
    const reason = String(req.body?.reason || "Suspended by platform admin").slice(0, 500);
    await db.update(tenants).set({ status: "suspended", suspendedReason: reason, updatedAt: new Date() })
      .where(eq(tenants.id, id));
  }));
  app.post("/api/platform/tenants/:id/reactivate", platformTenantAction("platform.tenant_reactivated", async (_req, id) => {
    await db.update(tenants).set({ status: "active", suspendedReason: null, updatedAt: new Date() })
      .where(eq(tenants.id, id));
    await db.update(subscriptions)
      .set({ suspendedAt: null, suspendedReason: null, updatedAt: new Date() })
      .where(and(eq(subscriptions.tenantId, id), eq(subscriptions.status, "suspended")));
  }));
  app.post("/api/platform/tenants/:id/extend-trial", platformTenantAction("platform.trial_extended", async (req, id) => {
    const days = Math.min(Math.max(parseInt(String(req.body?.days || "7"), 10) || 7, 1), 365);
    const ent = await loadEntitlements(id);
    const base = ent?.subscription?.currentPeriodEnd && new Date(ent.subscription.currentPeriodEnd) > new Date()
      ? new Date(ent.subscription.currentPeriodEnd) : new Date();
    const end = addDays(base, days);
    await db.insert(subscriptions).values({
      tenantId: id, planCode: "trial", status: "trial", trialEndsAt: end,
      currentPeriodStart: new Date(), currentPeriodEnd: end, graceEndsAt: addDays(end, 7),
    }).onConflictDoUpdate({
      target: subscriptions.tenantId,
      set: { status: "trial", trialEndsAt: end, currentPeriodEnd: end,
             graceEndsAt: addDays(end, 7), suspendedAt: null, suspendedReason: null, updatedAt: new Date() },
    });
    await db.update(tenants).set({ status: "active", suspendedReason: null, updatedAt: new Date() })
      .where(eq(tenants.id, id));
  }));
  // Immediate plan change as a platform comp: sets plan + active for 1 month
  // (audited). Paid upgrades should normally go through /activate or checkout.
  app.post("/api/platform/tenants/:id/change-plan", platformTenantAction("platform.plan_changed", async (req, id) => {
    const planCode = String(req.body?.planCode || "");
    const [plan] = await db.select().from(plans).where(eq(plans.code, planCode as any)).limit(1);
    if (!plan) throw new HttpError(400, "Unknown plan");
    const now = new Date();
    const end = addDays(now, 30);
    await db.insert(subscriptions).values({
      tenantId: id, planCode: plan.code, status: plan.code === "trial" ? "trial" : "active",
      billingCycle: "monthly", currentPeriodStart: now, currentPeriodEnd: end,
      graceEndsAt: addDays(end, 7), trialEndsAt: plan.code === "trial" ? end : null,
    }).onConflictDoUpdate({
      target: subscriptions.tenantId,
      set: { planCode: plan.code, status: plan.code === "trial" ? "trial" : "active",
             billingCycle: "monthly", currentPeriodStart: now, currentPeriodEnd: end,
             graceEndsAt: addDays(end, 7), suspendedAt: null, suspendedReason: null, updatedAt: now },
    });
  }));
  app.post("/api/platform/tenants/:id/activate", platformTenantAction("platform.manual_activation", async (req, id) => {
    const invoice = await manualActivate({
      tenantId: id, planCode: String(req.body?.planCode || "starter"),
      months: req.body?.months != null ? Number(req.body.months) : undefined,
      cycle: req.body?.cycle === "yearly" ? "yearly" : "monthly",
      amountPaise: req.body?.amountPaise != null ? Number(req.body.amountPaise) : undefined,
      note: String(req.body?.note || ""), recordedByUserId: (req.user as any).id, ip: req.ip,
      idempotencyKey: req.body?.idempotencyKey ?? req.headers["idempotency-key"],
    });
    await db.update(tenants).set({ status: "active", suspendedReason: null, updatedAt: new Date() })
      .where(eq(tenants.id, id));
    return { invoice: serializeInvoice(invoice) };
  }));

  app.get("/api/platform/plans", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const rows = await db.select().from(plans).orderBy(plans.sortOrder);
      res.json({ plans: rows.map(serPlan), pricesArePlaceholders: PRICES_ARE_PLACEHOLDERS });
    } catch (e) { fail(res, e); }
  });

  app.patch("/api/platform/plans/:code", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const code = String(req.params.code);
      const [plan] = await db.select().from(plans).where(eq(plans.code, code as any)).limit(1);
      if (!plan) return res.status(404).json({ error: "Plan not found" });
      const body = req.body || {};
      const updates: Record<string, unknown> = {};
      const nonNegInt = (key: string, nullable = false) => {
        if (body[key] === undefined) return;
        if (body[key] === null && nullable) { updates[key] = null; return; }
        const v = Number(body[key]);
        if (!Number.isInteger(v) || v < 0) throw new HttpError(400, `${key} must be a non-negative integer${nullable ? " or null (unlimited)" : ""}`);
        updates[key] = v;
      };
      nonNegInt("priceMonthlyPaise"); nonNegInt("priceYearlyPaise");
      if (body.maxBranches !== undefined && body.maxShops === undefined) body.maxShops = body.maxBranches;
      nonNegInt("maxShops", true); nonNegInt("maxUsers", true);
      nonNegInt("maxBillsPerMonth", true); nonNegInt("maxWhatsappPerMonth", true);
      nonNegInt("sortOrder");
      if (body.name !== undefined) updates.name = String(body.name).slice(0, 80);
      if (body.description !== undefined) updates.description = body.description == null ? null : String(body.description).slice(0, 500);
      if (body.isActive !== undefined) updates.isActive = Boolean(body.isActive);
      if (body.features !== undefined) {
        if (!body.features || typeof body.features !== "object") throw new HttpError(400, "features must be an object");
        const cur = (plan.features || {}) as unknown as Record<string, unknown>;
        updates.features = {
          multiShop: Boolean(body.features.multiShop ?? body.features.multiBranch ?? cur.multiShop),
          whatsappWeb: Boolean(body.features.whatsappWeb ?? cur.whatsappWeb),
          reportsPdf: Boolean(body.features.reportsPdf ?? cur.reportsPdf),
          ocr: Boolean(body.features.ocr ?? cur.ocr),
          staffLabour: Boolean(body.features.staffLabour ?? cur.staffLabour),
          vehicles: Boolean(body.features.vehicles ?? cur.vehicles),
          profitLoss: Boolean(body.features.profitLoss ?? cur.profitLoss),
          prioritySupport: Boolean(body.features.prioritySupport ?? cur.prioritySupport),
        };
      }
      if (!Object.keys(updates).length) return res.status(400).json({ error: "Nothing to update" });
      const [updated] = await db.update(plans)
        .set({ ...updates, updatedAt: new Date() } as any)
        .where(eq(plans.code, code as any)).returning();
      invalidate(null);
      await audit({
        actorRole: "platform_admin", action: "platform.plan_updated",
        entityType: "plan", entityId: code,
        metadata: { fields: Object.keys(updates) }, ip: req.ip,
      });
      res.json({ plan: serPlan(updated) });
    } catch (e) { fail(res, e); }
  });

  // Platform: reset a shop's transactions (trial/test data cleanup).
  // Deletes every transactional record for the tenant's branches and resets
  // bill counters + usage, in ONE transaction. Masters and opening balances
  // are kept: customers (+ opening), suppliers (+ opening), products,
  // places, users/staff/labourers/vehicles, expense categories, settings,
  // WhatsApp pairing/templates, subscription. WhatsApp message log and the
  // audit log are kept as the record of what happened. Requires the exact
  // shop/business name as confirmation; platform admin only.
  app.post("/api/platform/tenants/:id/reset-transactions", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const id = parseInt(req.params.id, 10);
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
      if (!tenant) return res.status(404).json({ error: "Tenant not found" });
      const confirm = String(req.body?.confirm || "").trim().toLowerCase();
      if (confirm !== tenant.name.trim().toLowerCase()) {
        return res.status(400).json({
          error: `Type the exact shop name "${tenant.name}" to confirm transaction reset`,
        });
      }
      const tenantShops = await storage.getTenantShops(id);
      const shopIds = tenantShops.map((s) => s.id);
      if (!shopIds.length) return res.status(400).json({ error: "Shop has no branches" });
      const deleted: Record<string, number> = {};
      await db.transaction(async (tx) => {
        // FK-safe order: children referencing collections/purchases first.
        const tables: Array<[string, any]> = [
          ["paymentLinkPayments", paymentLinkPayments],
          ["paymentLinks", paymentLinks],
          ["bankStatementTransactions", bankStatementTransactions],
          ["supplierPaymentAllocations", supplierPaymentAllocations],
          ["stockTransfers", stockTransfers],
          ["stockMovements", stockMovements],
          ["sales", sales],
          ["collections", collections],
          ["purchases", purchases],
          ["purchaseVouchers", purchaseVouchers],
          ["supplierPayments", supplierPayments],
          ["expenses", expenses],
          ["recurringExpenses", recurringExpenses],
          ["staffAttendance", staffAttendance],
          ["staffAdvances", staffAdvances],
          ["staffPayrolls", staffPayrolls],
          ["labourMuster", labourMuster],
          ["labourAdvances", labourAdvances],
          ["labourPayments", labourPayments],
          ["loadTrips", loadTrips],
          ["fuelLogs", fuelLogs],
          ["maintenanceLogs", maintenanceLogs],
        ];
        for (const [key, table] of tables) {
          const rows = await tx.delete(table)
            .where(inArray(table.shopId, shopIds))
            .returning({ id: table.id });
          deleted[key] = rows.length;
        }
        const counters = await tx.update(billCounters)
          .set({ currentNumber: 0, nextNumber: 1, updatedAt: new Date() })
          .where(inArray(billCounters.shopId, shopIds))
          .returning({ id: billCounters.id });
        deleted.billCountersReset = counters.length;
        const usage = await tx.delete(usageCounters)
          .where(eq(usageCounters.tenantId, id))
          .returning({ tenantId: usageCounters.tenantId });
        deleted.usageCounters = usage.length;
      });
      invalidate(id);
      await audit({
        tenantId: id, actorRole: "platform_admin",
        action: "platform.transactions_reset", entityType: "tenant", entityId: id,
        metadata: {
          shopIds, deleted,
          reason: String(req.body?.reason || "").slice(0, 300) || undefined,
          kept: "customers+opening, suppliers+opening, products, places, users, settings, whatsapp pairing/log",
        },
        ip: req.ip,
      });
      res.json({ success: true, tenantId: id, shopIds, deleted });
    } catch (e) { fail(res, e); }
  });

  app.get("/api/platform/audit", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const limit = Math.min(Math.max(parseInt(String(req.query.limit || "100"), 10) || 100, 1), 500);
      const tenantId = req.query.tenantId ? parseInt(String(req.query.tenantId), 10) : null;
      const rows = tenantId
        ? await db.select().from(auditLog).where(eq(auditLog.tenantId, tenantId))
            .orderBy(desc(auditLog.createdAt)).limit(limit)
        : await db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(limit);
      res.json({ entries: rows });
    } catch (e) { fail(res, e); }
  });
  // ---- Platform: create / edit shop, user password & active toggles -------
  app.post("/api/platform/tenants", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const body = req.body || {};
      const planCode = String(body.planCode || "trial");
      const months = Math.min(Math.max(Math.floor(Number(body.months ?? 1)) || 1, 1), 60);
      if (planCode !== "trial") {
        const [plan] = await db.select().from(plans)
          .where(eq(plans.code, planCode as any)).limit(1);
        if (!plan) return res.status(400).json({ error: "Unknown plan" });
      }
      const supplied = body.password != null && String(body.password).length > 0;
      if (supplied) {
        const passwordError = validatePassword(body.password);
        if (passwordError) return res.status(400).json({ error: passwordError });
      }
      const temporaryPassword = supplied ? String(body.password) : generateTempPassword();
      const businessName = body.businessName ?? body.name ?? body.shopName;
      const { tenant, shop, owner } = await signupTenant({
        businessName,
        ownerName: body.ownerName,
        mobile: body.mobile,
        email: body.email,
        password: temporaryPassword,
        city: body.city ?? null,
        shopName: body.shopName ?? businessName,
        tamilName: body.tamilName ?? body.shopName ?? businessName,
        tradeType: body.tradeType ?? "general_commission",
        customTradeName: body.customTradeName ?? null,
      }, req.ip);
      // Address/GST etc. on tenant + main branch (signupTenant has no fields).
      const strOrNull = (v: unknown, max: number) =>
        v == null || String(v).trim() === "" ? null : String(v).trim().slice(0, max);
      const address = strOrNull(body.address, 500);
      const city = strOrNull(body.city, 80);
      const state = strOrNull(body.state, 80);
      const gstNumber = strOrNull(body.gstNumber ?? body.gst, 20);
      const brandColor = strOrNull(body.brandColor, 32);
      await db.update(tenants).set({
        address, city, state, gstNumber, brandColor, updatedAt: new Date(),
      }).where(eq(tenants.id, tenant.id));
      await db.update(shops).set({
        address: address ?? "", city, gstNumber,
      }).where(eq(shops.id, shop.id));
      await db.update(users).set({ mustChangePassword: true })
        .where(eq(users.id, owner.id));
      let invoice = null;
      let activationError: string | null = null;
      if (planCode !== "trial") {
        try {
          invoice = serializeInvoice(await manualActivate({
            tenantId: tenant.id, planCode, months,
            cycle: body.cycle === "yearly" ? "yearly" : "monthly",
            amountPaise: parseAmountPaise(body) ?? undefined,
            note: String(body.note || "Created by platform admin"),
            recordedByUserId: (req.user as any).id, ip: req.ip,
          }));
        } catch (e) {
          // Shop + owner already exist; return them with the temp password
          // and surface the activation failure instead of orphaning the shop.
          activationError = e instanceof Error ? e.message : "Activation failed";
        }
      }
      invalidate(tenant.id);
      await audit({
        tenantId: tenant.id, actorRole: "platform_admin",
        action: "platform.tenant_created", entityType: "tenant", entityId: tenant.id,
        metadata: { planCode, months: planCode === "trial" ? undefined : months, username: owner.username },
        ip: req.ip,
      });
      const [fresh] = await db.select().from(tenants)
        .where(eq(tenants.id, tenant.id)).limit(1);
      res.status(201).json({
        success: true, ...(await tenantSummary(fresh)),
        username: owner.username,
        // Shown ONCE to the platform admin to hand over; never stored plain.
        temporaryPassword, passwordGenerated: !supplied,
        mustChangePassword: true,
        owner: { id: owner.id, username: owner.username, email: owner.email, mobile: owner.mobile },
        branchId: shop.id, invoice, activationError,
      });
    } catch (e) { fail(res, e); }
  });

  app.patch("/api/platform/tenants/:id", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const id = parseInt(req.params.id, 10);
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
      if (!tenant) return res.status(404).json({ error: "Tenant not found" });
      const body = req.body || {};
      const updates: Record<string, unknown> = {};
      const str = (key: string, max: number, alias?: string) => {
        const raw = body[key] !== undefined ? body[key] : alias ? body[alias] : undefined;
        if (raw === undefined) return;
        const v = raw == null ? null : String(raw).trim();
        if (v && v.length > max) throw new HttpError(400, `${key} is too long`);
        updates[key] = v || null;
      };
      str("name", 120); str("ownerName", 120); str("gstNumber", 20, "gst");
      str("address", 500); str("city", 80); str("state", 80); str("brandColor", 32);
      str("customTradeName", 80); str("productLabel", 40);
      if (updates.name !== undefined && !updates.name)
        throw new HttpError(400, "Business name is required");
      if (body.tradeType !== undefined) {
        const tt = String(body.tradeType || "");
        if (!(TRADE_TYPES as readonly string[]).includes(tt))
          throw new HttpError(400, "Unknown trade type");
        updates.tradeType = tt;
      }
      if (body.email !== undefined) {
        const email = normalizeEmail(body.email);
        if (email && !isValidEmail(email)) throw new HttpError(400, "Enter a valid email address");
        if (email) {
          const [dupeUser] = await db.select({ id: users.id }).from(users)
            .where(and(eq(users.email, email), sql`${users.tenantId} IS DISTINCT FROM ${id}`)).limit(1);
          const [dupeTenant] = await db.select({ id: tenants.id }).from(tenants)
            .where(and(eq(tenants.email, email), sql`${tenants.id} <> ${id}`)).limit(1);
          if (dupeUser || dupeTenant)
            throw new HttpError(409, "That email is already used by another account");
        }
        updates.email = email;
      }
      if (body.mobile !== undefined) {
        const mobile = body.mobile ? normalizeIndianMobile(body.mobile) : null;
        if (body.mobile && !mobile) throw new HttpError(400, "Enter a valid Indian mobile number");
        if (mobile) {
          const [dupeUser] = await db.select({ id: users.id }).from(users)
            .where(and(eq(users.mobile, mobile), sql`${users.tenantId} IS DISTINCT FROM ${id}`)).limit(1);
          const [dupeTenant] = await db.select({ id: tenants.id }).from(tenants)
            .where(and(eq(tenants.mobile, mobile), sql`${tenants.id} <> ${id}`)).limit(1);
          if (dupeUser || dupeTenant)
            throw new HttpError(409, "That mobile is already used by another account");
        }
        updates.mobile = mobile;
      }
      if (!Object.keys(updates).length)
        return res.status(400).json({ error: "Nothing to update" });
      const [updated] = await db.update(tenants)
        .set({ ...updates, updatedAt: new Date() } as any)
        .where(eq(tenants.id, id)).returning();
      if (updates.tradeType) {
        await db.update(shops).set({ businessType: String(updates.tradeType) })
          .where(eq(shops.tenantId, id));
      }
      // Keep main branch + owner login in sync with the profile.
      const tenantShops = await storage.getTenantShops(id);
      const main = tenantShops[0];
      if (main) {
        const branchUpdates: Record<string, unknown> = {};
        if (updates.address !== undefined) branchUpdates.address = updates.address ?? "";
        if (updates.city !== undefined) branchUpdates.city = updates.city;
        if (updates.gstNumber !== undefined) branchUpdates.gstNumber = updates.gstNumber;
        if (updates.email !== undefined) branchUpdates.email = updates.email;
        if (updates.mobile !== undefined) branchUpdates.phone = updates.mobile;
        if (Object.keys(branchUpdates).length) {
          await db.update(shops).set(branchUpdates as any).where(eq(shops.id, main.id));
        }
      }
      const userUpdates: Record<string, unknown> = {};
      if (updates.email !== undefined) userUpdates.email = updates.email;
      if (updates.mobile !== undefined) userUpdates.mobile = updates.mobile;
      if (updates.ownerName !== undefined) userUpdates.fullName = updates.ownerName;
      if (Object.keys(userUpdates).length) {
        const admins = await db.select({ id: users.id, username: users.username }).from(users)
          .where(and(eq(users.tenantId, id), eq(users.role, "admin")))
          .orderBy(users.id).limit(1);
        if (admins[0]) {
          if (updates.mobile && admins[0].username === tenant.mobile) {
            userUpdates.username = updates.mobile;
          }
          await db.update(users).set(userUpdates as any).where(eq(users.id, admins[0].id));
        }
      }
      invalidate(id);
      await audit({
        tenantId: id, actorRole: "platform_admin",
        action: "platform.tenant_profile_updated", entityType: "tenant", entityId: id,
        metadata: { fields: Object.keys(updates) }, ip: req.ip,
      });
      res.json({ success: true, ...(await tenantSummary(updated)) });
    } catch (e) { fail(res, e); }
  });

  const loadTenantUser = async (req: Request, res: Response) => {
    const tenantId = parseInt(req.params.id, 10);
    const userId = parseInt(req.params.userId, 10);
    const [tenant] = await db.select({ id: tenants.id }).from(tenants)
      .where(eq(tenants.id, tenantId)).limit(1);
    if (!tenant) { res.status(404).json({ error: "Tenant not found" }); return null; }
    const [user] = await db.select().from(users)
      .where(and(eq(users.id, userId), eq(users.tenantId, tenantId))).limit(1);
    if (!user) { res.status(404).json({ error: "User not found in this shop" }); return null; }
    return { tenantId, user };
  };

  app.post("/api/platform/tenants/:id/users/:userId/reset-password", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const found = await loadTenantUser(req, res);
      if (!found) return;
      const temporaryPassword = generateTempPassword();
      await db.update(users).set({
        password: await hashPassword(temporaryPassword),
        mustChangePassword: true, failedLoginAttempts: 0, lockedUntil: null,
      } as any).where(eq(users.id, found.user.id));
      await audit({
        tenantId: found.tenantId, actorRole: "platform_admin",
        action: "platform.user_password_reset", entityType: "user",
        entityId: found.user.id, metadata: { username: found.user.username }, ip: req.ip,
      });
      res.json({
        success: true, userId: found.user.id, username: found.user.username,
        temporaryPassword, mustChangePassword: true,
      });
    } catch (e) { fail(res, e); }
  });

  app.post("/api/platform/tenants/:id/users/:userId/toggle-active", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const found = await loadTenantUser(req, res);
      if (!found) return;
      const raw = req.body?.isActive !== undefined ? req.body.isActive : req.body?.active;
      if (typeof raw !== "boolean")
        return res.status(400).json({ error: "isActive (true/false) is required" });
      if (!raw && found.user.isActive && found.user.role === "admin") {
        const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(users)
          .where(and(eq(users.tenantId, found.tenantId), eq(users.role, "admin"),
            eq(users.isActive, true), sql`${users.id} <> ${found.user.id}`));
        if (!row?.count) {
          return res.status(409).json({
            error: "Cannot disable the last active admin of this shop",
          });
        }
      }
      const [updated] = await db.update(users).set({ isActive: raw })
        .where(eq(users.id, found.user.id)).returning();
      await audit({
        tenantId: found.tenantId, actorRole: "platform_admin",
        action: raw ? "platform.user_activated" : "platform.user_deactivated",
        entityType: "user", entityId: found.user.id,
        metadata: { username: found.user.username }, ip: req.ip,
      });
      res.json({
        success: true,
        user: {
          id: updated.id, username: updated.username, role: updated.role,
          email: updated.email, mobile: updated.mobile,
          fullName: updated.fullName, isActive: updated.isActive,
        },
      });
    } catch (e) { fail(res, e); }
  });

  // ---- Platform: billing across all shops + manual payment recording -----
  app.get("/api/platform/billing", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const status = String(req.query.status || "").trim();
      const limit = Math.min(Math.max(parseInt(String(req.query.limit || "200"), 10) || 200, 1), 1000);
      const invoiceQuery = db.select({
        invoice: billingInvoices, tenantName: tenants.name,
      }).from(billingInvoices)
        .leftJoin(tenants, eq(tenants.id, billingInvoices.tenantId));
      const invoiceRows = status
        ? await invoiceQuery.where(eq(billingInvoices.status, status as any))
            .orderBy(desc(billingInvoices.createdAt)).limit(limit)
        : await invoiceQuery.orderBy(desc(billingInvoices.createdAt)).limit(limit);
      const paymentQuery = db.select({
        payment: billingPayments, tenantName: tenants.name,
      }).from(billingPayments)
        .leftJoin(tenants, eq(tenants.id, billingPayments.tenantId));
      const paymentRows = status
        ? await paymentQuery.where(eq(billingPayments.status,
            (status === "paid" ? "captured" : status) as any))
            .orderBy(desc(billingPayments.createdAt)).limit(limit)
        : await paymentQuery.orderBy(desc(billingPayments.createdAt)).limit(limit);
      res.json({
        invoices: invoiceRows.map((r) => ({
          ...serializeInvoice(r.invoice),
          tenantId: r.invoice.tenantId, tenantName: r.tenantName, shopName: r.tenantName,
        })),
        payments: paymentRows.map((r) => serializePayment(r.payment, r.tenantName)),
      });
    } catch (e) { fail(res, e); }
  });

  app.post("/api/platform/tenants/:id/record-payment", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const id = parseInt(req.params.id, 10);
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
      if (!tenant) return res.status(404).json({ error: "Tenant not found" });
      const body = req.body || {};
      const amountPaise = parseAmountPaise(body);
      if (amountPaise == null || amountPaise <= 0)
        return res.status(400).json({ error: "amountRupees or amountPaise (positive) is required" });
      const months = Math.min(Math.max(Math.floor(Number(body.months ?? 1)) || 1, 1), 60);
      const method = String(body.method || "manual").slice(0, 40);
      const note = String(body.note || "").slice(0, 500);
      if (body.activate === true) {
        const currentEnt = await loadEntitlements(id);
        const activatePlan = String(body.planCode ||
          (currentEnt?.plan?.code && currentEnt.plan.code !== "trial"
            ? currentEnt.plan.code : "starter"));
        const invoice = await manualActivate({
          tenantId: id, planCode: activatePlan, months,
          cycle: body.cycle === "yearly" ? "yearly" : "monthly",
          amountPaise, note, recordedByUserId: (req.user as any).id, ip: req.ip,
          idempotencyKey: body.idempotencyKey ?? req.headers["idempotency-key"],
        });
        await db.update(tenants)
          .set({ status: "active", suspendedReason: null, updatedAt: new Date() })
          .where(eq(tenants.id, id));
        invalidate(id);
        await audit({
          tenantId: id, actorRole: "platform_admin",
          action: "platform.payment_recorded", entityType: "billing_invoice",
          entityId: invoice.id,
          metadata: { amountPaise, method, activate: true, months }, ip: req.ip,
        });
        const [fresh] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
        return res.json({
          success: true, activated: true, invoice: serializeInvoice(invoice),
          ...(await tenantSummary(fresh)),
        });
      }
      // Record-only: paid invoice + captured manual payment for the period
      // now..+months; subscription is NOT touched.
      const ent = await loadEntitlements(id);
      const planCode = String(body.planCode || ent?.plan?.code || "starter");
      const [plan] = await db.select().from(plans)
        .where(eq(plans.code, planCode as any)).limit(1);
      if (!plan) return res.status(400).json({ error: "Unknown plan" });
      const idemKey = cleanIdempotencyKey(body.idempotencyKey ?? req.headers["idempotency-key"]);
      const existingInv = await invoiceByIdempotencyKey(idemKey, id);
      if (existingInv) {
        // Retry/double-tap of the same record-payment: same invoice back,
        // no second paid invoice or payment row.
        return res.json({
          success: true, activated: false, duplicate: true,
          invoice: { ...serializeInvoice(existingInv), tenantId: id, tenantName: tenant.name },
        });
      }
      const now = new Date();
      const periodEnd = addMonths(now, months);
      const { invoice, payment } = await db.transaction(async (tx) => {
        const [inv] = await tx.insert(billingInvoices).values({
          tenantId: id, invoiceNumber: newInvoiceNumber(), planCode: plan.code,
          billingCycle: body.cycle === "yearly" ? "yearly" : "monthly",
          amountPaise, taxPaise: 0, totalPaise: amountPaise, currency: "INR",
          status: "paid", periodStart: now, periodEnd, paidAt: now, idempotencyKey: idemKey,
        }).returning();
        const [pay] = await tx.insert(billingPayments).values({
          invoiceId: inv.id, tenantId: id, provider: "manual",
          amountPaise, status: "captured", method,
          recordedByUserId: (req.user as any).id,
          raw: { note, months, recordedOnly: true },
        }).returning();
        return { invoice: inv, payment: pay };
      });
      await audit({
        tenantId: id, actorRole: "platform_admin",
        action: "platform.payment_recorded", entityType: "billing_invoice",
        entityId: invoice.id,
        metadata: { amountPaise, method, activate: false, months }, ip: req.ip,
      });
      res.json({
        success: true, activated: false,
        invoice: { ...serializeInvoice(invoice), tenantId: id, tenantName: tenant.name },
        payment: serializePayment(payment, tenant.name),
        ...(await tenantSummary(tenant)),
      });
    } catch (e) { fail(res, e); }
  });

  // ---- Announcements: platform CRUD + shop read ---------------------------
  const parseAnnouncementBody = (body: any, partial: boolean) => {
    const out: Record<string, unknown> = {};
    const title = body?.title !== undefined ? String(body.title).trim() : undefined;
    const text = body?.body !== undefined ? String(body.body).trim()
      : body?.message !== undefined ? String(body.message).trim() : undefined;
    if (!partial && !title) throw new HttpError(400, "title is required");
    if (!partial && !text) throw new HttpError(400, "body is required");
    if (title !== undefined) {
      if (!title || title.length > 200) throw new HttpError(400, "title must be 1-200 characters");
      out.title = title;
    }
    if (text !== undefined) {
      if (!text || text.length > 2000) throw new HttpError(400, "body must be 1-2000 characters");
      out.body = text;
    }
    const level = body?.level ?? body?.type ?? body?.severity;
    if (level !== undefined) {
      if (!["info", "warning", "critical"].includes(String(level)))
        throw new HttpError(400, "level must be info, warning or critical");
      out.level = String(level);
    }
    const active = body?.isActive !== undefined ? body.isActive : body?.active;
    if (active !== undefined) out.isActive = Boolean(active);
    for (const key of ["startsAt", "endsAt"] as const) {
      if (body?.[key] !== undefined) {
        if (body[key] == null || body[key] === "") { out[key] = null; continue; }
        const d = new Date(body[key]);
        if (Number.isNaN(d.getTime())) throw new HttpError(400, `${key} must be a valid date`);
        out[key] = d;
      }
    }
    if (out.startsAt && out.endsAt && (out.startsAt as Date) > (out.endsAt as Date))
      throw new HttpError(400, "startsAt must be before endsAt");
    return out;
  };

  app.get("/api/platform/announcements", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const rows = await db.select().from(platformAnnouncements)
        .orderBy(desc(platformAnnouncements.createdAt)).limit(200);
      res.json({ announcements: rows.map(serializeAnnouncement) });
    } catch (e) { fail(res, e); }
  });
  app.post("/api/platform/announcements", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const values = parseAnnouncementBody(req.body || {}, false);
      const [row] = await db.insert(platformAnnouncements).values({
        ...values, createdBy: (req.user as any).id,
      } as any).returning();
      await audit({
        actorRole: "platform_admin", action: "platform.announcement_created",
        entityType: "platform_announcement", entityId: row.id,
        metadata: { title: row.title, level: row.level }, ip: req.ip,
      });
      res.status(201).json({ success: true, announcement: serializeAnnouncement(row) });
    } catch (e) { fail(res, e); }
  });
  app.patch("/api/platform/announcements/:id", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const id = parseInt(req.params.id, 10);
      const values = parseAnnouncementBody(req.body || {}, true);
      if (!Object.keys(values).length)
        return res.status(400).json({ error: "Nothing to update" });
      const [row] = await db.update(platformAnnouncements)
        .set({ ...values, updatedAt: new Date() } as any)
        .where(eq(platformAnnouncements.id, id)).returning();
      if (!row) return res.status(404).json({ error: "Announcement not found" });
      await audit({
        actorRole: "platform_admin", action: "platform.announcement_updated",
        entityType: "platform_announcement", entityId: id,
        metadata: { fields: Object.keys(values) }, ip: req.ip,
      });
      res.json({ success: true, announcement: serializeAnnouncement(row) });
    } catch (e) { fail(res, e); }
  });
  app.delete("/api/platform/announcements/:id", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const id = parseInt(req.params.id, 10);
      const [row] = await db.delete(platformAnnouncements)
        .where(eq(platformAnnouncements.id, id)).returning();
      if (!row) return res.status(404).json({ error: "Announcement not found" });
      await audit({
        actorRole: "platform_admin", action: "platform.announcement_deleted",
        entityType: "platform_announcement", entityId: id,
        metadata: { title: row.title }, ip: req.ip,
      });
      res.json({ success: true });
    } catch (e) { fail(res, e); }
  });
  // Logged-in shops (any tenant user; platform too): active, in-window only.
  app.get("/api/announcements", async (req, res) => {
    try {
      if (!req.user) return res.status(401).json({ error: "Authentication required" });
      const rows = await db.select().from(platformAnnouncements)
        .where(eq(platformAnnouncements.isActive, true))
        .orderBy(desc(platformAnnouncements.createdAt)).limit(50);
      const now = new Date();
      res.json({
        announcements: rows.filter((r) => isAnnouncementActive(r, now))
          .map(serializeAnnouncement),
      });
    } catch (e) { fail(res, e); }
  });

  // ---- Platform settings + per-tenant feature flags -----------------------
  app.get("/api/platform/settings", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const settings = await getPlatformSettings();
      res.json({ settings, ...settings });
    } catch (e) { fail(res, e); }
  });
  app.patch("/api/platform/settings", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const body = req.body?.settings && typeof req.body.settings === "object"
        ? req.body.settings : (req.body || {});
      const patch: Partial<PlatformSettingsValues> = {};
      for (const key of PLATFORM_SETTING_KEYS) {
        if (body[key] === undefined) continue;
        if (typeof body[key] !== "boolean")
          return res.status(400).json({ error: `${key} must be true or false` });
        patch[key] = body[key];
      }
      if (!Object.keys(patch).length)
        return res.status(400).json({ error: "Nothing to update" });
      const settings = await setPlatformSettings(patch, (req.user as any).id);
      await audit({
        actorRole: "platform_admin", action: "platform.settings_updated",
        entityType: "platform_settings", metadata: { ...patch }, ip: req.ip,
      });
      res.json({ success: true, settings, ...settings });
    } catch (e) { fail(res, e); }
  });

  app.patch("/api/platform/tenants/:id/feature-flags", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const id = parseInt(req.params.id, 10);
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
      if (!tenant) return res.status(404).json({ error: "Tenant not found" });
      const body = req.body || {};
      if (body.flags === undefined && body.limits === undefined &&
          body.featureFlags === undefined && body.limitOverrides === undefined)
        return res.status(400).json({ error: "flags and/or limits are required" });
      const [existing] = await db.select().from(tenantFeatureFlags)
        .where(eq(tenantFeatureFlags.tenantId, id)).limit(1);
      // Merge into existing overrides; send flags:{} / limits:{} with
      // replace:true to clear. A limit key set to null = unlimited.
      const flags = body.replace === true
        ? sanitizeFeatureOverrides(body.flags ?? body.featureFlags ?? {})
        : { ...(existing?.flags || {}),
            ...sanitizeFeatureOverrides(body.flags ?? body.featureFlags ?? {}) };
      const limits = body.replace === true
        ? sanitizeLimitOverrides(body.limits ?? body.limitOverrides ?? {})
        : { ...(existing?.limits || {}),
            ...sanitizeLimitOverrides(body.limits ?? body.limitOverrides ?? {}) };
      await db.insert(tenantFeatureFlags).values({
        tenantId: id, flags, limits,
        updatedBy: (req.user as any).id, updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: tenantFeatureFlags.tenantId,
        set: { flags, limits, updatedBy: (req.user as any).id, updatedAt: new Date() },
      });
      invalidate(id);
      await audit({
        tenantId: id, actorRole: "platform_admin",
        action: "platform.feature_flags_updated", entityType: "tenant", entityId: id,
        metadata: {
          flagKeys: Object.keys(flags), limitKeys: Object.keys(limits),
        }, ip: req.ip,
      });
      res.json({
        ...(await tenantSummary(tenant)),
        success: true, featureFlags: flags, featureOverrides: flags,
        limitOverrides: limits, overrides: { flags, limits },
      });
    } catch (e) { fail(res, e); }
  });

  // ---- Platform exports ----------------------------------------------------
  app.get("/api/platform/export/shops.csv", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const allTenants = await db.select().from(tenants).orderBy(desc(tenants.createdAt));
      const summaries = await Promise.all(allTenants.map(tenantSummary));
      const rows = summaries.map((s: any) => ({
        id: s.tenant.id, name: s.tenant.name, slug: s.tenant.slug,
        ownerName: s.tenant.ownerName, email: s.tenant.email, mobile: s.tenant.mobile,
        gstNumber: s.tenant.gstNumber, city: s.tenant.city, state: s.tenant.state,
        tradeType: s.tenant.tradeType, status: s.effectiveStatus,
        plan: s.plan?.code ?? "", branches: s.branchesCount, users: s.usersCount,
        periodEnd: s.subscription?.currentPeriodEnd ?? "",
      }));
      await audit({
        actorRole: "platform_admin", action: "platform.export_shops",
        entityType: "export", metadata: { rows: rows.length }, ip: req.ip,
      });
      sendCsv(res, "shops.csv", toCsv(
        ["id", "name", "slug", "ownerName", "email", "mobile", "gstNumber",
         "city", "state", "tradeType", "status", "plan", "branches", "users", "periodEnd"],
        rows));
    } catch (e) { fail(res, e); }
  });
  // Void a duplicate / wrongly generated invoice: invoice -> void, its
  // captured payments -> refunded (so revenue KPIs drop it), audit logged.
  // Subscription period is NOT auto-changed; fix plan separately if needed.
  app.post("/api/platform/billing/invoices/:id/void", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const invId = parseInt(req.params.id, 10);
      const [inv] = await db.select().from(billingInvoices)
        .where(eq(billingInvoices.id, invId)).limit(1);
      if (!inv) return res.status(404).json({ error: "Invoice not found" });
      if (inv.status === "void") return res.json({ success: true, alreadyVoid: true, invoice: serializeInvoice(inv) });
      const reason = String(req.body?.reason || "Duplicate / wrongly generated").slice(0, 300);
      const now = new Date();
      const [updated] = await db.transaction(async (tx) => {
        const [u] = await tx.update(billingInvoices)
          .set({ status: "void", updatedAt: now })
          .where(eq(billingInvoices.id, invId)).returning();
        await tx.update(billingPayments).set({ status: "refunded" })
          .where(and(eq(billingPayments.invoiceId, invId), eq(billingPayments.status, "captured")));
        return [u];
      });
      await audit({
        tenantId: inv.tenantId, actorRole: "platform_admin",
        action: "platform.invoice_voided", entityType: "billing_invoice",
        entityId: inv.id,
        metadata: { invoiceNumber: inv.invoiceNumber, amountPaise: inv.totalPaise, reason },
        ip: req.ip,
      });
      res.json({ success: true, invoice: serializeInvoice(updated) });
    } catch (e) { fail(res, e); }
  });

  app.get("/api/platform/export/billing.csv", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const rows = await db.select({
        invoice: billingInvoices, tenantName: tenants.name,
      }).from(billingInvoices)
        .leftJoin(tenants, eq(tenants.id, billingInvoices.tenantId))
        .orderBy(desc(billingInvoices.createdAt)).limit(5000);
      const csvRows = rows.map((r) => ({
        invoiceNumber: r.invoice.invoiceNumber, tenantId: r.invoice.tenantId,
        tenantName: r.tenantName, planCode: r.invoice.planCode,
        billingCycle: r.invoice.billingCycle, amountPaise: r.invoice.amountPaise,
        totalPaise: r.invoice.totalPaise, amountRupees: r.invoice.totalPaise / 100,
        status: r.invoice.status, periodStart: r.invoice.periodStart,
        periodEnd: r.invoice.periodEnd, paidAt: r.invoice.paidAt,
        createdAt: r.invoice.createdAt,
      }));
      await audit({
        actorRole: "platform_admin", action: "platform.export_billing",
        entityType: "export", metadata: { rows: csvRows.length }, ip: req.ip,
      });
      sendCsv(res, "billing.csv", toCsv(
        ["invoiceNumber", "tenantId", "tenantName", "planCode", "billingCycle",
         "amountPaise", "totalPaise", "amountRupees", "status", "periodStart",
         "periodEnd", "paidAt", "createdAt"], csvRows));
    } catch (e) { fail(res, e); }
  });
  app.get("/api/platform/export/audit.csv", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const limit = Math.min(Math.max(parseInt(String(req.query.limit || "1000"), 10) || 1000, 1), 10000);
      const rows = await db.select().from(auditLog)
        .orderBy(desc(auditLog.createdAt)).limit(limit);
      const csvRows = rows.map((r) => ({
        id: r.id, tenantId: r.tenantId, actorUserId: r.actorUserId,
        actorRole: r.actorRole, action: r.action, entityType: r.entityType,
        entityId: r.entityId, metadata: r.metadata, ip: r.ip, createdAt: r.createdAt,
      }));
      await audit({
        actorRole: "platform_admin", action: "platform.export_audit",
        entityType: "export", metadata: { rows: csvRows.length }, ip: req.ip,
      });
      sendCsv(res, "audit.csv", toCsv(
        ["id", "tenantId", "actorUserId", "actorRole", "action", "entityType",
         "entityId", "metadata", "ip", "createdAt"], csvRows));
    } catch (e) { fail(res, e); }
  });
  app.get("/api/platform/tenants/:id/export.xlsx", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      const id = parseInt(req.params.id, 10);
      const [tenant] = await db.select({ id: tenants.id, slug: tenants.slug })
        .from(tenants).where(eq(tenants.id, id)).limit(1);
      if (!tenant) return res.status(404).json({ error: "Tenant not found" });
      const { buffer, counts } = await buildTenantExportWorkbook(id);
      await audit({
        tenantId: id, actorRole: "platform_admin",
        action: "platform.tenant_export", entityType: "tenant", entityId: id,
        metadata: { ...counts }, ip: req.ip,
      });
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition",
        `attachment; filename="${tenant.slug || `tenant-${id}`}-export.xlsx"`);
      res.send(buffer);
    } catch (e) { fail(res, e); }
  });

  // ---- Platform health ------------------------------------------------------
  app.get("/api/platform/health", async (req, res) => {
    try {
      if (!requirePlatform(req, res)) return;
      let dbOk = false;
      try { await db.execute(sql`select 1`); dbOk = true; } catch { dbOk = false; }
      const count = async (table: any, where?: any) => {
        try {
          const q = db.select({ count: sql<number>`count(*)::int` }).from(table);
          const [row] = where ? await q.where(where) : await q;
          return Number(row?.count ?? 0);
        } catch { return null; }
      };
      const leaseRows = await db.select({
        state: whatsappSocketLeases.state,
        count: sql<number>`count(*)::int`,
      }).from(whatsappSocketLeases).groupBy(whatsappSocketLeases.state)
        .catch(() => [] as Array<{ state: string; count: number }>);
      const whatsappLeases: Record<string, number> = {};
      for (const r of leaseRows) whatsappLeases[r.state] = Number(r.count);
      const cfg = razorpayConfig();
      res.json({
        ok: dbOk, db: dbOk ? "ok" : "error", dbOk,
        counts: {
          tenants: await count(tenants),
          shops: await count(tenants),
          branches: await count(shops),
          users: await count(users),
          invoices: await count(billingInvoices),
          invoicesPending: await count(billingInvoices, eq(billingInvoices.status, "pending")),
          announcements: await count(platformAnnouncements),
        },
        whatsappLeases,
        whatsapp: {
          leases: whatsappLeases,
          queuedMessages: await count(whatsappMessageLog, eq(whatsappMessageLog.status, "queued")),
          failedMessages: await count(whatsappMessageLog, eq(whatsappMessageLog.status, "failed")),
          sendingMessages: await count(whatsappMessageLog, eq(whatsappMessageLog.status, "sending")),
        },
        queuedMessages: await count(whatsappMessageLog, eq(whatsappMessageLog.status, "queued")),
        failedMessages: await count(whatsappMessageLog, eq(whatsappMessageLog.status, "failed")),
        billing: { configured: billingConfigured(), testMode: cfg?.testMode ?? false },
        billingConfigured: billingConfigured(),
        billingTestMode: cfg?.testMode ?? false,
        enforcementMode: enforcementMode(),
        version: process.env.APP_VERSION || process.env.npm_package_version || null,
        commit: process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT_SHA ||
          process.env.COMMIT_SHA || null,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch (e) { fail(res, e); }
  });

}
