import {
  DAY,
  HOUR,
  bucketReadings,
  energyKwh,
  plantLoad,
  referenceKw,
  shiftEnergy,
  startOfDay,
  stateOf,
  stateTotals,
  type HistoryPoint,
} from '../history';

const point = (t: number, kw: number, meterId = 'M1'): HistoryPoint => ({
  meterId,
  t,
  kw,
  kwMax: kw,
  pf: 0.9,
  voltage: 415,
  current: 10,
});

describe('machine state', () => {
  it('separates off, idle and working by share of the machine limit', () => {
    expect(stateOf(0.2, 20)).toBe('off');
    expect(stateOf(3, 20)).toBe('idle');
    expect(stateOf(12, 20)).toBe('running');
  });

  it('sizes a machine from its own peak when no limit is set', () => {
    expect(referenceKw([point(0, 10)], null)).toBeCloseTo(11.5);
    expect(referenceKw([point(0, 10)], 25)).toBe(25);
  });
});

describe('energy', () => {
  it('counts only the elapsed part of the bucket still filling', () => {
    const now = 90 * 60_000;
    // 10 kW for a full hour, then 10 kW with half of the next hour gone.
    expect(
      energyKwh(
        [
          { t: 0, kw: 10 },
          { t: HOUR, kw: 10 },
        ],
        HOUR,
        now,
      ),
    ).toBeCloseTo(15);
  });

  it('splits hours and energy by state', () => {
    const { hours, kwh } = stateTotals([point(0, 12), point(HOUR, 3), point(2 * HOUR, 0)], 20, HOUR, DAY);
    expect(hours).toEqual({ running: 1, idle: 1, off: 1 });
    expect(kwh.idle).toBeCloseTo(3);
  });

  it('adds every meter into one plant load', () => {
    expect(plantLoad([point(0, 5), point(0, 7, 'M2')])).toEqual([{ t: 0, v: 12 }]);
  });

  it('assigns energy to shifts, with shift C wrapping past midnight', () => {
    const day = startOfDay(Date.now());
    const load = [1, 7, 15, 23].map((h) => ({ t: day + h * HOUR, v: 10 }));
    const [a, b, c] = shiftEnergy(load, HOUR, day, day + DAY);
    expect([a.kwh, b.kwh, c.kwh]).toEqual([10, 10, 20]);
  });
});

describe('bucketing raw readings', () => {
  it('averages each meter inside a bucket and keeps the peak', () => {
    const reading = (minute: number, active_power: number, meter_id = 'M1') =>
      ({
        meter_id,
        timestamp: new Date(minute * 60_000).toISOString(),
        active_power,
        power_factor: -0.9,
        voltage_ll_avg: 415,
        current_avg: 10,
      }) as Parameters<typeof bucketReadings>[0][number];
    const out = bucketReadings([reading(0, 4), reading(1, 8), reading(16, 2), reading(0, 1, 'M2')], 15 * 60_000);
    const first = out.find((p) => p.meterId === 'M1' && p.t === 0);
    expect(first).toMatchObject({ kw: 6, kwMax: 8, pf: 0.9 });
    expect(out).toHaveLength(3);
  });
});
