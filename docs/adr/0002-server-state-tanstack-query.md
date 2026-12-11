# 0002: TanStack Query for server state

**Status:** Accepted

## Context

Almost all state in this app is a copy of server data: meters, readings,
alerts, thresholds. It needs caching, background refresh, retries, offline
behaviour, cancellation on unmount and optimistic updates.

## Decision

TanStack Query is the only store for server data. Client-only state is tiny
(preferences, toasts) and lives in `useSyncExternalStore` stores. No Redux.
The cache is persisted to AsyncStorage (24 h, busted per app version).

## Consequences

- Retry policy, staleness and offline pausing are configured in one file.
- Realtime events are written into the same cache, so screens do not know a socket exists.
- Developers must use the key factory (`qk`) so invalidation stays correct.

## Alternatives

- **Redux Toolkit + RTK Query:** comparable features, more boilerplate, and we do not need a global client store.
- **Hand-rolled fetch + useState:** every screen would reimplement loading, error, retry and cache logic.
