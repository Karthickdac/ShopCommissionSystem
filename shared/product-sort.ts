// Product ordering everywhere (POS, Masters, dropdowns, reports):
// alphabetical by English name, all Damage items grouped last
// (alphabetical within the Damage group).
export interface SortableProduct {
  englishName?: string | null;
  tamilName?: string | null;
  category?: string | null;
}

export function isDamageProduct(p: SortableProduct): boolean {
  const name = (p.englishName || "").trim().toLowerCase();
  const cat = (p.category || "").trim().toLowerCase();
  return cat === "damage" || name === "damage" || name.startsWith("damage ") || name.endsWith("-damage") || name.includes("-damage");
}

export function compareProducts(a: SortableProduct, b: SortableProduct): number {
  const da = isDamageProduct(a) ? 1 : 0;
  const db = isDamageProduct(b) ? 1 : 0;
  if (da !== db) return da - db;
  const na = (a.englishName || a.tamilName || "").trim();
  const nb = (b.englishName || b.tamilName || "").trim();
  return na.localeCompare(nb, "en", { numeric: true, sensitivity: "base" });
}

export function sortProducts<T extends SortableProduct>(products: T[]): T[] {
  return [...products].sort(compareProducts);
}
