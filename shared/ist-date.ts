/** IST (Asia/Kolkata, UTC+5:30, no DST) calendar-date helpers.
 *
 * Date-only business entries (collection date picked from a date input)
 * must land on the SAME calendar day in every view: Union Collection
 * "Collected Today", dashboard IST day window, reports, print. Storing
 * them at UTC midnight made UTC-date comparisons (toISOString().split)
 * and IST-date comparisons disagree around the boundary, so a collection
 * could show in Recent with yesterday's date and ₹0 in Collected Today.
 * Anchoring date-only values at IST noon keeps the calendar date
 * identical in IST, UTC and any device timezone. */

export const istDateKey = (d: Date | string): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(d));

export const istTodayKey = (now: Date = new Date()): string => istDateKey(now);

/** Parse a business date value. "YYYY-MM-DD" (date input) and legacy
 *  UTC-midnight ISO strings (old client: new Date("YYYY-MM-DD")
 *  .toISOString()) are date-only intent -> IST noon of that date.
 *  Real timestamps pass through unchanged. */
export function parseBusinessDate(value: unknown): Date {
  if (value instanceof Date) {
    // Schema transforms turn "YYYY-MM-DD" into a UTC-midnight Date first.
    if (value.getUTCHours() === 0 && value.getUTCMinutes() === 0
      && value.getUTCSeconds() === 0 && value.getUTCMilliseconds() === 0) {
      return new Date(`${value.toISOString().slice(0, 10)}T12:00:00+05:30`);
    }
    return value;
  }
  const s = String(value ?? "").trim();
  const dateOnly = /^(\d{4}-\d{2}-\d{2})$/.exec(s)
    || /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/.exec(s);
  if (dateOnly) return new Date(`${dateOnly[1]}T12:00:00+05:30`);
  return new Date(s);
}

export const isSameIstDay = (a: Date | string, b: Date | string): boolean =>
  istDateKey(a) === istDateKey(b);
