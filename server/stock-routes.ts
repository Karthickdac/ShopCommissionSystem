import type { Express, Request, Response } from "express";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "./db";
import {
  parties, products, purchases, purchaseVouchers, sales, shops,
  stockLosses, stockMovements, stockSettings, stockTransfers,
} from "@shared/schema";
import { buildStockEntries, closingQty, retainedFromVouchers, summariseStock, unsoldRemaining, MANUAL_MOVEMENT_SIGNS } from "@shared/stock";
import { computePurchaseAmounts } from "./money";
import { getContext, errMessage, HttpError, idempotencyKeyFrom } from "./security";
import { writeAudit } from "./entitlements";

const MANAGE_ROLES = ["admin", "manager", "purchase"];
const SETTINGS_ROLES = ["admin", "manager"];

function scopeShopIds(req: Request): number[] {
  const ctx = getContext();
  const branch = String((req.query as any)?.branch ?? (req.body as any)?.branch ?? "");
  if (branch === "all") return ctx?.accessibleShopIds ?? [];
  const wanted = branch ? parseInt(branch, 10) : ctx?.shopId;
  if (wanted && (ctx?.accessibleShopIds ?? []).includes(wanted)) return [wanted];
  return ctx?.shopId ? [ctx.shopId] : [];
}
const canManage = () => {
  const ctx = getContext();
  return !!ctx?.isPlatformAdmin || MANAGE_ROLES.includes(ctx?.role ?? "");
};
const canSettings = () => {
  const ctx = getContext();
  return !!ctx?.isPlatformAdmin || SETTINGS_ROLES.includes(ctx?.role ?? "");
};

export async function getStockSettings(tenantId: number | null) {
  if (!tenantId) return { enabled: true, allowNegative: true };
  const [row] = await db.select().from(stockSettings)
    .where(eq(stockSettings.tenantId, tenantId)).limit(1);
  return row ? { enabled: row.enabled, allowNegative: row.allowNegative }
    : { enabled: true, allowNegative: true };
}

async function loadEntries(shopIds: number[], productId?: number) {
  if (!shopIds.length) return { entries: [], productRows: [], partyRows: [], branchRows: [], purchaseRows: [] as any[] };
  // Column-pruned selects (stock derivation needs few fields; SELECT * over
  // full history was the dashboard/stock bottleneck) + optional single-
  // product scope for the sale guard / ledger.
  const prod = (col: any) => productId ? eq(col, productId) : undefined;
  const where = (...c: any[]) => and(...c.filter(Boolean));
  const [voucherRows, purchaseRows, saleRows, manualRows, lossRows, productRows, partyRows, branchRows] =
    await Promise.all([
      db.select({ id: purchaseVouchers.id, shopId: purchaseVouchers.shopId, partyId: purchaseVouchers.partyId,
          productId: purchaseVouchers.productId, estimatedQuantity: purchaseVouchers.estimatedQuantity,
          estimatedPrice: purchaseVouchers.estimatedPrice, voucherDate: purchaseVouchers.voucherDate,
          isActive: purchaseVouchers.isActive })
        .from(purchaseVouchers).where(where(inArray(purchaseVouchers.shopId, shopIds), prod(purchaseVouchers.productId))),
      db.select({ id: purchases.id, shopId: purchases.shopId, partyId: purchases.partyId,
          productId: purchases.productId, quantity: purchases.quantity, wastageQuantity: purchases.wastageQuantity,
          unit: purchases.unit, price: purchases.price, purchaseDate: purchases.purchaseDate,
          billNumber: purchases.billNumber, lineType: purchases.lineType })
        .from(purchases).where(where(inArray(purchases.shopId, shopIds), prod(purchases.productId))),
      db.select({ id: sales.id, shopId: sales.shopId, partyId: sales.partyId,
          productId: sales.productId, quantity: sales.quantity, wastageQuantity: sales.wastageQuantity,
          unit: sales.unit, price: sales.price, saleDate: sales.saleDate, billNo: sales.billNo })
        .from(sales).where(where(inArray(sales.shopId, shopIds), prod(sales.productId))),
      db.select({ id: stockMovements.id, shopId: stockMovements.shopId, productId: stockMovements.productId,
          partyId: stockMovements.partyId, stockType: stockMovements.stockType,
          movementType: stockMovements.movementType, quantity: stockMovements.quantity,
          unit: stockMovements.unit, rate: stockMovements.rate, movementDate: stockMovements.movementDate,
          refNo: stockMovements.refNo, notes: stockMovements.notes })
        .from(stockMovements).where(where(inArray(stockMovements.shopId, shopIds), prod(stockMovements.productId))),
      db.select({ id: stockLosses.id, shopId: stockLosses.shopId, stockPurchaseId: stockLosses.stockPurchaseId,
          quantity: stockLosses.quantity, status: stockLosses.status })
        .from(stockLosses).where(where(inArray(stockLosses.shopId, shopIds), prod(stockLosses.productId))),
      db.select({ id: products.id, shopId: products.shopId, tamilName: products.tamilName,
          englishName: products.englishName, price: products.price, unit: products.unit,
          reorderLevel: products.reorderLevel, isActive: products.isActive })
        .from(products).where(inArray(products.shopId, shopIds)),
      db.select({ id: parties.id, name: parties.name, shopId: parties.shopId, isOwnSupplier: parties.isOwnSupplier })
        .from(parties).where(inArray(parties.shopId, shopIds)),
      db.select({ id: shops.id, name: shops.name, tamilName: shops.tamilName })
        .from(shops).where(inArray(shops.id, shopIds)),
    ]);
  const unitByProduct = new Map(productRows.map((p) => [p.id, p.unit]));
  const entries = buildStockEntries({
    vouchers: voucherRows, purchases: purchaseRows, sales: saleRows, manual: manualRows, losses: lossRows,
    ownPartyIds: partyRows.filter((p: any) => p.isOwnSupplier).map((p: any) => p.id),
    productUnit: (pid) => unitByProduct.get(pid) || "kg",
  });
  return { entries, productRows, partyRows, branchRows, purchaseRows };
}

/** Negative-stock guard for sale creation (POS/Individual/Bulk all POST /api/sales). */
export async function assertStockForSale(shopId: number, productId: number, quantity: number, wastage = 0, idempotencyKey?: string | null) {
  const ctx = getContext();
  const settings = await getStockSettings(ctx?.tenantId ?? null);
  if (!settings.enabled || settings.allowNegative) return;
  if (idempotencyKey) { // retry of an already-saved sale line: never block
    const [existing] = await db.select({ id: sales.id }).from(sales)
      .where(and(eq(sales.shopId, shopId), eq(sales.idempotencyKey, idempotencyKey))).limit(1);
    if (existing) return;
  }
  const { entries } = await loadEntries([shopId], productId);
  const available = closingQty(entries, shopId, productId);
  if (available + 0.0005 < quantity + wastage) {
    throw new HttpError(409,
      `Insufficient stock: ${available} available, sale needs ${quantity + wastage}. Add opening/purchase stock or allow negative stock in Stock settings.`,
      "INSUFFICIENT_STOCK");
  }
}

export function registerStockRoutes(app: Express) {
  app.get("/api/stock/settings", async (_req, res) => {
    try { res.json(await getStockSettings(getContext()?.tenantId ?? null)); }
    catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.put("/api/stock/settings", async (req, res) => {
    try {
      if (!canSettings()) return res.status(403).json({ error: "Admin/manager only" });
      const tenantId = getContext()?.tenantId;
      if (!tenantId) return res.status(400).json({ error: "Select a shop first" });
      const values = {
        tenantId,
        enabled: req.body?.enabled !== false,
        allowNegative: req.body?.allowNegative !== false,
        updatedBy: getContext()?.userId ?? null,
        updatedAt: new Date(),
      };
      await db.insert(stockSettings).values(values)
        .onConflictDoUpdate({ target: stockSettings.tenantId, set: values });
      await writeAudit({ action: "stock.settings_changed", entityType: "stock_settings",
        entityId: tenantId, metadata: { enabled: values.enabled, allowNegative: values.allowNegative }, ip: req.ip });
      res.json({ enabled: values.enabled, allowNegative: values.allowNegative });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // Product-wise branch stock. ?branch=all|id &from=YYYY-MM-DD&to=YYYY-MM-DD
  app.get("/api/stock/summary", async (req, res) => {
    try {
      const shopIds = scopeShopIds(req);
      const settings = await getStockSettings(getContext()?.tenantId ?? null);
      const { entries, productRows, branchRows } = await loadEntries(shopIds);
      const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.from ?? "")) ? String(req.query.from) : undefined;
      const to = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.to ?? "")) ? String(req.query.to) : undefined;
      const productById = new Map(productRows.map((p) => [p.id, p]));
      const branchById = new Map(branchRows.map((b) => [b.id, b]));
      let rows = summariseStock(entries, {
        from, to,
        reorderLevel: (pid) => parseFloat(String(productById.get(pid)?.reorderLevel ?? 0)) || 0,
        productRate: (pid) => parseFloat(String(productById.get(pid)?.price ?? 0)) || 0,
      });
      // Include products with no movements yet (opening stock entry point).
      const seen = new Set(rows.map((r) => `${r.shopId}|${r.productId}`));
      for (const p of productRows) {
        if (seen.has(`${p.shopId}|${p.id}`)) continue;
        const reorder = parseFloat(String(p.reorderLevel ?? 0)) || 0;
        rows.push({
          shopId: p.shopId, productId: p.id, unit: p.unit, opening: 0, stockIn: 0,
          stockOut: 0, wastage: 0, closing: 0, ownClosing: 0, supplierLotClosing: 0,
          rate: parseFloat(String(p.price)) || 0, value: 0, lowStock: reorder > 0,
        });
      }
      // Archived/replaced products never show in stock (e.g. old Ayilai
      // 1 kg) — their history stays in bills, not in closing stock.
      rows = rows.filter((r) => (productById.get(r.productId) as any)?.isActive !== false);
      rows = rows.map((r) => ({
        ...r,
        productName: productById.get(r.productId)?.englishName ?? "",
        productNameTa: productById.get(r.productId)?.tamilName ?? "",
        branchName: branchById.get(r.shopId)?.name ?? "",
        branchNameTa: branchById.get(r.shopId)?.tamilName ?? "",
        reorderLevel: parseFloat(String(productById.get(r.productId)?.reorderLevel ?? 0)) || 0,
      })).sort((a, b) => a.productName.localeCompare(b.productName));
      res.json({
        settings, rows,
        totals: {
          products: rows.length,
          lowStock: rows.filter((r) => r.lowStock).length,
          negative: rows.filter((r) => r.closing < 0).length,
          value: Math.round(rows.reduce((s, r) => s + r.value, 0) * 100) / 100,
        },
      });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // Stock ledger for one product (running balance), optional date range.
  app.get("/api/stock/ledger/:productId", async (req, res) => {
    try {
      const productId = parseInt(req.params.productId, 10);
      const shopIds = scopeShopIds(req);
      const { entries, partyRows, branchRows } = await loadEntries(shopIds, productId);
      const partyById = new Map(partyRows.map((p) => [p.id, p.name]));
      const branchById = new Map(branchRows.map((b) => [b.id, b.name]));
      const from = String(req.query.from ?? "");
      const to = String(req.query.to ?? "");
      let balance = 0;
      const rows = entries.filter((e) => e.productId === productId).map((e) => {
        balance = Math.round((balance + e.quantity) * 1000) / 1000;
        return { ...e, balance, partyName: e.partyId ? partyById.get(e.partyId) ?? "" : "",
          branchName: branchById.get(e.shopId) ?? "" };
      }).filter((e) => {
        const day = new Date(e.date).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
        return (!from || day >= from) && (!to || day <= to);
      });
      res.json({ rows, closing: balance });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // Manual movement: opening / wastage / shortage / adjustment / return.
  app.post("/api/stock/movements", async (req, res) => {
    try {
      if (!canManage()) return res.status(403).json({ error: "Admin/manager/purchase only" });
      const shopIds = scopeShopIds(req);
      const shopId = parseInt(String(req.body?.shopId ?? shopIds[0] ?? ""), 10);
      if (!shopIds.includes(shopId)) return res.status(403).json({ error: "Branch not accessible" });
      const productId = parseInt(String(req.body?.productId ?? ""), 10);
      const movementType = String(req.body?.movementType ?? "");
      const sign = MANUAL_MOVEMENT_SIGNS[movementType];
      const qty = Math.abs(parseFloat(String(req.body?.quantity ?? "")));
      if (!productId || !sign || !Number.isFinite(qty) || qty <= 0) {
        return res.status(400).json({ error: "Product, movement type and quantity are required" });
      }
      const [product] = await db.select().from(products)
        .where(and(eq(products.id, productId), eq(products.shopId, shopId))).limit(1);
      if (!product) return res.status(400).json({ error: "Product not in this branch" });
      const date = req.body?.movementDate ? new Date(req.body.movementDate) : new Date();
      if (isNaN(date.getTime())) return res.status(400).json({ error: "Invalid date" });
      const idempotencyKey = idempotencyKeyFrom(req);
      if (idempotencyKey) {
        const [existing] = await db.select().from(stockMovements)
          .where(and(eq(stockMovements.shopId, shopId), eq(stockMovements.idempotencyKey, idempotencyKey))).limit(1);
        if (existing) return res.status(201).json(existing);
      }
      const [row] = await db.insert(stockMovements).values({
        shopId, productId,
        partyId: req.body?.partyId ? parseInt(String(req.body.partyId), 10) : null,
        stockType: req.body?.stockType === "supplier_lot" ? "supplier_lot" : "own",
        movementType: movementType as any,
        quantity: String(sign * qty),
        unit: String(req.body?.unit || product.unit),
        rate: String(parseFloat(String(req.body?.rate ?? product.price)) || 0),
        movementDate: date,
        refNo: req.body?.refNo ? String(req.body.refNo) : null,
        notes: req.body?.notes ? String(req.body.notes) : null,
        idempotencyKey,
        createdBy: getContext()?.userId ?? null,
      }).returning();
      await writeAudit({ action: `stock.${movementType}`, entityType: "stock_movement",
        entityId: row.id, metadata: { shopId, productId, quantity: row.quantity }, ip: req.ip });
      res.status(201).json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.delete("/api/stock/movements/:id", async (req, res) => {
    try {
      if (!canManage()) return res.status(403).json({ error: "Admin/manager/purchase only" });
      const id = parseInt(req.params.id, 10);
      const shopIds = getContext()?.accessibleShopIds ?? [];
      const [row] = await db.select().from(stockMovements).where(eq(stockMovements.id, id)).limit(1);
      if (!row || !shopIds.includes(row.shopId)) return res.status(404).json({ error: "Movement not found" });
      const [linkedLoss] = await db.select({ id: stockLosses.id }).from(stockLosses)
        .where(and(eq(stockLosses.movementId, id), eq(stockLosses.status, "active"))).limit(1);
      if (linkedLoss) {
        return res.status(409).json({ error: "Reverse the rotten/waste stock loss instead of deleting its movement" });
      }
      if (row.transferGroup?.startsWith("OWN-TRF-")) {
        return res.status(409).json({ error: "Reverse the unsold-stock transfer instead of deleting its stock movement" });
      }
      // Transfer legs delete together so branches never drift apart.
      if (row.transferGroup) {
        await db.delete(stockMovements).where(eq(stockMovements.transferGroup, row.transferGroup));
      } else {
        await db.delete(stockMovements).where(eq(stockMovements.id, id));
      }
      await writeAudit({ action: "stock.movement_deleted", entityType: "stock_movement",
        entityId: id, metadata: { shopId: row.shopId, productId: row.productId, quantity: row.quantity }, ip: req.ip });
      res.json({ success: true });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // Branch transfer: paired out/in legs. Product master is per-branch, so
  // the destination product is matched by English name (created if missing).
  app.post("/api/stock/transfer", async (req, res) => {
    try {
      if (!canManage()) return res.status(403).json({ error: "Admin/manager/purchase only" });
      const accessible = getContext()?.accessibleShopIds ?? [];
      const fromShopId = parseInt(String(req.body?.fromShopId ?? ""), 10);
      const toShopId = parseInt(String(req.body?.toShopId ?? ""), 10);
      const productId = parseInt(String(req.body?.productId ?? ""), 10);
      const qty = Math.abs(parseFloat(String(req.body?.quantity ?? "")));
      if (!accessible.includes(fromShopId) || !accessible.includes(toShopId) || fromShopId === toShopId) {
        return res.status(400).json({ error: "Choose two different accessible branches" });
      }
      if (!productId || !Number.isFinite(qty) || qty <= 0) {
        return res.status(400).json({ error: "Product and quantity are required" });
      }
      const [product] = await db.select().from(products)
        .where(and(eq(products.id, productId), eq(products.shopId, fromShopId))).limit(1);
      if (!product) return res.status(400).json({ error: "Product not in source branch" });
      const settings = await getStockSettings(getContext()?.tenantId ?? null);
      if (settings.enabled && !settings.allowNegative) {
        const { entries } = await loadEntries([fromShopId]);
        if (closingQty(entries, fromShopId, productId) + 0.0005 < qty) {
          return res.status(409).json({ error: "Insufficient stock in source branch" });
        }
      }
      const destProducts = await db.select().from(products).where(eq(products.shopId, toShopId));
      let dest = destProducts.find((p) =>
        p.englishName.trim().toLowerCase() === product.englishName.trim().toLowerCase());
      if (!dest) {
        [dest] = await db.insert(products).values({
          shopId: toShopId, tamilName: product.tamilName, englishName: product.englishName,
          price: product.price, unit: product.unit, category: product.category,
          reorderLevel: product.reorderLevel,
        }).returning();
      }
      const group = `TRF-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
      const date = req.body?.movementDate ? new Date(req.body.movementDate) : new Date();
      const stockType = req.body?.stockType === "supplier_lot" ? "supplier_lot" : "own";
      const legs = await db.insert(stockMovements).values([
        { shopId: fromShopId, productId, stockType: stockType as any, movementType: "transfer_out" as const,
          quantity: String(-qty), unit: product.unit, rate: product.price, movementDate: date,
          refNo: group, transferGroup: group, notes: req.body?.notes || null,
          createdBy: getContext()?.userId ?? null },
        { shopId: toShopId, productId: dest.id, stockType: stockType as any, movementType: "transfer_in" as const,
          quantity: String(qty), unit: product.unit, rate: product.price, movementDate: date,
          refNo: group, transferGroup: group, notes: req.body?.notes || null,
          createdBy: getContext()?.userId ?? null },
      ]).returning();
      await writeAudit({ action: "stock.transfer", entityType: "stock_movement",
        entityId: group, metadata: { fromShopId, toShopId, productId, quantity: qty }, ip: req.ip });
      res.status(201).json({ transferGroup: group, legs });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // Low-stock / reorder level per product.
  app.put("/api/stock/reorder/:productId", async (req, res) => {
    try {
      if (!canManage()) return res.status(403).json({ error: "Admin/manager/purchase only" });
      const productId = parseInt(req.params.productId, 10);
      const level = Math.max(0, parseFloat(String(req.body?.reorderLevel ?? 0)) || 0);
      const shopIds = getContext()?.accessibleShopIds ?? [];
      const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
      if (!product || !shopIds.includes(product.shopId)) return res.status(404).json({ error: "Product not found" });
      const [updated] = await db.update(products).set({ reorderLevel: String(level) })
        .where(eq(products.id, productId)).returning();
      res.json(updated);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  // ---- Unsold stock on supplier bills + transfer to own supplier --------
  async function unsoldData(shopIds: number[]) {
    const [purchaseRows, transferRows, lossRows, productRows, partyRows, voucherRows, saleRows] = await Promise.all([
      db.select().from(purchases).where(inArray(purchases.shopId, shopIds)),
      db.select().from(stockTransfers).where(inArray(stockTransfers.shopId, shopIds)),
      db.select().from(stockLosses).where(inArray(stockLosses.shopId, shopIds)),
      db.select().from(products).where(inArray(products.shopId, shopIds)),
      db.select().from(parties).where(inArray(parties.shopId, shopIds)),
      db.select().from(purchaseVouchers).where(inArray(purchaseVouchers.shopId, shopIds)),
      db.select().from(sales).where(inArray(sales.shopId, shopIds)),
    ]);
    const remaining = unsoldRemaining(purchaseRows as any, transferRows as any, lossRows as any);
    const productById = new Map(productRows.map((p) => [p.id, p]));
    const partyById = new Map(partyRows.map((p) => [p.id, p]));
    const unsold = purchaseRows.filter((p: any) => p.lineType === "stock").map((p: any) => ({
      id: p.id, shopId: p.shopId, partyId: p.partyId,
      partyName: partyById.get(p.partyId)?.name ?? "",
      productId: p.productId,
      productName: productById.get(p.productId)?.englishName ?? "",
      productNameTa: productById.get(p.productId)?.tamilName ?? "",
      quantity: parseFloat(p.quantity), remaining: remaining.get(p.id) ?? 0,
      unit: p.unit || productById.get(p.productId)?.unit || "kg",
      billNumber: p.billNumber, billDate: new Date(p.purchaseDate).toISOString(),
      suggestedRate: (() => {
        const sold = purchaseRows.filter((x: any) => x.shopId === p.shopId && x.partyId === p.partyId
          && x.productId === p.productId && x.lineType === "sold" && parseFloat(x.price) > 0)
          .sort((a: any, b: any) => String(b.purchaseDate).localeCompare(String(a.purchaseDate)));
        return sold.length ? parseFloat(sold[0].price) : 0;
      })(),
    })).sort((a, b) => b.billDate.localeCompare(a.billDate));
    // Retained stock derived from purchase vouchers minus sales, per
    // supplier+product — shows even before a supplier bill stock line
    // exists. Explicit stock lines above are part of the same remainder,
    // so only the derived extra is appended (no double count).
    const activeProductIds = new Set(productRows.filter((p: any) => p.isActive !== false).map((p: any) => p.id));
    const retained = retainedFromVouchers({
      vouchers: voucherRows, sales: saleRows, purchases: purchaseRows,
      transfers: transferRows, losses: lossRows,
    }).filter((g) => g.derivedRemaining > 0 && activeProductIds.has(g.productId));
    retained.forEach((g, i) => {
      unsold.push({
        id: -(i + 1), shopId: g.shopId, partyId: g.partyId,
        partyName: partyById.get(g.partyId)?.name ?? "",
        productId: g.productId,
        productName: productById.get(g.productId)?.englishName ?? "",
        productNameTa: productById.get(g.productId)?.tamilName ?? "",
        quantity: g.derivedRemaining, remaining: g.derivedRemaining,
        unit: productById.get(g.productId)?.unit || "kg",
        billNumber: null, billDate: g.lastVoucherDate,
        suggestedRate: g.rate, source: "voucher",
        received: g.received, sold: g.sold,
      } as any);
    });
    const losses = lossRows.map((l: any) => ({
      ...l, quantity: parseFloat(l.quantity), rate: parseFloat(l.rate), amount: parseFloat(l.amount),
      partyName: partyById.get(l.partyId)?.name ?? "",
      productName: productById.get(l.productId)?.englishName ?? "",
      productNameTa: productById.get(l.productId)?.tamilName ?? "",
    })).sort((a, b) => String(b.lossDate).localeCompare(String(a.lossDate)));
    const transfers = transferRows.map((t: any) => ({
      ...t,
      quantity: parseFloat(t.quantity), price: parseFloat(t.price),
      commissionPercent: parseFloat(t.commissionPercent),
      fromPartyName: partyById.get(t.fromPartyId)?.name ?? "",
      toPartyName: partyById.get(t.toPartyId)?.name ?? "",
      productName: productById.get(t.productId)?.englishName ?? "",
      productNameTa: productById.get(t.productId)?.tamilName ?? "",
    })).sort((a, b) => String(b.transferDate).localeCompare(String(a.transferDate)));
    const ownSuppliers = partyRows.filter((p: any) => p.isOwnSupplier)
      .map((p: any) => ({ id: p.id, name: p.name, shopId: p.shopId }));
    // Own-supplier stock: transfer-in movements still on hand (own closing
    // per product comes from the summary; here list per own supplier).
    return { unsold, transfers, losses, ownSuppliers, purchaseRows, transferRows, partyRows, productRows };
  }

  app.get("/api/stock/unsold", async (req, res) => {
    try {
      const shopIds = scopeShopIds(req);
      const { unsold, transfers, losses, ownSuppliers } = await unsoldData(shopIds);
      res.json({ unsold, transfers, losses, ownSuppliers });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });


  // Retained (unsold) stock rotten/waste. Loss bearer:
  //  supplier -> negative adjustment line deducts supplier payable, no P&L loss
  //  shop     -> no payable change, amount reduces Overall P&L net
  app.post("/api/stock/loss", async (req, res) => {
    try {
      if (!canManage()) return res.status(403).json({ error: "Admin/manager/purchase only" });
      const shopIds = scopeShopIds(req);
      const stockPurchaseId = parseInt(String(req.body?.stockPurchaseId ?? ""), 10);
      const qty = parseFloat(String(req.body?.quantity ?? ""));
      const rate = parseFloat(String(req.body?.rate ?? ""));
      const lossBearer = String(req.body?.lossBearer ?? "");
      if (!stockPurchaseId || !Number.isFinite(qty) || qty <= 0 ||
          !Number.isFinite(rate) || rate <= 0 || !["supplier", "shop"].includes(lossBearer)) {
        return res.status(400).json({ error: "Stock item, quantity, rate and loss bearer (supplier/shop) are required" });
      }
      const lossDate = req.body?.lossDate ? new Date(`${String(req.body.lossDate).slice(0, 10)}T09:00:00+05:30`) : new Date();
      if (isNaN(lossDate.getTime())) return res.status(400).json({ error: "Invalid loss date" });
      const amount = Math.round(qty * rate * 100) / 100;
      const idempotencyKey = idempotencyKeyFrom(req) || (req.body?.idempotencyKey ? String(req.body.idempotencyKey) : null);
      const result = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`stock-loss:${stockPurchaseId}`}))`);
        const [stockLine] = await tx.select().from(purchases)
          .where(eq(purchases.id, stockPurchaseId)).limit(1);
        if (!stockLine || !shopIds.includes(stockLine.shopId) || (stockLine as any).lineType !== "stock") {
          throw new HttpError(404, "Retained unsold stock item not found for this shop");
        }
        if (idempotencyKey) {
          const [existing] = await tx.select().from(stockLosses)
            .where(and(eq(stockLosses.shopId, stockLine.shopId),
              eq(stockLosses.idempotencyKey, idempotencyKey))).limit(1);
          if (existing) return existing;
        }
        const [allPurchases, allTransfers, allLosses] = await Promise.all([
          tx.select().from(purchases).where(eq(purchases.shopId, stockLine.shopId)),
          tx.select().from(stockTransfers).where(eq(stockTransfers.shopId, stockLine.shopId)),
          tx.select().from(stockLosses).where(eq(stockLosses.shopId, stockLine.shopId)),
        ]);
        const remaining = unsoldRemaining(allPurchases as any, allTransfers as any, allLosses as any)
          .get(stockPurchaseId) ?? 0;
        if (qty > remaining + 0.0005) {
          throw new HttpError(409, `Only ${remaining} retained quantity remains for this item`);
        }
        const [loss] = await tx.insert(stockLosses).values({
          shopId: stockLine.shopId, stockPurchaseId, partyId: stockLine.partyId,
          productId: stockLine.productId, quantity: String(qty), unit: stockLine.unit,
          rate: String(rate), amount: String(amount),
          lossBearer: lossBearer as any,
          reason: String(req.body?.reason || "rotten").slice(0, 40),
          lossDate, status: "active", notes: req.body?.notes ? String(req.body.notes) : null,
          idempotencyKey, createdBy: getContext()?.userId ?? null,
        }).returning();
        const [movement] = await tx.insert(stockMovements).values({
          shopId: stockLine.shopId, productId: stockLine.productId,
          partyId: stockLine.partyId, stockType: "supplier_lot" as const,
          movementType: "wastage" as const, quantity: String(-qty),
          unit: stockLine.unit, rate: String(rate), movementDate: lossDate,
          refNo: `WASTE-${loss.id}`, transferGroup: `STK-LOSS-${loss.id}`,
          notes: `Retained stock ${loss.reason} — ${lossBearer} bears loss`,
          createdBy: getContext()?.userId ?? null,
        }).returning();
        let adjustmentPurchaseId: number | null = null;
        if (lossBearer === "supplier") {
          const [adj] = await tx.insert(purchases).values({
            shopId: stockLine.shopId, partyId: stockLine.partyId,
            productId: stockLine.productId, quantity: String(qty),
            wastageQuantity: "0", unit: stockLine.unit, price: String(rate),
            total: "0", commissionPercent: "0", commission: "0",
            marketFee: "0", transport: "0", iceCharges: "0", boxCharges: "0",
            netAmount: String(-amount), purchaseDate: stockLine.purchaseDate,
            billNumber: stockLine.billNumber, lineType: "waste_adjustment" as const,
            idempotencyKey: `stock-loss-${loss.id}`,
            createdBy: getContext()?.userId ?? null,
          } as any).returning();
          adjustmentPurchaseId = adj.id;
        }
        const [updated] = await tx.update(stockLosses)
          .set({ movementId: movement.id, adjustmentPurchaseId, updatedAt: new Date() })
          .where(eq(stockLosses.id, loss.id)).returning();
        return updated;
      });
      await writeAudit({ action: "stock.loss_marked", entityType: "stock_loss",
        entityId: (result as any).id,
        metadata: { stockPurchaseId, quantity: qty, rate, amount, lossBearer }, ip: req.ip });
      res.status(201).json(result);
    } catch (e) {
      res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) });
    }
  });

  app.delete("/api/stock/loss/:id", async (req, res) => {
    try {
      if (!canManage()) return res.status(403).json({ error: "Admin/manager/purchase only" });
      const id = parseInt(req.params.id, 10);
      const shopIds = getContext()?.accessibleShopIds ?? [];
      await db.transaction(async (tx) => {
        const [loss] = await tx.select().from(stockLosses)
          .where(eq(stockLosses.id, id)).limit(1);
        if (!loss || !shopIds.includes(loss.shopId) || loss.status !== "active") {
          throw new HttpError(404, "Active stock loss not found");
        }
        if (loss.adjustmentPurchaseId) {
          await tx.delete(purchases).where(eq(purchases.id, loss.adjustmentPurchaseId));
        }
        if (loss.movementId) {
          await tx.delete(stockMovements).where(eq(stockMovements.id, loss.movementId));
        }
        await tx.update(stockLosses).set({
          status: "reversed", movementId: null, adjustmentPurchaseId: null, updatedAt: new Date(),
        }).where(eq(stockLosses.id, id));
      });
      await writeAudit({ action: "stock.loss_reversed", entityType: "stock_loss",
        entityId: id, metadata: {}, ip: req.ip });
      res.json({ success: true });
    } catch (e) {
      res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) });
    }
  });

  // Transfer unsold qty to the shop's own-named supplier at a price.
  // Actual supplier: transferred qty becomes a sold line on the same bill
  // (payable includes it, commission applies). Physical goods stay stock
  // under the own supplier (paired movements, no qty change).
  app.post("/api/stock/unsold-transfer", async (req, res) => {
    try {
      if (!canManage()) return res.status(403).json({ error: "Admin/manager/purchase only" });
      const shopIds = scopeShopIds(req);
      const stockPurchaseId = parseInt(String(req.body?.stockPurchaseId ?? ""), 10);
      const qty = parseFloat(String(req.body?.quantity ?? ""));
      const price = parseFloat(String(req.body?.price ?? ""));
      if (!stockPurchaseId || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) {
        return res.status(400).json({ error: "Stock item, quantity and transfer price are required" });
      }
      const idempotencyKey = idempotencyKeyFrom(req) || (req.body?.idempotencyKey ? String(req.body.idempotencyKey) : null);
      const result = await db.transaction(async (tx) => {
        // Serialize transfers against this stock line (no over-transfer race).
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`stock-transfer:${stockPurchaseId}`}))`);
        const [stockLine] = await tx.select().from(purchases)
          .where(eq(purchases.id, stockPurchaseId)).limit(1);
        if (!stockLine || !shopIds.includes(stockLine.shopId) || (stockLine as any).lineType !== "stock") {
          throw new HttpError(404, "Unsold stock item not found for this shop");
        }
        if (idempotencyKey) {
          const [existing] = await tx.select().from(stockTransfers)
            .where(and(eq(stockTransfers.shopId, stockLine.shopId),
              eq(stockTransfers.idempotencyKey, idempotencyKey))).limit(1);
          if (existing) return existing;
        }
        const allPurchases = await tx.select().from(purchases)
          .where(eq(purchases.shopId, stockLine.shopId));
        const allTransfers = await tx.select().from(stockTransfers)
          .where(eq(stockTransfers.shopId, stockLine.shopId));
        const allLosses = await tx.select().from(stockLosses)
          .where(eq(stockLosses.shopId, stockLine.shopId));
        const remaining = unsoldRemaining(allPurchases as any, allTransfers as any, allLosses as any)
          .get(stockPurchaseId) ?? 0;
        if (qty > remaining + 0.0005) {
          throw new HttpError(409, `Only ${remaining} unsold quantity remains for this item`);
        }
        // Own supplier: select existing (flagged own) or create by name.
        let toParty: any = null;
        const toPartyId = parseInt(String(req.body?.toPartyId ?? ""), 10);
        if (toPartyId) {
          [toParty] = await tx.select().from(parties)
            .where(and(eq(parties.id, toPartyId), eq(parties.shopId, stockLine.shopId))).limit(1);
          if (!toParty) throw new HttpError(400, "Own supplier not found in this branch");
          if (!toParty.isOwnSupplier) {
            const history = allPurchases.some((p: any) => p.partyId === toParty.id);
            if (history || parseFloat(String(toParty.openingBalance ?? 0)) !== 0) {
              throw new HttpError(409, "This supplier has bill history — flagging it as own would erase its payable/P&L. Create a new own-named supplier instead.");
            }
            [toParty] = await tx.update(parties).set({ isOwnSupplier: true })
              .where(eq(parties.id, toParty.id)).returning();
          }
        } else {
          const name = String(req.body?.newOwnSupplierName ?? "").trim();
          if (!name) throw new HttpError(400, "Select or create your own-named supplier");
          const existingParties = await tx.select().from(parties)
            .where(eq(parties.shopId, stockLine.shopId));
          toParty = existingParties.find((p: any) =>
            p.name.trim().toLowerCase() === name.toLowerCase());
          if (toParty && !toParty.isOwnSupplier) {
            const history = allPurchases.some((p: any) => p.partyId === toParty.id);
            if (history || parseFloat(String(toParty.openingBalance ?? 0)) !== 0) {
              throw new HttpError(409, "A supplier with this name has bill history — use a different own-supplier name.");
            }
            [toParty] = await tx.update(parties).set({ isOwnSupplier: true })
              .where(eq(parties.id, toParty.id)).returning();
          }
          if (!toParty) {
            [toParty] = await tx.insert(parties).values({
              shopId: stockLine.shopId, name, isOwnSupplier: true,
            }).returning();
          }
        }
        if (toParty.id === stockLine.partyId) {
          throw new HttpError(400, "Own supplier cannot be the actual supplier");
        }
        const commissionPercent = req.body?.commissionPercent != null && req.body.commissionPercent !== ""
          ? parseFloat(String(req.body.commissionPercent))
          : parseFloat(String(allPurchases.find((p: any) =>
              p.billNumber === stockLine.billNumber && p.partyId === stockLine.partyId
              && p.lineType === "sold")?.commissionPercent ?? 0)) || 0;
        if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) {
          throw new HttpError(400, "Commission % must be 0-100");
        }
        const transferDate = req.body?.transferDate ? new Date(req.body.transferDate) : new Date();
        if (isNaN(transferDate.getTime())) throw new HttpError(400, "Invalid transfer date");
        const amounts = computePurchaseAmounts({
          quantity: qty, price, commissionPercent,
          marketFee: 0, transport: 0, iceCharges: 0, boxCharges: 0,
        });
        const [transfer] = await tx.insert(stockTransfers).values({
          shopId: stockLine.shopId, stockPurchaseId,
          fromPartyId: stockLine.partyId, toPartyId: toParty.id,
          productId: stockLine.productId, quantity: String(qty),
          unit: stockLine.unit, price: String(price),
          commissionPercent: String(commissionPercent),
          transferDate, status: "active", idempotencyKey,
          createdBy: getContext()?.userId ?? null,
        }).returning();
        const [moneyLine] = await tx.insert(purchases).values({
          shopId: stockLine.shopId, partyId: stockLine.partyId,
          productId: stockLine.productId, unit: stockLine.unit,
          ...amounts, wastageQuantity: "0",
          purchaseDate: stockLine.purchaseDate,
          billNumber: stockLine.billNumber,
          lineType: "transferred_stock" as const,
          idempotencyKey: `own-trf-${transfer.id}`,
          createdBy: getContext()?.userId ?? null,
        } as any).returning();
        await tx.update(stockTransfers).set({ transferredPurchaseId: moneyLine.id })
          .where(eq(stockTransfers.id, transfer.id));
        const group = `OWN-TRF-${transfer.id}`;
        await tx.insert(stockMovements).values([
          { shopId: stockLine.shopId, productId: stockLine.productId,
            partyId: stockLine.partyId, stockType: "supplier_lot" as const,
            movementType: "transfer_out" as const, quantity: String(-qty),
            unit: stockLine.unit, rate: String(price), movementDate: transferDate,
            refNo: group, transferGroup: group,
            notes: `Transferred to own supplier ${toParty.name}`,
            createdBy: getContext()?.userId ?? null },
          { shopId: stockLine.shopId, productId: stockLine.productId,
            partyId: toParty.id, stockType: "own" as const,
            movementType: "transfer_in" as const, quantity: String(qty),
            unit: stockLine.unit, rate: String(price), movementDate: transferDate,
            refNo: group, transferGroup: group,
            notes: `Own stock from ${stockLine.billNumber || "supplier bill"}`,
            createdBy: getContext()?.userId ?? null },
        ]);
        return { ...transfer, transferredPurchaseId: moneyLine.id, toPartyName: toParty.name };
      });
      await writeAudit({ action: "stock.unsold_transfer", entityType: "stock_transfer",
        entityId: (result as any).id,
        metadata: { stockPurchaseId, quantity: qty, price }, ip: req.ip });
      res.status(201).json(result);
    } catch (e) {
      res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) });
    }
  });

  app.put("/api/stock/unsold-transfer/:id", async (req, res) => {
    try {
      if (!canManage()) return res.status(403).json({ error: "Admin/manager/purchase only" });
      const id = parseInt(req.params.id, 10);
      const qty = parseFloat(String(req.body?.quantity ?? ""));
      const price = parseFloat(String(req.body?.price ?? ""));
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) {
        return res.status(400).json({ error: "Quantity and transfer price are required" });
      }
      const shopIds = getContext()?.accessibleShopIds ?? [];
      const result = await db.transaction(async (tx) => {
        const [transfer] = await tx.select().from(stockTransfers)
          .where(eq(stockTransfers.id, id)).limit(1);
        if (!transfer || !shopIds.includes(transfer.shopId) || transfer.status !== "active") {
          throw new HttpError(404, "Active transfer not found");
        }
        const allPurchases = await tx.select().from(purchases)
          .where(eq(purchases.shopId, transfer.shopId));
        const others = (await tx.select().from(stockTransfers)
          .where(eq(stockTransfers.shopId, transfer.shopId)))
          .filter((t: any) => t.id !== id);
        const allLosses = await tx.select().from(stockLosses)
          .where(eq(stockLosses.shopId, transfer.shopId));
        const remaining = unsoldRemaining(allPurchases as any, others as any, allLosses as any)
          .get(transfer.stockPurchaseId) ?? 0;
        if (qty > remaining + 0.0005) {
          throw new HttpError(409, `Only ${remaining} unsold quantity available for this transfer`);
        }
        const commissionPercent = req.body?.commissionPercent != null && req.body.commissionPercent !== ""
          ? parseFloat(String(req.body.commissionPercent))
          : parseFloat(String(transfer.commissionPercent)) || 0;
        const amounts = computePurchaseAmounts({
          quantity: qty, price, commissionPercent,
          marketFee: 0, transport: 0, iceCharges: 0, boxCharges: 0,
        });
        const [updated] = await tx.update(stockTransfers).set({
          quantity: String(qty), price: String(price),
          commissionPercent: String(commissionPercent), updatedAt: new Date(),
        }).where(eq(stockTransfers.id, id)).returning();
        if (transfer.transferredPurchaseId) {
          await tx.update(purchases).set({ ...amounts } as any)
            .where(eq(purchases.id, transfer.transferredPurchaseId));
        }
        const legs = await tx.select().from(stockMovements)
          .where(eq(stockMovements.transferGroup, `OWN-TRF-${id}`));
        for (const leg of legs) {
          const sign = parseFloat(String(leg.quantity)) < 0 ? -1 : 1;
          await tx.update(stockMovements)
            .set({ quantity: String(sign * qty), rate: String(price) })
            .where(eq(stockMovements.id, leg.id));
        }
        return updated;
      });
      await writeAudit({ action: "stock.unsold_transfer_edited", entityType: "stock_transfer",
        entityId: id, metadata: { quantity: qty, price }, ip: req.ip });
      res.json(result);
    } catch (e) {
      res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) });
    }
  });

  app.delete("/api/stock/unsold-transfer/:id", async (req, res) => {
    try {
      if (!canManage()) return res.status(403).json({ error: "Admin/manager/purchase only" });
      const id = parseInt(req.params.id, 10);
      const shopIds = getContext()?.accessibleShopIds ?? [];
      await db.transaction(async (tx) => {
        const [transfer] = await tx.select().from(stockTransfers)
          .where(eq(stockTransfers.id, id)).limit(1);
        if (!transfer || !shopIds.includes(transfer.shopId) || transfer.status !== "active") {
          throw new HttpError(404, "Active transfer not found");
        }
        if (transfer.transferredPurchaseId) {
          await tx.delete(purchases)
            .where(eq(purchases.id, transfer.transferredPurchaseId));
        }
        await tx.delete(stockMovements)
          .where(eq(stockMovements.transferGroup, `OWN-TRF-${id}`));
        await tx.update(stockTransfers)
          .set({ status: "reversed", transferredPurchaseId: null, updatedAt: new Date() })
          .where(eq(stockTransfers.id, id));
      });
      await writeAudit({ action: "stock.unsold_transfer_reversed", entityType: "stock_transfer",
        entityId: id, metadata: {}, ip: req.ip });
      res.json({ success: true });
    } catch (e) {
      res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) });
    }
  });
}
