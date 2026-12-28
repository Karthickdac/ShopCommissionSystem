import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
process.env.SESSION_SECRET ||= "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY ||= "test-encryption-key-0123456789";
process.env.DATABASE_URL ||= "postgres://u:p@localhost:5432/test";
const { buildUpiUri, isValidUpiId, isValidUtr, paymentReference, allocateCollections, capAtBalance, fingerprintAmountPaise, linkStatusFor } =
  await import("../shared/payment-links");
const { verifyRazorpayWebhook } = await import("../server/payment-links");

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
