-- 006: Per-gateway API keys for reading ingestion.
--
-- POST /api/readings now requires X-Device-Token. Each ESP32 gateway has its
-- own key; only its SHA-256 hash is stored. Create keys with
--   python scripts/create_gateway_key.py --name "PMCC panel gateway"
-- Revoke one without touching the others:
--   update gateway_keys set revoked_at = now() where name = '...';
--
-- Idempotent.

create table if not exists gateway_keys (
  id           serial primary key,
  name         varchar(255) not null,
  key_hash     char(64) not null unique,          -- sha256 hex of the key
  created_at   timestamp not null default now(),
  last_used_at timestamp,
  revoked_at   timestamp
);

comment on table gateway_keys is
  'ESP32 gateway credentials for POST /api/readings. Stores hashes only; the key is shown once at creation.';

-- Only the backend (service role / direct DB connection) may read this table.
alter table gateway_keys enable row level security;
-- No policies: anon and authenticated roles get no access through the Data API.
