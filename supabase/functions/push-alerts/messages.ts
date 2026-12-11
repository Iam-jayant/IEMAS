/**
 * Pure helpers for the push-alerts function (no Deno or network APIs), so
 * they can be unit-tested from the app's Jest suite as well.
 */
import { hourIn, parseNotifyPrefs, shouldNotify } from '../_shared/notify-rules.ts';

export interface AlertRecord {
  id: number;
  meter_id: string;
  alert_type: 'HIGH_POWER' | 'LOW_POWER_FACTOR';
  measured_value: number;
  threshold_value: number;
  dismissed?: boolean | null;
}

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data: { alert_id: number; meter_id: string };
  sound: 'default';
  priority: 'high';
  channelId: 'alerts';
  /** Collapses repeated alerts for the same meter/type on Android. */
  collapseId?: string;
  /** iOS: group in Notification Center by meter. */
  threadId?: string;
  ttl: number;
}

export function parseAlertRecord(value: unknown): AlertRecord | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  const id = Number(r.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  if (typeof r.meter_id !== 'string' || !r.meter_id) return null;
  if (r.alert_type !== 'HIGH_POWER' && r.alert_type !== 'LOW_POWER_FACTOR') return null;
  const measured = Number(r.measured_value);
  const threshold = Number(r.threshold_value);
  if (!Number.isFinite(measured) || !Number.isFinite(threshold)) return null;
  return {
    id,
    meter_id: r.meter_id,
    alert_type: r.alert_type,
    measured_value: measured,
    threshold_value: threshold,
    dismissed: r.dismissed === true,
  };
}

export function alertCopy(a: AlertRecord): { title: string; body: string } {
  if (a.alert_type === 'HIGH_POWER') {
    return {
      title: `High power · ${a.meter_id}`,
      body: `${a.measured_value.toFixed(1)} kW, limit ${a.threshold_value.toFixed(1)} kW`,
    };
  }
  return {
    title: `Low power factor · ${a.meter_id}`,
    body: `PF ${a.measured_value.toFixed(2)}, minimum ${a.threshold_value.toFixed(2)}`,
  };
}

export function buildMessages(alert: AlertRecord, tokens: string[]): ExpoMessage[] {
  const { title, body } = alertCopy(alert);
  return [...new Set(tokens)].map((to) => ({
    to,
    title,
    body,
    data: { alert_id: alert.id, meter_id: alert.meter_id },
    sound: 'default',
    priority: 'high',
    channelId: 'alerts',
    collapseId: `${alert.meter_id}:${alert.alert_type}`,
    threadId: alert.meter_id,
    // An alert older than an hour is no longer actionable as a push.
    ttl: 3600,
  }));
}

/** Expo accepts at most 100 messages per request. */
export function chunk<T>(items: T[], size = 100): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Constant-time string compare for the webhook secret (no timing oracle). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface TokenRow {
  token: string;
  notify_prefs?: unknown;
  time_zone?: string | null;
}

/**
 * Tokens that should receive this alert, applying each device's own rules
 * (types, critical only, quiet hours in that device's time zone).
 */
export function selectRecipients(alert: AlertRecord, rows: TokenRow[], now: Date = new Date()): string[] {
  return rows
    .filter((r) =>
      shouldNotify(
        { kind: alert.alert_type, measured: alert.measured_value, threshold: alert.threshold_value },
        parseNotifyPrefs(r.notify_prefs),
        hourIn(now, r.time_zone),
      ),
    )
    .map((r) => r.token);
}
