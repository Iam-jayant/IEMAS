/**
 * React Query hooks. Screens import from here only.
 */
import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';

import type { Alert, ThresholdInput, TimeRange } from '@/domain/models';
import { rangeStart } from '@/domain/rules';
import { userMessage } from '@/lib/errors';
import { showToast } from '@/state/toasts';

import { useDataSource } from './data-source-provider';
import { qk } from './query-keys';

/** ~1 point per screen pixel is plenty for a phone chart. */
const RANGE_LIMIT: Record<TimeRange, number> = { '1h': 360, '6h': 720, '24h': 1440, '7d': 2016 };

export function useHealth() {
  const ds = useDataSource();
  return useQuery({
    queryKey: qk.health(ds.kind),
    queryFn: ({ signal }) => ds.health(signal),
    staleTime: 60_000,
    retry: 1,
  });
}

export function useMeters() {
  const ds = useDataSource();
  return useQuery({
    queryKey: qk.meters(ds.kind),
    queryFn: ({ signal }) => ds.listMeters(signal),
    staleTime: 5 * 60_000, // meter registry rarely changes
  });
}

export function useMeter(meterId: string) {
  const ds = useDataSource();
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.meter(ds.kind, meterId),
    queryFn: ({ signal }) => ds.getMeter(meterId, signal),
    // Instant detail screen: seed from the list we already have.
    initialData: () =>
      qc.getQueryData<{ meter_id: string }[]>(qk.meters(ds.kind))?.find((m) => m.meter_id === meterId) as never,
    staleTime: 5 * 60_000,
    enabled: Boolean(meterId),
  });
}

export function useMeterStatus(meterId: string) {
  const ds = useDataSource();
  return useQuery({
    queryKey: qk.meterStatus(ds.kind, meterId),
    queryFn: ({ signal }) => ds.getMeterStatus(meterId, signal),
    refetchInterval: 60_000,
  });
}

export function useLatestReadings() {
  const ds = useDataSource();
  return useQuery({
    queryKey: qk.latest(ds.kind),
    queryFn: ({ signal }) => ds.latestReadings(signal),
    // Realtime keeps this fresh; polling is the fallback if the socket is down.
    refetchInterval: 30_000,
  });
}

export function useReadings(meterId: string, range: TimeRange) {
  const ds = useDataSource();
  return useQuery({
    queryKey: qk.readings(ds.kind, meterId, range),
    queryFn: ({ signal }) => ds.readings({ meterId, from: rangeStart(range), limit: RANGE_LIMIT[range] }, signal),
    // Keep the old chart on screen while the new range loads (no flash to empty).
    placeholderData: keepPreviousData,
    staleTime: range === '7d' ? 5 * 60_000 : 30_000,
  });
}

/**
 * Bucketed history since `from`. `from` should be stable for a while (start of
 * day, or rounded to the bucket) or every render would be a new request.
 */
export function useHistory(from: number, bucketMinutes: number, meterId?: string) {
  const ds = useDataSource();
  return useQuery({
    queryKey: qk.history(ds.kind, meterId ?? '*', `${from}/${bucketMinutes}`),
    queryFn: ({ signal }) => ds.history({ meterId, from: new Date(from), bucketMinutes }, signal),
    refetchInterval: 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useThresholds(meterIds: string[]) {
  const ds = useDataSource();
  const results = useQueries({
    queries: meterIds.map((id) => ({
      queryKey: qk.threshold(ds.kind, id),
      queryFn: ({ signal }: { signal: AbortSignal }) => ds.getThreshold(id, signal),
      staleTime: 5 * 60_000,
    })),
  });
  return new Map(meterIds.map((id, i) => [id, results[i]?.data?.high_power_threshold ?? null]));
}

export function useAlerts(filter: { meterId?: string; activeOnly?: boolean } = {}) {
  const ds = useDataSource();
  return useQuery({
    queryKey: qk.alertList(ds.kind, filter),
    queryFn: ({ signal }) => ds.listAlerts({ ...filter, limit: 200 }, signal),
    refetchInterval: 60_000,
  });
}

/** Single alert, looked up from the cached list (the API has GET /alerts/{id}
 * but alerts arrive via the list or a push payload, so the list is warm). */
export function useAlert(alertId: number) {
  const q = useAlerts();
  return { ...q, data: q.data?.find((a) => a.id === alertId) };
}

type AlertAction = 'acknowledge' | 'dismiss';

export function useAlertAction() {
  const ds = useDataSource();
  const qc = useQueryClient();
  const key = qk.alerts(ds.kind);

  return useMutation({
    mutationFn: ({ id, action }: { id: number; action: AlertAction }) =>
      action === 'acknowledge' ? ds.acknowledgeAlert(id) : ds.dismissAlert(id),

    // Optimistic: the row updates on tap, not after a round trip on a slow
    // factory Wi-Fi. Snapshot every cached alert list so we can roll back.
    onMutate: async ({ id, action }) => {
      await qc.cancelQueries({ queryKey: key });
      const snapshot = qc.getQueriesData<Alert[]>({ queryKey: key });
      const now = new Date().toISOString();
      snapshot.forEach(([k, list]) => {
        if (!list) return;
        qc.setQueryData<Alert[]>(
          k,
          list.map((a) =>
            a.id !== id
              ? a
              : action === 'acknowledge'
                ? { ...a, acknowledged: true, acknowledged_at: now }
                : { ...a, acknowledged: true, dismissed: true, dismissed_at: now },
          ),
        );
      });
      return { snapshot };
    },
    onError: (error, _vars, ctx) => {
      ctx?.snapshot.forEach(([k, list]: [QueryKey, Alert[] | undefined]) => qc.setQueryData(k, list));
      const m = userMessage(error);
      showToast({ tone: 'critical', title: 'Could not update alert', body: m.body });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useThreshold(meterId: string) {
  const ds = useDataSource();
  return useQuery({
    queryKey: qk.threshold(ds.kind, meterId),
    queryFn: ({ signal }) => ds.getThreshold(meterId, signal),
    staleTime: 5 * 60_000,
  });
}

export function useSaveThreshold(meterId: string) {
  const ds = useDataSource();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ThresholdInput) => ds.saveThreshold(meterId, input),
    onSuccess: (saved) => {
      qc.setQueryData(qk.threshold(ds.kind, meterId), saved);
      showToast({ tone: 'success', title: 'Thresholds saved' });
    },
  });
}

export function useAsk() {
  const ds = useDataSource();
  return useMutation({
    mutationFn: ({ query, meterId }: { query: string; meterId?: string }) => ds.ask(query, meterId),
    retry: false, // LLM calls are slow and not free; let the user retry explicitly
  });
}
