# 0004: WebSocket in foreground, push in background

**Status:** Accepted

## Context

Users need new readings and alerts within seconds. iOS suspends an app's
network sockets shortly after it goes to the background, and Android
increasingly restricts background work. Polling drains the battery.

## Decision

- **Foreground:** one WebSocket (`/ws/alerts`) per session, owned by
  `RealtimeProvider`, with jittered exponential backoff and an app-level
  heartbeat. A 30 s refetch interval is the fallback if the socket is down.
- **Background:** the socket is closed. Alerts arrive as push notifications
  (APNs/FCM via Expo Push), sent by a Supabase Edge Function on alert INSERT.
- On returning to the foreground after any gap, invalidate latest readings and
  alerts, because events sent during the gap are not replayed.

## Consequences

- Predictable battery use; no zombie sockets.
- Push needs a development or store build (not Expo Go) and an EAS project id.
- The backend's socket has no replay, so the client must resync after gaps (implemented).

## Alternatives

- **Server-Sent Events:** RN support is via polyfills; same background limits.
- **Background fetch:** iOS schedules it at its own discretion (minutes to hours), so it is not suitable for alerts.
- **Supabase Realtime on the alerts table:** viable later; it would replace the unauthenticated backend socket.
