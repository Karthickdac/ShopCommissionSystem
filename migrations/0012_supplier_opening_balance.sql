ALTER TABLE parties ADD COLUMN IF NOT EXISTS opening_balance numeric(12,2) DEFAULT '0' NOT NULL;
