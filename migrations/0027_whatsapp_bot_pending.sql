CREATE TABLE IF NOT EXISTS "whatsapp_bot_pending" (
  "id" serial PRIMARY KEY,
  "shop_id" integer NOT NULL REFERENCES "shops"("id"),
  "sender_hash" text NOT NULL,
  "payload" jsonb NOT NULL,
  "expires_at" timestamp NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_bot_pending_shop_sender_unique" ON "whatsapp_bot_pending" ("shop_id", "sender_hash");
