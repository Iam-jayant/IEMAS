import Constants from 'expo-constants';
import { router } from 'expo-router';
import {
  Accessibility,
  Activity,
  Bell,
  CircleHelp,
  Database,
  Info,
  Palette,
  Server,
  ShieldCheck,
  Wrench,
} from '@/ui/icons';
import { useState } from 'react';
import { Alert, Linking, Platform, View } from 'react-native';
import { z } from 'zod';

import { useAuth } from '@/auth/auth-provider';
import { apiBaseUrl, env } from '@/config/env';
import { useDataSource } from '@/data/data-source-provider';
import { useHealth } from '@/data/hooks';
import { useGate } from '@/features/update-gate';
import { userMessage } from '@/lib/errors';
import { setPreferences, usePreferences } from '@/state/preferences';
import { Avatar } from '@/ui/avatar';
import { Icon } from '@/ui/icon';
import { AppText, Button, Dot, Group, ListRow, Section, Segmented, TextField, Toggle } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { space } from '@/ui/theme';

const UrlSchema = z
  .string()
  .trim()
  .url('Enter a full URL, like http://192.168.1.20:8000')
  .refine((u) => /^https?:\/\//i.test(u), 'Must start with http:// or https://');

export default function SettingsScreen() {
  const prefs = usePreferences();
  const { user, mode, signOut } = useAuth();
  const ds = useDataSource();
  const health = useHealth();
  const gate = useGate();
  const [urlDraft, setUrlDraft] = useState(prefs.apiUrlOverride ?? '');
  const [urlError, setUrlError] = useState<string | null>(null);
  const demoSession = mode === 'demo';
  const devBuild = env.appEnv !== 'production';

  const saveUrl = () => {
    if (!urlDraft.trim()) {
      setPreferences({ apiUrlOverride: null });
      setUrlError(null);
      return;
    }
    const parsed = UrlSchema.safeParse(urlDraft);
    if (!parsed.success) {
      setUrlError(parsed.error.issues[0]?.message ?? 'Invalid URL');
      return;
    }
    setUrlError(null);
    setPreferences({ apiUrlOverride: parsed.data.replace(/\/+$/, '') });
  };

  const confirmSignOut = () => {
    const go = () => void signOut();
    if (Platform.OS === 'web') return go();
    Alert.alert('Sign out?', 'Saved plant data on this device will be cleared.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: go },
    ]);
  };

  const healthTone = health.isFetching
    ? 'muted'
    : health.isError
      ? 'critical'
      : health.data?.database_connected === false || health.data?.status !== 'healthy'
        ? 'warn'
        : 'ok';
  const healthLine = health.isFetching
    ? 'Checking'
    : health.isError
      ? userMessage(health.error).title
      : health.data
        ? health.data.database_connected === false
          ? 'Database down'
          : health.data.status === 'healthy'
            ? 'Connected'
            : health.data.status
        : 'Not checked';

  const themeLabel = { dark: 'Dark', light: 'Light', system: 'System' }[prefs.theme];

  return (
    <Screen title="Settings">
      <Group>
        <ListRow
          onPress={() => router.push('/account')}
          left={<Avatar email={user?.email} size={44} />}
          title={
            <AppText variant="heading" numberOfLines={1}>
              {user?.email ?? 'Signed in'}
            </AppText>
          }
          subtitle={demoSession ? 'Demo session on this device' : 'Plant account'}
          chevron
          accessibilityLabel={`Account, ${user?.email ?? ''}`}
        />
      </Group>

      {gate.kind === 'ok' && gate.updateAvailable ? (
        <Group>
          <ListRow
            left={<Dot tone="ok" />}
            title="Update available"
            subtitle="A newer version of LEM is in the store"
            right={
              gate.storeUrl ? (
                <Button compact label="Update" onPress={() => void Linking.openURL(gate.storeUrl!)} />
              ) : undefined
            }
          />
        </Group>
      ) : null}

      <Section title="Energy cost" footer="Used to estimate cost from energy. Set it to your plant's tariff.">
        <TariffField />
      </Section>

      <Section title="Preferences">
        <Group>
          <ListRow
            onPress={() => router.push('/notification-settings')}
            left={<Icon as={Bell} />}
            title="Notifications"
            subtitle={
              demoSession ? 'In-app alerts' : prefs.pushEnabled ? 'Push and in-app alerts' : 'In-app alerts only'
            }
            chevron
          />
          <ListRow
            onPress={() => router.push('/accessibility')}
            left={<Icon as={Accessibility} />}
            title="Accessibility"
            subtitle="Text size, contrast, motion"
            chevron
          />
          <ListRow
            left={<Icon as={Palette} />}
            title="Theme"
            subtitle={themeLabel}
            accessibilityLabel={`Theme, ${themeLabel}`}
          />
        </Group>
        <Segmented
          accessibilityLabel="Theme"
          value={prefs.theme}
          onChange={(v) => setPreferences({ theme: v })}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
            { value: 'system', label: 'System' },
          ]}
        />
      </Section>

      <Section
        title="Plant data"
        footer={
          demoSession
            ? 'Demo sessions always use simulated data. Sign in with a plant account for live data.'
            : undefined
        }>
        <Segmented
          accessibilityLabel="Data source"
          value={demoSession ? 'demo' : prefs.dataSource}
          onChange={(v) => setPreferences({ dataSource: v })}
          options={[
            { value: 'live', label: 'Live plant' },
            { value: 'demo', label: 'Demo' },
          ]}
        />
        <Group>
          <ListRow
            onPress={() => health.refetch()}
            left={<Icon as={Activity} />}
            title="Connection"
            subtitle={`Tap to check (${ds.kind === 'demo' ? 'demo plant' : 'live server'})`}
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Dot tone={healthTone} size={6} />
                <AppText variant="mono" tone={healthTone === 'critical' ? 'critical' : 'muted'}>
                  {healthLine}
                </AppText>
              </View>
            }
            accessibilityLabel={`Check connection. ${healthLine}`}
          />
        </Group>
      </Section>

      <Section title="Support">
        <Group>
          <ListRow onPress={() => router.push('/help')} left={<Icon as={CircleHelp} />} title="Help" chevron />
          <ListRow
            onPress={() => router.push('/privacy')}
            left={<Icon as={ShieldCheck} />}
            title="Privacy and data"
            chevron
          />
          <ListRow
            onPress={() => router.push('/about')}
            left={<Icon as={Info} />}
            title="About LEM"
            subtitle={`Version ${Constants.expoConfig?.version ?? '—'}`}
            chevron
          />
        </Group>
      </Section>

      {devBuild ? (
        <Section title="Developer" footer="Only in development and preview builds.">
          <TextField
            left={<Icon as={Server} tone="faint" />}
            placeholder={apiBaseUrl}
            value={urlDraft}
            onChangeText={setUrlDraft}
            onBlur={saveUrl}
            onSubmitEditing={saveUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            error={urlError}
            hint="Server address. On a phone use your computer's LAN IP, not localhost."
          />
          <Group>
            <ListRow
              left={<Icon as={Wrench} />}
              title="Chaos mode"
              subtitle="Demo data fails 25% of requests"
              right={
                <Toggle label="Chaos mode" value={prefs.chaosMode} onChange={(v) => setPreferences({ chaosMode: v })} />
              }
            />
            <ListRow
              onPress={() => router.push('/diagnostics')}
              left={<Icon as={Database} />}
              title="Diagnostics"
              chevron
            />
          </Group>
        </Section>
      ) : null}

      <Button variant="danger" label="Sign out" onPress={confirmSignOut} />
    </Screen>
  );
}

function TariffField() {
  const { tariffPerKwh } = usePreferences();
  const [text, setText] = useState(String(tariffPerKwh));
  const value = Number(text.replace(',', '.'));
  const valid = Number.isFinite(value) && value > 0 && value <= 1000;
  return (
    <TextField
      accessibilityLabel="Rupees per kilowatt hour"
      label="Rupees per kWh"
      keyboardType="decimal-pad"
      value={text}
      onChangeText={(next) => {
        setText(next);
        const n = Number(next.replace(',', '.'));
        if (Number.isFinite(n) && n > 0 && n <= 1000) setPreferences({ tariffPerKwh: n });
      }}
      error={valid ? null : 'Enter a price above 0'}
    />
  );
}
