// Clean bill numbers: no padded decimals anywhere.
// Qty 1.500 -> "1.5", 2.250 -> "2.25", 10.000 -> "10".
// Money 220.00 -> "220", 220.50 -> "220.5", 189110 -> "1,89,110".
const num = (value: number | string | null | undefined): number => {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};

const trim = (fixed: string): string =>
  fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;

/** Quantity: up to 3 decimals, trailing zeros removed. For inputs too. */
export function cleanQty(value: number | string | null | undefined): string {
  const n = num(value);
  const [int, frac] = trim(Math.abs(n).toFixed(3)).split(".");
  const grouped = Number(int).toLocaleString("en-IN");
  return `${n < 0 ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`;
}

/** Price/money amount without ₹: up to 2 decimals, trailing zeros removed. */
export function cleanMoney(value: number | string | null | undefined): string {
  const n = num(value);
  const [int, frac] = trim(Math.abs(n).toFixed(2)).split(".");
  const grouped = Number(int).toLocaleString("en-IN");
  return `${n < 0 ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`;
}

export function cleanINR(value: number | string | null | undefined): string {
  const n = num(value);
  return `${n < 0 ? "-" : ""}₹${cleanMoney(Math.abs(n))}`;
}

/** Percent: up to 1 decimal, trailing zero removed. 12.0 -> "12". */
export function cleanPercent(value: number | string | null | undefined): string {
  return trim(num(value).toFixed(1));
}

/** Ungrouped values safe for <input type="number"> (no commas): 1000, 1.5, 2.25. */
export function inputQty(value: number | string | null | undefined): string {
  return trim(num(value).toFixed(3));
}
export function inputMoney(value: number | string | null | undefined): string {
  return trim(num(value).toFixed(2));
}
/** Comma-safe parse for any clean-formatted value ("1,000" -> 1000). */
export function parseClean(value: number | string | null | undefined): number {
  return num(value);
}
