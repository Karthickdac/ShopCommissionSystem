-- Scale/performance indexes (2026-12-30): hot lookup paths as history grows.
-- Plain CREATE INDEX IF NOT EXISTS (Drizzle migrations run in a tx, so no
-- CONCURRENTLY here; tables are still small — build now before they grow).
CREATE INDEX IF NOT EXISTS sales_shop_bill_idx ON sales (shop_id, bill_no);
CREATE INDEX IF NOT EXISTS sales_shop_party_date_idx ON sales (shop_id, party_id, sale_date);
CREATE INDEX IF NOT EXISTS sales_shop_customer_date_idx ON sales (shop_id, customer_id, sale_date);
CREATE INDEX IF NOT EXISTS sales_shop_product_date_idx ON sales (shop_id, product_id, sale_date);
CREATE INDEX IF NOT EXISTS sales_unbilled_idx ON sales (shop_id, party_id) WHERE is_included_in_supplier_bill = false;
CREATE INDEX IF NOT EXISTS sales_customer_total_idx ON sales (customer_id) INCLUDE (total);
CREATE INDEX IF NOT EXISTS purchases_shop_party_bill_idx ON purchases (shop_id, party_id, bill_number, purchase_date);
CREATE INDEX IF NOT EXISTS purchases_shop_product_date_idx ON purchases (shop_id, product_id, purchase_date);
CREATE INDEX IF NOT EXISTS collections_shop_customer_date_idx ON collections (shop_id, customer_id, collection_date);
CREATE INDEX IF NOT EXISTS collections_customer_amount_idx ON collections (customer_id) INCLUDE (amount);
CREATE INDEX IF NOT EXISTS supplier_payments_shop_party_date_idx ON supplier_payments (shop_id, party_id, payment_date);
CREATE INDEX IF NOT EXISTS purchase_vouchers_shop_party_active_idx ON purchase_vouchers (shop_id, party_id, is_active, voucher_date);
CREATE INDEX IF NOT EXISTS purchase_vouchers_shop_product_idx ON purchase_vouchers (shop_id, product_id);
CREATE INDEX IF NOT EXISTS stock_movements_shop_date_idx ON stock_movements (shop_id, movement_date);
CREATE INDEX IF NOT EXISTS stock_movements_shop_product_date_idx ON stock_movements (shop_id, product_id, movement_date);
CREATE INDEX IF NOT EXISTS users_username_idx ON users (username);
CREATE INDEX IF NOT EXISTS users_shop_idx ON users (shop_id);
CREATE INDEX IF NOT EXISTS cities_shop_idx ON cities (shop_id);
CREATE INDEX IF NOT EXISTS shop_print_headers_shop_idx ON shop_print_headers (shop_id);
CREATE INDEX IF NOT EXISTS payment_links_customer_idx ON payment_links (customer_id);
CREATE INDEX IF NOT EXISTS payment_link_payments_shop_idx ON payment_link_payments (shop_id);
CREATE INDEX IF NOT EXISTS payment_link_payments_status_idx ON payment_link_payments (status);
CREATE INDEX IF NOT EXISTS payment_link_payments_link_idx ON payment_link_payments (payment_link_id);
CREATE INDEX IF NOT EXISTS customers_shop_name_idx ON customers (shop_id, name);
CREATE INDEX IF NOT EXISTS parties_shop_name_idx ON parties (shop_id, name);
CREATE INDEX IF NOT EXISTS products_shop_name_idx ON products (shop_id, english_name);
