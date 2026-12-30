// Platform transaction reset: route contract — platform-only, exact shop
// name confirmation, transactional, masters/opening balances untouched,
// bill counters reset, audited. Live reset is verified against RA Fisheries.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../server/saas-routes.ts", import.meta.url), "utf8");
const start = src.indexOf("/reset-transactions");
const block = src.slice(start, src.indexOf("/api/platform/audit", start));

test("reset-transactions is platform-only with exact-name confirmation", () => {
  assert.ok(start > 0, "route exists");
  assert.ok(block.includes("requirePlatform(req, res)"));
  assert.ok(block.includes("confirm !== tenant.name"));
  assert.ok(block.includes("db.transaction"));
  assert.ok(block.includes("platform.transactions_reset"));
});

test("reset deletes transactions, keeps masters and opening balances", () => {
  for (const t of ["sales", "collections", "purchases", "purchaseVouchers",
    "supplierPayments", "expenses", "stockMovements", "stockTransfers",
    "paymentLinks", "labourMuster", "loadTrips"]) {
    assert.ok(block.includes(`"${t}"`), `deletes ${t}`);
  }
  // Never delete master/opening tables in the reset block.
  for (const keep of ["customers", "customerOpeningBalances", "parties",
    "products", "places", "users", "whatsappMessageLog", "auditLog"]) {
    assert.ok(!block.includes(`tx.delete(${keep})`), `keeps ${keep}`);
  }
  assert.ok(block.includes("currentNumber: 0"), "bill counters reset");
  assert.ok(block.includes("inArray(table.shopId, shopIds)"), "branch-scoped");
});
