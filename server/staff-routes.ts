import type { Express, Request, Response } from "express";
import crypto from "crypto";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "./db";
import {
  auditLog, collections, expenseCategories, expenses, labourAdvances, labourMuster,
  labourPayments, labourers, purchases, sales, shops, staffAdvances, staffAttendance,
  staffPayrolls, staffProfiles, users,
} from "@shared/schema";
import { STAFF_ROLES, STAFF_ROLE_INFO, computeSalary, daysInMonth, isValidPeriod, labourDayPayable, maskLast4 } from "@shared/staff";
import { getContext, errMessage, hashPassword, HttpError } from "./security";
import { assertLiveLimit, getEntitlements, invalidateEntitlements, writeAudit } from "./entitlements";
import { encryptionService } from "./encryption";
import { seedExpenseCategories } from "./finance-routes";
import { whatsAppManager } from "./whatsapp-manager";
import { normalizeIndianMobile, validatePassword } from "@shared/saas";

const num = (v: any) => { const n = parseFloat(String(v ?? 0)); return Number.isFinite(n) ? n : 0; };
const r2 = (n: number) => Math.round(n * 100) / 100;
const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const isAdmin = () => { const c = getContext(); return !!c?.isPlatformAdmin || c?.role === "admin"; };
const isManager = () => { const c = getContext(); return !!c?.isPlatformAdmin || ["admin", "manager"].includes(c?.role ?? ""); };
function guard(res: Response, manager = false): boolean {
  const ctx = getContext();
  if (!ctx?.tenantId) { res.status(400).json({ error: "Select a shop first", code: "SELECT_TENANT_SHOP" }); return false; }
  if (manager ? !isManager() : !isAdmin()) {
    res.status(403).json({ error: manager ? "Manager or shop admin access required" : "Shop admin access required" });
    return false;
  }
  return true;
}
async function tenantBranches(tenantId: number) {
  return db.select().from(shops).where(eq(shops.tenantId, tenantId)).orderBy(shops.id);
}
async function validBranchIds(tenantId: number, ids: any, all?: boolean): Promise<number[]> {
  const branches = await tenantBranches(tenantId);
  const allIds = branches.map((b) => b.id);
  if (all) return allIds;
  const wanted = Array.isArray(ids) ? ids.map((x) => parseInt(String(x), 10)).filter(Number.isFinite) : [];
  const valid = wanted.filter((id) => allIds.includes(id));
  return valid.length ? Array.from(new Set(valid)) : allIds.slice(0, 1);
}
async function staffRows(tenantId: number) {
  const [userRows, profiles, branches] = await Promise.all([
    db.select().from(users).where(and(eq(users.tenantId, tenantId), eq(users.isPlatformAdmin, false))).orderBy(users.id),
    db.select().from(staffProfiles).where(eq(staffProfiles.tenantId, tenantId)),
    tenantBranches(tenantId),
  ]);
  const prof = new Map(profiles.map((p) => [p.userId, p]));
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  return userRows.map((u) => {
    const p: any = prof.get(u.id) ?? {};
    const branchIds = u.role === "admin" ? branches.map((b) => b.id)
      : Array.from(new Set([u.shopId, ...(u.accessibleShopIds || [])])).filter((x): x is number => !!x);
    return {
      id: u.id, username: u.username, fullName: u.fullName, nameTa: p.nameTa ?? null,
      mobile: u.mobile, email: u.email, role: u.role, roleInfo: STAFF_ROLE_INFO[u.role] ?? null,
      branchIds, branches: branchIds.map((id) => ({ id, name: branchName.get(id) ?? `Branch ${id}` })),
      allBranches: u.role === "admin" || branchIds.length === branches.length,
      isActive: u.isActive, mustChangePassword: (u as any).mustChangePassword ?? false,
      locked: !!(u as any).lockedUntil && new Date((u as any).lockedUntil) > new Date(),
      lastLoginAt: u.lastLoginAt, createdAt: u.createdAt, photoUrl: p.photoUrl ?? null,
      joiningDate: p.joiningDate ?? null, salaryType: p.salaryType ?? "monthly",
      salaryAmount: p.salaryAmount ?? "0", address: p.address ?? null,
      emergencyName: p.emergencyName ?? null, emergencyPhone: p.emergencyPhone ?? null,
      aadhaarMasked: p.aadhaarLast4 ? `••••${p.aadhaarLast4}` : null,
      bankMasked: p.bankMasked ?? null,
    };
  });
}
async function targetStaff(tenantId: number, id: number) {
  const [u] = await db.select().from(users)
    .where(and(eq(users.id, id), eq(users.tenantId, tenantId), eq(users.isPlatformAdmin, false))).limit(1);
  return u ?? null;
}
async function lastAdminGuard(tenantId: number, target: any, action: string) {
  if (target.role !== "admin" || !target.isActive) return;
  const admins = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.tenantId, tenantId), eq(users.role, "admin"), eq(users.isActive, true)));
  if (admins.length <= 1) throw new HttpError(400, `Cannot ${action} the last shop admin`);
}
function profileValues(tenantId: number, userId: number, b: any, existing?: any) {
  const aadhaar = b.aadhaar ? String(b.aadhaar).replace(/\D/g, "") : null;
  if (aadhaar && aadhaar.length !== 12) throw new HttpError(400, "Aadhaar must be 12 digits");
  const bank = b.bankDetails ? String(b.bankDetails).trim() : null;
  return {
    tenantId, userId,
    nameTa: b.nameTa ?? existing?.nameTa ?? null,
    photoUrl: b.photoUrl ?? existing?.photoUrl ?? null,
    joiningDate: b.joiningDate || existing?.joiningDate || null,
    salaryType: b.salaryType === "daily" ? "daily" as const : "monthly" as const,
    salaryAmount: String(num(b.salaryAmount ?? existing?.salaryAmount ?? 0)),
    address: b.address ?? existing?.address ?? null,
    emergencyName: b.emergencyName ?? existing?.emergencyName ?? null,
    emergencyPhone: b.emergencyPhone ?? existing?.emergencyPhone ?? null,
    aadhaarEncrypted: aadhaar ? encryptionService.encrypt(aadhaar) : existing?.aadhaarEncrypted ?? null,
    aadhaarLast4: aadhaar ? aadhaar.slice(-4) : existing?.aadhaarLast4 ?? null,
    bankEncrypted: bank ? encryptionService.encrypt(bank) : existing?.bankEncrypted ?? null,
    bankMasked: bank ? maskLast4(bank) : existing?.bankMasked ?? null,
    updatedAt: new Date(),
  };
}
async function upsertProfile(tenantId: number, userId: number, b: any) {
  const [existing] = await db.select().from(staffProfiles).where(eq(staffProfiles.userId, userId)).limit(1);
  const values = profileValues(tenantId, userId, b, existing);
  if (existing) await db.update(staffProfiles).set(values).where(eq(staffProfiles.id, existing.id));
  else await db.insert(staffProfiles).values(values);
}
const tempPassword = () => `Staff-${crypto.randomBytes(4).toString("hex")}${Math.floor(10 + Math.random() * 90)}`;

export function registerStaffRoutes(app: Express) {
  // ---------- Staff list / usage ----------
  app.get("/api/staff", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!;
      const [rows, ent, branches] = await Promise.all([
        staffRows(ctx.tenantId!), getEntitlements(ctx.tenantId!), tenantBranches(ctx.tenantId!),
      ]);
      res.json({
        staff: rows, branches: branches.map((b) => ({ id: b.id, name: b.name, tamilName: b.tamilName })),
        usage: { users: ent?.usage.users ?? rows.filter((r) => r.isActive).length, maxUsers: ent?.limits.maxUsers ?? null },
        roles: STAFF_ROLES.map((r) => ({ key: r, ...STAFF_ROLE_INFO[r] })),
      });
    } catch (e) { res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) }); }
  });

  app.post("/api/staff", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const mobile = normalizeIndianMobile(b.mobile);
      if (!b.fullName || !mobile) return res.status(400).json({ error: "Name and a valid 10-digit mobile (username) are required" });
      const role = STAFF_ROLES.includes(b.role) ? b.role : "cashier";
      await assertLiveLimit("users", ctx.tenantId!);
      const branchIds = await validBranchIds(ctx.tenantId!, b.branchIds, !!b.allBranches || role === "admin");
      const password = b.password ? String(b.password) : tempPassword();
      const passwordError = validatePassword(password);
      if (passwordError) return res.status(400).json({ error: passwordError });
      const [user] = await db.insert(users).values({
        tenantId: ctx.tenantId!, username: mobile, mobile,
        email: b.email ? String(b.email).trim().toLowerCase() : null,
        fullName: String(b.fullName), password: await hashPassword(password), role,
        shopId: branchIds[0], accessibleShopIds: branchIds,
        canAccessMultipleShops: branchIds.length > 1, permissions: [], isActive: true,
        mustChangePassword: !b.password,
      } as any).returning();
      await upsertProfile(ctx.tenantId!, user.id, b);
      invalidateEntitlements(ctx.tenantId!);
      await writeAudit({ action: "staff.created", entityType: "user", entityId: user.id, metadata: { role, branchIds } });
      const rows = await staffRows(ctx.tenantId!);
      res.status(201).json({ staff: rows.find((r) => r.id === user.id), temporaryPassword: b.password ? null : password });
    } catch (e: any) {
      if (e?.code === "23505") return res.status(409).json({ error: "Mobile, email or username already exists" });
      res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) });
    }
  });

  app.patch("/api/staff/:id", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10); const b = req.body ?? {};
      const target = await targetStaff(ctx.tenantId!, id);
      if (!target) return res.status(404).json({ error: "Staff not found" });
      if (b.role && !STAFF_ROLES.includes(b.role)) return res.status(400).json({ error: "Invalid role" });
      if ((b.role && b.role !== "admin" && target.role === "admin") || b.isActive === false)
        await lastAdminGuard(ctx.tenantId!, target, b.isActive === false ? "deactivate" : "demote");
      if (id === ctx.userId && b.isActive === false) return res.status(400).json({ error: "Cannot deactivate yourself" });
      if (b.isActive === true && !target.isActive) await assertLiveLimit("users", ctx.tenantId!);
      const updates: any = {};
      if (b.fullName !== undefined) updates.fullName = String(b.fullName);
      if (b.email !== undefined) updates.email = b.email ? String(b.email).trim().toLowerCase() : null;
      if (b.mobile !== undefined) {
        const mobile = normalizeIndianMobile(b.mobile);
        if (!mobile) return res.status(400).json({ error: "Enter a valid 10-digit mobile" });
        updates.mobile = mobile; updates.username = mobile;
      }
      if (b.role !== undefined) updates.role = b.role;
      if (b.isActive !== undefined) updates.isActive = !!b.isActive;
      if (b.branchIds !== undefined || b.allBranches !== undefined || b.role === "admin") {
        const branchIds = await validBranchIds(ctx.tenantId!, b.branchIds, !!b.allBranches || b.role === "admin");
        updates.shopId = branchIds[0]; updates.accessibleShopIds = branchIds;
        updates.canAccessMultipleShops = branchIds.length > 1;
      }
      if (Object.keys(updates).length) await db.update(users).set(updates).where(eq(users.id, id));
      await upsertProfile(ctx.tenantId!, id, b);
      invalidateEntitlements(ctx.tenantId!);
      await writeAudit({ action: "staff.updated", entityType: "user", entityId: id, metadata: { fields: Object.keys(b) } });
      const rows = await staffRows(ctx.tenantId!);
      res.json({ staff: rows.find((r) => r.id === id) });
    } catch (e: any) {
      if (e?.code === "23505") return res.status(409).json({ error: "Mobile, email or username already exists" });
      res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) });
    }
  });

  app.post("/api/staff/:id/reset-password", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10);
      const target = await targetStaff(ctx.tenantId!, id);
      if (!target) return res.status(404).json({ error: "Staff not found" });
      const password = req.body?.password ? String(req.body.password) : tempPassword();
      const passwordError = validatePassword(password);
      if (passwordError) return res.status(400).json({ error: passwordError });
      await db.update(users).set({ password: await hashPassword(password), mustChangePassword: true, failedLoginAttempts: 0, lockedUntil: null } as any).where(eq(users.id, id));
      await writeAudit({ action: "staff.password_reset", entityType: "user", entityId: id });
      res.json({ temporaryPassword: password });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.post("/api/staff/:id/unlock", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10);
      if (!(await targetStaff(ctx.tenantId!, id))) return res.status(404).json({ error: "Staff not found" });
      await db.update(users).set({ failedLoginAttempts: 0, lockedUntil: null } as any).where(eq(users.id, id));
      await writeAudit({ action: "staff.unlocked", entityType: "user", entityId: id });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.delete("/api/staff/:id", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10);
      if (id === ctx.userId) return res.status(400).json({ error: "Cannot delete yourself" });
      const target = await targetStaff(ctx.tenantId!, id);
      if (!target) return res.status(404).json({ error: "Staff not found" });
      await lastAdminGuard(ctx.tenantId!, target, "delete");
      const [att, pay, adv, exp, sale, coll] = await Promise.all([
        db.select({ id: staffAttendance.id }).from(staffAttendance).where(eq(staffAttendance.userId, id)).limit(1),
        db.select({ id: staffPayrolls.id }).from(staffPayrolls).where(eq(staffPayrolls.userId, id)).limit(1),
        db.select({ id: staffAdvances.id }).from(staffAdvances).where(eq(staffAdvances.userId, id)).limit(1),
        db.select({ id: expenses.id }).from(expenses).where(eq(expenses.createdBy, id)).limit(1),
        db.select({ id: sales.id }).from(sales).where(eq(sales.createdBy, id)).limit(1),
        db.select({ id: collections.id }).from(collections).where(eq(collections.createdBy, id)).limit(1),
      ]);
      const force = req.query.force === "true";
      if ((pay.length || exp.length || sale.length || coll.length) || ((att.length || adv.length) && !force))
        return res.status(409).json({ error: "Staff has attendance/payroll/transactions — deactivate instead of deleting" });
      await db.transaction(async (tx) => {
        await tx.delete(staffAttendance).where(eq(staffAttendance.userId, id));
        await tx.delete(staffAdvances).where(eq(staffAdvances.userId, id));
        await tx.delete(staffProfiles).where(eq(staffProfiles.userId, id));
        await tx.delete(users).where(eq(users.id, id));
      });
      invalidateEntitlements(ctx.tenantId!);
      await writeAudit({ action: "staff.deleted", entityType: "user", entityId: id, metadata: { username: target.username } });
      res.json({ ok: true });
    } catch (e) { res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) }); }
  });

  // ---------- Attendance ----------
  app.get("/api/staff/attendance", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!;
      const month = String(req.query.month ?? istToday().slice(0, 7));
      const date = String(req.query.date ?? "");
      const conds: any[] = [eq(staffAttendance.tenantId, ctx.tenantId!)];
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) conds.push(eq(staffAttendance.attendanceDate, date));
      else if (isValidPeriod(month)) {
        conds.push(gte(staffAttendance.attendanceDate, `${month}-01`));
        conds.push(lte(staffAttendance.attendanceDate, `${month}-${daysInMonth(month)}`));
      }
      if (req.query.branch && req.query.branch !== "all") conds.push(eq(staffAttendance.shopId, parseInt(String(req.query.branch), 10)));
      const rows = await db.select().from(staffAttendance).where(and(...conds)).orderBy(staffAttendance.attendanceDate);
      res.json({ attendance: rows });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.post("/api/staff/attendance", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date ?? "") ? b.date : istToday();
      const entries: any[] = Array.isArray(b.entries) ? b.entries : [b];
      const branches = await tenantBranches(ctx.tenantId!);
      let saved = 0;
      for (const e of entries) {
        const userId = parseInt(String(e.userId), 10);
        const target = await targetStaff(ctx.tenantId!, userId);
        if (!target || !["present", "absent", "half_day", "leave"].includes(e.status)) continue;
        const shopId = branches.some((x) => x.id === parseInt(String(e.shopId), 10))
          ? parseInt(String(e.shopId), 10) : (target.shopId ?? branches[0]?.id);
        if (!shopId) continue;
        await db.insert(staffAttendance).values({
          tenantId: ctx.tenantId!, shopId, userId, attendanceDate: date, status: e.status,
          checkInAt: e.checkInAt ? new Date(e.checkInAt) : null,
          checkOutAt: e.checkOutAt ? new Date(e.checkOutAt) : null,
          notes: e.notes ?? null, markedBy: ctx.userId,
        }).onConflictDoUpdate({
          target: [staffAttendance.userId, staffAttendance.attendanceDate],
          set: { status: e.status, shopId, notes: e.notes ?? null, markedBy: ctx.userId, updatedAt: new Date() },
        });
        saved += 1;
      }
      await writeAudit({ action: "staff.attendance_marked", entityType: "attendance", metadata: { date, saved } });
      res.json({ saved, date });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // Self check-in (any logged-in staff, own record only)
  app.post("/api/staff/check-in", async (req, res) => {
    try {
      const ctx = getContext();
      if (!ctx?.tenantId || !ctx.userId) return res.status(401).json({ error: "Login required" });
      const date = istToday();
      const shopId = ctx.shopId ?? (await tenantBranches(ctx.tenantId))[0]?.id;
      if (!shopId) return res.status(400).json({ error: "No branch assigned" });
      await db.insert(staffAttendance).values({
        tenantId: ctx.tenantId, shopId, userId: ctx.userId, attendanceDate: date,
        status: "present", checkInAt: new Date(), markedBy: ctx.userId,
      }).onConflictDoUpdate({
        target: [staffAttendance.userId, staffAttendance.attendanceDate],
        set: { checkInAt: new Date(), updatedAt: new Date() },
      });
      res.json({ ok: true, date });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // ---------- Advances + payroll ----------
  app.get("/api/staff/advances", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const rows = await db.select().from(staffAdvances)
        .where(eq(staffAdvances.tenantId, getContext()!.tenantId!)).orderBy(desc(staffAdvances.id)).limit(500);
      res.json({ advances: rows });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.post("/api/staff/advances", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const target = await targetStaff(ctx.tenantId!, parseInt(String(b.userId), 10));
      if (!target || num(b.amount) <= 0) return res.status(400).json({ error: "Select staff and enter a valid amount" });
      const [row] = await db.insert(staffAdvances).values({
        tenantId: ctx.tenantId!, shopId: target.shopId ?? ctx.shopId!, userId: target.id,
        amount: String(num(b.amount)), advanceDate: b.date || istToday(), notes: b.notes ?? null, createdBy: ctx.userId,
      }).returning();
      await writeAudit({ action: "staff.advance_created", entityType: "staff_advance", entityId: row.id, metadata: { userId: target.id, amount: row.amount } });
      res.status(201).json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  async function payrollPreview(tenantId: number, period: string) {
    const staff = await staffRows(tenantId);
    const att = await db.select().from(staffAttendance).where(and(
      eq(staffAttendance.tenantId, tenantId),
      gte(staffAttendance.attendanceDate, `${period}-01`),
      lte(staffAttendance.attendanceDate, `${period}-${daysInMonth(period)}`),
    ));
    const adv = await db.select().from(staffAdvances).where(and(
      eq(staffAdvances.tenantId, tenantId), eq(staffAdvances.status, "outstanding")));
    const paid = await db.select().from(staffPayrolls).where(and(
      eq(staffPayrolls.tenantId, tenantId), eq(staffPayrolls.period, period)));
    return staff.map((s) => {
      const mine = att.filter((a) => a.userId === s.id);
      const count = (st: string) => mine.filter((a) => a.status === st).length;
      const advances = r2(adv.filter((a) => a.userId === s.id).reduce((sum, a) => sum + num(a.amount), 0));
      const calc = computeSalary({
        salaryType: s.salaryType as any, salaryAmount: num(s.salaryAmount), daysInMonth: daysInMonth(period),
        presentDays: count("present"), halfDays: count("half_day"), absentDays: count("absent"), leaveDays: count("leave"),
        advances,
      });
      const existing = paid.find((p) => p.userId === s.id);
      return { staff: s, presentDays: count("present"), halfDays: count("half_day"), absentDays: count("absent"),
        leaveDays: count("leave"), outstandingAdvances: advances, ...calc, payroll: existing ?? null };
    });
  }
  app.get("/api/staff/payroll", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const period = isValidPeriod(String(req.query.period ?? "")) ? String(req.query.period) : istToday().slice(0, 7);
      res.json({ period, rows: await payrollPreview(getContext()!.tenantId!, period) });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.post("/api/staff/payroll/pay", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const period = String(b.period ?? "");
      if (!isValidPeriod(period)) return res.status(400).json({ error: "Select a valid month" });
      const target = await targetStaff(ctx.tenantId!, parseInt(String(b.userId), 10));
      if (!target) return res.status(404).json({ error: "Staff not found" });
      const [existing] = await db.select().from(staffPayrolls)
        .where(and(eq(staffPayrolls.userId, target.id), eq(staffPayrolls.period, period))).limit(1);
      if (existing?.status === "paid") return res.json({ payroll: existing, alreadyPaid: true });
      const preview = (await payrollPreview(ctx.tenantId!, period)).find((r) => r.staff.id === target.id)!;
      const calc = computeSalary({
        salaryType: preview.staff.salaryType as any, salaryAmount: num(preview.staff.salaryAmount),
        daysInMonth: daysInMonth(period), presentDays: preview.presentDays, halfDays: preview.halfDays,
        absentDays: preview.absentDays, leaveDays: preview.leaveDays,
        advances: Math.min(preview.outstandingAdvances, num(b.advancesDeducted ?? preview.outstandingAdvances)),
        deductions: num(b.deductions), overtime: num(b.overtime), bonus: num(b.bonus),
      });
      const shopId = target.shopId ?? ctx.shopId!;
      const cats = await seedExpenseCategories(shopId);
      const salaryCat = cats.find((c) => c.key === "salary");
      const result = await db.transaction(async (tx) => {
        const [again] = await tx.select().from(staffPayrolls)
          .where(and(eq(staffPayrolls.userId, target.id), eq(staffPayrolls.period, period))).limit(1);
        if (again?.status === "paid") return { payroll: again, alreadyPaid: true };
        let expenseId: number | null = null;
        const salaryCost = r2(calc.net + calc.advances); // advances are prepaid salary, not a cost reduction
        if (salaryCost > 0) {
          const [exp] = await tx.insert(expenses).values({
            shopId, categoryId: salaryCat?.id ?? null, category: "salary", amount: String(salaryCost),
            expenseDate: new Date(), paidTo: preview.staff.fullName || preview.staff.username,
            paymentMode: ["cash", "upi", "bank", "cheque"].includes(b.paymentMode) ? b.paymentMode : "cash",
            billNo: `SAL-${period}-${target.id}`, notes: `Salary ${period} (${calc.payableDays} payable days)`,
            status: "approved", createdBy: ctx.userId, approvedBy: ctx.userId,
          }).returning();
          expenseId = exp.id;
        }
        const values = {
          tenantId: ctx.tenantId!, shopId, userId: target.id, period,
          presentDays: String(preview.presentDays), halfDays: String(preview.halfDays),
          absentDays: String(preview.absentDays), leaveDays: String(preview.leaveDays),
          payableDays: String(calc.payableDays), grossAmount: String(calc.gross),
          advancesDeducted: String(calc.advances), deductions: String(calc.deductions),
          overtime: String(calc.overtime), bonus: String(calc.bonus), netAmount: String(calc.net),
          paymentMode: (["cash", "upi", "bank", "cheque"].includes(b.paymentMode) ? b.paymentMode : "cash") as any,
          status: "paid" as const, expenseId, paidAt: new Date(), createdBy: ctx.userId, updatedAt: new Date(),
        };
        const [payroll] = again
          ? await tx.update(staffPayrolls).set(values).where(eq(staffPayrolls.id, again.id)).returning()
          : await tx.insert(staffPayrolls).values(values).returning();
        if (calc.advances > 0) {
          let remaining = calc.advances;
          const outstanding = await tx.select().from(staffAdvances).where(and(
            eq(staffAdvances.userId, target.id), eq(staffAdvances.status, "outstanding"))).orderBy(staffAdvances.id);
          for (const a of outstanding) {
            if (remaining <= 0) break;
            if (num(a.amount) <= remaining) {
              await tx.update(staffAdvances).set({ status: "recovered", recoveredPayrollId: payroll.id }).where(eq(staffAdvances.id, a.id));
              remaining = r2(remaining - num(a.amount));
            } else if (remaining > 0) {
              await tx.update(staffAdvances).set({ amount: String(r2(num(a.amount) - remaining)) }).where(eq(staffAdvances.id, a.id));
              remaining = 0;
            }
          }
        }
        return { payroll, alreadyPaid: false };
      });
      await writeAudit({ action: "staff.salary_paid", entityType: "staff_payroll", entityId: result.payroll.id,
        metadata: { userId: target.id, period, net: result.payroll.netAmount, expenseId: result.payroll.expenseId } });
      let whatsapp: any = null;
      if (b.sendWhatsApp && target.mobile && !result.alreadyPaid) {
        whatsapp = await whatsAppManager.sendCustomMessage(shopId, target.mobile,
          `சம்பளம் / Salary ${period}\n${preview.staff.nameTa || preview.staff.fullName || ""}\nPayable days: ${calc.payableDays}\nGross: ₹${calc.gross}\nAdvance: ₹${calc.advances}\nNet paid: ₹${calc.net}\nநன்றி!`).catch((e) => ({ accepted: false, reason: errMessage(e) }));
      }
      res.json({ ...result, whatsapp });
    } catch (e) { res.status(e instanceof HttpError ? e.status : 500).json({ error: errMessage(e) }); }
  });

  // ---------- Activity ----------
  app.get("/api/staff/:id/activity", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10);
      if (!(await targetStaff(ctx.tenantId!, id))) return res.status(404).json({ error: "Staff not found" });
      const branchIds = (await tenantBranches(ctx.tenantId!)).map((b) => b.id);
      const [saleRows, purchaseRows, collectionRows, expenseRows, auditRows] = await Promise.all([
        db.select().from(sales).where(and(eq(sales.createdBy, id), inArray(sales.shopId, branchIds))).orderBy(desc(sales.id)).limit(50),
        db.select().from(purchases).where(and(eq(purchases.createdBy, id), inArray(purchases.shopId, branchIds))).orderBy(desc(purchases.id)).limit(50),
        db.select().from(collections).where(and(eq(collections.createdBy, id), inArray(collections.shopId, branchIds))).orderBy(desc(collections.id)).limit(50),
        db.select().from(expenses).where(and(eq(expenses.createdBy, id), inArray(expenses.shopId, branchIds))).orderBy(desc(expenses.id)).limit(50),
        db.select().from(auditLog).where(and(eq(auditLog.tenantId, ctx.tenantId!), eq(auditLog.actorUserId, id))).orderBy(desc(auditLog.id)).limit(100),
      ]);
      res.json({
        counts: { sales: saleRows.length, purchases: purchaseRows.length, collections: collectionRows.length, expenses: expenseRows.length },
        totals: {
          sales: r2(saleRows.reduce((s, r) => s + num(r.total), 0)),
          collections: r2(collectionRows.reduce((s, r) => s + num(r.amount), 0)),
          expenses: r2(expenseRows.reduce((s, r) => s + num(r.amount), 0)),
        },
        sales: saleRows, purchases: purchaseRows, collections: collectionRows, expenses: expenseRows, audit: auditRows,
      });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  // ---------- Daily-wage labour ----------
  async function labourRows(tenantId: number) {
    const rows = await db.select().from(labourers).where(eq(labourers.tenantId, tenantId)).orderBy(labourers.id);
    const [muster, payments, advances] = await Promise.all([
      db.select().from(labourMuster).where(eq(labourMuster.tenantId, tenantId)),
      db.select().from(labourPayments).where(eq(labourPayments.tenantId, tenantId)),
      db.select().from(labourAdvances).where(and(eq(labourAdvances.tenantId, tenantId), eq(labourAdvances.status, "outstanding"))),
    ]);
    return rows.map((l) => {
      const earned = r2(muster.filter((m) => m.labourerId === l.id).reduce((s, m) => s + num(m.netPayable) + num(m.advanceGiven), 0));
      const paid = r2(payments.filter((p) => p.labourerId === l.id).reduce((s, p) => s + num(p.amountPaid) + num(p.advanceDeducted), 0));
      const outstandingAdvance = r2(advances.filter((a) => a.labourerId === l.id).reduce((s, a) => s + num(a.amount), 0));
      return { ...l, earned, paid, pendingPayable: r2(Math.max(0, earned - paid)), outstandingAdvance };
    });
  }
  app.get("/api/labour", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!;
      const [rows, branches] = await Promise.all([labourRows(ctx.tenantId!), tenantBranches(ctx.tenantId!)]);
      res.json({ labourers: rows, branches: branches.map((b) => ({ id: b.id, name: b.name, tamilName: b.tamilName })) });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.post("/api/labour", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      if (!b.name) return res.status(400).json({ error: "Labourer name is required" });
      const branchIds = await validBranchIds(ctx.tenantId!, [b.shopId ?? ctx.shopId]);
      const [row] = await db.insert(labourers).values({
        tenantId: ctx.tenantId!, shopId: branchIds[0], name: String(b.name), nameTa: b.nameTa ?? null,
        mobile: b.mobile ? normalizeIndianMobile(b.mobile) : null, place: b.place ?? null,
        workType: String(b.workType || "helper"), dailyWage: String(num(b.dailyWage)),
        halfDayWage: b.halfDayWage != null && b.halfDayWage !== "" ? String(num(b.halfDayWage)) : null,
        overtimePerHour: String(num(b.overtimePerHour)), isActive: true,
      }).returning();
      await writeAudit({ action: "labour.created", entityType: "labourer", entityId: row.id, metadata: { workType: row.workType } });
      res.status(201).json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.patch("/api/labour/:id", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10); const b = req.body ?? {};
      const updates: any = { updatedAt: new Date() };
      for (const k of ["name", "nameTa", "place", "workType"]) if (b[k] !== undefined) updates[k] = b[k];
      if (b.mobile !== undefined) updates.mobile = b.mobile ? normalizeIndianMobile(b.mobile) : null;
      if (b.dailyWage !== undefined) updates.dailyWage = String(num(b.dailyWage));
      if (b.halfDayWage !== undefined) updates.halfDayWage = b.halfDayWage === "" || b.halfDayWage == null ? null : String(num(b.halfDayWage));
      if (b.overtimePerHour !== undefined) updates.overtimePerHour = String(num(b.overtimePerHour));
      if (b.isActive !== undefined) updates.isActive = !!b.isActive;
      if (b.shopId !== undefined) updates.shopId = (await validBranchIds(ctx.tenantId!, [b.shopId]))[0];
      const [row] = await db.update(labourers).set(updates)
        .where(and(eq(labourers.id, id), eq(labourers.tenantId, ctx.tenantId!))).returning();
      if (!row) return res.status(404).json({ error: "Labourer not found" });
      await writeAudit({ action: "labour.updated", entityType: "labourer", entityId: id });
      res.json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.delete("/api/labour/:id", async (req, res) => {
    try {
      if (!guard(res)) return;
      const ctx = getContext()!; const id = parseInt(req.params.id, 10);
      const [m, p] = await Promise.all([
        db.select({ id: labourMuster.id }).from(labourMuster).where(eq(labourMuster.labourerId, id)).limit(1),
        db.select({ id: labourPayments.id }).from(labourPayments).where(eq(labourPayments.labourerId, id)).limit(1),
      ]);
      const force = req.query.force === "true";
      if (p.length || (m.length && !force)) return res.status(409).json({ error: "Labourer has muster/payment history — deactivate instead" });
      await db.transaction(async (tx) => {
        await tx.delete(labourMuster).where(eq(labourMuster.labourerId, id));
        await tx.delete(labourAdvances).where(eq(labourAdvances.labourerId, id));
        await tx.delete(labourers).where(and(eq(labourers.id, id), eq(labourers.tenantId, ctx.tenantId!)));
      });
      res.json({ ok: true });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.get("/api/labour/muster", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!;
      const from = String(req.query.from ?? istToday()); const to = String(req.query.to ?? from);
      const conds: any[] = [eq(labourMuster.tenantId, ctx.tenantId!),
        gte(labourMuster.musterDate, from), lte(labourMuster.musterDate, to)];
      if (req.query.branch && req.query.branch !== "all") conds.push(eq(labourMuster.shopId, parseInt(String(req.query.branch), 10)));
      const rows = await db.select().from(labourMuster).where(and(...conds)).orderBy(labourMuster.musterDate);
      res.json({ muster: rows, totalPayable: r2(rows.reduce((s, r) => s + num(r.netPayable), 0)) });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });
  app.post("/api/labour/muster", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date ?? "") ? b.date : istToday();
      const entries: any[] = Array.isArray(b.entries) ? b.entries : [b];
      let saved = 0; const results: any[] = [];
      for (const e of entries) {
        const [lab] = await db.select().from(labourers).where(and(
          eq(labourers.id, parseInt(String(e.labourerId), 10)), eq(labourers.tenantId, ctx.tenantId!))).limit(1);
        if (!lab || !["present", "half_day", "absent"].includes(e.status)) continue;
        const wageRate = e.wageRate != null ? num(e.wageRate) : num(lab.dailyWage);
        const overtimeRate = e.overtimeRate != null ? num(e.overtimeRate) : num(lab.overtimePerHour);
        const calc = labourDayPayable({
          status: e.status, dailyWage: wageRate,
          halfDayWage: e.status === "half_day" ? (lab.halfDayWage ? num(lab.halfDayWage) : wageRate / 2) : null,
          overtimeHours: num(e.overtimeHours), overtimeRate, advanceGiven: num(e.advanceGiven),
        });
        const values = {
          tenantId: ctx.tenantId!, shopId: lab.shopId, labourerId: lab.id, musterDate: date,
          status: e.status, workType: e.workType || lab.workType, wageRate: String(wageRate),
          overtimeHours: String(num(e.overtimeHours)), overtimeRate: String(overtimeRate),
          advanceGiven: String(num(e.advanceGiven)), netPayable: String(calc.netPayable),
          notes: e.notes ?? null, markedBy: ctx.userId, updatedAt: new Date(),
        };
        const [row] = await db.insert(labourMuster).values(values).onConflictDoUpdate({
          target: [labourMuster.labourerId, labourMuster.musterDate], set: values,
        }).returning();
        await db.delete(labourAdvances).where(and(eq(labourAdvances.labourerId, lab.id),
          eq(labourAdvances.advanceDate, date), eq(labourAdvances.notes, "Advance given at muster"),
          eq(labourAdvances.status, "outstanding")));
        if (num(e.advanceGiven) > 0) {
          await db.insert(labourAdvances).values({
            tenantId: ctx.tenantId!, shopId: lab.shopId, labourerId: lab.id,
            amount: String(num(e.advanceGiven)), advanceDate: date,
            notes: "Advance given at muster", createdBy: ctx.userId,
          });
        }
        saved += 1; results.push(row);
      }
      await writeAudit({ action: "labour.muster_marked", entityType: "labour_muster", metadata: { date, saved } });
      res.json({ saved, date, muster: results });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.post("/api/labour/advances", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const [lab] = await db.select().from(labourers).where(and(
        eq(labourers.id, parseInt(String(b.labourerId), 10)), eq(labourers.tenantId, ctx.tenantId!))).limit(1);
      if (!lab || num(b.amount) <= 0) return res.status(400).json({ error: "Select labourer and enter a valid amount" });
      const [row] = await db.insert(labourAdvances).values({
        tenantId: ctx.tenantId!, shopId: lab.shopId, labourerId: lab.id, amount: String(num(b.amount)),
        advanceDate: b.date || istToday(), notes: b.notes ?? null, createdBy: ctx.userId,
      }).returning();
      res.status(201).json(row);
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.get("/api/labour/register", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!;
      const from = String(req.query.from ?? istToday().slice(0, 8) + "01");
      const to = String(req.query.to ?? istToday());
      const [labs, muster, payments, advances] = await Promise.all([
        labourRows(ctx.tenantId!),
        db.select().from(labourMuster).where(and(eq(labourMuster.tenantId, ctx.tenantId!),
          gte(labourMuster.musterDate, from), lte(labourMuster.musterDate, to))),
        db.select().from(labourPayments).where(eq(labourPayments.tenantId, ctx.tenantId!)).orderBy(desc(labourPayments.id)),
        db.select().from(labourAdvances).where(eq(labourAdvances.tenantId, ctx.tenantId!)).orderBy(desc(labourAdvances.id)),
      ]);
      const rows = labs.map((l) => {
        const mine = muster.filter((m) => m.labourerId === l.id);
        return { labourer: l, present: mine.filter((m) => m.status === "present").length,
          half: mine.filter((m) => m.status === "half_day").length,
          absent: mine.filter((m) => m.status === "absent").length,
          overtimeHours: r2(mine.reduce((s, m) => s + num(m.overtimeHours), 0)),
          earnedInPeriod: r2(mine.reduce((s, m) => s + num(m.netPayable) + num(m.advanceGiven), 0)) };
      });
      const byWorkType: Record<string, number> = {};
      for (const m of muster) byWorkType[m.workType || "helper"] = r2((byWorkType[m.workType || "helper"] ?? 0) + num(m.netPayable) + num(m.advanceGiven));
      res.json({ from, to, rows, payments, advances, byWorkType,
        totalCost: r2(rows.reduce((s, r) => s + r.earnedInPeriod, 0)) });
    } catch (e) { res.status(500).json({ error: errMessage(e) }); }
  });

  app.post("/api/labour/payments", async (req, res) => {
    try {
      if (!guard(res, true)) return;
      const ctx = getContext()!; const b = req.body ?? {};
      const [lab] = await db.select().from(labourers).where(and(
        eq(labourers.id, parseInt(String(b.labourerId), 10)), eq(labourers.tenantId, ctx.tenantId!))).limit(1);
      if (!lab) return res.status(404).json({ error: "Labourer not found" });
      const from = String(b.fromDate ?? istToday()); const to = String(b.toDate ?? from);
      const idem = b.idempotencyKey ? String(b.idempotencyKey) : `labour-${lab.id}-${from}-${to}-${num(b.amountPaid)}`;
      const [existing] = await db.select().from(labourPayments).where(and(
        eq(labourPayments.tenantId, ctx.tenantId!), eq(labourPayments.idempotencyKey, idem))).limit(1);
      if (existing) return res.json({ payment: existing, alreadyPaid: true });
      const muster = await db.select().from(labourMuster).where(and(
        eq(labourMuster.labourerId, lab.id), gte(labourMuster.musterDate, from), lte(labourMuster.musterDate, to)));
      const gross = r2(muster.reduce((s, m) => s + num(m.netPayable) + num(m.advanceGiven), 0));
      const outstanding = await db.select().from(labourAdvances).where(and(
        eq(labourAdvances.labourerId, lab.id), eq(labourAdvances.status, "outstanding"))).orderBy(labourAdvances.id);
      const advanceTotal = r2(outstanding.reduce((s, a) => s + num(a.amount), 0));
      const advanceDeducted = Math.min(advanceTotal, num(b.advanceDeducted ?? advanceTotal));
      const amountPaid = b.amountPaid != null ? num(b.amountPaid) : Math.max(0, r2(gross - advanceDeducted));
      if (amountPaid < 0 || advanceDeducted < 0) return res.status(400).json({ error: "Amounts cannot be negative" });
      const priorPayments = await db.select().from(labourPayments).where(and(
        eq(labourPayments.labourerId, lab.id), gte(labourPayments.fromDate, from), lte(labourPayments.toDate, to)));
      const alreadySettled = r2(priorPayments.reduce((s2, p2) => s2 + num(p2.amountPaid) + num(p2.advanceDeducted), 0));
      if (r2(amountPaid + advanceDeducted) > r2(gross - alreadySettled) + 0.01)
        return res.status(400).json({ error: `Payment exceeds pending wages ₹${Math.max(0, r2(gross - alreadySettled))} for this period` });
      const cats = await seedExpenseCategories(lab.shopId);
      const cat = cats.find((c) => c.key === "labour") ?? cats.find((c) => c.key === "salary");
      const payment = await db.transaction(async (tx) => {
        const [again] = await tx.select().from(labourPayments).where(and(
          eq(labourPayments.tenantId, ctx.tenantId!), eq(labourPayments.idempotencyKey, idem))).limit(1);
        if (again) return again;
        let expenseId: number | null = null;
        const expenseAmount = r2(amountPaid + advanceDeducted);
        if (expenseAmount > 0) {
          const [exp] = await tx.insert(expenses).values({
            shopId: lab.shopId, categoryId: cat?.id ?? null, category: cat?.key ?? "labour",
            amount: String(expenseAmount), expenseDate: new Date(),
            paidTo: lab.nameTa || lab.name,
            paymentMode: ["cash", "upi", "bank", "cheque"].includes(b.paymentMode) ? b.paymentMode : "cash",
            billNo: `WAGE-${lab.id}-${to}`, notes: `Daily wages ${from} to ${to}`,
            status: "approved", createdBy: ctx.userId, approvedBy: ctx.userId,
          }).returning();
          expenseId = exp.id;
        }
        const [row] = await tx.insert(labourPayments).values({
          tenantId: ctx.tenantId!, shopId: lab.shopId, labourerId: lab.id, fromDate: from, toDate: to,
          grossAmount: String(gross), advanceDeducted: String(advanceDeducted), amountPaid: String(amountPaid),
          paymentMode: (["cash", "upi", "bank", "cheque"].includes(b.paymentMode) ? b.paymentMode : "cash") as any,
          expenseId, idempotencyKey: idem, notes: b.notes ?? null, createdBy: ctx.userId,
        }).returning();
        let remaining = advanceDeducted;
        for (const a of outstanding) {
          if (remaining <= 0) break;
          if (num(a.amount) <= remaining) {
            await tx.update(labourAdvances).set({ status: "recovered", recoveredPaymentId: row.id }).where(eq(labourAdvances.id, a.id));
            remaining = r2(remaining - num(a.amount));
          } else if (remaining > 0) {
            await tx.update(labourAdvances).set({ amount: String(r2(num(a.amount) - remaining)) }).where(eq(labourAdvances.id, a.id));
            remaining = 0;
          }
        }
        return row;
      });
      await writeAudit({ action: "labour.wages_paid", entityType: "labour_payment", entityId: payment.id,
        metadata: { labourerId: lab.id, amountPaid: payment.amountPaid, expenseId: payment.expenseId } });
      let whatsapp: any = null;
      if (b.sendWhatsApp && lab.mobile) {
        whatsapp = await whatsAppManager.sendCustomMessage(lab.shopId, lab.mobile,
          `கூலி / Wages ${from} - ${to}\n${lab.nameTa || lab.name}\nGross: ₹${gross}\nAdvance deducted: ₹${advanceDeducted}\nPaid: ₹${amountPaid}\nநன்றி!`).catch((e) => ({ accepted: false, reason: errMessage(e) }));
      }
      res.status(201).json({ payment, whatsapp });
    } catch (e: any) {
      if (e?.code === "23505") return res.json({ alreadyPaid: true });
      res.status(500).json({ error: errMessage(e) });
    }
  });
}
