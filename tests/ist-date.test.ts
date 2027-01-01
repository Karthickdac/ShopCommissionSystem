import assert from "node:assert/strict";
import test from "node:test";
import { parseBusinessDate, istDateKey, istTodayKey, isSameIstDay } from "../shared/ist-date";

test("date-only collection lands on that IST calendar day", () => {
  const d = parseBusinessDate("2026-12-31");
  assert.equal(istDateKey(d), "2026-12-31");
  // Same calendar date in UTC too, so no view disagrees.
  assert.equal(d.toISOString().slice(0, 10), "2026-12-31");
});

test("legacy UTC-midnight ISO from old client keeps intended date", () => {
  assert.equal(istDateKey(parseBusinessDate("2026-12-31T00:00:00.000Z")), "2026-12-31");
  assert.equal(istDateKey(parseBusinessDate(new Date("2026-12-31T00:00:00.000Z"))), "2026-12-31");
});

test("real timestamps pass through; IST day boundary respected", () => {
  const evening = new Date("2026-12-31T14:59:00.000Z"); // 20:29 IST, screenshot time
  assert.equal(parseBusinessDate(evening).getTime(), evening.getTime());
  assert.equal(istDateKey(evening), "2026-12-31");
  // 2026-12-31 00:30 IST = 30 Dec 19:00 UTC, but IST day is 31st.
  assert.equal(istDateKey(new Date("2026-12-30T19:00:00.000Z")), "2026-12-31");
  assert.equal(isSameIstDay(parseBusinessDate("2026-12-31"), evening), true);
  assert.equal(isSameIstDay(parseBusinessDate("2026-12-30"), evening), false);
});

test("today key uses IST, not UTC", () => {
  assert.equal(istTodayKey(new Date("2026-12-30T19:00:00.000Z")), "2026-12-31");
});

test("stored noon value sits inside dashboard IST day window", () => {
  const stored = parseBusinessDate("2026-12-31").getTime();
  const dayStart = Date.parse("2026-12-31T00:00:00+05:30");
  assert.ok(stored >= dayStart && stored < dayStart + 86400000);
});
