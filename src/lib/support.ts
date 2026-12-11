/**
 * Support channel: a pre-filled email to EXPO_PUBLIC_SUPPORT_EMAIL.
 * The device summary contains no tokens, no plant data and no logs, only what
 * a support engineer needs to reproduce an issue.
 */
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';

import { env } from '@/config/env';

export const supportAvailable = (): boolean => Boolean(env.supportEmail);

export function deviceSummary(extra: Record<string, string | undefined> = {}): string {
  const lines = {
    App: `${Constants.expoConfig?.name ?? 'LEM'} ${Constants.expoConfig?.version ?? '?'}`,
    Environment: env.appEnv,
    Platform: `${Platform.OS} ${String(Platform.Version)}`,
    ...extra,
  };
  return Object.entries(lines)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
}

export function supportMailto(subject: string, body: string): string | null {
  if (!env.supportEmail) return null;
  return `mailto:${env.supportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Opens the mail app. Returns false if no support address or no mail app. */
export async function openSupportEmail(subject: string, body: string): Promise<boolean> {
  const url = supportMailto(subject, body);
  if (!url) return false;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
