-- 007: Close the Supabase Data API on plant tables.
--
-- Migration 002 created policies with USING (true) for every operation and no
-- role restriction. Supabase exposes public tables through its Data API to
-- anyone holding the anon key, and that key ships inside the web app, so
-- anyone could read, insert, update or delete readings, alerts, meters and
-- thresholds directly, bypassing backend authentication, gateway keys and
-- alert evaluation.
--
-- All legitimate access goes through the FastAPI backend, which connects as the
-- database owner and is not subject to RLS. Clients use Supabase only for Auth.
-- So: RLS stays on, every permissive policy goes, and anon/authenticated lose
-- table privileges. Idempotent.

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['meters', 'meter_readings', 'thresholds', 'alerts'] loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

revoke all on public.gateway_keys from anon, authenticated;
revoke all on public.latest_meter_readings from anon, authenticated;
revoke all on public.active_alerts from anon, authenticated;
