import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { useAlerts, useFleetLoad, useLatestReadings, useMeters } from '@/data/hooks';
import { connectivityOf, summarizeFleet } from '@/domain/rules';
import { AlertRow, RankRow, StatStrip } from '@/features/components';
import { formatPf, formatPower, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { LineChart } from '@/ui/line-chart';
import { AppText, Button, Group, LiveDot, Row, Section } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, Skeleton, SkeletonList } from '@/ui/states';
import { space } from '@/ui/theme';

/** "381 kW" → ["381", "kW"] so the unit can sit smaller next to the figure. */
function splitUnit(s: string): [string, string] {
  const i = s.lastIndexOf(' ');
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)];
}

export default function OverviewScreen() {
  const meters = useMeters();
  const latest = useLatestReadings();
  const openAlerts = useAlerts({ activeOnly: true });
  const now = useNow();

  const meterIds = useMemo(() => meters.data?.map((m) => m.meter_id) ?? [], [meters.data]);
  const nameOf = useMemo(() => new Map(meters.data?.map((m) => [m.meter_id, m.name]) ?? []), [meters.data]);
  const summary = useMemo(() => summarizeFleet(meterIds, latest.data ?? [], now), [meterIds, latest.data, now]);
  const fleet = useFleetLoad(meterIds, '24h');

  const topConsumers = useMemo(
    () =>
      (latest.data ?? [])
        .filter((r) => connectivityOf(r.timestamp, now) === 'online')
        .sort((a, b) => b.active_power - a.active_power)
        .slice(0, 5),
    [latest.data, now],
  );
  const newest = latest.data?.reduce<string | null>((acc, r) => (!acc || r.timestamp > acc ? r.timestamp : acc), null);
  const unacked = (openAlerts.data ?? []).filter((a) => !a.acknowledged);

  const refresh = () => Promise.all([meters.refetch(), latest.refetch(), openAlerts.refetch()]);
  const subtitle = new Date(now).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  if (meters.isPending || (latest.isPending && !latest.data)) {
    return (
      <Screen title="Overview" subtitle={subtitle}>
        <Skeleton height={56} width="60%" />
        <Skeleton height={160} />
        <SkeletonList rows={4} />
      </Screen>
    );
  }
  if (meters.isError && !meters.data) {
    return (
      <Screen title="Overview" subtitle={subtitle} onRefresh={refresh}>
        <ErrorState error={meters.error} onRetry={() => meters.refetch()} retrying={meters.isFetching} />
      </Screen>
    );
  }
  if (meterIds.length === 0) {
    return (
      <Screen title="Overview" subtitle={subtitle} onRefresh={refresh}>
        <EmptyState
          title="No meters registered"
          body="Meters appear here once an ESP32 gateway posts its first reading."
        />
      </Screen>
    );
  }

  const pf = summary.averagePowerFactor;
  const [figure, unit] = splitUnit(formatPower(summary.totalActivePowerKw));

  return (
    <Screen title="Overview" subtitle={subtitle} onRefresh={refresh}>
      {/* The moment: plant load now, over today's trace */}
      <View style={{ gap: space.md }}>
        <View style={{ gap: space.xs, paddingHorizontal: space.xs }}>
          <Row style={{ gap: space.sm }}>
            <LiveDot />
            <AppText variant="caption" tone="faint">
              Plant load · {summary.onlineCount} of {summary.meterCount} meters reporting
              {newest ? ` · ${formatRelative(newest, now)}` : ''}
            </AppText>
          </Row>
          <Row style={{ alignItems: 'baseline', gap: space.sm }}>
            <AppText
              variant="hero"
              numeric
              accessibilityLabel={`Plant load now ${formatPower(summary.totalActivePowerKw)}`}>
              {figure}
            </AppText>
            <AppText variant="display" tone="faint" style={{ fontSize: 24 }}>
              {unit}
            </AppText>
          </Row>
        </View>
        {fleet.isPending && fleet.series.length < 2 ? (
          <Skeleton height={150} />
        ) : fleet.series.length >= 2 ? (
          <LineChart points={fleet.series} height={150} format={formatPower} label="Plant load, last 24 hours" live />
        ) : null}
      </View>

      <StatStrip
        items={[
          {
            label: 'Online',
            value: `${summary.onlineCount}/${summary.meterCount}`,
            sub: summary.offlineCount ? `${summary.offlineCount} silent` : 'All reporting',
          },
          {
            label: 'Power factor',
            value: formatPf(pf),
            sub: pf == null ? 'No load' : pf < 0.9 ? 'Target 0.90' : 'On target',
            tone: pf != null && pf < 0.85 ? 'critical' : 'default',
          },
          {
            label: 'Open alerts',
            value: String(unacked.length),
            sub: unacked.length ? 'Need action' : 'All clear',
          },
        ]}
      />

      <Section
        title="Needs attention"
        action={
          unacked.length > 3 ? (
            <Button variant="ghost" compact label={`All ${unacked.length}`} onPress={() => router.push('/alerts')} />
          ) : undefined
        }>
        {openAlerts.isError && !openAlerts.data ? (
          <Group inset>
            <AppText tone="muted">Could not load alerts</AppText>
          </Group>
        ) : unacked.length === 0 ? (
          <Group inset>
            <AppText tone="muted">Every meter is inside its thresholds</AppText>
          </Group>
        ) : (
          <Group>
            {unacked.slice(0, 3).map((a) => (
              <AlertRow key={a.id} alert={a} meterName={nameOf.get(a.meter_id)} now={now} />
            ))}
          </Group>
        )}
      </Section>

      <Section title="Top consumers">
        <Group>
          {topConsumers.length === 0 ? (
            <View style={{ padding: space.lg }}>
              <AppText tone="muted">No meter is drawing load right now</AppText>
            </View>
          ) : (
            topConsumers.map((r, i) => (
              <RankRow
                key={r.meter_id}
                lead={i === 0}
                label={nameOf.get(r.meter_id) ?? r.meter_id}
                value={formatPower(r.active_power)}
                fraction={topConsumers[0].active_power > 0 ? r.active_power / topConsumers[0].active_power : 0}
              />
            ))
          )}
        </Group>
      </Section>
    </Screen>
  );
}
