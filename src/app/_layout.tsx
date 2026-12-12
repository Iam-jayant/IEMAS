/**
 * Root layout: providers (outermost = fewest dependencies) and the route guard.
 *
 *   ErrorBoundary
 *    └ SafeAreaProvider
 *       └ PersistQueryClientProvider   cache survives restarts -> offline-first
 *          └ AuthProvider              session restore from keychain
 *             └ DataSourceProvider     live | demo, depends on auth + prefs
 *                └ RealtimeProvider    one socket per signed-in session
 *                   └ Stack            Stack.Protected switches app <-> login
 */
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono/400Regular';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium';
import { SpaceGrotesk_400Regular } from '@expo-google-fonts/space-grotesk/400Regular';
import { SpaceGrotesk_500Medium } from '@expo-google-fonts/space-grotesk/500Medium';
import { useIsRestoring, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, ThemeProvider, router, useRootNavigationState } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from '@/auth/auth-provider';
import { DataSourceProvider } from '@/data/data-source-provider';
import {
  CACHE_BUSTER,
  createQueryClient,
  persister,
  shouldPersistQuery,
  wireReactNativeSignals,
} from '@/data/query-client';
import { APP_VERSION, hasReleaseNotes } from '@/content/release-notes';
import { compareVersions } from '@/domain/version';
import { UpdateGate } from '@/features/update-gate';
import { configureForegroundHandling, pushUnsupportedReason } from '@/notifications/push';
import { usePushNotifications } from '@/notifications/use-push-notifications';
import { RealtimeProvider } from '@/realtime/realtime-provider';
import { hydratePreferences, setPreferences, usePreferences, usePreferencesHydrated } from '@/state/preferences';
import { AppStack as Stack } from '@/ui/app-stack';
import { BootScreen } from '@/ui/boot-screen';
import { ErrorBoundary } from '@/ui/error-boundary';
import { font, useTheme } from '@/ui/theme';
import { ToastHost } from '@/ui/toast-host';

void SplashScreen.preventAutoHideAsync();
configureForegroundHandling();
wireReactNativeSignals();
void hydratePreferences();

const queryClient = createQueryClient();

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <PersistQueryClientProvider
          client={queryClient}
          persistOptions={{
            persister,
            maxAge: 24 * 60 * 60_000,
            buster: CACHE_BUSTER,
            dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
          }}>
          <AuthProvider>
            <AppShell />
          </AuthProvider>
        </PersistQueryClientProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

function AppShell() {
  const { status } = useAuth();
  const prefsReady = usePreferencesHydrated();
  const isRestoring = useIsRestoring();
  // IEMAS type: Space Grotesk (display), Inter (UI), JetBrains Mono (figures).
  // If loading fails the app still starts, falling back to system fonts.
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
  });
  const fontsReady = fontsLoaded || Boolean(fontError);
  const dataReady = prefsReady && status !== 'loading' && !isRestoring;

  // Keep the boot screen up for a short minimum so it never flashes.
  const [minElapsed, setMinElapsed] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setMinElapsed(true), 700);
    return () => clearTimeout(id);
  }, []);

  // Native splash → branded boot screen as soon as fonts are ready.
  useEffect(() => {
    if (fontsReady) void SplashScreen.hideAsync();
  }, [fontsReady]);

  if (!fontsReady) return null; // native splash still visible
  if (!dataReady || !minElapsed) return <BootScreen />;

  return (
    <DataSourceProvider>
      <RealtimeProvider enabled={status === 'signed-in'}>
        <UpdateGate>
          <Navigation />
        </UpdateGate>
      </RealtimeProvider>
    </DataSourceProvider>
  );
}

function Navigation() {
  const { status, mode } = useAuth();
  const signedIn = status === 'signed-in';
  const prefs = usePreferences();
  const t = useTheme();
  const qc = useQueryClient();
  const wasSignedIn = useRef(signedIn);
  const navReady = Boolean(useRootNavigationState()?.key);

  usePushNotifications();

  // Privacy: wipe cached plant data on sign-out so the next person to use a
  // shared shop-floor phone cannot read it offline.
  useEffect(() => {
    if (wasSignedIn.current && !signedIn) {
      qc.clear();
      void persister.removeClient();
    }
    wasSignedIn.current = signedIn;
  }, [signedIn, qc]);

  // One-time prompts after sign-in, at most one per launch:
  // 1. notification primer (before the OS dialog), 2. "What's new" after an update.
  const prompted = useRef(false);
  useEffect(() => {
    if (!navReady || !signedIn || prompted.current) return;
    const version = APP_VERSION;
    if (prefs.lastSeenVersion === null) {
      // Fresh install: onboarding already explained the app.
      setPreferences({ lastSeenVersion: version });
    }
    if (mode === 'supabase' && prefs.pushEnabled && !prefs.pushPrimerSeen && !pushUnsupportedReason()) {
      prompted.current = true;
      router.push('/notifications-primer');
      return;
    }
    if (prefs.lastSeenVersion && compareVersions(version, prefs.lastSeenVersion) > 0 && hasReleaseNotes(version)) {
      prompted.current = true;
      router.push('/whats-new');
    }
  }, [navReady, signedIn, mode, prefs.lastSeenVersion, prefs.pushPrimerSeen, prefs.pushEnabled]);

  const base = t.scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: t.c.bg,
      card: t.c.surface,
      text: t.c.text,
      border: t.c.border,
      primary: t.c.accentInk,
    },
  };

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerTintColor: t.c.accentInk,
          headerBackButtonDisplayMode: 'minimal',
          headerStyle: { backgroundColor: t.c.bg },
          headerShadowVisible: false,
          headerTitleStyle: { fontFamily: font.semibold, color: t.c.text, fontSize: 16 },
          contentStyle: { backgroundColor: t.c.bg },
        }}>
        {/* Explicit redirects: without them the router falls back to the first
            unguarded screen (Help) when a guarded route is opened. */}
        <Stack.Protected guard={signedIn} redirectTo={prefs.onboardingDone ? '/login' : '/onboarding'}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="meter/[meterId]" options={{ title: 'Meter' }} />
          <Stack.Screen name="alert/[alertId]" options={{ title: 'Alert' }} />
          <Stack.Screen name="account" options={{ title: 'Account' }} />
          <Stack.Screen name="notification-settings" options={{ title: 'Notifications' }} />
          <Stack.Screen name="accessibility" options={{ title: 'Accessibility' }} />
          <Stack.Screen name="privacy" options={{ title: 'Privacy and data' }} />
          <Stack.Screen name="diagnostics" options={{ title: 'Diagnostics' }} />
          <Stack.Screen name="notifications-primer" options={{ presentation: 'modal', headerShown: false }} />
          <Stack.Screen name="whats-new" options={{ presentation: 'modal', headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn && !prefs.onboardingDone} redirectTo={signedIn ? '/' : '/login'}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn} redirectTo="/">
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="forgot-password" options={{ title: 'Reset password' }} />
        </Stack.Protected>
        {/* Reachable signed in or out (login links to help and legal). */}
        <Stack.Screen name="help" options={{ title: 'Help' }} />
        <Stack.Screen name="about" options={{ title: 'About' }} />
        <Stack.Screen name="legal/[doc]" options={{ title: '' }} />
        <Stack.Screen name="licenses" options={{ title: 'Open-source licenses' }} />
      </Stack>
      <ToastHost />
    </ThemeProvider>
  );
}
