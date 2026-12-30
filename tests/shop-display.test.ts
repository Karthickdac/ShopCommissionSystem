import assert from "node:assert/strict";
import test from "node:test";
import { shopDisplayNames } from "../shared/shop-display";

const kmmd = {
  businessName: "KMMD Fish Traders",
  branchName: "Anna Fish Market",
  name: "Anna Fish Market",
  tamilName: "அண்ணா மீன் சந்தை",
};

test("business name is primary, branch secondary (KMMD)", () => {
  assert.deepEqual(shopDisplayNames(kmmd, "en"), {
    primary: "KMMD Fish Traders",
    branch: "Anna Fish Market",
  });
});

test("Tamil UI: business stays primary, branch in Tamil", () => {
  assert.deepEqual(shopDisplayNames(kmmd, "ta"), {
    primary: "KMMD Fish Traders",
    branch: "அண்ணா மீன் சந்தை",
  });
});

test("tenantName fallback and branch derived from row name", () => {
  assert.deepEqual(
    shopDisplayNames({ tenantName: "RA Fisheries", name: "Kasivilangi Market", tamilName: "காசிவிளங்கி" }, "en"),
    { primary: "RA Fisheries", branch: "Kasivilangi Market" },
  );
});

test("branch fragment of business name is suppressed (YAZN)", () => {
  assert.deepEqual(
    shopDisplayNames({ businessName: "YAZN Fisheries- Dindigul", name: "YAZN", tamilName: "YAZN" }, "en"),
    { primary: "YAZN Fisheries- Dindigul", branch: null },
  );
});

test("no business name: branch row, Tamil when asked; empty falls back", () => {
  assert.deepEqual(shopDisplayNames({ name: "Anna Fish Market", tamilName: "அண்ணா மீன் சந்தை" }, "ta"),
    { primary: "அண்ணா மீன் சந்தை", branch: null });
  assert.deepEqual(shopDisplayNames(null, "en"), { primary: "SandhaiBook", branch: null });
  assert.deepEqual(shopDisplayNames(null, "en", "Platform"), { primary: "Platform", branch: null });
});
