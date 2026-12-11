import type { Reading } from '../models';
import {
  OFFLINE_AFTER_MS,
  alertSeverity,
  alertState,
  connectivityOf,
  downsample,
  energyInWindowKwh,
  phaseImbalancePct,
  summarizeFleet,
  sumSeries,
} from '../rules';

const NOW = Date.parse('2026-12-11T10:00:00Z');
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();

describe('connectivityOf', () => {
  it('is online within the 5 minute window, inclusive', () => {
    expect(connectivityOf(iso(0), NOW)).toBe('online');
    expect(connectivityOf(iso(OFFLINE_AFTER_MS), NOW)).toBe('online');
  });
  it('is offline after the window', () => {
    expect(connectivityOf(iso(OFFLINE_AFTER_MS + 1), NOW)).toBe('offline');
  });
  it('treats a future timestamp (device clock ahead) as online', () => {
    expect(connectivityOf(iso(-60_000), NOW)).toBe('online');
  });
  it('distinguishes a meter that never reported', () => {
    expect(connectivityOf(null, NOW)).toBe('never-reported');
    expect(connectivityOf(undefined, NOW)).toBe('never-reported');
  });
});

describe('alertSeverity', () => {
  it('grades HIGH_POWER by how far over the limit', () => {
    expect(alertSeverity({ alert_type: 'HIGH_POWER', measured_value: 101, threshold_value: 100 })).toBe('info');
    expect(alertSeverity({ alert_type: 'HIGH_POWER', measured_value: 110, threshold_value: 100 })).toBe('warning');
    expect(alertSeverity({ alert_type: 'HIGH_POWER', measured_value: 130, threshold_value: 100 })).toBe('critical');
  });
  it('grades LOW_POWER_FACTOR by how far under the limit', () => {
    expect(alertSeverity({ alert_type: 'LOW_POWER_FACTOR', measured_value: 0.89, threshold_value: 0.9 })).toBe('info');
    expect(alertSeverity({ alert_type: 'LOW_POWER_FACTOR', measured_value: 0.84, threshold_value: 0.9 })).toBe(
      'warning',
    );
    expect(alertSeverity({ alert_type: 'LOW_POWER_FACTOR', measured_value: 0.7, threshold_value: 0.9 })).toBe(
      'critical',
    );
  });
  it('does not divide by zero on a bad threshold', () => {
    expect(alertSeverity({ alert_type: 'HIGH_POWER', measured_value: 5, threshold_value: 0 })).toBe('warning');
  });
});

describe('alertState', () => {
  it('dismissed wins over acknowledged', () => {
    expect(alertState({ acknowledged: true, dismissed: true })).toBe('dismissed');
    expect(alertState({ acknowledged: true, dismissed: false })).toBe('acknowledged');
    expect(alertState({ acknowledged: false, dismissed: false })).toBe('active');
  });
});

describe('summarizeFleet', () => {
  const r = (meter_id: string, msAgo: number, active_power: number, power_factor = 0.9) =>
    ({ meter_id, timestamp: iso(msAgo), active_power, power_factor }) as Reading;

  it('excludes offline meters from live power', () => {
    const s = summarizeFleet(['A', 'B', 'C'], [r('A', 0, 100), r('B', 10 * 60_000, 999)], NOW);
    expect(s.totalActivePowerKw).toBe(100);
    expect(s.onlineCount).toBe(1);
    expect(s.offlineCount).toBe(2); // B stale, C never reported
  });
  it('ignores idle meters when averaging power factor', () => {
    const s = summarizeFleet(['A', 'B'], [r('A', 0, 50, 0.8), r('B', 0, 0, 1)], NOW);
    expect(s.averagePowerFactor).toBeCloseTo(0.8);
  });
  it('returns null PF when nothing is drawing load', () => {
    expect(summarizeFleet(['A'], [r('A', 0, 0)], NOW).averagePowerFactor).toBeNull();
  });
  it('handles an empty plant', () => {
    expect(summarizeFleet([], [], NOW)).toMatchObject({ meterCount: 0, totalActivePowerKw: 0 });
  });
});

describe('energyInWindowKwh', () => {
  it('sums positive counter deltas', () => {
    expect(energyInWindowKwh([{ cumulative_energy: 10 }, { cumulative_energy: 12 }, { cumulative_energy: 15 }])).toBe(
      5,
    );
  });
  it('ignores a counter reset instead of going negative', () => {
    expect(energyInWindowKwh([{ cumulative_energy: 1000 }, { cumulative_energy: 2 }, { cumulative_energy: 5 }])).toBe(
      3,
    );
  });
  it('is zero for fewer than two readings', () => {
    expect(energyInWindowKwh([{ cumulative_energy: 10 }])).toBe(0);
  });
});

describe('phaseImbalancePct', () => {
  it('is zero for balanced phases and for no load', () => {
    expect(phaseImbalancePct(10, 10, 10)).toBe(0);
    expect(phaseImbalancePct(0, 0, 0)).toBe(0);
  });
  it('uses max deviation from mean', () => {
    expect(phaseImbalancePct(9, 10, 11)).toBeCloseTo(10);
  });
});

describe('downsample', () => {
  it('returns input unchanged when already small', () => {
    const pts = [
      { t: 1, v: 1 },
      { t: 2, v: 2 },
    ];
    expect(downsample(pts, 10)).toEqual(pts);
  });
  it('caps the number of points and preserves the mean', () => {
    const pts = Array.from({ length: 1000 }, (_, i) => ({ t: i, v: i % 2 }));
    const out = downsample(pts, 100);
    expect(out).toHaveLength(100);
    expect(out.every((p) => p.v === 0.5)).toBe(true);
  });
});

describe('sumSeries', () => {
  it('averages within a meter, then sums across meters', () => {
    const a = [
      { t: 0, v: 10 },
      { t: 5, v: 20 }, // same bucket → 15
      { t: 10, v: 30 },
    ];
    const b = [{ t: 1, v: 5 }];
    expect(sumSeries([a, b], 10)).toEqual([
      { t: 0, v: 20 },
      { t: 10, v: 30 },
    ]);
  });
  it('handles no data', () => {
    expect(sumSeries([], 10)).toEqual([]);
    expect(sumSeries([[{ t: 0, v: 1 }]], 0)).toEqual([]);
  });
});
