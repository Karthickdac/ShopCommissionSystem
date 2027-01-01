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
import { cleanMoney } from "@shared/number-format";
import QRCode from "qrcode";

const MANAGER = ["admin", "manager"];
/** Captured money on a cancelled link is held here, never settled into the
 *  customer ledger, until the shop refunds/reviews it manually. The schema
 *  has no quarantined status, so the marker lives in the payment note and
 *  settlePayment refuses any payment carrying it (or on a cancelled link). */
export const QUARANTINE_NOTE = "QUARANTINED: payment captured on a cancelled link — not settled; refund or review manually";
export const isQuarantinedPayment = (p: { note?: string | null }) =>
  String(p?.note ?? "").startsWith("QUARANTINED:");
/** Terminal payment states: settled money is idempotent, the rest can never
 *  be settled (a refunded/rejected/failed payment must not re-enter). */
export const SETTLED_PAYMENT_STATUSES = ["approved", "captured"];
export const TERMINAL_PAYMENT_STATUSES = ["rejected", "refunded", "failed"];
export const SETTLEABLE_PAYMENT_STATUSES = ["pending_verification", "captured_pending_settlement", "settling"];

/**
 * Cumulative refund accounting. Razorpay may send several partial
 * refund.processed events for one payment; the ledger reversal must never
 * exceed what was actually collected, and the first `excessPaise` of refund
 * merely returns money that was never collected (overpayment), so it does
 * not touch the customer ledger. `alreadyRefundedPaise` is the cumulative
 * provider refund accepted so far; the accepted increment is capped at the
 * payment amount so duplicate/over-refunds cannot drive the balance up.
 */
export function refundLedgerIncrementPaise(args: {
  amountPaise: number; excessPaise: number;
  alreadyRefundedPaise: number; refundPaise: number;
}): { acceptedRefundPaise: number; ledgerReversalPaise: number;
       cumulativeRefundedPaise: number; fullyRefunded: boolean } {
  const amount = Math.max(0, Math.floor(args.amountPaise) || 0);
  const excess = Math.min(amount, Math.max(0, Math.floor(args.excessPaise) || 0));
  const already = Math.min(amount, Math.max(0, Math.floor(args.alreadyRefundedPaise) || 0));
  const requested = Math.floor(args.refundPaise);
  if (!Number.isFinite(requested) || requested <= 0 || amount <= 0)
    return { acceptedRefundPaise: 0, ledgerReversalPaise: 0,
      cumulativeRefundedPaise: already, fullyRefunded: amount > 0 && already >= amount };
  const cumulative = Math.min(amount, already + requested);
  const reversalTotal = (cum: number) =>
    Math.min(amount - excess, Math.max(0, cum - excess));
  return {
    acceptedRefundPaise: cumulative - already,
    ledgerReversalPaise: reversalTotal(cumulative) - reversalTotal(already),
    cumulativeRefundedPaise: cumulative,
    fullyRefunded: cumulative >= amount,
  };
}
const rupees = (paise: number) => `₹${cleanMoney(paise / 100)}`;
/** Customer-facing base URL: always sandhaibook.com in production —
 *  never a *.vercel.app host, even when the request/env points there
 *  (the VPS proxy forwards to Vercel, so req host can be vercel.app).
 *  Localhost stays for development. */
export const publicBaseUrl = (req?: Request): string => {
  const candidate = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "")
    || (req ? `${req.protocol}://${req.get("host")}` : "");
  if (!candidate) return "https://sandhaibook.com";
  try {
    const host = new URL(candidate).hostname;
    if (host === "localhost" || host === "127.0.0.1") return candidate;
    if (host.endsWith(".vercel.app")) return "https://sandhaibook.com";
    return candidate;
  } catch {
    return "https://sandhaibook.com";
  }
};

export async function getSettings(shopId: number) {
  const [row] = await db.select().from(paymentSettings).where(eq(paymentSettings.shopId, shopId)).limit(1);
  return row ?? null;
}
const razorpayKeys = (s: any) => s?.razorpayKeyId && s?.razorpayKeySecretEncrypted
  ? { keyId: s.razorpayKeyId as string, keySecret: encryptionService.decrypt(s.razorpayKeySecretEncrypted),
      webhookSecret: s.razorpayWebhookSecretEncrypted ? encryptionService.decrypt(s.razorpayWebhookSecretEncrypted) : "",
      testMode: String(s.razorpayKeyId).startsWith("rzp_test_") }
  : null;

/** Ledger balance in paise: opening + sales − collections. `exec` lets the
 *  settle/refund paths read it inside their locked transaction. */
export async function customerBalancePaise(shopId: number, customerId: number, exec: any = db): Promise<number> {
  const [opening] = await exec.select().from(customerOpeningBalances)
    .where(and(eq(customerOpeningBalances.shopId, shopId), eq(customerOpeningBalances.customerId, customerId))).limit(1);
  const [saleSum] = await exec.select({ v: sql<string>`coalesce(sum(${sales.total}),0)` }).from(sales)
    .where(and(eq(sales.shopId, shopId), eq(sales.customerId, customerId)));
  const [collSum] = await exec.select({ v: sql<string>`coalesce(sum(${collections.amount}),0)` }).from(collections)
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
      // Conditional: never rewrite a link that settled to paid meanwhile.
      await db.update(paymentLinks).set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(paymentLinks.id, existing.id), inArray(paymentLinks.status, ["active", "partial"])));
    } else if (existing && (!existing.expiresAt || existing.expiresAt > new Date())) {
      // Refresh due amount to live balance + already paid on this link.
      const [updated] = await db.update(paymentLinks)
        .set({ amountDuePaise: balancePaise + existing.paidPaise, updatedAt: new Date() })
        .where(and(eq(paymentLinks.id, existing.id), inArray(paymentLinks.status, ["active", "partial"])))
        .returning();
      if (updated) return serializeLink(updated, args.req);
      // Link reached a terminal state concurrently; fall through to a fresh link.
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

export interface BillPaymentQr {
  qrDataUrl: string;
  /** Balance due encoded in the QR, in rupees. */
  amount: number;
  amountPaise: number;
  upiId: string | null;
  upiUri: string | null;
  payUrl: string;
  testMode: boolean;
}

/** Payment QR for the bottom of a bill PDF: shop UPI URI with the
 *  customer's balance amount when Free UPI is set up, otherwise the
 *  pay link itself. Reuses the customer's active payment link (same
 *  link as the WhatsApp caption). Null when payments are not set up
 *  or nothing is due — the bill then prints without a QR. */
export async function paymentQrForCustomer(
  shopId: number, customerId: number, shopName?: string,
): Promise<BillPaymentQr | null> {
  const settings = await getSettings(shopId);
  if (!settings?.upiEnabled && !settings?.razorpayEnabled) return null;
  try {
    const link = await createPaymentLink({
      shopId, customerId, provider: settings.upiEnabled ? "upi" : "razorpay",
    });
    if (link.remainingPaise <= 0) return null;
    const upiId = settings.upiEnabled && isValidUpiId(settings.upiId) ? settings.upiId! : null;
    const upiUri = upiId ? buildUpiUri({
      upiId, payeeName: settings.payeeName || shopName || "Shop",
      reference: link.reference, amountPaise: link.remainingPaise,
      note: `Payment ${link.reference}`,
    }) : null;
    const qrDataUrl = await QRCode.toDataURL(upiUri || link.payUrl, { width: 360, margin: 1 });
    return {
      qrDataUrl, amount: link.remainingPaise / 100, amountPaise: link.remainingPaise,
      upiId, upiUri, payUrl: link.payUrl, testMode: Boolean(link.testMode),
    };
  } catch { return null; }
}

/** Caption block for an already-created bill payment QR/link. */
export function paymentBlockFromQr(qr: BillPaymentQr, language: string): string {
  const test = qr.testMode ? "\n(TEST link — no real money)\n(சோதனை இணைப்பு — உண்மையான பணம் இல்லை)" : "";
  return language === "english"
    ? `\n\nPay online (any part amount): ${qr.payUrl}\nBalance: ${rupees(qr.amountPaise)}${test}`
    : `\n\nஆன்லைனில் செலுத்தவும் (எந்த பகுதி தொகையும்): ${qr.payUrl}\nஇருப்பு: ${rupees(qr.amountPaise)}${test}`;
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
}, exec: any = db): Promise<{ collection: any; inserted: boolean }> {
  if (args.collectPaise <= 0) return { collection: null, inserted: false };
  const [customer] = await exec.select().from(customers).where(eq(customers.id, args.link.customerId)).limit(1);
  const [collection] = await exec.insert(collections).values({
    shopId: args.link.shopId, customerId: args.link.customerId, placeId: customer?.placeId ?? null,
    amount: (args.collectPaise / 100).toFixed(2), paymentType: args.method,
    collectionDate: new Date(), notes: args.note,
    idempotencyKey: `payment-link-payment-${args.payment.id}`,
  }).onConflictDoNothing({ target: [collections.shopId, collections.idempotencyKey] }).returning();
  if (collection) return { collection, inserted: true };
  const [existing] = await exec.select().from(collections)
    .where(and(eq(collections.shopId, args.link.shopId),
      eq(collections.idempotencyKey, `payment-link-payment-${args.payment.id}`))).limit(1);
  return { collection: existing ?? null, inserted: false };
}

/** Refund ledger rows for one payment. Each processed refund writes one row
 *  (even when the ledger reversal is ₹0 because it only returned excess),
 *  carrying the accepted provider refund in its note, so cumulative refunds
 *  and duplicate refund ids are both derivable under lock. Legacy rows
 *  without the marker count their reversal as the provider refund. */
async function refundRowsForPayment(exec: any, shopId: number, customerId: number, paymentId: number) {
  const rows = await exec.select().from(collections).where(and(
    eq(collections.shopId, shopId), eq(collections.customerId, customerId),
    eq(collections.paymentType, "razorpay_refund")));
  const mine = new RegExp(`for payment link payment ${paymentId}(?:\\s|$)`);
  return rows.filter((r: any) => mine.test(String(r.notes ?? "")));
}
const providerRefundPaiseOf = (row: any): number => {
  const m = /providerRefundPaise=(\d+)/.exec(String(row?.notes ?? ""));
  return m ? Number(m[1]) : Math.max(0, Math.round(-Number(row?.amount ?? 0) * 100));
};
async function cumulativeRefundedPaise(exec: any, payment: any): Promise<number> {
  const rows = await refundRowsForPayment(exec, payment.shopId, payment.customerId, payment.id);
  return rows.reduce((s: number, r: any) => s + providerRefundPaiseOf(r), 0);
}

async function refreshLinkPaid(linkId: number, exec: any = db) {
  const payments = await exec.select().from(paymentLinkPayments)
    .where(and(eq(paymentLinkPayments.paymentLinkId, linkId),
      inArray(paymentLinkPayments.status, ["approved", "captured", "refunded"])));
  let paidPaise = payments.reduce((s: number, p: any) => s + p.amountPaise - p.excessPaise, 0);
  // Partial refunds keep the payment "captured"; net their ledger reversals
  // (negative refund collections) so paidPaise is money actually retained.
  for (const p of payments) {
    const rows = await refundRowsForPayment(exec, p.shopId, p.customerId, p.id);
    paidPaise += rows.reduce((s: number, r: any) => s + Math.round(Number(r.amount) * 100), 0);
  }
  paidPaise = Math.max(0, paidPaise);
  const [link] = await exec.select().from(paymentLinks).where(eq(paymentLinks.id, linkId)).limit(1);
  if (!link) return null;
  const [updated] = await exec.update(paymentLinks).set({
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

/** Approve UPI claim / capture Razorpay payment: collection + allocation.
 *  One locked transaction (payment -> link -> customer row locks, the same
 *  order the refund and cancel paths take): concurrent settlements for the
 *  same customer serialise on the customer row, so two payments can never
 *  both cap against the same pre-settlement balance and over-collect, and a
 *  failure mid-settle rolls back instead of stranding the payment in
 *  "settling". Terminal states never re-enter; already-settled is idempotent
 *  even when the whole amount was excess (no collection row). Money captured
 *  on a cancelled link is quarantined, never settled. */
export async function settlePayment(paymentId: number, actorUserId?: number) {
  const outcome = await db.transaction(async (tx: any) => {
    const [payment] = await tx.select().from(paymentLinkPayments)
      .where(eq(paymentLinkPayments.id, paymentId)).for("update").limit(1);
    if (!payment) throw new HttpError(404, "Payment not found");
    if (SETTLED_PAYMENT_STATUSES.includes(payment.status))
      return { payment, settled: false, link: null, collectPaise: 0, excessPaise: payment.excessPaise, remaining: null as number | null };
    if (TERMINAL_PAYMENT_STATUSES.includes(payment.status))
      throw new HttpError(409, `This payment is ${payment.status} and cannot be settled`);
    if (!SETTLEABLE_PAYMENT_STATUSES.includes(payment.status))
      throw new HttpError(409, `Payment in status ${payment.status} cannot be settled`);
    const [link] = await tx.select().from(paymentLinks)
      .where(eq(paymentLinks.id, payment.paymentLinkId)).for("update").limit(1);
    if (!link) throw new HttpError(404, "Payment link not found");
    if (link.status === "cancelled" || isQuarantinedPayment(payment))
      throw new HttpError(409, "Payment was captured on a cancelled link and is quarantined — refund or review it manually; it has not been settled");
    // Serialise balance reads/writes per customer across all their payments.
    await tx.select({ id: customers.id }).from(customers)
      .where(and(eq(customers.id, payment.customerId), eq(customers.shopId, payment.shopId)))
      .for("update").limit(1);
    // A partial refund processed before settlement already returned part of
    // the money; only the retained remainder may enter the ledger.
    const alreadyRefundedPaise = await cumulativeRefundedPaise(tx, payment);
    const retainedPaise = Math.max(0, payment.amountPaise - alreadyRefundedPaise);
    if (retainedPaise <= 0) {
      const [refunded] = await tx.update(paymentLinkPayments)
        .set({ status: "refunded", excessPaise: payment.amountPaise, updatedAt: new Date() })
        .where(eq(paymentLinkPayments.id, paymentId)).returning();
      await refreshLinkPaid(link.id, tx);
      return { payment: refunded, settled: false, link, collectPaise: 0,
        excessPaise: payment.amountPaise, remaining: null as number | null };
    }
    const balancePaise = await customerBalancePaise(payment.shopId, payment.customerId, tx);
    let { collectPaise, excessPaise } = capAtBalance(retainedPaise, balancePaise);
    // excessPaise is measured against the full provider amount so refund
    // accounting (first excess returns uncollected money) stays consistent.
    excessPaise += alreadyRefundedPaise;
    const { collection, inserted } = await recordCollection({
      link, payment, collectPaise, method: payment.method,
      note: `Payment link ${link.reference}${payment.utr ? ` UTR ${payment.utr}` : ""}${payment.providerPaymentId ? ` ${payment.providerPaymentId}` : ""}${excessPaise ? ` excess ${rupees(excessPaise)} refund due` : ""}`,
    }, tx);
    if (!inserted && collection) {
      // Legacy recovery: a collection from a pre-transaction settle attempt
      // already sits in the ledger (and in the balance just read); adopt its
      // amount instead of collecting the capped remainder a second time.
      collectPaise = Math.round(Number(collection.amount) * 100);
      excessPaise = Math.max(0, payment.amountPaise - collectPaise);
    }
    const [updated] = await tx.update(paymentLinkPayments).set({
      status: payment.providerPaymentId ? "captured" : "approved",
      collectionId: collection?.id ?? null, excessPaise,
      verifiedBy: actorUserId ?? payment.verifiedBy, verifiedAt: new Date(), updatedAt: new Date(),
    }).where(eq(paymentLinkPayments.id, paymentId)).returning();
    await refreshLinkPaid(link.id, tx);
    const remaining = await customerBalancePaise(payment.shopId, payment.customerId, tx);
    return { payment: updated, settled: true, link, collectPaise, excessPaise, remaining };
  });
  if (outcome.settled) {
    await sendReceiptWhatsApp(outcome.link, outcome.collectPaise, Math.max(outcome.remaining ?? 0, 0));
    await writeAudit({ actorUserId: actorUserId ?? null, action: "payment_link.payment_settled",
      entityType: "payment_link_payment", entityId: paymentId,
      metadata: { collectPaise: outcome.collectPaise, excessPaise: outcome.excessPaise, remainingPaise: outcome.remaining } });
  }
  return outcome.payment;
}

/** Process one signed refund.processed event under the same lock order as
 *  settlement. Cumulative partial refunds are capped at the payment amount;
 *  only the portion beyond never-collected excess reverses the ledger.
 *  Duplicate refund ids are no-ops. A refund for a quarantined/unsettled
 *  payment reverses nothing (nothing was collected) and closes it as
 *  refunded once fully returned. */
export async function processRefundProcessed(shopId: number, refund: any) {
  const refundId = String(refund?.id ?? "").trim();
  const providerPaymentId = String(refund?.payment_id ?? "").trim();
  const refundPaise = Math.floor(Number(refund?.amount));
  if (!refundId || !providerPaymentId || !Number.isFinite(refundPaise) || refundPaise <= 0)
    return { handled: false, reason: "invalid_refund" as const };
  const outcome = await db.transaction(async (tx: any) => {
    const [payment] = await tx.select().from(paymentLinkPayments)
      .where(and(eq(paymentLinkPayments.providerPaymentId, providerPaymentId),
        eq(paymentLinkPayments.shopId, shopId))).for("update").limit(1);
    if (!payment) return { handled: false, reason: "payment_not_found" as const };
    const [link] = await tx.select().from(paymentLinks)
      .where(eq(paymentLinks.id, payment.paymentLinkId)).for("update").limit(1);
    await tx.select({ id: customers.id }).from(customers)
      .where(and(eq(customers.id, payment.customerId), eq(customers.shopId, payment.shopId)))
      .for("update").limit(1);
    const idempotencyKey = `payment-link-refund-${refundId}`;
    const [dupe] = await tx.select().from(collections)
      .where(and(eq(collections.shopId, shopId), eq(collections.idempotencyKey, idempotencyKey))).limit(1);
    if (dupe) return { handled: true, duplicate: true, paymentId: payment.id };
    const settled = SETTLED_PAYMENT_STATUSES.includes(payment.status) || payment.status === "refunded";
    // Unsettled/quarantined: nothing entered the ledger, so the whole amount
    // counts as excess and the reversal is zero.
    const excessPaise = settled ? payment.excessPaise : payment.amountPaise;
    const alreadyRefundedPaise = await cumulativeRefundedPaise(tx, payment);
    const calc = refundLedgerIncrementPaise({
      amountPaise: payment.amountPaise, excessPaise, alreadyRefundedPaise, refundPaise,
    });
    if (calc.acceptedRefundPaise <= 0)
      return { handled: true, duplicate: false, paymentId: payment.id, ...calc };
    const [customer] = await tx.select().from(customers).where(eq(customers.id, payment.customerId)).limit(1);
    await tx.insert(collections).values({
      shopId: payment.shopId, customerId: payment.customerId, placeId: customer?.placeId ?? null,
      amount: (-calc.ledgerReversalPaise / 100).toFixed(2),
      paymentType: "razorpay_refund", collectionDate: new Date(),
      notes: `Refund ${refundId} for payment link payment ${payment.id} providerRefundPaise=${calc.acceptedRefundPaise}`,
      idempotencyKey,
    }).onConflictDoNothing({ target: [collections.shopId, collections.idempotencyKey] });
    if (calc.fullyRefunded && payment.status !== "refunded")
      await tx.update(paymentLinkPayments).set({
        status: "refunded",
        // Unsettled money never entered the ledger: mark it all excess so
        // refreshLinkPaid nets this refunded payment to zero.
        excessPaise: settled ? payment.excessPaise : payment.amountPaise,
        updatedAt: new Date(),
      }).where(eq(paymentLinkPayments.id, payment.id));
    if (link) await refreshLinkPaid(link.id, tx);
    return { handled: true, duplicate: false, paymentId: payment.id, ...calc };
  });
  if (outcome.handled && !("duplicate" in outcome && outcome.duplicate) &&
      "acceptedRefundPaise" in outcome && (outcome.acceptedRefundPaise ?? 0) > 0)
    await writeAudit({ action: "payment_link.refund_processed",
      entityType: "payment_link_payment", entityId: outcome.paymentId,
      metadata: { refundId, acceptedRefundPaise: outcome.acceptedRefundPaise,
        ledgerReversalPaise: outcome.ledgerReversalPaise,
        cumulativeRefundedPaise: outcome.cumulativeRefundedPaise } });
  return outcome;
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
/** Payment destination settings (UPI ID / Razorpay keys): shop admin only
 *  (platform admin inside a selected shop counts) — a manager must not be
 *  able to redirect collections to another account. */
const requireShopAdminForSettings = () => {
  const ctx = getContext();
  if (!ctx?.isPlatformAdmin && ctx?.role !== "admin")
    throw new HttpError(403, "Shop admin access required for payment settings");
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

  // Bill PDF payment QR (print preview + reprints): shop UPI / pay link
  // with the customer's balance amount. Any signed-in shop user who can
  // print a bill can fetch it; customer must belong to their shop.
  app.post("/api/payment-links/bill-qr", wrap(async (req, res) => {
    const shopId = shopIdOf(req);
    const customerId = Number(req.body?.customerId);
    if (!customerId) throw new HttpError(400, "customerId is required");
    const [shop] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    const qr = await paymentQrForCustomer(shopId, customerId, shop?.name);
    res.json({ qr });
  }));

  app.get("/api/payment-links/settings", wrap(async (req, res) => {
    requireShopAdminForSettings();
    const shopId = shopIdOf(req);
    res.json(serializeSettings(await getSettings(shopId), shopId));
  }));

  app.put("/api/payment-links/settings", wrap(async (req, res) => {
    requireShopAdminForSettings();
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
    // Audit destination changes (changed-flags/toggles only — never the
    // UPI ID, key ID or any secret value).
    await writeAudit({
      action: "payment_settings.updated", entityType: "payment_settings",
      entityId: row.id, ip: req.ip,
      metadata: {
        shopId, created: !existing,
        upiEnabled: values.upiEnabled, razorpayEnabled: values.razorpayEnabled,
        upiIdChanged: (existing?.upiId ?? null) !== values.upiId,
        payeeNameChanged: (existing?.payeeName ?? null) !== values.payeeName,
        razorpayIdChanged: (existing?.razorpayKeyId ?? null) !== values.razorpayKeyId,
        razorpayChanged: Boolean(b.razorpayKeySecret),
        webhookChanged: Boolean(b.razorpayWebhookSecret),
        minAmountPaise: values.minAmountPaise, expiryDays: values.expiryDays,
        uniquePaise: values.uniquePaise,
      },
    });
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
    if (link.status === "cancelled") { res.json(serializeLink(link, req)); return; } // idempotent
    if (link.status === "paid" || link.status === "expired")
      throw new HttpError(409, `A ${link.status} payment link cannot be cancelled`);
    if (link.provider === "razorpay" && link.providerLinkId) {
      const keys = razorpayKeys(await getSettings(shopId));
      if (keys) await fetch(`https://api.razorpay.com/v1/payment_links/${link.providerLinkId}/cancel`, {
        method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString("base64")}` },
        signal: AbortSignal.timeout(15_000),
      }).catch(() => undefined);
    }
    // Lock + recheck: a settlement that landed while the provider call was
    // in flight wins; a paid link is terminal and must not be rewritten to
    // cancelled. Captures arriving after this are quarantined by settle.
    const updated = await db.transaction(async (tx: any) => {
      const [fresh] = await tx.select().from(paymentLinks)
        .where(and(eq(paymentLinks.id, link.id), eq(paymentLinks.shopId, shopId)))
        .for("update").limit(1);
      if (!fresh) throw new HttpError(404, "Payment link not found");
      if (fresh.status === "cancelled") return fresh;
      if (fresh.status === "paid" || fresh.status === "expired")
        throw new HttpError(409, `A ${fresh.status} payment link cannot be cancelled`);
      const [row] = await tx.update(paymentLinks)
        .set({ status: "cancelled", updatedAt: new Date() }).where(eq(paymentLinks.id, link.id)).returning();
      return row;
    });
    res.json(serializeLink(updated, req));
  }));

  app.post("/api/payment-links/:id/resend", wrap(async (req, res) => {
    requireManager();
    const shopId = shopIdOf(req);
    const [link] = await db.select().from(paymentLinks)
      .where(and(eq(paymentLinks.id, Number(req.params.id)), eq(paymentLinks.shopId, shopId))).limit(1);
    if (!link) throw new HttpError(404, "Payment link not found");
    if (["cancelled", "expired", "paid"].includes(link.status) ||
        (link.expiresAt && link.expiresAt < new Date()))
      throw new HttpError(409, "This payment link is no longer payable — create a new link instead of resending it");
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
        // Only refund.processed means money actually went back. refund.created
        // / refund.failed / speed changes must never reverse the ledger.
        if (event !== "refund.processed")
          return res.json({ ok: true, ignored: event });
        const refund = req.body?.payload?.refund?.entity ?? {};
        const result = await processRefundProcessed(shopId, refund);
        return res.json({ ok: true, ...result });
      }
      if (!["payment.captured", "payment_link.partially_paid", "payment_link.paid"].includes(event))
        return res.json({ ok: true, ignored: event });
      const paymentEntity = req.body?.payload?.payment?.entity;
      if (!paymentEntity?.id) return res.json({ ok: true, awaitingPaymentEntity: true });
      if (!(Math.floor(Number(paymentEntity.amount)) > 0))
        return res.json({ ok: true, ignored: "invalid_amount" });
      const [link] = providerLinkId
        ? await db.select().from(paymentLinks).where(eq(paymentLinks.providerLinkId, String(providerLinkId))).limit(1)
        : [undefined];
      if (!link || link.shopId !== shopId) return res.status(404).json({ error: "Payment link not found" });
      const quarantine = async (paymentId: number) => {
        await db.update(paymentLinkPayments)
          .set({ note: QUARANTINE_NOTE, updatedAt: new Date() })
          .where(and(eq(paymentLinkPayments.id, paymentId),
            inArray(paymentLinkPayments.status, SETTLEABLE_PAYMENT_STATUSES as any)));
        await writeAudit({ action: "payment_link.payment_quarantined",
          entityType: "payment_link_payment", entityId: paymentId,
          metadata: { paymentLinkId: link.id, providerPaymentId: String(paymentEntity.id) } });
        return res.json({ ok: true, quarantined: true });
      };
      const settleOrQuarantine = async (paymentId: number) => {
        try { await settlePayment(paymentId); return null; }
        catch (e) {
          // Link was cancelled between capture and settlement: hold the
          // money unsettled for refund/manual review, ack the webhook so
          // Razorpay does not retry a payment we have safely recorded.
          if (e instanceof HttpError && e.status === 409 && /quarantined/.test(e.message))
            return quarantine(paymentId);
          throw e;
        }
      };
      const [existing] = await db.select().from(paymentLinkPayments)
        .where(and(eq(paymentLinkPayments.providerPaymentId, String(paymentEntity.id)),
          eq(paymentLinkPayments.shopId, shopId))).limit(1);
      if (existing) {
        if (SETTLED_PAYMENT_STATUSES.includes(existing.status))
          return res.json({ ok: true, duplicate: true });
        if (TERMINAL_PAYMENT_STATUSES.includes(existing.status))
          return res.json({ ok: true, ignored: `payment_${existing.status}` });
        if (link.status === "cancelled" || isQuarantinedPayment(existing))
          return quarantine(existing.id);
        const held = await settleOrQuarantine(existing.id);
        return held ?? res.json({ ok: true, duplicate: true });
      }
      const cancelled = link.status === "cancelled";
      const [payment] = await db.insert(paymentLinkPayments).values({
        paymentLinkId: link.id, shopId, customerId: link.customerId,
        amountPaise: Math.floor(Number(paymentEntity.amount)),
        method: String(paymentEntity.method ?? "razorpay"),
        status: "captured_pending_settlement" as any, providerPaymentId: String(paymentEntity.id),
        note: cancelled ? QUARANTINE_NOTE : null,
      }).onConflictDoNothing({ target: paymentLinkPayments.providerPaymentId }).returning();
      if (!payment) {
        // Concurrent duplicate webhook won the insert; settle/quarantine
        // through the same path on the next delivery, ack this one.
        return res.json({ ok: true, duplicate: true });
      }
      if (cancelled) return quarantine(payment.id);
      const held = await settleOrQuarantine(payment.id);
      return held ?? res.json({ ok: true });
    } catch (e) {
      console.error("razorpay webhook", errMessage(e));
      res.status(500).json({ error: "Webhook processing failed" });
    }
  });
}
