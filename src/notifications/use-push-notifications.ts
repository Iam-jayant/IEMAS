import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/auth/auth-provider';
import { usePreferences } from '@/state/preferences';

import {
  registerForPush,
  routeFromNotification,
  syncPushPreferences,
  unregisterPush,
  type PushRegistration,
} from './push';

/**
 * Registers for push when signed in with a real account and the user has push
 * enabled; routes notification taps (including the tap that cold-started the
 * app) to the alert screen.
 */
export function usePushNotifications(): PushRegistration | null {
  const { status, mode, user } = useAuth();
  const prefs = usePreferences();
  const { pushEnabled, pushPrimerSeen } = prefs;
  const [reg, setReg] = useState<PushRegistration | null>(null);
  const tokenRef = useRef<string | null>(null);

  useEffect(() => {
    // Never trigger the OS permission dialog before the in-app primer was shown.
    if (status !== 'signed-in' || mode !== 'supabase' || !user || !pushPrimerSeen) return;
    if (!pushEnabled) {
      void unregisterPush(tokenRef.current);
      tokenRef.current = null;
      return;
    }
    let cancelled = false;
    registerForPush(user.id).then((r) => {
      if (cancelled) return;
      if (r.status === 'registered') tokenRef.current = r.token;
      setReg(r);
    });
    return () => {
      cancelled = true;
    };
  }, [status, mode, user, pushEnabled, pushPrimerSeen]);

  // Keep the server's copy of this device's notification rules in sync, so push
  // follows the same types / critical-only / quiet hours as in-app banners.
  const registeredToken = reg?.status === 'registered' ? reg.token : null;
  const rules = JSON.stringify({
    notifyHighPower: prefs.notifyHighPower,
    notifyLowPowerFactor: prefs.notifyLowPowerFactor,
    criticalOnly: prefs.criticalOnly,
    quietHours: prefs.quietHours,
  });
  useEffect(() => {
    if (!registeredToken) return;
    const id = setTimeout(() => void syncPushPreferences(registeredToken, JSON.parse(rules)), 800);
    return () => clearTimeout(id);
  }, [registeredToken, rules]);

  // On sign-out, stop this device receiving the previous user's alerts.
  useEffect(() => {
    if (status === 'signed-out' && tokenRef.current) {
      void unregisterPush(tokenRef.current);
      tokenRef.current = null;
    }
  }, [status]);

  // Tap handling. useLastNotificationResponse also covers the cold-start case
  // where the tap launched the app before any listener was attached.
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (Platform.OS === 'web' || status !== 'signed-in' || !last) return;
    const route = routeFromNotification(last.notification.request.content.data);
    if (route) router.push(route as never);
    void Notifications.clearLastNotificationResponseAsync();
  }, [last, status]);

  // Derived rather than set in the effect (avoids a cascading render).
  return pushEnabled ? reg : { status: 'skipped', reason: 'Turned off in Settings.' };
}
