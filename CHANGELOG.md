# Changelog

All notable changes. Format: [Keep a Changelog](https://keepachangelog.com), versions: [SemVer](https://semver.org).

## [Unreleased]

### Changed (backend integration)

- Sends the Supabase access token on the realtime WebSocket (`?token=`), reconnecting with a fresh token after a `4401` close.
- Understands the backend alert lifecycle: `resolved_at`, `peak_value`, `occurrences` and the `alert_resolved` event ("Back in range" in lists and the alert timeline).

### Next

- Crash reporting vendor via `setReporter` (Sentry) — see ADR 0006
- Maestro end-to-end flows on an EAS development build
- Push ticket receipt polling (delivery confirmation)
- Authenticated realtime once the backend supports it (B4)
- Per-plant scoping of push tokens for multi-plant deployments
- Translations (i18n) and right-to-left layout
- Legal review of in-app privacy policy and terms (release blocker)

## [1.0.0] - 2026-12-11

### Added

- Branded boot screen between the native splash and the app; real app icon, adaptive Android icon and splash generated from one source (`npm run icons`).
- First-run onboarding (3 pages), password reset, notification permission primer, "What's new" after updates.
- Settings hub: Account (change password, sign out on all devices, delete account request), Notifications (alert types, critical only, quiet hours, haptics), Accessibility (text size, high contrast, reduce motion, spoken units), Privacy and data (what is stored, clear data, reset), Help (FAQ, contact support, report a problem), About, legal documents, open-source licenses.
- Per-device notification rules shared by in-app banners and push, synced with the device time zone.
- Icons load one file each from `src/ui/icons.ts` (Metro does not tree-shake): JS bundle 7.5 MB → 5.0 MB; ESLint blocks root `lucide-react-native` imports.
- Remote rollout controls: maintenance mode, minimum supported version, update available (`app_config`).

- Overview: plant load, meters online, average power factor, alerts needing attention, top consumers.
- Meters: search, online/offline filter, offline-first ordering.
- Meter detail: live stats, power / PF / voltage / current charts (1h–7d) with threshold lines, phase balance, energy in window, device health, threshold editing, CSV export via share sheet.
- Alerts: open (triage-sorted) and history views, detail with timeline, optimistic acknowledge / dismiss with rollback.
- Assistant: chat against `/api/ai/query` with suggested prompts and safe Markdown rendering.
- Realtime WebSocket with jittered backoff, heartbeat, background pause and resync after gaps.
- Push notifications: token registry with RLS, `claim_push_token`, `push-alerts` Edge Function, DB trigger template, tap-to-open.
- Offline-first persisted cache, offline/demo/connection status strip.
- Demo mode with a deterministic plant simulator and chaos mode for error testing.
- Supabase email sign-in with chunked SecureStore session storage; demo sign-in.
- Settings: data source, server address with validation and health test, theme, push, haptics, diagnostics.
- Three build variants (dev / preview / production) with distinct bundle ids.
- CI (typecheck, lint, format, tests + coverage, expo-doctor, bundle export), EAS Build/Update and Supabase deploy workflows, Dependabot.
- Docs: HLD, LLD, 8 ADRs, API contract, edge cases, security, testing, test plan, deployment, runbook.
