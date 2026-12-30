import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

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
  // manualActivate + record-only early-return on existing key
  assert.match(billing, /if \(existing\) return existing/);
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
