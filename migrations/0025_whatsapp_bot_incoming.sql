CREATE TABLE IF NOT EXISTS "whatsapp_bot_incoming" (
  "id" serial PRIMARY KEY NOT NULL,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "message_id" text NOT NULL,
  "sender_hash" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_bot_incoming_shop_msg_unique" ON "whatsapp_bot_incoming" ("shop_id", "message_id");
CREATE INDEX IF NOT EXISTS "whatsapp_bot_incoming_sender_idx" ON "whatsapp_bot_incoming" ("shop_id", "sender_hash", "created_at");
