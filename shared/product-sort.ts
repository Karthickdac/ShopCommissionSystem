// Product ordering everywhere (POS, Masters, dropdowns, reports):
// alphabetical by English name, all Damage/Dead items grouped last
// (alphabetical within the Damage/Dead group).
export interface SortableProduct {
  englishName?: string | null;
  tamilName?: string | null;
  category?: string | null;
}

export function isDamageProduct(p: SortableProduct): boolean {
  const name = (p.englishName || "").trim().toLowerCase();
  const cat = (p.category || "").trim().toLowerCase();
  return (
    cat === "damage" || cat === "dead" ||
    name === "damage" || name === "dead" ||
    name.startsWith("damage ") || name.startsWith("dead ") ||
    name.includes("-damage") || name.includes("-dead")
  );
}

export const isDamageOrDeadProduct = isDamageProduct;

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
