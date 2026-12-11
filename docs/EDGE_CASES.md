# Edge cases

Every row is handled in code. "Where" points to the implementation; "Test"
points to an automated test, or to a manual test-plan row (TP-x) in
[TEST_PLAN.md](./TEST_PLAN.md).

## Network and backend

| #   | Case                                          | Behaviour                                                                                          | Where                                                   | Test                                         |
| --- | --------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------- |
| N1  | Device offline at launch                      | Cached data renders; strip says "Offline · showing saved data"; queries pause, resume on reconnect | `query-client.ts` (offlineFirst, NetInfo), `screen.tsx` | TP-3                                         |
| N2  | Backend asleep (Render free tier, ~50 s)      | 20 s timeout → retry ×3 with backoff; copy says "may be waking up"                                 | `http.ts`, `errors.ts`, `shouldRetry`                   | `http.test.ts`, TP-4                         |
| N3  | Backend 500 with raw DB error in `detail`     | Shown as generic "Server error"; raw text only in logs                                             | `userMessage()`                                         | `utils.test.ts`                              |
| N4  | Captive portal returns HTML with 200          | `parse` error, not a crash                                                                         | `http.ts`                                               | `http.test.ts`                               |
| N5  | Backend adds or renames a field               | zod fails at the edge with `parse`; unknown extras ignored                                         | `models.ts`                                             | `models.test.ts`, `live-data-source.test.ts` |
| N6  | Naive timestamps (no timezone)                | Treated as UTC                                                                                     | `IsoDate`                                               | `models.test.ts`                             |
| N7  | 4xx (validation, not found)                   | Not retried; message shown                                                                         | `shouldRetry`, `AppError.retryable`                     | `utils.test.ts`                              |
| N8  | Screen unmounted mid-request                  | Request aborted via React Query signal; not reported as an error                                   | `http.ts`                                               | `http.test.ts`                               |
| N9  | Threshold never configured (404)              | Shown as "No thresholds set", with a Set up button                                                 | `getThreshold` → `null`                                 | `live-data-source.test.ts`                   |
| N10 | User points the app at `localhost` on a phone | Hint explains to use the LAN IP; URL validated                                                     | Settings                                                | TP-12                                        |
| N11 | Plain-HTTP LAN backend                        | Allowed in dev/preview only (ATS local networking, Android cleartext); production is HTTPS-only    | `app.config.ts`                                         | config review                                |

## Realtime

| #   | Case                           | Behaviour                                                                           | Where                      | Test                         |
| --- | ------------------------------ | ----------------------------------------------------------------------------------- | -------------------------- | ---------------------------- |
| R1  | Server restart / deploy        | Reconnect with full-jitter backoff, max 30 s                                        | `websocket-realtime.ts`    | `websocket-realtime.test.ts` |
| R2  | Half-open socket (Wi-Fi ↔ LTE) | Ping every 25 s; no frame within 10 s → reconnect                                   | same                       | same                         |
| R3  | App backgrounded               | Socket closed (`paused`); push takes over                                           | `realtime-provider.tsx`    | TP-6                         |
| R4  | Events missed during a gap     | On reconnect, invalidate latest + alerts                                            | same                       | TP-6                         |
| R5  | Out-of-order frames            | Older frame than cached is ignored                                                  | `applyReading`             | code review                  |
| R6  | Partial `new_reading` frame    | Invalidate instead of writing partial data                                          | `applyReading`             | code review                  |
| R7  | Unknown or malformed message   | Dropped and logged at debug                                                         | `RealtimeMessageSchema`    | `websocket-realtime.test.ts` |
| R8  | Long-running session           | Live points per series capped at 5 000                                              | `MAX_LIVE_POINTS`          | code review                  |
| R9  | Alert storm                    | Toast stack capped at 3, each with a 5 s TTL; push uses `collapseId` per meter+type | `toasts.ts`, `messages.ts` | `push-messages.test.ts`      |

## Data semantics

| #   | Case                                 | Behaviour                                                              | Where                              | Test                             |
| --- | ------------------------------------ | ---------------------------------------------------------------------- | ---------------------------------- | -------------------------------- |
| D1  | Meter never reported                 | "No data yet", not "offline"                                           | `connectivityOf`                   | `rules.test.ts`                  |
| D2  | Meter offline                        | Excluded from live plant load; detail shows last values with a warning | `summarizeFleet`, meter screen     | `rules.test.ts`                  |
| D3  | Device clock ahead of server         | Future timestamps count as online; "just now"                          | `connectivityOf`, `formatRelative` | `rules.test.ts`, `utils.test.ts` |
| D4  | Idle meter (PF 0 or 1 meaningless)   | Excluded from average PF                                               | `summarizeFleet`                   | `rules.test.ts`                  |
| D5  | kWh counter reset (meter swap)       | Negative delta ignored                                                 | `energyInWindowKwh`                | `rules.test.ts`                  |
| D6  | Capacitive load (negative kVAR / PF) | Allowed by schema; PF displayed as magnitude                           | `models.ts`, `formatPf`            | `models.test.ts`                 |
| D7  | Firmware without line powers         | Defaults to 0; Line power section hidden                               | `ReadingSchema`                    | `models.test.ts`                 |
| D8  | 10 000 points requested              | Limit capped per range; chart downsampled to screen width              | `RANGE_LIMIT`, `downsample`        | `rules.test.ts`                  |
| D9  | Flat series                          | Chart adds headroom instead of a line on the border                    | `line-chart.tsx`                   | TP-9                             |
| D10 | Meter id with `/` or spaces          | URL-encoded in paths and routes                                        | `live-data-source.ts`              | `live-data-source.test.ts`       |

## User input

| #   | Case                                       | Behaviour                                                        | Where                     | Test             |
| --- | ------------------------------------------ | ---------------------------------------------------------------- | ------------------------- | ---------------- |
| U1  | Threshold `0`, negative, `> 1` PF, text    | Inline field errors; nothing sent                                | `ThresholdInputSchema`    | `models.test.ts` |
| U2  | Comma decimal (`0,85`)                     | Accepted                                                         | `ThresholdCard`           | TP-10            |
| U3  | Realtime refetch while editing a threshold | Form seeded once when editing starts; never overwritten mid-edit | `startEditing`            | TP-10            |
| U4  | Assistant query > 500 chars                | Counter turns red; Send disabled (matches backend limit)         | `assistant.tsx`           | TP-11            |
| U5  | Double-tap Sign in / Acknowledge           | Buttons disabled while busy                                      | `login.tsx`, alert screen | TP-1             |
| U6  | Acknowledge fails                          | Optimistic change rolled back; toast explains                    | `useAlertAction`          | TP-7             |
| U7  | Dismiss by mistake                         | Confirmation dialog                                              | alert screen              | TP-7             |
| U8  | CSV export with text starting `=`          | Formula-injection neutralised                                    | `toCsv`                   | `utils.test.ts`  |
| U9  | Export with no data                        | Button disabled; error toast if reached                          | `export.ts`               | TP-9             |

## Auth, storage and lifecycle

| #   | Case                                               | Behaviour                                                                  | Where                                      | Test                     |
| --- | -------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------ | ------------------------ |
| A1  | Session > 2 KB                                     | Chunked across Keychain entries                                            | `secure-storage.ts`                        | `secure-storage.test.ts` |
| A2  | App killed mid-write                               | Index written last; partial value reads as signed out                      | same                                       | same                     |
| A3  | Keychain locked (before first unlock after reboot) | Restore fails → signed out, not a blank screen                             | `AuthProvider`                             | code review              |
| A4  | Access token expired while backgrounded            | Auto-refresh stops in background, `getSession()` refreshes on next request | `supabase.ts`                              | TP-2                     |
| A5  | 401 from backend (once auth enforced)              | Sign out cleanly                                                           | `DataSourceProvider.onUnauthorized`        | `http.test.ts`           |
| A6  | Sign out on a shared phone                         | Query cache + persisted cache cleared; push token deleted                  | `_layout.tsx`, `use-push-notifications.ts` | TP-2                     |
| A7  | Another user signs in on the same phone            | Token reassigned via `claim_push_token` (RLS-safe)                         | migration                                  | SQL review               |
| A8  | Corrupted preferences JSON                         | Per-field defaults                                                         | `PreferencesSchema` `.catch()`             | code review              |
| A9  | Cached data from an older app version              | Cache busted by version                                                    | `CACHE_BUSTER`                             | code review              |
| A10 | Demo session with live preference                  | Demo always wins; real backend never called                                | `DataSourceProvider`                       | TP-1                     |

## Push

| #   | Case                                   | Behaviour                                                           | Where                       | Test                              |
| --- | -------------------------------------- | ------------------------------------------------------------------- | --------------------------- | --------------------------------- |
| P1  | Expo Go / simulator / web              | Registration skipped with a reason shown in Settings                | `pushUnsupportedReason`     | TP-8                              |
| P2  | Permission denied                      | Never re-prompted; respected                                        | `registerForPush`           | TP-8                              |
| P3  | Android 13+                            | Channel created before the permission request (otherwise no prompt) | `ensureAndroidChannel`      | TP-8                              |
| P4  | Tap launches the app from killed       | `useLastNotificationResponse` routes after auth                     | `use-push-notifications.ts` | TP-8                              |
| P5  | Payload tampered (URL, path traversal) | Only integer alert ids accepted; route built locally                | `routeFromNotification`     | `push-messages.test.ts`           |
| P6  | Alert no longer in recent list         | "Alert not found" with a way back                                   | alert screen                | TP-7                              |
| P7  | App uninstalled                        | Expo returns DeviceNotRegistered → token deleted                    | Edge Function               | `push-messages.test.ts` (helpers) |
| P8  | Webhook called by an attacker          | Constant-time secret check → 401                                    | Edge Function               | `push-messages.test.ts`           |

## Accessibility and display

| #   | Case                   | Behaviour                                                                           |
| --- | ---------------------- | ----------------------------------------------------------------------------------- |
| X1  | Large Dynamic Type     | Text scales up to 160 %, rows wrap, numbers use tabular figures                     |
| X2  | Screen reader          | All controls have role + label; charts have text summaries; toasts are `alert` role |
| X3  | Dark / light / system  | Token-driven; native header and status bar follow                                   |
| X4  | Small phones / tablets | Flexible rows wrap; login width capped at 520                                       |
| X5  | Colour-blind users     | Status always paired with text ("Offline", "Needs action"), never colour alone      |

## First run, release and accessibility

| #   | Case                                      | Behaviour                                                                                   | Where                       | Test                     |
| --- | ----------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------- | ------------------------ |
| F1  | Boot is very fast                         | Boot screen stays ≥ 700 ms so it never flashes                                              | `_layout.tsx`               | TP-16                    |
| F2  | Boot is slow (keychain locked, big cache) | "Taking longer than usual" after 6 s                                                        | `boot-screen.tsx`           | TP-16                    |
| F3  | Fonts fail to load                        | App continues with system fonts                                                             | `_layout.tsx`               | code review              |
| F4  | Guarded route opened while signed out     | Explicit `redirectTo` (onboarding or login), never the first unguarded screen               | `_layout.tsx`               | TP-16                    |
| F5  | Fresh install vs update                   | Fresh: onboarding, no What's new. Update with notes: What's new once                        | `lastSeenVersion`           | TP-25                    |
| F6  | User declines the OS push dialog          | Primer shown first; declining in-app never triggers the OS dialog, so it can be asked later | `notifications-primer.tsx`  | TP-20                    |
| F7  | Push permission revoked in phone settings | Notifications page detects it on return to the app and offers Open phone settings           | `notification-settings.tsx` | TP-21                    |
| F8  | Quiet hours across midnight / start = end | Wraps correctly; start = end means off                                                      | `_shared/notify-rules.ts`   | `notify-version.test.ts` |
| F9  | Critical alert in quiet hours             | Breaks through (like an emergency bypass); a disabled type never does                       | same                        | same                     |
| F10 | Device in another time zone               | Server applies quiet hours in each device's IANA time zone                                  | `selectRecipients`          | `release.test.ts`        |
| F11 | Corrupt prefs JSON in the token table     | Parsed field by field with safe defaults                                                    | `parseNotifyPrefs`          | `notify-version.test.ts` |
| F12 | `app_config` unreachable                  | Fail open: app works normally                                                               | `update-gate.tsx`           | `release.test.ts`        |
| F13 | Maintenance and min version both set      | Maintenance wins                                                                            | `evaluateGate`              | `release.test.ts`        |
| F14 | Password reset for unknown email          | Same success message (no account enumeration)                                               | `auth-provider.tsx`         | TP-19                    |
| F15 | No mail app / no support address          | Toast explains; Help explains the administrator path                                        | `lib/support.ts`            | `support.test.ts`        |
| F16 | Larger text                               | Rows allow 3-4 lines instead of truncating                                                  | `ListRow`                   | TP-17                    |
| F17 | Copyleft dependency added                 | License generation and CI fail; dual licenses pass on the permissive option                 | `generate-licenses.mjs`     | CI                       |
