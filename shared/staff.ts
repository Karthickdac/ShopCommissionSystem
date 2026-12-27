// Staff Management shared definitions: roles mapped to the existing
// permission system + pure attendance->salary calculation (unit-tested).

export const STAFF_ROLES = [
  "admin", "manager", "cashier", "purchase", "collection", "accountant", "viewer", "salesman",
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_ROLE_INFO: Record<string, { en: string; ta: string; summaryEn: string; summaryTa: string; color: string }> = {
  admin: { en: "Shop Admin", ta: "கடை நிர்வாகி", summaryEn: "Full access: staff, branches, finance, billing, settings", summaryTa: "முழு அணுகல்: பணியாளர், கிளை, நிதி, பில்லிங், அமைப்புகள்", color: "bg-red-100 text-red-800" },
  manager: { en: "Manager", ta: "மேலாளர்", summaryEn: "Day-to-day operations, staff view/attendance, reports; no billing/settings", summaryTa: "தினசரி செயல்பாடுகள், வருகை, அறிக்கைகள்", color: "bg-violet-100 text-violet-800" },
  cashier: { en: "Cashier / POS", ta: "காசாளர் / POS", summaryEn: "POS sales and collections only; no staff or finance reports", summaryTa: "POS விற்பனை மற்றும் வசூல் மட்டும்", color: "bg-green-100 text-green-800" },
  purchase: { en: "Purchase", ta: "கொள்முதல்", summaryEn: "Purchases, vouchers and supplier bills", summaryTa: "கொள்முதல், வவுச்சர், சப்ளையர் பில்", color: "bg-amber-100 text-amber-800" },
  collection: { en: "Collection", ta: "வசூல்", summaryEn: "Customer collections and balances", summaryTa: "வாடிக்கையாளர் வசூல் மற்றும் இருப்பு", color: "bg-sky-100 text-sky-800" },
  accountant: { en: "Accountant", ta: "கணக்காளர்", summaryEn: "Finance, expenses, payments and reports", summaryTa: "நிதி, செலவு, கட்டணம், அறிக்கைகள்", color: "bg-blue-100 text-blue-800" },
  viewer: { en: "Viewer", ta: "பார்வையாளர்", summaryEn: "Read-only dashboard and sales view", summaryTa: "படிக்க மட்டும்", color: "bg-slate-100 text-slate-700" },
  salesman: { en: "Salesman", ta: "விற்பனையாளர்", summaryEn: "Sales and customer management", summaryTa: "விற்பனை மற்றும் வாடிக்கையாளர்", color: "bg-yellow-100 text-yellow-800" },
};

export type AttendanceStatus = "present" | "absent" | "half_day" | "leave";
export const ATTENDANCE_STATUSES: AttendanceStatus[] = ["present", "absent", "half_day", "leave"];

export interface SalaryInput {
  salaryType: "monthly" | "daily";
  salaryAmount: number; // monthly salary or daily wage
  daysInMonth: number;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  leaveDays: number; // paid leave counts as payable
  advances?: number;
  deductions?: number;
  overtime?: number;
  bonus?: number;
}
export interface SalaryResult {
  payableDays: number; gross: number; advances: number; deductions: number;
  overtime: number; bonus: number; net: number;
}
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

export function computeSalary(i: SalaryInput): SalaryResult {
  const payableDays = r2(i.presentDays + i.halfDays * 0.5 + i.leaveDays);
  const gross = i.salaryType === "daily"
    ? r2(i.salaryAmount * payableDays)
    : r2(i.daysInMonth > 0 ? (i.salaryAmount / i.daysInMonth) * Math.min(payableDays, i.daysInMonth) : 0);
  const advances = r2(i.advances ?? 0), deductions = r2(i.deductions ?? 0);
  const overtime = r2(i.overtime ?? 0), bonus = r2(i.bonus ?? 0);
  return { payableDays, gross, advances, deductions, overtime, bonus,
    net: r2(Math.max(0, gross + overtime + bonus - advances - deductions)) };
}

export function daysInMonth(period: string): number {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
export const maskLast4 = (v?: string | null) => {
  const d = String(v ?? "").replace(/\s+/g, "");
  return d.length <= 4 ? (d ? "••••" : null) : `••••${d.slice(-4)}`;
};
export const isValidPeriod = (p: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p);

export const WORK_TYPES = ["loading","unloading","cleaning","cutting","packing","sorting","grading","weighing","garland","husking","auction","driver","helper","ice_box","custom"] as const;
export const WORK_TYPE_LABELS: Record<string,{en:string;ta:string}> = {
  loading:{en:"Loading",ta:"ஏற்றுதல்"}, unloading:{en:"Unloading",ta:"இறக்குதல்"},
  cleaning:{en:"Cleaning",ta:"சுத்தம்"}, cutting:{en:"Cutting",ta:"வெட்டுதல்"},
  packing:{en:"Packing",ta:"பேக்கிங்"}, driver:{en:"Driver",ta:"ஓட்டுநர்"},
  helper:{en:"Helper",ta:"உதவியாளர்"}, ice_box:{en:"Ice / Box work",ta:"ஐஸ் / பெட்டி வேலை"},
  sorting:{en:"Sorting",ta:"பிரித்தல்"}, grading:{en:"Grading",ta:"தரம் பிரித்தல்"},
  weighing:{en:"Weighing",ta:"எடை போடுதல்"}, garland:{en:"Garland Making",ta:"மாலை கட்டுதல்"},
  husking:{en:"Husking",ta:"உரித்தல்"}, auction:{en:"Auction Help",ta:"ஏல உதவி"},
  custom:{en:"Other",ta:"மற்றவை"},
};
export function labourDayPayable(i:{status:string;dailyWage:number;halfDayWage?:number|null;overtimeHours?:number;overtimeRate?:number;advanceGiven?:number}) {
  const base = i.status==="present" ? i.dailyWage : i.status==="half_day" ? (i.halfDayWage ?? i.dailyWage/2) : 0;
  const overtime = r2((i.overtimeHours??0)*(i.overtimeRate??0));
  return { base: r2(base), overtime, netPayable: r2(Math.max(0, base+overtime-(i.advanceGiven??0))) };
}

export const VEHICLE_TYPES = ["mini_truck","pickup","auto","lorry","bike","custom"] as const;
export const VEHICLE_TYPE_LABELS: Record<string,{en:string;ta:string}> = {
  mini_truck:{en:"Mini Truck",ta:"மினி லாரி"}, pickup:{en:"Pickup",ta:"பிக்கப்"},
  auto:{en:"Auto",ta:"ஆட்டோ"}, lorry:{en:"Lorry",ta:"லாரி"}, bike:{en:"Bike",ta:"பைக்"}, custom:{en:"Other",ta:"மற்றவை"},
};
export function tripTotalCost(c: Record<string, number | string | undefined>) {
  const keys = ["freightCharge","loadingCharge","unloadingCharge","iceCharge","boxCharge","tollCharge","fuelCharge","otherCharge","hireCharge"];
  return r2(keys.reduce((s,k)=>s+(Number(c[k])||0),0));
}
export function expiryAlerts(v: Record<string,string|null|undefined>, today: string, withinDays=30) {
  const out: Array<{field:string;date:string;daysLeft:number;expired:boolean}> = [];
  for (const field of ["rcExpiry","insuranceExpiry","permitExpiry","fitnessExpiry"]) {
    const d = v[field]; if (!d) continue;
    const daysLeft = Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
    if (daysLeft <= withinDays) out.push({ field, date: d, daysLeft, expired: daysLeft < 0 });
  }
  return out;
}
export function mileageKmPerLitre(logs: Array<{litres:number|string;odometerKm?:number|string|null}>) {
  const withOdo = logs.filter(l=>Number(l.odometerKm)>0);
  if (withOdo.length < 2) return null;
  const sorted = [...withOdo].sort((a,b)=>Number(a.odometerKm)-Number(b.odometerKm));
  const distance = Number(sorted[sorted.length-1].odometerKm) - Number(sorted[0].odometerKm);
  const litres = sorted.slice(1).reduce((s,l)=>s+Number(l.litres),0);
  return litres>0 && distance>0 ? r2(distance/litres) : null;
}
