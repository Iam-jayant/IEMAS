/**
 * Explains notifications before the OS permission dialog.
 *
 * iOS allows the system prompt only once; if the user declines it there, the
 * only way back is the Settings app. Asking in-app first means the system
 * prompt is only shown to people who already said yes.
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { setPreferences } from '@/state/preferences';
import { BrandMark } from '@/ui/boot-screen';
import { AppText, Button, Dot, Row } from '@/ui/primitives';
import { hairline, radius, space, useTheme } from '@/ui/theme';

export default function NotificationsPrimerScreen() {
  const t = useTheme();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.c.bg }]}>
      <View style={styles.center}>
        <View style={[styles.sample, { backgroundColor: t.c.surfaceRaised, borderColor: t.c.border }]}>
          <Row style={{ gap: space.sm }}>
            <BrandMark size={20} />
            <AppText variant="caption" tone="faint">
              LEM · now
            </AppText>
          </Row>
          <Row style={{ gap: space.sm }}>
            <Dot tone="critical" />
            <AppText variant="label">High power · PMCC-01 Main Incomer</AppText>
          </Row>
          <AppText variant="caption" tone="muted">
            612 kW, limit 560 kW
          </AppText>
        </View>
        <View style={{ gap: space.md }}>
          <AppText variant="display" accessibilityRole="header">
            Get alerts when a meter needs you
          </AppText>
          <AppText tone="muted">
            LEM sends a notification when a meter crosses its power or power factor limit, even with the app closed. You
            choose which alerts and quiet hours in Settings.
          </AppText>
        </View>
      </View>
      <View style={{ gap: space.sm }}>
        <Button
          label="Turn on notifications"
          onPress={() => {
            // Registration (and the system prompt) runs as soon as this flips.
            setPreferences({ pushPrimerSeen: true, pushEnabled: true });
            close();
          }}
        />
        <Button
          variant="ghost"
          label="Not now"
          onPress={() => {
            setPreferences({ pushPrimerSeen: true, pushEnabled: false });
            close();
          }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: space.xl },
  center: { flex: 1, justifyContent: 'center', gap: space.xxl },
  sample: { borderRadius: radius.xl, borderWidth: hairline, padding: space.lg, gap: space.sm },
});
