import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, Platform } from 'react-native';

import { persister } from '@/data/query-client';
import { resetPreferences } from '@/state/preferences';
import { showToast } from '@/state/toasts';
import { Icon } from '@/ui/icon';
import { Eraser, FileText, RotateCcw } from '@/ui/icons';
import { Group, KeyValue, ListRow, Section } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { space } from '@/ui/theme';

function confirm(title: string, body: string, action: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    // Web preview only; native uses Alert.
    if (globalThis.confirm?.(`${title}\n\n${body}`)) onConfirm();
    return;
  }
  Alert.alert(title, body, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: 'destructive', onPress: onConfirm },
  ]);
}

export default function PrivacyScreen() {
  const qc = useQueryClient();

  const clearCache = () =>
    confirm(
      'Clear saved plant data?',
      'Readings and alerts saved for offline use are removed from this phone. They load again next time you are online.',
      'Clear',
      async () => {
        qc.clear();
        await persister.removeClient();
        showToast({ tone: 'success', title: 'Saved data cleared' });
      },
    );

  const reset = () =>
    confirm(
      'Reset settings?',
      'Theme, accessibility and notification settings go back to their defaults.',
      'Reset',
      () => {
        resetPreferences();
        showToast({ tone: 'success', title: 'Settings reset' });
      },
    );

  return (
    <Screen edges={[]} contentStyle={{ paddingTop: space.lg }}>
      <Section
        title="Stored on this phone"
        footer="Nothing here is sold or used for advertising. LEM has no ads and no tracking.">
        <Group>
          <KeyValue label="Sign-in session" value="Keychain, encrypted" />
          <KeyValue label="Offline plant data" value="Up to 24 h" />
          <KeyValue label="Settings" value="This phone only" />
          <KeyValue label="Assistant chats" value="Not saved" />
        </Group>
      </Section>

      <Section title="Shared with your plant" footer="Push tokens are removed when you sign out or turn push off.">
        <Group>
          <KeyValue label="Push token" value="If push is on" />
          <KeyValue label="Alert actions" value="Who acknowledged" />
          <KeyValue label="Crash reports" value="Not collected" />
        </Group>
      </Section>

      <Section title="Controls">
        <Group>
          <ListRow onPress={clearCache} left={<Icon as={Eraser} />} title="Clear saved plant data" />
          <ListRow onPress={reset} left={<Icon as={RotateCcw} />} title="Reset settings" />
        </Group>
      </Section>

      <Section title="Documents">
        <Group>
          <ListRow
            onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })}
            left={<Icon as={FileText} />}
            title="Privacy policy"
            chevron
          />
          <ListRow
            onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}
            left={<Icon as={FileText} />}
            title="Terms of use"
            chevron
          />
        </Group>
      </Section>
    </Screen>
  );
}
