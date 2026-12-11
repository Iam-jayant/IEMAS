import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { z } from 'zod';

import { useAuth } from '@/auth/auth-provider';
import { toAppError } from '@/lib/errors';
import { Icon } from '@/ui/icon';
import { Mail } from '@/ui/icons';
import { AppText, Button, TextField } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { space } from '@/ui/theme';

const Email = z.string().trim().email('Enter a valid email address');

export default function ForgotPasswordScreen() {
  const { requestPasswordReset, supabaseAvailable } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    const parsed = Email.safeParse(email);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await requestPasswordReset(parsed.data);
      setSent(parsed.data);
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };

  if (!supabaseAvailable) {
    return (
      <Screen edges={[]} contentStyle={{ paddingTop: space.xl }}>
        <AppText variant="title">Ask your administrator</AppText>
        <AppText tone="muted">
          Accounts for this build are managed by your plant administrator. They can reset your password for you.
        </AppText>
        <Button variant="secondary" label="Back to sign in" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (sent) {
    return (
      <Screen edges={[]} contentStyle={{ paddingTop: space.xl }}>
        <Icon as={Mail} tone="accent" size={28} />
        <AppText variant="title" accessibilityRole="header">
          Check your email
        </AppText>
        <AppText tone="muted" accessibilityLiveRegion="polite">
          If {sent} has an account, a reset link is on its way. The link opens in your browser; then sign in here with
          the new password.
        </AppText>
        <View style={{ gap: space.sm }}>
          <Button label="Back to sign in" onPress={() => router.back()} />
          <Button variant="ghost" label="Use a different email" onPress={() => setSent(null)} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={[]} contentStyle={{ paddingTop: space.xl }}>
      <View style={{ gap: space.sm }}>
        <AppText variant="title" accessibilityRole="header">
          Reset your password
        </AppText>
        <AppText tone="muted">Enter your work email and we will send you a link to choose a new password.</AppText>
      </View>
      <TextField
        label="Work email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="send"
        onSubmitEditing={submit}
        error={error}
        autoFocus
      />
      <Button label="Send reset link" onPress={submit} loading={busy} />
    </Screen>
  );
}
