import { parseAlertRecord, selectRecipients } from '../../../supabase/functions/push-alerts/messages';
import { speak } from '../../ui/a11y';
import { initialsOf } from '../../ui/avatar';
import { evaluateGate } from '../update-gate';

describe('evaluateGate (rollout kill switches)', () => {
  it('fails open with no config', () => {
    expect(evaluateGate(null, '1.0.0')).toEqual({ kind: 'ok', updateAvailable: false });
  });
  it('maintenance wins over everything', () => {
    expect(
      evaluateGate({ maintenance_message: ' Backend migration until 14:00 ', min_supported_version: '9.0.0' }, '1.0.0'),
    ).toEqual({
      kind: 'maintenance',
      message: 'Backend migration until 14:00',
    });
  });
  it('forces an update below the minimum', () => {
    expect(evaluateGate({ min_supported_version: '1.2.0', store_url: 'https://x' }, '1.1.9')).toMatchObject({
      kind: 'update-required',
      storeUrl: 'https://x',
    });
    expect(evaluateGate({ min_supported_version: '1.2.0' }, '1.2.0').kind).toBe('ok');
  });
  it('flags a soft update when behind latest', () => {
    expect(evaluateGate({ latest_version: '1.3.0' }, '1.2.0')).toMatchObject({ kind: 'ok', updateAvailable: true });
  });
  it('ignores a blank maintenance message', () => {
    expect(evaluateGate({ maintenance_message: '   ' }, '1.0.0').kind).toBe('ok');
  });
});

describe('selectRecipients (server-side push rules)', () => {
  const alert = parseAlertRecord({
    id: 1,
    meter_id: 'M',
    alert_type: 'HIGH_POWER',
    measured_value: 110,
    threshold_value: 100,
  })!;
  const at23Utc = new Date('2026-12-11T23:00:00Z');

  it('applies each device’s own settings and time zone', () => {
    const rows = [
      { token: 'all-defaults' },
      { token: 'pf-only', notify_prefs: { notifyHighPower: false } },
      { token: 'critical-only', notify_prefs: { criticalOnly: true } },
      // 23:00 UTC is 04:30 in Kolkata → inside 22-06 quiet hours → warning suppressed
      {
        token: 'quiet-ist',
        time_zone: 'Asia/Kolkata',
        notify_prefs: { quietHours: { enabled: true, start: 22, end: 6 } },
      },
      // 23:00 UTC is 15:00 in Los Angeles → outside quiet hours
      {
        token: 'quiet-la',
        time_zone: 'America/Los_Angeles',
        notify_prefs: { quietHours: { enabled: true, start: 22, end: 6 } },
      },
      { token: 'garbage-prefs', notify_prefs: 'not json' },
    ];
    expect(selectRecipients(alert, rows, at23Utc)).toEqual(['all-defaults', 'quiet-la', 'garbage-prefs']);
  });
});

describe('speak (screen reader units)', () => {
  it('is a no-op unless enabled', () => {
    expect(speak('612 kW', false)).toBe('612 kW');
  });
  it('spells out units and abbreviations', () => {
    expect(speak('612 kW, PF 0.85, 1.2 MWh, 49.9 Hz, 12%', true)).toBe(
      '612 kilowatts, power factor 0.85, 1.2 megawatt hours, 49.9 hertz, 12 percent',
    );
    expect(speak('Power —', true)).toBe('Power no value');
  });
});

describe('initialsOf', () => {
  it('derives initials from the email local part', () => {
    expect(initialsOf('ravi.kumar@plant.in')).toBe('RK');
    expect(initialsOf('demo@lem.app')).toBe('DE');
    expect(initialsOf(null)).toBe('?');
  });
});
