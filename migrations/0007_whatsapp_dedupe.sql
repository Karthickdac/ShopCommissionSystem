ALTER TABLE whatsapp_message_log ADD COLUMN IF NOT EXISTS dedupe_key text;
CREATE INDEX IF NOT EXISTS whatsapp_message_log_dedupe_idx ON whatsapp_message_log (shop_id, dedupe_key, created_at);
