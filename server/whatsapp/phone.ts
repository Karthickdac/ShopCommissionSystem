// India-first phone normalization for WhatsApp recipients.
// Accepts 9876543210, 09876543210, +91 98765 43210, 919876543210 and
// returns the canonical international digits form "919876543210".
// Non-Indian international numbers (11-15 digits with country code) are
// accepted as-is so a shop can still message an out-of-country supplier.

export interface NormalizedPhone {
  /** International digits, no '+', e.g. "919876543210". */
  digits: string;
  /** WhatsApp JID, e.g. "919876543210@s.whatsapp.net". */
  jid: string;
  isIndian: boolean;
}

const INDIAN_MOBILE = /^[6-9]\d{9}$/;

export function normalizePhone(raw: unknown): NormalizedPhone | null {
  if (raw == null) return null;
  let digits = String(raw).replace(/\D/g, "");
  if (!digits) return null;
  // 00 international prefix
  if (digits.startsWith("00")) digits = digits.slice(2);

  // Indian forms
  if (digits.length === 10 && INDIAN_MOBILE.test(digits)) {
    return indian(digits);
  }
  if (digits.length === 11 && digits.startsWith("0") && INDIAN_MOBILE.test(digits.slice(1))) {
    return indian(digits.slice(1));
  }
  if (digits.length === 12 && digits.startsWith("91") && INDIAN_MOBILE.test(digits.slice(2))) {
    return indian(digits.slice(2));
  }
  // A 10-digit number that is not a valid Indian mobile is rejected rather
  // than guessed at (landlines / typos must not silently message strangers).
  if (digits.length <= 10) return null;
  // Other international numbers: country code + subscriber, 11-15 digits.
  if (digits.length >= 11 && digits.length <= 15 && !digits.startsWith("0")) {
    return { digits, jid: `${digits}@s.whatsapp.net`, isIndian: false };
  }
  return null;
}

function indian(mobile10: string): NormalizedPhone {
  const digits = `91${mobile10}`;
  return { digits, jid: `${digits}@s.whatsapp.net`, isIndian: true };
}

export function isValidPhone(raw: unknown): boolean {
  return normalizePhone(raw) != null;
}

/** Mask for UI lists/logs: keep country code + last 3 digits. */
export function maskPhone(raw: unknown): string {
  const normalized = normalizePhone(raw);
  const digits = normalized?.digits ?? String(raw ?? "").replace(/\D/g, "");
  if (digits.length < 7) return "***";
  // Legacy log rows can carry a malformed prefix (e.g. 11 digits starting
  // with the mobile itself, which used to render as "+7 ******470").
  // If the last 10 digits are an Indian mobile, it is an Indian number.
  const last10 = digits.slice(-10);
  if (INDIAN_MOBILE.test(last10)) return `+91 ******${digits.slice(-3)}`;
  const country = digits.length > 10 ? digits.slice(0, digits.length - 10) : "";
  return `${country ? `+${country} ` : ""}******${digits.slice(-3)}`;
}

/** Display form for the connected shop number (admin's own number, unmasked). */
export function formatPhoneDisplay(digits: string): string {
  const d = digits.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return `+${d}`;
}
