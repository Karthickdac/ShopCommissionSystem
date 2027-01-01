// Sale-bill edit planning: the Edit Bill dialog can change existing lines,
// remove lines and ADD new lines to the same bill. These pure helpers are
// shared by the client (validation + live total) and the server (atomic
// save + net stock check) so both sides agree on the numbers.

export interface SaleBillEditItem {
  /** Existing sale id; absent/null for a newly added line. */
  id?: number | null;
  productId: number;
  partyId: number;
  quantity: number;
  price: number;
  wastageQuantity?: number;
}

export interface SaleBillOriginalLine {
  id: number;
  productId: number;
  quantity: string | number;
  wastageQuantity?: string | number | null;
}

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : NaN;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Returns an error message, or null when the edited bill is saveable. */
export function validateSaleBillEdit(
  originalIds: number[],
  items: SaleBillEditItem[],
): string | null {
  if (!Array.isArray(originalIds) || originalIds.length === 0)
    return "No bill selected";
  if (!Array.isArray(items) || items.length === 0)
    return "Bill must have at least one item";
  const original = new Set(originalIds);
  const seen = new Set<number>();
  for (const item of items) {
    if (item.id != null) {
      if (!original.has(item.id)) return "An item does not belong to this bill";
      if (seen.has(item.id)) return "Duplicate item in bill";
      seen.add(item.id);
    }
    if (!Number.isInteger(item.productId) || item.productId <= 0)
      return "Select a product for every item";
    if (!Number.isInteger(item.partyId) || item.partyId <= 0)
      return "Select a party for every item";
    if (!(num(item.quantity) > 0)) return "Quantity must be more than 0";
    if (!(num(item.price) > 0)) return "Price must be more than 0";
    const wastage = num(item.wastageQuantity ?? 0);
    if (!(wastage >= 0) || wastage > num(item.quantity))
      return "Wastage cannot exceed quantity";
  }
  return null;
}

export function saleBillEditLineTotal(item: Pick<SaleBillEditItem, "quantity" | "price">): number {
  const q = num(item.quantity), pr = num(item.price);
  return Number.isFinite(q) && Number.isFinite(pr) ? round2(q * pr) : 0;
}

export function saleBillEditTotal(items: SaleBillEditItem[]): number {
  return round2(items.reduce((s, i) => s + saleBillEditLineTotal(i), 0));
}

/**
 * Net extra stock each product needs after the edit, versus what the
 * original lines already took out of stock. Only positive deltas need a
 * stock-availability check; removals/reductions return stock automatically
 * because stock is derived from sale lines.
 */
export function saleBillEditStockDeltas(
  originals: SaleBillOriginalLine[],
  items: SaleBillEditItem[],
): Map<number, number> {
  const delta = new Map<number, number>();
  const add = (productId: number, qty: number) =>
    delta.set(productId, (delta.get(productId) ?? 0) + qty);
  for (const o of originals)
    add(o.productId, -(num(o.quantity) + (num(o.wastageQuantity ?? 0) || 0)));
  for (const i of items)
    add(i.productId, num(i.quantity) + (num(i.wastageQuantity ?? 0) || 0));
  delta.forEach((v, k) => {
    const r = Math.round(v * 1000) / 1000;
    if (r <= 0) delta.delete(k);
    else delta.set(k, r);
  });
  return delta;
}
