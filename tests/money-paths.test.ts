import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Money-path fixes (DB paths need Postgres, so these pin the wiring):
// 1. PUT /api/sales/:id whitelist + same-shop refs (route AND storage).
// 2. POS cash sale records a full cash collection (idempotent retry).
// 3. Supplier-bill edit merges every same-day bill loaded into the form.
// 4. Dashboard supplier payable = per-supplier max(opening+bills-paid,0).
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const routes = read("../server/routes.ts");
const storage = read("../server/storage.ts");
const pos = read("../client/src/components/pos-section.tsx");
const supplierBill = read("../client/src/pages/supplier-bill-page.tsx");

test("sale update: whitelist only, no body spread, same-shop refs", () => {
  const put = routes.slice(routes.indexOf('app.put("/api/sales/:id"'));
  const block = put.slice(0, put.indexOf('app.delete("/api/sales/:id"'));
  assert.ok(!block.includes("...restBody"), "req.body must not be spread into updates");
  assert.ok(!block.includes("updates.total"), "total is recomputed, never accepted");
  for (const f of ["customerId", "partyId", "productId", "voucherId"])
    assert.ok(block.includes(f), f);
  assert.match(block, /row\.shopId === existing\.shopId/);
  assert.match(block, /Invalid voucher for this sale/);
  // storage defence in depth
  const upd = storage.slice(storage.indexOf("async updateSale"));
  const updBlock = upd.slice(0, upd.indexOf("async deleteSale"));
  assert.match(updBlock, /const allowed = \["customerId", "partyId", "productId", "voucherId"/);
  assert.match(updBlock, /eq\(table\.shopId, existing\.shopId\)/);
  assert.ok(!updBlock.includes("stripShopMove(updates)"));
});

test("POS cash sale posts an idempotent full-total cash collection", () => {
  assert.match(pos, /if \(isCashSale\) \{/);
  assert.match(pos, /fetch\("\/api\/collections"/);
  assert.match(pos, /"Idempotency-Key": `\$\{attemptKey\}-collection`/);
  assert.match(pos, /paymentType: "cash"/);
  assert.match(pos, /notes: `Cash sale \$\{billNo\}`/);
  // choosing a named customer afterwards leaves cash mode (no auto-collect)
  const cust = pos.slice(pos.indexOf("const handleCustomerSelect"));
  assert.match(cust.slice(0, 300), /setIsCashSale\(false\)/);
});

test("supplier-bill edit merges same-day bills, allocations repointed", () => {
  assert.match(supplierBill, /editingBillNumbers:/);
  assert.match(routes, /editingBillNumbers: Array\.isArray\(req\.body\.editingBillNumbers\)/);
  assert.match(storage, /editingBillNumbers\?: string\[\]/);
  assert.match(storage, /inArray\(purchases\.billNumber, mergeNumbers\)/);
  // only same-day lines are retired; other days of a listed number survive
  assert.match(storage, /istDayKey\(r\.purchaseDate\) === input\.editingBillDate/);
  // allocations summed per payment onto surviving bill + new billKey date
  assert.match(storage, /byPayment\.set\(a\.paymentId/);
  assert.match(storage, /billKey: `\$\{partyId\}\|\$\{billNumber\}\|\$\{input\.billDate\}`/);
  assert.match(storage, /mergedBillNumbers,/);
});

test("dashboard supplier payable: opening included, per-supplier floor", () => {
  const dash = storage.slice(storage.indexOf("async getDashboardSummary"));
  const block = dash.slice(0, dash.indexOf("// ---- Sales"));
  assert.match(block, /coalesce\(p\.opening_balance,0\)/);
  assert.match(block, /pu\.party_id = p\.id/);
  assert.match(block, /sp\.party_id = p\.id/);
  assert.match(block, /sum\(greatest\(bal,0\)\)/);
  // old global netting is gone
  assert.ok(!block.includes("greatest(\n          (select coalesce(sum(net_amount)"));
  // arithmetic the SQL encodes: A owes opening 5000 + bills 10000 - paid
  // 3000 = 12000; B advance opening -2000 + bills 1000 - paid 4000 = -5000
  // -> floored at 0, never hiding A's payable. Total 12000 (global netting
  // would have shown 7000, and without opening only 4000).
  const perSupplier = [
    { opening: 5000, bills: 10000, paid: 3000 },
    { opening: -2000, bills: 1000, paid: 4000 },
  ].reduce((s, x) => s + Math.max(x.opening + x.bills - x.paid, 0), 0);
  assert.equal(perSupplier, 12000);
  // Regression: raw sql params must be ISO strings, never JS Date objects
  // (postgres.js throws ERR_INVALID_ARG_TYPE, summary 500s, dashboard ₹0).
  assert.match(block, /const dayStart = dayStartD\.toISOString\(\)/);
  assert.match(block, /const monthStart = istStart\(monthKey\)\.toISOString\(\)/);
  assert.ok(!/const dayStart = istStart\(todayKey\), dayEnd = new Date/.test(block));
  // Customer outstanding includes opening balances (RA ₹30,10,042.57).
  assert.match(block, /customer_opening_balances o on o\.customer_id = c\.id/);
});
