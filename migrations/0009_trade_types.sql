-- Generalize beyond fish markets: trade type per shop/business.
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "trade_type" text DEFAULT 'general_commission' NOT NULL;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "custom_trade_name" text;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "product_label" text;
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "category" text;
ALTER TABLE "purchases" ADD COLUMN IF NOT EXISTS "wastage_quantity" numeric(10, 3) DEFAULT '0';
ALTER TABLE "purchases" ADD COLUMN IF NOT EXISTS "unit" text;
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "wastage_quantity" numeric(10, 3) DEFAULT '0';
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "unit" text;
-- Existing shops were fish trading (legacy default): keep them fish.
UPDATE "tenants" SET "trade_type" = 'fish_market'
WHERE "trade_type" = 'general_commission'
  AND id IN (SELECT DISTINCT tenant_id FROM "shops" WHERE business_type ILIKE '%fish%');
UPDATE "shops" SET "business_type" = 'fish_market' WHERE business_type ILIKE '%fish%';
