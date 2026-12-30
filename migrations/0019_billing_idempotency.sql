-- Duplicate platform billing guard (2026-12-31): one invoice per
-- idempotency key, so double-tap / retry of manual activation or
-- record-payment returns the same invoice instead of creating another
-- paid invoice and extending the subscription again.
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS billing_invoices_idempotency_key_idx
  ON billing_invoices (idempotency_key) WHERE idempotency_key IS NOT NULL;
