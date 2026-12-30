ALTER TABLE "parties" ADD COLUMN IF NOT EXISTS "is_own_supplier" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN IF NOT EXISTS "line_type" text DEFAULT 'sold' NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stock_transfers" (
  "id" serial PRIMARY KEY,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "stock_purchase_id" integer NOT NULL REFERENCES "purchases"("id"),
  "transferred_purchase_id" integer REFERENCES "purchases"("id"),
  "from_party_id" integer NOT NULL REFERENCES "parties"("id"),
  "to_party_id" integer NOT NULL REFERENCES "parties"("id"),
  "product_id" integer NOT NULL REFERENCES "products"("id"),
  "quantity" numeric(12, 3) NOT NULL,
  "unit" text,
  "price" numeric(10, 2) NOT NULL,
  "commission_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
  "transfer_date" timestamp NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "idempotency_key" text,
  "created_by" integer,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "stock_transfers_shop_idempotency_unique" ON "stock_transfers" ("shop_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_transfers_shop_idx" ON "stock_transfers" ("shop_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_transfers_stock_purchase_idx" ON "stock_transfers" ("stock_purchase_id");
