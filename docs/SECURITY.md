# Security

## Threat model (STRIDE, abridged)

| Asset                   | Threat                                     | Control                                                                                                                                                  |
| ----------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Refresh token on device | Theft from disk or backup (I)              | Stored in iOS Keychain / Android Keystore via SecureStore, never AsyncStorage                                                                            |
| Shared shop-floor phone | Next user reads previous user's data (I)   | Sign-out clears the query cache, the persisted cache and the push token                                                                                  |
| App binary              | Secret extraction (I)                      | No secrets in the bundle: only `EXPO_PUBLIC_*` values that are public by design (API URL, Supabase anon key). Server keys live in EAS / Supabase secrets |
| Push webhook            | Forged calls send fake alerts (S)          | Shared secret in Vault, constant-time compare, `verify_jwt` off by design                                                                                |
| Push payload            | Malicious deep link (T)                    | Payload carries only ids; the app builds routes and never opens URLs from payloads                                                                       |
| Assistant output        | Prompt-injected link or image (T)          | Minimal Markdown renderer: no links, images or HTML                                                                                                      |
| CSV export              | Formula injection when opened in Excel (T) | Cells starting `= + - @` are prefixed with `'`                                                                                                           |
| Token table             | User reads or edits others' devices (E)    | RLS on every operation; hand-over only via `claim_push_token`, which assigns to `auth.uid()` only                                                        |
| Transport               | MITM (I/T)                                 | Production: HTTPS/WSS only (ATS on, Android cleartext off). Dev/preview: LAN HTTP allowed for local backends                                             |
| Server errors           | Infrastructure disclosure (I)              | Raw `detail` never shown to users                                                                                                                        |
| Logs                    | Leaking tokens (I)                         | Logger never logs headers; the Edge Function never logs push tokens                                                                                      |

## Data stored on the device

| Data                                               | Store                      | Cleared on sign-out |
| -------------------------------------------------- | -------------------------- | ------------------- |
| Supabase session                                   | SecureStore                | yes                 |
| Demo flag                                          | SecureStore                | yes                 |
| Query cache (meters, readings, alerts, thresholds) | AsyncStorage, 24 h max age | yes                 |
| Preferences                                        | AsyncStorage               | no (not sensitive)  |
| Assistant conversation                             | memory only                | n/a                 |
| CSV exports                                        | OS cache directory         | OS-managed          |

## Android permissions

Requested: `POST_NOTIFICATIONS` only. Explicitly blocked: `RECORD_AUDIO`,
`SYSTEM_ALERT_WINDOW`.

## Open items

These depend on the backend (see [KNOWN_BACKEND_ISSUES.md](./KNOWN_BACKEND_ISSUES.md)):

- B1: the backend must verify JWTs; until then, data is protected only by URL obscurity.
- B4: the WebSocket needs authentication.
- Certificate pinning is not implemented. Worth considering once the backend has a stable custom domain.

## Reporting

Report vulnerabilities privately to the maintainer, not in public issues.
