import type { PushRegistration } from './push';

/**
 * Web build: expo-notifications has no web implementation for push tokens or
 * notification responses (calling them throws UnavailabilityError). Metro
 * resolves this file instead of use-push-notifications.ts on web.
 */
export function usePushNotifications(): PushRegistration | null {
  return { status: 'skipped', reason: 'Push notifications are not available on web.' };
}
