CREATE TABLE IF NOT EXISTS collection_call_settings (
  id serial PRIMARY KEY, shop_id integer NOT NULL UNIQUE REFERENCES shops(id),
  enabled boolean NOT NULL DEFAULT true, default_tone text NOT NULL DEFAULT 'firm',
  default_voice text NOT NULL DEFAULT 'male', caller_id text,
  start_hour_ist integer NOT NULL DEFAULT 9, end_hour_ist integer NOT NULL DEFAULT 19,
  max_attempts_per_day integer NOT NULL DEFAULT 2,
  send_whatsapp_after_call boolean NOT NULL DEFAULT true, owner_test_mobile text,
  retention_days integer NOT NULL DEFAULT 365,
  created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now());
CREATE TABLE IF NOT EXISTS collection_call_batches (
  id serial PRIMARY KEY, shop_id integer NOT NULL REFERENCES shops(id),
  status text NOT NULL DEFAULT 'draft', tone text NOT NULL DEFAULT 'firm',
  voice text NOT NULL DEFAULT 'male', pay_by_date text,
  provider text NOT NULL DEFAULT 'simulation', simulation boolean NOT NULL DEFAULT true,
  customer_count integer NOT NULL DEFAULT 0, total_balance_paise integer NOT NULL DEFAULT 0,
  created_by integer, approved_by integer, approved_at timestamp,
  cancelled_by integer, cancelled_at timestamp,
  created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now());
CREATE INDEX IF NOT EXISTS collection_call_batches_shop_idx ON collection_call_batches(shop_id, created_at);
CREATE TABLE IF NOT EXISTS collection_calls (
  id serial PRIMARY KEY, batch_id integer REFERENCES collection_call_batches(id),
  shop_id integer NOT NULL REFERENCES shops(id), customer_id integer REFERENCES customers(id),
  customer_name text NOT NULL, mobile text, balance_paise integer NOT NULL DEFAULT 0,
  oldest_days integer NOT NULL DEFAULT 0, tone text NOT NULL DEFAULT 'firm',
  voice text NOT NULL DEFAULT 'male', script text NOT NULL,
  provider text NOT NULL DEFAULT 'simulation', simulation boolean NOT NULL DEFAULT true,
  provider_call_id text, status text NOT NULL DEFAULT 'queued', dtmf text, outcome text,
  promised_date text, attempts integer NOT NULL DEFAULT 0, whatsapp_status text, notes text,
  is_test_call boolean NOT NULL DEFAULT false, started_at timestamp, completed_at timestamp,
  created_at timestamp DEFAULT now(), updated_at timestamp DEFAULT now());
CREATE INDEX IF NOT EXISTS collection_calls_shop_customer_idx ON collection_calls(shop_id, customer_id, created_at);
CREATE INDEX IF NOT EXISTS collection_calls_batch_idx ON collection_calls(batch_id);
CREATE TABLE IF NOT EXISTS collection_call_optouts (
  id serial PRIMARY KEY, shop_id integer NOT NULL REFERENCES shops(id),
  customer_id integer REFERENCES customers(id), mobile text NOT NULL,
  reason text NOT NULL DEFAULT 'opted_out', created_by integer,
  created_at timestamp DEFAULT now(), UNIQUE(shop_id, mobile));
