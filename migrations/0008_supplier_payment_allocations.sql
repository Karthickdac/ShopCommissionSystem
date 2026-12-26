-- Supplier payment -> purchase bill allocations. Existing unallocated
-- payments are applied FIFO (advance application) by the reconcile-on-read
-- path in server/storage.ts; no data backfill needed here.
CREATE TABLE IF NOT EXISTS supplier_payment_allocations (
  id serial PRIMARY KEY,
  shop_id integer NOT NULL REFERENCES shops(id),
  payment_id integer NOT NULL REFERENCES supplier_payments(id) ON DELETE CASCADE,
  party_id integer NOT NULL REFERENCES parties(id),
  bill_number text NOT NULL,
  bill_date text NOT NULL,
  bill_key text NOT NULL,
  amount numeric(10, 2) NOT NULL,
  created_at timestamp DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS supplier_payment_allocations_payment_bill_unique
  ON supplier_payment_allocations (payment_id, bill_key);
CREATE INDEX IF NOT EXISTS supplier_payment_allocations_shop_id_idx
  ON supplier_payment_allocations (shop_id);
CREATE INDEX IF NOT EXISTS supplier_payment_allocations_party_id_idx
  ON supplier_payment_allocations (party_id);
CREATE INDEX IF NOT EXISTS supplier_payment_allocations_bill_key_idx
  ON supplier_payment_allocations (shop_id, bill_key);
