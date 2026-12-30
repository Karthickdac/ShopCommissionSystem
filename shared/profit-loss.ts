// Profit & Loss for a commission shop — pure, testable.
//
// Accounting basis (no double counting):
//   Sales revenue (goods sold to customers)
//   − Net payable to suppliers
//       = Gross purchases − Commission retained − Charges deducted
//         (market fee / transport / ice / box, deducted from supplier)
//   = Gross profit
//   − Operating expenses (expense module only; purchase charges above are
//     NOT counted again as expenses)
//   = Net profit / loss
//
// Collections and supplier payments are cash movements, not profit; they
// are reported separately as a cash view. Opening balances never count.

export const EXPENSE_CATEGORIES = [
  { key: "transport", en: "Transport", ta: "போக்குவரத்து", purchaseCharge: true },
  { key: "ice", en: "Ice", ta: "ஐஸ்", purchaseCharge: true },
  { key: "box_packing", en: "Box / Packing", ta: "பெட்டி / பேக்கிங்", purchaseCharge: true },
  { key: "market_fee", en: "Market Fee", ta: "சந்தை கட்டணம்", purchaseCharge: true },
  { key: "labour", en: "Labour / Wages", ta: "தொழிலாளர் / கூலி", purchaseCharge: false },
  { key: "rent", en: "Rent", ta: "வாடகை", purchaseCharge: false },
  { key: "electricity", en: "Electricity", ta: "மின்சாரம்", purchaseCharge: false },
  { key: "fuel", en: "Fuel", ta: "எரிபொருள்", purchaseCharge: false },
  { key: "vehicle_maintenance", en: "Vehicle Maintenance", ta: "வாகன பராமரிப்பு", purchaseCharge: false },
  { key: "food_tea", en: "Food / Tea", ta: "உணவு / தேநீர்", purchaseCharge: false },
  { key: "phone_internet", en: "Phone / Internet", ta: "தொலைபேசி / இணையம்", purchaseCharge: false },
  { key: "salary", en: "Salary", ta: "சம்பளம்", purchaseCharge: false },
  { key: "miscellaneous", en: "Miscellaneous", ta: "இதர செலவுகள்", purchaseCharge: false },
] as const;

export const PAYMENT_MODES = ["cash", "upi", "bank", "cheque"] as const;

export interface ProfitLossResult {
  salesRevenue: number; salesCount: number; grossPurchases: number; purchaseCount: number;
  commission: number; charges: { marketFee: number; transport: number; iceCharges: number; boxCharges: number };
  chargesTotal: number; netPayable: number; grossProfit: number; grossMarginPercent: number;
  operatingExpenses: number;
  expensesByCategory: Array<{ category: string; amount: number }>;
  expensesByPaymentMode: Array<{ paymentMode: string; amount: number }>;
  netProfit: number; marginPercent: number;
  cash: { collectionsReceived: number; supplierPaymentsPaid: number; expensesPaid: number; netCashFlow: number };
  dayWise: Array<{ date: string; sales: number; netPayable: number; expenses: number; grossProfit: number; netProfit: number }>;
  byBranch: Array<{ shopId: number; name: string; salesRevenue: number; netPayable: number; operatingExpenses: number; netProfit: number }>;
  topProducts: Array<{ id: number; name: string; amount: number; count: number }>;
  topCustomers: Array<{ id: number; name: string; amount: number; count: number }>;
  topSuppliers: Array<{ id: number; name: string; amount: number; count: number }>;
}

const n = (v: unknown) => {
  const x = typeof v === "number" ? v : parseFloat(String(v ?? "0"));
  return Number.isFinite(x) ? x : 0;
};
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export interface ProfitLossInput {
  sales: Array<{ total: unknown; saleDate: string | Date; customerId?: number; productId?: number; shopId?: number; billNo?: string }>;
  purchases: Array<{
    total: unknown; commission?: unknown; marketFee?: unknown; transport?: unknown;
    iceCharges?: unknown; boxCharges?: unknown; netAmount?: unknown;
    purchaseDate: string | Date; partyId?: number; productId?: number; shopId?: number;
    lineType?: string | null; isOwnSupplier?: boolean | null;
  }>;
  expenses: Array<{ amount: unknown; category: string; expenseDate: string | Date; paymentMode?: string; shopId?: number; status?: string }>;
  collections: Array<{ amount: unknown; collectionDate: string | Date; shopId?: number }>;
  supplierPayments: Array<{ amount: unknown; paymentDate: string | Date; shopId?: number }>;
  names?: {
    customers?: Record<number, string>;
    products?: Record<number, string>;
    parties?: Record<number, string>;
    branches?: Record<number, string>;
  };
}

const istDay = (d: string | Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(d));

function topBy<T>(rows: T[], key: (r: T) => number | undefined, amount: (r: T) => number, names?: Record<number, string>, limit = 5) {
  const map = new Map<number, { id: number; name: string; amount: number; count: number }>();
  for (const row of rows) {
    const id = key(row);
    if (id == null) continue;
    const cur = map.get(id) ?? { id, name: names?.[id] ?? `#${id}`, amount: 0, count: 0 };
    cur.amount = r2(cur.amount + amount(row));
    cur.count += 1;
    map.set(id, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.amount - a.amount).slice(0, limit);
}

export function computeProfitLoss(input: ProfitLossInput, _nested = false): ProfitLossResult {
  // Unsold stock lines are zero-value; the own supplier's internal bill is
  // excluded — its cost was already booked to the actual supplier when the
  // stock was transferred at a price. Counting it again double-counts.
  input = { ...input, purchases: input.purchases.filter((r) => r.lineType !== "stock" && !r.isOwnSupplier) };
  const salesRevenue = r2(input.sales.reduce((s, r) => s + n(r.total), 0));
  const grossPurchases = r2(input.purchases.reduce((s, r) => s + n(r.total), 0));
  const commission = r2(input.purchases.reduce((s, r) => s + n(r.commission), 0));
  const charges = {
    marketFee: r2(input.purchases.reduce((s, r) => s + n(r.marketFee), 0)),
    transport: r2(input.purchases.reduce((s, r) => s + n(r.transport), 0)),
    iceCharges: r2(input.purchases.reduce((s, r) => s + n(r.iceCharges), 0)),
    boxCharges: r2(input.purchases.reduce((s, r) => s + n(r.boxCharges), 0)),
  };
  const chargesTotal = r2(charges.marketFee + charges.transport + charges.iceCharges + charges.boxCharges);
  // Prefer stored netAmount; fall back to gross − commission − charges.
  const netPayable = r2(input.purchases.reduce((s, r) => {
    const stored = n(r.netAmount);
    const derived = n(r.total) - n(r.commission) - n(r.marketFee) - n(r.transport) - n(r.iceCharges) - n(r.boxCharges);
    return s + (stored !== 0 ? stored : derived);
  }, 0));
  const grossProfit = r2(salesRevenue - netPayable);

  const purchaseChargeKeys = new Set(EXPENSE_CATEGORIES.filter((c) => c.purchaseCharge).map((c) => c.key as string));
  // Purchase charges are already deducted in supplier net payable; counting
  // the same transport/ice/box/market-fee expense again double-counts.
  const approvedExpenses = input.expenses.filter((e) =>
    (!e.status || e.status === "approved") && !purchaseChargeKeys.has(e.category));
  const operatingExpenses = r2(approvedExpenses.reduce((s, r) => s + n(r.amount), 0));
  const expensesByCategory = Object.entries(
    approvedExpenses.reduce<Record<string, number>>((acc, e) => {
      acc[e.category] = r2((acc[e.category] ?? 0) + n(e.amount));
      return acc;
    }, {}),
  ).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  const expensesByPaymentMode = Object.entries(
    approvedExpenses.reduce<Record<string, number>>((acc, e) => {
      const mode = e.paymentMode || "cash";
      acc[mode] = r2((acc[mode] ?? 0) + n(e.amount));
      return acc;
    }, {}),
  ).map(([paymentMode, amount]) => ({ paymentMode, amount })).sort((a, b) => b.amount - a.amount);

  const netProfit = r2(grossProfit - operatingExpenses);
  const marginPercent = salesRevenue > 0 ? r2((netProfit / salesRevenue) * 100) : 0;
  const grossMarginPercent = salesRevenue > 0 ? r2((grossProfit / salesRevenue) * 100) : 0;

  const collectionsReceived = r2(input.collections.reduce((s, r) => s + n(r.amount), 0));
  const supplierPaymentsPaid = r2(input.supplierPayments.reduce((s, r) => s + n(r.amount), 0));
  const cash = {
    collectionsReceived,
    supplierPaymentsPaid,
    expensesPaid: operatingExpenses,
    netCashFlow: r2(collectionsReceived - supplierPaymentsPaid - operatingExpenses),
  };

  // Day-wise (IST) sales / net payable / expenses / net profit.
  const days = new Map<string, { date: string; sales: number; netPayable: number; expenses: number; grossProfit: number; netProfit: number }>();
  const day = (d: string | Date) => {
    const key = istDay(d);
    if (!days.has(key)) days.set(key, { date: key, sales: 0, netPayable: 0, expenses: 0, grossProfit: 0, netProfit: 0 });
    return days.get(key)!;
  };
  for (const s of input.sales) day(s.saleDate).sales = r2(day(s.saleDate).sales + n(s.total));
  for (const p of input.purchases) {
    const net = n(p.netAmount) !== 0
      ? n(p.netAmount)
      : n(p.total) - n(p.commission) - n(p.marketFee) - n(p.transport) - n(p.iceCharges) - n(p.boxCharges);
    day(p.purchaseDate).netPayable = r2(day(p.purchaseDate).netPayable + net);
  }
  for (const e of approvedExpenses) day(e.expenseDate).expenses = r2(day(e.expenseDate).expenses + n(e.amount));
  const dayWise = Array.from(days.values()).sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({
    ...d,
    grossProfit: r2(d.sales - d.netPayable),
    netProfit: r2(d.sales - d.netPayable - d.expenses),
  }));

  const branchIds = _nested ? new Set<number>() : new Set<number>([
    ...input.sales.map((r) => r.shopId), ...input.purchases.map((r) => r.shopId),
    ...approvedExpenses.map((r) => r.shopId),
  ].filter((x): x is number => typeof x === "number"));
  const byBranch: ProfitLossResult["byBranch"] = Array.from(branchIds).map((shopId) => {
    const sub = computeProfitLoss({
      sales: input.sales.filter((r) => r.shopId === shopId),
      purchases: input.purchases.filter((r) => r.shopId === shopId),
      expenses: input.expenses.filter((r) => r.shopId === shopId),
      collections: input.collections.filter((r) => r.shopId === shopId),
      supplierPayments: input.supplierPayments.filter((r) => r.shopId === shopId),
    }, true);
    return {
      shopId, name: input.names?.branches?.[shopId] ?? `Branch ${shopId}`,
      salesRevenue: sub.salesRevenue, netPayable: sub.netPayable,
      operatingExpenses: sub.operatingExpenses, netProfit: sub.netProfit,
    };
  }).sort((a, b) => b.netProfit - a.netProfit);

  return {
    salesRevenue, salesCount: new Set(input.sales.map((s) => s.billNo || `${s.saleDate}-${s.customerId}`)).size,
    grossPurchases, purchaseCount: input.purchases.length,
    commission, charges, chargesTotal, netPayable,
    grossProfit, grossMarginPercent,
    operatingExpenses, expensesByCategory, expensesByPaymentMode,
    netProfit, marginPercent,
    cash, dayWise, byBranch,
    topProducts: topBy(input.sales, (r) => r.productId, (r) => n(r.total), input.names?.products),
    topCustomers: topBy(input.sales, (r) => r.customerId, (r) => n(r.total), input.names?.customers),
    topSuppliers: topBy(input.purchases, (r) => r.partyId, (r) => n(r.commission), input.names?.parties),
  };
}

