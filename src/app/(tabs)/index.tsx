import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAlertAction, useAlerts, useHistory, useLatestReadings, useMeters, useThresholds } from '@/data/hooks';
import {
  DAY,
  HOUR,
  energyKwh,
  plantLoad,
  referenceKw,
  shiftEnergy,
  startOfDay,
  stateOf,
  stateTotals,
} from '@/domain/history';
import { summarizeFleet } from '@/domain/rules';
import { AlertCard } from '@/features/alert-card';
import { Chips, DayStrip } from '@/features/home-filters';
import { MachineBoard } from '@/features/machine-board';
import { formatEnergy, formatMoney, formatPct, formatPower, formatTime } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { usePreferences } from '@/state/preferences';
import { EnergyBars, type EnergyBar } from '@/ui/charts/energy-bars';
import { LoadProfile } from '@/ui/charts/load-profile';
import { AppText, Button, Group, LiveDot, Row, Section, Segmented } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, Skeleton, SkeletonList } from '@/ui/states';
import { space, useTheme } from '@/ui/theme';

const BUCKET_MIN = 15;
const BUCKET_MS = BUCKET_MIN * 60_000;
const SHIFT_HOURS = { A: '06 to 14', B: '14 to 22', C: '22 to 06' } as const;

type ChartMode = 'load' | 'energy';

export default function HomeScreen() {
  const t = useTheme();
  const meters = useMeters();
  const latest = useLatestReadings();
  const openAlerts = useAlerts({ activeOnly: true });
  const act = useAlertAction();
  const now = useNow();
  const { tariffPerKwh } = usePreferences();

  const [offset, setOffset] = useState(0);
  const [machine, setMachine] = useState('all');
  const [chart, setChart] = useState<ChartMode>('load');

  const meterIds = useMemo(() => meters.data?.map((m) => m.meter_id) ?? [], [meters.data]);
  const nameOf = useMemo(() => new Map(meters.data?.map((m) => [m.meter_id, m.name]) ?? []), [meters.data]);
  const summary = useMemo(() => summarizeFleet(meterIds, latest.data ?? [], now), [meterIds, latest.data, now]);
  const limits = useThresholds(meterIds);

  const todayStart = startOfDay(now);
  const dayStart = todayStart - offset * DAY;
  const isToday = offset === 0;
  const end = isToday ? now : dayStart + DAY;
  // The chosen day and the one before it, which is drawn behind it.
  const history = useHistory(dayStart - DAY, BUCKET_MIN);

  const day = useMemo(() => {
    const all = (history.data ?? []).filter((p) => machine === 'all' || p.meterId === machine);
    const points = all.filter((p) => p.t >= dayStart && p.t < dayStart + DAY);
    const before = all.filter((p) => p.t >= dayStart - DAY && p.t < dayStart);
    const load = plantLoad(points);
    const previous = plantLoad(before).map((p) => ({ t: p.t + DAY, v: p.v }));
    const kwh = (pts: typeof load) =>
      energyKwh(
        pts.filter((p) => p.t < end).map((p) => ({ t: p.t, kw: p.v })),
        BUCKET_MS,
        end,
      );

    let idle = 0;
    const hours = new Map<number, EnergyBar>();
    for (const id of new Set(points.map((p) => p.meterId))) {
      const mine = points.filter((p) => p.meterId === id);
      const reference = referenceKw(mine, limits.get(id));
      idle += stateTotals(mine, reference, BUCKET_MS, end).kwh.idle;
      for (const p of mine) {
        const key = Math.floor((p.t - dayStart) / HOUR);
        const bar = hours.get(key) ?? { key, label: `${String(key).padStart(2, '0')}:00`, working: 0, idle: 0 };
        const used = p.kw * (Math.max(0, Math.min(BUCKET_MS, end - p.t)) / HOUR);
        if (stateOf(p.kw, reference) === 'running') bar.working += used;
        else bar.idle += used;
        hours.set(key, bar);
      }
    }

    let peak: { t: number; v: number } | undefined;
    for (const p of load) if (!peak || p.v > peak.v) peak = p;

    return {
      load,
      previous,
      points,
      idle,
      peak,
      energy: kwh(load),
      // Up to the same time of day, so a morning is not compared with a whole day.
      before: kwh(previous),
      bars: [...hours.values()].sort((a, b) => a.key - b.key),
      shifts: shiftEnergy(load, BUCKET_MS, dayStart, end),
    };
  }, [history.data, machine, dayStart, end, limits]);

  const unacked = (openAlerts.data ?? []).filter(
    (a) => !a.acknowledged && (machine === 'all' || a.meter_id === machine),
  );

  const refresh = () => Promise.all([meters.refetch(), latest.refetch(), openAlerts.refetch(), history.refetch()]);

  const date = new Date(dayStart);
  const title = isToday
    ? 'Today'
    : offset === 1
      ? 'Yesterday'
      : date.toLocaleDateString(undefined, { weekday: 'long' });
  const subtitle = date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

  if (meters.isPending) {
    return (
      <Screen title={title} subtitle={subtitle}>
        <Skeleton height={52} />
        <Skeleton height={120} />
        <SkeletonList rows={4} />
      </Screen>
    );
  }
  if (meters.isError && !meters.data) {
    return (
      <Screen title={title} subtitle={subtitle} onRefresh={refresh}>
        <ErrorState error={meters.error} onRetry={() => meters.refetch()} retrying={meters.isFetching} />
      </Screen>
    );
  }
  if (meterIds.length === 0) {
    return (
      <Screen title={title} subtitle={subtitle} onRefresh={refresh}>
        <EmptyState title="No meters registered" body="Meters appear here once a gateway posts its first reading." />
      </Screen>
    );
  }

  const change = day.before > 0 ? ((day.energy - day.before) / day.before) * 100 : null;
  const loading = history.isPending || history.isPlaceholderData;
  const share = day.energy > 0 ? (day.idle / day.energy) * 100 : 0;
  const biggestShift = Math.max(0.001, ...day.shifts.map((s) => s.kwh));
  const picked = latest.data?.find((r) => r.meter_id === machine);

  return (
    <Screen title={title} subtitle={subtitle} onRefresh={refresh}>
      <View style={{ gap: space.md }}>
        <DayStrip todayStart={todayStart} offset={offset} onChange={setOffset} />
        <Chips
          label="Machine"
          value={machine}
          onChange={setMachine}
          options={[
            { value: 'all', label: 'All machines' },
            ...meterIds.map((id) => ({ value: id, label: nameOf.get(id) ?? id })),
          ]}
        />
      </View>

      {history.isError && !history.data ? (
        <ErrorState error={history.error} onRetry={() => history.refetch()} retrying={history.isFetching} />
      ) : (
        <View style={{ gap: space.md, opacity: loading ? 0.5 : 1 }}>
          {/* Money first: it is what the plant is paying for this day. */}
          <Group inset style={{ gap: space.xs }}>
            <AppText variant="caption" tone="faint">
              {isToday ? 'Estimated cost so far' : 'Estimated cost'}
            </AppText>
            <AppText
              variant="hero"
              numeric
              accessibilityLabel={`Estimated cost ${formatMoney(day.energy * tariffPerKwh)}`}>
              {formatMoney(day.energy * tariffPerKwh)}
            </AppText>
            <AppText variant="caption" tone={change != null && change > 8 ? 'warn' : 'muted'}>
              {change == null
                ? 'Nothing to compare with from the day before'
                : `${formatPct(Math.abs(change))} ${change >= 0 ? 'more' : 'less'} than the day before${isToday ? ' at this time' : ''}`}
            </AppText>
            {isToday ? (
              <Row style={{ gap: space.sm, marginTop: space.xs }}>
                <LiveDot />
                <AppText variant="caption" tone="faint">
                  {machine === 'all'
                    ? `Drawing ${formatPower(summary.totalActivePowerKw)} now, ${summary.onlineCount} of ${summary.meterCount} meters reporting`
                    : `Drawing ${formatPower(picked?.active_power)} now`}
                </AppText>
              </Row>
            ) : null}
          </Group>

          <Row style={styles.tiles}>
            <Metric label="Energy" value={formatEnergy(day.energy)} />
            <Metric
              label="Peak load"
              value={day.peak ? formatPower(day.peak.v) : '—'}
              note={day.peak ? `at ${formatTime(new Date(day.peak.t).toISOString())}` : undefined}
            />
            <Metric
              label="Lost to idling"
              value={formatMoney(day.idle * tariffPerKwh)}
              note={`${formatPct(share)} of energy`}
              color={day.idle > 0 ? t.c.warn : undefined}
            />
          </Row>

          <Group inset style={{ gap: space.md }}>
            <Segmented
              accessibilityLabel="Chart"
              value={chart}
              onChange={setChart}
              options={[
                { value: 'load', label: 'Load' },
                { value: 'energy', label: 'Energy by hour' },
              ]}
            />
            {history.isPending ? (
              <Skeleton height={190} />
            ) : chart === 'load' ? (
              <LoadProfile today={day.load} yesterday={day.previous} dayStart={dayStart} bucketMs={BUCKET_MS} />
            ) : day.bars.length ? (
              <EnergyBars bars={day.bars} />
            ) : (
              <AppText tone="muted">No readings on this day</AppText>
            )}
          </Group>

          <Section title="Shifts">
            <Group inset style={{ gap: space.md }}>
              {day.shifts.map((s) => (
                <View key={s.name} style={{ gap: space.xs }} accessible>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <AppText variant="label">
                      Shift {s.name}
                      <AppText variant="caption" tone="faint">
                        {'  '}
                        {SHIFT_HOURS[s.name]}
                      </AppText>
                    </AppText>
                    <AppText variant="mono">
                      {s.started ? `${formatEnergy(s.kwh)}  ${formatMoney(s.kwh * tariffPerKwh)}` : 'Not started'}
                    </AppText>
                  </Row>
                  <View style={[styles.track, { backgroundColor: t.c.surfacePressed }]}>
                    <View
                      style={[
                        styles.fill,
                        {
                          width: `${s.started ? Math.round((s.kwh / biggestShift) * 100) : 0}%`,
                          backgroundColor: t.c.accent,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </Group>
          </Section>
        </View>
      )}

      {machine === 'all' ? (
        <MachineBoard
          meterIds={meterIds}
          nameOf={nameOf}
          points={day.points}
          limits={limits}
          dayStart={dayStart}
          bucketMs={BUCKET_MS}
          end={end}
          live={isToday}
          limit={5}
        />
      ) : (
        <View style={{ gap: space.md }}>
          <MachineBoard
            meterIds={[machine]}
            nameOf={nameOf}
            points={day.points}
            limits={limits}
            dayStart={dayStart}
            bucketMs={BUCKET_MS}
            end={end}
            live={isToday}
          />
          <Button
            variant="secondary"
            label="Open this machine"
            onPress={() => router.push({ pathname: '/meter/[meterId]', params: { meterId: machine } })}
          />
        </View>
      )}

      {isToday ? (
        <Section
          title="Needs attention"
          action={
            unacked.length > 2 ? (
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
            <View style={{ gap: space.md }}>
              {unacked.slice(0, 2).map((a) => (
                <AlertCard
                  key={a.id}
                  alert={a}
                  meterName={nameOf.get(a.meter_id)}
                  now={now}
                  onAcknowledge={(id) => act.mutate({ id, action: 'acknowledge' })}
                />
              ))}
            </View>
          )}
        </Section>
      ) : null}
    </Screen>
  );
}

function Metric({ label, value, note, color }: { label: string; value: string; note?: string; color?: string }) {
  return (
    <Group inset style={styles.tile}>
      <AppText variant="caption" tone="faint" numberOfLines={1}>
        {label}
      </AppText>
      <AppText
        variant="heading"
        numeric
        numberOfLines={1}
        style={[{ fontSize: value.length > 7 ? 16 : 19 }, color ? { color } : null]}>
        {value}
      </AppText>
      {note ? (
        <AppText variant="caption" tone="faint" numberOfLines={1} style={{ fontSize: 11 }}>
          {note}
        </AppText>
      ) : null}
    </Group>
  );
}

const styles = StyleSheet.create({
  tiles: { gap: space.sm, alignItems: 'stretch' },
  tile: { flex: 1, padding: space.md, gap: space.xxs },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
});
