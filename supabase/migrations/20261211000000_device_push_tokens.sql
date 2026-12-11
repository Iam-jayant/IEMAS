-- LEM mobile: device push tokens + alert fan-out trigger.
--
-- Apply to the Supabase project that holds the IEMAS `alerts` table.
-- Idempotent: safe to run twice.

-- 1. Tokens --------------------------------------------------------------
create table if not exists public.device_push_tokens (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  token         text not null unique
                check (token ~ '^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]+\]$'),
  platform      text not null check (platform in ('ios', 'android')),
  app_version   text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);

comment on table public.device_push_tokens is
  'Expo push tokens per signed-in device. Written by the LEM app (RLS: own rows), read by the push-alerts Edge Function (service role).';

create index if not exists device_push_tokens_user_idx on public.device_push_tokens (user_id);

-- 2. Row Level Security -----------------------------------------------------
-- The app writes with the user's JWT; a user can only see and change their own
-- devices. The Edge Function uses the service role and bypasses RLS.
alter table public.device_push_tokens enable row level security;

drop policy if exists "own tokens: select" on public.device_push_tokens;
create policy "own tokens: select" on public.device_push_tokens
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "own tokens: insert" on public.device_push_tokens;
create policy "own tokens: insert" on public.device_push_tokens
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "own tokens: update" on public.device_push_tokens;
create policy "own tokens: update" on public.device_push_tokens
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "own tokens: delete" on public.device_push_tokens;
create policy "own tokens: delete" on public.device_push_tokens
  for delete to authenticated using ((select auth.uid()) = user_id);

-- A token moves to a new user when someone else signs in on the same phone.
-- The upsert (on conflict token) then needs to update a row owned by the
-- previous user, which RLS forbids. This SECURITY DEFINER function performs
-- the hand-over safely: it only ever assigns the token to the caller.
create or replace function public.claim_push_token(p_token text, p_platform text, p_app_version text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.device_push_tokens (user_id, token, platform, app_version, last_seen_at)
  values ((select auth.uid()), p_token, p_platform, p_app_version, now())
  on conflict (token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        app_version = excluded.app_version,
        last_seen_at = now();
$$;

revoke all on function public.claim_push_token(text, text, text) from public, anon;
grant execute on function public.claim_push_token(text, text, text) to authenticated;

-- 3. Housekeeping ----------------------------------------------------------
-- Tokens not seen for 60 days belong to uninstalled apps. Expo also reports
-- them as DeviceNotRegistered, which the Edge Function deletes eagerly.
-- Schedule with pg_cron if enabled:
--   select cron.schedule('prune-push-tokens', '0 3 * * *',
--     $$delete from public.device_push_tokens where last_seen_at < now() - interval '60 days'$$);
