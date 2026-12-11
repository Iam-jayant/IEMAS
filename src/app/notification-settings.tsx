import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';

import { useAuth } from '@/auth/auth-provider';
import { pushUnsupportedReason } from '@/notifications/push';
import { setPreferences, usePreferences } from '@/state/preferences';
import { Icon } from '@/ui/icon';
import { Activity, BellRing, Minus, Moon, Plus, Siren, Vibrate, Zap } from '@/ui/icons';
import { AppText, Button, Group, ListRow, Section, Toggle, tap } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { hairline, radius, space, useTheme } from '@/ui/theme';

type Permission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

function usePermission(): Permission {
  const [p, setP] = useState<Permission>(Platform.OS === 'web' ? 'unsupported' : 'undetermined');
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const check = () =>
      Notifications.getPermissionsAsync()
        .then((r) => setP(r.granted ? 'granted' : r.canAskAgain ? 'undetermined' : 'denied'))
        .catch(() => setP('unsupported'));
    void check();
    // Re-check when the user comes back from the phone's settings app.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void check());
    return () => sub.remove();
  }, []);
  return p;
}

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

function HourStepper({ label, value, onChange }: { label: string; value: number; onChange: (h: number) => void }) {
  const t = useTheme();
  const step = (d: number) => {
    tap();
    onChange((value + d + 24) % 24);
  };
  return (
    <View
      style={styles.stepperRow}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`${label}, ${hh(value)}`}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
      <AppText variant="label" tone="muted" style={{ flex: 1 }}>
        {label}
      </AppText>
      <View style={[styles.stepper, { borderColor: t.c.border, backgroundColor: t.c.surfaceRaised }]}>
        <Pressable onPress={() => step(-1)} hitSlop={8} style={styles.stepBtn} accessibilityLabel={`Earlier ${label}`}>
          <Icon as={Minus} size={16} />
        </Pressable>
        <AppText variant="monoLarge" numeric style={{ minWidth: 56, textAlign: 'center' }}>
          {hh(value)}
        </AppText>
        <Pressable onPress={() => step(1)} hitSlop={8} style={styles.stepBtn} accessibilityLabel={`Later ${label}`}>
          <Icon as={Plus} size={16} />
        </Pressable>
      </View>
    </View>
  );
}

export default function NotificationSettingsScreen() {
  const prefs = usePreferences();
  const { mode } = useAuth();
  const permission = usePermission();
  const unsupported = mode === 'demo' ? 'Push is not available in demo mode' : pushUnsupportedReason();
  const anyType = prefs.notifyHighPower || prefs.notifyLowPowerFactor;

  return (
    <Screen edges={[]} contentStyle={{ paddingTop: space.lg }}>
      <Section
        title="Push notifications"
        footer={
          unsupported ??
          (permission === 'denied'
            ? 'Notifications are off for LEM in your phone settings. Turn them on there to get alerts while the app is closed.'
            : 'Alerts arrive even when LEM is closed. In-app banners follow the same rules below.')
        }>
        <Group>
          <ListRow
            left={<Icon as={BellRing} />}
            title="Push alerts"
            right={
              <Toggle
                label="Push alerts"
                value={prefs.pushEnabled && !unsupported && permission !== 'denied'}
                onChange={(v) => setPreferences({ pushEnabled: v, pushPrimerSeen: true })}
                disabled={Boolean(unsupported) || permission === 'denied'}
              />
            }
          />
        </Group>
        {permission === 'denied' && !unsupported ? (
          <Button variant="secondary" label="Open phone settings" onPress={() => void Linking.openSettings()} />
        ) : null}
      </Section>

      <Section
        title="Alert types"
        footer={anyType ? undefined : 'With both off, alerts still appear in the Alerts tab, silently.'}>
        <Group>
          <ListRow
            left={<Icon as={Zap} />}
            title="High power draw"
            subtitle="A meter goes over its kW limit"
            right={
              <Toggle
                label="High power draw"
                value={prefs.notifyHighPower}
                onChange={(v) => setPreferences({ notifyHighPower: v })}
              />
            }
          />
          <ListRow
            left={<Icon as={Activity} />}
            title="Low power factor"
            subtitle="A meter drops under its PF minimum"
            right={
              <Toggle
                label="Low power factor"
                value={prefs.notifyLowPowerFactor}
                onChange={(v) => setPreferences({ notifyLowPowerFactor: v })}
              />
            }
          />
          <ListRow
            left={<Icon as={Siren} />}
            title="Critical only"
            subtitle="Skip minor and warning alerts"
            right={
              <Toggle
                label="Critical only"
                value={prefs.criticalOnly}
                onChange={(v) => setPreferences({ criticalOnly: v })}
              />
            }
          />
        </Group>
      </Section>

      <Section
        title="Quiet hours"
        footer="During quiet hours only critical alerts make a sound or banner. Times use this phone's time zone.">
        <Group>
          <ListRow
            left={<Icon as={Moon} />}
            title="Quiet hours"
            subtitle={prefs.quietHours.enabled ? `${hh(prefs.quietHours.start)} to ${hh(prefs.quietHours.end)}` : 'Off'}
            right={
              <Toggle
                label="Quiet hours"
                value={prefs.quietHours.enabled}
                onChange={(v) => setPreferences({ quietHours: { ...prefs.quietHours, enabled: v } })}
              />
            }
          />
          {prefs.quietHours.enabled ? (
            <View style={{ paddingVertical: space.xs }}>
              <HourStepper
                label="From"
                value={prefs.quietHours.start}
                onChange={(start) => setPreferences({ quietHours: { ...prefs.quietHours, start } })}
              />
              <HourStepper
                label="Until"
                value={prefs.quietHours.end}
                onChange={(end) => setPreferences({ quietHours: { ...prefs.quietHours, end } })}
              />
            </View>
          ) : null}
        </Group>
      </Section>

      <Section title="Feedback">
        <Group>
          <ListRow
            left={<Icon as={Vibrate} />}
            title="Haptics"
            subtitle="Vibrate on new alerts and taps"
            right={
              <Toggle
                label="Haptics"
                value={prefs.hapticsEnabled}
                onChange={(v) => setPreferences({ hapticsEnabled: v })}
              />
            }
          />
        </Group>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    gap: space.md,
    minHeight: 52,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: hairline,
    paddingHorizontal: space.xs,
  },
  stepBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
