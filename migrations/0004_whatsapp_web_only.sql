-- WhatsApp Web (QR-paired shop number) is the only provider.
-- Map any legacy provider values, then drop legacy provider credential
-- columns (values were encrypted at rest; nothing reads them anymore).
UPDATE "whatsapp_settings" SET "provider" = 'whatsapp_web' WHERE "provider" <> 'none';
--> statement-breakpoint
UPDATE "shops" SET "whatsapp_provider" = 'whatsapp_web' WHERE "whatsapp_provider" IS DISTINCT FROM 'none';
--> statement-breakpoint
UPDATE "whatsapp_message_log" SET "provider" = 'whatsapp_web' WHERE "provider" <> 'none';
--> statement-breakpoint
ALTER TABLE "whatsapp_settings" DROP COLUMN IF EXISTS "mtech_instance_id";
--> statement-breakpoint
ALTER TABLE "whatsapp_settings" DROP COLUMN IF EXISTS "mtech_access_token";
--> statement-breakpoint
ALTER TABLE "whatsapp_settings" DROP COLUMN IF EXISTS "mtech_api_url";
--> statement-breakpoint
ALTER TABLE "whatsapp_settings" DROP COLUMN IF EXISTS "gupshup_api_key";
--> statement-breakpoint
ALTER TABLE "whatsapp_settings" DROP COLUMN IF EXISTS "gupshup_app_name";
--> statement-breakpoint
ALTER TABLE "whatsapp_settings" DROP COLUMN IF EXISTS "gupshup_source";
--> statement-breakpoint
ALTER TABLE "whatsapp_settings" DROP COLUMN IF EXISTS "gupshup_waba_id";
--> statement-breakpoint
ALTER TABLE "whatsapp_settings" DROP COLUMN IF EXISTS "gupshup_bm_id";
--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "whatsapp_api_key";
--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "whatsapp_instance_id";
--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "whatsapp_access_token";
--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "whatsapp_source";
--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "whatsapp_waba_id";
--> statement-breakpoint
ALTER TABLE "shops" DROP COLUMN IF EXISTS "whatsapp_bm_id";
--> statement-breakpoint
ALTER TABLE "shops" ALTER COLUMN "whatsapp_provider" SET DEFAULT 'whatsapp_web';
