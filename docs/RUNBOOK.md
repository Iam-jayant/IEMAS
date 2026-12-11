# Runbook

Symptom-first troubleshooting for support and on-call.

## "Every screen says Server error"

1. Settings → Server status → **Test**.
2. `curl -s https://iemas.onrender.com/api/health/`
   - `database_connected: false` → the backend cannot reach Postgres (known issue B2). Escalate to the backend owner; tell users to switch to Demo for walkthroughs.
   - Timeout ~50 s then OK → free-tier cold start (B9). No action.
   - Connection refused / 5xx from Render → Render dashboard → IEMAS service → Events/Logs.
3. The app keeps showing cached data meanwhile; no user action needed.

## "Live updates paused" strip will not go away

- Check the network on the device. The strip shows when the socket is closed.
- Backend restarted → the client reconnects with backoff (max 30 s). Wait one minute.
- Persists → Diagnostics → look for `[ws] connection lost: closed (1006)` repeating. Usually a proxy or firewall blocking WebSockets on the plant Wi-Fi. Data still refreshes every 30 s by polling.

## "I don't get push notifications"

1. Settings → Notifications → read the hint. "Expo Go cannot receive remote push", "needs a physical device" or "Turned off" explain it.
2. OS settings → LEM → Notifications allowed? (Android: the "Energy alerts" channel must be enabled.)
3. Supabase → `select platform, app_version, last_seen_at from device_push_tokens where user_id = '<uid>';` Is there a row for the device?
4. `supabase functions logs push-alerts` → find the alert id. `sent: 0` means no tokens; `failed` with `DeviceNotRegistered` means the token was pruned and the app re-registers on next launch.
5. Trigger missing? `select tgname from pg_trigger where tgname = 'alerts_push_webhook';`
6. `net._http_response` (pg_net) shows HTTP status of recent webhook calls.

## "Numbers look wrong / chart empty"

- Check the strip: **Demo mode** means simulated data.
- Meter "Offline": values are the last reading before it went silent.
- Chart empty for a range: no readings in that window (gateway down). Try 7d.
- Energy for a window ignores counter resets (meter swaps). That is by design.

## A user switched phones / shared phone

Sign-out on the old phone removes its push token. If the phone is gone,
delete their tokens: `delete from device_push_tokens where user_id = '<uid>';`

## Hotfix flow

1. Branch from `main`, fix, add a regression test, PR.
2. JS-only → after merge: `eas update --channel production --environment production --message "hotfix: …"`.
3. Native → bump `version`, tag, expedited store review.
