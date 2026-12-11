import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Linking, View } from 'react-native';

import { env } from '@/config/env';
import { APP_VERSION } from '@/content/release-notes';
import { useGate } from '@/features/update-gate';
import { BrandMark } from '@/ui/boot-screen';
import { Icon } from '@/ui/icon';
import { FileText, Package } from '@/ui/icons';
import { AppText, Button, Group, KeyValue, ListRow, Section } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { space } from '@/ui/theme';

/** runtimeVersion is a policy object in app config; with `appVersion` it equals the version. */
function runtimeLabel(): string {
  const rv = Constants.expoConfig?.runtimeVersion;
  return typeof rv === 'string' ? rv : APP_VERSION;
}

export default function AboutScreen() {
  const gate = useGate();
  return (
    <Screen edges={[]} contentStyle={{ paddingTop: space.xl }}>
      <View style={{ alignItems: 'center', gap: space.md }}>
        <BrandMark size={80} />
        <View style={{ alignItems: 'center', gap: space.xs }}>
          <AppText variant="title">LEM</AppText>
          <AppText tone="muted">Lemken Energy Monitor</AppText>
          <AppText variant="caption" tone="faint" style={{ textAlign: 'center' }}>
            The mobile companion to the IEMAS energy monitoring system
          </AppText>
        </View>
      </View>

      {gate.kind === 'ok' && gate.updateAvailable ? (
        <Group inset style={{ gap: space.md }}>
          <AppText variant="label">A newer version is available</AppText>
          {gate.storeUrl ? (
            <Button compact label="Update" onPress={() => void Linking.openURL(gate.storeUrl!)} />
          ) : null}
        </Group>
      ) : null}

      <Section title="This version">
        <Group>
          <KeyValue label="Version" value={APP_VERSION} />
          <KeyValue label="Build" value={Application.nativeBuildVersion ?? 'dev'} />
          <KeyValue label="Runtime" value={runtimeLabel()} />
          <KeyValue label="Channel" value={env.appEnv} />
        </Group>
      </Section>

      <Section title="Legal">
        <Group>
          <ListRow
            onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}
            left={<Icon as={FileText} />}
            title="Terms of use"
            chevron
          />
          <ListRow
            onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })}
            left={<Icon as={FileText} />}
            title="Privacy policy"
            chevron
          />
          <ListRow
            onPress={() => router.push('/licenses')}
            left={<Icon as={Package} />}
            title="Open-source licenses"
            chevron
          />
        </Group>
      </Section>
    </Screen>
  );
}
