# 0006: Vendor-neutral logger seam

**Status:** Accepted

## Context

We need crash and error reporting in release builds, breadcrumbs for
debugging, and quiet logs in production. The vendor (Sentry, Bugsnag,
Crashlytics) has not been chosen and needs an account and DSN.

## Decision

All code logs through `src/lib/logger.ts`:

- debug/info print only in development; warn/error always.
- A ring buffer of the last 100 entries is shown in Settings > Diagnostics (non-production).
- `setReporter({ captureException, addBreadcrumb })` plugs in a vendor. The React `ErrorBoundary` reports render crashes through it.
- `no-console` is an ESLint error everywhere else.

## Consequences

- Adding Sentry is: `npx sentry@latest wizard reactNative`, then one `setReporter` call in `_layout.tsx` mapping to `Sentry.captureException` / `Sentry.addBreadcrumb`. No feature code changes.
- Until then, release builds have no remote crash reporting. **This is an accepted gap for v1** and is tracked in the CHANGELOG "Next" section.

## Alternatives

- **Sentry calls directly in features:** couples every module to a vendor.
