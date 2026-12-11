/**
 * Owns the single realtime connection for the signed-in session and folds its
 * messages into the TanStack Query cache, so every screen updates without
 * knowing a socket exists.
 *
 * Lifecycle:
 *  app foreground + online  -> start()
 *  app background           -> stop('background')   (iOS suspends sockets anyway;
 *                                                     push notifications cover this gap)
 *  network lost             -> stop('offline')
 *  reconnect after any gap  -> invalidate latest readings + alerts, because
 *                              events sent while we were away are gone.
 */
import NetInfo from '@react-native-community/netinfo';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { useDataSource } from '@/data/data-source-provider';
import { qk } from '@/data/query-keys';
import type { ConnectionState } from '@/data/types';
import type { Alert, Reading, RealtimeMessage } from '@/domain/models';
import { alertSeverity, alertTitle } from '@/domain/rules';
import { logger } from '@/lib/logger';
import { getPreferences } from '@/state/preferences';
import { shouldNotify } from '@shared/notify-rules';
import { showToast } from '@/state/toasts';

const RealtimeContext = createContext<ConnectionState>('closed');

/** Cap per-range series kept in cache from live points, to bound memory. */
const MAX_LIVE_POINTS = 5_000;

export function RealtimeProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const ds = useDataSource();
  const qc = useQueryClient();
  const [state, setState] = useState<ConnectionState>('closed');
  const hadGap = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const kind = ds.kind;

    const applyReading = (partial: Partial<Reading> & { meter_id: string }) => {
      // Live frames from the backend can be partial; only fold complete readings
      // into the cache, otherwise just mark the data stale.
      const complete = typeof partial.timestamp === 'string' && typeof partial.active_power === 'number';
      if (!complete) {
        void qc.invalidateQueries({ queryKey: qk.latest(kind) });
        return;
      }
      const reading = partial as Reading;
      qc.setQueryData<Reading[]>(qk.latest(kind), (prev) => {
        if (!prev) return prev;
        const i = prev.findIndex((r) => r.meter_id === reading.meter_id);
        if (i < 0) return [...prev, reading];
        // Out-of-order frame: keep the newer one.
        if (prev[i].timestamp >= reading.timestamp) return prev;
        const next = prev.slice();
        next[i] = reading;
        return next;
      });
      // Append to any cached chart series for this meter.
      qc.getQueriesData<Reading[]>({ queryKey: [kind, 'readings', reading.meter_id] }).forEach(([key, data]) => {
        if (!data?.length) return;
        const last = data[data.length - 1];
        if (reading.timestamp <= last.timestamp) return;
        const next = [...data, reading];
        qc.setQueryData(key, next.length > MAX_LIVE_POINTS ? next.slice(-MAX_LIVE_POINTS) : next);
      });
    };

    const applyAlert = (alert: Partial<Alert> & { id: number }) => {
      void qc.invalidateQueries({ queryKey: qk.alerts(kind) });
      if (!alert.alert_type || !alert.meter_id) return;
      // Same rules as push (per-type switches, critical only, quiet hours).
      // The list still updates; only the interruption is suppressed.
      if (
        typeof alert.measured_value === 'number' &&
        typeof alert.threshold_value === 'number' &&
        !shouldNotify(
          { kind: alert.alert_type, measured: alert.measured_value, threshold: alert.threshold_value },
          getPreferences(),
          new Date().getHours(),
        )
      ) {
        return;
      }
      const severity =
        typeof alert.measured_value === 'number' && typeof alert.threshold_value === 'number'
          ? alertSeverity(alert as Alert)
          : 'warning';
      showToast({
        tone: severity === 'critical' ? 'critical' : 'warning',
        title: `${alertTitle(alert.alert_type)} · ${alert.meter_id}`,
        body: 'Tap to review',
        href: `/alert/${alert.id}`,
      });
      if (getPreferences().hapticsEnabled && Platform.OS !== 'web') {
        void Haptics.notificationAsync(
          severity === 'critical' ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Warning,
        );
      }
    };

    const onMessage = (m: RealtimeMessage) => {
      switch (m.type) {
        case 'new_reading':
          applyReading(m.data);
          break;
        case 'alert':
          applyAlert(m.alert);
          break;
        case 'alert_resolved':
          // Back in range: refresh lists so the alert shows as resolved. No toast.
          void qc.invalidateQueries({ queryKey: qk.alerts(kind) });
          break;
        default:
          break;
      }
    };

    const onState = (s: ConnectionState) => {
      setState(s);
      if (s === 'open' && hadGap.current) {
        hadGap.current = false;
        logger.info('realtime', 'resynced after gap');
        void qc.invalidateQueries({ queryKey: qk.latest(kind) });
        void qc.invalidateQueries({ queryKey: qk.alerts(kind) });
      }
      if (s === 'closed' || s === 'paused') hadGap.current = true;
    };

    const conn = ds.createRealtime({ onMessage, onState });
    let appActive = AppState.currentState === 'active' || Platform.OS === 'web';
    let online = true;
    const reconcile = () => (appActive && online ? conn.start() : conn.stop(appActive ? 'offline' : 'background'));
    reconcile();

    const appSub = AppState.addEventListener('change', (s) => {
      appActive = s === 'active';
      reconcile();
    });
    const netUnsub =
      Platform.OS === 'web'
        ? () => undefined
        : NetInfo.addEventListener((n) => {
            const next = Boolean(n.isConnected) && n.isInternetReachable !== false;
            if (next !== online) {
              online = next;
              reconcile();
            }
          });

    return () => {
      appSub.remove();
      netUnsub();
      conn.stop('unmount');
    };
  }, [ds, qc, enabled]);

  // Derived, not synced via setState: a disabled provider is always "closed".
  return <RealtimeContext.Provider value={enabled ? state : 'closed'}>{children}</RealtimeContext.Provider>;
}

export function useRealtimeState(): ConnectionState {
  return useContext(RealtimeContext);
}
