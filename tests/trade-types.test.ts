import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TRADE_TYPES, TRADE_TYPE_INFO, normalizeTradeType, tradeInfo, tradeLabel,
  productLabel, expenseCategoryKeysForTrade, isValidUnit,
} from "../shared/trade-types";
import { validateSignup } from "../shared/saas";
import { computePurchaseAmounts } from "../server/money";

test("all 12 trade types have labels, units, charges, labour", () => {
  assert.equal(TRADE_TYPES.length, 12);
  for (const code of TRADE_TYPES) {
    const info = TRADE_TYPE_INFO[code];
    assert.ok(info.labelEn && info.labelTa, code);
    assert.ok(info.productLabelEn && info.productLabelTa, code);
    assert.ok(info.units.length >= 3 && info.units.every(isValidUnit), code);
    assert.ok(info.charges.some((c) => c.key === "commission"), code);
    assert.ok(info.labourTypes.length >= 5, code);
    for (const p of info.products) {
      assert.ok(p.englishName && p.tamilName && p.category, `${code}:${p.englishName}`);
      assert.ok(isValidUnit(p.unit), `${code}:${p.englishName} unit`);
    }
  }
});

test("fruit and vegetable templates seed their own products", () => {
  const fruit = tradeInfo("fruit_market").products.map((p) => p.englishName);
  assert.ok(fruit.includes("Mango") && fruit.includes("Banana"));
  assert.ok(!fruit.includes("Sankara"));
  const veg = tradeInfo("vegetable_market").products.map((p) => p.englishName);
  assert.ok(veg.includes("Tomato") && veg.includes("Drumstick"));
  const fish = tradeInfo("fish_market").products.map((p) => p.englishName);
  assert.ok(fish.includes("Sankara"));
});

test("ice charge/expense only for fish trade", () => {
  assert.ok(tradeInfo("fish_market").charges.some((c) => c.key === "ice"));
  for (const code of TRADE_TYPES.filter((c) => c !== "fish_market")) {
    assert.ok(!tradeInfo(code).charges.some((c) => c.key === "ice"), code);
    assert.ok(!expenseCategoryKeysForTrade(code).includes("ice"), code);
  }
  assert.ok(expenseCategoryKeysForTrade("fish_market").includes("ice"));
});

test("legacy fish_trading normalizes to fish_market; unknown to general", () => {
  assert.equal(normalizeTradeType("fish_trading"), "fish_market");
  assert.equal(normalizeTradeType("fruit_market"), "fruit_market");
  assert.equal(normalizeTradeType(""), "general_commission");
  assert.equal(normalizeTradeType("something_new"), "general_commission");
});

test("terminology labels follow trade and custom names", () => {
  assert.equal(tradeLabel("fruit_market", null, "en"), "Fruit Market");
  assert.equal(tradeLabel("fruit_market", null, "ta"), "பழ சந்தை");
  assert.equal(tradeLabel("other", "Turmeric Market", "en"), "Turmeric Market");
  assert.equal(productLabel("fish_market", null, "en"), "Fish");
  assert.equal(productLabel("vegetable_market", null, "ta"), "காய்கறி");
  assert.equal(productLabel("general_trader", "Goods", "en"), "Goods");
});

test("signup validation carries trade type; other needs a name", () => {
  const base = {
    businessName: "Vaigai Traders", ownerName: "Owner", mobile: "9876543210",
    email: "owner@example.com", password: "password-123",
  };
  const fruit = validateSignup({ ...base, tradeType: "fruit_market" });
  assert.ok(fruit.ok && fruit.value.tradeType === "fruit_market");
  const other = validateSignup({ ...base, tradeType: "other" });
  assert.ok(!other.ok);
  const otherNamed = validateSignup({ ...base, tradeType: "other", customTradeName: "Turmeric Market" });
  assert.ok(otherNamed.ok && otherNamed.value.customTradeName === "Turmeric Market");
  const dflt = validateSignup(base);
  assert.ok(dflt.ok && dflt.value.tradeType === "general_commission");
});

test("commission calculation unchanged for any trade", () => {
  // ₹1,000 gross, 10% commission, ₹85 charges -> ₹815 net (all trades).
  const r = computePurchaseAmounts({
    quantity: 10, price: 100, commissionPercent: 10,
    marketFee: 30, transport: 25, iceCharges: 0, boxCharges: 30,
  } as any);
  assert.equal(r.commission, "100.00");
  assert.equal(r.netAmount, "815.00");
});
