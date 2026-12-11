/**
 * Notification rules shared by the app (in-app banners, haptics) and the
 * push-alerts Edge Function (remote push). One source of truth, so a user who
 * turns off low power factor alerts stops getting them everywhere.
 *
 * Pure TypeScript with no imports: runs in React Native, Jest and Deno.
 */

export type AlertKind = 'HIGH_POWER' | 'LOW_POWER_FACTOR';
export type Severity = 'critical' | 'warning' | 'info';

/**
 * How far past its threshold an alert is.
 * HIGH_POWER: measured above threshold. LOW_POWER_FACTOR: measured below.
 */
export function severityOf(kind: AlertKind, measured: number, threshold: number): Severity {
  if (threshold <= 0) return 'warning';
  if (kind === 'HIGH_POWER') {
    const over = measured / threshold;
    if (over >= 1.25) return 'critical';
    if (over >= 1.05) return 'warning';
    return 'info';
  }
  const under = (threshold - measured) / threshold;
  if (under >= 0.15) return 'critical';
  if (under >= 0.05) return 'warning';
  return 'info';
}

export interface NotifyPrefs {
  notifyHighPower: boolean;
  notifyLowPowerFactor: boolean;
  criticalOnly: boolean;
  quietHours: { enabled: boolean; start: number; end: number };
}

export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = {
  notifyHighPower: true,
  notifyLowPowerFactor: true,
  criticalOnly: false,
  quietHours: { enabled: false, start: 22, end: 6 },
};

/** True if `hour` (0-23) falls in [start, end), wrapping past midnight. start === end means off. */
export function inQuietHours(hour: number, start: number, end: number): boolean {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/** Hour of day (0-23) for `date` in an IANA time zone; falls back to UTC. */
export function hourIn(date: Date, timeZone?: string | null): number {
  if (!timeZone) return date.getUTCHours();
  try {
    const h = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(date);
    const n = Number.parseInt(h, 10);
    return Number.isFinite(n) ? n % 24 : date.getUTCHours();
  } catch {
    return date.getUTCHours();
  }
}

/**
 * Should this alert interrupt the user?
 * Critical alerts break through quiet hours (like a phone's emergency bypass),
 * but never through a type the user switched off.
 */
export function shouldNotify(
  alert: { kind: AlertKind; measured: number; threshold: number },
  prefs: NotifyPrefs,
  localHour: number,
): boolean {
  if (alert.kind === 'HIGH_POWER' && !prefs.notifyHighPower) return false;
  if (alert.kind === 'LOW_POWER_FACTOR' && !prefs.notifyLowPowerFactor) return false;
  const sev = severityOf(alert.kind, alert.measured, alert.threshold);
  if (prefs.criticalOnly && sev !== 'critical') return false;
  if (
    prefs.quietHours.enabled &&
    sev !== 'critical' &&
    inQuietHours(localHour, prefs.quietHours.start, prefs.quietHours.end)
  ) {
    return false;
  }
  return true;
}

/** Parse untrusted JSON from the token table into prefs, field by field. */
export function parseNotifyPrefs(value: unknown): NotifyPrefs {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const qh = (v.quietHours && typeof v.quietHours === 'object' ? v.quietHours : {}) as Record<string, unknown>;
  const hour = (x: unknown, d: number) =>
    Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 23 ? (x as number) : d;
  const bool = (x: unknown, d: boolean) => (typeof x === 'boolean' ? x : d);
  return {
    notifyHighPower: bool(v.notifyHighPower, true),
    notifyLowPowerFactor: bool(v.notifyLowPowerFactor, true),
    criticalOnly: bool(v.criticalOnly, false),
    quietHours: {
      enabled: bool(qh.enabled, false),
      start: hour(qh.start, 22),
      end: hour(qh.end, 6),
    },
  };
}
