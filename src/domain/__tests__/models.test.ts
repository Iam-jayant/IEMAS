import { AlertSchema, IsoDate, ReadingSchema, RealtimeMessageSchema, ThresholdInputSchema } from '../models';

describe('IsoDate', () => {
  it('reads naive backend timestamps as UTC, not device local time', () => {
    expect(IsoDate.parse('2026-01-01T10:00:00')).toBe('2026-01-01T10:00:00.000Z');
  });
  it('respects an explicit offset', () => {
    expect(IsoDate.parse('2026-01-01T15:30:00+05:30')).toBe('2026-01-01T10:00:00.000Z');
  });
  it('rejects garbage', () => {
    expect(IsoDate.safeParse('yesterday').success).toBe(false);
  });
});

const baseReading = {
  id: 1,
  meter_id: 'M1',
  timestamp: '2026-01-01T10:00:00Z',
  current_r: 1,
  current_y: 1,
  current_b: 1,
  current_avg: 1,
  voltage_ry: 415,
  voltage_yb: 415,
  voltage_br: 415,
  voltage_ll_avg: 415,
  voltage_rn: 240,
  voltage_yn: 240,
  voltage_bn: 240,
  voltage_ln_avg: 240,
  active_power: 7.5,
  reactive_power: -2,
  apparent_power: 8,
  power_factor: 0.95,
  frequency: 50,
  cumulative_energy: 100,
};

describe('ReadingSchema', () => {
  it('defaults missing line powers (older firmware) to 0', () => {
    const r = ReadingSchema.parse({ ...baseReading, line1_power: null });
    expect(r.line1_power).toBe(0);
    expect(r.line2_power).toBe(0);
  });
  it('allows negative reactive power (capacitive load)', () => {
    expect(ReadingSchema.safeParse(baseReading).success).toBe(true);
  });
  it('rejects an out-of-range power factor', () => {
    expect(ReadingSchema.safeParse({ ...baseReading, power_factor: 1.4 }).success).toBe(false);
  });
});

describe('AlertSchema', () => {
  it('rejects unknown alert types so the UI never renders an unhandled case', () => {
    expect(
      AlertSchema.safeParse({
        id: 1,
        meter_id: 'M1',
        alert_type: 'OVER_TEMPERATURE',
        measured_value: 1,
        threshold_value: 1,
        timestamp: '2026-01-01T00:00:00Z',
      }).success,
    ).toBe(false);
  });
});

describe('RealtimeMessageSchema', () => {
  it('accepts a backend alert frame without acknowledged/dismissed', () => {
    const m = RealtimeMessageSchema.parse({
      type: 'alert',
      alert: {
        id: 3,
        meter_id: 'M1',
        alert_type: 'HIGH_POWER',
        measured_value: 12,
        threshold_value: 10,
        timestamp: '2026-01-01T00:00:00Z',
      },
    });
    expect(m.type).toBe('alert');
  });
  it('rejects unknown message types (caller ignores them)', () => {
    expect(RealtimeMessageSchema.safeParse({ type: 'firmware_update' }).success).toBe(false);
  });
});

describe('ThresholdInputSchema', () => {
  it('coerces numeric strings from text inputs', () => {
    expect(ThresholdInputSchema.parse({ high_power_threshold: '150', low_power_factor_threshold: '0.85' })).toEqual({
      high_power_threshold: 150,
      low_power_factor_threshold: 0.85,
    });
  });
  it.each([
    [{ high_power_threshold: '0', low_power_factor_threshold: '0.9' }],
    [{ high_power_threshold: '-5', low_power_factor_threshold: '0.9' }],
    [{ high_power_threshold: '100', low_power_factor_threshold: '1.2' }],
    [{ high_power_threshold: 'abc', low_power_factor_threshold: '0.9' }],
  ])('rejects %j', (input) => {
    expect(ThresholdInputSchema.safeParse(input).success).toBe(false);
  });
});

describe('alert lifecycle (backend migration 005)', () => {
  it('parses resolved alerts with peak and occurrence count', () => {
    const a = AlertSchema.parse({
      id: 9,
      meter_id: 'M1',
      alert_type: 'HIGH_POWER',
      measured_value: 110,
      threshold_value: 100,
      timestamp: '2026-12-12T10:00:00',
      resolved_at: '2026-12-12T10:20:00',
      peak_value: 131.5,
      occurrences: 240,
    });
    expect(a.resolved_at).toBe('2026-12-12T10:20:00.000Z');
    expect(a.occurrences).toBe(240);
  });
  it('still parses alerts from a backend without the lifecycle columns', () => {
    expect(
      AlertSchema.safeParse({
        id: 1,
        meter_id: 'M',
        alert_type: 'LOW_POWER_FACTOR',
        measured_value: 0.7,
        threshold_value: 0.85,
        timestamp: '2026-12-12T10:00:00Z',
      }).success,
    ).toBe(true);
  });
  it('accepts the alert_resolved realtime event', () => {
    expect(RealtimeMessageSchema.parse({ type: 'alert_resolved', data: { id: 9, meter_id: 'M1' } }).type).toBe(
      'alert_resolved',
    );
  });
});
