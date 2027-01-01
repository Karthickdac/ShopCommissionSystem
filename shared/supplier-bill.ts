// Supplier-bill math shared by client preview, server save and tests.
// Bill-level charges are split across sold lines weighted by line total,
// in paise, so the split always sums back to the bill charge exactly.
const n = (v: unknown) => { const x = parseFloat(String(v ?? "")); return Number.isFinite(x) ? x : 0; };
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export interface BillChargesInput { marketFee: unknown; transport: unknown; iceCharges: unknown; boxCharges: unknown }
export const CHARGE_KEYS = ["marketFee", "transport", "iceCharges", "boxCharges"] as const;

export function splitChargePaise(totalCharge: unknown, lineTotals: number[]): string[] {
  if (!lineTotals.length) return [];
  const totalPaise = Math.round(n(totalCharge) * 100);
  const weights = lineTotals.map((t) => Math.max(n(t), 0));
  const wsum = weights.reduce((a, b) => a + b, 0);
  let used = 0;
  return lineTotals.map((_, idx) => {
    const paise = idx === lineTotals.length - 1 ? totalPaise - used
      : Math.round(totalPaise * (wsum > 0 ? weights[idx] / wsum : 1 / lineTotals.length));
    used += paise;
    return (paise / 100).toFixed(2);
  });
}

export function splitBillCharges(charges: BillChargesInput, lineTotals: number[]) {
  const splits = CHARGE_KEYS.map((k) => splitChargePaise(charges[k], lineTotals));
  return lineTotals.map((_, i) => ({
    marketFee: splits[0][i], transport: splits[1][i],
    iceCharges: splits[2][i], boxCharges: splits[3][i],
  }));
}

/** Reconstruct bill-level charges from stored lines (charges are split
 *  per line in DB, so edit must SUM lines — reading only the first line
 *  shrinks charges on every edit). Stock lines carry zero. */
export function chargesFromBillLines(lines: any[]) {
  const sold = (lines ?? []).filter((l) => l.lineType !== "stock" && l.lineType !== "waste_adjustment");
  const sum = (k: string) => r2(sold.reduce((s, l) => s + n(l[k]), 0)).toFixed(2);
  const pctLine = sold.find((l) => n(l.commissionPercent) > 0) ?? sold[0];
  return {
    commissionPercent: pctLine ? String(n(pctLine.commissionPercent)) : null,
    marketFee: sum("marketFee"), transport: sum("transport"),
    iceCharges: sum("iceCharges"), boxCharges: sum("boxCharges"),
  };
}

/** Aggregate bill lines by product, summing qty/amount (never overwriting). */
export function aggregateBillLines(lines: any[]) {
  const map = new Map<number, { productId: number; quantity: number; amount: number }>();
  for (const l of lines ?? []) {
    const cur = map.get(l.productId) ?? { productId: l.productId, quantity: 0, amount: 0 };
    cur.quantity = Math.round((cur.quantity + n(l.quantity)) * 1000) / 1000;
    cur.amount = r2(cur.amount + n(l.total));
    map.set(l.productId, cur);
  }
  return Array.from(map.values());
}

export function validateBillCharges(input: {
  gross: number; commissionPercent: unknown; charges: BillChargesInput; hasSoldLines: boolean;
}): string | null {
  const pct = n(input.commissionPercent);
  if (!Number.isFinite(parseFloat(String(input.commissionPercent ?? ""))) && String(input.commissionPercent ?? "") !== "")
    return "Commission % is invalid";
  if (pct < 0 || pct > 100) return "Commission % must be 0-100";
  for (const k of CHARGE_KEYS) {
    const raw = String(input.charges[k] ?? "");
    if (raw !== "" && !Number.isFinite(parseFloat(raw))) return "Charges must be numbers";
    if (n(input.charges[k]) < 0) return "Charges cannot be negative";
  }
  if (!input.hasSoldLines) {
    if (CHARGE_KEYS.some((k) => n(input.charges[k]) > 0))
      return "Charges need a sold item — a stock-only bill has no payable";
    return null;
  }
  const commission = r2(input.gross * pct / 100);
  const chargesTotal = r2(CHARGE_KEYS.reduce((s, k) => s + n(input.charges[k]), 0));
  if (commission + chargesTotal > r2(input.gross) + 0.005)
    return "Commission plus charges cannot exceed the bill total";
  return null;
}

/** Sales fully covered by the bill's sold qty per product (FIFO).
 *  Only these may be marked billed; a reduced/stock-only bill must not
 *  swallow unbilled sales. */
export function coveredSaleIds(
  sales: Array<{ id: number; productId: number; quantity: unknown }>,
  soldLines: Array<{ productId: number; quantity: unknown }>,
): number[] {
  const avail = new Map<number, number>();
  for (const l of soldLines) avail.set(l.productId, (avail.get(l.productId) ?? 0) + n(l.quantity));
  const ids: number[] = [];
  for (const s of sales ?? []) {
    const left = avail.get(s.productId) ?? 0;
    if (left + 0.0005 >= n(s.quantity)) {
      ids.push(s.id);
      avail.set(s.productId, Math.round((left - n(s.quantity)) * 1000) / 1000);
    }
  }
  return ids;
}

export function billTotals(lines: any[]) {
  const sold = (lines ?? []).filter((l) => l.lineType !== "stock" && l.lineType !== "waste_adjustment");
  const gross = r2(sold.reduce((s, l) => s + n(l.total), 0));
  const commission = r2(sold.reduce((s, l) => s + n(l.commission), 0));
  const charges = r2(sold.reduce((s, l) => s + CHARGE_KEYS.reduce((a, k) => a + n(l[k]), 0), 0));
  const net = r2(sold.reduce((s, l) => s + n(l.netAmount), 0));
  return { gross, commission, charges, net, foots: Math.abs(gross - commission - charges - net) < 0.02 };
}

/**
 * Original supplier purchase price for a product: what the supplier
 * quoted/charged before sale. Source order:
 * 1. This party's purchase vouchers for the exact product (active first),
 *    quantity-weighted average estimatedPrice.
 * 2. This party's vouchers for a name/family-equivalent product — voucher
 *    entry often classifies differently from the sale line (II Iraal
 *    voucher vs Prawn(40-50) sale, Nandu vs Blue Crab, P.Koli vs
 *    Kilaathi(Koli,Leather)). Token overlap on English/Tamil names,
 *    closest voucher quantity to the sold quantity wins.
 * 3. Most recent earlier purchase-bill line price for party+product
 *    (exact, then family-equivalent).
 * Returns null when nothing matches (show "—", never invent a price).
 */
const NAME_STOP = new Set(["b","m","s","i","ii","iii","p","r","damage","dead","kg","pc","pcs","up"]);
function nameTokens(prod: any): Set<string> {
  const raw = `${prod?.englishName ?? ""} ${prod?.tamilName ?? ""}`.toLowerCase();
  return new Set(raw.split(/[^a-z0-9஀-௿]+/).filter((t) => t && !NAME_STOP.has(t) && !/^\d+$/.test(t)));
}
function familyMatch(a: Set<string>, b: Set<string>): number {
  let hits = 0;
  a.forEach((t) => { if (b.has(t)) hits++; });
  return hits;
}

export function originalSupplierPrice(input: {
  partyId: number;
  productId: number;
  vouchers?: any[];
  billLines?: any[]; // earlier purchase lines, any order
  products?: any[]; // incl. archived, for voucher product names
  soldQuantity?: number;
}): number | null {
  const { partyId, productId } = input;
  const partyVouchers = (input.vouchers ?? []).filter(
    (v) => Number(v.partyId) === partyId && n(v.estimatedPrice) > 0,
  );
  const weighted = (pool: any[]) => {
    const qty = pool.reduce((s, v) => s + Math.max(n(v.estimatedQuantity), 0), 0);
    if (qty > 0) return r2(pool.reduce((s, v) => s + n(v.estimatedQuantity) * n(v.estimatedPrice), 0) / qty);
    return r2(pool.reduce((s, v) => s + n(v.estimatedPrice), 0) / pool.length);
  };
  const mine = partyVouchers.filter((v) => Number(v.productId) === productId);
  const active = mine.filter((v) => v.isActive !== false);
  if (mine.length) return weighted(active.length ? active : mine);

  const byId = new Map((input.products ?? []).map((p: any) => [Number(p.id), p]));
  const myTokens = nameTokens(byId.get(productId));
  if (myTokens.size) {
    const scored = partyVouchers
      .filter((v) => Number(v.productId) !== productId && byId.has(Number(v.productId)))
      .map((v) => {
        const hits = familyMatch(myTokens, nameTokens(byId.get(Number(v.productId))));
        const vq = n(v.estimatedQuantity), sq = n(input.soldQuantity);
        const qtyDiff = sq > 0 && vq > 0 ? Math.abs(Math.log(vq / sq)) : 9;
        return { v, hits, qtyDiff };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits || a.qtyDiff - b.qtyDiff
        || String(b.v.voucherDate ?? "").localeCompare(String(a.v.voucherDate ?? "")));
    if (scored.length) {
      const top = scored[0];
      // Same product + same closeness: average those vouchers.
      const pool = scored.filter((x) => x.hits === top.hits
        && Number(x.v.productId) === Number(top.v.productId)
        && Math.abs(x.qtyDiff - top.qtyDiff) < 0.01).map((x) => x.v);
      return weighted(pool);
    }
  }

  const lines = (input.billLines ?? [])
    .filter((l) => Number(l.partyId) === partyId && l.lineType !== "stock" && l.lineType !== "waste_adjustment" && n(l.price) > 0)
    .sort((a, b) => String(b.purchaseDate ?? b.billDate ?? "").localeCompare(String(a.purchaseDate ?? a.billDate ?? "")));
  const exact = lines.find((l) => Number(l.productId) === productId);
  if (exact) return r2(n(exact.price));
  if (myTokens.size) {
    const fam = lines.find((l) => byId.has(Number(l.productId))
      && familyMatch(myTokens, nameTokens(byId.get(Number(l.productId)))) > 0);
    if (fam) return r2(n(fam.price));
  }
  return null;
}

/** Margin = Sold Avg price - Edit Price (per unit, total, % of edit price). */
export function supplierMargin(input: {
  soldAvgPrice: number | null | undefined;
  editPrice: number;
  quantity: number;
}): { perUnit: number; total: number; percent: number } | null {
  const soldAvg = input.soldAvgPrice;
  if (soldAvg == null || !(soldAvg > 0) || !(input.editPrice > 0)) return null;
  const perUnit = r2(soldAvg - input.editPrice);
  return {
    perUnit,
    total: r2(perUnit * Math.max(input.quantity, 0)),
    percent: Math.round((perUnit / input.editPrice) * 1000) / 10,
  };
}

/** Cost rows for sales whose supplier bill is NOT saved yet.
 *  P&L margin = Sold − Edit; when the bill is unsaved there is no edit
 *  total, so margin must not become the whole sales amount. Estimate the
 *  edit cost from the supplier's original price (purchase voucher rate,
 *  else last bill rate — same source the supplier-bill screen preloads
 *  Edit Price from) × unbilled sold qty, per shop+supplier+product.
 *  Qty already covered by saved purchase lines for the same
 *  supplier+product is excluded so a saved bill never double-counts. */
export function unbilledCostRows(input: {
  sales: any[]; purchases?: any[]; vouchers?: any[]; products?: any[];
}): Array<{ shopId: number; partyId: number; productId: number; total: number;
  commission: number; marketFee: number; transport: number; iceCharges: number;
  boxCharges: number; netAmount: number; purchaseDate: any; lineType: string;
  estimated: true }> {
  const covered = new Map<string, number>();
  for (const p of input.purchases ?? []) {
    if (p.lineType && p.lineType !== "sold") continue;
    const k = `${p.shopId}|${p.partyId}|${p.productId}`;
    covered.set(k, (covered.get(k) ?? 0) + n(p.quantity));
  }
  const billedQty = new Map<string, number>();
  for (const s of input.sales ?? []) {
    if (!s.isIncludedInSupplierBill) continue;
    const k = `${s.shopId}|${s.partyId}|${s.productId}`;
    billedQty.set(k, (billedQty.get(k) ?? 0) + n(s.quantity));
  }
  const groups = new Map<string, { shopId: number; partyId: number; productId: number; qty: number; date: any }>();
  for (const s of input.sales ?? []) {
    if (s.isIncludedInSupplierBill) continue;
    const k = `${s.shopId}|${s.partyId}|${s.productId}`;
    const g = groups.get(k) ?? { shopId: s.shopId, partyId: s.partyId, productId: s.productId, qty: 0, date: s.saleDate };
    g.qty = Math.round((g.qty + n(s.quantity)) * 1000) / 1000;
    if (String(s.saleDate) > String(g.date)) g.date = s.saleDate;
    groups.set(k, g);
  }
  const rows: ReturnType<typeof unbilledCostRows> = [];
  for (const [k, g] of Array.from(groups.entries())) {
    // Saved purchase qty beyond the billed sales qty already costs part
    // of these unbilled sales (bill saved, marking incomplete).
    const excessCover = Math.max(0, (covered.get(k) ?? 0) - (billedQty.get(k) ?? 0));
    const qty = Math.round((g.qty - excessCover) * 1000) / 1000;
    if (qty <= 0) continue;
    const price = originalSupplierPrice({
      partyId: g.partyId, productId: g.productId,
      vouchers: (input.vouchers ?? []).filter((v) => Number(v.shopId) === Number(g.shopId)),
      billLines: (input.purchases ?? []).filter((p) => Number(p.shopId) === Number(g.shopId)),
      products: input.products, soldQuantity: qty,
    });
    if (!price || price <= 0) continue; // never invent a cost
    const total = r2(qty * price);
    rows.push({
      shopId: g.shopId, partyId: g.partyId, productId: g.productId, total,
      commission: 0, marketFee: 0, transport: 0, iceCharges: 0, boxCharges: 0,
      netAmount: total, purchaseDate: g.date, lineType: "sold", estimated: true,
    });
  }
  return rows;
}
