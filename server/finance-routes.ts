import type { Express, Request, Response } from "express";
import multer from "multer";
import { and, desc, eq, gte, ilike, inArray, lt, or } from "drizzle-orm";
import { db } from "./db";
import {
  collections, customers, expenseCategories, expenses, parties, products,
  purchases, recurringExpenses, sales, shops, stockLosses, supplierPayments, tenants,
} from "@shared/schema";
import { EXPENSE_CATEGORIES, PAYMENT_MODES, computeProfitLoss } from "@shared/profit-loss";
import { getContext, errMessage, HttpError } from "./security";
import { writeAudit } from "./entitlements";
import { objectStorageService } from "./objectStorage";
import { expenseCategoryKeysForTrade } from "@shared/trade-types";
import { unbilledCostRows } from "@shared/supplier-bill";
import { purchaseVouchers } from "@shared/schema";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const MANAGER = ["admin", "manager", "super_admin", "superadmin"];

function scopeShopIds(req: Request): number[] {
  const ctx = getContext();
  const branch = String((req.query as any)?.branch ?? "");
  const bodyShop = (req.body as any)?.shopId;
  if (branch === "all" || (req.query as any)?.shopId === "all") return ctx?.accessibleShopIds ?? [];
  const wanted = branch ? parseInt(branch, 10) : bodyShop != null ? parseInt(String(bodyShop), 10) : ctx?.shopId;
  if (wanted && (ctx?.accessibleShopIds ?? []).includes(wanted)) return [wanted];
  return ctx?.shopId ? [ctx.shopId] : [];
}
const isManager = (req: Request) => {
  const ctx = getContext();
  return !!ctx?.isPlatformAdmin || MANAGER.includes(ctx?.role ?? "");
};
// IST inclusive [from,to] -> [start, endExclusive)
function istRange(from?: string, to?: string) {
  const now = new Date();
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
  const f = /^\d{4}-\d{2}-\d{2}$/.test(from ?? "") ? from! : istToday.slice(0, 8) + "01";
  const t = /^\d{4}-\d{2}-\d{2}$/.test(to ?? "") ? to! : istToday;
  const start = new Date(`${f}T00:00:00+05:30`);
  const end = new Date(new Date(`${t}T00:00:00+05:30`).getTime() + 86400000);
  return { from: f, to: t, start, end, days: Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000)) };
}

export async function seedExpenseCategories(shopId: number) {
  const existing = await db.select().from(expenseCategories).where(eq(expenseCategories.shopId, shopId));
  if (existing.length) return existing;
  const [shop] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
  const [tenant] = shop ? await db.select().from(tenants).where(eq(tenants.id, shop.tenantId)).limit(1) : [undefined];
  const allowed = new Set(expenseCategoryKeysForTrade((tenant as any)?.tradeType ?? shop?.businessType));
  await db.insert(expenseCategories).values(EXPENSE_CATEGORIES.filter((c) => allowed.has(c.key)).map((c) => ({
    shopId, key: c.key, nameEn: c.en, nameTa: c.ta, isPurchaseCharge: c.purchaseCharge,
  }))).onConflictDoNothing();
  return db.select().from(expenseCategories).where(eq(expenseCategories.shopId, shopId));
}

/** Generate due recurring expenses for a branch; idempotent per period. */
export async function generateRecurringExpenses(shopId: number, now = new Date()) {
  const templates = await db.select().from(recurringExpenses)
    .where(and(eq(recurringExpenses.shopId, shopId), eq(recurringExpenses.isActive, true)));
  const ist = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const [y, m, d] = ist.split("-").map(Number);
  let created = 0;
  for (const t of templates) {
   for (let back = 11; back >= 0; back--) {
    const base = new Date(Date.UTC(y, m - 1 - back, 1));
    const periodKey = `${base.getUTCFullYear()}-${String(base.getUTCMonth() + 1).padStart(2, "0")}`;
    if (back === 0 && d < Math.min(t.dayOfMonth, 28)) continue;
    // Don't backfill before the template existed.
    if (t.createdAt && periodKey < new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit"}).format(new Date(t.createdAt))) continue;
    const date = new Date(`${periodKey}-${String(Math.min(t.dayOfMonth, 28)).padStart(2, "0")}T09:00:00+05:30`);
    const inserted = await db.insert(expenses).values({
      shopId, categoryId: t.categoryId, category: t.category, amount: t.amount,
      expenseDate: date, paidTo: t.paidTo, paymentMode: t.paymentMode,
      notes: t.notes ? `Recurring: ${t.notes}` : "Recurring expense",
      status: "approved", recurringId: t.id, periodKey, createdBy: t.createdBy,
    }).onConflictDoNothing().returning({ id: expenses.id });
    if (inserted.length) {
      created += 1;
      await db.update(recurringExpenses).set({ lastGeneratedPeriod: periodKey, updatedAt: new Date() })
        .where(eq(recurringExpenses.id, t.id));
    }
   }
  }
  return created;
}

async function profitLossFor(shopIds: number[], start: Date, end: Date) {
  for (const id of shopIds) await generateRecurringExpenses(id).catch(() => 0);
  if (!shopIds.length) return computeProfitLoss({ sales: [], purchases: [], expenses: [], collections: [], supplierPayments: [] });
  const [saleRows, purchaseRows, expenseRows, collectionRows, paymentRows, lossRows, customerRows, productRows, partyRows, branchRows] =
    await Promise.all([
      db.select().from(sales).where(and(inArray(sales.shopId, shopIds), gte(sales.saleDate, start), lt(sales.saleDate, end))),
      db.select().from(purchases).where(and(inArray(purchases.shopId, shopIds), gte(purchases.purchaseDate, start), lt(purchases.purchaseDate, end))),
      db.select().from(expenses).where(and(inArray(expenses.shopId, shopIds), gte(expenses.expenseDate, start), lt(expenses.expenseDate, end))),
      db.select().from(collections).where(and(inArray(collections.shopId, shopIds), gte(collections.collectionDate, start), lt(collections.collectionDate, end))),
      db.select().from(supplierPayments).where(and(inArray(supplierPayments.shopId, shopIds), gte(supplierPayments.paymentDate, start), lt(supplierPayments.paymentDate, end))),
      db.select().from(stockLosses).where(and(inArray(stockLosses.shopId, shopIds), gte(stockLosses.lossDate, start), lt(stockLosses.lossDate, end))),
      db.select({ id: customers.id, name: customers.name, englishName: customers.englishName }).from(customers).where(inArray(customers.shopId, shopIds)),
      db.select({ id: products.id, name: products.tamilName, englishName: products.englishName }).from(products).where(inArray(products.shopId, shopIds)),
      db.select({ id: parties.id, name: parties.name, englishName: parties.name, isOwnSupplier: parties.isOwnSupplier }).from(parties).where(inArray(parties.shopId, shopIds)),
      db.select({ id: shops.id, name: shops.tamilName, englishName: shops.name }).from(shops).where(inArray(shops.id, shopIds)),
    ]);
  // Supplier bills linked to sales in this period count even when the
  // bill date falls outside the range (e.g. sale dated next market day,
  // bill saved today) — otherwise purchases show ₹0 and margin becomes
  // the whole sales amount.
  const linkedKeys = new Set(saleRows.filter((s: any) => s.isIncludedInSupplierBill && s.supplierBillDate)
    .map((s: any) => `${s.partyId}|${new Date(s.supplierBillDate).getTime()}`));
  let allPurchaseRows: any[] = purchaseRows;
  if (linkedKeys.size) {
    const partyIds = Array.from(new Set(saleRows.map((s: any) => s.partyId)));
    const linked = await db.select().from(purchases)
      .where(and(inArray(purchases.shopId, shopIds), inArray(purchases.partyId, partyIds)));
    const seen = new Set(purchaseRows.map((r: any) => r.id));
    allPurchaseRows = [...purchaseRows, ...linked.filter((r: any) =>
      !seen.has(r.id) && linkedKeys.has(`${r.partyId}|${new Date(r.purchaseDate).getTime()}`))];
  }
  // Sales whose supplier bill is not saved yet: estimate edit cost from
  // the purchase voucher price so margin is Sold − Edit, not all sales.
  const voucherRows = await db.select().from(purchaseVouchers)
    .where(inArray(purchaseVouchers.shopId, shopIds));
  const estimatedRows = unbilledCostRows({
    sales: saleRows, purchases: allPurchaseRows, vouchers: voucherRows,
    products: productRows.map((p: any) => ({ id: p.id, tamilName: p.name, englishName: p.englishName })),
  });
  const nameMap = (rows: Array<{ id: number; name: string; englishName?: string | null }>) =>
    Object.fromEntries(rows.map((r) => [r.id, r.englishName ? `${r.name} / ${r.englishName}` : r.name]));
  const ownPartyIds = new Set(partyRows.filter((r: any) => r.isOwnSupplier).map((r: any) => r.id));
  return computeProfitLoss({
    sales: saleRows,
    purchases: [...allPurchaseRows, ...estimatedRows].map((r: any) => ({ ...r, isOwnSupplier: ownPartyIds.has(r.partyId) })), expenses: expenseRows,
    collections: collectionRows, supplierPayments: paymentRows, stockLosses: lossRows,
    names: {
      customers: nameMap(customerRows), products: nameMap(productRows),
      parties: nameMap(partyRows), branches: nameMap(branchRows),
    },
  });
}

export function registerFinanceRoutes(app: Express) {
  // ---- Expense categories ----
  app.get("/api/expenses/categories", async (req, res) => {
    try {
      const shopIds = scopeShopIds(req);
      if (!shopIds.length) return res.json([]);
      // Seed defaults for every accessible branch the caller can see.
      const all = await Promise.all(shopIds.map((id) => seedExpenseCategories(id)));
      res.json(all.flat().filter((c) => c.isActive));
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.post("/api/expenses/categories", async (req, res) => {
    try {
      if (!isManager(req)) return res.status(403).json({ error: "Manager or admin access required" });
      const shopIds = scopeShopIds(req);
      const { nameEn, nameTa, isPurchaseCharge } = req.body ?? {};
      if (!shopIds.length || !nameEn || !nameTa) return res.status(400).json({ error: "English and Tamil names are required" });
      const key = String(nameEn).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || `cat_${Date.now()}`;
      const [row] = await db.insert(expenseCategories).values({
        shopId: shopIds[0], key, nameEn: String(nameEn), nameTa: String(nameTa),
        isPurchaseCharge: !!isPurchaseCharge,
      }).onConflictDoNothing().returning();
      if (!row) return res.status(409).json({ error: "Category already exists for this branch" });
      await writeAudit({ action: "expense_category.create", entityType: "expense_category", entityId: row.id, metadata: { key } });
      res.status(201).json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.patch("/api/expenses/categories/:id", async (req, res) => {
    try {
      if (!isManager(req)) return res.status(403).json({ error: "Manager or admin access required" });
      const id = parseInt(req.params.id, 10);
      const shopIds = getContext()?.accessibleShopIds ?? [];
      const { nameEn, nameTa, isActive, isPurchaseCharge } = req.body ?? {};
      const [row] = await db.update(expenseCategories).set({
        ...(nameEn ? { nameEn: String(nameEn) } : {}),
        ...(nameTa ? { nameTa: String(nameTa) } : {}),
        ...(isActive != null ? { isActive: !!isActive } : {}),
        ...(isPurchaseCharge != null ? { isPurchaseCharge: !!isPurchaseCharge } : {}),
      }).where(and(eq(expenseCategories.id, id), inArray(expenseCategories.shopId, shopIds))).returning();
      if (!row) return res.status(404).json({ error: "Category not found" });
      await writeAudit({ action: "expense_category.update", entityType: "expense_category", entityId: id });
      res.json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // ---- Expenses list / summary ----
  app.get("/api/expenses", async (req, res) => {
    try {
      const shopIds = scopeShopIds(req);
      if (!shopIds.length) return res.json({ expenses: [], summary: null });
      await Promise.all(shopIds.map((id) => generateRecurringExpenses(id).catch(() => 0)));
      const { from, to, start, end } = istRange(String(req.query.from ?? ""), String(req.query.to ?? ""));
      const conds: any[] = [inArray(expenses.shopId, shopIds), gte(expenses.expenseDate, start), lt(expenses.expenseDate, end)];
      if (req.query.category) conds.push(eq(expenses.category, String(req.query.category)));
      if (req.query.paymentMode) conds.push(eq(expenses.paymentMode, String(req.query.paymentMode) as any));
      if (req.query.status) conds.push(eq(expenses.status, String(req.query.status) as any));
      const search = String(req.query.search ?? "").trim();
      if (search) conds.push(or(ilike(expenses.paidTo, `%${search}%`), ilike(expenses.notes, `%${search}%`), ilike(expenses.billNo, `%${search}%`)));
      const rows = await db.select().from(expenses).where(and(...conds))
        .orderBy(desc(expenses.expenseDate), desc(expenses.id)); // summary over full range; list sliced below
      const approved = rows.filter((r) => r.status === "approved");
      const sum = (list: typeof rows) => Math.round(list.reduce((s, r) => s + parseFloat(r.amount), 0) * 100) / 100;
      const group = (key: (r: (typeof rows)[number]) => string) =>
        Object.entries(approved.reduce<Record<string, number>>((a, r) => { a[key(r)] = Math.round(((a[key(r)] ?? 0) + parseFloat(r.amount)) * 100) / 100; return a; }, {}))
          .map(([k, amount]) => ({ key: k, amount })).sort((a, b) => b.amount - a.amount);
      // Today / this month totals (IST) for dashboard cards.
      const today = istRange(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()),
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()));
      const month = istRange(undefined, undefined);
      const [todayRows, monthRows] = await Promise.all([
        db.select({ amount: expenses.amount }).from(expenses).where(and(inArray(expenses.shopId, shopIds), eq(expenses.status, "approved"), gte(expenses.expenseDate, today.start), lt(expenses.expenseDate, today.end))),
        db.select({ amount: expenses.amount }).from(expenses).where(and(inArray(expenses.shopId, shopIds), eq(expenses.status, "approved"), gte(expenses.expenseDate, month.start), lt(expenses.expenseDate, month.end))),
      ]);
      res.json({
        from, to, expenses: rows.slice(0, 1000),
        summary: {
          total: sum(approved), count: rows.length, pendingCount: rows.filter((r) => r.status === "pending").length,
          todayTotal: Math.round(todayRows.reduce((s, r) => s + parseFloat(r.amount), 0) * 100) / 100,
          monthTotal: Math.round(monthRows.reduce((s, r) => s + parseFloat(r.amount), 0) * 100) / 100,
          byCategory: group((r) => r.category),
          byPaymentMode: group((r) => r.paymentMode),
          byBranch: group((r) => String(r.shopId)),
        },
      });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  const parseExpense = (req: Request) => {
    const b = req.body ?? {};
    const amount = parseFloat(String(b.amount ?? ""));
    if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, "Enter a valid amount greater than zero");
    if (!b.category) throw new HttpError(400, "Select a category");
    const mode = PAYMENT_MODES.includes(b.paymentMode) ? b.paymentMode : "cash";
    const date = b.expenseDate ? new Date(String(b.expenseDate).length === 10 ? `${b.expenseDate}T09:00:00+05:30` : b.expenseDate) : new Date();
    if (Number.isNaN(date.getTime())) throw new HttpError(400, "Enter a valid date");
    return {
      category: String(b.category), categoryId: b.categoryId ? parseInt(String(b.categoryId), 10) : null,
      amount: amount.toFixed(2), expenseDate: date, paidTo: b.paidTo ? String(b.paidTo) : null,
      paymentMode: mode, billNo: b.billNo ? String(b.billNo) : null,
      notes: b.notes ? String(b.notes) : null,
      attachmentUrl: b.attachmentUrl ? String(b.attachmentUrl) : null,
      attachmentName: b.attachmentName ? String(b.attachmentName) : null,
    };
  };

  app.post("/api/expenses", async (req, res) => {
    try {
      const shopIds = scopeShopIds(req);
      if (!shopIds.length) return res.status(400).json({ error: "Select a branch" });
      const data = parseExpense(req);
      // Non-managers need admin approval; managers/admins auto-approve.
      const status = isManager(req) ? "approved" : "pending";
      const [row] = await db.insert(expenses).values({
        ...data, shopId: shopIds[0], status, createdBy: getContext()?.userId ?? null,
        approvedBy: status === "approved" ? getContext()?.userId ?? null : null,
      }).returning();
      await writeAudit({ action: "expense.create", entityType: "expense", entityId: row.id, metadata: { category: row.category, amount: row.amount, status } });
      res.status(201).json(row);
    } catch (e) { res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) }); }
  });
  app.patch("/api/expenses/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const shopIds = getContext()?.accessibleShopIds ?? [];
      const [existing] = await db.select().from(expenses)
        .where(and(eq(expenses.id, id), inArray(expenses.shopId, shopIds)));
      if (!existing) return res.status(404).json({ error: "Expense not found" });
      if (req.body?.status && ["approved", "rejected"].includes(req.body.status)) {
        if (!isManager(req)) return res.status(403).json({ error: "Manager or admin approval required" });
        const [row] = await db.update(expenses).set({
          status: req.body.status, approvedBy: getContext()?.userId ?? null, updatedAt: new Date(),
        }).where(eq(expenses.id, id)).returning();
        await writeAudit({ action: `expense.${req.body.status}`, entityType: "expense", entityId: id });
        return res.json(row);
      }
      if (!isManager(req) && existing.createdBy !== getContext()?.userId)
        return res.status(403).json({ error: "You can edit only your own expenses" });
      const data = parseExpense({ body: { ...existing, ...req.body, amount: req.body?.amount ?? existing.amount, category: req.body?.category ?? existing.category, expenseDate: req.body?.expenseDate ?? existing.expenseDate } } as Request);
      const resetApproval = !isManager(req) && existing.status === "approved";
      const [row] = await db.update(expenses).set({ ...data, updatedAt: new Date(),
        ...(resetApproval ? { status: "pending" as const, approvedBy: null } : {}) })
        .where(eq(expenses.id, id)).returning();
      await writeAudit({ action: "expense.update", entityType: "expense", entityId: id, metadata: { amount: row.amount } });
      res.json(row);
    } catch (e) { res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) }); }
  });
  app.delete("/api/expenses/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const shopIds = getContext()?.accessibleShopIds ?? [];
      const deleted = await db.delete(expenses)
        .where(and(eq(expenses.id, id), inArray(expenses.shopId, shopIds))).returning({ id: expenses.id });
      if (!deleted.length) return res.status(404).json({ error: "Expense not found" });
      await writeAudit({ action: "expense.delete", entityType: "expense", entityId: id });
      res.json({ success: true });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.post("/api/expenses/attachment", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No file uploaded" });
      const ok = ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(req.file.mimetype);
      if (!ok) return res.status(400).json({ error: "Only JPG, PNG, WebP or PDF attachments are allowed" });
      const url = await objectStorageService.uploadExpenseAttachment(req.file.buffer, req.file.originalname, req.file.mimetype);
      res.json({ url, name: req.file.originalname, storage: process.env.S3_BUCKET || process.env.OBJECT_STORAGE_BUCKET ? "s3" : "local-ephemeral" });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // ---- Recurring expenses ----
  app.get("/api/expenses/recurring", async (req, res) => {
    try {
      const shopIds = scopeShopIds(req);
      if (!shopIds.length) return res.json([]);
      res.json(await db.select().from(recurringExpenses)
        .where(inArray(recurringExpenses.shopId, shopIds)).orderBy(desc(recurringExpenses.id)));
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.post("/api/expenses/recurring", async (req, res) => {
    try {
      if (!isManager(req)) return res.status(403).json({ error: "Manager or admin access required" });
      const shopIds = scopeShopIds(req);
      const b = req.body ?? {};
      const amount = parseFloat(String(b.amount ?? ""));
      if (!shopIds.length || !b.category || !Number.isFinite(amount) || amount <= 0)
        return res.status(400).json({ error: "Category and valid amount are required" });
      const [row] = await db.insert(recurringExpenses).values({
        shopId: shopIds[0], category: String(b.category),
        categoryId: b.categoryId ? parseInt(String(b.categoryId), 10) : null,
        amount: amount.toFixed(2), dayOfMonth: Math.min(28, Math.max(1, parseInt(String(b.dayOfMonth ?? 1), 10) || 1)),
        paidTo: b.paidTo ? String(b.paidTo) : null,
        paymentMode: PAYMENT_MODES.includes(b.paymentMode) ? b.paymentMode : "cash",
        notes: b.notes ? String(b.notes) : null, createdBy: getContext()?.userId ?? null,
      }).returning();
      const generated = await generateRecurringExpenses(shopIds[0]).catch(() => 0);
      await writeAudit({ action: "recurring_expense.create", entityType: "recurring_expense", entityId: row.id });
      res.status(201).json({ ...row, generatedNow: generated });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.patch("/api/expenses/recurring/:id", async (req, res) => {
    try {
      if (!isManager(req)) return res.status(403).json({ error: "Manager or admin access required" });
      const id = parseInt(req.params.id, 10);
      const shopIds = getContext()?.accessibleShopIds ?? [];
      const [row] = await db.update(recurringExpenses).set({
        ...(req.body?.isActive != null ? { isActive: !!req.body.isActive } : {}),
        ...(req.body?.amount ? { amount: parseFloat(String(req.body.amount)).toFixed(2) } : {}),
        updatedAt: new Date(),
      }).where(and(eq(recurringExpenses.id, id), inArray(recurringExpenses.shopId, shopIds))).returning();
      if (!row) return res.status(404).json({ error: "Recurring expense not found" });
      res.json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // ---- Profit & Loss ----
  app.get("/api/reports/profit-loss", async (req, res) => {
    try {
      const shopIds = scopeShopIds(req);
      const { from, to, start, end, days } = istRange(String(req.query.from ?? ""), String(req.query.to ?? ""));
      const prevEnd = start;
      const prevStart = new Date(start.getTime() - days * 86400000);
      const fmt = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
      const [current, previous, branchRows] = await Promise.all([
        profitLossFor(shopIds, start, end),
        profitLossFor(shopIds, prevStart, prevEnd),
        shopIds.length
          ? db.select({ id: shops.id, name: shops.tamilName, englishName: shops.name }).from(shops).where(inArray(shops.id, shopIds))
          : Promise.resolve([]),
      ]);
      res.json({
        from, to, branch: String(req.query.branch ?? shopIds[0] ?? "all"), shopIds, branches: branchRows,
        previousPeriod: { from: fmt(prevStart), to: fmt(new Date(prevEnd.getTime() - 86400000)) },
        current, previous,
        formula: "Profit = Margin (Sold - Edit) + Total commission + Other charges (market/transport/ice/box). Overall P&L = Profit - Expenses - Shop-borne stock loss (supplier-borne loss deducts supplier payable, no shop loss). Collections/supplier payments are cash view only; opening balances excluded.",
      });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
}
