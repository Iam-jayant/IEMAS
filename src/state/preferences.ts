/**
 * User preferences, persisted to AsyncStorage.
 *
 * Implemented as a tiny external store (useSyncExternalStore) instead of a
 * context so that non-React modules (the data-source factory, notification
 * handlers) can read the current value synchronously.
 *
 * Stored JSON is versioned and validated on load: a corrupted or older blob
 * falls back to defaults field by field instead of crashing the app on launch.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

import { env } from '@/config/env';
import { logger } from '@/lib/logger';

const KEY = 'lem.preferences.v1';

export const PreferencesSchema = z.object({
  dataSource: z.enum(['live', 'demo']).catch(env.defaultDataSource),
  /** Overrides EXPO_PUBLIC_API_URL, e.g. to point at a laptop on the LAN. */
  apiUrlOverride: z.string().url().nullable().catch(null),
  theme: z.enum(['system', 'light', 'dark']).catch('dark'),
  pushEnabled: z.boolean().catch(true),
  hapticsEnabled: z.boolean().catch(true),
  /** Developer: inject failures into the demo data source. */
  chaosMode: z.boolean().catch(false),

  // First-run and release flow
  onboardingDone: z.boolean().catch(false),
  /** Electricity price used to turn kWh into money, in rupees. */
  tariffPerKwh: z.number().positive().max(1000).catch(8.5),
  /** Last account signed in on this device, so sign-in only asks for the password. */
  lastEmail: z.string().email().nullable().catch(null),
  /** App version whose "What's new" the user has seen. null = fresh install. */
  lastSeenVersion: z.string().nullable().catch(null),
  /** The in-app explanation shown before the OS notification prompt. */
  pushPrimerSeen: z.boolean().catch(false),

  // Accessibility (on top of the OS settings, never instead of them)
  /** Extra text scale applied on top of the OS font size. */
  textScale: z.enum(['default', 'large', 'larger']).catch('default'),
  /** Stronger text and borders for bright shop-floor light or low vision. */
  highContrast: z.boolean().catch(false),
  /** system = follow the OS "Reduce motion" setting. */
  reduceMotion: z.enum(['system', 'on', 'off']).catch('system'),
  /** Spell values out for screen readers (e.g. "kilowatts" instead of "kW"). */
  verboseLabels: z.boolean().catch(false),

  // Notification rules (also synced to the server for push)
  notifyHighPower: z.boolean().catch(true),
  notifyLowPowerFactor: z.boolean().catch(true),
  /** Only critical alerts notify. */
  criticalOnly: z.boolean().catch(false),
  quietHours: z
    .object({ enabled: z.boolean(), start: z.number().int().min(0).max(23), end: z.number().int().min(0).max(23) })
    .catch({ enabled: false, start: 22, end: 6 }),
});
export type Preferences = z.infer<typeof PreferencesSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
  dataSource: env.defaultDataSource,
  apiUrlOverride: null,
  theme: 'dark', // IEMAS is dark-first; users can pick System or Light
  pushEnabled: true,
  hapticsEnabled: true,
  chaosMode: false,
  onboardingDone: false,
  tariffPerKwh: 8.5,
  lastEmail: null,
  lastSeenVersion: null,
  pushPrimerSeen: false,
  textScale: 'default',
  highContrast: false,
  reduceMotion: 'system',
  verboseLabels: false,
  notifyHighPower: true,
  notifyLowPowerFactor: true,
  criticalOnly: false,
  quietHours: { enabled: false, start: 22, end: 6 },
};

let state: Preferences = DEFAULT_PREFERENCES;
let hydrated = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export async function hydratePreferences(): Promise<void> {
  if (hydrated) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = PreferencesSchema.safeParse({ ...DEFAULT_PREFERENCES, ...JSON.parse(raw) });
      if (parsed.success) state = parsed.data;
    }
  } catch (e) {
    logger.warn('prefs', 'could not read preferences, using defaults', e);
  }
  hydrated = true;
  emit();
}

export function getPreferences(): Preferences {
  return state;
}

export function setPreferences(patch: Partial<Preferences>): void {
  state = { ...state, ...patch };
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch((e) => logger.warn('prefs', 'persist failed', e));
}

export function subscribePreferences(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribePreferences, getPreferences, getPreferences);
}

export function usePreferencesHydrated(): boolean {
  return useSyncExternalStore(
    subscribePreferences,
    () => hydrated,
    () => hydrated,
  );
}

/** Restore every preference to its default (Privacy & data > Reset app). */
export function resetPreferences(): void {
  setPreferences({ ...DEFAULT_PREFERENCES, onboardingDone: true, lastSeenVersion: state.lastSeenVersion });
}
