# Lemken Energy Monitor (LEM)

iOS and Android app for live plant energy monitoring: per-meter load and
power quality, threshold alerts with push notifications, history charts, CSV
export and an AI assistant. It is the mobile client for the IEMAS
energy-monitoring backend (FastAPI + Supabase).

Built with **Expo SDK 58 · React Native 0.88 · TypeScript · Expo Router · TanStack Query · Supabase**.

**[Open the live demo](https://lemken-energy-monitor.onrender.com)** and tap **Explore the demo plant**. No account needed. On a phone, use *Add to Home Screen* to run it full screen.

**Android:** [download the APK](https://expo.dev/artifacts/eas/OqmsjUVnhE6ykPjaD6pJlWLnSZfeAZjzyJOx9-Iede0.apk) (built with EAS; link valid until 26 December 2026). Open it on the phone and allow installing from that source.

The meter readings are simulated; no real plant data is used.

| Sign in | Home | Machines | Alerts |
| --- | --- | --- | --- |
| ![Sign-in screen with a 24-hour shift dial](docs/screenshots/sign-in.jpg) | ![Home screen with date strip, machine filter and energy cost](docs/screenshots/home.jpg) | ![Machines shown as load gauges](docs/screenshots/machines.jpg) | ![Alerts grouped by severity](docs/screenshots/alerts.jpg) |

## Quick start

```bash
npm ci
npx expo start --go   # scan the QR code with Expo Go, or press w for web
```

The demo plant runs on the device, so it needs no backend, account or network.

To use the live backend: copy `.env.example` to `.env.local`, set
`EXPO_PUBLIC_DATA_SOURCE=live` (and Supabase keys for sign-in), then restart Metro.

## What it does

| Screen | Highlights |
| --- | --- |
| Home | Seven-day date picker, machine filter, estimated energy cost and idle waste, load curve against the day before, energy by hour and by shift, a working / idle / off timeline per machine |
| Machines | Load gauge per machine, search, state filters, sorting |
| Machine detail | Power, power factor, voltage and current traces (1h to 7d) with limit lines, idle time, energy per hour or day, phase balance, editable thresholds, CSV export |
| Alerts | Grouped by severity, distance past the limit, acknowledge with rollback, history |
| Assistant | Questions about the plant in plain language |
| Settings | Account, tariff, notifications, accessibility, privacy, help |

Cross-cutting: live updates over WebSocket, offline cache, light and dark, screen-reader labels.
Push notifications need a development or release build; they do not work on the web or in Expo Go.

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
