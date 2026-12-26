CREATE TABLE "bank_statement_transactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"transaction_date" text NOT NULL,
	"transaction_time" text,
	"amount" numeric(10, 2) NOT NULL,
	"transaction_note" text NOT NULL,
	"extracted_customer_id" integer,
	"extracted_customer_name" text,
	"is_processed" boolean DEFAULT false NOT NULL,
	"collection_id" integer,
	"bank_reference" text,
	"payment_mode" text DEFAULT 'upi' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "bill_counters" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"bill_type" text NOT NULL,
	"prefix" text DEFAULT '' NOT NULL,
	"current_number" integer DEFAULT 0 NOT NULL,
	"next_number" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "bill_counters_shop_type_unique" UNIQUE("shop_id","bill_type")
);
--> statement-breakpoint
CREATE TABLE "cities" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"name" text NOT NULL,
	"tamil_name" text NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "collections" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"customer_id" integer NOT NULL,
	"place_id" integer,
	"amount" numeric(10, 2) NOT NULL,
	"payment_type" text DEFAULT 'cash' NOT NULL,
	"collection_date" timestamp NOT NULL,
	"notes" text,
	"idempotency_key" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "customer_opening_balances" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"customer_id" integer NOT NULL,
	"opening_balance" numeric(10, 2) DEFAULT '0' NOT NULL,
	"current_balance" numeric(10, 2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "customer_opening_balances_shop_customer_unique" UNIQUE("shop_id","customer_id")
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"name" text NOT NULL,
	"english_name" text,
	"place_id" integer,
	"aadhaar" text,
	"mobile" text,
	"address" text,
	"referred_by" text,
	"credit_limit" numeric(10, 2) DEFAULT '0',
	"profile_photo" text,
	"aadhaar_front_photo" text,
	"aadhaar_back_photo" text,
	"date_of_birth" text,
	"father_name" text,
	"gender" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "parties" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer,
	"name" text NOT NULL,
	"mobile" text,
	"address" text,
	"bank_name" text,
	"account_number" text,
	"ifsc_code" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "places" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer,
	"city_id" integer,
	"tamil_name" text NOT NULL,
	"english_name" text NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"tamil_name" text NOT NULL,
	"english_name" text NOT NULL,
	"price" numeric(10, 2) NOT NULL,
	"unit" text DEFAULT 'kg' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "purchase_vouchers" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"party_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"estimated_quantity" numeric(10, 3) NOT NULL,
	"estimated_price" numeric(10, 2) NOT NULL,
	"estimated_total" numeric(10, 2) NOT NULL,
	"voucher_date" timestamp NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"party_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"quantity" numeric(10, 3) NOT NULL,
	"price" numeric(10, 2) NOT NULL,
	"total" numeric(10, 2) NOT NULL,
	"commission_percent" numeric(5, 2) DEFAULT '0',
	"commission" numeric(10, 2) DEFAULT '0',
	"market_fee" numeric(10, 2) DEFAULT '0',
	"transport" numeric(10, 2) DEFAULT '0',
	"ice_charges" numeric(10, 2) DEFAULT '0',
	"box_charges" numeric(10, 2) DEFAULT '0',
	"net_amount" numeric(10, 2) DEFAULT '0' NOT NULL,
	"purchase_date" timestamp NOT NULL,
	"bill_number" text,
	"idempotency_key" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"bill_no" text NOT NULL,
	"customer_id" integer NOT NULL,
	"party_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"voucher_id" integer,
	"quantity" numeric(10, 3) NOT NULL,
	"price" numeric(10, 2) NOT NULL,
	"total" numeric(10, 2) NOT NULL,
	"sale_date" timestamp NOT NULL,
	"is_printed" boolean DEFAULT false,
	"is_included_in_supplier_bill" boolean DEFAULT false,
	"supplier_bill_date" timestamp,
	"idempotency_key" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "shop_print_headers" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"header_text" text,
	"footer_text" text,
	"logo_url" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "shops" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"tamil_name" text NOT NULL,
	"city" text,
	"proprietor_name" text,
	"address" text NOT NULL,
	"phone" text,
	"email" text,
	"gst_number" text,
	"business_type" text DEFAULT 'fish_trading' NOT NULL,
	"subscription_type" text DEFAULT 'basic' NOT NULL,
	"subscription_expires_at" timestamp,
	"max_users" integer DEFAULT 5 NOT NULL,
	"current_user_count" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"whatsapp_provider" text DEFAULT 'mtech',
	"whatsapp_api_key" text,
	"whatsapp_instance_id" text,
	"whatsapp_access_token" text,
	"whatsapp_source" text,
	"whatsapp_waba_id" text,
	"whatsapp_bm_id" text,
	"whatsapp_enabled" boolean DEFAULT false,
	"whatsapp_test_mode" boolean DEFAULT true,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "supplier_payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"party_id" integer NOT NULL,
	"amount" numeric(10, 2) NOT NULL,
	"payment_date" timestamp NOT NULL,
	"payment_method" text DEFAULT 'cash' NOT NULL,
	"notes" text,
	"idempotency_key" text,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"password" text NOT NULL,
	"shop_id" integer,
	"role" text DEFAULT 'cashier' NOT NULL,
	"permissions" text[] DEFAULT '{}' NOT NULL,
	"can_access_multiple_shops" boolean DEFAULT false NOT NULL,
	"accessible_shop_ids" integer[] DEFAULT '{}' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "users_username_shop_unique" UNIQUE("username","shop_id")
);
--> statement-breakpoint
CREATE TABLE "whatsapp_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"provider" text DEFAULT 'mtech' NOT NULL,
	"mtech_instance_id" text,
	"mtech_access_token" text,
	"mtech_api_url" text DEFAULT 'https://wa.mtechlivedemo.com/api/send',
	"gupshup_api_key" text,
	"gupshup_app_name" text,
	"gupshup_source" text,
	"gupshup_waba_id" text,
	"gupshup_bm_id" text,
	"is_enabled" boolean DEFAULT false,
	"is_test_mode" boolean DEFAULT true,
	"default_language" text DEFAULT 'tamil',
	"bill_notification_enabled" boolean DEFAULT true,
	"collection_confirmation_enabled" boolean DEFAULT true,
	"last_connection_test" timestamp,
	"connection_status" text DEFAULT 'untested',
	"last_error" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "whatsapp_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"template_id" text NOT NULL,
	"english_template" text NOT NULL,
	"tamil_template" text NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "bank_statement_transactions" ADD CONSTRAINT "bank_statement_transactions_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_statement_transactions" ADD CONSTRAINT "bank_statement_transactions_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_counters" ADD CONSTRAINT "bill_counters_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cities" ADD CONSTRAINT "cities_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collections" ADD CONSTRAINT "collections_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collections" ADD CONSTRAINT "collections_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collections" ADD CONSTRAINT "collections_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_opening_balances" ADD CONSTRAINT "customer_opening_balances_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_opening_balances" ADD CONSTRAINT "customer_opening_balances_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parties" ADD CONSTRAINT "parties_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_vouchers" ADD CONSTRAINT "purchase_vouchers_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_vouchers" ADD CONSTRAINT "purchase_vouchers_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_vouchers" ADD CONSTRAINT "purchase_vouchers_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_voucher_id_purchase_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."purchase_vouchers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shop_print_headers" ADD CONSTRAINT "shop_print_headers_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_party_id_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD CONSTRAINT "whatsapp_settings_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_statement_shop_id_idx" ON "bank_statement_transactions" USING btree ("shop_id");--> statement-breakpoint
CREATE UNIQUE INDEX "collections_shop_idempotency_unique" ON "collections" USING btree ("shop_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "collections_shop_id_idx" ON "collections" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "collections_customer_id_idx" ON "collections" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "collections_date_idx" ON "collections" USING btree ("collection_date");--> statement-breakpoint
CREATE INDEX "collections_shop_date_idx" ON "collections" USING btree ("shop_id","collection_date");--> statement-breakpoint
CREATE INDEX "customer_opening_balances_customer_idx" ON "customer_opening_balances" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "customers_shop_id_idx" ON "customers" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "customers_place_id_idx" ON "customers" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "parties_shop_id_idx" ON "parties" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "places_shop_id_idx" ON "places" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "places_city_id_idx" ON "places" USING btree ("city_id");--> statement-breakpoint
CREATE INDEX "products_shop_id_idx" ON "products" USING btree ("shop_id");--> statement-breakpoint
CREATE UNIQUE INDEX "purchases_shop_idempotency_unique" ON "purchases" USING btree ("shop_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "purchases_shop_id_idx" ON "purchases" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "purchases_party_id_idx" ON "purchases" USING btree ("party_id");--> statement-breakpoint
CREATE INDEX "purchases_date_idx" ON "purchases" USING btree ("purchase_date");--> statement-breakpoint
CREATE INDEX "purchases_shop_date_idx" ON "purchases" USING btree ("shop_id","purchase_date");--> statement-breakpoint
CREATE UNIQUE INDEX "sales_shop_idempotency_unique" ON "sales" USING btree ("shop_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "sales_shop_id_idx" ON "sales" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "sales_sale_date_idx" ON "sales" USING btree ("sale_date");--> statement-breakpoint
CREATE INDEX "sales_customer_id_idx" ON "sales" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "sales_party_id_idx" ON "sales" USING btree ("party_id");--> statement-breakpoint
CREATE INDEX "sales_shop_date_idx" ON "sales" USING btree ("shop_id","sale_date");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_payments_shop_idempotency_unique" ON "supplier_payments" USING btree ("shop_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "supplier_payments_shop_id_idx" ON "supplier_payments" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "supplier_payments_party_id_idx" ON "supplier_payments" USING btree ("party_id");