import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

process.env.SESSION_SECRET ||= "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY ||= "test-encryption-key-0123456789";
process.env.DATABASE_URL ||= "postgres://u:p@localhost:5432/test";
const { assertInvoiceActivatable, isTerminalInvoiceStatus } =
  await import("../server/billing");

// Duplicate platform billing guard: manual activation / record-payment /
// checkout must be idempotent, and wrongly generated invoices voidable.
// DB paths need Postgres, so this pins the wiring + key validation logic
// mirrored from server/billing.ts cleanIdempotencyKey.
const cleanIdempotencyKey = (v: unknown): string | null => {
  const k = typeof v === "string" ? v.trim() : "";
  return k.length >= 8 && k.length <= 128 ? k : null;
};

test("idempotency key validation", () => {
  assert.equal(cleanIdempotencyKey(undefined), null);
  assert.equal(cleanIdempotencyKey("short"), null);
  assert.equal(cleanIdempotencyKey("  abcdefgh  "), "abcdefgh");
  assert.equal(cleanIdempotencyKey("x".repeat(129)), null);
  assert.ok(cleanIdempotencyKey("550e8400-e29b-41d4-a716-446655440000"));
});

test("every invoice insert path carries the idempotency key", () => {
  const billing = readFileSync(new URL("../server/billing.ts", import.meta.url), "utf8");
  const routes = readFileSync(new URL("../server/saas-routes.ts", import.meta.url), "utf8");
  // checkout + manualActivate inserts
  assert.equal((billing.match(/idempotencyKey: idemKey/g) || []).length, 2);
  // manualActivate resumes/rejects an existing-key invoice; record-only
  // early-returns on existing key
  assert.match(billing, /if \(existing\) return resumeExisting\(existing\)/);
  assert.match(routes, /duplicate: true/);
  // record-only insert carries key
  assert.match(routes, /paidAt: now, idempotencyKey: idemKey/);
  // all three platform entry points pass the client key through
  assert.ok((routes.match(/idempotencyKey: (req\.body|body)\?*\.idempotencyKey/g) || []).length >= 3);
});

test("void endpoint + migration guard exist", () => {
  const routes = readFileSync(new URL("../server/saas-routes.ts", import.meta.url), "utf8");
  assert.match(routes, /\/api\/platform\/billing\/invoices\/:id\/void/);
  assert.match(routes, /platform\.invoice_voided/);
  const mig = readFileSync(
    new URL("../migrations/0019_billing_idempotency.sql", import.meta.url), "utf8");
  assert.match(mig, /CREATE UNIQUE INDEX IF NOT EXISTS billing_invoices_idempotency_key_idx/);
  const schema = readFileSync(new URL("../shared/schema.ts", import.meta.url), "utf8");
  assert.match(schema, /idempotencyKey: text\("idempotency_key"\)\.unique\(\)/);
});

test("manual invoices are labelled not gateway-verified", () => {
  const billing = readFileSync(new URL("../server/billing.ts", import.meta.url), "utf8");
  assert.match(billing, /paymentSource: i\.razorpayOrderId \? "razorpay" : "manual"/);
});


test("void/failed invoices are terminal and rejected for activation", () => {
  assert.equal(isTerminalInvoiceStatus("void"), true);
  assert.equal(isTerminalInvoiceStatus("failed"), true);
  assert.equal(isTerminalInvoiceStatus("pending"), false);
  assert.equal(isTerminalInvoiceStatus("paid"), false);
  for (const status of ["void", "failed"]) {
    assert.throws(
      () => assertInvoiceActivatable({ status, invoiceNumber: "INV-1" }),
      (e: any) => e.status === 409 && /cannot be activated/.test(e.message));
  }
  assert.doesNotThrow(() => assertInvoiceActivatable({ status: "pending" }));
  const billing = readFileSync(new URL("../server/billing.ts", import.meta.url), "utf8");
  // Guard runs on the caller's invoice AND on the locked fresh row, so a
  // void landing mid-flight still wins; checkout retry + manual resume too.
  assert.ok((billing.match(/assertInvoiceActivatable\(/g) || []).length >= 4);
  assert.match(billing, /Re-check under the row lock/);
  // Captured webhook into a void/failed invoice: audited + acked, no activation.
  assert.match(billing, /billing\.activation_rejected_terminal_invoice/);
  // A failed payment row no longer blocks a later capture of the same id,
  // and a refunded payment can never activate.
  assert.match(billing, /existingPayment\.status === "failed"/);
  assert.match(billing, /status: "captured", amountPaise: args\.amountPaise/);
  assert.match(billing, /existingPayment\.status === "refunded"/);
  assert.doesNotMatch(billing, /if \(existingPayment\) return \{ invoice: fresh, alreadyPaid: true \}/);
  // Checkout failure/link writes never overwrite a void.
  assert.ok((billing.match(/eq\(billingInvoices\.status, "pending"\)/g) || []).length >= 2);
});
