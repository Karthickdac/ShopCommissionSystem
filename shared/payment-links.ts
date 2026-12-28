// Pure payment-link logic: Free UPI (₹0 fee, manual UTR verification) and
// Razorpay Payment Links (shop's own account, ~2% fee disclosed in UI).
// Money always goes to the shop's own account, never the platform.

export const isValidUpiId = (v: unknown): boolean =>
  /^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}[a-zA-Z0-9]*$/.test(String(v ?? "").trim());

export const isValidUtr = (v: unknown): boolean => /^\d{12}$/.test(String(v ?? "").trim());

export const paymentReference = (shopId: number, customerId: number) =>
  `SB-${shopId}-C${customerId}`;

/** upi://pay deep link. Amount optional so customer can pay any part amount. */
export function buildUpiUri(args: {
  upiId: string; payeeName: string; reference: string;
  amountPaise?: number | null; note?: string;
}): string {
  const p = new URLSearchParams({
    pa: args.upiId.trim(),
    pn: args.payeeName.trim() || "Shop",
    cu: "INR",
    tr: args.reference,
    tn: args.note || `Payment ${args.reference}`,
  });
  if (args.amountPaise && args.amountPaise > 0) {
    p.set("am", (args.amountPaise / 100).toFixed(2));
  }
  return `upi://pay?${p.toString()}`;
}

/**
 * Optional unique-paise fingerprint: nudge a suggested amount by a few
 * paise derived from customer id so the shop can match the bank credit.
 * Never exceeds the balance; returns null when not applicable.
 */
export function fingerprintAmountPaise(balancePaise: number, customerId: number): number | null {
  if (balancePaise < 10000) return null; // only for ₹100+
  const paise = (customerId % 89) + 1; // 1..89 paise
  const base = Math.floor(balancePaise / 100) * 100;
  let candidate = base + paise;
  if (candidate > balancePaise) candidate = base - 100 + paise;
  return candidate > 0 && candidate <= balancePaise && candidate !== balancePaise ? candidate : null;
}

export interface BillDue { billNo: string; date: string; totalPaise: number }
export interface BillAllocation extends BillDue {
  paidPaise: number; balancePaise: number; status: "Paid" | "Partial" | "Unpaid";
}

/**
 * FIFO allocation: collections first clear the opening balance, then the
 * oldest bills. Two part payments therefore clear bills oldest-first and
 * each bill shows Paid / Partial / Unpaid.
 */
export function allocateCollections(
  openingPaise: number,
  bills: BillDue[],
  collectionsPaise: number[],
): { bills: BillAllocation[]; openingPaidPaise: number; remainingPaise: number } {
  let pool = collectionsPaise.reduce((s, n) => s + n, 0) + Math.max(-openingPaise, 0); // advance credit pays bills first
  const openingPaidPaise = Math.min(Math.max(openingPaise, 0), Math.max(pool, 0));
  pool -= openingPaidPaise;
  const sorted = [...bills].sort((a, b) => a.date.localeCompare(b.date) || a.billNo.localeCompare(b.billNo));
  const out = sorted.map((b) => {
    const paidPaise = Math.min(b.totalPaise, Math.max(pool, 0));
    pool -= paidPaise;
    const balancePaise = b.totalPaise - paidPaise;
    return {
      ...b, paidPaise, balancePaise,
      status: (balancePaise <= 0 ? "Paid" : paidPaise > 0 ? "Partial" : "Unpaid") as BillAllocation["status"],
    };
  });
  const remainingPaise = Math.max(openingPaise, 0) - openingPaidPaise
    + out.reduce((s, b) => s + b.balancePaise, 0);
  return { bills: out, openingPaidPaise, remainingPaise };
}

export const linkStatusFor = (paidPaise: number, duePaise: number, current: string): string =>
  current === "cancelled" || current === "expired" ? current
  : paidPaise >= duePaise && duePaise > 0 ? "paid"
  : paidPaise > 0 ? "partial" : "active";

/** Cap a payment at the live balance; excess is refund-due, never collected. */
export const capAtBalance = (amountPaise: number, balancePaise: number) => ({
  collectPaise: Math.max(0, Math.min(amountPaise, balancePaise)),
  excessPaise: Math.max(0, amountPaise - Math.max(balancePaise, 0)),
});
