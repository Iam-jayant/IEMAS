import { FlashList } from '@shopify/flash-list';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { useAlertAction, useAlerts, useMeters } from '@/data/hooks';
import type { Alert } from '@/domain/models';
import { alertSeverity, type Severity } from '@/domain/rules';
import { AlertCard, severityIcon } from '@/features/alert-card';
import { severityLabel } from '@/features/components';
import { useNow } from '@/lib/use-now';
import { Icon } from '@/ui/icon';
import { AppText, Row, Segmented, tap } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, SkeletonList } from '@/ui/states';
import { radius, space, toneColor, useTheme } from '@/ui/theme';

type View_ = 'open' | 'all';

const ORDER: Severity[] = ['critical', 'warning', 'info'];
const TONE = { critical: 'critical', warning: 'warn', info: 'info' } as const;

type Item = { type: 'header'; severity: Severity; count: number } | { type: 'alert'; alert: Alert };

export default function AlertsScreen() {
  const t = useTheme();
  const [view, setView] = useState<View_>('open');
  const [only, setOnly] = useState<Severity | null>(null);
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
    .filter((g) => g.list.length && (!only || g.severity === only))
    .flatMap((g) => [
      { type: 'header' as const, severity: g.severity, count: g.list.length },
      ...g.list.map((alert) => ({ type: 'alert' as const, alert })),
    ]);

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
      contentStyle={{ paddingBottom: 0, gap: space.md }}>
      <Segmented
        accessibilityLabel="Alert view"
        value={view}
        onChange={setView}
        options={[
          { value: 'open', label: 'Open' },
          { value: 'all', label: 'History' },
        ]}
      />
      {/* Counts by severity, which also filter the list. */}
      <Row style={{ gap: space.sm }}>
        {groups.map((g) => {
          const selected = only === g.severity;
          const color = toneColor(t, TONE[g.severity]);
          return (
            <Pressable
              key={g.severity}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${g.list.length} ${severityLabel[g.severity]}. ${selected ? 'Showing only these' : 'Show only these'}`}
              onPress={() => {
                tap();
                setOnly(selected ? null : g.severity);
              }}
              style={[
                styles.tile,
                {
                  backgroundColor: selected ? color.bg : t.c.surface,
                  borderColor: selected ? color.fg : 'transparent',
                },
              ]}>
              <Row style={{ gap: space.xs }}>
                <Icon
                  as={severityIcon[g.severity]}
                  tone={g.severity === 'critical' ? 'critical' : g.severity === 'warning' ? 'warn' : 'muted'}
                  size={16}
                />
                <AppText variant="caption" tone="muted" numberOfLines={1}>
                  {severityLabel[g.severity]}
                </AppText>
              </Row>
              <AppText variant="title" numeric style={{ fontSize: 26, lineHeight: 30 }}>
                {g.list.length}
              </AppText>
            </Pressable>
          );
        })}
      </Row>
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
              <AppText variant="heading" accessibilityRole="header" style={styles.header}>
                {severityLabel[item.severity]}
                <AppText variant="caption" tone="faint">
                  {'  '}
                  {item.count}
                </AppText>
              </AppText>
            ) : (
              <View style={{ paddingBottom: space.md }}>
                <AlertCard
                  alert={item.alert}
                  meterName={nameOf.get(item.alert.meter_id)}
                  now={now}
                  onAcknowledge={(id) => act.mutate({ id, action: 'acknowledge' })}
                />
              </View>
            )
          }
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

const styles = StyleSheet.create({
  tile: { flex: 1, borderRadius: radius.lg, borderWidth: 1.5, padding: space.md, gap: space.xs },
  header: { paddingVertical: space.sm },
});
