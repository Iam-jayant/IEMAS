# Contributing

## Setup

```bash
nvm use                       # Node 22 (see .nvmrc)
npm ci
cp .env.example .env.local    # fill in what you need; demo mode needs nothing
npm start                     # then press a (Android), i (iOS sim on macOS), w (web)
```

Expo Go is fine for most UI work. For push notifications, build a development client once:

```bash
npx eas-cli@latest build --profile development --platform android
```

### Folder name gotcha

The local folder name `Lemken Energy Monitor (LEM)` contains spaces and
parentheses. Two tools mis-handle `(` in paths, and both have been worked
around:

- `jest-expo` parses stack traces to find native-module mocks. Keep tested
  logic in modules with no native imports (as `src/notifications/routing.ts`
  does), or mock the Expo module in the test.
- ESLint's import resolver: `import/no-unresolved` is off; `tsc` covers it.

Local native builds (`npx expo run:android`) on Windows can also fail on
paths with spaces. EAS cloud builds and CI are unaffected (they use their own
paths). If you run local native builds, clone into a path without spaces.

## Workflow

- Branch from `main`: `feat/…`, `fix/…`, `chore/…`, `docs/…`.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org): `feat(alerts): swipe to acknowledge`.
- Open a PR using the template. CI must be green. One approving review.
- Squash merge. The squash title becomes the changelog line.

## Before you push

```bash
npm run verify    # typecheck + lint + format check + tests with coverage
```

## Code rules

- **Layering:** screens → `src/data/hooks.ts` → `DataSource`. Never import `data/live` or `data/demo` from UI (ESLint enforces it).
- **Pure logic goes in `src/domain`** with tests. Components stay thin.
- **No raw colours or spacing numbers in components.** Use `useTheme()` tokens and `space`/`radius`.
- **No `console.*`.** Use `logger`.
- **Every data screen handles:** first load (skeleton), error without cache, empty, stale/offline.
- **New edge case?** Add a row to `docs/EDGE_CASES.md` with a test or test-plan reference.
- **New dependency?** Install with `npx expo install` (SDK-compatible version). If it has native code, note "needs new build" in the PR and bump `version`.
- **Decision that is expensive to reverse?** Write an ADR in `docs/adr/`.

## Native projects

`ios/` and `android/` are generated (`npx expo prebuild`) and git-ignored.
Change native behaviour through `app.config.ts` or a config plugin, never by
editing generated files.
