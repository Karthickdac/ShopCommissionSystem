// Billing: Razorpay Orders via REST fetch (no SDK), HMAC verification,
// manual activation. Test-ready: with rzp_test_ keys everything runs in
// Razorpay test mode; no real money moves until live keys are configured.
// Secrets never leave the server; only keyId is returned to the client.
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "./db";
import {
  billingInvoices, billingPayments, plans, subscriptions, tenants,
  type BillingInvoice,
} from "@shared/schema";
import { addDays, addMonths, GRACE_DAYS, type BillingCycle, type PlanCode } from "@shared/saas";
import { getEntitlements, invalidateEntitlements, writeAudit } from "./entitlements";
import { HttpError } from "./security";

export interface RazorpayConfig { keyId: string; keySecret: string; webhookSecret: string; testMode: boolean }
export function razorpayConfig(): RazorpayConfig | null {
  const keyId = process.env.RAZORPAY_KEY_ID || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || "";
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret, webhookSecret, testMode: keyId.startsWith("rzp_test_") };
}
export const billingConfigured = () => razorpayConfig() != null;
/** Webhook verification needs only the webhook secret; checkout also needs
 *  key id/secret. Keeping them separate lets a correctly signed webhook be
 *  processed even before checkout keys are added. */
export const razorpayWebhookSecret = () => process.env.RAZORPAY_WEBHOOK_SECRET || "";

const hmacHex = (secret: string, data: string | Buffer) =>
  createHmac("sha256", secret).update(data).digest("hex");
function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a || "");
  const bb = Buffer.from(b || "");
  return ba.length === bb.length && ba.length > 0 && timingSafeEqual(ba, bb);
}
/** Razorpay checkout signature: HMAC_SHA256(order_id + "|" + payment_id, secret). */
export const razorpayCheckoutSignature = (orderId: string, paymentId: string, secret: string) =>
  hmacHex(secret, `${orderId}|${paymentId}`);
export const verifyCheckoutSignature = (orderId: string, paymentId: string, signature: string, secret: string) =>
  safeEqualHex(razorpayCheckoutSignature(orderId, paymentId, secret), signature);
/** Webhook signature: HMAC_SHA256(rawBody, webhookSecret). */
export const razorpayWebhookSignature = (rawBody: string | Buffer, secret: string) =>
  hmacHex(secret, rawBody);
export const verifyWebhookSignature = (rawBody: string | Buffer, signature: string, secret: string) =>
  Boolean(secret) && safeEqualHex(razorpayWebhookSignature(rawBody, secret), signature);

export const newInvoiceNumber = () =>
  `INV-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${randomBytes(4).toString("hex").toUpperCase()}`;

/** Idempotency: a retried / double-tapped manual activation, record-payment
 *  or checkout carrying the same key returns the SAME invoice instead of
 *  creating a second paid invoice (and extending the subscription again).
 *  Keys are client-generated per dialog; unique index in migration 0019. */
export const cleanIdempotencyKey = (v: unknown): string | null => {
  const k = typeof v === "string" ? v.trim() : "";
  return k.length >= 8 && k.length <= 128 ? k : null;
};
export async function invoiceByIdempotencyKey(key: string | null, tenantId: number) {
  if (!key) return null;
  const [row] = await db.select().from(billingInvoices)
    .where(eq(billingInvoices.idempotencyKey, key)).limit(1);
  if (!row) return null;
  if (row.tenantId !== tenantId)
    throw new HttpError(409, "Idempotency key already used for another shop");
  return row;
}

/** Void and failed invoices are terminal: no checkout, webhook, verify or
 *  manual path may activate a subscription from them. A voided invoice that
 *  still gets paid at the gateway needs a manual refund / a fresh invoice,
 *  never a silent resurrection. */
export const TERMINAL_INVOICE_STATUSES = ["void", "failed"];
export const isTerminalInvoiceStatus = (status: string | null | undefined): boolean =>
  TERMINAL_INVOICE_STATUSES.includes(String(status ?? ""));
export function assertInvoiceActivatable(invoice: { status: string; invoiceNumber?: string }): void {
  if (isTerminalInvoiceStatus(invoice.status))
    throw new HttpError(409,
      `Invoice ${invoice.invoiceNumber ?? ""} is ${invoice.status} and cannot be activated — create a new invoice`.trim());
}

async function getPlan(code: string) {
  const [plan] = await db.select().from(plans).where(eq(plans.code, code as PlanCode)).limit(1);
  return plan ?? null;
}

/** Period for a new paid term: starts at max(now, current period end when
 *  the subscription is still active/trial in the future) so renewing early
 *  never loses paid days. */
export function nextPeriod(
  sub: { status: string; currentPeriodEnd?: Date | string | null } | null,
  cycle: BillingCycle,
  now = new Date(),
  monthsOverride?: number,
): { periodStart: Date; periodEnd: Date } {
  const end = sub?.currentPeriodEnd ? new Date(sub.currentPeriodEnd) : null;
  const periodStart =
    end && end > now && ["active", "trial", "past_due", "cancelled"].includes(sub?.status || "")
      ? end
      : now;
  const months = monthsOverride ?? (cycle === "yearly" ? 12 : 1);
  return { periodStart, periodEnd: addMonths(periodStart, months) };
}

export interface CheckoutResult {
  configured: boolean; testMode: boolean; keyId?: string; orderId?: string;
  amount?: number; currency?: string; invoiceNumber?: string; invoiceId?: number;
}

/** Create a pending invoice + Razorpay order. Throws HttpError 501 when
 *  Razorpay is unconfigured (invoice is NOT created in that case, so the
 *  tenant isn't left with phantom pending invoices; manual activation by
 *  the platform admin still works). */
export async function createCheckout(args: {
  tenantId: number; planCode: string; cycle: BillingCycle; actorUserId?: number; ip?: string;
  idempotencyKey?: string | null;
}): Promise<CheckoutResult> {
  const idemKey = cleanIdempotencyKey(args.idempotencyKey);
  const existing = await invoiceByIdempotencyKey(idemKey, args.tenantId);
  if (existing) {
    // A void/failed invoice must not hand back a payable order on retry.
    assertInvoiceActivatable(existing);
    const cfg0 = razorpayConfig();
    return {
      configured: Boolean(cfg0), testMode: cfg0?.testMode ?? false, keyId: cfg0?.keyId,
      orderId: existing.razorpayOrderId ?? undefined, amount: existing.totalPaise,
      currency: "INR", invoiceNumber: existing.invoiceNumber, invoiceId: existing.id,
    };
  }
  if (args.planCode === "trial") throw new HttpError(400, "Trial plan cannot be purchased");
  const plan = await getPlan(args.planCode);
  if (!plan || !plan.isActive) throw new HttpError(400, "Unknown or inactive plan");
  const cfg = razorpayConfig();
  if (!cfg) {
    throw new HttpError(501, "Online payments are not configured yet. Contact support for manual activation.");
  }
  const ent = await getEntitlements(args.tenantId);
  const { periodStart, periodEnd } = nextPeriod(ent?.subscription ?? null, args.cycle);
  const amountPaise = args.cycle === "yearly" ? plan.priceYearlyPaise : plan.priceMonthlyPaise;
  const invoiceNumber = newInvoiceNumber();
  const [invoice] = await db.insert(billingInvoices).values({
    tenantId: args.tenantId, invoiceNumber, planCode: plan.code, billingCycle: args.cycle,
    amountPaise, taxPaise: 0, totalPaise: amountPaise, currency: "INR", status: "pending",
    periodStart, periodEnd, dueAt: addDays(new Date(), 7), idempotencyKey: idemKey,
  }).returning();
  await writeAudit({
    tenantId: args.tenantId, actorUserId: args.actorUserId, action: "billing.checkout_created",
    entityType: "billing_invoice", entityId: invoice.id,
    metadata: { planCode: plan.code, cycle: args.cycle, amountPaise, invoiceNumber }, ip: args.ip,
  });
  // Razorpay Orders REST API.
  let order: any;
  try {
    const res = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString("base64")}`,
      },
      body: JSON.stringify({
        amount: amountPaise, currency: "INR", receipt: invoiceNumber,
        notes: { tenantId: String(args.tenantId), invoiceId: String(invoice.id), planCode: plan.code },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    order = await res.json().catch(() => null);
    if (!res.ok || !order?.id) {
      throw new Error(`Razorpay order creation failed (${res.status})`);
    }
  } catch (e) {
    // Mark failed only if still pending — never overwrite a void that
    // landed while the gateway call was in flight.
    await db.update(billingInvoices).set({ status: "failed", updatedAt: new Date() })
      .where(and(eq(billingInvoices.id, invoice.id), eq(billingInvoices.status, "pending")))
      .catch(() => undefined);
    await writeAudit({
      tenantId: args.tenantId, actorUserId: args.actorUserId, action: "billing.checkout_failed",
      entityType: "billing_invoice", entityId: invoice.id,
      metadata: { error: e instanceof Error ? e.message.slice(0, 200) : "unknown" }, ip: args.ip,
    });
    throw new HttpError(502, "Payment gateway could not create an order. Please try again or contact support for manual activation.");
  }
  const [linked] = await db.update(billingInvoices)
    .set({ razorpayOrderId: order.id, updatedAt: new Date() })
    .where(and(eq(billingInvoices.id, invoice.id), eq(billingInvoices.status, "pending")))
    .returning();
  if (!linked)
    throw new HttpError(409, "Invoice was voided while checkout was being created — create a new invoice");
  return {
    configured: true, testMode: cfg.testMode, keyId: cfg.keyId, orderId: order.id,
    amount: amountPaise, currency: "INR", invoiceNumber, invoiceId: invoice.id,
  };
}

/**
 * Shared activation path (checkout verify, webhook, manual platform
 * activation). Idempotent: an already-paid invoice returns success without
 * double-extending; provider_payment_id is unique.
 */
export async function activateFromPayment(args: {
  invoice: BillingInvoice;
  provider: "razorpay" | "manual";
  providerPaymentId?: string | null;
  providerOrderId?: string | null;
  amountPaise: number;
  method?: string | null;
  recordedByUserId?: number | null;
  raw?: Record<string, unknown>;
  actorRole?: string;
  ip?: string;
}): Promise<{ invoice: BillingInvoice; alreadyPaid: boolean }> {
  const { invoice } = args;
  if (invoice.status === "paid") return { invoice, alreadyPaid: true };
  assertInvoiceActivatable(invoice); // void/failed: reject, never resurrect
  if (args.amountPaise !== invoice.totalPaise) {
    await writeAudit({
      tenantId: invoice.tenantId, actorUserId: args.recordedByUserId ?? null,
      actorRole: args.actorRole, action: "billing.amount_mismatch",
      entityType: "billing_invoice", entityId: invoice.id,
      metadata: { expected: invoice.totalPaise, received: args.amountPaise }, ip: args.ip,
    });
    throw new HttpError(400, "Payment amount does not match the invoice total");
  }
  const now = new Date();
  const result = await db.transaction(async (tx) => {
    // Re-read inside tx + row lock via SELECT ... FOR UPDATE through update guard:
    const [fresh] = await tx.select().from(billingInvoices)
      .where(eq(billingInvoices.id, invoice.id)).for("update").limit(1);
    if (!fresh) throw new HttpError(404, "Invoice not found");
    if (fresh.status === "paid") return { invoice: fresh, alreadyPaid: true };
    // Re-check under the row lock: a void committed after the caller's read
    // (but before this lock) must still win over activation.
    assertInvoiceActivatable(fresh);
    let paymentRecorded = false;
    if (args.providerPaymentId) {
      const [existingPayment] = await tx.select().from(billingPayments)
        .where(eq(billingPayments.providerPaymentId, args.providerPaymentId)).for("update").limit(1);
      if (existingPayment) {
        if (existingPayment.invoiceId !== fresh.id)
          throw new HttpError(409, "This payment already belongs to another invoice");
        if (existingPayment.status === "refunded")
          throw new HttpError(409, "This payment was refunded and cannot activate a subscription");
        if (existingPayment.status === "failed") {
          // payment.failed was recorded first for this payment id; the
          // capture is the later truth. Upgrade the row instead of letting
          // the failed row block activation (or double-inserting the id).
          await tx.update(billingPayments).set({
            status: "captured", amountPaise: args.amountPaise,
            providerOrderId: args.providerOrderId ?? fresh.razorpayOrderId ?? null,
            method: args.method ?? existingPayment.method,
            recordedByUserId: args.recordedByUserId ?? existingPayment.recordedByUserId,
            raw: args.raw ?? existingPayment.raw,
          }).where(eq(billingPayments.id, existingPayment.id));
        }
        // Captured row already on this invoice but invoice still pending
        // (interrupted earlier attempt): fall through and finish activation
        // without inserting a second payment.
        paymentRecorded = true;
      }
    }
    if (!paymentRecorded) await tx.insert(billingPayments).values({
      invoiceId: fresh.id, tenantId: fresh.tenantId, provider: args.provider,
      providerPaymentId: args.providerPaymentId ?? null,
      providerOrderId: args.providerOrderId ?? fresh.razorpayOrderId ?? null,
      amountPaise: args.amountPaise, status: "captured", method: args.method ?? null,
      recordedByUserId: args.recordedByUserId ?? null,
      raw: args.raw ?? null,
    });
    const [paid] = await tx.update(billingInvoices)
      .set({ status: "paid", paidAt: now, updatedAt: now })
      .where(eq(billingInvoices.id, fresh.id)).returning();
    const periodStart = fresh.periodStart ?? now;
    const periodEnd = fresh.periodEnd ?? addMonths(periodStart, fresh.billingCycle === "yearly" ? 12 : 1);
    await tx.insert(subscriptions).values({
      tenantId: fresh.tenantId, planCode: fresh.planCode, status: "active",
      billingCycle: fresh.billingCycle, currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd, graceEndsAt: addDays(periodEnd, GRACE_DAYS),
      cancelAtPeriodEnd: false, cancelledAt: null, suspendedAt: null, suspendedReason: null,
    }).onConflictDoUpdate({
      target: subscriptions.tenantId,
      set: {
        planCode: fresh.planCode, status: "active", billingCycle: fresh.billingCycle,
        currentPeriodStart: periodStart, currentPeriodEnd: periodEnd,
        graceEndsAt: addDays(periodEnd, GRACE_DAYS),
        cancelAtPeriodEnd: false, cancelledAt: null, suspendedAt: null,
        suspendedReason: null, updatedAt: now,
      },
    });
    // Paying also lifts a tenant-level suspension caused by non-payment;
    // platform suspension for other reasons uses tenant status + reason and
    // is NOT auto-lifted unless the reason mentions payment/subscription.
    const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, fresh.tenantId)).limit(1);
    if (tenant?.status === "suspended" &&
        /pay|subscription|expir|overdue/i.test(tenant.suspendedReason || "")) {
      await tx.update(tenants)
        .set({ status: "active", suspendedReason: null, updatedAt: now })
        .where(eq(tenants.id, fresh.tenantId));
    }
    await writeAudit({
      tenantId: fresh.tenantId, actorUserId: args.recordedByUserId ?? null,
      actorRole: args.actorRole,
      action: args.provider === "manual" ? "billing.manual_activation" : "billing.payment_captured",
      entityType: "billing_invoice", entityId: fresh.id,
      metadata: { planCode: fresh.planCode, amountPaise: args.amountPaise, provider: args.provider },
      ip: args.ip,
    }, tx);
    return { invoice: paid, alreadyPaid: false };
  });
  invalidateEntitlements(invoice.tenantId);
  return result;
}

export async function verifyCheckout(args: {
  tenantId: number; orderId: string; paymentId: string; signature: string;
  actorUserId?: number; ip?: string;
}) {
  const cfg = razorpayConfig();
  if (!cfg) throw new HttpError(501, "Online payments are not configured yet.");
  const [invoice] = await db.select().from(billingInvoices)
    .where(and(eq(billingInvoices.razorpayOrderId, args.orderId), eq(billingInvoices.tenantId, args.tenantId)))
    .limit(1);
  if (!invoice) throw new HttpError(404, "Invoice for this order not found");
  if (!verifyCheckoutSignature(args.orderId, args.paymentId, args.signature, cfg.keySecret)) {
    await writeAudit({
      tenantId: args.tenantId, actorUserId: args.actorUserId, action: "billing.verify_bad_signature",
      entityType: "billing_invoice", entityId: invoice.id, ip: args.ip,
    });
    throw new HttpError(400, "Invalid payment signature");
  }
  const result = await activateFromPayment({
    invoice, provider: "razorpay", providerPaymentId: args.paymentId,
    providerOrderId: args.orderId, amountPaise: invoice.totalPaise,
    recordedByUserId: args.actorUserId ?? null, ip: args.ip,
  });
  return { success: true, alreadyPaid: result.alreadyPaid, invoiceNumber: invoice.invoiceNumber };
}

/** Manual activation by platform admin: paid invoice + manual payment +
 *  subscription activation through the same path as Razorpay. */
export async function manualActivate(args: {
  tenantId: number; planCode: string; months?: number; cycle?: BillingCycle;
  amountPaise?: number; note?: string; recordedByUserId: number; ip?: string;
  idempotencyKey?: string | null;
}) {
  const idemKey = cleanIdempotencyKey(args.idempotencyKey);
  // Retry/double-tap with the same key: paid returns as-is (no re-extension),
  // void/failed rejects, and a still-pending invoice (earlier attempt died
  // between insert and activation) resumes activation instead of being
  // handed back unactivated.
  const resumeExisting = async (invoice: BillingInvoice) => {
    if (invoice.status === "paid") return invoice;
    assertInvoiceActivatable(invoice);
    const months = Math.min(Math.max(Math.floor(args.months ?? (args.cycle === "yearly" ? 12 : 1)), 1), 60);
    const result = await activateFromPayment({
      invoice, provider: "manual", amountPaise: invoice.totalPaise, method: "manual",
      recordedByUserId: args.recordedByUserId, actorRole: "platform_admin",
      raw: { note: (args.note || "").slice(0, 500), months }, ip: args.ip,
    });
    return result.invoice;
  };
  const existing = await invoiceByIdempotencyKey(idemKey, args.tenantId);
  if (existing) return resumeExisting(existing);
  const plan = await getPlan(args.planCode);
  if (!plan) throw new HttpError(400, "Unknown plan");
  const cycle: BillingCycle = args.cycle === "yearly" ? "yearly" : "monthly";
  const months = Math.min(Math.max(Math.floor(args.months ?? (cycle === "yearly" ? 12 : 1)), 1), 60);
  const ent = await getEntitlements(args.tenantId);
  if (!ent) throw new HttpError(404, "Tenant not found");
  const { periodStart, periodEnd } = nextPeriod(ent.subscription, cycle, new Date(), months);
  const amountPaise = args.amountPaise != null
    ? Math.max(0, Math.floor(args.amountPaise))
    : Math.round((cycle === "yearly" ? plan.priceYearlyPaise / 12 : plan.priceMonthlyPaise) * months);
  const [invoice] = await db.insert(billingInvoices).values({
    tenantId: args.tenantId, invoiceNumber: newInvoiceNumber(), planCode: plan.code,
    billingCycle: cycle, amountPaise, taxPaise: 0, totalPaise: amountPaise,
    currency: "INR", status: "pending", periodStart, periodEnd, idempotencyKey: idemKey,
  }).returning().catch(async (e: any) => {
    // Concurrent double-submit raced past the check: unique index wins,
    // return the invoice the other request created.
    const raced = await invoiceByIdempotencyKey(idemKey, args.tenantId).catch(() => null);
    if (raced) return [raced];
    throw e;
  });
  if (invoice.status !== "pending") return resumeExisting(invoice);
  const result = await activateFromPayment({
    invoice, provider: "manual", amountPaise, method: "manual",
    recordedByUserId: args.recordedByUserId, actorRole: "platform_admin",
    raw: { note: (args.note || "").slice(0, 500), months }, ip: args.ip,
  });
  return result.invoice;
}

/** Razorpay webhook. Signature verified over the RAW body by the caller. */
export async function handleWebhookEvent(event: any, ip?: string): Promise<{ handled: boolean }> {
  const type = String(event?.event || "");
  const payment = event?.payload?.payment?.entity;
  const order = event?.payload?.order?.entity;
  const orderId = payment?.order_id || order?.id || null;
  if (!orderId || !["payment.captured", "order.paid", "payment.failed"].includes(type)) {
    return { handled: false }; // unknown/irrelevant valid events: 200
  }
  const [invoice] = await db.select().from(billingInvoices)
    .where(eq(billingInvoices.razorpayOrderId, orderId)).limit(1);
  if (!invoice) return { handled: false };
  if (type === "payment.failed") {
    // A late failure notice must not touch a paid/void/failed invoice.
    if (invoice.status !== "pending") return { handled: true };
    if (payment?.id) {
      const [existing] = await db.select().from(billingPayments)
        .where(eq(billingPayments.providerPaymentId, payment.id)).limit(1);
      if (!existing) {
        await db.insert(billingPayments).values({
          invoiceId: invoice.id, tenantId: invoice.tenantId, provider: "razorpay",
          providerPaymentId: payment.id, providerOrderId: orderId,
          amountPaise: Number(payment.amount) || invoice.totalPaise,
          status: "failed", method: payment.method || null,
          raw: { event: type, errorCode: payment.error_code || null },
        }).catch(() => undefined);
      }
    }
    await writeAudit({
      tenantId: invoice.tenantId, actorRole: "razorpay_webhook", action: "billing.payment_failed",
      entityType: "billing_invoice", entityId: invoice.id, ip,
    });
    return { handled: true };
  }
  // payment.captured / order.paid
  const amountPaise = Number(payment?.amount ?? order?.amount_paid ?? invoice.totalPaise);
  try {
    await activateFromPayment({
      invoice, provider: "razorpay",
      providerPaymentId: payment?.id || null, providerOrderId: orderId,
      amountPaise, method: payment?.method || null, actorRole: "razorpay_webhook",
      raw: { event: type }, ip,
    });
  } catch (e) {
    // Paid into a void/failed invoice: reject activation, audit for manual
    // refund/fresh invoice, and ack so the gateway stops retrying.
    if (e instanceof HttpError && e.status === 409 &&
        (isTerminalInvoiceStatus(invoice.status) || /cannot be activated/.test(e.message))) {
      await writeAudit({
        tenantId: invoice.tenantId, actorRole: "razorpay_webhook",
        action: "billing.activation_rejected_terminal_invoice",
        entityType: "billing_invoice", entityId: invoice.id,
        metadata: { invoiceStatus: invoice.status, amountPaise, event: type }, ip,
      });
      return { handled: true };
    }
    throw e;
  }
  return { handled: true };
}

export async function listInvoices(tenantId: number, limit = 24) {
  return db.select().from(billingInvoices)
    .where(eq(billingInvoices.tenantId, tenantId))
    .orderBy(desc(billingInvoices.createdAt)).limit(limit);
}
export const serializeInvoice = (i: BillingInvoice) => ({
  id: i.id, invoiceNumber: i.invoiceNumber, planCode: i.planCode,
  billingCycle: i.billingCycle, amountPaise: i.amountPaise, taxPaise: i.taxPaise,
  totalPaise: i.totalPaise, currency: i.currency, status: i.status,
  periodStart: i.periodStart, periodEnd: i.periodEnd,
  razorpayOrderId: i.razorpayOrderId, dueAt: i.dueAt, paidAt: i.paidAt,
  // Manual invoices are recorded by platform admin, not gateway-verified.
  paymentSource: i.razorpayOrderId ? "razorpay" : "manual",
  createdAt: i.createdAt,
});
