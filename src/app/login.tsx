import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { useAuth } from '@/auth/auth-provider';
import { toAppError } from '@/lib/errors';
import { AppText, Button, LiveDot, Row, TextField } from '@/ui/primitives';
import { font, space, useTheme } from '@/ui/theme';

const Credentials = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password is at least 6 characters'),
});

export default function LoginScreen() {
  const t = useTheme();
  const { signInWithPassword, signInDemo, supabaseAvailable } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'password' | 'demo' | null>(null);

  const submit = async () => {
    if (busy) return; // double-tap guard
    setFormError(null);
    const parsed = Credentials.safeParse({ email, password });
    if (!parsed.success) {
      const f = parsed.error.flatten().fieldErrors;
      setFieldErrors({ email: f.email?.[0], password: f.password?.[0] });
      return;
    }
    setFieldErrors({});
    setBusy('password');
    try {
      await signInWithPassword(parsed.data.email, parsed.data.password);
    } catch (e) {
      setFormError(toAppError(e).message);
    } finally {
      setBusy(null);
    }
  };

  const demo = async () => {
    if (busy) return;
    setBusy('demo');
    try {
      await signInDemo();
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: t.c.bg }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.container}>
          <Row style={{ gap: space.sm }}>
            <LiveDot />
            <AppText variant="heading" style={{ fontFamily: font.display, fontSize: 18 }}>
              LEM
            </AppText>
            <AppText variant="label" tone="faint">
              Energy Monitor
            </AppText>
          </Row>

          <View style={styles.headline}>
            <AppText variant="display" accessibilityRole="header">
              Every meter on the plant floor, live
            </AppText>
            <AppText tone="muted">
              Load, power factor and threshold alerts from the IEMAS meters, in your pocket on the shop floor.
            </AppText>
          </View>

          <View style={{ gap: space.lg }}>
            {supabaseAvailable ? (
              <>
                <TextField
                  label="Work email"
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="username"
                  returnKeyType="next"
                  error={fieldErrors.email}
                  editable={!busy}
                />
                <TextField
                  label="Password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={submit}
                  error={fieldErrors.password}
                  editable={!busy}
                />
                {formError ? (
                  <AppText tone="critical" accessibilityRole="alert">
                    {formError}
                  </AppText>
                ) : null}
                <Button label="Sign in" onPress={submit} loading={busy === 'password'} disabled={busy === 'demo'} />
                <Button
                  variant="ghost"
                  compact
                  label="Forgot password?"
                  onPress={() => router.push('/forgot-password')}
                />
              </>
            ) : null}
            <Button
              label="Explore the demo plant"
              variant={supabaseAvailable ? 'secondary' : 'primary'}
              onPress={demo}
              loading={busy === 'demo'}
              disabled={busy === 'password'}
              accessibilityHint="Signs in on this device with a simulated plant. No data leaves the phone."
            />
            <AppText variant="caption" tone="faint" style={{ textAlign: 'center' }}>
              {supabaseAvailable
                ? 'No account? Your plant administrator can invite you'
                : 'Account sign-in is not set up for this build'}
            </AppText>
            <Row style={{ justifyContent: 'center', gap: space.lg }}>
              <Button variant="ghost" compact label="Help" onPress={() => router.push('/help')} />
              <Button
                variant="ghost"
                compact
                label="Privacy"
                onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacy' } })}
              />
              <Button
                variant="ghost"
                compact
                label="Terms"
                onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terms' } })}
              />
            </Row>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flex: 1,
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xl,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    gap: space.xxl,
  },
  headline: { flex: 1, justifyContent: 'center', gap: space.md },
});
