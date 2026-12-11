# Testing strategy

## Pyramid

| Layer     | Tool                                                              | What                                                                                | Where                               |
| --------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------- |
| Static    | TypeScript strict, ESLint (Expo + React Compiler rules), Prettier | types, hooks rules, no `console`, layering                                          | `npm run typecheck`, `npm run lint` |
| Unit      | Jest (`jest-expo`)                                                | pure domain rules, formatting, CSV, backoff, error mapping, secure storage chunking | `src/**/__tests__`                  |
| Contract  | Jest + mocked `fetch` with backend-shaped fixtures                | every live endpoint: URL, params, body, parsing, error mapping                      | `live-data-source.test.ts`          |
| Protocol  | Jest + fake WebSocket + fake timers                               | reconnect, backoff, heartbeat, stop/start                                           | `websocket-realtime.test.ts`        |
| Component | React Native Testing Library 14                                   | error/empty states, chart a11y summary, Markdown                                    | `src/ui/__tests__`                  |
| Server    | Jest on the Edge Function's pure helpers                          | record validation, copy, de-dup, chunking, secret compare                           | `push-messages.test.ts`             |
| Build     | `expo-doctor`, `expo export` for iOS + Android                    | dependency compatibility, Metro resolution                                          | CI                                  |
| Manual    | [TEST_PLAN.md](./TEST_PLAN.md) on real devices                    | lifecycle, push, offline, accessibility                                             | before each release                 |

## Commands

```bash
npm test            # all tests
npm run test:watch
npm run test:ci     # with coverage + thresholds (CI)
npm run verify      # typecheck + lint + format + tests: run before every PR
```

## Coverage policy

Thresholds are a **ratchet**: they only go up.

| Scope                    | Lines  |
| ------------------------ | ------ |
| `src/domain/`            | ≥ 90 % |
| `src/lib/`               | ≥ 70 % |
| everything else (global) | ≥ 35 % |

Route files (`src/app/**`) are excluded from coverage. They are thin
composition of tested hooks and components and are covered by the manual plan.
The next step is end-to-end flows with **Maestro** on an EAS development build
(login → overview → acknowledge alert → export).

## Conventions

- Test behaviour, not implementation. Assert on what a user or caller observes.
- Every bug fix lands with a test that fails without the fix.
- No real network in tests. Inject `fetchImpl` / `WebSocketImpl`.
- Fake timers for anything time-based; never `sleep` in tests.
- RNTL 14: `render` and `fireEvent` are async. Always `await` them.
