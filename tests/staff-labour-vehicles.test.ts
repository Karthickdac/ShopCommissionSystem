import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSalary, labourDayPayable, tripTotalCost, expiryAlerts, mileageKmPerLitre, STAFF_ROLES } from "../shared/staff";
import { hasPermission } from "../shared/rbac";

test("salary: monthly attendance -> net with advance/overtime/bonus/deductions", () => {
  const r = computeSalary({ salaryType: "monthly", salaryAmount: 30000, daysInMonth: 30,
    presentDays: 24, halfDays: 2, absentDays: 3, leaveDays: 1,
    advances: 2000, deductions: 500, overtime: 1000, bonus: 500 });
  assert.equal(r.payableDays, 26);
  assert.equal(r.gross, 26000);
  assert.equal(r.net, 25000);
});

test("salary: daily wage staff", () => {
  const r = computeSalary({ salaryType: "daily", salaryAmount: 800, daysInMonth: 31,
    presentDays: 20, halfDays: 2, absentDays: 5, leaveDays: 0, advances: 1000 });
  assert.equal(r.payableDays, 21);
  assert.equal(r.gross, 16800);
  assert.equal(r.net, 15800);
});

test("labour day: present + overtime - advance; half day; absent", () => {
  assert.deepEqual(labourDayPayable({ status: "present", dailyWage: 700, overtimeHours: 2, overtimeRate: 100, advanceGiven: 200 }),
    { base: 700, overtime: 200, netPayable: 700 });
  assert.equal(labourDayPayable({ status: "half_day", dailyWage: 700, halfDayWage: 400 }).netPayable, 400);
  assert.equal(labourDayPayable({ status: "half_day", dailyWage: 700 }).netPayable, 350);
  assert.equal(labourDayPayable({ status: "absent", dailyWage: 700 }).netPayable, 0);
});

test("roles: cashier/viewer cannot access staff admin or finance; purchase/collection scoped", () => {
  assert.equal(hasPermission("cashier", "admin.users"), false);
  assert.equal(hasPermission("cashier", "finance.view_all_financial"), false);
  assert.equal(hasPermission("viewer", "sales.create"), false);
  assert.equal(hasPermission("purchase", "inventory.purchase"), true);
  assert.equal(hasPermission("purchase", "admin.users"), false);
  assert.equal(hasPermission("collection", "finance.collections"), true);
  assert.equal(hasPermission("collection", "inventory.purchase"), false);
  assert.ok(STAFF_ROLES.includes("purchase") && STAFF_ROLES.includes("viewer"));
});

test("trip cost calc excludes driver advance (advance is not a cost)", () => {
  const total = tripTotalCost({ freightCharge: 3000, loadingCharge: 500, unloadingCharge: 500,
    iceCharge: 300, boxCharge: 200, tollCharge: 150, fuelCharge: 1000, otherCharge: 50,
    hireCharge: 0, driverAdvance: 2000 });
  assert.equal(total, 5700);
});

test("vehicle expiry alerts: expired + within 30 days only", () => {
  const alerts = expiryAlerts({ rcExpiry: "2026-12-20", insuranceExpiry: "2027-01-10",
    permitExpiry: "2027-06-01", fitnessExpiry: null }, "2026-12-26");
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].expired, true);
  assert.equal(alerts[1].daysLeft, 15);
});

test("mileage from fuel logs with odometer", () => {
  assert.equal(mileageKmPerLitre([
    { litres: 20, odometerKm: 10000 }, { litres: 25, odometerKm: 10300 }, { litres: 25, odometerKm: 10600 },
  ]), 12);
  assert.equal(mileageKmPerLitre([{ litres: 20, odometerKm: 10000 }]), null);
});
