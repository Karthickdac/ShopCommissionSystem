CREATE TABLE IF NOT EXISTS "platform_announcements" (
  "id" serial PRIMARY KEY,
  "title" text NOT NULL,
  "body" text NOT NULL,
  "level" text DEFAULT 'info' NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "starts_at" timestamp,
  "ends_at" timestamp,
  "created_by" integer,
  "created_at" timestamp DEFAULT now(),
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_announcements_active_window_idx" ON "platform_announcements" ("is_active", "starts_at", "ends_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "platform_settings" (
  "key" text PRIMARY KEY,
  "value" jsonb NOT NULL,
  "updated_by" integer,
  "updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tenant_feature_flags" (
  "tenant_id" integer PRIMARY KEY REFERENCES "tenants"("id"),
  "flags" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "limits" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_by" integer,
  "updated_at" timestamp DEFAULT now()
);
