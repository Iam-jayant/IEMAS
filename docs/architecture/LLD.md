# Low-Level Design: LEM mobile

Companion to the [HLD](./HLD.md). Describes modules, data flows, state
machines and the contracts between layers, with links to the code.

## 1. Source layout

```
src/
  app/                       Expo Router routes (one file = one screen)
    _layout.tsx              providers + Stack.Protected auth guard
    login.tsx
    (tabs)/                  NativeTabs: index, meters, alerts, assistant, settings
    meter/[meterId].tsx      meter detail
    alert/[alertId].tsx      alert detail (also push-notification target)
    diagnostics.tsx          non-production field debugging
  config/env.ts              validated EXPO_PUBLIC_* config
  domain/
    models.ts                zod schemas = the API contract, types inferred
    rules.ts                 pure business rules (connectivity, severity, fleet summary, energy)
  data/
    types.ts                 DataSource + Realtime interfaces
    live/                    HTTP + WebSocket implementation
    demo/                    deterministic simulator implementation
    query-client.ts          retry policy, persistence, RN focus/online wiring
    query-keys.ts            key factory, namespaced by data source
    hooks.ts                 the only data API screens use
    data-source-provider.tsx picks live/demo from auth + prefs
  realtime/realtime-provider.tsx   socket lifecycle + cache folding
  auth/                      Supabase client, chunked SecureStore adapter, AuthProvider
  notifications/             push registration + tap routing
  state/                     preferences (persisted), toasts (ephemeral)
  lib/                       http, errors, backoff, format, csv, logger, use-now
  ui/                        design tokens, primitives, states, chart, markdown, screen
  features/                  domain-aware shared components, CSV export
supabase/
  migrations/                device_push_tokens + RLS + claim_push_token()
  functions/push-alerts/     Edge Function (Deno) + pure helpers (Jest-tested)
  sql/                       per-environment webhook trigger template
```

## 2. Startup sequence

```mermaid
sequenceDiagram
  participant OS
  participant Root as _layout.tsx
  participant Prefs as preferences
  participant Q as QueryClient (persisted)
  participant Auth as AuthProvider
  participant Nav as Stack.Protected

  OS->>Root: launch (native splash visible)
  Root->>Root: preventAutoHideAsync, wire AppState/NetInfo
  par
    Root->>Prefs: hydrate from AsyncStorage (zod-validated)
    Root->>Q: restore cache from AsyncStorage (buster = app version)
    Root->>Auth: getSession() from SecureStore
  end
  Auth-->>Root: signed-in | signed-out
  Prefs-->>Root: hydrated
  Root->>OS: SplashScreen.hideAsync()
  Root->>Nav: guard = signed-in
  Nav-->>OS: (tabs) with cached data, or login
  Note over Q: Cached data renders instantly, then refetches in background
```

The splash only waits for **local** work (keychain + AsyncStorage). It never
waits on the network, so a sleeping backend cannot hold the app on a splash.

## 3. Data access

### 3.1 DataSource contract (`src/data/types.ts`)

| Method                     | Live endpoint                                          | Notes                                     |
| -------------------------- | ------------------------------------------------------ | ----------------------------------------- |
| `health()`                 | `GET /api/health/`                                     | 75 s timeout (doubles as a wake-up probe) |
| `listMeters()`             | `GET /api/meters`                                      |                                           |
| `getMeter(id)`             | `GET /api/meters/{id}`                                 | id URL-encoded                            |
| `getMeterStatus(id)`       | `GET /api/meters/{id}/status`                          |                                           |
| `latestReadings()`         | `GET /api/readings/latest`                             | one row per meter                         |
| `readings(q)`              | `GET /api/readings?meter_id&start_time&end_time&limit` | returned **ascending**; limit ≤ 10 000    |
| `listAlerts(q)`            | `GET /api/alerts/?meter_id&active_only&limit`          | newest first; limit ≤ 1 000               |
| `acknowledgeAlert(id)`     | `POST /api/alerts/{id}/acknowledge`                    |                                           |
| `dismissAlert(id)`         | `POST /api/alerts/{id}/dismiss`                        |                                           |
| `getThreshold(id)`         | `GET /api/thresholds/{id}`                             | **404 → `null`** (not configured)         |
| `saveThreshold(id, input)` | `PUT /api/thresholds/{id}`                             | backend upserts                           |
| `ask(q)`                   | `POST /api/ai/query`                                   | 60 s timeout, no auto-retry               |
| `createRealtime()`         | `WSS /ws/alerts`                                       | see §5                                    |

### 3.2 HTTP client (`src/lib/http.ts`)

```
request(path, {method, query, body, schema, signal, timeoutMs})
  ├─ build URL (no double slashes, drop empty params)
  ├─ attach Bearer token from injected getToken()
  ├─ AbortController: timeout OR caller signal
  ├─ fetch
  │    ├─ throws + timedOut     → AppError('timeout')
  │    ├─ throws + caller abort → rethrow (React Query treats as cancelled)
  │    └─ throws                → AppError('network')
  ├─ !ok → AppError(statusToKind(status), FastAPI detail)
  │         401/403 → onUnauthorized()
  └─ ok  → JSON.parse → schema.safeParse → AppError('parse') on mismatch
```

### 3.3 Error taxonomy (`src/lib/errors.ts`)

| kind         | Source            | Retryable          | User copy                                   |
| ------------ | ----------------- | ------------------ | ------------------------------------------- |
| offline      | NetInfo           | yes (on reconnect) | "You are offline · showing saved data"      |
| timeout      | AbortController   | yes                | "Server is slow… may be waking up"          |
| network      | fetch threw       | yes                | "Cannot reach the server"                   |
| server       | 5xx               | yes                | "Server error" (raw detail **never** shown) |
| unauthorized | 401/403           | no                 | "Session expired" + sign-out                |
| not-found    | 404               | no                 | "Not found"                                 |
| validation   | 400/409/422       | no                 | server message                              |
| parse        | contract mismatch | no                 | "Update the app"                            |

### 3.4 Query keys and caching (`src/data/query-keys.ts`, `query-client.ts`)

Every key starts with the data source: `['live', 'readings', 'PMCC_01', '6h']`.
Switching demo ↔ live can never show simulated numbers as real ones.

| Query           | staleTime         | refetchInterval                  | Persisted |
| --------------- | ----------------- | -------------------------------- | --------- |
| meters          | 5 min             | —                                | yes       |
| latest readings | 15 s              | 30 s (fallback when socket down) | yes       |
| readings(range) | 30 s / 5 min (7d) | —                                | yes       |
| alerts          | 15 s              | 60 s                             | yes       |
| thresholds      | 5 min             | —                                | yes       |
| health          | 60 s              | —                                | no        |
| assistant       | mutation          | —                                | **never** |

Retry: `shouldRetry` retries only `retryable` kinds, max 3, backoff 1 s → 15 s.
`networkMode: 'offlineFirst'` pauses queries while offline instead of failing them.

## 4. Optimistic alert actions (`useAlertAction`)

```mermaid
sequenceDiagram
  participant U as User
  participant H as useAlertAction
  participant C as Query cache
  participant API

  U->>H: tap Acknowledge
  H->>C: cancelQueries(alerts)
  H->>C: snapshot every cached alert list
  H->>C: set acknowledged=true in all lists
  Note over U,C: UI updates immediately
  H->>API: POST /alerts/{id}/acknowledge
  alt success
    API-->>H: 200
  else failure
    API-->>H: error
    H->>C: restore snapshots
    H->>U: toast "Could not update alert"
  end
  H->>C: invalidate alerts (reconcile with server)
```

## 5. Realtime

### 5.1 Connection state machine (`websocket-realtime.ts`)

```mermaid
stateDiagram-v2
  [*] --> closed
  closed --> connecting: start()
  connecting --> open: onopen
  connecting --> connecting: onclose (backoff + jitter)
  open --> connecting: onclose / pong timeout
  open --> paused: stop('background'|'offline')
  connecting --> paused: stop()
  paused --> connecting: start()
  open --> closed: stop('unmount')
```

- Backoff: full jitter, `random(0, min(30 s, 1 s · 2^attempt))`.
- Heartbeat: send `ping` every 25 s; any inbound frame within 10 s proves
  liveness, otherwise force reconnect (detects half-open sockets after Wi-Fi ↔ LTE handover).
- Messages are parsed with `RealtimeMessageSchema`; unknown types are ignored.

### 5.2 Lifecycle owner (`realtime-provider.tsx`)

| Signal                          | Action                                                          |
| ------------------------------- | --------------------------------------------------------------- |
| signed in + foreground + online | `start()`                                                       |
| AppState → background           | `stop('background')` (push covers this period)                  |
| NetInfo → offline               | `stop('offline')`                                               |
| reconnected after any gap       | invalidate `latest` + `alerts` (events during the gap are lost) |
| sign-out / data-source switch   | `stop('unmount')`, new connection for new source                |

### 5.3 Folding messages into the cache

- `new_reading` (complete) → replace that meter's row in `latest`, ignoring
  older-than-cached frames (out-of-order delivery); append to every cached
  `readings(meter, *)` series, capped at 5 000 points.
- `new_reading` (partial) → just invalidate `latest`.
- `alert` → invalidate alert lists, show a toast with severity, haptic.

## 6. Push notifications

```mermaid
sequenceDiagram
  participant App
  participant SB as Supabase (RLS)
  participant API as IEMAS backend
  participant DB as Postgres
  participant EF as Edge Function push-alerts
  participant Expo as Expo Push

  App->>App: create Android channel, request permission
  App->>App: getExpoPushTokenAsync(projectId)
  App->>SB: rpc claim_push_token(token, platform, version)
  Note over SB: SECURITY DEFINER: assigns token to auth.uid()<br/>(handles shared phones / account switch)
  API->>DB: INSERT INTO alerts
  DB->>EF: trigger → pg_net POST {record} + x-webhook-secret
  EF->>EF: constant-time secret check, validate record
  EF->>DB: select tokens (service role)
  EF->>Expo: POST messages in chunks of 100
  Expo-->>EF: tickets
  EF->>DB: delete DeviceNotRegistered tokens
  Expo->>App: notification {alert_id}
  App->>App: tap → routeFromNotification → /alert/{id}
```

Design points:

- **Asynchronous** fan-out (`pg_net`): a slow Expo API never slows the backend's INSERT.
- **Payload contains only ids**; the app builds the route itself and never navigates to a URL from a payload.
- `collapseId = meter:type` so a flapping meter replaces, not stacks, notifications.
- On sign-out the token row is deleted, so the next user of a shared phone does not get the previous user's alerts.
- `useLastNotificationResponse` handles the cold-start tap (app launched by the notification).

## 7. Authentication

| State            | Stored where                                       | Sent to backend                        |
| ---------------- | -------------------------------------------------- | -------------------------------------- |
| Supabase session | SecureStore (Keychain / Keystore), chunked 1 800 B | `Authorization: Bearer <access_token>` |
| Demo session     | SecureStore flag `lem.demo-session`                | nothing (demo never calls the backend) |

- Token refresh runs only in the foreground (`startAutoRefresh` on AppState active).
- `getAccessToken()` calls `getSession()`, which refreshes an expired access token.
- Chunked storage writes the index **last**; a missing chunk reads as signed out rather than corrupt JSON.
- Sign-out: `scope: 'local'` (works offline), clear the query cache **and** the persisted cache.

## 8. Preferences (`src/state/preferences.ts`)

External store (`useSyncExternalStore`) so non-React code can read it.
Schema-validated with per-field `.catch()` defaults: a corrupted or older blob
degrades field by field instead of crashing on launch.

| Key            | Default                   | Effect                                         |
| -------------- | ------------------------- | ---------------------------------------------- |
| dataSource     | `EXPO_PUBLIC_DATA_SOURCE` | live / demo                                    |
| apiUrlOverride | null                      | LAN backend for development                    |
| theme          | system                    | light / dark / system                          |
| pushEnabled    | true                      | register / unregister token                    |
| hapticsEnabled | true                      |                                                |
| chaosMode      | false                     | demo fails 25 % of calls (non-production only) |

## 9. Demo simulator (`src/data/demo/simulator.ts`)

A reading is a **pure function of (meter, timestamp)**:
`load = base + (1 − base) · shiftIntensity(t) + drift + noise(hash(meter, bucket))`.
PF, kVA, kVAR, phase currents and voltages are derived consistently from load.
Six meters modelled on a manufacturing plant, one permanently offline. The
realtime stream raises de-duplicated alerts when a reading crosses its threshold.

## 10. UI system

- Tokens in `src/ui/theme.ts` are taken from the IEMAS web dashboard (`frontend/app/globals.css`) so phone and control-room screen read as one product: graphite `#161618` surfaces, slate text ramp, **teal `#34D399`** as the single accent (primary action, selection, live data, main trace). Amber = warning, red = critical, shown as dots or on the one out-of-range figure only.
- Type: Space Grotesk (titles, hero figures), Inter (UI), JetBrains Mono (values, axes, meta), loaded per weight with `expo-font` before the splash hides.
- Structure: native-style grouped lists (`Section` → `Group` → `ListRow`/`KeyValue`, hairline separators), not stacked cards. FlashList rows use `GroupItem` to draw their slice of the group.
- Each data screen has one moment: a large live figure over an instrument trace (monotone cubic, no overshoot). Signature detail: the teal `LiveDot`, only next to streaming values.
- Icons: lucide, 18 px, 1.5 stroke, coloured by text role. Native tabs use SF Symbols / Material Symbols.
- Numbers use tabular figures so live values do not jitter.
- Every data screen renders exactly one of: skeleton → error (no cache) → empty → content (+ status strip if offline/demo/socket down).
- `StatusStrip` tells the user how far to trust what they see.
- Native tab bar (`NativeTabs`) for platform behaviour and accessibility.

## 11. First run, boot and navigation guards

```mermaid
flowchart TD
  A[Native splash] -->|fonts loaded| B[BootScreen<br/>session, prefs, cache restore<br/>min 700 ms]
  B --> C{UpdateGate<br/>app_config}
  C -->|maintenance| M[Maintenance screen]
  C -->|below min version| U[Update required]
  C -->|ok| D{Signed in?}
  D -->|no, first run| O[Onboarding ×3] --> L[Login]
  D -->|no| L
  L --> F[Forgot password]
  D -->|yes| T[Tabs]
  T -->|first live sign-in| P[Notification primer → OS prompt]
  T -->|updated version with notes| W[What's new]
```

Route groups in `app/_layout.tsx`, each with an explicit `redirectTo`:

| Group      | Guard                          | Screens                                                                                                                  |
| ---------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Signed in  | `signedIn`                     | tabs, meter, alert, account, notification-settings, accessibility, privacy, diagnostics, notifications-primer, whats-new |
| First run  | `!signedIn && !onboardingDone` | onboarding                                                                                                               |
| Signed out | `!signedIn`                    | login, forgot-password                                                                                                   |
| Always     | none                           | help, about, legal/[doc], licenses                                                                                       |

## 12. Notification rules (shared)

`supabase/functions/_shared/notify-rules.ts` is imported by the app
(`@shared/notify-rules`) and by the Edge Function, so in-app banners and push
follow one rule:

1. Alert type switched off → never notify.
2. Critical only → drop warning and minor.
3. Quiet hours (device time zone, wraps midnight) → drop non-critical.

The app syncs each device's rules and IANA time zone to
`device_push_tokens.notify_prefs` / `time_zone` via `set_push_preferences`
(debounced 800 ms). The function filters recipients with `selectRecipients`.

## 13. Accessibility layer

`ui/a11y.ts`: `useTextScale` (on top of OS size), `useReducedMotion` (OS
setting unless overridden), `speak()` (unit expansion for screen readers).
`themeFor(scheme, highContrast)` swaps to stronger secondary text and borders.
Details: [ACCESSIBILITY.md](../ACCESSIBILITY.md).

## 14. Content

User-facing copy that changes without code changes lives in `src/content/`:
`release-notes.ts`, `faq.ts`, `legal.ts`, `licenses.json` (generated).
