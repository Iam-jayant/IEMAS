import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';

import { useAuth } from '@/auth/auth-provider';
import { toAppError } from '@/lib/errors';
import { deviceSummary, openSupportEmail, supportAvailable } from '@/lib/support';
import { showToast } from '@/state/toasts';
import { Avatar } from '@/ui/avatar';
import { Icon } from '@/ui/icon';
import { KeyRound, LogOut, MonitorSmartphone, Trash2 } from '@/ui/icons';
import { AppText, Group, KeyValue, ListRow, Section } from '@/ui/primitives';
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

export default function AccountScreen() {
  const { user, mode, signOut, requestPasswordReset } = useAuth();
  const demo = mode === 'demo';
  const [busy, setBusy] = useState(false);

  const changePassword = async () => {
    if (!user?.email || busy) return;
    setBusy(true);
    try {
      await requestPasswordReset(user.email);
      showToast({ tone: 'success', title: 'Reset link sent', body: `Check ${user.email}` });
    } catch (e) {
      showToast({ tone: 'critical', title: 'Could not send link', body: toAppError(e).message });
    } finally {
      setBusy(false);
    }
  };

  const signOutEverywhere = () =>
    confirm(
      'Sign out on all devices?',
      'Every phone and browser signed in to this account will need to sign in again. Use this if a device was lost.',
      'Sign out everywhere',
      () => void signOut({ everywhere: true }),
    );

  const requestDeletion = () =>
    confirm(
      'Delete your account?',
      'Plant accounts are managed by your organisation. This sends a deletion request to support; your account and its device registrations are removed within 30 days. Plant data belongs to the plant and is not deleted.',
      'Send request',
      async () => {
        const ok = await openSupportEmail(
          'Account deletion request',
          `Please delete my LEM account.\n\nAccount: ${user?.email ?? ''}\nUser ID: ${user?.id ?? ''}\n\n${deviceSummary()}`,
        );
        if (!ok)
          showToast({
            tone: 'warning',
            title: 'No mail app',
            body: 'Ask your plant administrator to remove the account',
          });
      },
    );

  return (
    <Screen edges={[]} contentStyle={{ paddingTop: space.lg }}>
      <View style={{ alignItems: 'center', gap: space.md }}>
        <Avatar email={user?.email} size={72} />
        <View style={{ alignItems: 'center', gap: space.xs }}>
          <AppText variant="heading">{user?.email ?? '—'}</AppText>
          <AppText variant="caption" tone="faint">
            {demo ? 'Demo session on this device' : 'Plant account'}
          </AppText>
        </View>
      </View>

      <Section title="Details">
        <Group>
          <KeyValue label="Email" value={user?.email ?? '—'} />
          <KeyValue label="Account type" value={demo ? 'Demo' : 'Plant'} />
          <KeyValue label="User ID" value={user?.id ? `${user.id.slice(0, 8)}…` : '—'} />
        </Group>
      </Section>

      {demo ? (
        <Section footer="Demo sessions keep everything on this phone. Sign out to sign in with a plant account.">
          <Group>
            <ListRow
              onPress={() => void signOut()}
              left={<Icon as={LogOut} />}
              title="Leave demo and sign in"
              chevron
            />
          </Group>
        </Section>
      ) : (
        <>
          <Section title="Security">
            <Group>
              <ListRow
                onPress={changePassword}
                left={<Icon as={KeyRound} />}
                title={busy ? 'Sending link' : 'Change password'}
                subtitle="We email you a secure link"
              />
              <ListRow
                onPress={signOutEverywhere}
                left={<Icon as={MonitorSmartphone} />}
                title="Sign out on all devices"
                subtitle="For a lost or shared phone"
              />
            </Group>
          </Section>
          <Section
            footer={
              supportAvailable() ? undefined : 'Account deletion is handled by your plant administrator for this build.'
            }>
            <Group>
              <ListRow
                onPress={supportAvailable() ? requestDeletion : () => router.push('/help')}
                left={<Icon as={Trash2} tone="critical" />}
                title={
                  <AppText variant="label" tone="critical">
                    Delete account
                  </AppText>
                }
                chevron
              />
            </Group>
          </Section>
        </>
      )}
    </Screen>
  );
}
