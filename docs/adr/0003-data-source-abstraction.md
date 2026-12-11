# 0003: DataSource abstraction with live and demo implementations

**Status:** Accepted

## Context

- The production backend's database is currently unreachable.
- Store reviewers, sales demos and interviews need the app to work without plant access.
- Unit tests should not need a server.

## Decision

Screens depend on a `DataSource` interface (`src/data/types.ts`). Two
implementations:

- `LiveDataSource`: FastAPI over HTTPS + WebSocket.
- `DemoDataSource`: a deterministic simulator where a reading is a pure function of (meter, timestamp), with realistic latency, 404s, persistent alert state and optional injected failures ("chaos mode").

The active source is chosen from auth (a demo session is always demo) and
preferences. Query keys are namespaced by source.

## Consequences

- The app is always demoable; error and retry UI can be exercised on demand.
- Two implementations must stay behaviourally aligned; contract tests cover the live one and unit tests the demo one.
- An ESLint rule stops screens importing either implementation directly.

## Alternatives

- **MSW / a mock server:** good for tests, but does not ship inside the app for offline demos.
- **Recorded fixtures:** static; charts and realtime would look dead.
