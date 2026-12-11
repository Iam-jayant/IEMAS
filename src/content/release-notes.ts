/**
 * "What's new" content, shown once after an update (never on a fresh
 * install; onboarding covers that). Add an entry with every release that
 * changes something users see. Keep it to three short items.
 */
import Constants from 'expo-constants';

export const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';

export interface ReleaseNote {
  title: string;
  body: string;
}

export const RELEASE_NOTES: Record<string, ReleaseNote[]> = {
  '1.0.0': [
    {
      title: 'Live plant load',
      body: 'One figure for the whole plant, over a 24 hour trace that updates as meters report.',
    },
    {
      title: 'Alerts that reach you',
      body: 'High power and low power factor alerts arrive as notifications, with quiet hours.',
    },
    { title: 'Works offline', body: 'Everything you opened stays readable on the shop floor without signal.' },
  ],
};

export function hasReleaseNotes(version: string): boolean {
  return (RELEASE_NOTES[version]?.length ?? 0) > 0;
}
