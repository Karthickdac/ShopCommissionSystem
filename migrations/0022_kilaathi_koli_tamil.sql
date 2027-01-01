-- Kilaathi is Koli (கோலி), not Kozhi (கோழி). Fix Tamil names of every
-- product whose English name says Koli (Kilaathi(Koli,Leather), P.Koli,
-- R.Koli, ...) in all shops.
UPDATE products
SET tamil_name = replace(tamil_name, 'கோழி', 'கோலி')
WHERE english_name ILIKE '%koli%'
  AND tamil_name LIKE '%கோழி%';
