# Deployment and release

## Moving parts

| Deployable                           | Tool                   | Trigger                                                    | Rollback                                                                      |
| ------------------------------------ | ---------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Native binaries (iOS/Android)        | EAS Build → EAS Submit | tag `vX.Y.Z` or manual workflow                            | Halt the staged rollout in Play Console; for iOS, expedite the previous build |
| JS bundle (OTA)                      | EAS Update             | merge to `main` → `preview`; manual promote → `production` | `eas update:rollback` or republish the previous update group                  |
| Push pipeline (migration + function) | Supabase CLI           | changes under `supabase/**` on `main` (manual approval)    | Re-deploy the previous function version; migrations are additive              |
| Backend                              | Render (IEMAS repo)    | not owned here                                             | —                                                                             |

## One-time setup

```bash
# 1. Expo / EAS
npm i -g eas-cli          # or: npx eas-cli@latest <cmd>
eas login
eas init                  # creates the EAS project; copy its id
#   put EAS_PROJECT_ID / EAS_OWNER in .env.local and in GitHub repo variables
eas update:configure

# 2. Credentials (EAS manages signing)
eas credentials           # iOS: Apple Developer account; Android: generates keystore

# 3. EAS environment variables (per environment, not committed)
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_URL --value https://<ref>.supabase.co --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon key> --visibility plaintext

# 4. GitHub
#   secrets:   EXPO_TOKEN, SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD
#   variables: EAS_ENABLED=true, EAS_PROJECT_ID, SUPABASE_PROJECT_REF
#   branch protection on main: require the "CI / verify" check, 1 review
#   environment "production": required reviewer (gates supabase.yml)
```

## Push pipeline (Supabase)

```bash
supabase link --project-ref <ref>
supabase db push                                    # device_push_tokens + RLS + claim_push_token
supabase secrets set PUSH_WEBHOOK_SECRET=$(openssl rand -hex 32)
supabase functions deploy push-alerts --no-verify-jwt
# in the SQL editor:
#   select vault.create_secret('<same secret>', 'push_webhook_secret');
#   run supabase/sql/alerts_push_webhook.sql with <PROJECT_REF> replaced
```

Smoke test: insert an alert row, then check `supabase functions logs push-alerts`
for `{"alert_id":…,"sent":N}`.

## Versioning

- `version` in `app.config.ts` is the user-visible version **and** the runtime
  version (`policy: appVersion`).
- **JS-only change** → keep `version`, ship with EAS Update.
- **Native change** (new native module, plugin, permission, SDK upgrade) →
  bump `version` (minor at least), new store build. OTA updates never reach
  binaries with a different runtime version, so an incompatible JS bundle
  cannot crash old installs.
- Build numbers auto-increment remotely (`appVersionSource: remote`).

## Release checklist

1. `main` is green; CHANGELOG "Unreleased" moved under the new version.
2. Bump `version` if native code changed.
3. Preview build to internal testers; run [TEST_PLAN.md](./TEST_PLAN.md) on one iOS and one Android device.
4. Tag `vX.Y.Z` → `eas-build.yml` builds production and submits to TestFlight + Play internal.
5. Promote in the stores: Play staged rollout 10 % → 50 % → 100 % over 3 days, watching crash rate.
6. After store release, OTA fixes go to channel `production` with `eas update --channel production`.

## Staged rollout

Rolling out to a large user base happens in three independent layers:

1. **Store rollout.** Google Play staged rollout 5% → 20% → 50% → 100% (at least a day per step); App Store phased release (7 days). Halt in the console on a crash-rate regression.
2. **OTA channel.** JS fixes go to `production` with EAS Update. Users pick them up on the next cold start. Roll back with `eas update:rollback`.
3. **Remote kill switches** in the Supabase `app_config` table, per platform, without a release:
   - `maintenance_message`: every install shows a maintenance screen (with Try again) until cleared.
   - `min_supported_version`: installs below it show "Update required" with `store_url`. Raise it only after the fixed version is live in both stores.
   - `latest_version`: shows a soft "Update available" row in Settings and About.

The app fails open if `app_config` cannot be read. A config outage never locks users out.

Full sign-off list: [RELEASE_CHECKLIST.md](./RELEASE_CHECKLIST.md).

## Rollback

| Situation                     | Action                                                                                                           |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Bad OTA update                | `eas update:rollback --channel production` (or republish the last good group). Clients pick it up on next launch |
| Bad native build, Android     | Halt the staged rollout; publish a fixed build                                                                   |
| Bad native build, iOS         | Remove from sale or expedite a fixed build; OTA a JS fix if the bug is in JS                                     |
| Bad Edge Function             | `supabase functions deploy push-alerts` from the previous commit                                                 |
| Push storm / wrong recipients | Drop the trigger: `drop trigger alerts_push_webhook on public.alerts;`                                           |

## Environments and config

| Variable                                 | development   | preview  | production                   | Secret?                 |
| ---------------------------------------- | ------------- | -------- | ---------------------------- | ----------------------- |
| `APP_ENV`                                | development   | preview  | production                   | no                      |
| `EXPO_PUBLIC_DATA_SOURCE`                | demo          | demo     | live                         | no                      |
| `EXPO_PUBLIC_API_URL`                    | Render or LAN | Render   | Render (custom domain later) | no                      |
| `EXPO_PUBLIC_SUPABASE_URL` / `_ANON_KEY` | optional      | set      | set                          | no (public by design)   |
| `EAS_PROJECT_ID`                         | set           | set      | set                          | no                      |
| `EXPO_TOKEN`                             | —             | CI       | CI                           | **yes** (GitHub secret) |
| `PUSH_WEBHOOK_SECRET`                    | —             | Supabase | Supabase                     | **yes**                 |
