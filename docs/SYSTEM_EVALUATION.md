# System evaluation: IEMAS + LEM

Completeness review of the end-to-end system as it exists in the simulated
version (IEMAS repo + this app), checked against the code on 2026-12-12.
Purpose: know exactly what is done, what is partial, and what a reviewer will
probe, before presenting it.

Scale: **Done** (production-grade) · **Partial** (works, gaps a reviewer will find) · **Missing**.

## 1. What the system is

```mermaid
flowchart LR
  M[Schneider EM6433H<br/>Multispan meters] -- Modbus RTU --> E[ESP32 gateway<br/>Arduino firmware]
  E -- HTTPS POST /api/readings<br/>every few s --> B[FastAPI on Render]
  B <--> D[(Postgres<br/>Supabase)]
  B -- threshold check --> A[alerts]
  B -- WebSocket --> W[Next.js dashboard]
  B -- WebSocket + REST --> L[LEM mobile app]
  A -. DB trigger .-> F[push-alerts<br/>Edge Function] --> L
  B --> G[Gemini assistant]
```

## 2. Scorecard by layer

| Layer                 | Score                      | Strong                                                                                                                              | Gaps                                                                                                                                                                                                                                                 |
| --------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge (ESP32 firmware) | **Partial**                | Real Modbus register maps for two meter families, CDAB float decoding, multi-meter daisy chain, NTP time, HTTP retries with backoff | No offline buffer (readings lost when Wi-Fi or server is down); Wi-Fi credentials hard-coded and committed in git history; no device authentication; no OTA update; no watchdog                                                                      |
| Ingestion API         | **Partial**                | Pydantic validation, auto-registration, background broadcast                                                                        | `POST /api/readings` is unauthenticated: anyone can inject readings or create meters; no rate limit; no idempotency (a retried POST stores a duplicate)                                                                                              |
| Data storage          | **Partial**                | Sensible indexes (`meter_id, timestamp DESC`), RLS migration, seed data                                                             | No retention or roll-ups: 20 meters every 5 s is about 126 M rows per year in one table; naive timestamps; production database currently gone                                                                                                        |
| Alerting              | **Partial, highest risk**  | Per-meter thresholds, acknowledge and dismiss, real-time broadcast                                                                  | **No de-duplication**: every reading above a limit creates a new alert (one every few seconds per meter); low power factor fires on idle meters (PF is meaningless at no load); no hysteresis or recovery event                                      |
| API and backend       | **Partial**                | Clean router split, OpenAPI docs, tests (schemas, models, integration, performance)                                                 | Auth disabled (mock admin); `async def` handlers call a synchronous SQLAlchemy session, which blocks the event loop under load; thresholds router awaits a sync session (crash); N+1 in `/readings/latest`; raw DB errors returned to clients; no CI |
| Real-time             | **Partial**                | WebSocket broadcast of readings and alerts                                                                                          | Unauthenticated; in-process connection list, so it breaks at more than one backend instance (needs Redis or Postgres pub/sub); no replay after reconnect                                                                                             |
| AI assistant          | **Partial**                | Query classification, data-grounded answers                                                                                         | No rate or cost limit per user; prompt-injection surface (plant data in prompt) not addressed                                                                                                                                                        |
| Web dashboard         | **Done** for a demo        | Dashboards, analytics, alerts, settings, theme                                                                                      | Login exists but backend does not enforce it                                                                                                                                                                                                         |
| Mobile app (LEM)      | **Done**                   | See [README](../README.md): offline-first, realtime, push, accessibility, rollout controls, 122 tests, CI/CD, docs                  | Not run on a physical device yet; push pipeline not deployed; English only                                                                                                                                                                           |
| Operations            | **Partial**                | Docker Compose, Render deploy, health endpoint                                                                                      | Health returns 200 when unhealthy; no monitoring or alerting on the system itself; no backups or restore drill documented; no staging environment for the backend                                                                                    |
| Security              | **Missing at the backend** | App side: keychain tokens, RLS, no secrets in bundle                                                                                | Open ingest + open read API + open WebSocket + committed Wi-Fi secret = anyone with the URL can read or write plant data                                                                                                                             |

**Overall:** the product surface is complete (meter → gateway → API → DB →
web + mobile + AI). What is incomplete is what makes it _operable_ at a real
plant: security of the backend, alert quality, data lifecycle, and edge
resilience.

## 2a. Status update (2026-12-12)

Gaps 1-3 below are fixed in the IEMAS working tree (not committed or deployed
yet). Details and the rollout order: `IEMAS/docs/SECURITY_AND_ALERT_LIFECYCLE.md`.

- **Alert storm:** one alert per excursion, hysteresis, idle power factor ignored, enforced by a unique index.
- **Ingestion:** per-gateway hashed keys, revocable. Correction to the table above: the old code did have an optional shared `DEVICE_API_KEY`; it was simply not configured in production.
- **Authentication:** Supabase JWTs verified locally (JWKS or HS256) on REST and the WebSocket; the web dashboard and LEM app send them.
- Firmware secrets moved to a git-ignored `secrets.h` (gap 4). **The Wi-Fi password still needs rotating**: it remains in git history.

## 3. Gaps ranked by what a reviewer will hit first

| #   | Gap                                         | Why it matters                                                                                                           | Fix (effort)                                                                                                                                                                            |
| --- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Alert storm** (no de-dup, PF on idle)     | With push on, a meter over its limit sends a notification every few seconds. The first thing an operator would uninstall | Open/close alert lifecycle: one open alert per meter and type, update `last_seen` and peak; close after N readings back in range (hysteresis); skip PF below a minimum load (S, ~1 day) |
| 2   | **Unauthenticated ingest**                  | Fake readings create fake alerts and fake meters                                                                         | Per-device API key (hashed in DB) sent by the ESP32; reject unknown meters instead of auto-registering, or quarantine them (S)                                                          |
| 3   | **Auth disabled on read API and WebSocket** | Plant data readable by anyone                                                                                            | Verify Supabase JWT (JWKS) in `get_current_user`; token on WS connect (S)                                                                                                               |
| 4   | **Committed Wi-Fi secret**                  | Credential leak in git history                                                                                           | Rotate the Wi-Fi password; move to `config.json`/NVS provisioning (already sketched in `firmware/src/config_manager.cpp`) (S)                                                           |
| 5   | **Event-loop blocking**                     | Throughput collapses under many gateways                                                                                 | Make handlers `def` (FastAPI runs them in a thread pool) or move to async SQLAlchemy (S)                                                                                                |
| 6   | **No edge buffer**                          | Data gaps every time Wi-Fi drops                                                                                         | Ring buffer in SPIFFS/NVS, batch upload on reconnect with an idempotency key (`meter_id + timestamp` unique) (M)                                                                        |
| 7   | **No data lifecycle**                       | Table and query cost grow without bound                                                                                  | Partition by month or use TimescaleDB; 1-min and 1-h roll-ups; keep raw 30-90 days (M)                                                                                                  |
| 8   | **Single-instance real-time**               | Cannot scale the backend horizontally                                                                                    | Postgres `LISTEN/NOTIFY` or Supabase Realtime for fan-out (M)                                                                                                                           |
| 9   | **No backend CI / monitoring**              | Regressions and outages found by users                                                                                   | GitHub Actions running the existing tests; uptime check that alerts on `database_connected: false` (S)                                                                                  |

S = under a day, M = a few days.

## 4. How to present it honestly and strongly

- **Say what is simulated.** "The production system is confidential. This is my rebuild of the same architecture with the same meter models and register maps, running on simulated plants." Then show the simulator and demo mode as a deliberate design choice, not a workaround.
- **Lead with the end-to-end path.** A reading from a Modbus register to a phone notification crosses firmware, API, database, trigger, Edge Function, Expo, APNs/FCM and the app. Few candidates can walk that path.
- **Raise gaps 1-3 yourself, with the fix.** Interviewers trust a candidate who names the weaknesses of their own system. `KNOWN_BACKEND_ISSUES.md` and this file are evidence of that.
- **Be precise about authorship and AI use.** The recruiter's email asks specifically whether you have built a mobile app and says the team wants developers who stay in charge of what the AI writes. LEM was built in December 2026 with Claude Code, after the internship. Present it that way: what you designed and decided, what you verified, what you would change. Claiming the mobile app was part of the internship, or that you wrote it without AI, would not hold up under questions about the code and would cost you the trust the email is testing for.
- **Know these cold before the interview:** the alert lifecycle you would build (gap 1), why the app has a demo data source (ADR 0003), how push respects quiet hours on the server (LLD §12), and why the bundle dropped from 7.5 to 5 MB (Metro does not tree-shake).
