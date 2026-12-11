-- Database webhook: alerts INSERT -> push-alerts Edge Function.
--
-- NOT a migration: it embeds the project URL and reads the webhook secret from
-- Supabase Vault. Run once per environment after:
--   1. supabase secrets set PUSH_WEBHOOK_SECRET=<random 32+ chars>
--   2. select vault.create_secret('<same value>', 'push_webhook_secret');
--   3. replace <PROJECT_REF> below.
--
-- Equivalent to Dashboard > Database > Webhooks > "Create a new hook".
-- pg_net makes the HTTP call asynchronously, so a slow Expo API never slows
-- down the backend's INSERT into alerts.

create extension if not exists pg_net;

create or replace function public.notify_push_alerts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret text;
begin
  select decrypted_secret into secret
  from vault.decrypted_secrets
  where name = 'push_webhook_secret'
  limit 1;

  if secret is null then
    raise warning 'push_webhook_secret missing from vault; skipping push';
    return new;
  end if;

  perform net.http_post(
    url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/push-alerts',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', secret),
    body    := jsonb_build_object('type', 'INSERT', 'table', 'alerts', 'record', to_jsonb(new)),
    timeout_milliseconds := 5000
  );
  return new;
end;
$$;

drop trigger if exists alerts_push_webhook on public.alerts;
create trigger alerts_push_webhook
  after insert on public.alerts
  for each row execute function public.notify_push_alerts();
