import { HttpError, money, numField, round2 } from "./security";

/**
 * Canonical purchase/commission calculation (server-side, single source of truth).
 * commissionPercent is a percent (0-100); commission is the derived amount.
 * Client-sent total/commission/netAmount are never trusted.
 */
export function computePurchaseAmounts(data: Record<string, unknown>) {
  const quantity = numField(data.quantity, "quantity", { exclusiveMin: true, max: 100000 });
  // Unsold stock line on a supplier bill: quantity only, zero value —
  // excluded from gross/commission/charges/net payable (not due now).
  if (data.lineType === "stock") {
    return {
      quantity: String(quantity), price: money(0), total: money(0),
      commissionPercent: "0", commission: money(0),
      marketFee: money(0), transport: money(0), iceCharges: money(0),
      boxCharges: money(0), netAmount: money(0),
    };
  }
  const price = numField(data.price, "price", { exclusiveMin: true, max: 10000000 });
  const commissionPercent = numField(data.commissionPercent ?? 0, "commissionPercent", { max: 100 });
  const charges = {
    marketFee: numField(data.marketFee ?? 0, "marketFee"),
    transport: numField(data.transport ?? 0, "transport"),
    iceCharges: numField(data.iceCharges ?? 0, "iceCharges"),
    boxCharges: numField(data.boxCharges ?? 0, "boxCharges"),
  };
  const total = round2(quantity * price);
  const commission = round2((total * commissionPercent) / 100);
  const chargesTotal = round2(Object.values(charges).reduce((a, b) => a + b, 0));
  if (commission + chargesTotal > total) {
    throw new HttpError(400, "Commission plus charges cannot exceed the purchase total");
  }
  return {
    quantity: String(quantity),
    price: money(price),
    total: money(total),
    commissionPercent: String(commissionPercent),
    commission: money(commission),
    marketFee: money(charges.marketFee),
    transport: money(charges.transport),
    iceCharges: money(charges.iceCharges),
    boxCharges: money(charges.boxCharges),
    netAmount: money(total - commission - chargesTotal),
  };
}

/** Ledger-derived customer balance: opening + sales − collections. */
export function ledgerBalance(opening: number, salesTotal: number, collectionsTotal: number): string {
  return money(opening + salesTotal - collectionsTotal);
}
