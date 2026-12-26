-- Expense management + Profit & Loss operating expenses.
CREATE TABLE IF NOT EXISTS "expense_categories" (
  "id" serial PRIMARY KEY,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "key" text NOT NULL,
  "name_en" text NOT NULL,
  "name_ta" text NOT NULL,
  "is_purchase_charge" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now(),
  CONSTRAINT "expense_categories_shop_key_unique" UNIQUE ("shop_id", "key")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expense_categories_shop_idx" ON "expense_categories" ("shop_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "expenses" (
  "id" serial PRIMARY KEY,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "category_id" integer REFERENCES "expense_categories"("id"),
  "category" text NOT NULL,
  "amount" numeric(12,2) NOT NULL,
  "expense_date" timestamp NOT NULL,
  "paid_to" text,
  "payment_mode" text DEFAULT 'cash' NOT NULL,
  "bill_no" text,
  "notes" text,
  "attachment_url" text,
  "attachment_name" text,
  "status" text DEFAULT 'approved' NOT NULL,
  "recurring_id" integer,
  "period_key" text,
  "created_by" integer,
  "approved_by" integer,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "expenses_recurring_period_unique" ON "expenses" ("recurring_id", "period_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expenses_shop_idx" ON "expenses" ("shop_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expenses_shop_date_idx" ON "expenses" ("shop_id", "expense_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expenses_category_idx" ON "expenses" ("category");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "recurring_expenses" (
  "id" serial PRIMARY KEY,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "category_id" integer REFERENCES "expense_categories"("id"),
  "category" text NOT NULL,
  "amount" numeric(12,2) NOT NULL,
  "day_of_month" integer DEFAULT 1 NOT NULL,
  "paid_to" text,
  "payment_mode" text DEFAULT 'cash' NOT NULL,
  "notes" text,
  "is_active" boolean DEFAULT true NOT NULL,
  "last_generated_period" text,
  "created_by" integer,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "recurring_expenses_shop_idx" ON "recurring_expenses" ("shop_id");
