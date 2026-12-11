import {
  DEFAULT_NOTIFY_PREFS,
  hourIn,
  inQuietHours,
  parseNotifyPrefs,
  severityOf,
  shouldNotify,
} from '@shared/notify-rules';

import { compareVersions, isOlder } from '../version';

const warn = { kind: 'HIGH_POWER' as const, measured: 110, threshold: 100 };
const crit = { kind: 'HIGH_POWER' as const, measured: 140, threshold: 100 };
const pf = { kind: 'LOW_POWER_FACTOR' as const, measured: 0.8, threshold: 0.85 };

describe('inQuietHours', () => {
  it('handles windows that wrap past midnight', () => {
    expect(inQuietHours(23, 22, 6)).toBe(true);
    expect(inQuietHours(3, 22, 6)).toBe(true);
    expect(inQuietHours(6, 22, 6)).toBe(false);
    expect(inQuietHours(12, 22, 6)).toBe(false);
  });
  it('handles same-day windows and treats start === end as off', () => {
    expect(inQuietHours(13, 12, 14)).toBe(true);
    expect(inQuietHours(14, 12, 14)).toBe(false);
    expect(inQuietHours(5, 5, 5)).toBe(false);
  });
});

describe('shouldNotify', () => {
  it('notifies by default', () => {
    expect(shouldNotify(warn, DEFAULT_NOTIFY_PREFS, 12)).toBe(true);
  });
  it('respects per-type switches, even for critical alerts', () => {
    expect(shouldNotify(crit, { ...DEFAULT_NOTIFY_PREFS, notifyHighPower: false }, 12)).toBe(false);
    expect(shouldNotify(pf, { ...DEFAULT_NOTIFY_PREFS, notifyLowPowerFactor: false }, 12)).toBe(false);
  });
  it('critical-only drops warnings', () => {
    const p = { ...DEFAULT_NOTIFY_PREFS, criticalOnly: true };
    expect(shouldNotify(warn, p, 12)).toBe(false);
    expect(shouldNotify(crit, p, 12)).toBe(true);
  });
  it('quiet hours silence warnings but critical alerts break through', () => {
    const p = { ...DEFAULT_NOTIFY_PREFS, quietHours: { enabled: true, start: 22, end: 6 } };
    expect(shouldNotify(warn, p, 23)).toBe(false);
    expect(shouldNotify(crit, p, 23)).toBe(true);
    expect(shouldNotify(warn, p, 9)).toBe(true);
  });
});

describe('severityOf', () => {
  it('matches the app rule boundaries', () => {
    expect(severityOf('HIGH_POWER', 125, 100)).toBe('critical');
    expect(severityOf('LOW_POWER_FACTOR', 0.7, 0.9)).toBe('critical');
  });
});

describe('parseNotifyPrefs', () => {
  it('falls back per field on bad input', () => {
    expect(parseNotifyPrefs({ criticalOnly: 'yes', quietHours: { enabled: true, start: 25, end: 6 } })).toEqual({
      ...DEFAULT_NOTIFY_PREFS,
      quietHours: { enabled: true, start: 22, end: 6 },
    });
    expect(parseNotifyPrefs(null)).toEqual(DEFAULT_NOTIFY_PREFS);
  });
});

describe('hourIn', () => {
  it('converts to the user time zone and falls back to UTC', () => {
    const d = new Date('2026-12-11T20:00:00Z');
    expect(hourIn(d, 'Asia/Kolkata')).toBe(1); // 01:30 IST next day
    expect(hourIn(d, 'Not/AZone')).toBe(20);
    expect(hourIn(d)).toBe(20);
  });
});

describe('compareVersions', () => {
  it('orders versions numerically, not lexically', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('v1.2', '1.2.0')).toBe(0);
    expect(compareVersions('1.2.0-beta.1', '1.2.0')).toBe(-1);
    expect(isOlder('1.0.0', '1.0.1')).toBe(true);
    expect(isOlder('2.0.0', '1.9.0')).toBe(false);
  });
});
