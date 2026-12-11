# Known backend issues

Found while integrating the mobile app with the IEMAS backend (checked
2026-12-11 against `https://iemas.onrender.com` and the backend source). Each
has a client-side mitigation; the root fix belongs in the backend repository.

**Update 2026-12-12:** B1 and B4 are fixed in the IEMAS working tree, along with
the alert storm and open ingestion found in the system review (see
`IEMAS/docs/SECURITY_AND_ALERT_LIFECYCLE.md`). They take effect when the
backend is deployed, following the rollout order in that document.

| #   | Severity                | Issue                                                                                                   | Evidence                                | Client mitigation                                                 | Suggested backend fix                                                  |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| B1  | **Fixed, not deployed** | Authentication is disabled: `get_current_user` returns a hard-coded admin for every request             | `backend/app/auth.py`                   | App sends a Bearer token anyway; 401 handling ready               | Verify the Supabase JWT (JWKS) and drop the mock user                  |
| B2  | **High**                | Production database unreachable: every data endpoint returns 500 `tenant/user postgres.<ref> not found` | `GET /api/meters` on the live service   | Demo mode; health check in Settings; friendly error copy          | Restore or re-point `DATABASE_URL` to a live Supabase project          |
| B3  | Medium                  | 500 responses include raw SQLAlchemy/psycopg2 errors (host names, tenant ids)                           | Same responses as B2                    | Never shown to users (`userMessage`)                              | Log the detail server-side; return a generic message plus a request id |
| B4  | **Fixed, not deployed** | `/ws/alerts` is unauthenticated                                                                         | `backend/app/routers/websocket.py`      | None possible client-side                                         | Require a token in the query string or the first message               |
| B5  | Medium                  | `/api/thresholds` uses `await db.execute(...)` on a synchronous `Session`                               | `backend/app/routers/thresholds.py`     | Save errors surface as "Request rejected" / "Server error"        | Use the sync API (`db.query`) as the other routers do                  |
| B6  | Low                     | `/api/health/` returns HTTP 200 with `status: "unhealthy"`                                              | Live response                           | Client reads `status` and `database_connected`, not the HTTP code | Return 503 when unhealthy, so uptime checks and load balancers notice  |
| B7  | Low                     | Timestamps stored without timezone                                                                      | Model comments + `ensure_tz` validators | `IsoDate` treats naive values as UTC                              | Use `timestamptz` columns                                              |
| B8  | Low                     | `GET /api/readings/latest` runs one query per meter (N+1)                                               | `backend/app/routers/readings.py`       | —                                                                 | `DISTINCT ON (meter_id) ... ORDER BY meter_id, timestamp DESC`         |
| B9  | Low                     | Render free tier sleeps; first request takes ~45 s (measured 43.7 s)                                    | `curl` timing                           | Long timeouts, retries, "waking up" copy                          | Paid instance, or keep-warm ping                                       |
| B10 | Low                     | Debug `print()` statements in request handlers                                                          | `readings.py`                           | —                                                                 | Use structured logging                                                 |
