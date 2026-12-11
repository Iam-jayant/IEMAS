# API contract (client view)

What the app relies on from the IEMAS FastAPI backend. The source of truth on
the server is `backend/app/models/schemas.py`; on the client it is
`src/domain/models.ts`. Contract tests: `src/data/__tests__/live-data-source.test.ts`.

Base URL: `EXPO_PUBLIC_API_URL` (default `https://iemas.onrender.com`).
Auth header: `Authorization: Bearer <supabase access token>` (sent always; see
known issue B1 about verification).

## REST

| Method | Path                            | Query / body                                                            | Response                                                                              | Client handling                 |
| ------ | ------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------- |
| GET    | `/api/health/`                  |                                                                         | `{status, service, version, timestamp, database_connected}`                           | 75 s timeout                    |
| GET    | `/api/meters`                   |                                                                         | `Meter[]`                                                                             |                                 |
| GET    | `/api/meters/{meter_id}`        |                                                                         | `Meter`                                                                               | 404 → not-found                 |
| GET    | `/api/meters/{meter_id}/status` |                                                                         | `{meter_id, status: online\|offline, last_reading, firmware_version, uptime_seconds}` |                                 |
| GET    | `/api/readings/latest`          |                                                                         | `Reading[]` (one per meter)                                                           |                                 |
| GET    | `/api/readings`                 | `meter_id, start_time, end_time` (ISO), `limit` ≤ 10 000                | `Reading[]` newest first                                                              | sorted ascending client-side    |
| GET    | `/api/alerts/`                  | `meter_id, start_time, end_time, active_only, limit` ≤ 1 000            | `Alert[]`                                                                             |                                 |
| POST   | `/api/alerts/{id}/acknowledge`  |                                                                         | `{status, message, data}`                                                             | optimistic                      |
| POST   | `/api/alerts/{id}/dismiss`      |                                                                         | `{status, message, data}`                                                             | optimistic, confirm dialog      |
| GET    | `/api/thresholds/{meter_id}`    |                                                                         | `Threshold`                                                                           | **404 = not configured → null** |
| PUT    | `/api/thresholds/{meter_id}`    | `{meter_id, high_power_threshold > 0, low_power_factor_threshold 0..1}` | `{status, message, data: Threshold}`                                                  | upsert                          |
| POST   | `/api/ai/query`                 | `{query: 1..500 chars, meter_id?}`                                      | `{query, query_type, response, data_used, timestamp}`                                 | 60 s timeout, no auto-retry     |

Errors: FastAPI `{"detail": string}` or, for 422, `{"detail": [{loc, msg, type}]}`.

## WebSocket `/ws/alerts`

Connect with the user's Supabase access token: `/ws/alerts?token=<access token>`
(WebSockets cannot carry headers). Invalid or expired tokens are closed with
code `4401`; the client reconnects and reads a fresh token.

Client → server: the text `ping` every 25 s.

Server → client (JSON):

```jsonc
{ "type": "connected", "message": "..." }
{ "type": "pong" }
{ "type": "alert", "timestamp": "...", "alert": { "id": 1, "meter_id": "...", "alert_type": "HIGH_POWER", "measured_value": 0, "threshold_value": 0, "timestamp": "..." } }
{ "type": "alert_resolved", "timestamp": "...", "data": { "id": 1, "meter_id": "...", "alert_type": "...", "resolved_at": "..." } }
{ "type": "new_reading", "timestamp": "...", "data": { /* Reading, possibly partial */ } }
```

Unknown `type` values are ignored by the client.

## Models (abridged)

```ts
Meter     { meter_id, name, location?, modbus_config: { type: 'RTU'|'TCP', baudrate?, slave_id? }, created_at, updated_at }
Reading   { id, meter_id, timestamp, current_r|y|b|avg, voltage_ry|yb|br|ll_avg, voltage_rn|yn|bn|ln_avg,
            active_power (kW ≥ 0), line1|2|3_power?, reactive_power (kVAR, may be < 0), apparent_power,
            power_factor (-1..1), frequency, cumulative_energy (kWh), firmware_version?, uptime_seconds?, wifi_rssi? }
Alert     { id, meter_id, alert_type: 'HIGH_POWER'|'LOW_POWER_FACTOR', measured_value, threshold_value, timestamp,
            acknowledged, acknowledged_at?, acknowledged_by?, dismissed, dismissed_at?, dismissed_by?, created_at,
            resolved_at?, last_seen_at?, peak_value?, occurrences }   // one alert per excursion
Threshold { meter_id, high_power_threshold, low_power_factor_threshold, updated_at }
```

Timestamps without a timezone are interpreted as **UTC**.

## Supabase (owned by this app)

| Object                                                     | Access                                                           |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| `public.device_push_tokens`                                | RLS: authenticated users can read and write only their own rows  |
| `rpc claim_push_token(p_token, p_platform, p_app_version)` | authenticated; assigns the token to `auth.uid()`                 |
| Edge Function `push-alerts`                                | `POST`, header `x-webhook-secret`; called by the DB trigger only |
