export interface ShopDisplayInput {
  businessName?: string | null;
  tenantName?: string | null;
  branchName?: string | null;
  /** Branch row name (shops.name) — never the business name when a tenant exists. */
  name?: string | null;
  /** Branch row Tamil name (shops.tamil_name). */
  tamilName?: string | null;
}

/**
 * App-shell hierarchy, same rule as the letterhead: the business
 * (tenant) name is primary/biggest, the branch/market is secondary.
 * shop.name / shop.tamilName are the branch row, so they must never
 * outrank the business name (KMMD sidebar showed "Anna Fish Market").
 */
export function shopDisplayNames(
  shop: ShopDisplayInput | null | undefined,
  language: "en" | "ta" = "en",
  fallback = "SandhaiBook",
): { primary: string; branch: string | null } {
  const business = String(shop?.businessName || shop?.tenantName || "").trim();
  const branchRow = String(shop?.name || "").trim();
  const branchRowTa = String(shop?.tamilName || "").trim();

  let primary = business || branchRow || fallback;
  // No business name known: the branch row is all we have, Tamil if asked.
  if (!business && language === "ta" && branchRowTa) primary = branchRowTa;

  let branch = String(shop?.branchName || "").trim()
    || (business && branchRow && branchRow !== business ? branchRow : "");
  if (language === "ta" && branch && branchRowTa && /[\u0B80-\u0BFF]/.test(branchRowTa)) {
    branch = branchRowTa;
  }
  // Suppress duplicates and fragments (branch "YAZN" under "YAZN Fisheries").
  if (branch && (branch === primary || primary.toLowerCase().startsWith(branch.toLowerCase()))) {
    branch = "";
  }
  return { primary, branch: branch || null };
}
