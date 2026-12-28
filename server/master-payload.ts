// Master-data payload normalization (places/parties/customers/products/cities).
// The edit dialog sends the whole row plus form defaults: empty strings for
// optional fields, "" for placeId/gender, derived currentBalance, ids and
// timestamps. Previously those reached zod verbatim, so customer create /
// update failed with raw zod JSON whenever place or gender was blank, and
// editing "Current Balance" was silently ignored (ledger-derived).
const FIELDS: Record<string, string[]> = {
  places: ["tamilName", "englishName", "cityId"],
  parties: ["name", "mobile", "address", "bankName", "accountNumber", "ifscCode", "openingBalance"],
  customers: [
    "name", "englishName", "placeId", "aadhaar", "mobile", "address", "referredBy",
    "creditLimit", "openingBalance", "profilePhoto", "aadhaarFrontPhoto",
    "aadhaarBackPhoto", "dateOfBirth", "fatherName", "gender",
  ],
  products: ["tamilName", "englishName", "price", "unit", "category"],
  cities: ["name", "tamilName"],
};
const REQUIRED = new Set(["tamilName", "englishName", "name", "price", "unit"]);
const ID_FIELDS = new Set(["placeId", "cityId"]);

export function normalizeMasterPayload(type: string, body: any): Record<string, unknown> {
  const allowed = FIELDS[type] ?? Object.keys(body ?? {});
  const out: Record<string, unknown> = {};
  for (const field of allowed) {
    if (!(field in (body ?? {}))) continue;
    let value = body[field];
    if (typeof value === "string") value = value.trim();
    if (ID_FIELDS.has(field)) {
      if (value === "" || value == null) value = null;
      else value = parseInt(String(value), 10);
      out[field] = value;
      continue;
    }
    if (field === "openingBalance" && (value === "" || value == null)) value = "0";
    else if (value === "" && !REQUIRED.has(field)) value = null;
    out[field] = value;
  }
  return out;
}

/** Human-readable validation message instead of raw zod JSON in toasts. */
export function friendlyValidationError(error: any): string {
  const issues = error?.issues;
  if (Array.isArray(issues) && issues.length) {
    return issues.map((i: any) => {
      const field = (i.path ?? []).join(".") || "field";
      return `${field}: ${i.message}`;
    }).join("; ");
  }
  return error instanceof Error ? error.message : String(error);
}

export const isForeignKeyViolation = (e: any) =>
  e?.code === "23503" || /foreign key/i.test(String(e?.message || ""));
