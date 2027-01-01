ALTER TABLE "whatsapp_settings" ADD COLUMN IF NOT EXISTS "bot_admin_mobiles" text[] DEFAULT '{}' NOT NULL;
