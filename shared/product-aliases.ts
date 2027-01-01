// Known product aliases: searching/OCR for the alias finds the product.
// Samba is also called Kizhisa. Koli (கோலி) is NOT Kozhi (கோழி).
export const PRODUCT_ALIASES: Record<string, string[]> = {
  samba: ["kizhisa", "kilisa", "கிழிசா", "கிளிசா"],
  kizhisa: ["samba", "சாம்பா"],
  kilisa: ["samba", "சாம்பா"],
  "கிழிசா": ["samba", "சாம்பா"],
  "சாம்பா": ["kizhisa", "கிழிசா"],
};

export function productAliasesFor(name: string): string[] {
  const n = (name || "").toLowerCase();
  const out = new Set<string>();
  for (const [key, aliases] of Object.entries(PRODUCT_ALIASES)) {
    if (n.includes(key)) aliases.forEach((a) => out.add(a));
  }
  return Array.from(out);
}

/** True if query matches product English/Tamil name or a known alias. */
export function productMatchesQuery(
  product: { englishName?: string | null; tamilName?: string | null },
  query: string,
): boolean {
  const q = (query || "").trim().toLowerCase();
  if (!q) return true;
  const en = (product.englishName || "").toLowerCase();
  const ta = (product.tamilName || "").toLowerCase();
  if (en.includes(q) || ta.includes(q)) return true;
  // alias: query is an alias of this product, or product name is alias of query
  const aliases = [...productAliasesFor(en), ...productAliasesFor(ta)];
  if (aliases.some((a) => a.includes(q) || q.includes(a))) return true;
  return productAliasesFor(q).some((a) => en.includes(a) || ta.includes(a));
}
