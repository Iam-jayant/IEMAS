/**
 * Deterministic plant simulator.
 *
 * A reading is a pure function of (meter, timestamp): the same instant always
 * produces the same numbers. That gives us history for any time range without
 * storing anything, charts that do not jump when you refetch, and stable
 * snapshots in tests.
 *
 * Load model per meter: base load + shift profile (two shifts, lunch dip,
 * quiet nights and Sundays) + slow drift + per-sample noise.
 */
import type { Alert, Meter, Reading, Threshold } from '@/domain/models';

export interface MeterProfile {
  meter: Meter;
  /** Rated kW at full production. */
  ratedKw: number;
  /** Fraction of rated load that runs 24/7 (compressors, ovens on hold). */
  baseFraction: number;
  /** Typical power factor at load. */
  pf: number;
  /** Simulates a meter that stopped reporting `silentForMs` ago. */
  silentForMs?: number;
  threshold: Threshold;
}

const CREATED = '2026-06-02T08:00:00.000Z';

function meter(meter_id: string, name: string, location: string, type: 'RTU' | 'TCP' = 'RTU'): Meter {
  return {
    meter_id,
    name,
    location,
    modbus_config: { type, baudrate: 9600, slave_id: Number(meter_id.slice(-2)) },
    created_at: CREATED,
    updated_at: CREATED,
  };
}

function threshold(meter_id: string, high: number, pf: number): Threshold {
  return { meter_id, high_power_threshold: high, low_power_factor_threshold: pf, updated_at: CREATED };
}

export const PROFILES: MeterProfile[] = [
  {
    meter: meter('PMCC_01', 'PMCC-01 Main Incomer', 'Substation, LT Panel Room'),
    ratedKw: 620,
    baseFraction: 0.22,
    pf: 0.95,
    threshold: threshold('PMCC_01', 560, 0.82),
  },
  {
    meter: meter('PAINT_02', 'Paint Shop Curing Oven', 'Paint Shop, Bay 2'),
    ratedKw: 180,
    baseFraction: 0.45,
    pf: 0.97,
    threshold: threshold('PAINT_02', 170, 0.85),
  },
  {
    meter: meter('WELD_03', 'Robotic Welding Cell', 'Fabrication, Line 1', 'TCP'),
    ratedKw: 140,
    baseFraction: 0.05,
    pf: 0.82, // welding transformers: notoriously poor PF
    threshold: threshold('WELD_03', 130, 0.7),
  },
  {
    meter: meter('CNC_04', 'CNC Machining Line', 'Machine Shop, Bay 4', 'TCP'),
    ratedKw: 95,
    baseFraction: 0.08,
    pf: 0.9,
    threshold: threshold('CNC_04', 90, 0.75),
  },
  {
    meter: meter('COMP_05', 'Compressor House', 'Utilities Block'),
    ratedKw: 110,
    baseFraction: 0.6,
    pf: 0.88,
    threshold: threshold('COMP_05', 105, 0.75),
  },
  {
    meter: meter('ASSY_06', 'Assembly Line 2', 'Assembly Hall'),
    ratedKw: 60,
    baseFraction: 0.1,
    pf: 0.93,
    silentForMs: 47 * 60_000, // offline: exercises the offline UI
    threshold: threshold('ASSY_06', 55, 0.8),
  },
];

/** Simulated meter sampling period. Real ESP32 gateways post every 5-30 s. */
export const SAMPLE_MS = 10_000;

/** Fast integer hash -> [0, 1). Deterministic noise without storing state. */
export function hash01(a: number, b: number): number {
  let h = (a * 374_761_393 + b * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  h ^= h >>> 16;
  return (h >>> 0) / 4_294_967_296;
}

/** 0..1 production intensity for a wall-clock instant (plant local = IST). */
export function shiftIntensity(t: number): number {
  const IST_OFFSET = 5.5 * 3_600_000;
  const local = new Date(t + IST_OFFSET);
  const hour = local.getUTCHours() + local.getUTCMinutes() / 60;
  const day = local.getUTCDay(); // 0 = Sunday
  if (day === 0) return 0.05;
  // Shift A 06:00-14:00, Shift B 14:00-22:00, lunch dips at 12:30 and 18:30.
  if (hour < 6 || hour >= 22) return 0.08;
  let v = 0.9;
  if (Math.abs(hour - 12.75) < 0.4) v = 0.45;
  if (Math.abs(hour - 18.75) < 0.4) v = 0.5;
  if (hour < 6.5 || hour > 21.5) v = 0.5; // ramp up / down
  if (day === 6) v *= 0.6; // Saturday: half shift
  return v;
}

function round(v: number, d = 2) {
  const p = 10 ** d;
  return Math.round(v * p) / p;
}

export function readingAt(profileIndex: number, t: number): Reading {
  const p = PROFILES[profileIndex];
  const bucket = Math.floor(t / SAMPLE_MS);
  const n1 = hash01(profileIndex + 1, bucket);
  const n2 = hash01(profileIndex + 101, bucket);
  const n3 = hash01(profileIndex + 201, bucket);

  const drift = 0.05 * Math.sin(bucket / 97 + profileIndex);
  const intensity = shiftIntensity(t);
  const load = Math.max(0, p.baseFraction + (1 - p.baseFraction) * intensity + drift + (n1 - 0.5) * 0.12);
  // Occasional spikes (motor starts) so HIGH_POWER alerts happen naturally.
  const spike = n2 > 0.985 ? 0.25 : 0;
  const kw = round(p.ratedKw * Math.min(1.35, load + spike), 2);

  const pf = round(Math.min(0.999, Math.max(0.55, p.pf - (1 - Math.min(1, load)) * 0.12 + (n3 - 0.5) * 0.04)), 3);
  const kva = round(kw / pf, 2);
  const kvar = round(Math.sqrt(Math.max(0, kva * kva - kw * kw)), 2);

  const vll = 415 + (n1 - 0.5) * 8;
  const vln = vll / Math.sqrt(3);
  const iAvg = kva > 0 ? (kva * 1000) / (Math.sqrt(3) * vll) : 0;
  const imb = [1 + (n1 - 0.5) * 0.06, 1 + (n2 - 0.5) * 0.06, 1 + (n3 - 0.5) * 0.06];

  // Cumulative energy: integral of a smooth approximation of the load curve.
  const hoursSinceEpoch = t / 3_600_000;
  const energy = round(p.ratedKw * (p.baseFraction + (1 - p.baseFraction) * 0.42) * (hoursSinceEpoch - 490_000), 2);

  const iso = new Date(bucket * SAMPLE_MS).toISOString();
  return {
    id: bucket * 10 + profileIndex,
    meter_id: p.meter.meter_id,
    timestamp: iso,
    created_at: iso,
    current_r: round(iAvg * imb[0]),
    current_y: round(iAvg * imb[1]),
    current_b: round(iAvg * imb[2]),
    current_avg: round(iAvg),
    voltage_ry: round(vll * (1 + (n2 - 0.5) * 0.01)),
    voltage_yb: round(vll * (1 + (n3 - 0.5) * 0.01)),
    voltage_br: round(vll),
    voltage_ll_avg: round(vll),
    voltage_rn: round(vln * (1 + (n2 - 0.5) * 0.01)),
    voltage_yn: round(vln * (1 + (n3 - 0.5) * 0.01)),
    voltage_bn: round(vln),
    voltage_ln_avg: round(vln),
    active_power: kw,
    line1_power: round((kw / 3) * imb[0]),
    line2_power: round((kw / 3) * imb[1]),
    line3_power: round((kw / 3) * imb[2]),
    reactive_power: kvar,
    apparent_power: kva,
    power_factor: pf,
    frequency: round(50 + (n2 - 0.5) * 0.1, 2),
    cumulative_energy: Math.max(0, energy),
    firmware_version: p.meter.modbus_config.type === 'TCP' ? '1.2.0' : '1.1.4',
    uptime_seconds: Math.floor((t % (19 * 86_400_000)) / 1000),
    wifi_rssi: -48 - Math.floor(profileIndex * 6 + n1 * 8),
  };
}

/** Most recent instant this meter has "reported". */
export function lastReportAt(profileIndex: number, now: number): number {
  const silent = PROFILES[profileIndex].silentForMs ?? 0;
  return Math.floor((now - silent) / SAMPLE_MS) * SAMPLE_MS;
}

/** Evenly spaced readings in [from, to], at most `limit` of them, ascending. */
export function readingsBetween(profileIndex: number, from: number, to: number, limit: number): Reading[] {
  const end = Math.min(to, lastReportAt(profileIndex, Date.now()));
  if (end < from) return [];
  const samples = Math.floor((end - from) / SAMPLE_MS) + 1;
  const stride = Math.max(1, Math.ceil(samples / Math.max(1, limit)));
  const out: Reading[] = [];
  for (let t = end; t >= from && out.length < limit; t -= SAMPLE_MS * stride) {
    out.push(readingAt(profileIndex, t));
  }
  return out.reverse();
}

/** Seed alert history so the Alerts tab is never empty in a demo. */
export function seedAlerts(now: number): Alert[] {
  const mk = (
    id: number,
    meterIdx: number,
    type: Alert['alert_type'],
    measured: number,
    minsAgo: number,
    state: 'active' | 'ack' | 'dismissed',
  ): Alert => {
    const p = PROFILES[meterIdx];
    const ts = new Date(now - minsAgo * 60_000).toISOString();
    const thresholdValue =
      type === 'HIGH_POWER' ? p.threshold.high_power_threshold : p.threshold.low_power_factor_threshold;
    return {
      id,
      meter_id: p.meter.meter_id,
      alert_type: type,
      measured_value: measured,
      threshold_value: thresholdValue,
      timestamp: ts,
      created_at: ts,
      acknowledged: state !== 'active',
      acknowledged_at: state !== 'active' ? ts : null,
      acknowledged_by: state !== 'active' ? 'demo-operator' : null,
      dismissed: state === 'dismissed',
      dismissed_at: state === 'dismissed' ? ts : null,
      dismissed_by: state === 'dismissed' ? 'demo-operator' : null,
    };
  };
  return [
    mk(1009, 2, 'LOW_POWER_FACTOR', 0.64, 6, 'active'),
    mk(1008, 0, 'HIGH_POWER', 612.4, 18, 'active'),
    mk(1007, 4, 'LOW_POWER_FACTOR', 0.69, 52, 'ack'),
    mk(1006, 1, 'HIGH_POWER', 176.2, 95, 'active'),
    mk(1005, 3, 'HIGH_POWER', 104.8, 180, 'ack'),
    mk(1004, 2, 'LOW_POWER_FACTOR', 0.66, 340, 'dismissed'),
    mk(1003, 0, 'HIGH_POWER', 571.0, 1440, 'dismissed'),
    mk(1002, 5, 'LOW_POWER_FACTOR', 0.72, 2900, 'dismissed'),
  ];
}
