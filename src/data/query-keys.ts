/**
 * Query key factory. Every key starts with the data source kind so switching
 * between demo and live can never show demo numbers as if they were real
 * (and vice versa), even with a persisted cache.
 */
import type { TimeRange } from '@/domain/models';

import type { DataSourceKind } from './types';

export const qk = {
  all: (s: DataSourceKind) => [s] as const,
  health: (s: DataSourceKind) => [s, 'health'] as const,
  meters: (s: DataSourceKind) => [s, 'meters'] as const,
  meter: (s: DataSourceKind, id: string) => [s, 'meters', id] as const,
  meterStatus: (s: DataSourceKind, id: string) => [s, 'meters', id, 'status'] as const,
  latest: (s: DataSourceKind) => [s, 'readings', 'latest'] as const,
  readings: (s: DataSourceKind, id: string, range: TimeRange) => [s, 'readings', id, range] as const,
  history: (s: DataSourceKind, id: string, range: string) => [s, 'history', id, range] as const,
  alerts: (s: DataSourceKind) => [s, 'alerts'] as const,
  alertList: (s: DataSourceKind, filter: { meterId?: string; activeOnly?: boolean }) =>
    [s, 'alerts', 'list', filter.meterId ?? '*', filter.activeOnly ? 'open' : 'all'] as const,
  threshold: (s: DataSourceKind, id: string) => [s, 'thresholds', id] as const,
};
