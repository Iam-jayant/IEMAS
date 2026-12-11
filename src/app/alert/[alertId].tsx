import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Alert as RNAlert, Platform, View } from 'react-native';

import { useAlert, useAlertAction, useMeters } from '@/data/hooks';
import { alertSeverity, alertState, alertTitle } from '@/domain/rules';
import { formatAlertValue, severityLabel, severityTone } from '@/features/components';
import { formatDateTime, formatPct, formatRelative } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { Icon } from '@/ui/icon';
import { Gauge } from '@/ui/icons';
import { AppText, Button, Dot, Group, ListRow, Row, Section, Status } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, SkeletonList } from '@/ui/states';
import { space } from '@/ui/theme';

export default function AlertDetailScreen() {
  const { alertId } = useLocalSearchParams<{ alertId: string }>();
  const id = Number(alertId);
  const now = useNow();
  const q = useAlert(id);
  const meters = useMeters();
  const action = useAlertAction();
  const alert = q.data;

  if (!Number.isInteger(id) || id <= 0) {
    return (
      <Screen edges={[]}>
        <EmptyState
          title="Invalid link"
          body="This alert link is malformed"
          action={{ label: 'Go to alerts', onPress: () => router.replace('/alerts') }}
        />
      </Screen>
    );
  }
  if (q.isPending) {
    return (
      <Screen edges={[]}>
        <SkeletonList rows={4} />
      </Screen>
    );
  }
  if (q.isError && !alert) {
    return (
      <Screen edges={[]}>
        <ErrorState error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} />
      </Screen>
    );
  }
  if (!alert) {
    // Deep link (e.g. an old push notification) to an alert outside the
    // recent window or deleted since.
    return (
      <Screen edges={[]}>
        <EmptyState
          title="Alert not found"
          body="It may have been deleted, or it is older than the history kept on this device"
          action={{ label: 'Go to alerts', onPress: () => router.replace('/alerts') }}
        />
      </Screen>
    );
  }

  const sev = alertSeverity(alert);
  const state = alertState(alert);
  const v = formatAlertValue(alert);
  const meterName = meters.data?.find((m) => m.meter_id === alert.meter_id)?.name ?? alert.meter_id;
  const deviation =
    alert.threshold_value > 0
      ? alert.alert_type === 'HIGH_POWER'
        ? ((alert.measured_value - alert.threshold_value) / alert.threshold_value) * 100
        : ((alert.threshold_value - alert.measured_value) / alert.threshold_value) * 100
      : null;
  const valueTone = state === 'active' ? (severityTone[sev] === 'info' ? 'default' : severityTone[sev]) : 'faint';

  const dismiss = () => {
    const go = () => action.mutate({ id: alert.id, action: 'dismiss' });
    if (Platform.OS === 'web') return go();
    RNAlert.alert('Dismiss alert?', 'It moves to history and stops counting as open.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Dismiss', style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Screen edges={[]} contentStyle={{ paddingTop: space.sm }} onRefresh={() => q.refetch()}>
      <Stack.Screen options={{ title: alertTitle(alert.alert_type) }} />

      <View style={{ gap: space.sm, paddingHorizontal: space.xs }}>
        <Row style={{ gap: space.lg }}>
          <Status label={severityLabel[sev]} tone={state === 'active' ? severityTone[sev] : 'muted'} />
          <AppText variant="caption" tone="faint">
            {state === 'active' ? 'Needs action' : state === 'acknowledged' ? 'Acknowledged' : 'Dismissed'}
          </AppText>
        </Row>
        <AppText variant="hero" numeric tone={valueTone}>
          {v.measured}
        </AppText>
        <AppText variant="mono" tone="muted">
          {alert.alert_type === 'HIGH_POWER' ? 'Limit' : 'Minimum'} {v.limit}
          {deviation != null
            ? ` · ${formatPct(deviation)} ${alert.alert_type === 'HIGH_POWER' ? 'over' : 'under'}`
            : ''}
        </AppText>
        {alert.occurrences && alert.occurrences > 1 ? (
          <AppText variant="mono" tone="faint">
            Peak {formatAlertValue({ ...alert, measured_value: alert.peak_value ?? alert.measured_value }).measured} ·{' '}
            {alert.occurrences} readings past the limit
          </AppText>
        ) : null}
      </View>

      <Group>
        <ListRow
          onPress={() => router.push(`/meter/${encodeURIComponent(alert.meter_id)}`)}
          left={<Icon as={Gauge} />}
          title={meterName}
          subtitle="Open meter trace"
          chevron
          accessibilityLabel={`Open meter ${meterName}`}
        />
      </Group>

      <Section title="Timeline">
        <Group>
          <TimelineRow label="Raised" at={alert.timestamp} now={now} tone={severityTone[sev]} />
          {alert.acknowledged_at ? (
            <TimelineRow
              label="Acknowledged"
              at={alert.acknowledged_at}
              by={alert.acknowledged_by}
              now={now}
              tone="ok"
            />
          ) : null}
          {alert.resolved_at ? <TimelineRow label="Back in range" at={alert.resolved_at} now={now} tone="ok" /> : null}
          {alert.dismissed_at ? (
            <TimelineRow label="Dismissed" at={alert.dismissed_at} by={alert.dismissed_by} now={now} tone="muted" />
          ) : null}
        </Group>
      </Section>

      {state !== 'dismissed' ? (
        <View style={{ gap: space.sm }}>
          {state === 'active' ? (
            <Button
              label="Acknowledge"
              accessibilityHint="Marks that you are handling this alert"
              onPress={() => action.mutate({ id: alert.id, action: 'acknowledge' })}
              loading={action.isPending && action.variables?.action === 'acknowledge'}
              disabled={action.isPending}
            />
          ) : null}
          <Button
            variant="secondary"
            label="Dismiss"
            onPress={dismiss}
            loading={action.isPending && action.variables?.action === 'dismiss'}
            disabled={action.isPending}
          />
        </View>
      ) : (
        <AppText variant="caption" tone="faint" style={{ textAlign: 'center' }}>
          This alert is closed
        </AppText>
      )}
    </Screen>
  );
}

function TimelineRow({
  label,
  at,
  by,
  now,
  tone,
}: {
  label: string;
  at: string;
  by?: string | null;
  now: number;
  tone: 'critical' | 'warn' | 'info' | 'ok' | 'muted';
}) {
  return (
    <ListRow
      left={<Dot tone={tone} />}
      title={label}
      subtitle={by ? `by ${by}` : formatRelative(at, now)}
      right={
        <AppText variant="mono" tone="muted">
          {formatDateTime(at)}
        </AppText>
      }
      accessibilityLabel={`${label} ${formatDateTime(at)}${by ? ` by ${by}` : ''}`}
    />
  );
}
