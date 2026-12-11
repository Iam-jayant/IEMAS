import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { APP_VERSION, RELEASE_NOTES } from '@/content/release-notes';
import { setPreferences } from '@/state/preferences';
import { AppText, Button, Dot } from '@/ui/primitives';
import { space, useTheme } from '@/ui/theme';

/** Shown once after an update that ships release notes. */
export default function WhatsNewScreen() {
  const t = useTheme();
  const notes = RELEASE_NOTES[APP_VERSION] ?? [];
  const close = () => {
    setPreferences({ lastSeenVersion: APP_VERSION });
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.c.bg }]}>
      <View style={{ gap: space.xs }}>
        <AppText variant="caption" tone="faint">
          Version {APP_VERSION}
        </AppText>
        <AppText variant="display" accessibilityRole="header">
          What’s new
        </AppText>
      </View>
      <View style={{ flex: 1, gap: space.xl, paddingTop: space.xl }}>
        {notes.map((n) => (
          <View key={n.title} style={styles.item}>
            <View style={{ paddingTop: space.sm }}>
              <Dot tone="ok" />
            </View>
            <View style={{ flex: 1, gap: space.xs }}>
              <AppText variant="heading">{n.title}</AppText>
              <AppText tone="muted">{n.body}</AppText>
            </View>
          </View>
        ))}
      </View>
      <Button label="Continue" onPress={close} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: space.xl, gap: space.lg },
  item: { flexDirection: 'row', gap: space.md },
});
