/**
 * One alert as a row in a grouped list: machine, what crossed which limit, the
 * measured figure, and when. Severity is a single dot and the colour of the
 * figure; an acknowledged alert's dot turns hollow.
 */
import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Alert } from '@/domain/models';
import { alertSeverity, alertState, alertTitle, type Severity } from '@/domain/rules';
import { formatPf, formatRelative } from '@/lib/format';
import { speak } from '@/ui/a11y';
import { AppText, Row, tap } from '@/ui/primitives';
import { space, useTheme } from '@/ui/theme';

import { formatAlertValue, severityLabel } from './components';

/** "18% over" for power, "0.21 under" for power factor. */
export function exceedance(alert: Pick<Alert, 'alert_type' | 'measured_value' | 'threshold_value'>): string {
  const { alert_type, measured_value: measured, threshold_value: limit } = alert;
  if (alert_type === 'HIGH_POWER') {
    if (limit <= 0) return 'over the limit';
    return `${Math.round(((measured - limit) / limit) * 100)}% over`;
  }
  return `${formatPf(Math.max(0, limit - measured))} under`;
}

export const AlertItem = memo(function AlertItem({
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
  const color = { critical: t.c.critical, warning: t.c.warn, info: t.c.textFaint }[severity];
  const v = formatAlertValue(alert);
  const note = state === 'dismissed' ? 'Dismissed' : alert.resolved_at ? 'Back in range' : 'Acknowledged';
  const name = meterName ?? alert.meter_id;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={speak(
        `${severityLabel[severity]}. ${alertTitle(alert.alert_type)} on ${name}. ${v.measured}, limit ${v.limit}. ${open ? 'Not acknowledged' : note}. ${formatRelative(alert.timestamp, now)}`,
      )}
      onPress={() => {
        tap();
        router.push(`/alert/${alert.id}`);
      }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: t.c.surfacePressed }]}>
      <View
        style={[styles.dot, open ? { backgroundColor: color } : { borderWidth: 1.5, borderColor: color, opacity: 0.6 }]}
      />
      <View style={styles.body}>
        <Row style={styles.line}>
          <AppText variant="heading" numberOfLines={1} style={styles.name}>
            {name}
          </AppText>
          <AppText variant="heading" numeric style={{ color: open ? color : t.c.textMuted }}>
            {v.measured}
          </AppText>
        </Row>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {alertTitle(alert.alert_type)}, {exceedance(alert)} the {v.limit} limit
        </AppText>
        <Row style={styles.line}>
          <AppText variant="caption" tone="faint">
            {formatRelative(alert.timestamp, now)}
          </AppText>
          {open && onAcknowledge ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Acknowledge alert on ${name}`}
              hitSlop={12}
              onPress={() => {
                tap();
                onAcknowledge(alert.id);
              }}>
              <AppText variant="caption" tone="accent">
                Acknowledge
              </AppText>
            </Pressable>
          ) : (
            <AppText variant="caption" tone="faint">
              {open ? 'Not acknowledged' : note}
            </AppText>
          )}
        </Row>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  body: { flex: 1, gap: space.xs },
  line: { justifyContent: 'space-between', gap: space.md },
  name: { flexShrink: 1 },
});
