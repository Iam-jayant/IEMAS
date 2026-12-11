/**
 * One error type for everything that can go wrong talking to the outside
 * world. Screens switch on `kind` to pick copy and a recovery action; they never
 * parse raw messages.
 */
export type AppErrorKind =
  | 'offline' // device has no network
  | 'timeout' // request exceeded its deadline
  | 'network' // DNS / TLS / connection refused
  | 'unauthorized' // 401 / 403
  | 'not-found' // 404
  | 'validation' // 400 / 422 from the server
  | 'server' // 5xx
  | 'parse' // response did not match the contract
  | 'unknown';

export class AppError extends Error {
  readonly kind: AppErrorKind;
  readonly status?: number;
  /** Safe to retry automatically (idempotent read or transient failure). */
  readonly retryable: boolean;

  constructor(kind: AppErrorKind, message: string, opts: { status?: number; cause?: unknown } = {}) {
    super(message, { cause: opts.cause });
    this.name = 'AppError';
    this.kind = kind;
    this.status = opts.status;
    this.retryable = kind === 'timeout' || kind === 'network' || kind === 'server' || kind === 'offline';
  }
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof Error) return new AppError('unknown', err.message, { cause: err });
  return new AppError('unknown', String(err));
}

export function statusToKind(status: number): AppErrorKind {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 404) return 'not-found';
  if (status === 400 || status === 409 || status === 422) return 'validation';
  if (status >= 500) return 'server';
  return 'unknown';
}

/**
 * Human copy for each failure. The backend currently returns raw database
 * errors in `detail` on 500s; we never show those to users (they leak
 * infrastructure details and mean nothing to an operator on the shop floor).
 */
export function userMessage(err: unknown): { title: string; body: string } {
  const e = toAppError(err);
  switch (e.kind) {
    case 'offline':
      return { title: 'You are offline', body: 'Showing the last data saved on this device.' };
    case 'timeout':
      return {
        title: 'Server is slow to respond',
        body: 'It may be waking up from sleep. This can take up to a minute on first load.',
      };
    case 'network':
      return { title: 'Cannot reach the server', body: 'Check your connection or the server address in Settings.' };
    case 'unauthorized':
      return { title: 'Session expired', body: 'Sign in again to continue.' };
    case 'not-found':
      return { title: 'Not found', body: 'This item no longer exists.' };
    case 'validation':
      return { title: 'Request rejected', body: e.message };
    case 'server':
      return { title: 'Server error', body: 'The server could not complete the request. Try again shortly.' };
    case 'parse':
      return {
        title: 'Unexpected data',
        body: 'The server sent data this version of the app does not understand. Update the app.',
      };
    default:
      return { title: 'Something went wrong', body: 'Try again.' };
  }
}
