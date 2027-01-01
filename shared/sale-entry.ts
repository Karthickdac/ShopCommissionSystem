// Pure logic for Individual + Bulk Sale Entry screens.
// One bill per customer, all items on that bill (the fixed one-bill logic).

export interface SaleEntryLine {
  productId: number | null;
  quantity: number;
  price: number;
  /** Supplier for THIS line; falls back to the bill-level supplier. */
  partyId?: number | null;
}

export interface BulkSaleRow extends SaleEntryLine {
  customerId: number | null;
}

export interface BulkBill {
  customerId: number;
  items: SaleEntryLine[];
  total: number;
}

export const lineTotal = (l: SaleEntryLine): number =>
  Math.round((Number(l.quantity) || 0) * (Number(l.price) || 0) * 100) / 100;

export const isCompleteLine = (l: SaleEntryLine): boolean =>
  !!l.productId && Number(l.quantity) > 0 && Number(l.price) >= 0;

export const isEmptyLine = (l: SaleEntryLine): boolean =>
  !l.productId && !(Number(l.quantity) > 0) && !(Number(l.price) > 0);

/** Individual entry validation. Returns error keys (empty = valid). */
export function validateIndividualSale(input: {
  customerId: number | null;
  partyId: number | null;
  items: SaleEntryLine[];
  collectionAmount?: number;
}): string[] {
  const errors: string[] = [];
  if (!input.customerId) errors.push("customer_required");
  const filled = input.items.filter((i) => !isEmptyLine(i));
  // Every filled line needs a supplier: its own, or the bill-level one.
  if (filled.some((i) => !(i.partyId ?? input.partyId))) errors.push("party_required");
  if (!filled.length) errors.push("items_required");
  if (filled.some((i) => !isCompleteLine(i))) errors.push("item_incomplete");
  if ((input.collectionAmount ?? 0) < 0) errors.push("collection_negative");
  return errors;
}

export const individualTotal = (items: SaleEntryLine[]): number =>
  items.filter(isCompleteLine).reduce((s, i) => s + lineTotal(i), 0);

/**
 * Group bulk rows into one bill per customer (preserving first-seen order).
 * Incomplete rows are reported by index so the UI can highlight them;
 * fully empty rows are ignored.
 */
export function groupBulkRows(rows: BulkSaleRow[]): {
  bills: BulkBill[];
  incompleteRows: number[];
  grandTotal: number;
} {
  const incompleteRows: number[] = [];
  const byCustomer = new Map<number, SaleEntryLine[]>();
  rows.forEach((row, idx) => {
    if (!row.customerId && isEmptyLine(row)) return;
    if (!row.customerId || !isCompleteLine(row)) {
      incompleteRows.push(idx);
      return;
    }
    const list = byCustomer.get(row.customerId) ?? [];
    list.push({ productId: row.productId, quantity: row.quantity, price: row.price, partyId: row.partyId ?? null });
    byCustomer.set(row.customerId, list);
  });
  const bills: BulkBill[] = Array.from(byCustomer.entries()).map(
    ([customerId, items]: [number, SaleEntryLine[]]) => ({
      customerId,
      items,
      total: items.reduce((s: number, i: SaleEntryLine) => s + lineTotal(i), 0),
    }),
  );
  return { bills, incompleteRows, grandTotal: bills.reduce((s, b) => s + b.total, 0) };
}

/**
 * Parse pasted Excel/CSV/TSV rows: customer, item, qty, rate (header optional).
 * Names are matched by the caller against masters; unmatched names are kept
 * so the UI can flag them instead of silently dropping data.
 */
export interface PastedBulkRow {
  customerName: string;
  productName: string;
  quantity: number;
  price: number;
}
export function parseBulkPaste(text: string): PastedBulkRow[] {
  const rows: PastedBulkRow[] = [];
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cells = line.split(/\t|,/).map((c) => c.trim());
    if (cells.length < 4) continue;
    const [customerName, productName, qtyRaw, rateRaw] = cells;
    const quantity = parseFloat(qtyRaw.replace(/[^\d.]/g, ""));
    const price = parseFloat(rateRaw.replace(/[^\d.]/g, ""));
    // Skip header rows (qty/rate not numeric).
    if (!customerName || !productName || isNaN(quantity) || isNaN(price)) continue;
    rows.push({ customerName, productName, quantity, price });
  }
  return rows;
}

/** Draft autosave (localStorage) so a refresh never loses morning entry. */
export interface BulkDraft {
  date: string;
  partyId: number | null;
  placeId: number | null;
  rows: BulkSaleRow[];
  savedAt: string;
}
export const serializeBulkDraft = (d: BulkDraft): string => JSON.stringify(d);
export function parseBulkDraft(raw: string | null): BulkDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.rows)) return null;
    return {
      date: typeof d.date === "string" ? d.date : "",
      partyId: d.partyId ?? null,
      placeId: d.placeId ?? null,
      rows: d.rows.filter((r: any) => r && typeof r === "object").map((r: any) => ({
        customerId: r.customerId ?? null,
        productId: r.productId ?? null,
        ...(r.partyId != null ? { partyId: r.partyId } : {}),
        quantity: Number(r.quantity) || 0,
        price: Number(r.price) || 0,
      })),
      savedAt: typeof d.savedAt === "string" ? d.savedAt : "",
    };
  } catch {
    return null;
  }
}
