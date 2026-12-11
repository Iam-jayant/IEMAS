# Public release checklist

For the first store release and every release after it. Items marked
**blocker** must be done before submitting to the App Store or Google Play.

## 1. Before the first public release (one time)

| #   | Item                                                                                                                                                          | Owner   | Status |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------ |
| R1  | **Blocker.** Legal review of `src/content/legal.ts` (privacy policy, terms); replace every `[OPERATOR]`                                                       | Legal   | Open   |
| R2  | **Blocker.** Backend enforces JWT auth (known issue B1) and the WebSocket is authenticated (B4)                                                               | Backend | Open   |
| R3  | **Blocker.** Production database reachable (B2) and `/api/health/` healthy                                                                                    | Backend | Open   |
| R4  | **Blocker.** `EXPO_PUBLIC_SUPPORT_EMAIL` set for production; inbox monitored                                                                                  | Ops     | Open   |
| R5  | **Blocker.** Account deletion process documented for support (request arrives by email from Settings > Account)                                               | Ops     | Open   |
| R6  | Apple App Privacy details filled to match `docs/SECURITY.md` (data linked to user: email, user ID, device ID/push token; no tracking)                         | Product | Open   |
| R7  | Google Play Data safety form filled the same way; encryption in transit: yes; deletion request: yes                                                           | Product | Open   |
| R8  | Store listing: screenshots (6.7" and 6.1" iPhone, 12.9" iPad if `supportsTablet`, phone + 7" Android), description, keywords, support URL, privacy policy URL | Product | Open   |
| R9  | `app_config` rows exist for `ios` and `android` with `store_url` set                                                                                          | Ops     | Open   |
| R10 | Crash reporting vendor wired through `setReporter` (ADR 0006)                                                                                                 | Eng     | Open   |
| R11 | App Review demo access: reviewers use **Explore the demo plant** (no credentials needed); mention it in review notes                                          | Product | Ready  |
| R12 | Push: APNs key and FCM credentials uploaded to EAS; Edge Function and webhook deployed (DEPLOYMENT.md)                                                        | Eng     | Open   |
| R13 | Accessibility audit on device: VoiceOver + TalkBack pass on TP-13, TP-17                                                                                      | QA      | Open   |

## 2. Every release

1. CHANGELOG updated; if users will notice the change, add `RELEASE_NOTES[version]` in `src/content/release-notes.ts`.
2. `npm run verify` green; CI green (includes license check).
3. Native change? Bump `version` (runtime policy `appVersion`).
4. Preview build → run [TEST_PLAN.md](./TEST_PLAN.md) on one iOS and one Android device.
5. Tag `vX.Y.Z` → production build + submit (EAS).
6. **Staged rollout** (see DEPLOYMENT.md → Staged rollout):
   - Android: 5% → 20% → 50% → 100% over at least 4 days.
   - iOS: phased release over 7 days.
   - Watch crash-free sessions (target ≥ 99.5%) and support inbox at each step. Halt on regression.
7. After the new version reaches 100% and is stable for 7 days, consider raising `min_supported_version` only if the backend needs it. Never raise it without a working store version available.

## 3. Kill switches (no release needed)

| Need                                    | Action                                                                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Backend incident or migration           | `update app_config set maintenance_message = '…' where platform in ('ios','android');` Clear it with `null` afterwards |
| A version is broken against the backend | Raise `min_supported_version` (only once a fixed version is live in the store)                                         |
| A JS bug in production                  | `eas update:rollback --channel production` or ship a fix with EAS Update                                               |
| Push storm                              | `drop trigger alerts_push_webhook on public.alerts;`                                                                   |
