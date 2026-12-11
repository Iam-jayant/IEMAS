# High-Level Design: Lemken Energy Monitor (LEM) mobile

|           |                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------- |
| Status    | Implemented (v1.0.0)                                                                                    |
| Platforms | iOS 16+, Android 8+ (API 26+), web preview                                                              |
| Stack     | Expo SDK 58, React Native 0.88, TypeScript 6, Expo Router, TanStack Query, Supabase                     |
| Related   | [LLD](./LLD.md) · [ADRs](../adr/) · [API contract](../API_CONTRACT.md) · [Deployment](../DEPLOYMENT.md) |

## 1. Problem

Plant engineers and shift supervisors need to see energy load, power quality and
threshold alerts from Schneider / Multispan meters **while they are on the shop
floor**, not at a desk. The existing IEMAS system has a FastAPI backend and a
Next.js dashboard; it has no mobile client and no way to reach someone whose
browser is closed.

## 2. Goals and non-goals

**Goals**

1. Live plant load, per-meter readings and history on iOS and Android from one codebase.
2. Alert triage on the phone: see, acknowledge, dismiss.
3. Alerts reach the user **when the app is closed** (push).
4. Usable on poor factory Wi-Fi: cached data offline, clear staleness, automatic recovery.
5. A demo mode that works with no backend (sales demos, store review, development).
6. Production engineering: CI quality gate, OTA updates, reproducible builds, docs.

**Non-goals (v1)**

- Meter registration / Modbus configuration from the phone (desk task, stays on web).
- Multi-tenant (multi-plant) separation. Single plant per deployment.
- Writing to the meters.

## 3. Users and key journeys

| Persona              | Journey                                                          | Screens                        |
| -------------------- | ---------------------------------------------------------------- | ------------------------------ |
| Shift supervisor     | "Is anything wrong right now?"                                   | Overview → Alerts              |
| Maintenance engineer | Gets a push for HIGH_POWER, opens it, checks trend, acknowledges | Push → Alert → Meter           |
| Energy manager       | Checks PF across meters, tunes thresholds, exports a day of data | Meters → Meter detail → Export |
| Anyone               | Asks "which meter is using the most?"                            | Assistant                      |

## 4. System context

```mermaid
flowchart LR
  subgraph Plant floor
    M[Energy meters<br/>Modbus RTU/TCP] --> G[ESP32 gateways]
  end
  G -- HTTPS POST /api/readings --> API[IEMAS FastAPI<br/>Render]
  API <--> DB[(Supabase Postgres)]
  API --> Gemini[Gemini AI]
  App[LEM mobile app<br/>iOS / Android] -- HTTPS REST --> API
  App -- WSS /ws/alerts --> API
  App -- Auth + token registry --> SB[Supabase Auth / PostgREST]
  DB -- alerts INSERT webhook --> EF[Edge Function<br/>push-alerts]
  EF -- Expo Push API --> EXPO[Expo Push Service]
  EXPO --> APNs & FCM --> App
  Web[Next.js dashboard] --> API
```

The app **owns** everything in this repository: the client and the two
server-side pieces it needs that the IEMAS backend does not provide (the
`device_push_tokens` table and the `push-alerts` Edge Function). It does not
modify the IEMAS backend; gaps found there are listed in
[KNOWN_BACKEND_ISSUES.md](../KNOWN_BACKEND_ISSUES.md).

## 5. Container view (inside the app)

```mermaid
flowchart TB
  subgraph UI["UI layer (src/app, src/ui, src/features)"]
    Screens[Expo Router screens] --> Components[Design system + domain components]
  end
  subgraph State["State layer"]
    Hooks[Data hooks<br/>TanStack Query] --> Cache[(Query cache<br/>persisted to AsyncStorage)]
    Prefs[Preferences store]
    Toasts[Toast store]
  end
  subgraph Data["Data layer (src/data)"]
    DSI{{DataSource interface}}
    Live[LiveDataSource<br/>HTTP + WebSocket]
    Demo[DemoDataSource<br/>deterministic simulator]
    DSI --> Live
    DSI --> Demo
  end
  subgraph Platform["Platform services"]
    Auth[AuthProvider<br/>Supabase + SecureStore]
    RT[RealtimeProvider]
    Push[Push registration]
  end
  Screens --> Hooks --> DSI
  RT --> DSI
  RT -- folds events into --> Cache
  Live --> Domain[Domain: zod schemas + pure rules]
  Demo --> Domain
```

Dependency rule: **UI → hooks → DataSource → transport**. Screens never import
`fetch`, the simulator or the socket (enforced by an ESLint
`no-restricted-imports` rule).

## 6. Key design decisions

| #   | Decision                                                | Why                                                                     | ADR                                                    |
| --- | ------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | Expo managed workflow + CNG, EAS Build                  | No Mac required to ship iOS; native config in code                      | [0001](../adr/0001-expo-managed-workflow.md)           |
| 2   | TanStack Query as the only server-state store           | Caching, retries, offline pause, optimistic updates without custom code | [0002](../adr/0002-server-state-tanstack-query.md)     |
| 3   | `DataSource` interface with live + demo implementations | Demo/offline, tests, and a live backend that is currently down          | [0003](../adr/0003-data-source-abstraction.md)         |
| 4   | Realtime = WebSocket in foreground, push in background  | iOS suspends sockets in background; push is the only reliable channel   | [0004](../adr/0004-realtime-and-push.md)               |
| 5   | Hand-written SVG chart                                  | One chart type; avoid a heavy native chart dependency                   | [0005](../adr/0005-charts.md)                          |
| 6   | Logger seam, vendor-neutral crash reporting             | Swap Sentry/Crashlytics without touching features                       | [0006](../adr/0006-observability.md)                   |
| 7   | Runtime validation at the network edge (zod)            | Backend has changed shape before; fail at the edge, not in a chart      | [0007](../adr/0007-runtime-validation.md)              |
| 8   | Supabase Edge Function for push fan-out                 | Keeps the app's backend needs out of the IEMAS service                  | [0008](../adr/0008-push-via-supabase-edge-function.md) |

## 7. Non-functional requirements

| Concern                                      | Target                                                   | How                                                                                         |
| -------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Cold start to first data                     | < 2 s with cache, < 3 s on warm backend                  | Persisted query cache rendered immediately; splash held only for auth + prefs               |
| Realtime latency                             | < 2 s reading → screen (foreground)                      | WebSocket frames written straight into the query cache                                      |
| Alert delivery (background)                  | < 10 s alert row → notification                          | DB trigger → pg_net (async) → Edge Function → Expo → APNs/FCM                               |
| Offline                                      | All previously viewed screens readable                   | `networkMode: offlineFirst`, 24 h persisted cache, offline banner                           |
| Backend cold start (Render free tier, ~50 s) | No false "error" for first request                       | 20 s request timeout + retries with backoff; copy explains "server waking up"               |
| Battery                                      | No polling faster than 30 s; socket closed in background | AppState-driven socket lifecycle; refetch intervals ≥ 30 s                                  |
| Accessibility                                | WCAG 2.1 AA intent                                       | 44 pt targets, roles/labels on all controls, chart text summaries, Dynamic Type up to 160 % |
| Security                                     | No secrets in the binary; tokens in keychain             | See [SECURITY.md](../SECURITY.md)                                                           |

## 8. Environments

| Env         | Bundle ID                   | Data                          | Distribution                | Updates channel |
| ----------- | --------------------------- | ----------------------------- | --------------------------- | --------------- |
| development | `com.iamjayant.lem.dev`     | demo default                  | Dev client (EAS internal)   | —               |
| preview     | `com.iamjayant.lem.preview` | demo default, live switchable | EAS internal (APK / ad-hoc) | `preview`       |
| production  | `com.iamjayant.lem`         | live                          | App Store / Play            | `production`    |

Distinct IDs let QA keep all three installed side by side.

## 9. Deployment view

```mermaid
flowchart LR
  Dev[Developer] -- PR --> GH[GitHub]
  GH -- ci.yml --> CI[Typecheck · Lint · Tests · expo-doctor · bundle]
  GH -- merge to main --> UPD[eas-update.yml<br/>OTA → preview channel]
  GH -- tag v*.*.* --> BLD[eas-build.yml<br/>EAS Build → Submit]
  BLD --> TF[TestFlight] & PI[Play internal track]
  GH -- supabase/** changed --> SBD[supabase.yml<br/>db push + functions deploy<br/>manual approval]
```

Details, rollback and the release checklist: [DEPLOYMENT.md](../DEPLOYMENT.md).

## 10. Risks

| Risk                                                                       | Impact                            | Mitigation                                                              |
| -------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------- |
| IEMAS backend database is currently unreachable (Supabase project deleted) | Live mode shows server errors     | Demo mode; health check in Settings; documented in KNOWN_BACKEND_ISSUES |
| Backend does not verify JWTs (DEV_MODE)                                    | Anyone with the URL can read data | App already sends Bearer tokens; 401 handling ready; backend fix listed |
| WebSocket is unauthenticated                                               | Alert stream readable by anyone   | Same as above; token-in-query planned once backend supports it          |
| Render free tier sleeps                                                    | First request ~50 s               | Timeouts, retries, explanatory copy                                     |
| Expo Go cannot receive remote push                                         | Demo on Expo Go has no push       | Documented; use a development build for push demos                      |
