import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.SESSION_SECRET ||= "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY ||= "test-encryption-key-0123456789";
process.env.DATABASE_URL ||= "postgres://u:p@localhost:5432/test";
const { buildUpiUri, isValidUpiId, isValidUtr, paymentReference, allocateCollections, capAtBalance, fingerprintAmountPaise, linkStatusFor } =
  await import("../shared/payment-links");
const { verifyRazorpayWebhook, refundLedgerIncrementPaise, isQuarantinedPayment, publicBaseUrl,
  QUARANTINE_NOTE, TERMINAL_PAYMENT_STATUSES, SETTLEABLE_PAYMENT_STATUSES } =
  await import("../server/payment-links");

test("free UPI link: reference, partial amount optional", () => {
  assert.equal(paymentReference(1, 42), "SB-1-C42");
  const uri = buildUpiUri({ upiId: "yazn@okhdfcbank", payeeName: "YAZN Fisheries", reference: "SB-1-C42" });
  assert.match(uri, /^upi:\/\/pay\?/);
  assert.match(uri, /pa=yazn%40okhdfcbank/);
  assert.match(uri, /tr=SB-1-C42/);
  assert.doesNotMatch(uri, /am=/); // customer chooses part amount
  assert.match(buildUpiUri({ upiId: "a@okaxis", payeeName: "A", reference: "SB-1-C1", amountPaise: 50000 }), /am=500\.00/);
  assert.equal(isValidUpiId("shop@okhdfcbank"), true);
  assert.equal(isValidUpiId("not-upi"), false);
  assert.equal(isValidUtr("123456789012"), true);
  assert.equal(isValidUtr("12345"), false);
});

test("part payments twice clear oldest bills FIFO, Paid/Partial", () => {
  const bills = [
    { billNo: "BILL-2", date: "2026-12-27", totalPaise: 100000 },
    { billNo: "BILL-1", date: "2026-12-26", totalPaise: 120000 },
  ];
  // opening ₹500, pay ₹1,000 then ₹1,700 -> all clear
  const first = allocateCollections(50000, bills, [100000]);
  assert.equal(first.openingPaidPaise, 50000);
  assert.equal(first.bills[0].status, "Partial"); // BILL-1 paid 500 of 1200
  assert.equal(first.bills[0].balancePaise, 70000);
  assert.equal(first.remainingPaise, 170000);
  const done = allocateCollections(50000, bills, [100000, 170000]);
  assert.deepEqual(done.bills.map((b) => b.status), ["Paid", "Paid"]);
  assert.equal(done.remainingPaise, 0);
});

test("overpay cap, fingerprint, link status", () => {
  assert.deepEqual(capAtBalance(150000, 100000), { collectPaise: 100000, excessPaise: 50000 });
  const fp = fingerprintAmountPaise(100000, 42);
  assert.ok(fp && fp < 100000 && fp % 100 !== 0);
  assert.equal(linkStatusFor(0, 1000, "active"), "active");
  assert.equal(linkStatusFor(400, 1000, "active"), "partial");
  assert.equal(linkStatusFor(1000, 1000, "partial"), "paid");
  assert.equal(linkStatusFor(1000, 1000, "cancelled"), "cancelled");
});

test("razorpay webhook signature verified, tamper rejected", () => {
  const body = JSON.stringify({ event: "payment.captured" });
  const sig = createHmac("sha256", "whsec").update(body).digest("hex");
  assert.equal(verifyRazorpayWebhook(body, sig, "whsec"), true);
  assert.equal(verifyRazorpayWebhook(body + "x", sig, "whsec"), false);
  assert.equal(verifyRazorpayWebhook(body, sig, ""), false);
});

test("negative opening (advance) pays bills first", () => {
  const r = allocateCollections(-50000, [{ billNo: "B1", date: "2026-12-01", totalPaise: 100000 }], []);
  assert.equal(r.bills[0].paidPaise, 50000);
  assert.equal(r.bills[0].status, "Partial");
  assert.equal(r.remainingPaise, 50000);
});

test("cumulative partial refunds never reverse more than collected", () => {
  // ₹1,000 payment, fully collected. Two ₹600 refunds: second caps at ₹400.
  const first = refundLedgerIncrementPaise({
    amountPaise: 100000, excessPaise: 0, alreadyRefundedPaise: 0, refundPaise: 60000 });
  assert.deepEqual(first, { acceptedRefundPaise: 60000, ledgerReversalPaise: 60000,
    cumulativeRefundedPaise: 60000, fullyRefunded: false });
  const second = refundLedgerIncrementPaise({
    amountPaise: 100000, excessPaise: 0,
    alreadyRefundedPaise: first.cumulativeRefundedPaise, refundPaise: 60000 });
  assert.deepEqual(second, { acceptedRefundPaise: 40000, ledgerReversalPaise: 40000,
    cumulativeRefundedPaise: 100000, fullyRefunded: true });
  // A third refund (duplicate/over-refund) reverses nothing more.
  const third = refundLedgerIncrementPaise({
    amountPaise: 100000, excessPaise: 0,
    alreadyRefundedPaise: second.cumulativeRefundedPaise, refundPaise: 10000 });
  assert.equal(third.acceptedRefundPaise, 0);
  assert.equal(third.ledgerReversalPaise, 0);
});

test("refund of never-collected excess does not touch the ledger", () => {
  // Paid ₹1,500 against ₹1,000 balance: ₹500 excess was never collected.
  const excessOnly = refundLedgerIncrementPaise({
    amountPaise: 150000, excessPaise: 50000, alreadyRefundedPaise: 0, refundPaise: 50000 });
  assert.equal(excessOnly.ledgerReversalPaise, 0);
  assert.equal(excessOnly.fullyRefunded, false);
  const rest = refundLedgerIncrementPaise({
    amountPaise: 150000, excessPaise: 50000,
    alreadyRefundedPaise: excessOnly.cumulativeRefundedPaise, refundPaise: 100000 });
  assert.equal(rest.ledgerReversalPaise, 100000);
  assert.equal(rest.fullyRefunded, true);
  // Invalid/missing refund amounts never default to a full refund.
  for (const bad of [0, -500, Number.NaN]) {
    const r = refundLedgerIncrementPaise({
      amountPaise: 100000, excessPaise: 0, alreadyRefundedPaise: 0, refundPaise: bad });
    assert.equal(r.acceptedRefundPaise, 0);
    assert.equal(r.ledgerReversalPaise, 0);
  }
});

test("terminal/quarantine guards + only refund.processed reverses", () => {
  assert.deepEqual(TERMINAL_PAYMENT_STATUSES, ["rejected", "refunded", "failed"]);
  assert.ok(!SETTLEABLE_PAYMENT_STATUSES.includes("refunded" as never));
  assert.equal(isQuarantinedPayment({ note: QUARANTINE_NOTE }), true);
  assert.equal(isQuarantinedPayment({ note: null }), false);
  const src = readFileSync(new URL("../server/payment-links.ts", import.meta.url), "utf8");
  // Settlement + refund run in locked transactions (payment/link/customer).
  assert.match(src, /db\.transaction\(async \(tx: any\) => \{\s+const \[payment\] = await tx\.select\(\)\.from\(paymentLinkPayments\)/);
  assert.ok((src.match(/\.for\("update"\)/g) || []).length >= 5);
  // Cancelled-link capture is quarantined, and settle refuses it.
  assert.match(src, /link\.status === "cancelled" \|\| isQuarantinedPayment\(payment\)/);
  assert.match(src, /note: cancelled \? QUARANTINE_NOTE : null/);
  assert.match(src, /quarantined: true/);
  // Only refund.processed reaches the ledger; created/failed are ignored.
  assert.match(src, /if \(event !== "refund\.processed"\)\s+return res\.json\(\{ ok: true, ignored: event \}\)/);
  assert.doesNotMatch(src, /Number\(refund\.amount\) \|\| collectedPaise/);
  // Paid/expired links cannot be cancelled.
  assert.match(src, /A \$\{fresh\.status\} payment link cannot be cancelled/);
});

test("pay URL is sandhaibook.com, never vercel.app", () => {
  const saved = process.env.PUBLIC_BASE_URL;
  try {
    delete process.env.PUBLIC_BASE_URL;
    assert.equal(publicBaseUrl(), "https://sandhaibook.com");
    const vercelReq: any = { protocol: "https", get: () => "shop-commission-system.vercel.app" };
    assert.equal(publicBaseUrl(vercelReq), "https://sandhaibook.com");
    process.env.PUBLIC_BASE_URL = "https://sandhaipro.vercel.app";
    assert.equal(publicBaseUrl(), "https://sandhaibook.com");
    process.env.PUBLIC_BASE_URL = "https://sandhaibook.com/";
    assert.equal(publicBaseUrl(), "https://sandhaibook.com");
    delete process.env.PUBLIC_BASE_URL;
    const localReq: any = { protocol: "http", get: () => "localhost:5000" };
    assert.equal(publicBaseUrl(localReq), "http://localhost:5000");
  } finally {
    if (saved === undefined) delete process.env.PUBLIC_BASE_URL;
    else process.env.PUBLIC_BASE_URL = saved;
  }
});
