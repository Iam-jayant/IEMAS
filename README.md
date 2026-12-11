# Lemken Energy Monitor (LEM)

iOS and Android app for live plant energy monitoring: per-meter load and
power quality, threshold alerts with push notifications, history charts, CSV
export and an AI assistant. It is the mobile client for the IEMAS
energy-monitoring backend (FastAPI + Supabase).

Built with **Expo SDK 58 · React Native 0.88 · TypeScript · Expo Router · TanStack Query · Supabase**.

## Quick start

```bash
npm ci
npm start           # scan the QR code with Expo Go (Android/iOS), or press w for web
```

Tap **Explore with demo data**. The demo runs an on-device plant simulator, so
it needs no backend, account or network.

To use the live backend: copy `.env.example` to `.env.local`, set
`EXPO_PUBLIC_DATA_SOURCE=live` (and Supabase keys for sign-in), restart Metro.

## What it does

| Screen       | Highlights                                                                                                                                                                 |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview     | Plant load now, meters online, average PF, alerts needing attention, top consumers                                                                                         |
| Meters       | Search, online/offline filter, offline meters first                                                                                                                        |
| Meter detail | Power / PF / voltage / current charts (1h–7d) with threshold lines, phase balance, energy used, device health, editable thresholds, CSV export                             |
| Alerts       | Triage-sorted open list, history, acknowledge / dismiss (optimistic, with rollback)                                                                                        |
| Assistant    | Natural-language questions about the plant                                                                                                                                 |
| Settings     | Account, notifications (types, critical only, quiet hours), accessibility (text size, high contrast, reduce motion, spoken units), privacy and data, help, about, licenses |
| First run    | Boot screen, onboarding, sign in, password reset, notification primer, What’s new after updates                                                                            |

Cross-cutting: realtime WebSocket updates, push notifications when the app is
closed, offline-first cache, light/dark, accessibility labels throughout.

## Engineering

|              |                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture | [High-level design](docs/architecture/HLD.md) · [Low-level design](docs/architecture/LLD.md) · [ADRs](docs/adr/)                                        |
| Contracts    | [API contract](docs/API_CONTRACT.md) · [Known backend issues](docs/KNOWN_BACKEND_ISSUES.md)                                                             |
| Quality      | [Edge cases](docs/EDGE_CASES.md) · [Testing strategy](docs/TESTING.md) · [Manual test plan](docs/TEST_PLAN.md) · [Accessibility](docs/ACCESSIBILITY.md) |
| Release      | [Release checklist](docs/RELEASE_CHECKLIST.md)                                                                                                          |
| Operations   | [Deployment & release](docs/DEPLOYMENT.md) · [Runbook](docs/RUNBOOK.md) · [Security](docs/SECURITY.md)                                                  |
| Process      | [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)                                                                                             |

```
src/app        routes (Expo Router)          src/data     DataSource (live | demo), hooks, cache
src/domain     schemas + pure business rules src/realtime WebSocket lifecycle → cache
src/auth       Supabase + SecureStore        src/ui       design tokens + components
supabase/      push token table, RLS, Edge Function
```

## Scripts

| Command                               | Does                                                                 |
| ------------------------------------- | -------------------------------------------------------------------- |
| `npm start`                           | Metro dev server                                                     |
| `npm run verify`                      | typecheck + lint + format check + tests with coverage (what CI runs) |
| `npm test`                            | Jest                                                                 |
| `npm run doctor`                      | Expo dependency health                                               |
| `npm run icons`                       | Regenerate app icon, adaptive icon, splash and favicon               |
| `npm run licenses`                    | Regenerate the open-source license list (fails on copyleft)          |
| `npx eas-cli build --profile preview` | Installable internal build (APK / ad-hoc iOS)                        |

## Builds

| Profile     | App name    | Bundle id                   | Use                                     |
| ----------- | ----------- | --------------------------- | --------------------------------------- |
| development | LEM Dev     | `com.iamjayant.lem.dev`     | dev client, needed for push             |
| preview     | LEM Preview | `com.iamjayant.lem.preview` | internal testers, OTA channel `preview` |
| production  | LEM         | `com.iamjayant.lem`         | stores, OTA channel `production`        |

> Remote push notifications need a development or store build. Expo Go cannot
> receive them (Android, SDK 53+). Everything else works in Expo Go.
