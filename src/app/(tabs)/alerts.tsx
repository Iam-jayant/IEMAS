import { FlashList } from '@shopify/flash-list';
import { useMemo, useState } from 'react';
import { RefreshControl } from 'react-native';

import { AlertRow } from '@/features/components';
import { useAlerts, useMeters } from '@/data/hooks';
import { alertSeverity } from '@/domain/rules';
import { useNow } from '@/lib/use-now';
import { GroupItem, Segmented } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, SkeletonList } from '@/ui/states';
import { space, useTheme } from '@/ui/theme';

type View_ = 'open' | 'all';

const SEVERITY_RANK = { critical: 0, warning: 1, info: 2 } as const;

export default function AlertsScreen() {
  const t = useTheme();
  const [view, setView] = useState<View_>('open');
  const alerts = useAlerts({ activeOnly: view === 'open' });
  const meters = useMeters();
  const now = useNow();
  const [refreshing, setRefreshing] = useState(false);
  const nameOf = useMemo(() => new Map(meters.data?.map((m) => [m.meter_id, m.name]) ?? []), [meters.data]);

  const rows = useMemo(() => {
    const list = alerts.data ?? [];
    if (view === 'all') return list;
    // Open view = triage order: unacknowledged first, then severity, then newest.
    return list.slice().sort((a, b) => {
      if (a.acknowledged !== b.acknowledged) return a.acknowledged ? 1 : -1;
      const s = SEVERITY_RANK[alertSeverity(a)] - SEVERITY_RANK[alertSeverity(b)];
      return s || b.timestamp.localeCompare(a.timestamp);
    });
  }, [alerts.data, view]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await alerts.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const unacked = (alerts.data ?? []).filter((a) => !a.acknowledged && !a.dismissed).length;

  return (
    <Screen
      title="Alerts"
      subtitle={view === 'open' ? (unacked ? `${unacked} need action` : 'Nothing needs action') : 'Last 200 alerts'}
      scroll={false}
      contentStyle={{ paddingBottom: 0 }}>
      <Segmented
        accessibilityLabel="Alert view"
        value={view}
        onChange={setView}
        options={[
          { value: 'open', label: 'Open' },
          { value: 'all', label: 'History' },
        ]}
      />
      {alerts.isPending ? (
        <SkeletonList rows={6} />
      ) : alerts.isError && !alerts.data ? (
        <ErrorState error={alerts.error} onRetry={() => alerts.refetch()} retrying={alerts.isFetching} />
      ) : (
        <FlashList
          data={rows}
          keyExtractor={(a) => String(a.id)}
          renderItem={({ item, index }) => (
            <GroupItem index={index} count={rows.length}>
              <AlertRow alert={item} meterName={nameOf.get(item.meter_id)} now={now} />
            </GroupItem>
          )}
          contentContainerStyle={{ paddingBottom: space.xxxl * 2 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.c.textFaint} />}
          ListEmptyComponent={
            <EmptyState
              title={view === 'open' ? 'Nothing needs action' : 'No alerts yet'}
              body={
                view === 'open'
                  ? 'Every meter is inside its thresholds. New alerts appear here as they happen.'
                  : 'Alerts are raised when a meter crosses its power or power factor threshold'
              }
            />
          }
        />
      )}
    </Screen>
  );
}
