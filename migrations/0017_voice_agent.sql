ALTER TABLE collection_calls ADD COLUMN IF NOT EXISTS promised_amount_paise integer;
ALTER TABLE collection_calls ADD COLUMN IF NOT EXISTS utr text;
ALTER TABLE collection_calls ADD COLUMN IF NOT EXISTS escalated boolean NOT NULL DEFAULT false;
ALTER TABLE collection_calls ADD COLUMN IF NOT EXISTS transcript jsonb;
ALTER TABLE collection_calls ADD COLUMN IF NOT EXISTS recording_ref text;
