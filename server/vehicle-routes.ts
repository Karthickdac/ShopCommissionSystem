import type { Express, Response } from "express";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "./db";
import { expenses, fuelLogs, loadTrips, maintenanceLogs, shops, vehicles } from "@shared/schema";
import { expiryAlerts, mileageKmPerLitre, tripTotalCost } from "@shared/staff";
import { getContext, errMessage, HttpError } from "./security";
import { writeAudit } from "./entitlements";
import { seedExpenseCategories } from "./finance-routes";
import { whatsAppManager } from "./whatsapp-manager";
import { normalizeIndianMobile } from "@shared/saas";

const num = (v: any) => { const n = parseFloat(String(v ?? 0)); return Number.isFinite(n) ? n : 0; };
const r2 = (n: number) => Math.round(n * 100) / 100;
const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
function guard(res: Response): boolean {
  const ctx = getContext();
  if (!ctx?.tenantId) { res.status(400).json({ error: "Select a shop first" }); return false; }
  if (!ctx.isPlatformAdmin && !["admin", "manager", "purchase"].includes(ctx.role)) {
    res.status(403).json({ error: "Manager, purchase or shop admin access required" }); return false;
  }
  return true;
}
async function branchId(tenantId: number, wanted: any) {
  const rows = await db.select().from(shops).where(eq(shops.tenantId, tenantId)).orderBy(shops.id);
  const id = parseInt(String(wanted), 10);
  return rows.some((r) => r.id === id) ? id : rows[0]?.id;
}
async function targetVehicle(tenantId: number, id: number) {
  const [v] = await db.select().from(vehicles)
    .where(and(eq(vehicles.id, id), eq(vehicles.tenantId, tenantId))).limit(1);
  return v ?? null;
}
async function makeExpense(shopId: number, categoryKey: string, amount: number, paidTo: string, billNo: string, notes: string, mode = "cash") {
  if (amount <= 0) return null;
  const cats = await seedExpenseCategories(shopId);
  const cat = cats.find((c) => c.key === categoryKey);
  const ctx = getContext();
  const [exp] = await db.insert(expenses).values({
    shopId, categoryId: cat?.id ?? null, category: cat?.key ?? categoryKey, amount: String(r2(amount)),
    expenseDate: new Date(), paidTo, paymentMode: (["cash", "upi", "bank", "cheque"].includes(mode) ? mode : "cash") as any,
    billNo, notes, status: "approved", createdBy: ctx?.userId ?? null, approvedBy: ctx?.userId ?? null,
  }).returning();
  return exp.id;
}
const CHARGES = ["freightCharge", "loadingCharge", "unloadingCharge", "iceCharge", "boxCharge", "driverAdvance", "tollCharge", "fuelCharge", "otherCharge", "hireCharge"];

export function registerVehicleRoutes(app: Express) {
  app.get("/api/vehicles", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!;
      const [rows, branches, trips, fuel, maint] = await Promise.all([
        db.select().from(vehicles).where(eq(vehicles.tenantId, ctx.tenantId!)).orderBy(vehicles.id),
        db.select().from(shops).where(eq(shops.tenantId, ctx.tenantId!)),
        db.select().from(loadTrips).where(eq(loadTrips.tenantId, ctx.tenantId!)).orderBy(desc(loadTrips.id)).limit(500),
        db.select().from(fuelLogs).where(eq(fuelLogs.tenantId, ctx.tenantId!)).orderBy(desc(fuelLogs.id)).limit(500),
        db.select().from(maintenanceLogs).where(eq(maintenanceLogs.tenantId, ctx.tenantId!)).orderBy(desc(maintenanceLogs.id)).limit(500),
      ]);
      const today = istToday(); const month = today.slice(0, 7);
      const inMonth = (d: any) => String(d instanceof Date ? d.toISOString() : d).slice(0, 7) === month;
      res.json({
        vehicles: rows.map((v) => ({ ...v, alerts: expiryAlerts(v as any, today),
          mileage: mileageKmPerLitre(fuel.filter((f) => f.vehicleId === v.id)) })),
        branches: branches.map((b) => ({ id: b.id, name: b.name, tamilName: b.tamilName })),
        trips, fuelLogs: fuel, maintenanceLogs: maint,
        dashboard: {
          todayTrips: trips.filter((t) => t.tripDate.toISOString().slice(0, 10) === today || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(t.tripDate) === today).length,
          onTrip: rows.filter((v) => v.status === "on_trip").length,
          available: rows.filter((v) => v.status === "available").length,
          tripCostToday: r2(trips.filter((t) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(t.tripDate) === today).reduce((s, t) => s + num(t.totalCost), 0)),
          tripCostMonth: r2(trips.filter((t) => inMonth(t.tripDate)).reduce((s, t) => s + num(t.totalCost), 0)),
          fuelCostMonth: r2(fuel.filter((f) => inMonth(f.fuelDate)).reduce((s, f) => s + num(f.amount), 0)),
          maintenanceDue: maint.filter((m) => m.nextServiceDate && m.nextServiceDate <= today).length,
          expiryAlerts: rows.flatMap((v) => expiryAlerts(v as any, today).map((a) => ({ vehicleNo: v.vehicleNo, ...a }))),
        },
      });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.post("/api/vehicles", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      if (!b.vehicleNo) return res.status(400).json({ error: "Vehicle number is required" });
      const [row] = await db.insert(vehicles).values({
        tenantId: ctx.tenantId!, shopId: (await branchId(ctx.tenantId!, b.shopId ?? ctx.shopId))!,
        vehicleNo: String(b.vehicleNo).trim().toUpperCase(), vehicleType: String(b.vehicleType || "mini_truck"),
        ownership: b.ownership === "hired" ? "hired" : "own",
        ownerName: b.ownerName ?? null, ownerMobile: b.ownerMobile ? normalizeIndianMobile(b.ownerMobile) : null,
        driverName: b.driverName ?? null, driverMobile: b.driverMobile ? normalizeIndianMobile(b.driverMobile) : null,
        driverUserId: b.driverUserId ? parseInt(String(b.driverUserId), 10) : null,
        driverLabourerId: b.driverLabourerId ? parseInt(String(b.driverLabourerId), 10) : null,
        capacityKg: b.capacityKg ? String(num(b.capacityKg)) : null,
        capacityBoxes: b.capacityBoxes ? parseInt(String(b.capacityBoxes), 10) : null,
        fuelType: b.fuelType ?? "diesel",
        rcExpiry: b.rcExpiry || null, insuranceExpiry: b.insuranceExpiry || null,
        permitExpiry: b.permitExpiry || null, fitnessExpiry: b.fitnessExpiry || null,
        status: ["available", "on_trip", "maintenance", "inactive"].includes(b.status) ? b.status : "available",
        photoUrl: b.photoUrl ?? null, notes: b.notes ?? null,
      }).returning();
      await writeAudit({ action: "vehicle.created", entityType: "vehicle", entityId: row.id, metadata: { vehicleNo: row.vehicleNo } });
      res.status(201).json(row);
    } catch (e: any) {
      if (e?.code === "23505") return res.status(409).json({ error: "Vehicle number already exists" });
      res.status(500).json({ error: errMessage(e) });
    }
  });

  app.patch("/api/vehicles/:id", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10); const b = req.body ?? {};
      const updates: any = { updatedAt: new Date() };
      for (const k of ["vehicleType", "ownerName", "driverName", "fuelType", "photoUrl", "notes"]) if (b[k] !== undefined) updates[k] = b[k];
      if (b.vehicleNo) updates.vehicleNo = String(b.vehicleNo).trim().toUpperCase();
      if (b.ownership) updates.ownership = b.ownership === "hired" ? "hired" : "own";
      if (b.ownerMobile !== undefined) updates.ownerMobile = b.ownerMobile ? normalizeIndianMobile(b.ownerMobile) : null;
      if (b.driverMobile !== undefined) updates.driverMobile = b.driverMobile ? normalizeIndianMobile(b.driverMobile) : null;
      if (b.capacityKg !== undefined) updates.capacityKg = b.capacityKg ? String(num(b.capacityKg)) : null;
      if (b.capacityBoxes !== undefined) updates.capacityBoxes = b.capacityBoxes ? parseInt(String(b.capacityBoxes), 10) : null;
      for (const k of ["rcExpiry", "insuranceExpiry", "permitExpiry", "fitnessExpiry"]) if (b[k] !== undefined) updates[k] = b[k] || null;
      if (b.status) updates.status = b.status;
      if (b.shopId) updates.shopId = await branchId(ctx.tenantId!, b.shopId);
      const [row] = await db.update(vehicles).set(updates)
        .where(and(eq(vehicles.id, id), eq(vehicles.tenantId, ctx.tenantId!))).returning();
      if (!row) return res.status(404).json({ error: "Vehicle not found" });
      await writeAudit({ action: "vehicle.updated", entityType: "vehicle", entityId: id });
      res.json(row);
    } catch (e: any) {
      if (e?.code === "23505") return res.status(409).json({ error: "Vehicle number already exists" });
      res.status(500).json({ error: errMessage(e) });
    }
  });

  app.delete("/api/vehicles/:id", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10);
      const [t] = await db.select({ id: loadTrips.id }).from(loadTrips).where(eq(loadTrips.vehicleId, id)).limit(1);
      if (t) return res.status(409).json({ error: "Vehicle has trips — mark inactive instead" });
      await db.transaction(async (tx) => {
        await tx.delete(fuelLogs).where(eq(fuelLogs.vehicleId, id));
        await tx.delete(maintenanceLogs).where(eq(maintenanceLogs.vehicleId, id));
        await tx.delete(vehicles).where(and(eq(vehicles.id, id), eq(vehicles.tenantId, ctx.tenantId!)));
      });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // ---- Load trips ----
  app.post("/api/vehicles/trips", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const vehicle = await targetVehicle(ctx.tenantId!, parseInt(String(b.vehicleId), 10));
      if (!vehicle) return res.status(404).json({ error: "Vehicle not found" });
      const charges: any = {};
      for (const k of CHARGES) charges[k] = String(num(b[k]));
      const [row] = await db.insert(loadTrips).values({
        tenantId: ctx.tenantId!, shopId: vehicle.shopId, vehicleId: vehicle.id,
        tripDate: b.tripDate ? new Date(b.tripDate) : new Date(),
        driverName: b.driverName ?? vehicle.driverName, driverMobile: b.driverMobile ? normalizeIndianMobile(b.driverMobile) : vehicle.driverMobile,
        fromPlace: b.fromPlace ?? null, toPlace: b.toPlace ?? null,
        items: Array.isArray(b.items) ? b.items : [],
        purchaseId: b.purchaseId ? parseInt(String(b.purchaseId), 10) : null,
        saleBillNo: b.saleBillNo ?? null, ...charges,
        totalCost: String(tripTotalCost(b)), payableTo: b.payableTo ?? vehicle.ownerName ?? vehicle.driverName,
        status: ["planned", "loaded", "in_transit", "delivered", "cancelled"].includes(b.status) ? b.status : "planned",
        notes: b.notes ?? null, createdBy: ctx.userId,
      }).returning();
      if (["loaded", "in_transit"].includes(row.status))
        await db.update(vehicles).set({ status: "on_trip" }).where(eq(vehicles.id, vehicle.id));
      await writeAudit({ action: "load_trip.created", entityType: "load_trip", entityId: row.id,
        metadata: { vehicleNo: vehicle.vehicleNo, totalCost: row.totalCost, purchaseId: row.purchaseId } });
      res.status(201).json({ trip: row, warning: row.purchaseId
        ? "Linked to a purchase — transport already deducted there is not expensed again; only payment below creates an expense."
        : null });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.patch("/api/vehicles/trips/:id", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10); const b = req.body ?? {};
      const [existing] = await db.select().from(loadTrips)
        .where(and(eq(loadTrips.id, id), eq(loadTrips.tenantId, ctx.tenantId!))).limit(1);
      if (!existing) return res.status(404).json({ error: "Trip not found" });
      const updates: any = { updatedAt: new Date() };
      for (const k of ["driverName", "fromPlace", "toPlace", "saleBillNo", "payableTo", "receivedBy", "notes"])
        if (b[k] !== undefined) updates[k] = b[k];
      if (b.driverMobile !== undefined) updates.driverMobile = b.driverMobile ? normalizeIndianMobile(b.driverMobile) : null;
      if (Array.isArray(b.items)) updates.items = b.items;
      if (b.tripDate) updates.tripDate = new Date(b.tripDate);
      for (const k of CHARGES) if (b[k] !== undefined) updates[k] = String(num(b[k]));
      const merged = { ...existing, ...updates };
      updates.totalCost = String(tripTotalCost(merged));
      if (b.status) {
        updates.status = b.status;
        if (b.status === "delivered") { updates.deliveredAt = new Date(); updates.receivedBy = b.receivedBy ?? existing.receivedBy; }
      }
      const [row] = await db.update(loadTrips).set(updates).where(eq(loadTrips.id, id)).returning();
      if (["delivered", "cancelled"].includes(row.status))
        await db.update(vehicles).set({ status: "available" }).where(eq(vehicles.id, row.vehicleId));
      if (["loaded", "in_transit"].includes(row.status))
        await db.update(vehicles).set({ status: "on_trip" }).where(eq(vehicles.id, row.vehicleId));
      await writeAudit({ action: "load_trip.updated", entityType: "load_trip", entityId: id, metadata: { status: row.status } });
      let whatsapp: any = null;
      if (b.sendWhatsApp && row.driverMobile) {
        const vehicle = await targetVehicle(ctx.tenantId!, row.vehicleId);
        whatsapp = await whatsAppManager.sendCustomMessage(row.shopId, row.driverMobile,
          `லோடு / Load Trip\nVehicle: ${vehicle?.vehicleNo}\n${row.fromPlace || ""} → ${row.toPlace || ""}\nStatus: ${row.status}\nTotal cost: ₹${row.totalCost}`).catch((e) => ({ accepted: false, reason: errMessage(e) }));
      }
      res.json({ trip: row, whatsapp });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.post("/api/vehicles/trips/:id/pay", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10); const b = req.body ?? {};
      const [trip] = await db.select().from(loadTrips)
        .where(and(eq(loadTrips.id, id), eq(loadTrips.tenantId, ctx.tenantId!))).limit(1);
      if (!trip) return res.status(404).json({ error: "Trip not found" });
      const payable = Math.max(0, r2(num(trip.totalCost) - num(trip.driverAdvance) - num(trip.amountPaid)));
      if (payable <= 0) return res.json({ trip, alreadyPaid: true });
      const amount = b.amount != null ? num(b.amount) : payable;
      if (!(amount > 0) || amount > payable + 0.01)
        return res.status(400).json({ error: `Amount must be between ₹0.01 and pending payable ₹${payable}` });
      const vehicle = await targetVehicle(ctx.tenantId!, trip.vehicleId);
      const expenseId = await makeExpense(trip.shopId, "transport", amount,
        trip.payableTo || vehicle?.ownerName || trip.driverName || vehicle?.vehicleNo || "Transport",
        `TRIP-${trip.id}`, `Load trip ${trip.fromPlace || ""} to ${trip.toPlace || ""} (${vehicle?.vehicleNo})`, b.paymentMode);
      const [row] = await db.update(loadTrips)
        .set({ amountPaid: String(r2(num(trip.amountPaid) + amount)), expenseId, updatedAt: new Date() })
        .where(eq(loadTrips.id, id)).returning();
      await writeAudit({ action: "load_trip.paid", entityType: "load_trip", entityId: id, metadata: { amount, expenseId } });
      res.json({ trip: row, alreadyPaid: false });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.delete("/api/vehicles/trips/:id", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10);
      const [trip] = await db.select().from(loadTrips)
        .where(and(eq(loadTrips.id, id), eq(loadTrips.tenantId, ctx.tenantId!))).limit(1);
      if (!trip) return res.status(404).json({ error: "Trip not found" });
      if (trip.expenseId) return res.status(409).json({ error: "Trip already paid/expensed — cancel instead of deleting" });
      await db.delete(loadTrips).where(eq(loadTrips.id, id));
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // ---- Fuel / maintenance ----
  app.post("/api/vehicles/fuel", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const vehicle = await targetVehicle(ctx.tenantId!, parseInt(String(b.vehicleId), 10));
      if (!vehicle || num(b.litres) <= 0 || num(b.amount) <= 0)
        return res.status(400).json({ error: "Select vehicle, litres and amount" });
      const expenseId = b.createExpense === false ? null
        : await makeExpense(vehicle.shopId, "fuel", num(b.amount), vehicle.vehicleNo, `FUEL-${vehicle.id}-${b.date || istToday()}`, `Fuel ${b.litres}L`, b.paymentMode);
      const [row] = await db.insert(fuelLogs).values({
        tenantId: ctx.tenantId!, shopId: vehicle.shopId, vehicleId: vehicle.id,
        fuelDate: b.date || istToday(), litres: String(num(b.litres)), amount: String(num(b.amount)),
        odometerKm: b.odometerKm ? String(num(b.odometerKm)) : null, expenseId, notes: b.notes ?? null, createdBy: ctx.userId,
      }).returning();
      await writeAudit({ action: "vehicle.fuel_logged", entityType: "fuel_log", entityId: row.id, metadata: { vehicleNo: vehicle.vehicleNo, amount: row.amount } });
      res.status(201).json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.post("/api/vehicles/maintenance", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const vehicle = await targetVehicle(ctx.tenantId!, parseInt(String(b.vehicleId), 10));
      if (!vehicle || !b.serviceType) return res.status(400).json({ error: "Select vehicle and service type" });
      const expenseId = b.createExpense === false ? null
        : await makeExpense(vehicle.shopId, "vehicle_maintenance", num(b.cost), vehicle.vehicleNo, `MAINT-${vehicle.id}-${b.date || istToday()}`, String(b.serviceType), b.paymentMode);
      const [row] = await db.insert(maintenanceLogs).values({
        tenantId: ctx.tenantId!, shopId: vehicle.shopId, vehicleId: vehicle.id,
        serviceDate: b.date || istToday(), serviceType: String(b.serviceType), cost: String(num(b.cost)),
        odometerKm: b.odometerKm ? String(num(b.odometerKm)) : null,
        nextServiceKm: b.nextServiceKm ? String(num(b.nextServiceKm)) : null,
        nextServiceDate: b.nextServiceDate || null, expenseId, notes: b.notes ?? null, createdBy: ctx.userId,
      }).returning();
      await writeAudit({ action: "vehicle.maintenance_logged", entityType: "maintenance_log", entityId: row.id, metadata: { vehicleNo: vehicle.vehicleNo, cost: row.cost } });
      res.status(201).json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.get("/api/vehicles/reports", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!;
      const from = String(req.query.from ?? istToday().slice(0, 8) + "01");
      const to = String(req.query.to ?? istToday());
      const [vehicleRows, allTrips, fuel, maint] = await Promise.all([
        db.select().from(vehicles).where(eq(vehicles.tenantId, ctx.tenantId!)),
        db.select().from(loadTrips).where(and(eq(loadTrips.tenantId, ctx.tenantId!),
          gte(loadTrips.tripDate, new Date(`${from}T00:00:00+05:30`)),
          lte(loadTrips.tripDate, new Date(`${to}T23:59:59+05:30`)))),
        db.select().from(fuelLogs).where(and(eq(fuelLogs.tenantId, ctx.tenantId!), gte(fuelLogs.fuelDate, from), lte(fuelLogs.fuelDate, to))),
        db.select().from(maintenanceLogs).where(and(eq(maintenanceLogs.tenantId, ctx.tenantId!), gte(maintenanceLogs.serviceDate, from), lte(maintenanceLogs.serviceDate, to))),
      ]);
      const trips = allTrips.filter((t: any) => t.status !== "cancelled");
      const group = (key: (t: any) => string, val: (t: any) => number) => {
        const m: Record<string, { count: number; amount: number }> = {};
        for (const t of trips) { const k = key(t) || "-"; m[k] = m[k] ?? { count: 0, amount: 0 }; m[k].count += 1; m[k].amount = r2(m[k].amount + val(t)); }
        return Object.entries(m).map(([k, v]) => ({ key: k, ...v })).sort((a, b) => b.amount - a.amount);
      };
      res.json({
        from, to, trips,
        byVehicle: vehicleRows.map((v) => ({ vehicle: v, trips: trips.filter((t) => t.vehicleId === v.id).length,
          cost: r2(trips.filter((t) => t.vehicleId === v.id).reduce((s, t) => s + num(t.totalCost), 0)),
          fuelCost: r2(fuel.filter((f) => f.vehicleId === v.id).reduce((s, f) => s + num(f.amount), 0)),
          maintenanceCost: r2(maint.filter((m) => m.vehicleId === v.id).reduce((s, m) => s + num(m.cost), 0)),
          mileage: mileageKmPerLitre(fuel.filter((f) => f.vehicleId === v.id)) })),
        byDriver: group((t) => t.driverName, (t) => num(t.totalCost)),
        byRoute: group((t) => `${t.fromPlace || "-"} → ${t.toPlace || "-"}`, (t) => num(t.freightCharge) + num(t.hireCharge)),
        totalTripCost: r2(trips.reduce((s, t) => s + num(t.totalCost), 0)),
        totalFuel: r2(fuel.reduce((s, f) => s + num(f.amount), 0)),
        totalMaintenance: r2(maint.reduce((s, m) => s + num(m.cost), 0)),
      });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
}
