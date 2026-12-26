import { EXPENSE_CATEGORIES } from "@shared/profit-loss";
import { localizeLabel, localizeText, type PrintLang } from "@shared/print-documents";
export const currentLang = (): PrintLang => {
  try { return localStorage.getItem("app-language") === "ta" ? "ta" : "en"; } catch { return "en"; }
};

export const inr = (v: number) =>
  "₹" + Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const istToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export function presetRange(preset: string): { from: string; to: string } {
  const today = istToday();
  const [y, m, d] = today.split("-").map(Number);
  const fmt = (dt: Date) => dt.toISOString().slice(0, 10);
  if (preset === "today") return { from: today, to: today };
  if (preset === "week") {
    const base = new Date(Date.UTC(y, m - 1, d));
    const dow = (base.getUTCDay() + 6) % 7; // Monday start
    const from = new Date(base.getTime() - dow * 86400000);
    return { from: fmt(from), to: today };
  }
  return { from: `${y}-${String(m).padStart(2, "0")}-01`, to: today };
}

export const categoryLabel = (key: string, categories?: Array<{ key: string; nameEn: string; nameTa: string }>) => {
  const found = categories?.find((c) => c.key === key) ?? EXPENSE_CATEGORIES.find((c) => c.key === key);
  return found ? `${(found as any).nameTa ?? (found as any).ta} / ${(found as any).nameEn ?? (found as any).en}` : key;
};

export const isPurchaseChargeCategory = (key: string, categories?: Array<{ key: string; isPurchaseCharge?: boolean }>) =>
  categories?.find((c) => c.key === key)?.isPurchaseCharge ??
  EXPENSE_CATEGORIES.find((c) => c.key === key)?.purchaseCharge ?? false;

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const lang = currentLang();
  const esc = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const localHeaders = headers.map((h) => localizeLabel(h, lang));
  const localRows = rows.map((r) => r.map((v) =>
    typeof v === "string" && v.length <= 80 && v.includes(" / ") ? localizeText(v, lang) : v));
  const csv = "\uFEFF" + [localHeaders, ...localRows].map((r) => r.map(esc).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const TILE_GRADIENTS = [
  "from-rose-500 to-orange-400", "from-amber-500 to-yellow-400", "from-emerald-500 to-teal-400",
  "from-sky-500 to-blue-600", "from-violet-500 to-purple-600", "from-pink-500 to-rose-400",
  "from-cyan-500 to-sky-400", "from-lime-500 to-green-600", "from-orange-500 to-red-500",
  "from-indigo-500 to-blue-500", "from-teal-500 to-emerald-600", "from-fuchsia-500 to-pink-500",
  "from-slate-600 to-slate-800",
];
