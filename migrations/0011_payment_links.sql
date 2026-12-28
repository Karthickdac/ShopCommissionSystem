CREATE TABLE IF NOT EXISTS "payment_settings" (
  "id" serial PRIMARY KEY,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "upi_enabled" boolean DEFAULT false NOT NULL,
  "upi_id" text, "payee_name" text,
  "razorpay_enabled" boolean DEFAULT false NOT NULL,
  "razorpay_key_id" text,
  "razorpay_key_secret_encrypted" text,
  "razorpay_webhook_secret_encrypted" text,
  "min_amount_paise" integer DEFAULT 10000 NOT NULL,
  "expiry_days" integer DEFAULT 7 NOT NULL,
  "unique_paise" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_settings_shop_unique" ON "payment_settings" ("shop_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payment_links" (
  "id" serial PRIMARY KEY,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "customer_id" integer NOT NULL REFERENCES "customers"("id"),
  "token" text NOT NULL, "reference" text NOT NULL,
  "provider" text NOT NULL,
  "amount_due_paise" integer NOT NULL,
  "min_amount_paise" integer DEFAULT 10000 NOT NULL,
  "paid_paise" integer DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "provider_link_id" text, "short_url" text,
  "test_mode" boolean DEFAULT false NOT NULL,
  "expires_at" timestamp, "created_by" integer,
  "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_links_token_unique" ON "payment_links" ("token");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_links_shop_idx" ON "payment_links" ("shop_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payment_link_payments" (
  "id" serial PRIMARY KEY,
  "payment_link_id" integer NOT NULL REFERENCES "payment_links"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "customer_id" integer NOT NULL REFERENCES "customers"("id"),
  "amount_paise" integer NOT NULL,
  "method" text NOT NULL, "status" text NOT NULL,
  "utr" text, "provider_payment_id" text,
  "collection_id" integer REFERENCES "collections"("id"),
  "excess_paise" integer DEFAULT 0 NOT NULL,
  "note" text, "verified_by" integer, "verified_at" timestamp,
  "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_link_payments_shop_utr_unique" ON "payment_link_payments" ("shop_id", "utr");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_link_payments_provider_unique" ON "payment_link_payments" ("provider_payment_id");
