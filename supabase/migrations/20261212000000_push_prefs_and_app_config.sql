-- LEM mobile: per-device notification preferences + remote app config.
-- Idempotent. Apply after 20261211000000_device_push_tokens.sql.

-- 1. Per-device notification preferences -------------------------------------
-- Stored with the token so the push-alerts function can apply the same rules as
-- the app (types, critical only, quiet hours in the device's time zone).
alter table public.device_push_tokens
  add column if not exists notify_prefs jsonb not null default '{}'::jsonb,
  add column if not exists time_zone text;

comment on column public.device_push_tokens.notify_prefs is
  'Shape: {notifyHighPower, notifyLowPowerFactor, criticalOnly, quietHours:{enabled,start,end}}. Parsed defensively by _shared/notify-rules.ts.';

create or replace function public.set_push_preferences(p_token text, p_prefs jsonb, p_time_zone text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.device_push_tokens
     set notify_prefs = coalesce(p_prefs, '{}'::jsonb),
         time_zone    = nullif(left(p_time_zone, 64), ''),
         last_seen_at = now()
   where token = p_token
     and user_id = (select auth.uid());   -- only your own device
$$;

revoke all on function public.set_push_preferences(text, jsonb, text) from public, anon;
grant execute on function public.set_push_preferences(text, jsonb, text) to authenticated;

-- 2. Remote app config (staged rollout controls) -------------------------------
-- One row per platform. Edited from the Supabase dashboard (service role);
-- readable by everyone, including signed-out app installs.
create table if not exists public.app_config (
  platform              text primary key check (platform in ('ios', 'android', 'web')),
  min_supported_version text check (min_supported_version ~ '^\d+\.\d+(\.\d+)?$'),
  latest_version        text check (latest_version ~ '^\d+\.\d+(\.\d+)?$'),
  maintenance_message   text check (char_length(maintenance_message) <= 500),
  store_url             text check (store_url ~ '^https://'),
  updated_at            timestamptz not null default now()
);

comment on table public.app_config is
  'Kill switches for the mobile app: force update below min_supported_version, show maintenance_message to everyone. Leave null for normal operation. The app fails open if this table is unreachable.';

alter table public.app_config enable row level security;

drop policy if exists "app config: public read" on public.app_config;
create policy "app config: public read" on public.app_config
  for select to anon, authenticated using (true);
-- No insert/update/delete policies: only the service role (dashboard) can change it.

insert into public.app_config (platform) values ('ios'), ('android'), ('web')
on conflict (platform) do nothing;
