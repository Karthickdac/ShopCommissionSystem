ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "reorder_level" numeric(10, 3) DEFAULT '0' NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stock_settings" (
  "tenant_id" integer PRIMARY KEY REFERENCES "tenants"("id"),
  "enabled" boolean DEFAULT true NOT NULL,
  "allow_negative" boolean DEFAULT true NOT NULL,
  "updated_by" integer,
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stock_movements" (
  "id" serial PRIMARY KEY,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "product_id" integer NOT NULL REFERENCES "products"("id"),
  "party_id" integer REFERENCES "parties"("id"),
  "stock_type" text DEFAULT 'own' NOT NULL,
  "movement_type" text NOT NULL,
  "quantity" numeric(12, 3) NOT NULL,
  "unit" text,
  "rate" numeric(10, 2) DEFAULT '0' NOT NULL,
  "movement_date" timestamp NOT NULL,
  "ref_no" text,
  "transfer_group" text,
  "notes" text,
  "idempotency_key" text,
  "created_by" integer,
  "created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "stock_movements_shop_idempotency_unique" ON "stock_movements" ("shop_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_movements_shop_product_idx" ON "stock_movements" ("shop_id", "product_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_movements_date_idx" ON "stock_movements" ("movement_date");
