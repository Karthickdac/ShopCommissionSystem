import { test } from "node:test";
import assert from "node:assert/strict";
import { validatePassword, validateSignup, PASSWORD_MIN_LENGTH } from "../shared/saas";

// Regression: an 11-character password was rejected on password change with
// "must be 8 digit". The rule is AT LEAST 8 characters on every path
// (signup, forced change, user/staff create + reset, platform create).
test("password rule: 7 rejected, 8 / 11 / 20 accepted", () => {
  assert.equal(PASSWORD_MIN_LENGTH, 8);
  assert.ok(validatePassword("1234567")); // 7 -> rejected
  assert.equal(validatePassword("12345678"), null); // 8
  assert.equal(validatePassword("12345678901"), null); // 11 (reported case)
  assert.equal(validatePassword("12345678901234567890"), null); // 20
  assert.ok(validatePassword("")); // empty rejected
  assert.ok(validatePassword(undefined));
});

test("signup accepts 8 / 11 / 20-char passwords, rejects 7", () => {
  const signup = (password: string) => validateSignup({
    businessName: "Alpha Fish", ownerName: "Owner", mobile: "9876543210",
    email: "o@example.com", password,
  }).ok;
  assert.equal(signup("pass-123"), true); // 8
  assert.equal(signup("pass-123456"), true); // 11
  assert.equal(signup("pass-123456789012345"), true); // 20
  assert.equal(signup("pass-12"), false); // 7
});
