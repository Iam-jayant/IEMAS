/**
 * Logging + crash reporting seam.
 *
 * All app code logs through this module. In development it prints to the Metro
 * console. In release builds only warnings and errors are kept, and they are
 * forwarded to a `reporter` (Sentry, Bugsnag, Crashlytics...) once one is
 * registered with `setReporter`. Swapping vendors touches this file only.
 * See docs/adr/0006-observability.md.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';

export interface Reporter {
  captureException(error: unknown, context?: Record<string, unknown>): void;
  addBreadcrumb(category: string, message: string, level: Level): void;
}

let reporter: Reporter | null = null;
const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';
/** Tests assert on behaviour, not log output; keep the Jest console readable. */
const isTest = process.env.NODE_ENV === 'test';

/** Ring buffer of recent logs, shown in Settings > Diagnostics for field debugging. */
const RING_SIZE = 100;
const ring: { at: string; level: Level; scope: string; message: string }[] = [];

function push(level: Level, scope: string, message: string) {
  ring.push({ at: new Date().toISOString(), level, scope, message });
  if (ring.length > RING_SIZE) ring.shift();
}

function log(level: Level, scope: string, message: string, extra?: unknown) {
  push(level, scope, message);
  reporter?.addBreadcrumb(scope, message, level);
  if (isTest) return;
  if (!isDev && (level === 'debug' || level === 'info')) return;
  const line = `[${scope}] ${message}`;
  /* eslint-disable no-console */
  if (level === 'error') console.error(line, extra ?? '');
  else if (level === 'warn') console.warn(line, extra ?? '');
  else console.log(line, extra ?? '');
  /* eslint-enable no-console */
}

export const logger = {
  debug: (scope: string, message: string, extra?: unknown) => log('debug', scope, message, extra),
  info: (scope: string, message: string, extra?: unknown) => log('info', scope, message, extra),
  warn: (scope: string, message: string, extra?: unknown) => log('warn', scope, message, extra),
  error: (scope: string, error: unknown, context?: Record<string, unknown>) => {
    const message = error instanceof Error ? error.message : String(error);
    log('error', scope, message, context);
    reporter?.captureException(error, { scope, ...context });
  },
  recent: () => [...ring],
};

export function setReporter(r: Reporter | null) {
  reporter = r;
}
