/**
 * DataSource that runs entirely on the device.
 *
 * Behaves like the real backend where it matters for the UI: network-ish
 * latency, 404s for unknown ids, alert state that persists for the session,
 * a realtime stream, and (optionally) injected failures so error states can be
 * exercised on demand from Settings > Developer.
 */
import {
  ASSISTANT_MAX_QUERY,
  type Alert,
  type AssistantAnswer,
  type RealtimeMessage,
  type Threshold,
} from '@/domain/models';
import { alertTitle, connectivityOf, summarizeFleet } from '@/domain/rules';
import { sleep } from '@/lib/backoff';
import { bucketReadings } from '@/domain/history';
import { AppError } from '@/lib/errors';
import { formatPf, formatPower } from '@/lib/format';

import type { DataSource, RealtimeConnection, RealtimeHandlers } from '../types';
import { PROFILES, lastReportAt, readingAt, readingsBetween, seedAlerts } from './simulator';

export interface DemoOptions {
  /** 0..1 chance that any call fails with a server error. */
  failureRate?: number;
  latencyMs?: [number, number];
  tickMs?: number;
}

export function createDemoDataSource(opts: DemoOptions = {}): DataSource {
  const { failureRate = 0, latencyMs = [120, 450], tickMs = 5_000 } = opts;

  let alerts: Alert[] = seedAlerts(Date.now());
  const thresholds = new Map<string, Threshold>(PROFILES.map((p) => [p.meter.meter_id, { ...p.threshold }]));
  let nextAlertId = 2000;

  const indexOf = (meterId: string) => {
    const i = PROFILES.findIndex((p) => p.meter.meter_id === meterId);
    if (i < 0) throw new AppError('not-found', `Meter ${meterId} not found`, { status: 404 });
    return i;
  };

  async function io<T>(fn: () => T, signal?: AbortSignal): Promise<T> {
    const [min, max] = latencyMs;
    await sleep(min + Math.random() * (max - min), signal);
    if (failureRate > 0 && Math.random() < failureRate) {
      throw new AppError('server', 'Injected failure (demo chaos mode)', { status: 503 });
    }
    return fn();
  }

  function answer(query: string, meterId?: string): AssistantAnswer {
    const q = query.toLowerCase();
    const now = Date.now();
    const latest = PROFILES.map((_, i) => readingAt(i, lastReportAt(i, now)));
    const summary = summarizeFleet(
      PROFILES.map((p) => p.meter.meter_id),
      latest,
      now,
    );
    const open = alerts.filter((a) => !a.dismissed);
    let type = 'GENERAL';
    let response: string;

    if (q.includes('alert')) {
      type = 'ALERTS';
      response =
        open.length === 0
          ? 'There are no open alerts right now.'
          : `**${open.length} open alerts.**\n\n` +
            open
              .slice(0, 5)
              .map((a) => `- ${alertTitle(a.alert_type)} on **${a.meter_id}** (${a.measured_value})`)
              .join('\n');
    } else if (q.includes('power factor') || q.includes('pf')) {
      type = 'POWER_QUALITY';
      const worst = latest
        .filter((r) => r.active_power > 1 && connectivityOf(r.timestamp, now) === 'online')
        .sort((a, b) => a.power_factor - b.power_factor)
        .slice(0, 3);
      response =
        `Average power factor across online meters is **${formatPf(summary.averagePowerFactor)}**.\n\n` +
        `Lowest:\n${worst.map((r) => `- **${r.meter_id}**: ${formatPf(r.power_factor)}`).join('\n')}\n\n` +
        'Below 0.9 your utility may levy a reactive power penalty. Capacitor banks on the welding cell would help most.';
    } else if (q.includes('highest') || q.includes('most') || q.includes('top')) {
      type = 'COMPARISON';
      const top = latest.slice().sort((a, b) => b.active_power - a.active_power);
      response = `Top consumers right now:\n${top
        .slice(0, 3)
        .map((r, i) => `${i + 1}. **${r.meter_id}**: ${formatPower(r.active_power)}`)
        .join('\n')}`;
    } else if (meterId) {
      type = 'CURRENT_STATUS';
      const r = latest[indexOf(meterId)];
      response = `**${meterId}** is drawing **${formatPower(r.active_power)}** at PF ${formatPf(r.power_factor)}.`;
    } else {
      type = 'CURRENT_STATUS';
      response =
        `The plant is drawing **${formatPower(summary.totalActivePowerKw)}** across ` +
        `${summary.onlineCount} of ${summary.meterCount} meters. ` +
        `${summary.offlineCount ? `${summary.offlineCount} meter is offline. ` : ''}` +
        `${open.length} alerts are open.`;
    }
    return {
      query,
      query_type: type,
      response: `${response}\n\n_Demo mode: answers come from the on-device simulator, not Gemini._`,
      data_used: { meters: summary.meterCount },
      timestamp: new Date().toISOString(),
    };
  }

  const ds: DataSource = {
    kind: 'demo',

    health: (signal) =>
      io(
        () => ({
          status: 'healthy',
          service: 'lem-demo',
          version: 'demo',
          timestamp: new Date().toISOString(),
          database_connected: true,
        }),
        signal,
      ),

    listMeters: (signal) => io(() => PROFILES.map((p) => p.meter), signal),

    getMeter: (meterId, signal) => io(() => PROFILES[indexOf(meterId)].meter, signal),

    getMeterStatus: (meterId, signal) =>
      io(() => {
        const i = indexOf(meterId);
        const last = lastReportAt(i, Date.now());
        const r = readingAt(i, last);
        return {
          meter_id: meterId,
          status: Date.now() - last <= 5 * 60_000 ? 'online' : 'offline',
          last_reading: new Date(last).toISOString(),
          firmware_version: r.firmware_version,
          uptime_seconds: r.uptime_seconds,
        };
      }, signal),

    latestReadings: (signal) => io(() => PROFILES.map((_, i) => readingAt(i, lastReportAt(i, Date.now()))), signal),

    history: ({ meterId, from, bucketMinutes }, signal) =>
      io(() => {
        const ids = meterId ? [meterId] : PROFILES.map((p) => p.meter.meter_id);
        const rows = ids.flatMap((id) => readingsBetween(indexOf(id), from.getTime(), Date.now(), 2000));
        return bucketReadings(rows, bucketMinutes * 60_000);
      }, signal),

    readings: ({ meterId, from, to, limit = 2000 }, signal) =>
      io(() => readingsBetween(indexOf(meterId), from.getTime(), (to ?? new Date()).getTime(), limit), signal),

    listAlerts: ({ meterId, activeOnly, limit = 100 }, signal) =>
      io(
        () =>
          alerts
            .filter((a) => (!meterId || a.meter_id === meterId) && (!activeOnly || !a.dismissed))
            .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
            .slice(0, limit),
        signal,
      ),

    acknowledgeAlert: (alertId) =>
      io(() => {
        const found = alerts.find((a) => a.id === alertId);
        if (!found) throw new AppError('not-found', `Alert ${alertId} not found`, { status: 404 });
        const at = new Date().toISOString();
        alerts = alerts.map((a) =>
          a.id === alertId ? { ...a, acknowledged: true, acknowledged_at: at, acknowledged_by: 'demo-user' } : a,
        );
      }),

    dismissAlert: (alertId) =>
      io(() => {
        const found = alerts.find((a) => a.id === alertId);
        if (!found) throw new AppError('not-found', `Alert ${alertId} not found`, { status: 404 });
        const at = new Date().toISOString();
        alerts = alerts.map((a) =>
          a.id === alertId ? { ...a, dismissed: true, dismissed_at: at, dismissed_by: 'demo-user' } : a,
        );
      }),

    getThreshold: (meterId, signal) =>
      io(() => {
        indexOf(meterId);
        return thresholds.get(meterId) ?? null;
      }, signal),

    saveThreshold: (meterId, input) =>
      io(() => {
        indexOf(meterId);
        const t: Threshold = { meter_id: meterId, ...input, updated_at: new Date().toISOString() };
        thresholds.set(meterId, t);
        return t;
      }),

    ask: (query, meterId, signal) =>
      io(() => {
        if (!query.trim() || query.length > ASSISTANT_MAX_QUERY) {
          throw new AppError('validation', `Query must be 1-${ASSISTANT_MAX_QUERY} characters`, { status: 400 });
        }
        return answer(query, meterId);
      }, signal),

    createRealtime(handlers: RealtimeHandlers): RealtimeConnection {
      let timer: ReturnType<typeof setInterval> | null = null;
      const emit = (m: RealtimeMessage) => handlers.onMessage(m);

      const tick = () => {
        const now = Date.now();
        PROFILES.forEach((p, i) => {
          if (p.silentForMs) return; // offline meters stay silent
          const r = readingAt(i, now);
          emit({ type: 'new_reading', timestamp: r.timestamp, data: r });

          const th = thresholds.get(p.meter.meter_id);
          if (!th) return;
          // Raise at most one open alert per meter + type, like a real alert
          // service with de-duplication would.
          const openOf = (type: Alert['alert_type']) =>
            alerts.some((a) => a.meter_id === p.meter.meter_id && a.alert_type === type && !a.dismissed);
          const raise = (type: Alert['alert_type'], measured: number, limit: number) => {
            const ts = new Date(now).toISOString();
            const alert: Alert = {
              id: nextAlertId++,
              meter_id: p.meter.meter_id,
              alert_type: type,
              measured_value: measured,
              threshold_value: limit,
              timestamp: ts,
              created_at: ts,
              acknowledged: false,
              dismissed: false,
            };
            alerts = [alert, ...alerts];
            emit({ type: 'alert', timestamp: ts, alert });
          };
          if (r.active_power > th.high_power_threshold && !openOf('HIGH_POWER')) {
            raise('HIGH_POWER', r.active_power, th.high_power_threshold);
          } else if (
            r.active_power > 1 &&
            r.power_factor < th.low_power_factor_threshold &&
            !openOf('LOW_POWER_FACTOR')
          ) {
            raise('LOW_POWER_FACTOR', r.power_factor, th.low_power_factor_threshold);
          }
        });
      };

      return {
        start() {
          if (timer) return;
          handlers.onState('connecting');
          setTimeout(() => {
            if (!timer) return;
            handlers.onState('open');
            emit({ type: 'connected', message: 'Connected to demo stream' });
          }, 300);
          timer = setInterval(tick, tickMs);
        },
        stop(reason) {
          if (timer) clearInterval(timer);
          timer = null;
          handlers.onState(reason === 'unmount' ? 'closed' : 'paused');
        },
      };
    },
  };
  return ds;
}
