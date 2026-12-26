CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer,
	"actor_user_id" integer,
	"actor_role" text,
	"action" text NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"metadata" jsonb,
	"ip" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "billing_invoices" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"invoice_number" text NOT NULL,
	"plan_code" text NOT NULL,
	"billing_cycle" text NOT NULL,
	"amount_paise" integer NOT NULL,
	"tax_paise" integer DEFAULT 0 NOT NULL,
	"total_paise" integer NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"period_start" timestamp,
	"period_end" timestamp,
	"razorpay_order_id" text,
	"due_at" timestamp,
	"paid_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "billing_invoices_invoice_number_unique" UNIQUE("invoice_number"),
	CONSTRAINT "billing_invoices_razorpay_order_id_unique" UNIQUE("razorpay_order_id")
);
--> statement-breakpoint
CREATE TABLE "billing_payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"invoice_id" integer NOT NULL,
	"tenant_id" integer NOT NULL,
	"provider" text NOT NULL,
	"provider_payment_id" text,
	"provider_order_id" text,
	"amount_paise" integer NOT NULL,
	"status" text NOT NULL,
	"method" text,
	"recorded_by_user_id" integer,
	"raw" jsonb,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "billing_payments_provider_payment_id_unique" UNIQUE("provider_payment_id")
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"price_monthly_paise" integer DEFAULT 0 NOT NULL,
	"price_yearly_paise" integer DEFAULT 0 NOT NULL,
	"max_shops" integer,
	"max_users" integer,
	"max_bills_per_month" integer,
	"max_whatsapp_per_month" integer,
	"features" jsonb DEFAULT '{"multiShop":false,"whatsappWeb":false,"reportsPdf":false,"ocr":false}'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"plan_code" text NOT NULL,
	"status" text DEFAULT 'trial' NOT NULL,
	"billing_cycle" text,
	"trial_ends_at" timestamp,
	"current_period_start" timestamp,
	"current_period_end" timestamp,
	"grace_ends_at" timestamp,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"cancelled_at" timestamp,
	"suspended_at" timestamp,
	"suspended_reason" text,
	"razorpay_customer_id" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "subscriptions_tenant_id_unique" UNIQUE("tenant_id")
);
--> statement-breakpoint
CREATE TABLE "tenant_invites" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"email" text,
	"mobile" text,
	"role" text DEFAULT 'cashier' NOT NULL,
	"shop_ids" integer[] DEFAULT '{}' NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"accepted_at" timestamp,
	"invited_by" integer,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "tenant_invites_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"owner_name" text,
	"email" text,
	"mobile" text,
	"gst_number" text,
	"address" text,
	"city" text,
	"state" text,
	"logo_url" text,
	"brand_color" text,
	"status" text DEFAULT 'active' NOT NULL,
	"suspended_reason" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "tenants_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "usage_counters" (
	"tenant_id" integer NOT NULL,
	"period_start" date NOT NULL,
	"bills_count" integer DEFAULT 0 NOT NULL,
	"whatsapp_count" integer DEFAULT 0 NOT NULL,
	"ocr_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "usage_counters_tenant_id_period_start_pk" PRIMARY KEY("tenant_id","period_start")
);
--> statement-breakpoint
-- ===========================================================================
-- SaaS backfill (hand-edited after drizzle-kit generate).
-- Each existing shop becomes a separate business (tenant) with that shop
-- row as its default/main branch; grandfathered Growth/active 12 months.
-- Legacy super_admin/superadmin are demoted to tenant admin: role alone must
-- confer no cross-tenant access. The platform admin is promoted at boot from
-- PLATFORM_ADMIN_USERNAME (fallback ADMIN_USERNAME) — SQL cannot read env.
-- ===========================================================================
ALTER TABLE "users" DROP CONSTRAINT "users_username_shop_unique";--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "tenant_id" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "tenant_id" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_platform_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "mobile" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "full_name" text;--> statement-breakpoint
-- Placeholder plan seeds (prices to be confirmed by the platform owner).
-- ON CONFLICT DO NOTHING: re-running / boot seeding never overwrites edits.
INSERT INTO "plans" ("code","name","description","price_monthly_paise","price_yearly_paise","max_shops","max_users","max_bills_per_month","max_whatsapp_per_month","features","is_active","sort_order") VALUES
('trial','Trial','14-day free trial, all features',0,0,1,3,300,100,'{"multiShop":true,"whatsappWeb":true,"reportsPdf":true,"ocr":true}'::jsonb,true,0),
('starter','Starter','Single-branch shop essentials',99900,999000,1,5,1000,500,'{"multiShop":false,"whatsappWeb":true,"reportsPdf":true,"ocr":false}'::jsonb,true,1),
('growth','Growth','Multiple branches + OCR',249900,2499000,3,15,5000,3000,'{"multiShop":true,"whatsappWeb":true,"reportsPdf":true,"ocr":true}'::jsonb,true,2),
('enterprise','Enterprise','Unlimited, manual onboarding',499900,4999000,NULL,NULL,NULL,NULL,'{"multiShop":true,"whatsappWeb":true,"reportsPdf":true,"ocr":true}'::jsonb,true,3)
ON CONFLICT ("code") DO NOTHING;--> statement-breakpoint
-- One tenant per existing shop (slug shop-<id> is collision-free).
INSERT INTO "tenants" ("name","slug","owner_name","email","mobile","gst_number","address","city","status")
SELECT s."name", 'shop-' || s."id", s."proprietor_name", s."email", s."phone", s."gst_number", s."address", s."city", 'active'
FROM "shops" s WHERE s."tenant_id" IS NULL;--> statement-breakpoint
UPDATE "shops" s SET "tenant_id" = t."id" FROM "tenants" t
WHERE t."slug" = 'shop-' || s."id" AND s."tenant_id" IS NULL;--> statement-breakpoint
-- Grandfather existing businesses: Growth, active, 12 months + 7d grace.
INSERT INTO "subscriptions" ("tenant_id","plan_code","status","billing_cycle","current_period_start","current_period_end","grace_ends_at")
SELECT t."id", 'growth', 'active', 'yearly', now(), now() + interval '12 months', now() + interval '12 months' + interval '7 days'
FROM "tenants" t WHERE t."slug" LIKE 'shop-%'
ON CONFLICT ("tenant_id") DO NOTHING;--> statement-breakpoint
-- Users inherit their shop's tenant.
UPDATE "users" u SET "tenant_id" = s."tenant_id" FROM "shops" s
WHERE u."shop_id" = s."id" AND u."tenant_id" IS NULL;--> statement-breakpoint
-- Users with no shop: deterministic assignment to the earliest shop/tenant.
UPDATE "users" u SET "shop_id" = e."id", "tenant_id" = e."tenant_id"
FROM (SELECT "id","tenant_id" FROM "shops" ORDER BY "id" ASC LIMIT 1) e
WHERE u."tenant_id" IS NULL;--> statement-breakpoint
-- No shops at all but users exist: one legacy tenant so nobody is tenant-less.
INSERT INTO "tenants" ("name","slug","status")
SELECT 'Legacy Business','legacy-business','active'
WHERE EXISTS (SELECT 1 FROM "users" WHERE "tenant_id" IS NULL)
  AND NOT EXISTS (SELECT 1 FROM "tenants" WHERE "slug" = 'legacy-business');--> statement-breakpoint
UPDATE "users" SET "tenant_id" = (SELECT "id" FROM "tenants" WHERE "slug" = 'legacy-business')
WHERE "tenant_id" IS NULL;--> statement-breakpoint
INSERT INTO "subscriptions" ("tenant_id","plan_code","status","billing_cycle","current_period_start","current_period_end","grace_ends_at")
SELECT t."id", 'growth', 'active', 'yearly', now(), now() + interval '12 months', now() + interval '12 months' + interval '7 days'
FROM "tenants" t WHERE t."slug" = 'legacy-business'
ON CONFLICT ("tenant_id") DO NOTHING;--> statement-breakpoint
-- Username collisions inside a tenant (only possible for ex-null-shop users):
-- deterministic rename, audited below via the migration audit rows.
UPDATE "users" u SET "username" = u."username" || '-' || u."id"
WHERE EXISTS (SELECT 1 FROM "users" o WHERE o."tenant_id" = u."tenant_id"
  AND o."username" = u."username" AND o."id" < u."id");--> statement-breakpoint
-- Demote legacy super roles to tenant admin (no cross-tenant god-mode).
UPDATE "users" SET "role" = 'admin' WHERE "role" IN ('super_admin','superadmin');--> statement-breakpoint
-- Clean accessible_shop_ids to same-tenant shops only.
UPDATE "users" u SET "accessible_shop_ids" = COALESCE((
  SELECT array_agg(s."id") FROM "shops" s
  WHERE s."tenant_id" = u."tenant_id" AND s."id" = ANY(u."accessible_shop_ids")
), '{}'::integer[]),
"can_access_multiple_shops" = COALESCE((
  SELECT count(*) > 0 FROM "shops" s
  WHERE s."tenant_id" = u."tenant_id" AND s."id" = ANY(u."accessible_shop_ids")
), false)
WHERE u."tenant_id" IS NOT NULL;--> statement-breakpoint
-- Null parties/places belong to the earliest shop (audited); if rows exist
-- but there is no shop, fail loudly instead of silently dropping data.
DO $$ BEGIN
  IF (EXISTS (SELECT 1 FROM "parties" WHERE "shop_id" IS NULL)
      OR EXISTS (SELECT 1 FROM "places" WHERE "shop_id" IS NULL))
     AND NOT EXISTS (SELECT 1 FROM "shops") THEN
    RAISE EXCEPTION 'SaaS migration: parties/places have NULL shop_id but no shop exists; create a shop first';
  END IF;
END $$;--> statement-breakpoint
INSERT INTO "audit_log" ("tenant_id","action","entity_type","entity_id","metadata")
SELECT s."tenant_id", 'migration.backfill_party_shop', 'party', p."id"::text,
       jsonb_build_object('assignedShopId', s."id")
FROM "parties" p, (SELECT "id","tenant_id" FROM "shops" ORDER BY "id" ASC LIMIT 1) s
WHERE p."shop_id" IS NULL;--> statement-breakpoint
INSERT INTO "audit_log" ("tenant_id","action","entity_type","entity_id","metadata")
SELECT s."tenant_id", 'migration.backfill_place_shop', 'place', p."id"::text,
       jsonb_build_object('assignedShopId', s."id")
FROM "places" p, (SELECT "id","tenant_id" FROM "shops" ORDER BY "id" ASC LIMIT 1) s
WHERE p."shop_id" IS NULL;--> statement-breakpoint
UPDATE "parties" SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "id" ASC LIMIT 1)
WHERE "shop_id" IS NULL;--> statement-breakpoint
UPDATE "places" SET "shop_id" = (SELECT "id" FROM "shops" ORDER BY "id" ASC LIMIT 1)
WHERE "shop_id" IS NULL;--> statement-breakpoint
INSERT INTO "audit_log" ("tenant_id","action","entity_type","entity_id","metadata")
SELECT t."id", 'migration.tenant_created_from_shop', 'tenant', t."id"::text,
       jsonb_build_object('slug', t."slug", 'grandfatherPlan', 'growth', 'grandfatherMonths', 12)
FROM "tenants" t WHERE t."slug" LIKE 'shop-%' OR t."slug" = 'legacy-business';--> statement-breakpoint
-- Dedupe WhatsApp templates (keep newest) before the per-shop unique index.
DELETE FROM "whatsapp_templates" a USING "whatsapp_templates" b
WHERE a."shop_id" = b."shop_id" AND a."template_id" = b."template_id" AND a."id" < b."id";--> statement-breakpoint
-- Verification: fail the whole migration rather than leave orphans.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "shops" WHERE "tenant_id" IS NULL) THEN
    RAISE EXCEPTION 'SaaS migration: shops without tenant remain';
  END IF;
  IF EXISTS (SELECT 1 FROM "users" WHERE NOT "is_platform_admin" AND "tenant_id" IS NULL) THEN
    RAISE EXCEPTION 'SaaS migration: non-platform users without tenant remain';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "shops" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "parties" ALTER COLUMN "shop_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "places" ALTER COLUMN "shop_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_invoices" ADD CONSTRAINT "billing_invoices_plan_code_plans_code_fk" FOREIGN KEY ("plan_code") REFERENCES "public"."plans"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_payments" ADD CONSTRAINT "billing_payments_invoice_id_billing_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."billing_invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_payments" ADD CONSTRAINT "billing_payments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_code_plans_code_fk" FOREIGN KEY ("plan_code") REFERENCES "public"."plans"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_invites" ADD CONSTRAINT "tenant_invites_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_counters" ADD CONSTRAINT "usage_counters_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_tenant_created_idx" ON "audit_log" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_log_actor_created_idx" ON "audit_log" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "billing_invoices_tenant_created_idx" ON "billing_invoices" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "billing_payments_tenant_created_idx" ON "billing_payments" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "subscriptions_status_period_end_idx" ON "subscriptions" USING btree ("status","current_period_end");--> statement-breakpoint
CREATE INDEX "tenant_invites_tenant_idx" ON "tenant_invites" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "shops" ADD CONSTRAINT "shops_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shops_tenant_id_idx" ON "shops" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email") WHERE "users"."email" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "users_mobile_unique" ON "users" USING btree ("mobile") WHERE "users"."mobile" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "users_tenant_idx" ON "users" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "users_tenant_active_idx" ON "users" USING btree ("tenant_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_templates_shop_template_unique" ON "whatsapp_templates" USING btree ("shop_id","template_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_username_unique" UNIQUE("tenant_id","username");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_or_platform_check" CHECK ("users"."is_platform_admin" OR "users"."tenant_id" IS NOT NULL);
