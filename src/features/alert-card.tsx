/**
 * One alert with its severity readable at a glance: coloured icon and word,
 * what was measured against the limit, and how far past it that is.
 */
import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Alert } from '@/domain/models';
import { alertSeverity, alertState, alertTitle, type Severity } from '@/domain/rules';
import { formatPf, formatRelative } from '@/lib/format';
import { speak } from '@/ui/a11y';
import { Icon } from '@/ui/icon';
import { Info, OctagonAlert, TriangleAlert } from '@/ui/icons';
import { AppText, Button, Row } from '@/ui/primitives';
import { radius, space, toneColor, useTheme } from '@/ui/theme';

import { formatAlertValue, severityLabel, severityTone } from './components';

export const severityIcon = { critical: OctagonAlert, warning: TriangleAlert, info: Info } as const;

/** "18% over the limit" for power, "0.21 under the limit" for power factor. */
export function exceedance(alert: Pick<Alert, 'alert_type' | 'measured_value' | 'threshold_value'>): string {
  const { alert_type, measured_value: measured, threshold_value: limit } = alert;
  if (alert_type === 'HIGH_POWER') {
    if (limit <= 0) return 'Over the limit';
    return `${Math.round(((measured - limit) / limit) * 100)}% over the limit`;
  }
  return `${formatPf(Math.max(0, limit - measured))} under the limit`;
}

export const AlertCard = memo(function AlertCard({
  alert,
  meterName,
  now,
  onAcknowledge,
}: {
  alert: Alert;
  meterName?: string;
  now: number;
  onAcknowledge?: (id: number) => void;
}) {
  const t = useTheme();
  const severity: Severity = alertSeverity(alert);
  const state = alertState(alert);
  const open = state === 'active';
  const tone = toneColor(t, open ? severityTone[severity] : 'muted');
  const v = formatAlertValue(alert);
  // Where the limit sits on a bar that ends at the measured value (or the reverse for PF).
  const share =
    alert.alert_type === 'HIGH_POWER'
      ? alert.threshold_value / Math.max(alert.measured_value, alert.threshold_value, 1e-6)
      : alert.measured_value / Math.max(alert.threshold_value, 1e-6);
  const note =
    state === 'dismissed'
      ? 'Dismissed'
      : alert.resolved_at
        ? 'Back in range'
        : state === 'acknowledged'
          ? 'Acknowledged'
          : 'Ongoing';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={speak(
        `${severityLabel[severity]}. ${alertTitle(alert.alert_type)} on ${meterName ?? alert.meter_id}. ${v.measured}, limit ${v.limit}. ${note}. ${formatRelative(alert.timestamp, now)}`,
      )}
      onPress={() => router.push(`/alert/${alert.id}`)}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? t.c.surfacePressed : t.c.surface, opacity: state === 'dismissed' ? 0.6 : 1 },
      ]}>
      <Row style={styles.head}>
        <View style={[styles.badge, { backgroundColor: tone.bg }]}>
          <Icon
            as={severityIcon[severity]}
            tone={!open || severity === 'info' ? 'muted' : severity === 'critical' ? 'critical' : 'warn'}
            size={20}
          />
        </View>
        <View style={{ flex: 1, gap: space.xxs }}>
          <AppText variant="heading" numberOfLines={1}>
            {meterName ?? alert.meter_id}
          </AppText>
          <AppText variant="caption" style={{ color: tone.fg }}>
            {severityLabel[severity]}, {alertTitle(alert.alert_type).toLowerCase()}
          </AppText>
        </View>
        <AppText variant="caption" tone="faint">
          {formatRelative(alert.timestamp, now)}
        </AppText>
      </Row>

      <Row style={styles.values}>
        <AppText variant="title" numeric style={{ fontSize: 24, lineHeight: 30 }}>
          {v.measured}
        </AppText>
        <AppText variant="caption" tone="faint">
          limit {v.limit}
        </AppText>
      </Row>
      <View style={[styles.track, { backgroundColor: tone.fg }]}>
        <View
          style={[
            styles.within,
            { width: `${Math.round(Math.min(1, share) * 100)}%`, backgroundColor: t.c.surfacePressed },
          ]}
        />
      </View>

      <Row style={styles.foot}>
        <AppText variant="caption" tone="muted">
          {exceedance(alert)}
        </AppText>
        {open && onAcknowledge ? (
          <Button variant="ghost" compact label="Acknowledge" onPress={() => onAcknowledge(alert.id)} />
        ) : (
          <AppText variant="caption" tone="faint">
            {note}
          </AppText>
        )}
      </Row>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, padding: space.lg, gap: space.sm },
  head: { gap: space.md },
  badge: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  values: { gap: space.sm, alignItems: 'baseline' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  within: { height: '100%' },
  foot: { justifyContent: 'space-between', minHeight: 32 },
});
