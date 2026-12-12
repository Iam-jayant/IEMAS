import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { useAlerts, useHistory, useLatestReadings, useMeters, useThresholds } from '@/data/hooks';
import { DAY, energyKwh, plantLoad, shiftEnergy, startOfDay } from '@/domain/history';
import { summarizeFleet } from '@/domain/rules';
import { AlertRow, StatStrip } from '@/features/components';
import { MachineBoard } from '@/features/machine-board';
import { formatEnergy, formatPct, formatPower, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { LoadProfile } from '@/ui/charts/load-profile';
import { AppText, Button, Group, LiveDot, Row, Section } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, Skeleton, SkeletonList } from '@/ui/states';
import { space } from '@/ui/theme';

/** "381 kW" → ["381", "kW"] so the unit can sit smaller next to the figure. */
function splitUnit(s: string): [string, string] {
  const i = s.lastIndexOf(' ');
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)];
}

const BUCKET_MIN = 15;
const BUCKET_MS = BUCKET_MIN * 60_000;
const SHIFT_HOURS = { A: '06 to 14', B: '14 to 22', C: '22 to 06' } as const;

export default function OverviewScreen() {
  const meters = useMeters();
  const latest = useLatestReadings();
  const openAlerts = useAlerts({ activeOnly: true });
  const now = useNow();

  const meterIds = useMemo(() => meters.data?.map((m) => m.meter_id) ?? [], [meters.data]);
  const nameOf = useMemo(() => new Map(meters.data?.map((m) => [m.meter_id, m.name]) ?? []), [meters.data]);
  const summary = useMemo(() => summarizeFleet(meterIds, latest.data ?? [], now), [meterIds, latest.data, now]);
  const dayStart = startOfDay(now);
  // Yesterday and today in one request; yesterday is drawn behind today.
  const history = useHistory(dayStart - DAY, BUCKET_MIN);
  const limits = useThresholds(meterIds);

  const day = useMemo(() => {
    const load = plantLoad(history.data ?? []);
    const today = load.filter((p) => p.t >= dayStart);
    const yesterday = load.filter((p) => p.t < dayStart).map((p) => ({ t: p.t + DAY, v: p.v }));
    const kwh = (pts: typeof load) =>
      energyKwh(
        pts.filter((p) => p.t < now).map((p) => ({ t: p.t, kw: p.v })),
        BUCKET_MS,
        now,
      );
    return {
      today,
      yesterday,
      energy: kwh(today),
      // Up to the same time yesterday, so a morning is not compared with a whole day.
      before: kwh(yesterday),
      shifts: shiftEnergy(today, BUCKET_MS, dayStart, now),
      points: (history.data ?? []).filter((p) => p.t >= dayStart),
    };
  }, [history.data, dayStart, now]);
  const newest = latest.data?.reduce<string | null>((acc, r) => (!acc || r.timestamp > acc ? r.timestamp : acc), null);
  const unacked = (openAlerts.data ?? []).filter((a) => !a.acknowledged);

  const refresh = () => Promise.all([meters.refetch(), latest.refetch(), openAlerts.refetch(), history.refetch()]);
  const subtitle = new Date(now).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  if (meters.isPending || (latest.isPending && !latest.data)) {
    return (
      <Screen title="Overview" subtitle={subtitle}>
        <Skeleton height={56} width="60%" />
        <Skeleton height={190} />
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

  const [figure, unit] = splitUnit(formatEnergy(day.energy));
  const change = day.before > 0 ? ((day.energy - day.before) / day.before) * 100 : null;

  return (
    <Screen title="Overview" subtitle={subtitle} onRefresh={refresh}>
      {/* The moment: energy used so far today, over the shape of the day */}
      <View style={{ gap: space.lg }}>
        <View style={{ gap: space.xs, paddingHorizontal: space.xs }}>
          <AppText variant="caption" tone="muted">
            Energy used today
          </AppText>
          <Row style={{ alignItems: 'baseline', gap: space.sm }}>
            <AppText variant="hero" numeric accessibilityLabel={`Energy used today ${formatEnergy(day.energy)}`}>
              {figure}
            </AppText>
            <AppText variant="display" tone="faint" style={{ fontSize: 24 }}>
              {unit}
            </AppText>
          </Row>
          {change != null ? (
            <AppText variant="caption" tone={change > 8 ? 'warn' : 'muted'}>
              {formatPct(Math.abs(change))} {change >= 0 ? 'more' : 'less'} than by this time yesterday
            </AppText>
          ) : null}
          <Row style={{ gap: space.sm }}>
            <LiveDot />
            <AppText variant="caption" tone="faint">
              {formatPower(summary.totalActivePowerKw)} now, {summary.onlineCount} of {summary.meterCount} meters
              reporting{newest ? `, ${formatRelative(newest, now)}` : ''}
            </AppText>
          </Row>
        </View>
        {history.isPending && !history.data ? (
          <Skeleton height={190} />
        ) : history.isError && !history.data ? (
          <ErrorState error={history.error} onRetry={() => history.refetch()} retrying={history.isFetching} />
        ) : (
          <LoadProfile today={day.today} yesterday={day.yesterday} dayStart={dayStart} bucketMs={BUCKET_MS} />
        )}
        <StatStrip
          items={day.shifts.map((sh) => ({
            label: `Shift ${sh.name}`,
            value: sh.started ? formatEnergy(sh.kwh) : '—',
            sub: SHIFT_HOURS[sh.name],
          }))}
        />
      </View>

      <MachineBoard
        meterIds={meterIds}
        nameOf={nameOf}
        points={day.points}
        limits={limits}
        dayStart={dayStart}
        bucketMs={BUCKET_MS}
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
    </Screen>
  );
}
