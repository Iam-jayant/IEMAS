import { FlashList } from '@shopify/flash-list';
import { useMemo, useState } from 'react';
import { RefreshControl } from 'react-native';

import { useAlertAction, useAlerts, useMeters } from '@/data/hooks';
import type { Alert } from '@/domain/models';
import { alertSeverity, type Severity } from '@/domain/rules';
import { AlertItem } from '@/features/alert-item';
import { severityLabel } from '@/features/components';
import { useNow } from '@/lib/use-now';
import { AppText, Button, GroupItem, Segmented } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, SkeletonList } from '@/ui/states';
import { space, useTheme } from '@/ui/theme';

type View_ = 'open' | 'history';
type Only = 'all' | Severity;

const ORDER: Severity[] = ['critical', 'warning', 'info'];

type Item = { type: 'header'; severity: Severity } | { type: 'alert'; alert: Alert; index: number; count: number };

export default function AlertsScreen() {
  const t = useTheme();
  const [view, setView] = useState<View_>('open');
  const [only, setOnly] = useState<Only>('all');
  const alerts = useAlerts({ activeOnly: view === 'open' });
  const meters = useMeters();
  const act = useAlertAction();
  const now = useNow();
  const [refreshing, setRefreshing] = useState(false);
  const nameOf = useMemo(() => new Map(meters.data?.map((m) => [m.meter_id, m.name]) ?? []), [meters.data]);

  const groups = useMemo(() => {
    const list = alerts.data ?? [];
    return ORDER.map((severity) => ({
      severity,
      list: list
        .filter((a) => alertSeverity(a) === severity)
        // Unacknowledged first, then newest.
        .sort((a, b) => Number(a.acknowledged) - Number(b.acknowledged) || b.timestamp.localeCompare(a.timestamp)),
    }));
  }, [alerts.data]);

  const items: Item[] = groups
    .filter((g) => g.list.length && (only === 'all' || g.severity === only))
    .flatMap((g) => [
      { type: 'header' as const, severity: g.severity },
      ...g.list.map((alert, index) => ({ type: 'alert' as const, alert, index, count: g.list.length })),
    ]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await alerts.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const total = alerts.data?.length ?? 0;
  const unacked = (alerts.data ?? []).filter((a) => !a.acknowledged && !a.dismissed).length;
  const count = (severity: Severity) => groups.find((g) => g.severity === severity)!.list.length;

  return (
    <Screen
      title="Alerts"
      subtitle={view === 'history' ? 'Last 200 alerts' : unacked ? `${unacked} need action` : 'Nothing needs action'}
      right={
        <Button
          variant="ghost"
          compact
          label={view === 'open' ? 'History' : 'Open only'}
          onPress={() => setView(view === 'open' ? 'history' : 'open')}
        />
      }
      scroll={false}
      contentStyle={{ paddingBottom: 0, gap: space.md }}>
      <Segmented
        accessibilityLabel="Severity"
        value={only}
        onChange={setOnly}
        options={[
          { value: 'all', label: `All ${total}` },
          { value: 'critical', label: `Critical ${count('critical')}` },
          { value: 'warning', label: `Warning ${count('warning')}` },
          { value: 'info', label: `Minor ${count('info')}` },
        ]}
      />
      {alerts.isPending ? (
        <SkeletonList rows={6} />
      ) : alerts.isError && !alerts.data ? (
        <ErrorState error={alerts.error} onRetry={() => alerts.refetch()} retrying={alerts.isFetching} />
      ) : (
        <FlashList
          data={items}
          keyExtractor={(i) => (i.type === 'header' ? `h-${i.severity}` : String(i.alert.id))}
          getItemType={(i) => i.type}
          renderItem={({ item }) =>
            item.type === 'header' ? (
              <AppText
                variant="label"
                tone="faint"
                accessibilityRole="header"
                style={{ paddingTop: space.lg, paddingBottom: space.sm, paddingHorizontal: space.lg }}>
                {severityLabel[item.severity]}
              </AppText>
            ) : (
              <GroupItem index={item.index} count={item.count}>
                <AlertItem
                  alert={item.alert}
                  meterName={nameOf.get(item.alert.meter_id)}
                  now={now}
                  onAcknowledge={(id) => act.mutate({ id, action: 'acknowledge' })}
                />
              </GroupItem>
            )
          }
          contentContainerStyle={{ paddingBottom: space.xxxl * 2 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.c.textFaint} />}
          ListEmptyComponent={
            <EmptyState
              title={
                only !== 'all' && total
                  ? 'None at this severity'
                  : view === 'open'
                    ? 'Nothing needs action'
                    : 'No alerts yet'
              }
              body={
                view === 'open'
                  ? 'New alerts appear here as they happen.'
                  : 'Alerts are raised when a meter crosses its power or power factor threshold'
              }
            />
          }
        />
      )}
    </Screen>
  );
}
