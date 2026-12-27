-- Approved SandhaiBook pricing (Karthick, 2026-12-28):
-- Basic ₹999/mo, Pro ₹1,999/mo, Premium ₹2,999/mo; yearly = 10 months.
-- Internal codes starter/growth/enterprise retained so existing
-- subscriptions (YAZN trial) are grandfathered unchanged.
UPDATE "plans" SET
  "name" = 'Basic',
  "description" = '1 branch — POS, bills, collections & WhatsApp bills',
  "price_monthly_paise" = 99900, "price_yearly_paise" = 999000,
  "max_shops" = 1, "max_users" = 5, "max_bills_per_month" = 1000, "max_whatsapp_per_month" = 500,
  "features" = '{"multiShop":false,"whatsappWeb":true,"reportsPdf":true,"ocr":false,"staffLabour":false,"vehicles":false,"profitLoss":false,"prioritySupport":false}'::jsonb,
  "updated_at" = now()
WHERE "code" = 'starter';
--> statement-breakpoint
UPDATE "plans" SET
  "name" = 'Pro',
  "description" = 'Multi-branch + staff/labour, vehicles, reports & P&L',
  "price_monthly_paise" = 199900, "price_yearly_paise" = 1999000,
  "max_shops" = 3, "max_users" = 15, "max_bills_per_month" = 5000, "max_whatsapp_per_month" = 3000,
  "features" = '{"multiShop":true,"whatsappWeb":true,"reportsPdf":true,"ocr":true,"staffLabour":true,"vehicles":true,"profitLoss":true,"prioritySupport":false}'::jsonb,
  "updated_at" = now()
WHERE "code" = 'growth';
--> statement-breakpoint
UPDATE "plans" SET
  "name" = 'Premium',
  "description" = 'Everything unlimited + priority support',
  "price_monthly_paise" = 299900, "price_yearly_paise" = 2999000,
  "max_shops" = NULL, "max_users" = NULL, "max_bills_per_month" = NULL, "max_whatsapp_per_month" = NULL,
  "features" = '{"multiShop":true,"whatsappWeb":true,"reportsPdf":true,"ocr":true,"staffLabour":true,"vehicles":true,"profitLoss":true,"prioritySupport":true}'::jsonb,
  "updated_at" = now()
WHERE "code" = 'enterprise';
--> statement-breakpoint
UPDATE "plans" SET
  "features" = '{"multiShop":true,"whatsappWeb":true,"reportsPdf":true,"ocr":true,"staffLabour":true,"vehicles":true,"profitLoss":true,"prioritySupport":false}'::jsonb,
  "updated_at" = now()
WHERE "code" = 'trial';
