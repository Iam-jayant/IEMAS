import { backoffDelay } from '../backoff';
import { toCsv } from '../csv';
import { AppError, statusToKind, userMessage } from '../errors';
import { formatPf, formatPower, formatRelative, formatUptime, signalLabel } from '../format';

describe('format', () => {
  it('formats power with sensible precision and units', () => {
    expect(formatPower(7.456)).toBe('7.5 kW');
    expect(formatPower(456.7)).toBe('457 kW');
    expect(formatPower(1250)).toBe('1.25 MW');
  });
  it('renders a dash for missing or non-finite values', () => {
    expect(formatPower(null)).toBe('—');
    expect(formatPower(NaN)).toBe('—');
    expect(formatPf(undefined)).toBe('—');
  });
  it('shows power factor as magnitude', () => {
    expect(formatPf(-0.876)).toBe('0.88');
  });
  it('formats relative time and tolerates clock skew', () => {
    const now = Date.parse('2026-12-11T10:00:00Z');
    expect(formatRelative('2026-12-11T09:59:50Z', now)).toBe('just now');
    expect(formatRelative('2026-12-11T09:56:00Z', now)).toBe('4 min ago');
    expect(formatRelative('2026-12-11T07:00:00Z', now)).toBe('3 h ago');
    expect(formatRelative('2026-12-11T10:05:00Z', now)).toBe('just now');
    expect(formatRelative(null, now)).toBe('never');
  });
  it('formats uptime and signal', () => {
    expect(formatUptime(90_061)).toBe('1d 1h');
    expect(formatUptime(3_660)).toBe('1h 1m');
    expect(signalLabel(-80)).toMatch(/^Weak/);
  });
});

describe('toCsv', () => {
  it('escapes commas, quotes and newlines (RFC 4180)', () => {
    const csv = toCsv([{ a: 'x,y', b: 'say "hi"', c: 'l1\nl2' }], ['a', 'b', 'c']);
    expect(csv).toBe('a,b,c\r\n"x,y","say ""hi""","l1\nl2"\r\n');
  });
  it('neutralises spreadsheet formula injection in text cells', () => {
    expect(toCsv([{ a: '=HYPERLINK("x")' }], ['a'])).toContain(`"'=HYPERLINK(""x"")"`);
  });
  it('keeps negative numbers as numbers', () => {
    expect(toCsv([{ a: -2.5 }], ['a'])).toBe('a\r\n-2.5\r\n');
  });
  it('writes only a header for no rows', () => {
    expect(toCsv([], ['a', 'b'] as never)).toBe('a,b\r\n');
  });
});

describe('backoffDelay', () => {
  it('grows exponentially and is capped', () => {
    const max = () => 0.999999;
    expect(backoffDelay(0, { random: max })).toBeLessThan(1000);
    expect(backoffDelay(3, { random: max })).toBeLessThan(8000);
    expect(backoffDelay(20, { random: max })).toBeLessThan(30_000);
  });
  it('uses full jitter (can be zero)', () => {
    expect(backoffDelay(5, { random: () => 0 })).toBe(0);
  });
});

describe('errors', () => {
  it('maps HTTP status to kinds', () => {
    expect(statusToKind(401)).toBe('unauthorized');
    expect(statusToKind(422)).toBe('validation');
    expect(statusToKind(503)).toBe('server');
  });
  it('never shows raw server error text for 5xx', () => {
    const e = new AppError('server', 'psycopg2.OperationalError: tenant not found', { status: 500 });
    expect(JSON.stringify(userMessage(e))).not.toContain('psycopg2');
  });
  it('only marks transient failures retryable', () => {
    expect(new AppError('timeout', '').retryable).toBe(true);
    expect(new AppError('validation', '').retryable).toBe(false);
    expect(new AppError('parse', '').retryable).toBe(false);
  });
});
