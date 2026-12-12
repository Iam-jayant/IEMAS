/**
 * Time-bucketed load history and what a plant wants to know from it: when each
 * machine ran, idled or stood still, and where the energy went. Pure functions.
 */
import type { Reading } from './models';

export interface HistoryPoint {
  meterId: string;
  /** Bucket start, epoch ms. */
  t: number;
  /** Average and peak active power inside the bucket. */
  kw: number;
  kwMax: number;
  pf: number;
  voltage: number;
  current: number;
}

export function bucketReadings(readings: Reading[], bucketMs: number): HistoryPoint[] {
  const buckets = new Map<string, HistoryPoint & { n: number }>();
  for (const r of readings) {
    const t = Math.floor(new Date(r.timestamp).getTime() / bucketMs) * bucketMs;
    const key = `${r.meter_id}|${t}`;
    let b = buckets.get(key);
    if (!b) {
      b = { meterId: r.meter_id, t, kw: 0, kwMax: 0, pf: 0, voltage: 0, current: 0, n: 0 };
      buckets.set(key, b);
    }
    b.n += 1;
    b.kw += r.active_power;
    b.kwMax = Math.max(b.kwMax, r.active_power);
    b.pf += Math.abs(r.power_factor);
    b.voltage += r.voltage_ll_avg;
    b.current += r.current_avg;
  }
  return [...buckets.values()]
    .map(({ n, ...b }) => ({ ...b, kw: b.kw / n, pf: b.pf / n, voltage: b.voltage / n, current: b.current / n }))
    .sort((a, b) => a.t - b.t);
}

export type MachineState = 'running' | 'idle' | 'off';

/** `reference` is the meter's high-power limit: the best known size of the machine. */
export function stateOf(kw: number, reference: number): MachineState {
  if (kw <= Math.max(0.3, reference * 0.05)) return 'off';
  return kw < reference * 0.4 ? 'idle' : 'running';
}

/** Without a configured limit, size the machine from its own peak. */
export function referenceKw(points: HistoryPoint[], limit?: number | null): number {
  if (limit && limit > 0) return limit;
  return points.reduce((m, p) => Math.max(m, p.kwMax), 0) * 1.15;
}

export function energyKwh(points: Pick<HistoryPoint, 'kw' | 't'>[], bucketMs: number, now = Date.now()): number {
  // The newest bucket is still filling: only count the part that has happened.
  return points.reduce((sum, p) => sum + p.kw * (Math.max(0, Math.min(bucketMs, now - p.t)) / 3_600_000), 0);
}

export function stateTotals(points: HistoryPoint[], reference: number, bucketMs: number, now = Date.now()) {
  const hours = { running: 0, idle: 0, off: 0 };
  const kwh = { running: 0, idle: 0, off: 0 };
  for (const p of points) {
    const h = Math.max(0, Math.min(bucketMs, now - p.t)) / 3_600_000;
    const s = stateOf(p.kw, reference);
    hours[s] += h;
    kwh[s] += p.kw * h;
  }
  return { hours, kwh };
}

/** Plant load per bucket: the sum of every meter's average. */
export function plantLoad(points: HistoryPoint[]): { t: number; v: number }[] {
  const total = new Map<number, number>();
  for (const p of points) total.set(p.t, (total.get(p.t) ?? 0) + p.kw);
  return [...total.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }));
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export function startOfDay(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** The plant's three shifts, as hours from local midnight. C wraps past midnight. */
export const SHIFTS = [
  {
    name: 'A',
    spans: [[6, 14]],
  },
  {
    name: 'B',
    spans: [[14, 22]],
  },
  {
    name: 'C',
    spans: [
      [0, 6],
      [22, 24],
    ],
  },
] as const;

export function shiftEnergy(load: { t: number; v: number }[], bucketMs: number, dayStart: number, now = Date.now()) {
  return SHIFTS.map(({ name, spans }) => {
    const inShift = load.filter((p) => {
      const h = (p.t - dayStart) / HOUR;
      return spans.some(([from, to]) => h >= from && h < to);
    });
    return {
      name,
      kwh: energyKwh(
        inShift.map((p) => ({ t: p.t, kw: p.v })),
        bucketMs,
        now,
      ),
      started: spans.some(([from]) => now >= dayStart + from * HOUR),
    };
  });
}
