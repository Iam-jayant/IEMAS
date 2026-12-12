/**
 * DataSource backed by the IEMAS FastAPI service.
 * Endpoint contract: docs/API_CONTRACT.md.
 */
import { z } from 'zod';

import {
  AlertSchema,
  AssistantAnswerSchema,
  HealthSchema,
  IsoDate,
  MeterSchema,
  MeterStatusSchema,
  ReadingSchema,
  ThresholdSchema,
  type ThresholdInput,
} from '@/domain/models';
import { AppError } from '@/lib/errors';
import type { HttpClient } from '@/lib/http';

import type { DataSource } from '../types';
import { createWebSocketRealtime } from './websocket-realtime';

const HistoryRow = z.object({
  meter_id: z.string(),
  t: IsoDate,
  kw: z.number(),
  kw_max: z.number(),
  pf: z.number(),
  voltage: z.number(),
  current: z.number(),
});

/** POST/PUT endpoints return `{ status, message, data }`. */
const Envelope = z.object({ status: z.string(), message: z.string().nullish(), data: z.unknown() });

export function createLiveDataSource(
  http: HttpClient,
  wsUrl: string,
  getToken?: () => Promise<string | null>,
): DataSource {
  return {
    kind: 'live',

    health: (signal) =>
      // Health is used as a "wake up" probe for the free-tier host, so it gets a
      // longer deadline than ordinary reads.
      http.request('/api/health/', { schema: HealthSchema, signal, timeoutMs: 75_000 }),

    listMeters: (signal) => http.request('/api/meters', { schema: z.array(MeterSchema), signal }),

    getMeter: (meterId, signal) =>
      http.request(`/api/meters/${encodeURIComponent(meterId)}`, { schema: MeterSchema, signal }),

    getMeterStatus: (meterId, signal) =>
      http.request(`/api/meters/${encodeURIComponent(meterId)}/status`, { schema: MeterStatusSchema, signal }),

    latestReadings: (signal) => http.request('/api/readings/latest', { schema: z.array(ReadingSchema), signal }),

    async readings({ meterId, from, to, limit = 2000 }, signal) {
      const rows = await http.request('/api/readings', {
        schema: z.array(ReadingSchema),
        signal,
        query: {
          meter_id: meterId,
          start_time: from.toISOString(),
          end_time: to?.toISOString(),
          limit: Math.min(limit, 10_000),
        },
      });
      // Backend returns newest first; charts want oldest first.
      return rows.slice().sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    },

    async history({ meterId, from, bucketMinutes }, signal) {
      const rows = await http.request('/api/readings/history', {
        schema: z.array(HistoryRow),
        signal,
        query: { meter_id: meterId, start_time: from.toISOString(), bucket_minutes: bucketMinutes },
      });
      return rows.map(({ meter_id, t, kw_max, ...rest }) => ({
        meterId: meter_id,
        t: new Date(t).getTime(),
        kwMax: kw_max,
        ...rest,
      }));
    },

    listAlerts: ({ meterId, activeOnly, limit = 100 }, signal) =>
      http.request('/api/alerts/', {
        schema: z.array(AlertSchema),
        signal,
        query: { meter_id: meterId, active_only: activeOnly, limit: Math.min(limit, 1000) },
      }),

    async acknowledgeAlert(alertId) {
      await http.request(`/api/alerts/${alertId}/acknowledge`, { method: 'POST', schema: Envelope });
    },

    async dismissAlert(alertId) {
      await http.request(`/api/alerts/${alertId}/dismiss`, { method: 'POST', schema: Envelope });
    },

    async getThreshold(meterId, signal) {
      try {
        return await http.request(`/api/thresholds/${encodeURIComponent(meterId)}`, {
          schema: ThresholdSchema,
          signal,
        });
      } catch (e) {
        // 404 here means "not configured yet", which is a normal state.
        if (e instanceof AppError && e.kind === 'not-found') return null;
        throw e;
      }
    },

    async saveThreshold(meterId, input: ThresholdInput) {
      const res = await http.request(`/api/thresholds/${encodeURIComponent(meterId)}`, {
        method: 'PUT',
        schema: Envelope,
        body: { meter_id: meterId, ...input },
      });
      const parsed = ThresholdSchema.safeParse(res.data);
      // Older backend builds return no `data`; fall back to what we sent.
      return parsed.success ? parsed.data : { meter_id: meterId, ...input, updated_at: new Date().toISOString() };
    },

    ask: (query, meterId, signal) =>
      http.request('/api/ai/query', {
        method: 'POST',
        schema: AssistantAnswerSchema,
        body: { query, meter_id: meterId },
        signal,
        // LLM calls are slow; give them more room than a list query.
        timeoutMs: 60_000,
      }),

    // The backend requires the same Supabase token on the socket (as ?token=).
    createRealtime: (handlers) => createWebSocketRealtime(wsUrl, handlers, { getToken }),
  };
}
