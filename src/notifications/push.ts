/**
 * Push notification registration.
 *
 * Flow (see docs/architecture/LLD.md#push-notifications):
 *  1. Create the Android channel BEFORE asking permission (Android 13+ only
 *     shows the system prompt once a channel exists).
 *  2. Ask permission once; respect "denied" and never nag.
 *  3. Get the Expo push token for this install.
 *  4. Upsert it into Supabase `device_push_tokens` (RLS: a user can only write
 *     their own rows). A database webhook on `alerts` INSERT calls the
 *     `push-alerts` Edge Function, which fans out to these tokens.
 *
 * Remote push does not work in Expo Go (SDK 53+ on Android) or on simulators,
 * so registration is skipped there with a clear reason.
 */
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '@/auth/supabase';
import { logger } from '@/lib/logger';

export const ALERTS_CHANNEL = 'alerts';

export type PushRegistration =
  | { status: 'registered'; token: string }
  | { status: 'skipped'; reason: string }
  | { status: 'denied' }
  | { status: 'error'; message: string };

/** Foreground behaviour: the in-app banner already shows alerts, so keep the
 * system banner too (operator might be on another screen) but no sound. */
export function configureForegroundHandling() {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }),
  });
}

async function ensureAndroidChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ALERTS_CHANNEL, {
    name: 'Energy alerts',
    description: 'High power and low power factor alerts from plant meters',
    // eslint-plugin-import cannot follow the `export *` from a .types module;
    // tsc verifies this member exists.
    // eslint-disable-next-line import/namespace
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 150, 250],
    lightColor: '#34D399',
  });
}

export function pushUnsupportedReason(): string | null {
  if (Platform.OS === 'web') return 'Push notifications are not available on web.';
  if (!Device.isDevice) return 'Push notifications need a physical device.';
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return 'Push needs a development or release build; Expo Go cannot receive remote push.';
  }
  if (!supabase) return 'Push needs a Supabase-configured build.';
  return null;
}

export async function registerForPush(userId: string): Promise<PushRegistration> {
  const unsupported = pushUnsupportedReason();
  if (unsupported) return { status: 'skipped', reason: unsupported };

  try {
    await ensureAndroidChannel();

    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted;
    if (!granted && existing.canAskAgain) {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    if (!granted) return { status: 'denied' };

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      (Constants as { easConfig?: { projectId?: string } }).easConfig?.projectId;
    if (!projectId) return { status: 'skipped', reason: 'No EAS projectId configured (run `eas init`).' };

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });

    // RPC rather than a plain upsert: if another user previously signed in on
    // this phone, the row belongs to them and RLS would block the update.
    // claim_push_token reassigns it to the caller (auth.uid()) server-side.
    const { error } = await supabase!.rpc('claim_push_token', {
      p_token: token,
      p_platform: Platform.OS,
      p_app_version: Constants.expoConfig?.version ?? null,
    });
    if (error) throw new Error(error.message);

    logger.info('push', `registered for ${userId}`);
    return { status: 'registered', token };
  } catch (e) {
    logger.error('push', e);
    return { status: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

/** Remove this device's token on sign-out so the next user does not get our alerts. */
export async function unregisterPush(token: string | null) {
  if (!token || !supabase) return;
  const { error } = await supabase.from('device_push_tokens').delete().eq('token', token);
  if (error) logger.warn('push', 'unregister failed', error.message);
}

export { routeFromNotification } from './routing';

/** Upload this device's notification rules + time zone (see set_push_preferences). */
export async function syncPushPreferences(token: string, prefs: Record<string, unknown>) {
  if (!supabase) return;
  let timeZone: string | null = null;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    timeZone = null;
  }
  const { error } = await supabase.rpc('set_push_preferences', {
    p_token: token,
    p_prefs: prefs,
    p_time_zone: timeZone,
  });
  if (error) logger.warn('push', 'preference sync failed', error.message);
}
