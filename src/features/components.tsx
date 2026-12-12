/**
 * Domain-aware components shared by several screens.
 */
import { router } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Alert, Meter, Reading } from '@/domain/models';
import {
  alertSeverity,
  alertState,
  alertTitle,
  connectivityOf,
  type MeterConnectivity,
  type Severity,
} from '@/domain/rules';
import { formatNumber, formatPf, formatPower, formatRelative } from '@/lib/format';
import { AppText, Dot, ListRow, type PillTone, type TextTone } from '@/ui/primitives';
import { speak } from '@/ui/a11y';
import { hairline, radius, space, useTheme } from '@/ui/theme';

export const connectivityPill: Record<MeterConnectivity, { label: string; tone: PillTone }> = {
  online: { label: 'Online', tone: 'ok' },
  offline: { label: 'Offline', tone: 'critical' },
  'never-reported': { label: 'No data yet', tone: 'muted' },
};

export const severityTone: Record<Severity, 'critical' | 'warn' | 'info'> = {
  critical: 'critical',
  warning: 'warn',
  info: 'info',
};

export const severityLabel: Record<Severity, string> = {
  critical: 'Critical',
  warning: 'Warning',
  info: 'Minor',
};

export function formatAlertValue(alert: Pick<Alert, 'alert_type' | 'measured_value' | 'threshold_value'>) {
  return alert.alert_type === 'HIGH_POWER'
    ? { measured: formatPower(alert.measured_value), limit: formatPower(alert.threshold_value) }
    : { measured: `PF ${formatPf(alert.measured_value)}`, limit: formatPf(alert.threshold_value) };
}

export const MeterRow = memo(function MeterRow({
  meter,
  reading,
  now,
}: {
  meter: Meter;
  reading?: Reading;
  now: number;
}) {
  const conn = connectivityOf(reading?.timestamp, now);
  const live = conn === 'online';
  const sub =
    conn === 'offline'
      ? `Silent ${formatRelative(reading?.timestamp, now).replace(' ago', '')}`
      : conn === 'never-reported'
        ? 'No data yet'
        : (meter.location ?? meter.meter_id);
  return (
    <ListRow
      onPress={() => router.push(`/meter/${encodeURIComponent(meter.meter_id)}`)}
      accessibilityLabel={`${meter.name}, ${connectivityPill[conn].label}${live && reading ? `, ${formatPower(reading.active_power)}` : ''}`}
      left={<Dot tone={connectivityPill[conn].tone} />}
      title={meter.name}
      subtitle={
        <AppText variant="caption" tone={conn === 'offline' ? 'critical' : 'faint'} numberOfLines={1}>
          {sub}
        </AppText>
      }
      right={
        <>
          <AppText variant="monoLarge" numeric tone={live ? 'default' : 'faint'}>
            {live ? formatPower(reading?.active_power) : '—'}
          </AppText>
          <AppText variant="mono" numeric tone="faint" style={{ fontSize: 12 }}>
            PF {live ? formatPf(reading?.power_factor) : '—'}
          </AppText>
        </>
      }
      chevron
    />
  );
});

export const AlertRow = memo(function AlertRow({
  alert,
  meterName,
  now,
}: {
  alert: Alert;
  meterName?: string;
  now: number;
}) {
  const sev = alertSeverity(alert);
  const state = alertState(alert);
  const v = formatAlertValue(alert);
  const tone: TextTone =
    state !== 'active' ? 'faint' : sev === 'critical' ? 'critical' : sev === 'warning' ? 'warn' : 'default';
  return (
    <ListRow
      onPress={() => router.push(`/alert/${alert.id}`)}
      accessibilityLabel={`${severityLabel[sev]}. ${alertTitle(alert.alert_type)} on ${meterName ?? alert.meter_id}. ${v.measured}, limit ${v.limit}. ${state}. ${formatRelative(alert.timestamp, now)}`}
      left={<Dot tone={state === 'active' ? severityTone[sev] : 'muted'} />}
      dim={state === 'dismissed'}
      title={alertTitle(alert.alert_type)}
      subtitle={
        <AppText variant="caption" tone="faint" numberOfLines={1}>
          {meterName ?? alert.meter_id}
          {state === 'acknowledged' ? ' · Acknowledged' : state === 'dismissed' ? ' · Dismissed' : ''}
          {alert.resolved_at && state !== 'dismissed' ? ' · Back in range' : ''}
        </AppText>
      }
      right={
        <>
          <AppText variant="monoLarge" numeric tone={tone}>
            {v.measured}
          </AppText>
          <AppText variant="mono" tone="faint" style={{ fontSize: 12 }}>
            {formatRelative(alert.timestamp, now)}
          </AppText>
        </>
      }
    />
  );
});

/** A strip of compact figures in one surface, split by hairlines. */
export function StatStrip({ items }: { items: { label: string; value: string; sub?: string; tone?: TextTone }[] }) {
  const t = useTheme();
  return (
    <View style={[styles.strip, { backgroundColor: t.c.surface, borderColor: t.c.border }]}>
      {items.map((it, i) => (
        <View
          key={it.label}
          accessible
          accessibilityLabel={speak(`${it.label}: ${it.value}${it.sub ? `, ${it.sub}` : ''}`)}
          style={[styles.stripCell, i > 0 && { borderLeftWidth: hairline, borderLeftColor: t.c.border }]}>
          <AppText variant="caption" tone="faint" numberOfLines={1}>
            {it.label}
          </AppText>
          <AppText
            variant="display"
            numeric
            numberOfLines={1}
            adjustsFontSizeToFit
            tone={it.tone ?? 'default'}
            // adjustsFontSizeToFit does nothing on web, so long values step down.
            style={{ fontSize: it.value.length > 6 ? 18 : 22, lineHeight: 28 }}>
            {it.value}
          </AppText>
          {it.sub ? (
            <AppText variant="caption" tone="faint" numberOfLines={1}>
              {it.sub}
            </AppText>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Ranked row with a thin share bar. The leader is teal, the rest neutral. */
export function RankRow({
  label,
  value,
  fraction,
  lead,
}: {
  label: string;
  value: string;
  fraction: number;
  lead?: boolean;
}) {
  const t = useTheme();
  const pct = `${Math.max(2, Math.min(100, fraction * 100)).toFixed(1)}%` as const;
  return (
    <View style={styles.rank} accessible accessibilityLabel={speak(`${label}: ${value}`)}>
      <View style={styles.rankHead}>
        <AppText variant="label" numberOfLines={1} style={{ flex: 1 }}>
          {label}
        </AppText>
        <AppText variant="mono" numeric tone="muted">
          {value}
        </AppText>
      </View>
      <View style={[styles.track, { backgroundColor: t.c.border }]}>
        <View style={[styles.fill, { width: pct, backgroundColor: lead ? t.c.accent : t.c.textFaint }]} />
      </View>
    </View>
  );
}

/** Three-phase values as a small table: R · Y · B. */
export function PhaseTable({
  rows,
}: {
  rows: { label: string; values: [number, number, number]; unit: string; digits?: number }[];
}) {
  const t = useTheme();
  return (
    <View style={styles.table}>
      <View style={styles.tableRow}>
        <View style={{ flex: 1.4 }} />
        {['R', 'Y', 'B'].map((p) => (
          <AppText key={p} variant="mono" tone="faint" style={styles.cell}>
            {p}
          </AppText>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.label} style={[styles.tableRow, { borderTopWidth: hairline, borderTopColor: t.c.border }]}>
          <AppText variant="label" tone="muted" style={{ flex: 1.4 }}>
            {r.label}{' '}
            <AppText variant="caption" tone="faint">
              {r.unit}
            </AppText>
          </AppText>
          {r.values.map((v, i) => (
            <AppText key={i} variant="mono" numeric style={styles.cell}>
              {formatNumber(v, r.digits ?? 1)}
            </AppText>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', borderRadius: radius.lg, borderWidth: hairline, overflow: 'hidden' },
  stripCell: { flex: 1, paddingVertical: space.lg, paddingHorizontal: space.lg, gap: space.xs },
  rank: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
  rankHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  table: { paddingHorizontal: space.lg, paddingVertical: space.xs },
  tableRow: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  cell: { flex: 1, textAlign: 'right' },
});
