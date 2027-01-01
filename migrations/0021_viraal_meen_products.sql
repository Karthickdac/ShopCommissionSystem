-- Viraal Meen B/M/S + Dead for every shop (2027-01-01).
-- Idempotent: only inserts where the shop has no active item of that name.
INSERT INTO products (shop_id, tamil_name, english_name, price, unit, reorder_level, category, is_active)
SELECT s.id, v.tamil_name, v.english_name, 0, 'kg', 0, v.category, true
FROM shops s
CROSS JOIN (VALUES
  ('விரால் மீன்-B', 'Viraal Meen-B', 'Fish'),
  ('விரால் மீன்-M', 'Viraal Meen-M', 'Fish'),
  ('விரால் மீன்-S', 'Viraal Meen-S', 'Fish'),
  ('விரால் மீன்-டெட்', 'Viraal Meen-Dead', 'Dead')
) AS v(tamil_name, english_name, category)
WHERE NOT EXISTS (
  SELECT 1 FROM products p
  WHERE p.shop_id = s.id
    AND lower(p.english_name) = lower(v.english_name)
    AND p.is_active = true
);
