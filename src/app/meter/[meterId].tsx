import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useAlerts, useLatestReadings, useMeter, useReadings, useSaveThreshold, useThreshold } from '@/data/hooks';
import { ThresholdInputSchema, TIME_RANGES, type Reading, type TimeRange } from '@/domain/models';
import { connectivityOf, energyInWindowKwh, phaseImbalancePct } from '@/domain/rules';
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

const metricValue: Record<Metric, (r: Reading) => number> = {
  power: (r) => r.active_power,
  pf: (r) => Math.abs(r.power_factor),
  voltage: (r) => r.voltage_ll_avg,
  current: (r) => r.current_avg,
};
const metricFormat: Record<Metric, (v: number) => string> = {
  power: formatPower,
  pf: formatPf,
  voltage: (v) => formatNumber(v, 0, 'V'),
  current: (v) => formatNumber(v, 1, 'A'),
};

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
  const readings = useReadings(meterId, range);
  const threshold = useThreshold(meterId);
  const alerts = useAlerts({ meterId, activeOnly: true });

  const reading = latest.data?.find((r) => r.meter_id === meterId) ?? readings.data?.[readings.data.length - 1];
  const conn = connectivityOf(reading?.timestamp, now);
  const live = conn === 'online';

  const points = useMemo(
    () => (readings.data ?? []).map((r) => ({ t: new Date(r.timestamp).getTime(), v: metricValue[metric](r) })),
    [readings.data, metric],
  );
  const energy = useMemo(() => energyInWindowKwh(readings.data ?? []), [readings.data]);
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
      await shareReadingsCsv(meterId, range, readings.data ?? []);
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
      onRefresh={() => Promise.all([latest.refetch(), readings.refetch(), threshold.refetch(), alerts.refetch()])}>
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

        {readings.isPending && !readings.data ? (
          <Skeleton height={190} />
        ) : readings.isError && !readings.data ? (
          <ErrorState error={readings.error} onRetry={() => readings.refetch()} retrying={readings.isFetching} />
        ) : points.length < 2 ? (
          <EmptyState title="No readings in this range" body={`Nothing was recorded in the last ${range}`} />
        ) : (
          <View style={{ opacity: readings.isPlaceholderData ? 0.5 : 1 }}>
            <LineChart
              points={points}
              height={190}
              threshold={chartThreshold}
              format={metricFormat[metric]}
              label={METRICS.find((m) => m.value === metric)!.label}
              live={live}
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
          {
            label: 'Power factor',
            value: formatPf(reading?.power_factor),
            sub: threshold.data ? `Min ${formatPf(threshold.data.low_power_factor_threshold)}` : undefined,
            tone: pfLow ? 'critical' : 'default',
          },
          { label: 'Frequency', value: formatNumber(reading?.frequency, 2), sub: 'Hz' },
        ]}
      />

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
          left={<Icon as={Download} tone={readings.data?.length ? 'accent' : 'faint'} />}
          title={
            <AppText variant="label" tone={readings.data?.length ? 'accent' : 'faint'}>
              {exporting ? 'Preparing export' : 'Export readings'}
            </AppText>
          }
          subtitle={`Last ${range} as CSV · ${readings.data?.length ?? 0} rows`}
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
