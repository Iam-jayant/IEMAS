import { z } from 'zod';

import { AppError } from '../errors';
import { buildUrl, createHttpClient } from '../http';

function res(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: `S${status}`,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as unknown as Response;
}

describe('buildUrl', () => {
  it('joins without double slashes and drops empty params', () => {
    expect(buildUrl('https://x.io/', '/api/a', { a: 1, b: undefined, c: '', d: null, e: 'x y' })).toBe(
      'https://x.io/api/a?a=1&e=x%20y',
    );
  });
});

describe('createHttpClient', () => {
  const schema = z.object({ ok: z.boolean() });

  it('attaches the bearer token and validates the body', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(res(200, { ok: true }));
    const http = createHttpClient({ baseUrl: 'https://x', timeoutMs: 1000, getToken: async () => 'T', fetchImpl });
    await expect(http.request('/p', { schema })).resolves.toEqual({ ok: true });
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer T');
  });

  it('maps 404 to not-found and surfaces FastAPI detail', async () => {
    const http = createHttpClient({
      baseUrl: 'https://x',
      timeoutMs: 1000,
      fetchImpl: jest.fn().mockResolvedValue(res(404, { detail: 'Meter X not found' })),
    });
    await expect(http.request('/p')).rejects.toMatchObject({ kind: 'not-found', message: 'Meter X not found' });
  });

  it('joins FastAPI 422 validation messages', async () => {
    const http = createHttpClient({
      baseUrl: 'https://x',
      timeoutMs: 1000,
      fetchImpl: jest.fn().mockResolvedValue(res(422, { detail: [{ msg: 'a' }, { msg: 'b' }] })),
    });
    await expect(http.request('/p')).rejects.toMatchObject({ kind: 'validation', message: 'a; b' });
  });

  it('calls onUnauthorized on 401', async () => {
    const onUnauthorized = jest.fn();
    const http = createHttpClient({
      baseUrl: 'https://x',
      timeoutMs: 1000,
      onUnauthorized,
      fetchImpl: jest.fn().mockResolvedValue(res(401, {})),
    });
    await expect(http.request('/p')).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('reports a contract mismatch as a parse error', async () => {
    const http = createHttpClient({
      baseUrl: 'https://x',
      timeoutMs: 1000,
      fetchImpl: jest.fn().mockResolvedValue(res(200, { ok: 'yes' })),
    });
    await expect(http.request('/p', { schema })).rejects.toMatchObject({ kind: 'parse' });
  });

  it('reports non-JSON success bodies as parse errors', async () => {
    const http = createHttpClient({
      baseUrl: 'https://x',
      timeoutMs: 1000,
      fetchImpl: jest.fn().mockResolvedValue(res(200, '<html>proxy login</html>')),
    });
    await expect(http.request('/p')).rejects.toMatchObject({ kind: 'parse' });
  });

  it('maps a thrown fetch to a retryable network error', async () => {
    const http = createHttpClient({
      baseUrl: 'https://x',
      timeoutMs: 1000,
      fetchImpl: jest.fn().mockRejectedValue(new TypeError('Network request failed')),
    });
    const err = (await http.request('/p').catch((e: unknown) => e)) as AppError;
    expect(err).toBeInstanceOf(AppError);
    expect(err.kind).toBe('network');
    expect(err.retryable).toBe(true);
  });

  it('aborts and reports a timeout', async () => {
    // Behaves like real fetch: never resolves on its own, rejects on abort
    // (immediately if the signal is already aborted).
    const fetchImpl = jest.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) => {
          if (init.signal!.aborted) return reject(new Error('aborted'));
          init.signal!.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const http = createHttpClient({ baseUrl: 'https://x', timeoutMs: 20, fetchImpl: fetchImpl as never });
    await expect(http.request('/slow')).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('propagates caller cancellation without mapping it to a network error', async () => {
    const fetchImpl = jest.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) => {
          if (init.signal!.aborted) return reject(new Error('cancelled'));
          init.signal!.addEventListener('abort', () => reject(new Error('cancelled')));
        }),
    );
    const http = createHttpClient({ baseUrl: 'https://x', timeoutMs: 5_000, fetchImpl: fetchImpl as never });
    const controller = new AbortController();
    const p = http.request('/p', { signal: controller.signal });
    controller.abort();
    await expect(p).rejects.not.toBeInstanceOf(AppError);
  });
});
