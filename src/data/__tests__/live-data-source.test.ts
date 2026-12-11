/**
 * Contract tests: the live data source against fixtures shaped exactly like
 * the FastAPI responses (backend/app/models/schemas.py). If the backend
 * changes a field, these fail before a user sees a broken screen.
 */
import { createHttpClient } from '@/lib/http';

import { createLiveDataSource } from '../live/live-data-source';

const reading = (id: number, ts: string) => ({
  id,
  meter_id: 'METER_001',
  timestamp: ts, // naive UTC, as older rows are stored
  created_at: ts,
  current_r: 18.2,
  current_y: 18.5,
  current_b: 18.4,
  current_avg: 18.4,
  voltage_ry: 414.5,
  voltage_yb: 415.2,
  voltage_br: 416,
  voltage_ll_avg: 415.2,
  voltage_rn: 239.5,
  voltage_yn: 240.2,
  voltage_bn: 240.8,
  voltage_ln_avg: 240.2,
  active_power: 7.5,
  line1_power: 2.4,
  line2_power: 2.6,
  line3_power: 2.5,
  reactive_power: 2.1,
  apparent_power: 7.8,
  power_factor: 0.98,
  frequency: 50,
  cumulative_energy: 1502.42,
  name: null,
  location: null,
  firmware_version: '1.1.0',
  uptime_seconds: 86400,
  wifi_rssi: -65,
});

type Route = { status: number; body: unknown };

function setup(routes: Record<string, Route>) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  const fetchImpl = jest.fn(async (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET';
    calls.push({ method, url, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const path = url.replace('https://api.test', '').split('?')[0];
    const route = routes[`${method} ${path}`] ?? { status: 404, body: { detail: 'Not Found' } };
    return {
      ok: route.status < 300,
      status: route.status,
      statusText: '',
      text: async () => JSON.stringify(route.body),
    } as Response;
  });
  const http = createHttpClient({ baseUrl: 'https://api.test', timeoutMs: 1000, fetchImpl: fetchImpl as never });
  return { ds: createLiveDataSource(http, 'wss://api.test/ws/alerts'), calls };
}

test('readings: sends ISO range + capped limit and returns ascending order', async () => {
  const { ds, calls } = setup({
    'GET /api/readings': {
      status: 200,
      body: [reading(2, '2026-12-11T10:01:00'), reading(1, '2026-12-11T10:00:00')],
    },
  });
  const rows = await ds.readings({ meterId: 'METER_001', from: new Date('2026-12-11T09:00:00Z'), limit: 50_000 });
  expect(rows.map((r) => r.id)).toEqual([1, 2]);
  expect(rows[0].timestamp).toBe('2026-12-11T10:00:00.000Z');
  expect(calls[0].url).toContain('meter_id=METER_001');
  expect(calls[0].url).toContain('start_time=2026-12-11T09%3A00%3A00.000Z');
  expect(calls[0].url).toContain('limit=10000');
});

test('meters: parses list; encodes ids in paths', async () => {
  const meter = {
    meter_id: 'A/B',
    name: 'Line A',
    location: null,
    modbus_config: { type: 'RTU', baudrate: 9600, slave_id: 1 },
    created_at: '2026-01-01T00:00:00',
    updated_at: '2026-01-01T00:00:00',
  };
  const { ds, calls } = setup({
    'GET /api/meters': { status: 200, body: [meter] },
    'GET /api/meters/A%2FB': { status: 200, body: meter },
  });
  expect(await ds.listMeters()).toHaveLength(1);
  await ds.getMeter('A/B');
  expect(calls[1].url).toBe('https://api.test/api/meters/A%2FB');
});

test('threshold: 404 means "not configured", not an error', async () => {
  const { ds } = setup({});
  await expect(ds.getThreshold('METER_001')).resolves.toBeNull();
});

test('threshold: PUT sends meter_id in the body and reads the envelope', async () => {
  const { ds, calls } = setup({
    'PUT /api/thresholds/METER_001': {
      status: 200,
      body: {
        status: 'success',
        message: 'ok',
        data: {
          meter_id: 'METER_001',
          high_power_threshold: 20,
          low_power_factor_threshold: 0.8,
          updated_at: '2026-12-11T10:00:00',
        },
      },
    },
  });
  const saved = await ds.saveThreshold('METER_001', { high_power_threshold: 20, low_power_factor_threshold: 0.8 });
  expect(calls[0].body).toEqual({ meter_id: 'METER_001', high_power_threshold: 20, low_power_factor_threshold: 0.8 });
  expect(saved.high_power_threshold).toBe(20);
});

test('alerts: list with filters, acknowledge and dismiss hit the right endpoints', async () => {
  const envelope = { status: 200, body: { status: 'success', message: 'ok', data: {} } };
  const { ds, calls } = setup({
    'GET /api/alerts/': { status: 200, body: [] },
    'POST /api/alerts/5/acknowledge': envelope,
    'POST /api/alerts/5/dismiss': envelope,
  });
  await ds.listAlerts({ meterId: 'M', activeOnly: true, limit: 5000 });
  await ds.acknowledgeAlert(5);
  await ds.dismissAlert(5);
  expect(calls[0].url).toContain('active_only=true');
  expect(calls[0].url).toContain('limit=1000');
  expect(calls.slice(1).map((c) => `${c.method} ${c.url}`)).toEqual([
    'POST https://api.test/api/alerts/5/acknowledge',
    'POST https://api.test/api/alerts/5/dismiss',
  ]);
});

test('health: surfaces the "database down" state the live backend is in today', async () => {
  const { ds } = setup({
    'GET /api/health/': {
      status: 200,
      body: {
        status: 'unhealthy',
        service: 'iemas-backend',
        version: '1.0.0',
        timestamp: '2026-12-11T16:29:57.352158',
        database_connected: false,
      },
    },
  });
  expect(await ds.health()).toMatchObject({ status: 'unhealthy', database_connected: false });
});

test('a 500 with a raw database error becomes a server AppError', async () => {
  const { ds } = setup({
    'GET /api/meters': { status: 500, body: { detail: 'Failed to retrieve meters: (psycopg2.OperationalError) ...' } },
  });
  await expect(ds.listMeters()).rejects.toMatchObject({ kind: 'server', retryable: true });
});

test('assistant: posts the query and parses the answer', async () => {
  const { ds, calls } = setup({
    'POST /api/ai/query': {
      status: 200,
      body: { query: 'q', query_type: 'GENERAL', response: 'hi', data_used: {}, timestamp: '2026-12-11T10:00:00' },
    },
  });
  expect((await ds.ask('q', 'M1')).response).toBe('hi');
  expect(calls[0].body).toEqual({ query: 'q', meter_id: 'M1' });
});
