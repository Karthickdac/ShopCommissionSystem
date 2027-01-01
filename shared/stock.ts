// Stock / Inventory engine (pure, shared server+tests).
//
// Commission-market model:
//  - Purchase voucher = supplier lot received (estimated qty) -> IN
//    (stockType "supplier_lot"), active or closed. Retained stock is
//    voucher qty minus sales per supplier+product, so closing the voucher
//    on billing must not erase the unsold remainder.
//  - Supplier bill / purchase row: sold/stock qty first consumes the
//    voucher pool for the same supplier+product (already counted IN);
//    only qty beyond the voucher is extra IN — no double count.
//  - Sale row (POS / Individual / Bulk all write sales) -> OUT, plus its
//    wastage quantity -> OUT as wastage.
//  - Manual movements (stock_movements): opening, wastage, shortage,
//    adjustment in/out, transfer in/out, return to supplier. Manual rows
//    carry stockType "own" (shop's own stock) or "supplier_lot".
// Stock is derived on read from these sources, so editing/deleting a sale
// or purchase automatically corrects stock — no sync drift, and existing
// shops are backfilled simply by reading their history.

export type StockType = "own" | "supplier_lot";
export type StockMovementKind =
  | "opening" | "voucher_in" | "purchase_in" | "sale_out" | "wastage"
  | "shortage" | "adjustment_in" | "adjustment_out"
  | "transfer_in" | "transfer_out" | "return_to_supplier";

export interface StockEntry {
  key: string;
  shopId: number;
  productId: number;
  partyId: number | null;
  stockType: StockType;
  kind: StockMovementKind;
  /** Signed quantity: + in, - out. */
  quantity: number;
  unit: string;
  rate: number;
  date: string; // ISO
  refNo: string;
  notes: string;
  manualId?: number;
}

const n = (v: unknown): number => {
  const x = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(x) ? x : 0;
};
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** IST calendar day key for Date objects (DB rows) and ISO strings alike.
 *  String(Date).slice(0,10) is "Wed Dec 30" — comparing that breaks the
 *  unsold-pool FIFO in production while ISO-string tests still pass. */
export const istDayKey = (d: unknown): string => {
  const date = d instanceof Date ? d : new Date(String(d ?? ""));
  if (isNaN(date.getTime())) return String(d ?? "").slice(0, 10);
  // IST is a fixed UTC+05:30 offset (no DST): arithmetic day key, no Intl
  // formatter construction per call (this runs inside sorts over history).
  return new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10);
};
const r2 = (v: number) => Math.round(v * 100) / 100;

export interface StockSourceRows {
  vouchers?: any[];
  purchases?: any[];
  sales?: any[];
  manual?: any[];
  /** Active retained-stock rotten/waste losses (reduce unsold pool). */
  losses?: any[];
  /** Party ids flagged as the shop's own-named supplier. */
  ownPartyIds?: Set<number> | number[];
  productUnit?: (productId: number) => string;
}

/**
 * Unsold pool per stock line: stock-line qty minus active transfers minus
 * qty later billed as sold for the same shop+supplier+product (FIFO).
 * Returns remaining qty keyed by stock purchase id.
 */
export function unsoldRemaining(purchases: any[], transfers: any[] = [], losses: any[] = []): Map<number, number> {
  // Decorate once: day/bill/key per row (istDayKey inside sort comparators
  // and lot loops made this quadratic on large histories).
  const rows = (purchases ?? []).map((p) => {
    const day = istDayKey(p.purchaseDate);
    return { p, day, key: `${p.shopId}|${p.partyId}|${p.productId}`,
      bill: `${p.shopId}|${p.partyId}|${p.billNumber ?? ""}|${day}` };
  }).sort((a, b) => a.day.localeCompare(b.day) || (a.p.id ?? 0) - (b.p.id ?? 0));
  type Lot = { id: number; bill: string; day: string; remaining: number };
  const byId = new Map<number, Lot>();
  const lotsByKey = new Map<string, Lot[]>();
  for (const r of rows) {
    if (r.p.lineType !== "stock") continue;
    const lot: Lot = { id: r.p.id, bill: r.bill, day: r.day, remaining: n(r.p.quantity) };
    byId.set(r.p.id, lot);
    const arr = lotsByKey.get(r.key); if (arr) arr.push(lot); else lotsByKey.set(r.key, [lot]);
  }
  // Transfers first, against their specific lot — then sold bills consume
  // what is actually left (chronology-safe FIFO).
  for (const t of transfers ?? []) {
    if (t.status && t.status !== "active") continue;
    const lot = byId.get(t.stockPurchaseId);
    if (lot) lot.remaining = r3(Math.max(0, lot.remaining - n(t.quantity)));
  }
  // Rotten/waste retained stock is gone — never sellable/transferable again.
  for (const l of losses ?? []) {
    if (l.status && l.status !== "active") continue;
    const lot = byId.get(l.stockPurchaseId);
    if (lot) lot.remaining = r3(Math.max(0, lot.remaining - n(l.quantity)));
  }
  for (const r of rows) {
    const p = r.p;
    if (p.lineType && p.lineType !== "sold") continue;
    let qty = n(p.quantity);
    for (const lot of lotsByKey.get(r.key) ?? []) {
      if (qty <= 0) break;
      // Same-bill stock is this bill's unsold remainder — never consumed by
      // it. A later bill the same day (different bill number) does consume.
      if (lot.remaining <= 0 || lot.bill === r.bill) continue;
      if (lot.id > (p.id ?? 0) && r.day <= lot.day) continue;
      const take = Math.min(lot.remaining, qty);
      lot.remaining = r3(lot.remaining - take); qty = r3(qty - take);
    }
  }
  return new Map(Array.from(byId.entries()).map(([id, lot]) => [id, Math.max(0, lot.remaining)]));
}

/** Build the full stock ledger entries from source rows. */
export function buildStockEntries(rows: StockSourceRows): StockEntry[] {
  const entries: StockEntry[] = [];
  const unitOf = (pid: number, rowUnit?: any) => String(rowUnit || rows.productUnit?.(pid) || "kg");
  const voucherPool = new Map<string, number>();
  for (const v of rows.vouchers ?? []) {
    const qty = n(v.estimatedQuantity);
    if (!qty) continue;
    entries.push({
      key: `voucher-${v.id}`, shopId: v.shopId, productId: v.productId,
      partyId: v.partyId ?? null, stockType: "supplier_lot", kind: "voucher_in",
      quantity: r3(qty), unit: unitOf(v.productId), rate: n(v.estimatedPrice),
      date: new Date(v.voucherDate).toISOString(), refNo: `VOU-${v.id}`, notes: "",
    });
    const vk = `${v.shopId}|${v.partyId}|${v.productId}`;
    voucherPool.set(vk, r3((voucherPool.get(vk) ?? 0) + qty));
  }
  const consumeVoucherPool = (key: string, qty: number) => {
    const left = voucherPool.get(key) ?? 0;
    const take = Math.min(left, qty);
    voucherPool.set(key, r3(left - take));
    return r3(qty - take);
  };
  const ownPartyIds = new Set(rows.ownPartyIds ?? []);
  // Sold bill lines first consume the unsold pool (stock lines) for the
  // same shop+supplier+product, so carry-over stock sold next day is not
  // counted in twice. Transferred-stock and own-supplier bill lines have
  // no stock-in effect: the goods are already physical stock.
  const decorated = (rows.purchases ?? []).map((p) => {
    const day = istDayKey(p.purchaseDate);
    return { p, day, poolKey: `${p.shopId}|${p.partyId}|${p.productId}`,
      bill: `${p.shopId}|${p.partyId}|${p.billNumber ?? ""}|${day}` };
  }).sort((a, b) => a.day.localeCompare(b.day) || (a.p.id ?? 0) - (b.p.id ?? 0));
  type PoolLot = { bill: string; remaining: number };
  const poolByKey = new Map<string, PoolLot[]>();
  const lossByStockId = new Map<number, number>();
  for (const l of rows.losses ?? []) {
    if (l.status && l.status !== "active") continue;
    lossByStockId.set(l.stockPurchaseId, r3((lossByStockId.get(l.stockPurchaseId) ?? 0) + n(l.quantity)));
  }
  for (const { p, poolKey, bill } of decorated) {
    const qty = n(p.quantity);
    let stockInQty = 0;
    if (p.lineType === "stock") {
      // Retained remainder of a voucher lot is already IN via the voucher.
      stockInQty = consumeVoucherPool(poolKey, qty);
      const lot = { bill, remaining: Math.max(0, r3(qty - (lossByStockId.get(p.id) ?? 0))) };
      const arr = poolByKey.get(poolKey); if (arr) arr.push(lot); else poolByKey.set(poolKey, [lot]);
    } else if (p.lineType === "waste_adjustment") {
      stockInQty = 0; // money-only payable deduction; wastage movement moves qty
    } else if (p.lineType === "transferred_stock") {
      stockInQty = 0;
      // Transferred qty leaves the unsold pool (manual movements move it to
      // own stock) — otherwise a later sold bill absorbs it again.
      let left = qty;
      for (const lot of poolByKey.get(poolKey) ?? []) {
        if (left <= 0) break;
        if (lot.remaining <= 0) continue;
        const take = Math.min(lot.remaining, left);
        lot.remaining = r3(lot.remaining - take); left = r3(left - take);
      }
    } else if (ownPartyIds.has(p.partyId)) {
      stockInQty = 0;
    } else {
      let remaining = qty;
      for (const lot of poolByKey.get(poolKey) ?? []) {
        if (remaining <= 0) break;
        if (lot.remaining <= 0 || lot.bill === bill) continue;
        const take = Math.min(lot.remaining, remaining);
        lot.remaining = r3(lot.remaining - take);
        remaining = r3(remaining - take);
      }
      stockInQty = consumeVoucherPool(poolKey, remaining);
    }
    if (stockInQty) entries.push({
      key: `purchase-${p.id}`, shopId: p.shopId, productId: p.productId,
      partyId: p.partyId ?? null, stockType: "supplier_lot", kind: "purchase_in",
      quantity: r3(stockInQty), unit: unitOf(p.productId, p.unit), rate: n(p.price),
      date: new Date(p.purchaseDate).toISOString(),
      refNo: p.billNumber || `PUR-${p.id}`,
      notes: p.lineType === "stock" ? "Stock / not sold" : "",
    });
    const wastage = n(p.wastageQuantity);
    if (wastage && p.lineType !== "stock") entries.push({
      key: `purchase-wastage-${p.id}`, shopId: p.shopId, productId: p.productId,
      partyId: p.partyId ?? null, stockType: "supplier_lot", kind: "wastage",
      quantity: r3(-wastage), unit: unitOf(p.productId, p.unit), rate: n(p.price),
      date: new Date(p.purchaseDate).toISOString(),
      refNo: p.billNumber || `PUR-${p.id}`, notes: "",
    });
  }
  for (const s of rows.sales ?? []) {
    const qty = n(s.quantity);
    const stockType: StockType = ownPartyIds.has(s.partyId) ? "own" : "supplier_lot";
    if (qty) entries.push({
      key: `sale-${s.id}`, shopId: s.shopId, productId: s.productId,
      partyId: s.partyId ?? null, stockType, kind: "sale_out",
      quantity: r3(-qty), unit: unitOf(s.productId, s.unit), rate: n(s.price),
      date: new Date(s.saleDate).toISOString(), refNo: s.billNo || `SALE-${s.id}`, notes: "",
    });
    const wastage = n(s.wastageQuantity);
    if (wastage) entries.push({
      key: `sale-wastage-${s.id}`, shopId: s.shopId, productId: s.productId,
      partyId: s.partyId ?? null, stockType, kind: "wastage",
      quantity: r3(-wastage), unit: unitOf(s.productId, s.unit), rate: n(s.price),
      date: new Date(s.saleDate).toISOString(), refNo: s.billNo || `SALE-${s.id}`, notes: "",
    });
  }
  for (const m of rows.manual ?? []) {
    entries.push({
      key: `manual-${m.id}`, shopId: m.shopId, productId: m.productId,
      partyId: m.partyId ?? null,
      stockType: m.stockType === "own" ? "own" : "supplier_lot",
      kind: m.movementType as StockMovementKind,
      quantity: r3(n(m.quantity)), unit: unitOf(m.productId, m.unit),
      rate: n(m.rate), date: new Date(m.movementDate).toISOString(),
      refNo: m.refNo || `STK-${m.id}`, notes: m.notes || "", manualId: m.id,
    });
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

export interface ProductStock {
  shopId: number;
  productId: number;
  unit: string;
  opening: number;
  stockIn: number;
  stockOut: number;
  wastage: number;
  closing: number;
  ownClosing: number;
  supplierLotClosing: number;
  rate: number;
  value: number;
  lowStock: boolean;
}

/**
 * Summarise per product+branch. When from/to given, opening = balance before
 * `from`, in/out/wastage within [from,to], closing = opening + movements in
 * range (daily closing for `to`). Without range, opening = opening-kind qty.
 */
export function summariseStock(
  entries: StockEntry[],
  opts: { from?: string; to?: string; reorderLevel?: (productId: number, shopId: number) => number; productRate?: (productId: number) => number } = {},
): ProductStock[] {
  const fromMs = opts.from ? new Date(`${opts.from}T00:00:00+05:30`).getTime() : null;
  const toMs = opts.to ? new Date(`${opts.to}T00:00:00+05:30`).getTime() + 86400000 : null;
  const map = new Map<string, ProductStock & { lastRate: number; lastRateDate: string }>();
  for (const e of entries) {
    const k = `${e.shopId}|${e.productId}`;
    let row = map.get(k);
    if (!row) {
      row = {
        shopId: e.shopId, productId: e.productId, unit: e.unit, opening: 0,
        stockIn: 0, stockOut: 0, wastage: 0, closing: 0, ownClosing: 0,
        supplierLotClosing: 0, rate: 0, value: 0, lowStock: false,
        lastRate: 0, lastRateDate: "",
      };
      map.set(k, row);
    }
    const t = new Date(e.date).getTime();
    if (toMs != null && t >= toMs) continue;
    // Closing buckets always include everything up to `to`.
    row.closing = r3(row.closing + e.quantity);
    if (e.stockType === "own") row.ownClosing = r3(row.ownClosing + e.quantity);
    else row.supplierLotClosing = r3(row.supplierLotClosing + e.quantity);
    if (e.rate > 0 && e.date >= row.lastRateDate && (e.kind === "purchase_in" || e.kind === "voucher_in" || e.kind === "opening" || e.kind === "transfer_in" || e.kind === "adjustment_in")) {
      row.lastRate = e.rate; row.lastRateDate = e.date;
    }
    if (fromMs != null && t < fromMs) { row.opening = r3(row.opening + e.quantity); continue; }
    if (e.kind === "opening") { row.opening = r3(row.opening + e.quantity); continue; }
    if (e.kind === "wastage" || e.kind === "shortage") row.wastage = r3(row.wastage + Math.abs(e.quantity));
    else if (e.quantity > 0) row.stockIn = r3(row.stockIn + e.quantity);
    else if (e.quantity < 0) row.stockOut = r3(row.stockOut + Math.abs(e.quantity));
  }
  return Array.from(map.values()).map(({ lastRate, lastRateDate: _d, ...row }) => {
    const rate = lastRate || opts.productRate?.(row.productId) || 0;
    const reorder = opts.reorderLevel?.(row.productId, row.shopId) ?? 0;
    return {
      ...row, rate: r2(rate),
      value: r2(Math.max(0, row.closing) * rate),
      lowStock: reorder > 0 ? row.closing <= reorder : row.closing < 0,
    };
  }).sort((a, b) => a.shopId - b.shopId || a.productId - b.productId);
}

/** Current closing qty for one product+branch (negative-stock guard). */
export function closingQty(entries: StockEntry[], shopId: number, productId: number): number {
  return r3(entries.filter((e) => e.shopId === shopId && e.productId === productId)
    .reduce((s, e) => s + e.quantity, 0));
}

export const MANUAL_MOVEMENT_SIGNS: Record<string, 1 | -1> = {
  opening: 1, adjustment_in: 1, transfer_in: 1,
  wastage: -1, shortage: -1, adjustment_out: -1, transfer_out: -1,
  return_to_supplier: -1,
};

export interface RetainedStockRow {
  shopId: number; partyId: number; productId: number;
  received: number; sold: number; retained: number;
  /** Retained not already shown as an explicit supplier-bill stock line. */
  derivedRemaining: number;
  rate: number; unit: string; lastVoucherDate: string;
}

/** Retained stock per supplier+product: purchase voucher qty received
 *  minus sales (qty + wastage). Explicit stock lines on supplier bills
 *  are part of that remainder, so derivedRemaining subtracts their
 *  still-remaining qty to avoid showing the same goods twice. */
export function retainedFromVouchers(input: {
  vouchers?: any[]; sales?: any[]; purchases?: any[];
  transfers?: any[]; losses?: any[];
}): RetainedStockRow[] {
  const groups = new Map<string, RetainedStockRow & { value: number }>();
  const key = (r: any) => `${r.shopId}|${r.partyId}|${r.productId}`;
  for (const v of input.vouchers ?? []) {
    const qty = n(v.estimatedQuantity);
    if (!qty || v.partyId == null) continue;
    const g = groups.get(key(v)) ?? {
      shopId: v.shopId, partyId: v.partyId, productId: v.productId,
      received: 0, sold: 0, retained: 0, derivedRemaining: 0,
      rate: 0, unit: "kg", lastVoucherDate: "", value: 0,
    };
    g.received = r3(g.received + qty);
    g.value = r2(g.value + qty * n(v.estimatedPrice));
    const d = new Date(v.voucherDate).toISOString();
    if (d > g.lastVoucherDate) g.lastVoucherDate = d;
    groups.set(key(v), g);
  }
  for (const s of input.sales ?? []) {
    const g = groups.get(key(s));
    if (g) g.sold = r3(g.sold + n(s.quantity) + n(s.wastageQuantity));
  }
  const explicit = unsoldRemaining(input.purchases ?? [], input.transfers ?? [], input.losses ?? []);
  const explicitByKey = new Map<string, number>();
  for (const p of input.purchases ?? []) {
    if (p.lineType !== "stock") continue;
    explicitByKey.set(key(p), r3((explicitByKey.get(key(p)) ?? 0) + (explicit.get(p.id) ?? 0)));
  }
  return Array.from(groups.entries()).map(([k, g]) => {
    const retained = Math.max(0, r3(g.received - g.sold));
    return {
      shopId: g.shopId, partyId: g.partyId, productId: g.productId,
      received: g.received, sold: g.sold, retained,
      derivedRemaining: Math.max(0, r3(retained - (explicitByKey.get(k) ?? 0))),
      rate: g.received > 0 ? r2(g.value / g.received) : 0,
      unit: g.unit, lastVoucherDate: g.lastVoucherDate,
    };
  }).filter((g) => g.retained > 0)
    .sort((a, b) => b.lastVoucherDate.localeCompare(a.lastVoucherDate));
}
