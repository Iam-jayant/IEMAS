/**
 * push-alerts: Supabase Edge Function (Deno).
 *
 * Trigger: Database Webhook on `public.alerts` INSERT
 *          -> POST {type, table, record} with header `x-webhook-secret`.
 * Action:  send an Expo push to every registered device; delete tokens Expo
 *          reports as DeviceNotRegistered (app uninstalled).
 *
 * Deployed with verify_jwt = false because the caller is the database, not a
 * user; authenticity is checked with a shared secret instead.
 *
 * Env: PUSH_WEBHOOK_SECRET (set with `supabase secrets set`),
 *      SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (provided by the platform),
 *      EXPO_ACCESS_TOKEN (optional; required if "enhanced push security" is on).
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

import {
  buildMessages,
  chunk,
  parseAlertRecord,
  safeEqual,
  selectRecipients,
  type ExpoMessage,
  type TokenRow,
} from './messages.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

interface Ticket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function sendBatch(messages: ExpoMessage[]): Promise<Ticket[]> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  const token = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (token) headers.Authorization = `Bearer ${token}`;

  // One retry on 429/5xx with a short backoff; the webhook itself has a
  // timeout, so we cannot wait long.
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messages) });
    if (res.ok) {
      const body = (await res.json()) as { data?: Ticket[] };
      return body.data ?? [];
    }
    if (res.status !== 429 && res.status < 500) {
      throw new Error(`Expo push rejected batch: HTTP ${res.status} ${await res.text()}`);
    }
    await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
  }
  throw new Error('Expo push unavailable after retry');
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });

  const expected = Deno.env.get('PUSH_WEBHOOK_SECRET');
  const given = req.headers.get('x-webhook-secret') ?? '';
  if (!expected || !safeEqual(given, expected)) return json(401, { error: 'unauthorized' });

  let payload: { type?: string; table?: string; record?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json(400, { error: 'invalid json' });
  }
  if (payload.type !== 'INSERT' || payload.table !== 'alerts') {
    return json(200, { skipped: 'not an alerts insert' });
  }
  const alert = parseAlertRecord(payload.record);
  if (!alert) return json(400, { error: 'invalid alert record' });
  if (alert.dismissed) return json(200, { skipped: 'already dismissed' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const { data: rows, error } = await db.from('device_push_tokens').select('token, notify_prefs, time_zone');
  if (error) {
    console.error('token query failed', error.message);
    return json(500, { error: 'token query failed' });
  }
  const all = (rows ?? []) as TokenRow[];
  // Each device's own notification settings (types, critical only, quiet hours).
  const tokens = selectRecipients(alert, all);
  if (tokens.length === 0) return json(200, { sent: 0, filtered: all.length });

  const messages = buildMessages(alert, tokens);
  const dead: string[] = [];
  let sent = 0;
  let failed = 0;

  for (const batch of chunk(messages)) {
    try {
      const tickets = await sendBatch(batch);
      tickets.forEach((t, i) => {
        if (t.status === 'ok') sent++;
        else {
          failed++;
          if (t.details?.error === 'DeviceNotRegistered') dead.push(batch[i].to);
          else console.warn('push ticket error', t.message);
        }
      });
    } catch (e) {
      failed += batch.length;
      console.error('batch failed', e instanceof Error ? e.message : e);
    }
  }

  if (dead.length) {
    const { error: delErr } = await db.from('device_push_tokens').delete().in('token', dead);
    if (delErr) console.warn('could not prune dead tokens', delErr.message);
  }

  // Never log tokens: they are credentials for sending to a device.
  console.log(JSON.stringify({ alert_id: alert.id, sent, failed, pruned: dead.length }));
  return json(200, { sent, failed, pruned: dead.length });
});
