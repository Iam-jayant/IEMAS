import {
  alertCopy,
  buildMessages,
  chunk,
  parseAlertRecord,
  safeEqual,
} from '../../../supabase/functions/push-alerts/messages';
import { routeFromNotification } from '../routing';

const record = { id: 7, meter_id: 'PMCC_01', alert_type: 'HIGH_POWER', measured_value: 612.4, threshold_value: 560 };

describe('push-alerts function helpers', () => {
  it('parses a valid alerts row and rejects malformed ones', () => {
    expect(parseAlertRecord(record)).toMatchObject({ id: 7 });
    expect(parseAlertRecord({ ...record, id: 0 })).toBeNull();
    expect(parseAlertRecord({ ...record, alert_type: 'X' })).toBeNull();
    expect(parseAlertRecord({ ...record, measured_value: 'NaN' })).toBeNull();
    expect(parseAlertRecord(null)).toBeNull();
  });

  it('writes readable copy', () => {
    expect(alertCopy(parseAlertRecord(record)!)).toEqual({
      title: 'High power · PMCC_01',
      body: '612.4 kW, limit 560.0 kW',
    });
  });

  it('de-duplicates tokens and routes to the alert', () => {
    const msgs = buildMessages(parseAlertRecord(record)!, ['ExponentPushToken[a]', 'ExponentPushToken[a]']);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({ channelId: 'alerts', data: { alert_id: 7 }, collapseId: 'PMCC_01:HIGH_POWER' });
  });

  it('chunks to Expo’s 100-message limit', () => {
    expect(chunk(Array.from({ length: 250 }), 100).map((c) => c.length)).toEqual([100, 100, 50]);
  });

  it('compares secrets safely', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('routeFromNotification', () => {
  it('builds the route itself and never trusts a URL from the payload', () => {
    expect(routeFromNotification({ alert_id: 7 })).toBe('/alert/7');
    expect(routeFromNotification({ alert_id: '7' })).toBe('/alert/7');
    expect(routeFromNotification({ alert_id: '../settings' })).toBeNull();
    expect(routeFromNotification({ url: 'https://evil.example' })).toBeNull();
    expect(routeFromNotification(undefined)).toBeNull();
  });
});
