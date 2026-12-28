/**
 * Supplier payment -> purchase bill allocation (pure logic, no DB).
 *
 * A purchase "bill" is the group of purchase rows sharing
 * shop + party + billNumber + purchase date (UTC yyyy-mm-dd) — the same
 * identity the supplier bill history UI has always grouped by. Bill numbers
 * come from a per-shop counter (SB-0001, ...), but party+date are part of
 * the key so a reused/manual number can never merge two suppliers' bills.
 *
 * Rules:
 *  - Existing valid allocations are preserved (explicit choices stick).
 *  - Allocations pointing at a bill that no longer exists (bill edited /
 *    deleted and recreated) or exceeding the bill net / payment amount are
 *    trimmed; the freed money is re-applied FIFO.
 *  - Any unallocated remainder of a payment is applied FIFO to the oldest
 *    unpaid bills of the same shop+party; what is left is an advance.
 *    This also applies a payment recorded *before* its bill existed
 *    (advance) to that bill once the bill appears.
 *  - Deterministic and idempotent: planning over an already-planned state
 *    returns the identical allocation set.
 *
 * All arithmetic is in integer paise.
 */

export type BillPaymentStatus = "unpaid" | "partial" | "paid";

export interface PurchaseLineLike {
  id?: number;
  shopId: number;
  partyId: number;
  billNumber: string | null;
  purchaseDate: Date | string;
  createdAt?: Date | string | null;
  total: string | number;
  commission?: string | number | null;
  commissionPercent?: string | number | null;
  marketFee?: string | number | null;
  transport?: string | number | null;
  iceCharges?: string | number | null;
  boxCharges?: string | number | null;
  netAmount: string | number;
  [key: string]: unknown;
}

export interface GroupedPurchaseBill<T extends PurchaseLineLike = PurchaseLineLike> {
  billKey: string;
  shopId: number;
  partyId: number;
  billNumber: string;
  /** UTC yyyy-mm-dd of the purchase date (history grouping date). */
  billDate: string;
  purchaseDate: Date;
  firstCreatedAt: Date | null;
  items: T[];
  gross: number;
  commission: number;
  commissionPercent: string;
  marketFee: number;
  transport: number;
  iceCharges: number;
  boxCharges: number;
  charges: number;
  netAmount: number;
}

export interface SupplierPaymentLike {
  id: number;
  shopId: number;
  partyId: number;
  amount: string | number;
  paymentDate: Date | string;
  paymentMethod?: string | null;
  notes?: string | null;
  createdAt?: Date | string | null;
}

export interface AllocationLike {
  id?: number;
  shopId?: number;
  paymentId: number;
  partyId?: number;
  billKey: string;
  billNumber?: string;
  billDate?: string;
  amount: string | number;
}

export interface PlannedAllocation {
  paymentId: number;
  shopId: number;
  partyId: number;
  billKey: string;
  billNumber: string;
  billDate: string;
  amount: number;
}

export interface ExplicitAllocationRequest {
  billKey?: string;
  billNumber?: string;
  billDate?: string;
  /** Omitted = apply as much of the payment as the bill can take. */
  amount?: string | number;
}

export const toPaise = (v: string | number | null | undefined): number =>
  Math.round((parseFloat(String(v ?? 0)) || 0) * 100);
export const fromPaise = (p: number): number => Math.round(p) / 100;

export function billDateOf(purchaseDate: Date | string): string {
  const d = purchaseDate instanceof Date ? purchaseDate : new Date(purchaseDate);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
}

export function billKeyFor(partyId: number, billNumber: string, billDate: string): string {
  return `${partyId}|${billNumber}|${billDate}`;
}

/** Group purchase rows into bills. Rows without a bill number are not bills
 *  (history has never shown them) and cannot receive allocations. */
export function groupPurchaseBills<T extends PurchaseLineLike>(
  purchases: T[],
): GroupedPurchaseBill<T>[] {
  const groups = new Map<string, T[]>();
  for (const p of purchases) {
    // Rows without a bill number still owe the supplier: group by party+day
    // under a synthetic number so payable/ledger include them.
    const billNumber = p.billNumber || `NB-${billDateOf(p.purchaseDate)}`;
    const key = `${p.shopId}|${billKeyFor(p.partyId, billNumber, billDateOf(p.purchaseDate))}`;
    const arr = groups.get(key);
    if (arr) arr.push(p);
    else groups.set(key, [p]);
  }
  const bills: GroupedPurchaseBill<T>[] = [];
  for (const items of Array.from(groups.values())) {
    const sorted = [...items].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
    const first = sorted[0];
    const sum = (f: (p: T) => string | number | null | undefined) =>
      fromPaise(sorted.reduce((s, p) => s + toPaise(f(p)), 0));
    const marketFee = sum((p) => p.marketFee);
    const transport = sum((p) => p.transport);
    const iceCharges = sum((p) => p.iceCharges);
    const boxCharges = sum((p) => p.boxCharges);
    const created = sorted
      .map((p) => (p.createdAt ? new Date(p.createdAt).getTime() : NaN))
      .filter(Number.isFinite);
    bills.push({
      billKey: billKeyFor(first.partyId, first.billNumber || `NB-${billDateOf(first.purchaseDate)}`, billDateOf(first.purchaseDate)),
      shopId: first.shopId,
      partyId: first.partyId,
      billNumber: first.billNumber || `NB-${billDateOf(first.purchaseDate)}`,
      billDate: billDateOf(first.purchaseDate),
      purchaseDate: new Date(first.purchaseDate),
      firstCreatedAt: created.length ? new Date(Math.min(...created)) : null,
      items: sorted,
      gross: sum((p) => p.total),
      commission: sum((p) => p.commission),
      commissionPercent: String(first.commissionPercent ?? "0"),
      marketFee, transport, iceCharges, boxCharges,
      charges: fromPaise(toPaise(marketFee) + toPaise(transport) + toPaise(iceCharges) + toPaise(boxCharges)),
      netAmount: sum((p) => p.netAmount),
    });
  }
  return bills.sort(compareBillsFifo);
}

/** Oldest bill first: purchase date, then creation, then key (stable). */
export function compareBillsFifo(
  a: Pick<GroupedPurchaseBill, "billDate" | "firstCreatedAt" | "billKey">,
  b: Pick<GroupedPurchaseBill, "billDate" | "firstCreatedAt" | "billKey">,
): number {
  if (a.billDate !== b.billDate) return a.billDate < b.billDate ? -1 : 1;
  const ca = a.firstCreatedAt?.getTime() ?? 0;
  const cb = b.firstCreatedAt?.getTime() ?? 0;
  if (ca !== cb) return ca - cb;
  return a.billKey < b.billKey ? -1 : a.billKey > b.billKey ? 1 : 0;
}

export function comparePaymentsFifo(a: SupplierPaymentLike, b: SupplierPaymentLike): number {
  const da = new Date(a.paymentDate).getTime() || 0;
  const db = new Date(b.paymentDate).getTime() || 0;
  if (da !== db) return da - db;
  const ca = a.createdAt ? new Date(a.createdAt).getTime() || 0 : 0;
  const cb = b.createdAt ? new Date(b.createdAt).getTime() || 0 : 0;
  if (ca !== cb) return ca - cb;
  return a.id - b.id;
}

export function billStatus(netAmount: number, paidAmount: number): BillPaymentStatus {
  const net = toPaise(netAmount);
  const paid = toPaise(paidAmount);
  if (net <= 0 || paid >= net) return "paid";
  return paid > 0 ? "partial" : "unpaid";
}

/**
 * Apply `amount` to bills: explicit requests first (capped at each bill's
 * balance), then FIFO over the oldest unpaid bills. Returns the allocations
 * to create plus the unallocated remainder (advance).
 * `paidByBillKey` is the already-allocated amount per bill (rupees).
 */
export function allocatePaymentAmount(args: {
  bills: GroupedPurchaseBill[];
  paidByBillKey: ReadonlyMap<string, number>;
  amount: number;
  explicit?: ExplicitAllocationRequest[];
}): { allocations: { bill: GroupedPurchaseBill; amount: number }[]; advance: number } {
  const bills = [...args.bills].sort(compareBillsFifo);
  const balancePaise = new Map<string, number>(
    bills.map((b) => [b.billKey, Math.max(0, toPaise(b.netAmount) - toPaise(args.paidByBillKey.get(b.billKey) ?? 0))]),
  );
  let remaining = toPaise(args.amount);
  if (remaining <= 0) throw new Error("Payment amount must be greater than zero");
  const taken = new Map<string, number>();
  const take = (bill: GroupedPurchaseBill, wantPaise: number) => {
    const got = Math.min(wantPaise, balancePaise.get(bill.billKey) ?? 0, remaining);
    if (got > 0) {
      taken.set(bill.billKey, (taken.get(bill.billKey) ?? 0) + got);
      balancePaise.set(bill.billKey, (balancePaise.get(bill.billKey) ?? 0) - got);
      remaining -= got;
    }
    return got;
  };

  for (const req of args.explicit ?? []) {
    const bill = resolveExplicitBill(bills, balancePaise, req);
    if (!bill) {
      throw new Error(`Purchase bill ${req.billNumber ?? req.billKey ?? ""} not found for this supplier`);
    }
    const want = req.amount == null ? remaining : toPaise(req.amount);
    if (want <= 0) throw new Error("Allocation amount must be greater than zero");
    if (want > toPaise(args.amount)) throw new Error("Allocations exceed the payment amount");
    take(bill, want); // capped at balance; any excess falls through to FIFO
  }
  for (const bill of bills) {
    if (remaining <= 0) break;
    take(bill, remaining);
  }
  return {
    allocations: bills
      .filter((b) => (taken.get(b.billKey) ?? 0) > 0)
      .map((bill) => ({ bill, amount: fromPaise(taken.get(bill.billKey)!) })),
    advance: fromPaise(remaining),
  };
}

function resolveExplicitBill(
  bills: GroupedPurchaseBill[],
  balancePaise: ReadonlyMap<string, number>,
  req: ExplicitAllocationRequest,
): GroupedPurchaseBill | undefined {
  if (req.billKey) return bills.find((b) => b.billKey === req.billKey);
  const matches = bills.filter(
    (b) => b.billNumber === req.billNumber && (!req.billDate || b.billDate === req.billDate),
  );
  // Same number on several dates: oldest one that can still take money.
  return matches.find((b) => (balancePaise.get(b.billKey) ?? 0) > 0) ?? matches[0];
}

/**
 * Desired allocation set for one shop+party: keep valid existing
 * allocations, trim orphaned/excess ones, then FIFO-apply every payment's
 * unallocated remainder (oldest payment first). Pure + idempotent.
 */
export function planAllocations(args: {
  bills: GroupedPurchaseBill[];
  payments: SupplierPaymentLike[];
  existing: AllocationLike[];
}): { allocations: PlannedAllocation[]; advanceByPaymentId: Map<number, number>; paidByBillKey: Map<string, number> } {
  const bills = [...args.bills].sort(compareBillsFifo);
  const billByKey = new Map(bills.map((b) => [b.billKey, b]));
  const payments = [...args.payments].sort(comparePaymentsFifo);
  const paymentById = new Map(payments.map((p) => [p.id, p]));

  const billRemaining = new Map(bills.map((b) => [b.billKey, Math.max(0, toPaise(b.netAmount))]));
  const paymentRemaining = new Map(payments.map((p) => [p.id, Math.max(0, toPaise(p.amount))]));
  const kept = new Map<string, PlannedAllocation>(); // `${paymentId}|${billKey}`

  const apply = (payment: SupplierPaymentLike, bill: GroupedPurchaseBill, wantPaise: number) => {
    const got = Math.min(wantPaise, billRemaining.get(bill.billKey) ?? 0, paymentRemaining.get(payment.id) ?? 0);
    if (got <= 0) return 0;
    const key = `${payment.id}|${bill.billKey}`;
    const prev = kept.get(key);
    kept.set(key, {
      paymentId: payment.id, shopId: bill.shopId, partyId: bill.partyId,
      billKey: bill.billKey, billNumber: bill.billNumber, billDate: bill.billDate,
      amount: fromPaise(toPaise(prev?.amount ?? 0) + got),
    });
    billRemaining.set(bill.billKey, (billRemaining.get(bill.billKey) ?? 0) - got);
    paymentRemaining.set(payment.id, (paymentRemaining.get(payment.id) ?? 0) - got);
    return got;
  };

  // 1) Preserve existing allocations that are still valid, in a stable order.
  const billOrder = new Map(bills.map((b, i) => [b.billKey, i]));
  const paymentOrder = new Map(payments.map((p, i) => [p.id, i]));
  const existing = [...args.existing].sort((a, b) =>
    (paymentOrder.get(a.paymentId) ?? 1e9) - (paymentOrder.get(b.paymentId) ?? 1e9) ||
    (billOrder.get(a.billKey) ?? 1e9) - (billOrder.get(b.billKey) ?? 1e9));
  for (const alloc of existing) {
    const bill = billByKey.get(alloc.billKey);
    const payment = paymentById.get(alloc.paymentId);
    if (!bill || !payment) continue; // orphan (bill deleted / other party)
    if (bill.shopId !== payment.shopId || bill.partyId !== payment.partyId) continue;
    if (alloc.partyId != null && alloc.partyId !== bill.partyId) continue;
    apply(payment, bill, toPaise(alloc.amount)); // capped: excess re-applies below
  }

  // 2) FIFO-apply each payment's remainder to the oldest unpaid bills.
  //    No date comparison: an advance paid before the bill existed still
  //    settles that bill.
  for (const payment of payments) {
    for (const bill of bills) {
      if ((paymentRemaining.get(payment.id) ?? 0) <= 0) break;
      if (bill.shopId !== payment.shopId || bill.partyId !== payment.partyId) continue;
      apply(payment, bill, paymentRemaining.get(payment.id) ?? 0);
    }
  }

  const allocations = Array.from(kept.values()).sort((a, b) =>
    (paymentOrder.get(a.paymentId) ?? 0) - (paymentOrder.get(b.paymentId) ?? 0) ||
    (billOrder.get(a.billKey) ?? 0) - (billOrder.get(b.billKey) ?? 0));
  const paidByBillKey = new Map<string, number>();
  for (const a of allocations) {
    paidByBillKey.set(a.billKey, fromPaise(toPaise(paidByBillKey.get(a.billKey) ?? 0) + toPaise(a.amount)));
  }
  return {
    allocations,
    advanceByPaymentId: new Map(payments.map((p) => [p.id, fromPaise(paymentRemaining.get(p.id) ?? 0)])),
    paidByBillKey,
  };
}

/** Bills enriched with paid / balance / status / payment rows. */
export function summarizePurchaseBills<T extends PurchaseLineLike>(
  bills: GroupedPurchaseBill<T>[],
  payments: SupplierPaymentLike[],
  allocations: AllocationLike[],
) {
  const paymentById = new Map(payments.map((p) => [p.id, p]));
  return bills.map((bill) => {
    const rows = allocations
      .filter((a) => a.billKey === bill.billKey && paymentById.has(a.paymentId))
      .map((a) => {
        const p = paymentById.get(a.paymentId)!;
        return {
          paymentId: p.id,
          allocationId: a.id ?? null,
          amount: fromPaise(toPaise(a.amount)),
          paymentDate: p.paymentDate,
          paymentMethod: p.paymentMethod ?? "cash",
          reference: p.notes ?? null,
        };
      })
      .sort((x, y) => new Date(x.paymentDate).getTime() - new Date(y.paymentDate).getTime() || x.paymentId - y.paymentId);
    const paidAmount = fromPaise(rows.reduce((s, r) => s + toPaise(r.amount), 0));
    const balancePayable = fromPaise(Math.max(0, toPaise(bill.netAmount) - toPaise(paidAmount)));
    return {
      ...bill,
      paidAmount,
      balancePayable,
      status: billStatus(bill.netAmount, paidAmount),
      payments: rows,
    };
  });
}
