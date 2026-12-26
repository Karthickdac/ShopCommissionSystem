-- Staff Management: profile/attendance/advances/payroll + login hardening.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "must_change_password" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "failed_login_attempts" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "locked_until" timestamp;
--> statement-breakpoint
ALTER TABLE "purchases" ADD COLUMN IF NOT EXISTS "created_by" integer;
--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "created_by" integer;
--> statement-breakpoint
ALTER TABLE "collections" ADD COLUMN IF NOT EXISTS "created_by" integer;
--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD COLUMN IF NOT EXISTS "created_by" integer;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_profiles" (
  "id" serial PRIMARY KEY,
  "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "user_id" integer NOT NULL UNIQUE REFERENCES "users"("id"),
  "name_ta" text, "photo_url" text, "joining_date" date,
  "salary_type" text DEFAULT 'monthly' NOT NULL,
  "salary_amount" numeric(12,2) DEFAULT '0' NOT NULL,
  "address" text, "emergency_name" text, "emergency_phone" text,
  "aadhaar_encrypted" text, "aadhaar_last4" text,
  "bank_encrypted" text, "bank_masked" text,
  "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_profiles_tenant_idx" ON "staff_profiles" ("tenant_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_attendance" (
  "id" serial PRIMARY KEY,
  "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "user_id" integer NOT NULL REFERENCES "users"("id"),
  "attendance_date" date NOT NULL,
  "status" text NOT NULL,
  "check_in_at" timestamp, "check_out_at" timestamp, "notes" text,
  "marked_by" integer,
  "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now(),
  CONSTRAINT "staff_attendance_user_date_unique" UNIQUE ("user_id", "attendance_date")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_attendance_tenant_date_idx" ON "staff_attendance" ("tenant_id", "attendance_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_attendance_shop_date_idx" ON "staff_attendance" ("shop_id", "attendance_date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_advances" (
  "id" serial PRIMARY KEY,
  "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "user_id" integer NOT NULL REFERENCES "users"("id"),
  "amount" numeric(12,2) NOT NULL,
  "advance_date" date NOT NULL, "notes" text,
  "status" text DEFAULT 'outstanding' NOT NULL,
  "recovered_payroll_id" integer, "created_by" integer,
  "created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_advances_tenant_user_idx" ON "staff_advances" ("tenant_id", "user_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "staff_payrolls" (
  "id" serial PRIMARY KEY,
  "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "user_id" integer NOT NULL REFERENCES "users"("id"),
  "period" text NOT NULL,
  "present_days" numeric(6,2) DEFAULT '0' NOT NULL,
  "half_days" numeric(6,2) DEFAULT '0' NOT NULL,
  "absent_days" numeric(6,2) DEFAULT '0' NOT NULL,
  "leave_days" numeric(6,2) DEFAULT '0' NOT NULL,
  "payable_days" numeric(6,2) DEFAULT '0' NOT NULL,
  "gross_amount" numeric(12,2) DEFAULT '0' NOT NULL,
  "advances_deducted" numeric(12,2) DEFAULT '0' NOT NULL,
  "deductions" numeric(12,2) DEFAULT '0' NOT NULL,
  "overtime" numeric(12,2) DEFAULT '0' NOT NULL,
  "bonus" numeric(12,2) DEFAULT '0' NOT NULL,
  "net_amount" numeric(12,2) DEFAULT '0' NOT NULL,
  "payment_mode" text DEFAULT 'cash' NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "expense_id" integer, "paid_at" timestamp, "created_by" integer,
  "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now(),
  CONSTRAINT "staff_payrolls_user_period_unique" UNIQUE ("user_id", "period")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "staff_payrolls_tenant_period_idx" ON "staff_payrolls" ("tenant_id", "period");

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "labourers" (
  "id" serial PRIMARY KEY, "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"), "name" text NOT NULL, "name_ta" text,
  "mobile" text, "place" text, "work_type" text DEFAULT 'helper' NOT NULL,
  "daily_wage" numeric(12,2) DEFAULT '0' NOT NULL, "half_day_wage" numeric(12,2),
  "overtime_per_hour" numeric(12,2) DEFAULT '0' NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL, "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "labourers_tenant_idx" ON "labourers" ("tenant_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "labourers_shop_idx" ON "labourers" ("shop_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "labour_muster" (
  "id" serial PRIMARY KEY, "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "labourer_id" integer NOT NULL REFERENCES "labourers"("id"),
  "muster_date" date NOT NULL, "status" text NOT NULL, "work_type" text,
  "wage_rate" numeric(12,2) DEFAULT '0' NOT NULL, "overtime_hours" numeric(6,2) DEFAULT '0' NOT NULL,
  "overtime_rate" numeric(12,2) DEFAULT '0' NOT NULL, "advance_given" numeric(12,2) DEFAULT '0' NOT NULL,
  "net_payable" numeric(12,2) DEFAULT '0' NOT NULL, "notes" text, "marked_by" integer,
  "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now(),
  CONSTRAINT "labour_muster_labourer_date_unique" UNIQUE ("labourer_id", "muster_date")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "labour_muster_tenant_date_idx" ON "labour_muster" ("tenant_id", "muster_date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "labour_advances" (
  "id" serial PRIMARY KEY, "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "labourer_id" integer NOT NULL REFERENCES "labourers"("id"),
  "amount" numeric(12,2) NOT NULL, "advance_date" date NOT NULL, "notes" text,
  "status" text DEFAULT 'outstanding' NOT NULL, "recovered_payment_id" integer,
  "created_by" integer, "created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "labour_advances_tenant_labourer_idx" ON "labour_advances" ("tenant_id", "labourer_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "labour_payments" (
  "id" serial PRIMARY KEY, "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "labourer_id" integer NOT NULL REFERENCES "labourers"("id"),
  "from_date" date NOT NULL, "to_date" date NOT NULL,
  "gross_amount" numeric(12,2) DEFAULT '0' NOT NULL, "advance_deducted" numeric(12,2) DEFAULT '0' NOT NULL,
  "amount_paid" numeric(12,2) DEFAULT '0' NOT NULL, "payment_mode" text DEFAULT 'cash' NOT NULL,
  "expense_id" integer, "idempotency_key" text, "notes" text, "created_by" integer,
  "created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "labour_payments_idempotency_unique" ON "labour_payments" ("tenant_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "labour_payments_tenant_labourer_idx" ON "labour_payments" ("tenant_id", "labourer_id");

--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vehicles" (
  "id" serial PRIMARY KEY, "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"), "vehicle_no" text NOT NULL,
  "vehicle_type" text DEFAULT 'mini_truck' NOT NULL, "ownership" text DEFAULT 'own' NOT NULL,
  "owner_name" text, "owner_mobile" text, "driver_name" text, "driver_mobile" text,
  "driver_user_id" integer, "driver_labourer_id" integer,
  "capacity_kg" numeric(10,2), "capacity_boxes" integer, "fuel_type" text DEFAULT 'diesel',
  "rc_expiry" date, "insurance_expiry" date, "permit_expiry" date, "fitness_expiry" date,
  "status" text DEFAULT 'available' NOT NULL, "photo_url" text, "notes" text,
  "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now(),
  CONSTRAINT "vehicles_tenant_no_unique" UNIQUE ("tenant_id", "vehicle_no")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vehicles_tenant_idx" ON "vehicles" ("tenant_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "load_trips" (
  "id" serial PRIMARY KEY, "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "vehicle_id" integer NOT NULL REFERENCES "vehicles"("id"),
  "trip_date" timestamp NOT NULL, "driver_name" text, "driver_mobile" text,
  "from_place" text, "to_place" text, "items" jsonb DEFAULT '[]' NOT NULL,
  "purchase_id" integer, "sale_bill_no" text,
  "freight_charge" numeric(12,2) DEFAULT '0' NOT NULL, "loading_charge" numeric(12,2) DEFAULT '0' NOT NULL,
  "unloading_charge" numeric(12,2) DEFAULT '0' NOT NULL, "ice_charge" numeric(12,2) DEFAULT '0' NOT NULL,
  "box_charge" numeric(12,2) DEFAULT '0' NOT NULL, "driver_advance" numeric(12,2) DEFAULT '0' NOT NULL,
  "toll_charge" numeric(12,2) DEFAULT '0' NOT NULL, "fuel_charge" numeric(12,2) DEFAULT '0' NOT NULL,
  "other_charge" numeric(12,2) DEFAULT '0' NOT NULL, "total_cost" numeric(12,2) DEFAULT '0' NOT NULL,
  "hire_charge" numeric(12,2) DEFAULT '0' NOT NULL, "payable_to" text,
  "amount_paid" numeric(12,2) DEFAULT '0' NOT NULL, "expense_id" integer,
  "status" text DEFAULT 'planned' NOT NULL, "delivered_at" timestamp, "received_by" text,
  "notes" text, "created_by" integer, "created_at" timestamp DEFAULT now(), "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "load_trips_tenant_date_idx" ON "load_trips" ("tenant_id", "trip_date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "load_trips_vehicle_idx" ON "load_trips" ("vehicle_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "fuel_logs" (
  "id" serial PRIMARY KEY, "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "vehicle_id" integer NOT NULL REFERENCES "vehicles"("id"),
  "fuel_date" date NOT NULL, "litres" numeric(10,2) NOT NULL, "amount" numeric(12,2) NOT NULL,
  "odometer_km" numeric(12,2), "expense_id" integer, "notes" text, "created_by" integer,
  "created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fuel_logs_tenant_vehicle_idx" ON "fuel_logs" ("tenant_id", "vehicle_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "maintenance_logs" (
  "id" serial PRIMARY KEY, "tenant_id" integer NOT NULL REFERENCES "tenants"("id"),
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "vehicle_id" integer NOT NULL REFERENCES "vehicles"("id"),
  "service_date" date NOT NULL, "service_type" text NOT NULL,
  "cost" numeric(12,2) DEFAULT '0' NOT NULL, "odometer_km" numeric(12,2),
  "next_service_km" numeric(12,2), "next_service_date" date,
  "expense_id" integer, "notes" text, "created_by" integer, "created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "maintenance_logs_tenant_vehicle_idx" ON "maintenance_logs" ("tenant_id", "vehicle_id");
