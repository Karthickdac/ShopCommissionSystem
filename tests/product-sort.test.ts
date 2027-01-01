import { test } from "node:test";
import assert from "node:assert/strict";
import { sortProducts, isDamageProduct } from "../shared/product-sort";
import { transliterateTamil } from "../shared/tamil-transliterate";

test("products alphabetical, Damage grouped last", () => {
  const input = [
    { englishName: "Katla-Damage", category: "Damage" },
    { englishName: "Vanjaram-B(VJ-I)" },
    { englishName: "Ayilai-B" },
    { englishName: "Damage Ooli", category: "Damage" },
    { englishName: "Katla-B" },
    { englishName: "Ayilai-Damage", category: "Damage" },
    { englishName: "Belt Mural (P.Koli)" },
  ];
  assert.deepEqual(sortProducts(input).map((p) => p.englishName), [
    "Ayilai-B", "Belt Mural (P.Koli)", "Katla-B", "Vanjaram-B(VJ-I)",
    "Ayilai-Damage", "Damage Ooli", "Katla-Damage",
  ]);
  assert.equal(isDamageProduct({ englishName: "Kilangaan-Damage" }), true);
  assert.equal(isDamageProduct({ englishName: "Katla-B" }), false);
});

test("Koli and Kozhi are distinct", () => {
  assert.equal(transliterateTamil("koli"), "கோலி");
  assert.equal(transliterateTamil("kozhi"), "கோழி");
  assert.notEqual(transliterateTamil("koli"), transliterateTamil("kozhi"));
});

import { productMatchesQuery } from "../shared/product-aliases";
test("Samba alias Kizhisa search", () => {
  const samba = { englishName: "Samba-B", tamilName: "சாம்பா-பெரியது" };
  assert.equal(productMatchesQuery(samba, "kizhisa"), true);
  assert.equal(productMatchesQuery(samba, "கிழிசா"), true);
  assert.equal(productMatchesQuery(samba, "samba"), true);
  assert.equal(productMatchesQuery({ englishName: "Belt Mural (P.Koli)", tamilName: "கோலி" }, "kozhi"), false);
});
