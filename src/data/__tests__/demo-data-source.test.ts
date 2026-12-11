import { AppError } from '@/lib/errors';

import { createDemoDataSource } from '../demo/demo-data-source';
import { PROFILES, readingAt, readingsBetween } from '../demo/simulator';

const fast = { latencyMs: [0, 0] as [number, number] };

describe('simulator', () => {
  it('is deterministic for the same meter and instant', () => {
    const t = Date.parse('2026-12-10T10:00:00Z');
    expect(readingAt(0, t)).toEqual(readingAt(0, t));
  });
  it('produces physically consistent values', () => {
    const r = readingAt(2, Date.parse('2026-12-10T10:00:00Z'));
    expect(r.power_factor).toBeGreaterThan(0);
    expect(r.power_factor).toBeLessThanOrEqual(1);
    expect(r.apparent_power).toBeGreaterThanOrEqual(r.active_power);
  });
  it('returns ascending, limited series', () => {
    const to = Date.now();
    const rows = readingsBetween(0, to - 24 * 3_600_000, to, 100);
    expect(rows.length).toBeLessThanOrEqual(100);
    for (let i = 1; i < rows.length; i++) expect(rows[i].timestamp > rows[i - 1].timestamp).toBe(true);
  });
  it('keeps the offline meter silent', () => {
    const idx = PROFILES.findIndex((p) => p.silentForMs);
    const now = Date.now();
    expect(readingsBetween(idx, now - 10 * 60_000, now, 100)).toHaveLength(0);
  });
});

describe('DemoDataSource', () => {
  it('lists meters and 404s unknown ones like the backend', async () => {
    const ds = createDemoDataSource(fast);
    expect((await ds.listMeters()).length).toBe(PROFILES.length);
    await expect(ds.getMeter('NOPE')).rejects.toMatchObject({ kind: 'not-found' });
  });

  it('persists acknowledge and dismiss for the session', async () => {
    const ds = createDemoDataSource(fast);
    const [first] = await ds.listAlerts({ activeOnly: true });
    await ds.acknowledgeAlert(first.id);
    await ds.dismissAlert(first.id);
    const open = await ds.listAlerts({ activeOnly: true });
    expect(open.find((a) => a.id === first.id)).toBeUndefined();
  });

  it('saves thresholds', async () => {
    const ds = createDemoDataSource(fast);
    await ds.saveThreshold('PMCC_01', { high_power_threshold: 10, low_power_factor_threshold: 0.5 });
    expect(await ds.getThreshold('PMCC_01')).toMatchObject({ high_power_threshold: 10 });
  });

  it('validates assistant query length', async () => {
    const ds = createDemoDataSource(fast);
    await expect(ds.ask('x'.repeat(501))).rejects.toBeInstanceOf(AppError);
    expect((await ds.ask('summarize alerts')).response).toMatch(/alert/i);
  });

  it('injects failures in chaos mode', async () => {
    const ds = createDemoDataSource({ ...fast, failureRate: 1 });
    await expect(ds.listMeters()).rejects.toMatchObject({ kind: 'server' });
  });
});
