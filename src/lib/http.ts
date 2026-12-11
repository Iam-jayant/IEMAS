/**
 * Thin fetch wrapper. Deliberately small: no axios, no interceptors framework.
 *
 * Responsibilities:
 *  - absolute URLs + query strings
 *  - bearer token injection (token provider is injected, not imported, so this
 *    module has no dependency on auth and stays unit-testable)
 *  - per-request timeout via AbortController
 *  - mapping every failure into an AppError
 *  - validating the response body with a zod schema
 *
 * Retries are NOT done here; TanStack Query owns retry policy so it can respect
 * `retryable`, focus, and network state in one place.
 */
import type { ZodType } from 'zod';

import { AppError, statusToKind } from './errors';
import { logger } from './logger';

export type Query = Record<string, string | number | boolean | undefined | null>;

export interface HttpClientOptions {
  baseUrl: string;
  timeoutMs: number;
  getToken?: () => Promise<string | null>;
  /** Called on 401 so the auth layer can sign the user out. */
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
}

export interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  query?: Query;
  body?: unknown;
  schema?: ZodType<T>;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export function buildUrl(baseUrl: string, path: string, query?: Query): string {
  const base = baseUrl.replace(/\/+$/, '');
  const p = path.startsWith('/') ? path : `/${path}`;
  if (!query) return base + p;
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? `${base}${p}?${qs}` : base + p;
}

function extractDetail(body: unknown): string | undefined {
  if (body && typeof body === 'object' && 'detail' in body) {
    const d = (body as { detail: unknown }).detail;
    if (typeof d === 'string') return d;
    // FastAPI 422: detail is a list of { loc, msg }
    if (Array.isArray(d)) {
      return d
        .map((x) => (x && typeof x === 'object' && 'msg' in x ? String((x as { msg: unknown }).msg) : ''))
        .filter(Boolean)
        .join('; ');
    }
  }
  return undefined;
}

export function createHttpClient(opts: HttpClientOptions) {
  const doFetch = opts.fetchImpl ?? fetch;

  async function request<T>(path: string, ro: RequestOptions<T> = {}): Promise<T> {
    const method = ro.method ?? 'GET';
    const url = buildUrl(opts.baseUrl, path, ro.query);
    const controller = new AbortController();
    const timeoutMs = ro.timeoutMs ?? opts.timeoutMs;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort();
    ro.signal?.addEventListener('abort', onAbort, { once: true });

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (ro.body !== undefined) headers['Content-Type'] = 'application/json';
    const token = await opts.getToken?.();
    if (token) headers.Authorization = `Bearer ${token}`;

    const started = Date.now();
    let res: Response;
    try {
      res = await doFetch(url, {
        method,
        headers,
        body: ro.body === undefined ? undefined : JSON.stringify(ro.body),
        signal: controller.signal,
      });
    } catch (cause) {
      if (timedOut) throw new AppError('timeout', `${method} ${path} timed out after ${timeoutMs}ms`, { cause });
      if (ro.signal?.aborted) throw cause; // caller cancelled (e.g. screen unmounted)
      throw new AppError('network', `${method} ${path} failed: network error`, { cause });
    } finally {
      clearTimeout(timer);
      ro.signal?.removeEventListener('abort', onAbort);
    }

    logger.debug('http', `${method} ${path} -> ${res.status} in ${Date.now() - started}ms`);

    const text = await res.text();
    let json: unknown = undefined;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        if (res.ok) throw new AppError('parse', `${method} ${path}: body is not JSON`, { status: res.status });
      }
    }

    if (!res.ok) {
      const kind = statusToKind(res.status);
      if (kind === 'unauthorized') opts.onUnauthorized?.();
      // Keep server detail for logs; userMessage() decides what users see.
      const detail = extractDetail(json) ?? res.statusText;
      throw new AppError(kind, detail || `HTTP ${res.status}`, { status: res.status });
    }

    if (!ro.schema) return json as T;
    const parsed = ro.schema.safeParse(json);
    if (!parsed.success) {
      logger.warn('http', `${method} ${path}: response failed validation`, parsed.error.issues.slice(0, 3));
      throw new AppError('parse', `${method} ${path}: unexpected response shape`, { cause: parsed.error });
    }
    return parsed.data;
  }

  return { request };
}

export type HttpClient = ReturnType<typeof createHttpClient>;
