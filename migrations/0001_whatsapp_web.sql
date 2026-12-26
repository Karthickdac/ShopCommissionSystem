CREATE TABLE "whatsapp_message_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"activity" text NOT NULL,
	"provider" text NOT NULL,
	"recipient" text NOT NULL,
	"message_encrypted" text NOT NULL,
	"media_url_encrypted" text,
	"media_filename" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"provider_message_id" text,
	"next_attempt_at" timestamp DEFAULT now() NOT NULL,
	"queued_at" timestamp DEFAULT now() NOT NULL,
	"sent_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "whatsapp_web_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"shop_id" integer NOT NULL,
	"key_type" text NOT NULL,
	"key_id" text NOT NULL,
	"value_encrypted" text NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ALTER COLUMN "provider" SET DEFAULT 'whatsapp_web';--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "consolidated_bill_enabled" boolean DEFAULT true;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "customer_reminder_enabled" boolean DEFAULT true;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "supplier_bill_enabled" boolean DEFAULT true;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "supplier_payment_reminder_enabled" boolean DEFAULT true;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "daily_summary_enabled" boolean DEFAULT true;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "send_delay_ms" integer DEFAULT 5000 NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "daily_cap" integer DEFAULT 200 NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "web_connected_number" text;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "web_connected_name" text;--> statement-breakpoint
ALTER TABLE "whatsapp_settings" ADD COLUMN "web_last_connected_at" timestamp;--> statement-breakpoint
ALTER TABLE "whatsapp_message_log" ADD CONSTRAINT "whatsapp_message_log_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_web_sessions" ADD CONSTRAINT "whatsapp_web_sessions_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "whatsapp_message_log_shop_created_idx" ON "whatsapp_message_log" USING btree ("shop_id","created_at");--> statement-breakpoint
CREATE INDEX "whatsapp_message_log_status_next_idx" ON "whatsapp_message_log" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "whatsapp_message_log_shop_status_idx" ON "whatsapp_message_log" USING btree ("shop_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_web_sessions_shop_type_key_unique" ON "whatsapp_web_sessions" USING btree ("shop_id","key_type","key_id");--> statement-breakpoint
CREATE INDEX "whatsapp_web_sessions_shop_idx" ON "whatsapp_web_sessions" USING btree ("shop_id");--> statement-breakpoint
-- Dedupe any legacy duplicate settings rows (keep newest) before unique index.
DELETE FROM "whatsapp_settings" a USING "whatsapp_settings" b WHERE a."shop_id" = b."shop_id" AND a."id" < b."id";--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_settings_shop_unique" ON "whatsapp_settings" USING btree ("shop_id");