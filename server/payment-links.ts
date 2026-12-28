// Customer payment links — Free UPI (₹0 fee, UTR + shop approval) and
// Razorpay Payment Links (shop's OWN keys/account, partial payments,
// signed webhook). Money always settles to the shop, never the platform.
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { Express, Request, Response } from "express";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "./db";
import { resolveShopLogo } from "./shop-logo";
import {
  collections, customerOpeningBalances, customers, paymentLinkPayments,
  paymentLinks, paymentSettings, sales, shops,
} from "@shared/schema";
import {
  allocateCollections, buildUpiUri, capAtBalance, fingerprintAmountPaise,
  isValidUpiId, isValidUtr, linkStatusFor, paymentReference,
} from "@shared/payment-links";
import { encryptionService } from "./encryption";
import { getContext, HttpError, errMessage } from "./security";
import { writeAudit } from "./entitlements";

const MANAGER = ["admin", "manager"];
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
export const publicBaseUrl = (req?: Request) =>
  process.env.PUBLIC_BASE_URL || (req ? `${req.protocol}://${req.get("host")}` : "https://shop-commission-system.vercel.app");

export async function getSettings(shopId: number) {
  const [row] = await db.select().from(paymentSettings).where(eq(paymentSettings.shopId, shopId)).limit(1);
  return row ?? null;
}
const razorpayKeys = (s: any) => s?.razorpayKeyId && s?.razorpayKeySecretEncrypted
  ? { keyId: s.razorpayKeyId as string, keySecret: encryptionService.decrypt(s.razorpayKeySecretEncrypted),
      webhookSecret: s.razorpayWebhookSecretEncrypted ? encryptionService.decrypt(s.razorpayWebhookSecretEncrypted) : "",
      testMode: String(s.razorpayKeyId).startsWith("rzp_test_") }
  : null;

/** Ledger balance in paise: opening + sales − collections. */
export async function customerBalancePaise(shopId: number, customerId: number): Promise<number> {
  const [opening] = await db.select().from(customerOpeningBalances)
    .where(and(eq(customerOpeningBalances.shopId, shopId), eq(customerOpeningBalances.customerId, customerId))).limit(1);
  const [saleSum] = await db.select({ v: sql<string>`coalesce(sum(${sales.total}),0)` }).from(sales)
    .where(and(eq(sales.shopId, shopId), eq(sales.customerId, customerId)));
  const [collSum] = await db.select({ v: sql<string>`coalesce(sum(${collections.amount}),0)` }).from(collections)
    .where(and(eq(collections.shopId, shopId), eq(collections.customerId, customerId)));
  return Math.round((Number(opening?.openingBalance ?? 0) + Number(saleSum?.v ?? 0) - Number(collSum?.v ?? 0)) * 100);
}

async function billAllocations(shopId: number, customerId: number) {
  const [opening] = await db.select().from(customerOpeningBalances)
    .where(and(eq(customerOpeningBalances.shopId, shopId), eq(customerOpeningBalances.customerId, customerId))).limit(1);
  const rows = await db.select({
    billNo: sales.billNo, date: sales.saleDate,
    total: sql<string>`sum(${sales.total})`,
  }).from(sales)
    .where(and(eq(sales.shopId, shopId), eq(sales.customerId, customerId)))
    .groupBy(sales.billNo, sales.saleDate).orderBy(asc(sales.saleDate));
  const colls = await db.select({ amount: collections.amount }).from(collections)
    .where(and(eq(collections.shopId, shopId), eq(collections.customerId, customerId)));
  return allocateCollections(
    Math.round(Number(opening?.openingBalance ?? 0) * 100),
    rows.map((r) => ({ billNo: r.billNo, date: new Date(r.date).toISOString(), totalPaise: Math.round(Number(r.total) * 100) })),
    colls.map((c) => Math.round(Number(c.amount) * 100)),
  );
}

const serializeLink = (l: any, req?: Request) => ({
  ...l,
  payUrl: `${publicBaseUrl(req)}/pay/${l.token}`,
  remainingPaise: Math.max(0, l.amountDuePaise - l.paidPaise),
});
const serializeSettings = (s: any, shopId: number) => ({
  shopId,
  upiEnabled: Boolean(s?.upiEnabled), upiId: s?.upiId ?? "", payeeName: s?.payeeName ?? "",
  razorpayEnabled: Boolean(s?.razorpayEnabled), razorpayKeyId: s?.razorpayKeyId ?? "",
  razorpayConfigured: Boolean(s?.razorpayKeyId && s?.razorpayKeySecretEncrypted),
  razorpayTestMode: String(s?.razorpayKeyId ?? "").startsWith("rzp_test_"),
  webhookUrl: `${publicBaseUrl()}/api/payment-links/webhook/${shopId}`,
  minAmountPaise: s?.minAmountPaise ?? 10000, expiryDays: s?.expiryDays ?? 7,
  uniquePaise: Boolean(s?.uniquePaise),
});

/** Create (or reuse active) link for a customer. UPI is default/free. */
export async function createPaymentLink(args: {
  shopId: number; customerId: number; provider?: "upi" | "razorpay";
  createdBy?: number; req?: Request; forceNew?: boolean;
}) {
  const settings = await getSettings(args.shopId);
  const provider = args.provider ?? (settings?.upiEnabled ? "upi" : "razorpay");
  const [customer] = await db.select().from(customers)
    .where(and(eq(customers.id, args.customerId), eq(customers.shopId, args.shopId))).limit(1);
  if (!customer) throw new HttpError(404, "Customer not found in this shop");
  const balancePaise = await customerBalancePaise(args.shopId, args.customerId);
  if (balancePaise <= 0) throw new HttpError(400, "Customer has no outstanding balance");
  if (provider === "upi" && (!settings?.upiEnabled || !isValidUpiId(settings.upiId)))
    throw new HttpError(400, "Free UPI is not set up — add shop UPI ID in Payment Links settings");
  const keys = provider === "razorpay" ? razorpayKeys(settings) : null;
  if (provider === "razorpay" && (!settings?.razorpayEnabled || !keys))
    throw new HttpError(400, "Razorpay is not set up — add shop's own Razorpay keys in Payment Links settings");

  if (!args.forceNew) {
    const [existing] = await db.select().from(paymentLinks).where(and(
      eq(paymentLinks.shopId, args.shopId), eq(paymentLinks.customerId, args.customerId),
      eq(paymentLinks.provider, provider), inArray(paymentLinks.status, ["active", "partial"]),
    )).orderBy(desc(paymentLinks.id)).limit(1);
    if (existing && provider === "razorpay" && existing.amountDuePaise - existing.paidPaise !== balancePaise) {
      // Provider amount is stale — cancel old link, create fresh below.
      if (existing.providerLinkId && keys) await fetch(`https://api.razorpay.com/v1/payment_links/${existing.providerLinkId}/cancel`, {
        method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}` },
        signal: AbortSignal.timeout(15_000),
      }).catch(() => undefined);
      await db.update(paymentLinks).set({ status: "cancelled", updatedAt: new Date() }).where(eq(paymentLinks.id, existing.id));
    } else if (existing && (!existing.expiresAt || existing.expiresAt > new Date())) {
      // Refresh due amount to live balance + already paid on this link.
      const [updated] = await db.update(paymentLinks)
        .set({ amountDuePaise: balancePaise + existing.paidPaise, updatedAt: new Date() })
        .where(eq(paymentLinks.id, existing.id)).returning();
      return serializeLink(updated, args.req);
    }
  }
  const reference = paymentReference(args.shopId, args.customerId);
  const token = randomBytes(24).toString("base64url");
  const expiryDays = settings?.expiryDays ?? 7;
  const expiresAt = new Date(Date.now() + expiryDays * 86400_000);
  let providerLinkId: string | null = null;
  let shortUrl: string | null = null;
  if (provider === "razorpay" && keys) {
    const [shop] = await db.select().from(shops).where(eq(shops.id, args.shopId)).limit(1);
    const res = await fetch("https://api.razorpay.com/v1/payment_links", {
      method: "POST",
      headers: { "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}` },
      body: JSON.stringify({
        amount: balancePaise, currency: "INR",
        accept_partial: true,
        first_min_partial_amount: Math.min(settings?.minAmountPaise ?? 10000, balancePaise),
        description: `${shop?.name ?? "Shop"} balance ${reference}`,
        reference_id: `${reference}-${token.slice(0, 8)}`,
        expire_by: Math.floor(expiresAt.getTime() / 1000),
        customer: { name: customer.englishName || customer.name, contact: customer.mobile || undefined },
        notify: { sms: false, email: false },
        reminder_enable: false,
        notes: { shopId: String(args.shopId), customerId: String(args.customerId), reference },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body: any = await res.json().catch(() => null);
    if (!res.ok || !body?.id) throw new HttpError(502, `Razorpay could not create payment link (${res.status})`);
    providerLinkId = body.id; shortUrl = body.short_url ?? null;
  }
  const [link] = await db.insert(paymentLinks).values({
    shopId: args.shopId, customerId: args.customerId, token, reference, provider,
    amountDuePaise: balancePaise, minAmountPaise: settings?.minAmountPaise ?? 10000,
    providerLinkId, shortUrl, testMode: Boolean(keys?.testMode), expiresAt,
    createdBy: args.createdBy ?? null,
  }).returning();
  await writeAudit({ actorUserId: args.createdBy ?? null, action: "payment_link.created",
    entityType: "payment_link", entityId: link.id,
    metadata: { provider, customerId: args.customerId, amountDuePaise: balancePaise, testMode: link.testMode } });
  return serializeLink(link, args.req);
}

/** Bilingual payment block appended to WhatsApp bill/reminder, or null. */
export async function paymentBlockForCustomer(shopId: number, customerId: number, language: string): Promise<string | null> {
  const settings = await getSettings(shopId);
  if (!settings?.upiEnabled && !settings?.razorpayEnabled) return null;
  try {
    const link = await createPaymentLink({ shopId, customerId, provider: settings.upiEnabled ? "upi" : "razorpay" });
    const test = link.testMode ? "\n(TEST link — no real money)\n(சோதனை இணைப்பு — உண்மையான பணம் இல்லை)" : "";
    return language === "english"
      ? `\n\nPay online (any part amount): ${link.payUrl}\nBalance: ${rupees(link.remainingPaise)}${test}`
      : `\n\nஆன்லைனில் செலுத்தவும் (எந்த பகுதி தொகையும்): ${link.payUrl}\nஇருப்பு: ${rupees(link.remainingPaise)}${test}`;
  } catch { return null; }
}

async function recordCollection(args: {
  link: any; payment: any; collectPaise: number; method: string; note: string;
}) {
  if (args.collectPaise <= 0) return null;
  const [customer] = await db.select().from(customers).where(eq(customers.id, args.link.customerId)).limit(1);
  const [collection] = await db.insert(collections).values({
    shopId: args.link.shopId, customerId: args.link.customerId, placeId: customer?.placeId ?? null,
    amount: (args.collectPaise / 100).toFixed(2), paymentType: args.method,
    collectionDate: new Date(), notes: args.note,
    idempotencyKey: `payment-link-payment-${args.payment.id}`,
  }).onConflictDoNothing({ target: [collections.shopId, collections.idempotencyKey] }).returning();
  if (collection) return collection;
  const [existing] = await db.select().from(collections)
    .where(and(eq(collections.shopId, args.link.shopId),
      eq(collections.idempotencyKey, `payment-link-payment-${args.payment.id}`))).limit(1);
  return existing ?? null;
}

async function refreshLinkPaid(linkId: number) {
  const payments = await db.select().from(paymentLinkPayments)
    .where(and(eq(paymentLinkPayments.paymentLinkId, linkId),
      inArray(paymentLinkPayments.status, ["approved", "captured"])));
  const paidPaise = payments.reduce((s, p) => s + p.amountPaise - p.excessPaise, 0);
  const [link] = await db.select().from(paymentLinks).where(eq(paymentLinks.id, linkId)).limit(1);
  if (!link) return null;
  const [updated] = await db.update(paymentLinks).set({
    paidPaise, status: linkStatusFor(paidPaise, link.amountDuePaise, link.status) as any, updatedAt: new Date(),
  }).where(eq(paymentLinks.id, linkId)).returning();
  return updated;
}

async function sendReceiptWhatsApp(link: any, paidPaise: number, remainingPaise: number) {
  try {
    const [customer] = await db.select().from(customers).where(eq(customers.id, link.customerId)).limit(1);
    if (!customer?.mobile) return;
    const { whatsAppManager } = await import("./whatsapp-manager");
    const message =
      `Payment received: ${rupees(paidPaise)}. Remaining balance: ${rupees(remainingPaise)}. Thank you!\n` +
      `பணம் பெறப்பட்டது: ${rupees(paidPaise)}. மீதி இருப்பு: ${rupees(remainingPaise)}. நன்றி!`;
    await whatsAppManager.sendCustomMessage(link.shopId, customer.mobile, message, "collection_receipt");
  } catch { /* receipt never blocks money recording */ }
}

/** Approve UPI claim / capture Razorpay payment: collection + allocation. */
export async function settlePayment(paymentId: number, actorUserId?: number) {
  const [payment] = await db.select().from(paymentLinkPayments).where(eq(paymentLinkPayments.id, paymentId)).limit(1);
  if (!payment) throw new HttpError(404, "Payment not found");
  if (["approved", "captured"].includes(payment.status) && payment.collectionId) return payment; // idempotent
  if (["rejected", "refunded"].includes(payment.status)) throw new HttpError(409, "This payment was rejected/refunded and cannot be settled");
  // Atomic claim: only one settler transitions out of the pending state.
  const claimFrom = payment.status;
  const [claimed] = await db.update(paymentLinkPayments)
    .set({ status: "settling" as any, updatedAt: new Date() })
    .where(and(eq(paymentLinkPayments.id, paymentId), eq(paymentLinkPayments.status, claimFrom as any)))
    .returning();
  if (!claimed) {
    const [again] = await db.select().from(paymentLinkPayments).where(eq(paymentLinkPayments.id, paymentId)).limit(1);
    if (again && ["approved","captured"].includes(again.status)) return again;
    throw new HttpError(409, "Payment is already being settled");
  }
  const [link] = await db.select().from(paymentLinks).where(eq(paymentLinks.id, payment.paymentLinkId)).limit(1);
  const balancePaise = await customerBalancePaise(payment.shopId, payment.customerId);
  const { collectPaise, excessPaise } = capAtBalance(payment.amountPaise, balancePaise);
  const collection = await recordCollection({
    link, payment, collectPaise, method: payment.method,
    note: `Payment link ${link.reference}${payment.utr ? ` UTR ${payment.utr}` : ""}${payment.providerPaymentId ? ` ${payment.providerPaymentId}` : ""}${excessPaise ? ` excess ${rupees(excessPaise)} refund due` : ""}`,
  });
  const [updated] = await db.update(paymentLinkPayments).set({
    status: payment.providerPaymentId ? "captured" : "approved",
    collectionId: collection?.id ?? null, excessPaise,
    verifiedBy: actorUserId ?? payment.verifiedBy, verifiedAt: new Date(), updatedAt: new Date(),
  }).where(eq(paymentLinkPayments.id, paymentId)).returning();
  await refreshLinkPaid(link.id);
  const remaining = await customerBalancePaise(payment.shopId, payment.customerId);
  await sendReceiptWhatsApp(link, collectPaise, Math.max(remaining, 0));
  await writeAudit({ actorUserId: actorUserId ?? null, action: "payment_link.payment_settled",
    entityType: "payment_link_payment", entityId: paymentId,
    metadata: { collectPaise, excessPaise, remainingPaise: remaining } });
  return updated;
}

export const verifyRazorpayWebhook = (rawBody: string, signature: string, secret: string) => {
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
};

const shopIdOf = (req: Request) => {
  const ctx = getContext();
  if (!ctx?.shopId) throw new HttpError(400, "Select a shop/branch first");
  return ctx.shopId;
};
const requireManager = () => {
  const ctx = getContext();
  if (!ctx?.isPlatformAdmin && !MANAGER.includes(ctx?.role ?? ""))
    throw new HttpError(403, "Manager or shop admin access required");
};

export function registerPaymentLinkRoutes(app: Express) {
  const wrap = (fn: (req: Request, res: Response) => Promise<void>) =>
    async (req: Request, res: Response) => {
      try { await fn(req, res); }
      catch (e) {
        if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
        console.error("payment-links", errMessage(e));
        res.status(500).json({ error: "Payment link operation failed" });
      }
    };

  app.get("/api/payment-links/settings", wrap(async (req, res) => {
    requireManager();
    const shopId = shopIdOf(req);
    res.json(serializeSettings(await getSettings(shopId), shopId));
  }));

  app.put("/api/payment-links/settings", wrap(async (req, res) => {
    requireManager();
    const shopId = shopIdOf(req);
    const b = req.body ?? {};
    if (b.upiEnabled && !isValidUpiId(b.upiId)) throw new HttpError(400, "Enter a valid UPI ID, e.g. shop@okhdfcbank");
    const existing = await getSettings(shopId);
    const values: any = {
      shopId,
      upiEnabled: Boolean(b.upiEnabled), upiId: String(b.upiId ?? "").trim() || null,
      payeeName: String(b.payeeName ?? "").trim() || null,
      razorpayEnabled: Boolean(b.razorpayEnabled),
      razorpayKeyId: String(b.razorpayKeyId ?? "").trim() || existing?.razorpayKeyId || null,
      minAmountPaise: Math.max(100, Math.round(Number(b.minAmountRupees ?? 100) * 100) || 10000),
      expiryDays: Math.min(90, Math.max(1, Number(b.expiryDays) || 7)),
      uniquePaise: Boolean(b.uniquePaise), updatedAt: new Date(),
    };
    if (b.razorpayKeySecret) values.razorpayKeySecretEncrypted = encryptionService.encrypt(String(b.razorpayKeySecret));
    if (b.razorpayWebhookSecret) values.razorpayWebhookSecretEncrypted = encryptionService.encrypt(String(b.razorpayWebhookSecret));
    const [row] = existing
      ? await db.update(paymentSettings).set(values).where(eq(paymentSettings.id, existing.id)).returning()
      : await db.insert(paymentSettings).values(values).returning();
    res.json(serializeSettings(row, shopId));
  }));

  app.get("/api/payment-links", wrap(async (req, res) => {
    requireManager();
    const shopId = shopIdOf(req);
    const links = await db.select().from(paymentLinks)
      .where(eq(paymentLinks.shopId, shopId)).orderBy(desc(paymentLinks.id)).limit(200);
    const payments = await db.select().from(paymentLinkPayments)
      .where(eq(paymentLinkPayments.shopId, shopId)).orderBy(desc(paymentLinkPayments.id)).limit(200);
    const custIds = Array.from(new Set(links.map((l) => l.customerId)));
    const custs = custIds.length
      ? await db.select().from(customers).where(inArray(customers.id, custIds)) : [];
    const nameOf = new Map(custs.map((c) => [c.id, c.englishName || c.name]));
    res.json({
      links: links.map((l) => ({ ...serializeLink(l, req), customerName: nameOf.get(l.customerId) ?? "",
        expired: Boolean(l.expiresAt && l.expiresAt < new Date() && ["active", "partial"].includes(l.status)) })),
      payments: payments.map((p) => ({ ...p, customerName: nameOf.get(p.customerId) ?? "",
        ageHours: Math.round((Date.now() - new Date(p.createdAt ?? Date.now()).getTime()) / 36000) / 100 })),
      settings: serializeSettings(await getSettings(shopId), shopId),
    });
  }));

  app.post("/api/payment-links", wrap(async (req, res) => {
    requireManager();
    const shopId = shopIdOf(req);
    const link = await createPaymentLink({
      shopId, customerId: Number(req.body?.customerId),
      provider: req.body?.provider === "razorpay" ? "razorpay" : "upi",
      createdBy: getContext()?.userId, req, forceNew: Boolean(req.body?.forceNew),
    });
    res.status(201).json(link);
  }));

  app.post("/api/payment-links/:id/cancel", wrap(async (req, res) => {
    requireManager();
    const shopId = shopIdOf(req);
    const [link] = await db.select().from(paymentLinks)
      .where(and(eq(paymentLinks.id, Number(req.params.id)), eq(paymentLinks.shopId, shopId))).limit(1);
    if (!link) throw new HttpError(404, "Payment link not found");
    if (link.provider === "razorpay" && link.providerLinkId) {
      const keys = razorpayKeys(await getSettings(shopId));
      if (keys) await fetch(`https://api.razorpay.com/v1/payment_links/${link.providerLinkId}/cancel`, {
        method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}` },
        signal: AbortSignal.timeout(15_000),
      }).catch(() => undefined);
    }
    const [updated] = await db.update(paymentLinks)
      .set({ status: "cancelled", updatedAt: new Date() }).where(eq(paymentLinks.id, link.id)).returning();
    res.json(serializeLink(updated, req));
  }));

  app.post("/api/payment-links/:id/resend", wrap(async (req, res) => {
    requireManager();
    const shopId = shopIdOf(req);
    const [link] = await db.select().from(paymentLinks)
      .where(and(eq(paymentLinks.id, Number(req.params.id)), eq(paymentLinks.shopId, shopId))).limit(1);
    if (!link) throw new HttpError(404, "Payment link not found");
    if (link.testMode && !req.body?.confirmTest)
      throw new HttpError(400, "This is a TEST link — confirm before sending on WhatsApp");
    const [customer] = await db.select().from(customers).where(eq(customers.id, link.customerId)).limit(1);
    if (!customer?.mobile) throw new HttpError(400, "Customer has no mobile number");
    const balance = await customerBalancePaise(shopId, link.customerId);
    const { whatsAppManager } = await import("./whatsapp-manager");
    const message =
      `Pay online (any part amount): ${publicBaseUrl(req)}/pay/${link.token}\nBalance: ${rupees(Math.max(balance, 0))}` +
      `${link.testMode ? "\n(TEST link — no real money)" : ""}\n` +
      `ஆன்லைனில் செலுத்தவும் (எந்த பகுதி தொகையும்): ${publicBaseUrl(req)}/pay/${link.token}\nஇருப்பு: ${rupees(Math.max(balance, 0))}` +
      `${link.testMode ? "\n(சோதனை இணைப்பு — உண்மையான பணம் இல்லை)" : ""}`;
    const result = await whatsAppManager.sendCustomMessage(shopId, customer.mobile, message, "customer_reminder");
    res.json({ ok: true, result });
  }));

  app.post("/api/payment-links/payments/:id/approve", wrap(async (req, res) => {
    requireManager();
    const shopId = shopIdOf(req);
    const [payment] = await db.select().from(paymentLinkPayments)
      .where(and(eq(paymentLinkPayments.id, Number(req.params.id)), eq(paymentLinkPayments.shopId, shopId))).limit(1);
    if (!payment) throw new HttpError(404, "Payment not found");
    res.json(await settlePayment(payment.id, getContext()?.userId));
  }));

  app.post("/api/payment-links/payments/:id/reject", wrap(async (req, res) => {
    requireManager();
    const shopId = shopIdOf(req);
    const [updated] = await db.update(paymentLinkPayments)
      .set({ status: "rejected", verifiedBy: getContext()?.userId, verifiedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(paymentLinkPayments.id, Number(req.params.id)),
        eq(paymentLinkPayments.shopId, shopId), eq(paymentLinkPayments.status, "pending_verification")))
      .returning();
    if (!updated) throw new HttpError(404, "Pending payment not found");
    res.json(updated);
  }));

  // ---- Public pay page API (token is the credential) ---------------------
  app.get("/api/pay/:token", wrap(async (req, res) => {
    const [link] = await db.select().from(paymentLinks).where(eq(paymentLinks.token, req.params.token)).limit(1);
    if (!link) throw new HttpError(404, "Payment link not found");
    const [shop] = await db.select().from(shops).where(eq(shops.id, link.shopId)).limit(1);
    const [customer] = await db.select().from(customers).where(eq(customers.id, link.customerId)).limit(1);
    const settings = await getSettings(link.shopId);
    const balancePaise = Math.max(await customerBalancePaise(link.shopId, link.customerId), 0);
    const expired = Boolean(link.expiresAt && link.expiresAt < new Date());
    const alloc = await billAllocations(link.shopId, link.customerId);
    res.json({
      shopName: shop?.name ?? "Shop", shopLogoUrl: await resolveShopLogo(link.shopId), customerName: customer?.englishName || customer?.name || "Customer",
      reference: link.reference, provider: link.provider, status: expired && link.status === "active" ? "expired" : link.status,
      testMode: link.testMode, balancePaise, minAmountPaise: Math.min(link.minAmountPaise, balancePaise || link.minAmountPaise),
      expiresAt: link.expiresAt,
      upi: settings?.upiEnabled && isValidUpiId(settings.upiId) ? {
        upiId: settings.upiId, payeeName: settings.payeeName || shop?.name,
        uri: buildUpiUri({ upiId: settings.upiId!, payeeName: settings.payeeName || shop?.name || "Shop", reference: link.reference }),
        suggestedPaise: settings.uniquePaise ? fingerprintAmountPaise(balancePaise, link.customerId) : null,
      } : null,
      razorpayUrl: link.provider === "razorpay" ? link.shortUrl : null,
      bills: alloc.bills.slice(-10),
    });
  }));

  app.post("/api/pay/:token/claim", wrap(async (req, res) => {
    const [link] = await db.select().from(paymentLinks).where(eq(paymentLinks.token, req.params.token)).limit(1);
    if (!link) throw new HttpError(404, "Payment link not found");
    if (link.status === "cancelled" || (link.expiresAt && link.expiresAt < new Date()))
      throw new HttpError(400, "This payment link has expired or was cancelled");
    const amountPaise = Math.round(Number(req.body?.amountRupees) * 100);
    const utr = String(req.body?.utr ?? "").trim();
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) throw new HttpError(400, "Enter the amount you paid");
    if (!isValidUtr(utr)) throw new HttpError(400, "Enter the 12-digit UTR / reference number from your UPI app");
    const balancePaise = await customerBalancePaise(link.shopId, link.customerId);
    if (amountPaise > balancePaise) throw new HttpError(400, `Amount exceeds outstanding balance ${rupees(Math.max(balancePaise, 0))}`);
    if (amountPaise < Math.min(link.minAmountPaise, balancePaise)) throw new HttpError(400, `Minimum part payment is ${rupees(Math.min(link.minAmountPaise, balancePaise))}`);
    const pending = await db.select().from(paymentLinkPayments).where(and(eq(paymentLinkPayments.paymentLinkId, link.id), eq(paymentLinkPayments.status, "pending_verification")));
    if (pending.length >= 5) throw new HttpError(429, "Too many payments awaiting verification — please contact the shop");
    const [dupe] = await db.select().from(paymentLinkPayments)
      .where(and(eq(paymentLinkPayments.shopId, link.shopId), eq(paymentLinkPayments.utr, utr))).limit(1);
    if (dupe) throw new HttpError(409, "This UTR was already submitted");
    const [payment] = await db.insert(paymentLinkPayments).values({
      paymentLinkId: link.id, shopId: link.shopId, customerId: link.customerId,
      amountPaise, method: "upi", status: "pending_verification", utr,
    }).onConflictDoNothing().returning();
    if (!payment) throw new HttpError(409, "This UTR was already submitted");
    res.status(201).json({ ok: true, paymentId: payment.id,
      message: "Submitted. Shop will verify and your balance will update." });
  }));

  // ---- Razorpay webhook (per-shop secret, signed, idempotent) -----------
  app.post("/api/payment-links/webhook/:shopId", async (req, res) => {
    try {
      const shopId = Number(req.params.shopId);
      const settings = await getSettings(shopId);
      const keys = razorpayKeys(settings);
      const raw = (req as any).rawBody ? String((req as any).rawBody) : JSON.stringify(req.body ?? {});
      if (!keys?.webhookSecret || !verifyRazorpayWebhook(raw, String(req.headers["x-razorpay-signature"] ?? ""), keys.webhookSecret))
        return res.status(400).json({ error: "Invalid webhook signature" });
      const event = String(req.body?.event ?? "");
      const entity = req.body?.payload?.payment?.entity ?? req.body?.payload?.payment_link?.entity ?? {};
      const linkEntity = req.body?.payload?.payment_link?.entity ?? {};
      const providerLinkId = linkEntity.id ?? entity.payment_link_id ?? null;
      if (event.startsWith("refund.")) {
        const refund = req.body?.payload?.refund?.entity ?? {};
        const [payment] = await db.select().from(paymentLinkPayments)
          .where(and(eq(paymentLinkPayments.providerPaymentId, String(refund.payment_id ?? "")),
            eq(paymentLinkPayments.shopId, shopId))).limit(1);
        if (payment) {
          const collectedPaise = payment.amountPaise - payment.excessPaise;
          const refundPaise = Math.min(Number(refund.amount) || collectedPaise, collectedPaise);
          if (refundPaise > 0) {
            await db.insert(collections).values({
              shopId: payment.shopId, customerId: payment.customerId,
              amount: (-refundPaise / 100).toFixed(2),
              paymentType: "razorpay_refund", collectionDate: new Date(),
              notes: `Refund ${refund.id ?? ""} for payment link payment ${payment.id}`,
              idempotencyKey: `payment-link-refund-${refund.id ?? payment.id}`,
            }).onConflictDoNothing({ target: [collections.shopId, collections.idempotencyKey] });
          }
          if (refundPaise >= collectedPaise)
            await db.update(paymentLinkPayments).set({ status: "refunded", updatedAt: new Date() })
              .where(eq(paymentLinkPayments.id, payment.id));
          await refreshLinkPaid(payment.paymentLinkId);
        }
        return res.json({ ok: true });
      }
      if (!["payment.captured", "payment_link.partially_paid", "payment_link.paid"].includes(event))
        return res.json({ ok: true, ignored: event });
      const paymentEntity = req.body?.payload?.payment?.entity;
      if (!paymentEntity?.id) return res.json({ ok: true, awaitingPaymentEntity: true });
      const [link] = providerLinkId
        ? await db.select().from(paymentLinks).where(eq(paymentLinks.providerLinkId, String(providerLinkId))).limit(1)
        : [undefined];
      if (!link || link.shopId !== shopId) return res.status(404).json({ error: "Payment link not found" });
      const [existing] = await db.select().from(paymentLinkPayments)
        .where(and(eq(paymentLinkPayments.providerPaymentId, String(paymentEntity.id)),
          eq(paymentLinkPayments.shopId, shopId))).limit(1);
      if (existing) { await settlePayment(existing.id); return res.json({ ok: true, duplicate: true }); }
      const [payment] = await db.insert(paymentLinkPayments).values({
        paymentLinkId: link.id, shopId, customerId: link.customerId,
        amountPaise: Number(paymentEntity.amount) || 0,
        method: String(paymentEntity.method ?? "razorpay"),
        status: "captured_pending_settlement" as any, providerPaymentId: String(paymentEntity.id),
      }).onConflictDoNothing({ target: paymentLinkPayments.providerPaymentId }).returning();
      if (payment) await settlePayment(payment.id);
      res.json({ ok: true });
    } catch (e) {
      console.error("razorpay webhook", errMessage(e));
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });
}
