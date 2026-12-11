/**
 * Pure business rules. No React, no I/O — trivially unit-testable.
 */
import { severityOf, type Severity as SharedSeverity } from '@shared/notify-rules';

import type { Alert, Reading, TimeRange } from './models';
import { TIME_RANGE_MS } from './models';

/** Same rule as the backend's `/meters/{id}/status`: silent for 5 min => offline. */
export const OFFLINE_AFTER_MS = 5 * 60_000;

export type MeterConnectivity = 'online' | 'offline' | 'never-reported';

export function connectivityOf(lastReadingIso: string | null | undefined, now: number = Date.now()): MeterConnectivity {
  if (!lastReadingIso) return 'never-reported';
  const age = now - new Date(lastReadingIso).getTime();
  // A reading from the "future" means the device clock is ahead; treat as fresh
  // rather than hiding a meter that is clearly sending data.
  return age <= OFFLINE_AFTER_MS ? 'online' : 'offline';
}

export type Severity = SharedSeverity;

/**
 * How far past its threshold an alert is. Delegates to the rule shared with
 * the push Edge Function so phone banners and push agree.
 */
export function alertSeverity(alert: Pick<Alert, 'alert_type' | 'measured_value' | 'threshold_value'>): Severity {
  return severityOf(alert.alert_type, alert.measured_value, alert.threshold_value);
}

export type AlertState = 'active' | 'acknowledged' | 'dismissed';

export function alertState(alert: Pick<Alert, 'acknowledged' | 'dismissed'>): AlertState {
  if (alert.dismissed) return 'dismissed';
  if (alert.acknowledged) return 'acknowledged';
  return 'active';
}

/** Active = needs a human. Acknowledged alerts are still open but owned. */
export function isOpen(alert: Pick<Alert, 'dismissed'>): boolean {
  return !alert.dismissed;
}

export function alertTitle(type: Alert['alert_type']): string {
  return type === 'HIGH_POWER' ? 'High power draw' : 'Low power factor';
}

export interface FleetSummary {
  totalActivePowerKw: number;
  averagePowerFactor: number | null;
  onlineCount: number;
  offlineCount: number;
  meterCount: number;
}

/**
 * Fleet totals from the latest reading of each meter. Offline meters are
 * excluded from live power so a stale reading from yesterday cannot inflate
 * "power right now".
 */
export function summarizeFleet(meterIds: string[], latest: Reading[], now: number = Date.now()): FleetSummary {
  const byMeter = new Map(latest.map((r) => [r.meter_id, r]));
  let power = 0;
  let pfSum = 0;
  let pfCount = 0;
  let online = 0;
  for (const id of meterIds) {
    const r = byMeter.get(id);
    if (r && connectivityOf(r.timestamp, now) === 'online') {
      online += 1;
      power += r.active_power;
      // A meter drawing no load reports PF 0 or 1 meaninglessly; skip it.
      if (r.active_power > 0.05) {
        pfSum += Math.abs(r.power_factor);
        pfCount += 1;
      }
    }
  }
  return {
    totalActivePowerKw: power,
    averagePowerFactor: pfCount ? pfSum / pfCount : null,
    onlineCount: online,
    offlineCount: meterIds.length - online,
    meterCount: meterIds.length,
  };
}

/** Phase imbalance (%) per NEMA: max deviation from mean / mean. */
export function phaseImbalancePct(a: number, b: number, c: number): number {
  const mean = (a + b + c) / 3;
  if (mean <= 0) return 0;
  const maxDev = Math.max(Math.abs(a - mean), Math.abs(b - mean), Math.abs(c - mean));
  return (maxDev / mean) * 100;
}

export function rangeStart(range: TimeRange, now: number = Date.now()): Date {
  return new Date(now - TIME_RANGE_MS[range]);
}

/**
 * Downsample a series to at most `maxPoints` by bucket-averaging. Charts on a
 * phone are ~350px wide; drawing 10,000 points wastes CPU and battery.
 */
export function downsample<T extends { t: number; v: number }>(
  points: T[],
  maxPoints: number,
): { t: number; v: number }[] {
  if (points.length <= maxPoints || maxPoints < 2) return points.map(({ t, v }) => ({ t, v }));
  const size = points.length / maxPoints;
  const out: { t: number; v: number }[] = [];
  for (let i = 0; i < maxPoints; i++) {
    const start = Math.floor(i * size);
    const end = Math.max(start + 1, Math.floor((i + 1) * size));
    let ts = 0;
    let vs = 0;
    for (let j = start; j < end; j++) {
      ts += points[j].t;
      vs += points[j].v;
    }
    const n = end - start;
    out.push({ t: ts / n, v: vs / n });
  }
  return out;
}

/** Energy consumed in the window, from the cumulative kWh counter. */
export function energyInWindowKwh(readingsAsc: Pick<Reading, 'cumulative_energy'>[]): number {
  if (readingsAsc.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < readingsAsc.length; i++) {
    const delta = readingsAsc[i].cumulative_energy - readingsAsc[i - 1].cumulative_energy;
    // Counter resets (meter replaced / firmware reflash) show up as a negative
    // jump. Ignore that step instead of reporting negative consumption.
    if (delta > 0) total += delta;
  }
  return total;
}

/**
 * Plant-wide load trace: average each meter within a time bucket, then sum the
 * meters. Averaging first stops a meter that samples every 5 s from counting
 * more than one that samples every 30 s. A meter with no samples in a bucket
 * contributes nothing (it was not drawing measured load).
 */
export function sumSeries(series: { t: number; v: number }[][], bucketMs: number): { t: number; v: number }[] {
  if (bucketMs <= 0) return [];
  const total = new Map<number, number>();
  for (const s of series) {
    const perBucket = new Map<number, { sum: number; n: number }>();
    for (const p of s) {
      const b = Math.floor(p.t / bucketMs) * bucketMs;
      const acc = perBucket.get(b) ?? { sum: 0, n: 0 };
      acc.sum += p.v;
      acc.n += 1;
      perBucket.set(b, acc);
    }
    for (const [b, { sum, n }] of perBucket) total.set(b, (total.get(b) ?? 0) + sum / n);
  }
  return [...total.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }));
}
