import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useAlerts, useHistory, useLatestReadings, useMeter, useSaveThreshold, useThreshold } from '@/data/hooks';
import { useDataSource } from '@/data/data-source-provider';
import { DAY, HOUR, referenceKw, startOfDay, stateOf, stateTotals, type HistoryPoint } from '@/domain/history';
import { ThresholdInputSchema, TIME_RANGES, TIME_RANGE_MS, type TimeRange } from '@/domain/models';
import { connectivityOf, phaseImbalancePct, rangeStart } from '@/domain/rules';
import { AlertRow, PhaseTable, StatStrip } from '@/features/components';
import { shareReadingsCsv } from '@/features/export';
import { toAppError, userMessage } from '@/lib/errors';
import {
  formatEnergy,
  formatNumber,
  formatPct,
  formatPf,
  formatPower,
  formatRelative,
  formatUptime,
  signalLabel,
} from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { showToast } from '@/state/toasts';
import { EnergyBars, type EnergyBar } from '@/ui/charts/energy-bars';
import { StateStrip } from '@/ui/charts/state-strip';
import { Icon } from '@/ui/icon';
import { Download } from '@/ui/icons';
import { LineChart } from '@/ui/line-chart';
import {
  AppText,
  Button,
  Dot,
  Group,
  KeyValue,
  ListRow,
  LiveDot,
  Row,
  Section,
  Segmented,
  TextField,
} from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, Skeleton, SkeletonList } from '@/ui/states';
import { space } from '@/ui/theme';

type Metric = 'power' | 'pf' | 'voltage' | 'current';

const METRICS: { value: Metric; label: string }[] = [
  { value: 'power', label: 'Power' },
  { value: 'pf', label: 'PF' },
  { value: 'voltage', label: 'Voltage' },
  { value: 'current', label: 'Current' },
];

const metricValue: Record<Metric, (p: HistoryPoint) => number> = {
  power: (p) => p.kw,
  pf: (p) => p.pf,
  voltage: (p) => p.voltage,
  current: (p) => p.current,
};
/** Minutes per point: a readable number of points for each range. */
const BUCKET_MIN: Record<TimeRange, number> = { '1h': 1, '6h': 5, '24h': 15, '7d': 120 };
const metricFormat: Record<Metric, (v: number) => string> = {
  power: formatPower,
  pf: formatPf,
  voltage: (v) => formatNumber(v, 0, 'V'),
  current: (v) => formatNumber(v, 1, 'A'),
};

const weekday = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });

function formatHours(h: number): string {
  const min = Math.round(h * 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} m`;
}

/** Group buckets into hours (days for a week) and split working from idle. */
function energyBars(
  points: HistoryPoint[],
  range: TimeRange,
  reference: number,
  bucketMs: number,
  now: number,
): EnergyBar[] {
  if (range === '1h') return [];
  const bars = new Map<number, EnergyBar>();
  for (const p of points) {
    const d = new Date(p.t);
    if (range === '7d') d.setHours(0, 0, 0, 0);
    else d.setMinutes(0, 0, 0);
    const key = d.getTime();
    const bar = bars.get(key) ?? {
      key,
      label: range === '7d' ? weekday(key) : `${String(d.getHours()).padStart(2, '0')}:00`,
      working: 0,
      idle: 0,
    };
    const kwh = p.kw * (Math.max(0, Math.min(bucketMs, now - p.t)) / HOUR);
    if (stateOf(p.kw, reference) === 'running') bar.working += kwh;
    else bar.idle += kwh;
    bars.set(key, bar);
  }
  const list = [...bars.values()].sort((a, b) => a.key - b.key);
  // The first day of a week is cut off by the range, so leave it out.
  return range === '7d' ? list.filter((b) => b.key >= now - 7 * DAY) : list;
}

function splitUnit(s: string): [string, string] {
  const i = s.lastIndexOf(' ');
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)];
}

export default function MeterDetailScreen() {
  const { meterId: raw } = useLocalSearchParams<{ meterId: string }>();
  const meterId = decodeURIComponent(raw ?? '');
  const now = useNow();
  const [range, setRange] = useState<TimeRange>('6h');
  const [metric, setMetric] = useState<Metric>('power');
  const [exporting, setExporting] = useState(false);

  const meter = useMeter(meterId);
  const latest = useLatestReadings();
  const ds = useDataSource();
  const bucketMs = BUCKET_MIN[range] * 60_000;
  // Rounded to the bucket so the request is stable between renders.
  const from = Math.floor((now - TIME_RANGE_MS[range]) / bucketMs) * bucketMs;
  const history = useHistory(from, BUCKET_MIN[range], meterId);
  const dayStart = startOfDay(now);
  const today = useHistory(dayStart, 15, meterId);
  const threshold = useThreshold(meterId);
  const alerts = useAlerts({ meterId, activeOnly: true });

  const reading = latest.data?.find((r) => r.meter_id === meterId);
  const conn = connectivityOf(reading?.timestamp, now);
  const live = conn === 'online';

  const points = useMemo(
    () => (history.data ?? []).map((p) => ({ t: p.t, v: metricValue[metric](p) })),
    [history.data, metric],
  );
  const reference = referenceKw(today.data ?? [], threshold.data?.high_power_threshold);
  const totals = useMemo(
    () => stateTotals(history.data ?? [], reference, bucketMs, now),
    [history.data, reference, bucketMs, now],
  );
  const bars = useMemo(
    () => energyBars(history.data ?? [], range, reference, bucketMs, now),
    [history.data, range, reference, bucketMs, now],
  );
  const energy = totals.kwh.running + totals.kwh.idle + totals.kwh.off;
  const chartThreshold =
    metric === 'power'
      ? threshold.data?.high_power_threshold
      : metric === 'pf'
        ? threshold.data?.low_power_factor_threshold
        : null;

  const exportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      // Raw rows are only downloaded when someone asks for the file.
      const rows = await ds.readings({ meterId, from: rangeStart(range), limit: 10_000 });
      await shareReadingsCsv(meterId, range, rows);
    } catch (e) {
      const m = userMessage(e);
      showToast({
        tone: 'critical',
        title: 'Export failed',
        body: m.body === 'Try again.' ? toAppError(e).message : m.body,
      });
    } finally {
      setExporting(false);
    }
  };

  const title = meter.data?.name ?? meterId;

  if (meter.isError && !meter.data) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: meterId }} />
        <ErrorState error={meter.error} onRetry={() => meter.refetch()} retrying={meter.isFetching} />
      </Screen>
    );
  }

  const [figure, unit] = splitUnit(formatPower(reading?.active_power));
  const pfLow = reading && threshold.data && Math.abs(reading.power_factor) < threshold.data.low_power_factor_threshold;
  const imbalance = reading ? phaseImbalancePct(reading.current_r, reading.current_y, reading.current_b) : 0;

  return (
    <Screen
      edges={[]}
      contentStyle={{ paddingTop: space.sm }}
      onRefresh={() =>
        Promise.all([latest.refetch(), history.refetch(), today.refetch(), threshold.refetch(), alerts.refetch()])
      }>
      <Stack.Screen options={{ title }} />

      {/* The moment: live figure over the trace */}
      <View style={{ gap: space.md }}>
        <View style={{ gap: space.xs, paddingHorizontal: space.xs }}>
          <Row style={{ gap: space.sm }}>
            {live ? <LiveDot /> : <Dot tone={conn === 'offline' ? 'critical' : 'muted'} />}
            <AppText variant="caption" tone={conn === 'offline' ? 'critical' : 'faint'} numberOfLines={1}>
              {conn === 'offline'
                ? `Silent since ${formatRelative(reading?.timestamp, now)} · last values shown`
                : conn === 'never-reported'
                  ? 'No readings yet'
                  : `${meter.data?.location ?? meterId} · ${formatRelative(reading?.timestamp, now)}`}
            </AppText>
          </Row>
          {!reading && latest.isPending ? (
            <Skeleton height={56} width="50%" />
          ) : (
            <Row style={{ alignItems: 'baseline', gap: space.sm }}>
              <AppText variant="hero" numeric tone={live ? 'default' : 'faint'}>
                {figure}
              </AppText>
              <AppText variant="display" tone="faint" style={{ fontSize: 24 }}>
                {unit}
              </AppText>
            </Row>
          )}
        </View>

        <Segmented accessibilityLabel="Chart metric" value={metric} onChange={setMetric} options={METRICS} />

        {history.isPending && !history.data ? (
          <Skeleton height={190} />
        ) : history.isError && !history.data ? (
          <ErrorState error={history.error} onRetry={() => history.refetch()} retrying={history.isFetching} />
        ) : points.length < 2 ? (
          <EmptyState title="No readings in this range" body={`Nothing was recorded in the last ${range}`} />
        ) : (
          <View style={{ opacity: history.isPlaceholderData ? 0.5 : 1 }}>
            <LineChart
              points={points}
              height={190}
              threshold={chartThreshold}
              format={metricFormat[metric]}
              label={METRICS.find((m) => m.value === metric)!.label}
              live={live}
              zero={metric === 'power' || metric === 'current'}
              formatTick={range === '7d' ? weekday : undefined}
            />
          </View>
        )}

        <Segmented
          compact
          accessibilityLabel="Time range"
          value={range}
          onChange={setRange}
          options={TIME_RANGES.map((r) => ({ value: r, label: r }))}
        />
      </View>

      <StatStrip
        items={[
          { label: `Energy ${range}`, value: formatEnergy(energy) },
          { label: 'Idle time', value: formatHours(totals.hours.idle), sub: formatEnergy(totals.kwh.idle) },
          {
            label: 'Power factor',
            value: formatPf(reading?.power_factor),
            sub: threshold.data ? `Min ${formatPf(threshold.data.low_power_factor_threshold)}` : undefined,
            tone: pfLow ? 'critical' : 'default',
          },
        ]}
      />

      {today.data?.length ? (
        <Section title="Today" footer="Teal is working, amber is powered but idle. Marks show shift changes.">
          <Group inset style={{ gap: space.sm }}>
            <StateStrip
              points={today.data}
              reference={reference}
              dayStart={dayStart}
              bucketMs={15 * 60_000}
              height={28}
            />
            <Row style={{ justifyContent: 'space-between' }}>
              {['00', '06', '12', '18', '24'].map((h) => (
                <AppText key={h} variant="mono" tone="faint" style={{ fontSize: 10 }}>
                  {h}
                </AppText>
              ))}
            </Row>
          </Group>
        </Section>
      ) : null}

      {bars.length > 1 ? (
        <Section title={range === '7d' ? 'Energy per day' : 'Energy per hour'}>
          <Group inset>
            <EnergyBars bars={bars} />
          </Group>
        </Section>
      ) : null}

      {reading ? (
        <Section title="Phases">
          <Group>
            <PhaseTable
              rows={[
                { label: 'Current', unit: 'A', values: [reading.current_r, reading.current_y, reading.current_b] },
                {
                  label: 'Voltage',
                  unit: 'V L-N',
                  digits: 0,
                  values: [reading.voltage_rn, reading.voltage_yn, reading.voltage_bn],
                },
                ...(reading.line1_power + reading.line2_power + reading.line3_power > 0
                  ? [
                      {
                        label: 'Power',
                        unit: 'kW',
                        values: [reading.line1_power, reading.line2_power, reading.line3_power] as [
                          number,
                          number,
                          number,
                        ],
                      },
                    ]
                  : []),
              ]}
            />
            <KeyValue
              label="Current imbalance"
              value={formatPct(imbalance)}
              tone={imbalance > 10 ? 'warn' : undefined}
            />
          </Group>
        </Section>
      ) : null}

      <ThresholdSection meterId={meterId} />

      <Section title="Open alerts">
        {alerts.isPending ? (
          <SkeletonList rows={1} />
        ) : alerts.data?.length ? (
          <Group>
            {alerts.data.map((a) => (
              <AlertRow key={a.id} alert={a} meterName={title} now={now} />
            ))}
          </Group>
        ) : (
          <Group inset>
            <AppText tone="muted">No open alerts for this meter</AppText>
          </Group>
        )}
      </Section>

      {reading ? (
        <Section title="Device">
          <Group>
            <KeyValue label="Meter ID" value={meterId} />
            <KeyValue label="Protocol" value={`Modbus ${meter.data?.modbus_config.type ?? '—'}`} />
            <KeyValue label="Firmware" value={reading.firmware_version ?? '—'} />
            <KeyValue label="Gateway uptime" value={formatUptime(reading.uptime_seconds)} />
            <KeyValue
              label="Wi-Fi signal"
              value={signalLabel(reading.wifi_rssi)}
              tone={(reading.wifi_rssi ?? 0) < -75 ? 'warn' : undefined}
            />
          </Group>
        </Section>
      ) : null}

      <Group>
        <ListRow
          onPress={exportCsv}
          left={<Icon as={Download} tone={history.data?.length ? 'accent' : 'faint'} />}
          title={
            <AppText variant="label" tone={history.data?.length ? 'accent' : 'faint'}>
              {exporting ? 'Preparing export' : 'Export readings'}
            </AppText>
          }
          subtitle={`Every reading from the last ${range}, as CSV`}
          accessibilityLabel={`Export last ${range} of readings as CSV`}
        />
      </Group>
    </Screen>
  );
}

function ThresholdSection({ meterId }: { meterId: string }) {
  const threshold = useThreshold(meterId);
  const save = useSaveThreshold(meterId);
  const [editing, setEditing] = useState(false);
  const [power, setPower] = useState('');
  const [pf, setPf] = useState('');
  const [errors, setErrors] = useState<{ power?: string; pf?: string; form?: string }>({});

  // Seed the form when editing starts, from the latest server value. A
  // realtime refetch while the user is typing never overwrites their input.
  const startEditing = () => {
    setPower(threshold.data ? String(threshold.data.high_power_threshold) : '');
    setPf(threshold.data ? String(threshold.data.low_power_factor_threshold) : '0.9');
    setErrors({});
    setEditing(true);
  };

  const submit = () => {
    const parsed = ThresholdInputSchema.safeParse({
      // Accept a comma decimal separator (common on Indian/European keyboards).
      high_power_threshold: power.replace(',', '.'),
      low_power_factor_threshold: pf.replace(',', '.'),
    });
    if (!parsed.success) {
      const f = parsed.error.flatten().fieldErrors;
      setErrors({ power: f.high_power_threshold?.[0], pf: f.low_power_factor_threshold?.[0] });
      return;
    }
    setErrors({});
    save.mutate(parsed.data, {
      onSuccess: () => setEditing(false),
      onError: (e) => setErrors({ form: userMessage(e).body }),
    });
  };

  return (
    <Section
      title="Alert thresholds"
      action={
        !editing && !threshold.isPending ? (
          <Button variant="ghost" compact label={threshold.data ? 'Edit' : 'Set up'} onPress={startEditing} />
        ) : undefined
      }>
      {threshold.isPending ? (
        <Skeleton height={96} />
      ) : threshold.isError && !threshold.data ? (
        <ErrorState error={threshold.error} onRetry={() => threshold.refetch()} />
      ) : editing ? (
        <Group inset style={{ gap: space.lg }}>
          <TextField
            label="Alert above (kW)"
            keyboardType="decimal-pad"
            value={power}
            onChangeText={setPower}
            error={errors.power}
          />
          <TextField
            label="Alert below power factor"
            keyboardType="decimal-pad"
            value={pf}
            onChangeText={setPf}
            error={errors.pf}
            hint="Between 0 and 1"
          />
          {errors.form ? <AppText tone="critical">{errors.form}</AppText> : null}
          <Row style={{ gap: space.sm }}>
            <Button
              compact
              variant="secondary"
              label="Cancel"
              onPress={() => {
                setEditing(false);
                setErrors({});
              }}
              style={{ flex: 1 }}
            />
            <Button compact label="Save" onPress={submit} loading={save.isPending} style={{ flex: 1 }} />
          </Row>
        </Group>
      ) : threshold.data ? (
        <Group>
          <KeyValue label="Alert above" value={formatPower(threshold.data.high_power_threshold)} />
          <KeyValue label="Alert below PF" value={formatPf(threshold.data.low_power_factor_threshold)} />
        </Group>
      ) : (
        <Group inset>
          <AppText tone="muted">No thresholds set, so this meter cannot raise alerts</AppText>
        </Group>
      )}
    </Section>
  );
}
