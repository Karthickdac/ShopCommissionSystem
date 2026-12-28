import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allocatePaymentAmount, billKeyFor, billStatus, groupPurchaseBills,
  planAllocations, summarizePurchaseBills,
  type PurchaseLineLike, type SupplierPaymentLike,
} from "../server/supplier-allocation";

let lineId = 0;
const line = (over: Partial<PurchaseLineLike> = {}): PurchaseLineLike => ({
  id: ++lineId, shopId: 1, partyId: 3, billNumber: "SB-0001",
  purchaseDate: "2026-12-20T00:00:00.000Z", createdAt: "2026-12-20T10:00:00.000Z",
  total: "1000", commission: "100", commissionPercent: "10",
  marketFee: "30", transport: "25", iceCharges: "20", boxCharges: "10",
  netAmount: "815", ...over,
});
const pay = (over: Partial<SupplierPaymentLike> = {}): SupplierPaymentLike => ({
  id: 1, shopId: 1, partyId: 3, amount: "315",
  paymentDate: "2026-12-21T00:00:00.000Z", paymentMethod: "bank",
  createdAt: "2026-12-21T10:00:00.000Z", ...over,
});

test("grouping: two lines of SB-0002 net 540 + 1440 = 1980", () => {
  const bills = groupPurchaseBills([
    line({ billNumber: "SB-0002", purchaseDate: "2026-12-26T00:00:00Z", total: "600", commission: "60", marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0", netAmount: "540" }),
    line({ billNumber: "SB-0002", purchaseDate: "2026-12-26T00:00:00Z", total: "1600", commission: "160", marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0", netAmount: "1440" }),
    line({ billNumber: null, netAmount: "999" }), // unnumbered rows group as NB-<date> bills
  ]);
  assert.equal(bills.length, 2);
  const sb = bills.find((b) => b.billNumber === "SB-0002")!;
  assert.equal(sb.netAmount, 1980);
  assert.equal(sb.gross, 2200);
  assert.equal(sb.billKey, billKeyFor(3, "SB-0002", "2026-12-26"));
  assert.equal(bills.reduce((sum, b) => sum + b.netAmount, 0), 2979);
});

test("FIFO partial: net 815, pay 315 -> paid 315, balance 500, partial", () => {
  const bills = groupPurchaseBills([line()]);
  const plan = planAllocations({ bills, payments: [pay()], existing: [] });
  const [bill] = summarizePurchaseBills(bills, [pay()], plan.allocations);
  assert.equal(bill.paidAmount, 315);
  assert.equal(bill.balancePayable, 500);
  assert.equal(bill.status, "partial");
  assert.equal(plan.advanceByPaymentId.get(1), 0);
});

test("second payment 500 settles the bill: paid 815, balance 0", () => {
  const bills = groupPurchaseBills([line()]);
  const payments = [pay(), pay({ id: 2, amount: "500", paymentDate: "2026-12-22T00:00:00Z" })];
  const plan = planAllocations({ bills, payments, existing: [] });
  const [bill] = summarizePurchaseBills(bills, payments, plan.allocations);
  assert.equal(bill.paidAmount, 815);
  assert.equal(bill.balancePayable, 0);
  assert.equal(bill.status, "paid");
  assert.equal(bill.payments.length, 2);
});

test("overpayment becomes advance, bill never over-allocated", () => {
  const bills = groupPurchaseBills([line()]);
  const plan = planAllocations({ bills, payments: [pay({ amount: "1000" })], existing: [] });
  assert.equal(plan.allocations.length, 1);
  assert.equal(plan.allocations[0].amount, 815);
  assert.equal(plan.advanceByPaymentId.get(1), 185);
});

test("multi-bill FIFO: oldest bill settled first, remainder to next", () => {
  const bills = groupPurchaseBills([
    line({ billNumber: "SB-0002", purchaseDate: "2026-12-25T00:00:00Z", netAmount: "400" }),
    line({ billNumber: "SB-0001", purchaseDate: "2026-12-20T00:00:00Z", netAmount: "815" }),
  ]);
  const plan = planAllocations({ bills, payments: [pay({ amount: "1000" })], existing: [] });
  assert.deepEqual(plan.allocations.map((a) => [a.billNumber, a.amount]),
    [["SB-0001", 815], ["SB-0002", 185]]);
});

test("live case: existing unallocated 980 (paid before bill) vs SB-0002 net 1980 -> partial, balance 1000", () => {
  const bills = groupPurchaseBills([
    line({ billNumber: "SB-0002", purchaseDate: "2026-12-26T00:00:00Z", createdAt: "2026-12-26T19:04:00Z", total: "600", commission: "60", marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0", netAmount: "540" }),
    line({ billNumber: "SB-0002", purchaseDate: "2026-12-26T00:00:00Z", createdAt: "2026-12-26T19:04:00Z", total: "1600", commission: "160", marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0", netAmount: "1440" }),
  ]);
  // Payment recorded 19:02Z, before the purchase rows (19:04Z): an advance.
  const payment = pay({ amount: "980", paymentDate: "2026-12-26T00:00:00Z", createdAt: "2026-12-26T19:02:00Z" });
  const plan = planAllocations({ bills, payments: [payment], existing: [] });
  const [bill] = summarizePurchaseBills(bills, [payment], plan.allocations);
  assert.equal(bill.paidAmount, 980);
  assert.equal(bill.balancePayable, 1000);
  assert.equal(bill.status, "partial");
  assert.equal(bill.payments[0].paymentMethod, "bank");
});

test("plan is idempotent and preserves explicit allocation to a newer bill", () => {
  const bills = groupPurchaseBills([
    line({ billNumber: "SB-0001", netAmount: "815" }),
    line({ billNumber: "SB-0002", purchaseDate: "2026-12-25T00:00:00Z", netAmount: "400" }),
  ]);
  const explicit = [{
    paymentId: 1, partyId: 3, billKey: billKeyFor(3, "SB-0002", "2026-12-25"), amount: 400,
  }];
  const once = planAllocations({ bills, payments: [pay({ amount: "400" })], existing: explicit });
  assert.deepEqual(once.allocations.map((a) => [a.billNumber, a.amount]), [["SB-0002", 400]]);
  const twice = planAllocations({ bills, payments: [pay({ amount: "400" })], existing: once.allocations });
  assert.deepEqual(twice.allocations, once.allocations);
});

test("orphaned / excess allocations are trimmed and re-applied FIFO", () => {
  const bills = groupPurchaseBills([line({ netAmount: "815" })]);
  const existing = [
    { paymentId: 1, partyId: 3, billKey: billKeyFor(3, "SB-9999", "2026-12-01"), amount: 300 },
    { paymentId: 1, partyId: 3, billKey: billKeyFor(3, "SB-0001", "2026-12-20"), amount: 900 },
  ];
  const plan = planAllocations({ bills, payments: [pay({ amount: "900" })], existing });
  assert.deepEqual(plan.allocations.map((a) => [a.billNumber, a.amount]), [["SB-0001", 815]]);
  assert.equal(plan.advanceByPaymentId.get(1), 85);
});

test("explicit allocation at payment time: chosen bill first, excess FIFO, unknown bill rejected", () => {
  const bills = groupPurchaseBills([
    line({ billNumber: "SB-0001", netAmount: "815" }),
    line({ billNumber: "SB-0002", purchaseDate: "2026-12-25T00:00:00Z", netAmount: "400" }),
  ]);
  const r = allocatePaymentAmount({
    bills, paidByBillKey: new Map(), amount: 500,
    explicit: [{ billNumber: "SB-0002" }],
  });
  assert.deepEqual(r.allocations.map((a) => [a.bill.billNumber, a.amount]),
    [["SB-0001", 100], ["SB-0002", 400]]);
  assert.equal(r.advance, 0);
  assert.throws(() => allocatePaymentAmount({
    bills, paidByBillKey: new Map(), amount: 10, explicit: [{ billNumber: "SB-4242" }],
  }), /not found/);
  assert.throws(() => allocatePaymentAmount({
    bills, paidByBillKey: new Map(), amount: 10,
    explicit: [{ billNumber: "SB-0001", amount: 20 }],
  }), /exceed/);
});

test("cross-party / cross-shop money never allocates", () => {
  const bills = groupPurchaseBills([line({ partyId: 9 }), line({ shopId: 2, billNumber: "SB-0007" })]);
  const plan = planAllocations({ bills, payments: [pay({ amount: "500" })], existing: [] });
  assert.equal(plan.allocations.length, 0);
  assert.equal(plan.advanceByPaymentId.get(1), 500);
});

test("status helper", () => {
  assert.equal(billStatus(815, 0), "unpaid");
  assert.equal(billStatus(815, 315), "partial");
  assert.equal(billStatus(815, 815), "paid");
  assert.equal(billStatus(0, 0), "paid");
});
