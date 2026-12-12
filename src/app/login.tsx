import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type TextInputInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';

import { useAuth } from '@/auth/auth-provider';
import { AuthField } from '@/features/sign-in/auth-field';
import { ShiftDial } from '@/features/sign-in/shift-dial';
import { toAppError } from '@/lib/errors';
import { setPreferences, usePreferences } from '@/state/preferences';
import { useReducedMotion } from '@/ui/a11y';
import { BrandMark } from '@/ui/boot-screen';
import { Icon } from '@/ui/icon';
import { CircleHelp, Lock, Mail } from '@/ui/icons';
import { AppText, Button, Row } from '@/ui/primitives';
import { font, hairline, space, useTheme } from '@/ui/theme';

const Credentials = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password is at least 6 characters'),
});

export default function LoginScreen() {
  const t = useTheme();
  const reduced = useReducedMotion();
  const { signInWithPassword, signInDemo, supabaseAvailable } = useAuth();
  const { lastEmail } = usePreferences();
  const [typedEmail, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'password' | 'demo' | null>(null);
  const [heroHeight, setHeroHeight] = useState(0);
  const passwordRef = useRef<TextInputInstance>(null);
  const email = lastEmail ?? typedEmail;

  // The sheet rises once on arrival; a rejected sign-in shakes it.
  const [enter] = useState(() => new Animated.Value(0));
  const [shake] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: reduced ? 0 : 420,
      easing: Easing.bezier(0.2, 0.8, 0.2, 1),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [enter, reduced]);

  const reject = () => {
    if (reduced) return;
    shake.setValue(0);
    Animated.sequence(
      [1, -1, 0.6, -0.6, 0].map((toValue) =>
        Animated.timing(shake, { toValue, duration: 55, useNativeDriver: Platform.OS !== 'web' }),
      ),
    ).start();
  };

  const submit = async () => {
    if (busy) return; // double-tap guard
    setFormError(null);
    const parsed = Credentials.safeParse({ email, password });
    if (!parsed.success) {
      const f = parsed.error.flatten().fieldErrors;
      setFieldErrors({ email: f.email?.[0], password: f.password?.[0] });
      reject();
      return;
    }
    setFieldErrors({});
    setBusy('password');
    try {
      await signInWithPassword(parsed.data.email, parsed.data.password);
      setPreferences({ lastEmail: parsed.data.email });
    } catch (e) {
      setFormError(toAppError(e).message);
      reject();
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

  const switchAccount = () => {
    setPreferences({ lastEmail: null });
    setEmail('');
    setPassword('');
    setFieldErrors({});
    setFormError(null);
  };

  const legal = (doc: 'privacy' | 'terms') => router.push({ pathname: '/legal/[doc]', params: { doc } });

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: t.c.bg }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          bounces={false}>
          <Row style={styles.bar}>
            <Row style={{ gap: space.sm }}>
              <BrandMark size={28} />
              <AppText variant="heading" style={{ fontFamily: font.display, fontSize: 18 }}>
                LEM
              </AppText>
            </Row>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Help"
              onPress={() => router.push('/help')}
              style={styles.help}>
              <Icon as={CircleHelp} tone="faint" size={22} />
            </Pressable>
          </Row>

          <View style={styles.hero} onLayout={(e) => setHeroHeight(e.nativeEvent.layout.height)}>
            {heroHeight ? <ShiftDial size={Math.max(120, Math.min(260, heroHeight - 16))} /> : null}
          </View>

          <Animated.View
            style={[
              styles.sheet,
              {
                backgroundColor: t.c.surface,
                borderColor: t.c.border,
                opacity: enter,
                transform: [
                  { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [56, 0] }) },
                  { translateX: shake.interpolate({ inputRange: [-1, 1], outputRange: [-10, 10] }) },
                ],
              },
            ]}>
            <SafeAreaView edges={['bottom']} style={{ gap: space.lg }}>
              {supabaseAvailable && lastEmail ? (
                <View style={styles.account}>
                  <View style={[styles.avatar, { backgroundColor: t.c.accentWash }]}>
                    <AppText style={{ fontFamily: font.display, fontSize: 22, color: t.c.accentInk }}>
                      {lastEmail.charAt(0).toUpperCase()}
                    </AppText>
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="title" accessibilityRole="header" style={{ fontSize: 22, lineHeight: 28 }}>
                      Welcome back
                    </AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>
                      {lastEmail}
                    </AppText>
                  </View>
                </View>
              ) : (
                <View style={{ gap: space.xs }}>
                  <AppText variant="title" accessibilityRole="header">
                    {supabaseAvailable ? 'Sign in' : 'Try the demo plant'}
                  </AppText>
                  <AppText tone="muted">
                    {supabaseAvailable
                      ? 'See what every meter on the floor is drawing.'
                      : 'Account sign-in is not set up for this build.'}
                  </AppText>
                </View>
              )}

              {supabaseAvailable ? (
                <>
                  {!lastEmail ? (
                    <AuthField
                      label="Work email"
                      icon={Mail}
                      value={typedEmail}
                      onChangeText={setEmail}
                      autoCapitalize="none"
                      autoCorrect={false}
                      autoComplete="email"
                      keyboardType="email-address"
                      textContentType="username"
                      returnKeyType="next"
                      onSubmitEditing={() => passwordRef.current?.focus()}
                      error={fieldErrors.email}
                      editable={!busy}
                    />
                  ) : null}
                  <AuthField
                    inputRef={passwordRef}
                    label="Password"
                    icon={Lock}
                    secure
                    value={password}
                    onChangeText={setPassword}
                    autoCapitalize="none"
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
                  <Button
                    label="Sign in"
                    onPress={submit}
                    loading={busy === 'password'}
                    disabled={busy === 'demo'}
                    style={styles.primary}
                  />
                  <Row style={styles.links}>
                    {lastEmail ? (
                      <Button variant="ghost" compact label="Use another account" onPress={switchAccount} />
                    ) : (
                      <View />
                    )}
                    <Button
                      variant="ghost"
                      compact
                      label="Forgot password?"
                      onPress={() => router.push('/forgot-password')}
                    />
                  </Row>
                  <View style={[styles.rule, { backgroundColor: t.c.border }]} />
                </>
              ) : null}

              <Button
                variant={supabaseAvailable ? 'ghost' : 'primary'}
                label="Explore the demo plant"
                onPress={demo}
                loading={busy === 'demo'}
                disabled={busy === 'password'}
                accessibilityHint="Signs in on this device with a simulated plant. No data leaves the phone."
              />
              <Row style={styles.legal}>
                <Pressable accessibilityRole="link" onPress={() => legal('privacy')} hitSlop={10}>
                  <AppText variant="caption" tone="faint">
                    Privacy
                  </AppText>
                </Pressable>
                <Pressable accessibilityRole="link" onPress={() => legal('terms')} hitSlop={10}>
                  <AppText variant="caption" tone="faint">
                    Terms
                  </AppText>
                </Pressable>
              </Row>
            </SafeAreaView>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  bar: { justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.sm },
  help: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -space.md },
  hero: { flexGrow: 1, flexBasis: 0, minHeight: 140, alignItems: 'center', justifyContent: 'center' },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: hairline,
    borderBottomWidth: 0,
    paddingHorizontal: space.xl,
    paddingTop: space.xl,
    paddingBottom: space.lg,
  },
  account: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  primary: { minHeight: 54, borderRadius: 16 },
  links: { justifyContent: 'space-between' },
  rule: { height: hairline },
  legal: { justifyContent: 'center', gap: space.xl },
});
