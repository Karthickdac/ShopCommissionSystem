CREATE TABLE IF NOT EXISTS "stock_losses" (
  "id" serial PRIMARY KEY,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "stock_purchase_id" integer NOT NULL REFERENCES "purchases"("id"),
  "party_id" integer NOT NULL REFERENCES "parties"("id"),
  "product_id" integer NOT NULL REFERENCES "products"("id"),
  "quantity" numeric(12, 3) NOT NULL,
  "unit" text,
  "rate" numeric(10, 2) NOT NULL,
  "amount" numeric(12, 2) NOT NULL,
  "loss_bearer" text NOT NULL,
  "reason" text DEFAULT 'rotten' NOT NULL,
  "loss_date" timestamp NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "movement_id" integer REFERENCES "stock_movements"("id"),
  "adjustment_purchase_id" integer REFERENCES "purchases"("id"),
  "notes" text,
  "idempotency_key" text,
  "created_by" integer,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "stock_losses_shop_idempotency_unique" ON "stock_losses" ("shop_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_losses_shop_idx" ON "stock_losses" ("shop_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_losses_stock_purchase_idx" ON "stock_losses" ("stock_purchase_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_losses_shop_date_idx" ON "stock_losses" ("shop_id", "loss_date");
