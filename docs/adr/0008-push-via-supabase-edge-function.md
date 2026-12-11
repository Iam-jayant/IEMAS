# 0008: Push fan-out via Supabase Edge Function

**Status:** Accepted

## Context

Background alerts need push. The IEMAS FastAPI backend has no push support,
and changing it is outside this app's ownership. Alerts are rows in Supabase
Postgres.

## Decision

- `device_push_tokens` table with RLS (users manage only their own rows) and a
  `claim_push_token()` SECURITY DEFINER function for re-assigning a token when
  someone else signs in on the same phone.
- A Postgres trigger on `alerts` INSERT calls the `push-alerts` Edge Function
  asynchronously via `pg_net`, authenticated by a shared secret kept in Vault.
- The function sends via the Expo Push API in batches of 100 and deletes
  tokens Expo reports as `DeviceNotRegistered`.

## Consequences

- No change needed in the backend; works for alerts created by any writer.
- Adds two deployables (migration, function) with their own CI workflow and manual approval.
- Single-plant assumption: every registered device receives every alert. Multi-plant needs a `plant_id` on tokens and alerts.
- Ticket receipts (delivery confirmation) are not yet polled; only immediate ticket errors are handled.

## Alternatives

- **Send from FastAPI:** a cross-team change, and it couples alert creation latency to Expo.
- **Firebase Cloud Messaging directly:** needs separate APNs handling; Expo Push abstracts both.
