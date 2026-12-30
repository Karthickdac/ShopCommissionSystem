import test from "node:test";
import assert from "node:assert/strict";
import { istDayKey, buildStockEntries, summariseStock, unsoldRemaining } from "../shared/stock";

// parseListOpts lives in server/storage (DB import) — test the pure window
// math inline via the same IST bounds contract instead of importing storage.

test("istDayKey arithmetic matches IST calendar day", () => {
  assert.equal(istDayKey(new Date("2026-12-30T18:29:59Z")), "2026-12-30"); // 23:59:59 IST
  assert.equal(istDayKey(new Date("2026-12-30T18:30:00Z")), "2026-12-31"); // 00:00 IST next day
  assert.equal(istDayKey("2026-01-01T00:00:00.000Z"), "2026-01-01");
  assert.equal(istDayKey("not-a-date"), "not-a-date");
});

test("stock engine stays correct on larger synthetic history", () => {
  const sales: any[] = [], purchases: any[] = [];
  for (let i = 0; i < 20000; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + (i % 300)));
    sales.push({ id: i + 1, shopId: 1, billNo: `B-${i}`, customerId: 1, partyId: (i % 100) + 1,
      productId: (i % 20) + 1, quantity: "10", wastageQuantity: "0", unit: "kg", price: "200", saleDate: d });
    purchases.push({ id: i + 1, shopId: 1, partyId: (i % 100) + 1, productId: (i % 20) + 1,
      quantity: "12", wastageQuantity: "0", unit: "kg", price: "180", purchaseDate: d,
      billNumber: `SB-${i}`, lineType: i % 10 === 0 ? "stock" : "sold" });
  }
  const started = Date.now();
  const rows = summariseStock(buildStockEntries({ sales, purchases }));
  const remaining = unsoldRemaining(purchases, []);
  assert.ok(Date.now() - started < 5000, "stock engine must not be quadratic");
  assert.equal(rows.length, 20);
  // Per product: 1000 sales x10 out; purchases in <= 1000x12 (pool consumption)
  for (const r of rows) assert.equal(r.stockOut, 10000);
  assert.equal(remaining.size, 2000);
});
