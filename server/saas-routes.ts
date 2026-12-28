// SaaS API routes: public plans, tenant billing, platform console,
// tenant profile/export/audit/onboarding. Registered from routes.ts AFTER
// the global auth/tenant guard (public exceptions are handled there).
import type { Express, Request, Response } from "express";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import * as XLSX from "xlsx";
import { db } from "./db";
import {
  auditLog, collections, customers, plans, products, purchases,
  sales, shopPrintHeaders, shops, subscriptions, supplierPayments, tenants,
  users,
} from "@shared/schema";
import {
  isValidEmail, monthlyEquivalentPaise, normalizeEmail, normalizeIndianMobile,
  PRICES_ARE_PLACEHOLDERS, addDays, type BillingCycle,
} from "@shared/saas";
import {
  getEntitlements as loadEntitlements, invalidateEntitlements as invalidate,
  serializePlan as serPlan, serializeSubscription as serSub,
  serializeTenant as serTenant, withFeatureAliases, withLimitAliases,
  withUsageAliases, writeAudit as audit,
} from "./entitlements";
import {
  billingConfigured, createCheckout, handleWebhookEvent, listInvoices,
  manualActivate, razorpayConfig, razorpayWebhookSecret, serializeInvoice, verifyCheckout,
  verifyWebhookSignature,
} from "./billing";
import { onboardingChecklist } from "./saas-service";
import { normalizeTradeType, tradeInfo, TRADE_TYPES } from "@shared/trade-types";
import { getContext, HttpError, isPlatformAdmin, saasErrorBody } from "./security";
import { storage } from "./storage";
import { validateLogoUrl } from "./shop-logo";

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
    shopsCount: ent?.usage.shops ?? 0,
    branchesCount: ent?.usage.shops ?? 0,
    usersCount: ent?.usage.users ?? 0,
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
      const tenantShops = await storage.getTenantShops(tenantId);
      const shopIds = tenantShops.map((s) => s.id);
      const inShops = (col: any) => shopIds.length ? inArray(col, shopIds) : sql`false`;
      const [customerRows, saleRows, collectionRows, purchaseRows, paymentRows] = await Promise.all([
        db.select().from(customers).where(inShops(customers.shopId)),
        db.select().from(sales).where(inShops(sales.shopId)),
        db.select().from(collections).where(inShops(collections.shopId)),
        db.select().from(purchases).where(inShops(purchases.shopId)),
        db.select().from(supplierPayments).where(inShops(supplierPayments.shopId)),
      ]);
      const strip = (rows: any[]) => rows.map(({ profilePhoto, aadhaarFrontPhoto, aadhaarBackPhoto, ...r }) => r);
      const wb = XLSX.utils.book_new();
      const sheet = (name: string, rows: any[]) =>
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{}]), name);
      sheet("Customers", strip(customerRows));
      sheet("Sales", saleRows);
      sheet("Collections", collectionRows);
      sheet("Purchases", purchaseRows);
      sheet("SupplierPayments", paymentRows);
      const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
      await audit({
        tenantId, action: "tenant.export", entityType: "tenant", entityId: tenantId,
        metadata: { customers: customerRows.length, sales: saleRows.length, collections: collectionRows.length },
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
      let mrrPaise = 0;
      for (const tenant of allTenants) {
        const ent = await loadEntitlements(tenant.id);
        const status = ent?.effectiveStatus ?? "suspended";
        byStatus[status] = (byStatus[status] || 0) + 1;
        const code = ent?.plan?.code ?? "none";
        byPlan[code] = (byPlan[code] || 0) + 1;
        if (ent?.plan && status === "active" && code !== "trial") {
          mrrPaise += monthlyEquivalentPaise(ent.plan, ent.subscription?.billingCycle);
        }
      }
      const recentAudit = await db.select().from(auditLog)
        .orderBy(desc(auditLog.createdAt)).limit(20);
      res.json({
        tenantsTotal: allTenants.length, byStatus, byPlan,
        active: byStatus.active || 0, trial: byStatus.trial || 0,
        pastDue: byStatus.past_due || 0, suspended: byStatus.suspended || 0,
        mrrPaise, pricesArePlaceholders: PRICES_ARE_PLACEHOLDERS, recentAudit,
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
      const summaries = await Promise.all(rows.map(tenantSummary));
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
      const tenantShops = await storage.getTenantShops(id);
      const tenantUsers = await db.select().from(users)
        .where(eq(users.tenantId, id)).orderBy(users.username);
      const auditRows = await db.select().from(auditLog)
        .where(eq(auditLog.tenantId, id)).orderBy(desc(auditLog.createdAt)).limit(50);
      res.json({
        ...summary,
        shops: tenantShops.map((s) => ({ id: s.id, name: s.name, tamilName: s.tamilName, city: s.city, isActive: s.isActive })),
        branches: tenantShops.map((s) => ({ id: s.id, name: s.name, tamilName: s.tamilName, city: s.city, isActive: s.isActive })),
        users: tenantUsers.map((u) => ({
          id: u.id, username: u.username, role: u.role, shopId: u.shopId,
          email: u.email, mobile: u.mobile, fullName: u.fullName, isActive: u.isActive,
          accessibleShopIds: u.accessibleShopIds,
        })),
        invoices: (await listInvoices(id)).map(serializeInvoice),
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
}
