/**
 * Dynamic Expo config. One codebase, three installable variants:
 *
 *   APP_ENV=development  "LEM Dev"      com.iamjayant.lem.dev
 *   APP_ENV=preview      "LEM Preview"  com.iamjayant.lem.preview
 *   APP_ENV=production   "LEM"          com.iamjayant.lem
 *
 * Distinct bundle IDs let QA keep production and a preview build on the same
 * phone. APP_ENV is set per build profile in eas.json.
 *
 * Native folders (ios/, android/) are generated from this file (Continuous
 * Native Generation) and are git-ignored. Never edit them by hand.
 */
import type { ConfigContext, ExpoConfig } from 'expo/config';

type AppEnv = 'development' | 'preview' | 'production';
const APP_ENV = (process.env.APP_ENV ?? process.env.EXPO_PUBLIC_APP_ENV ?? 'development') as AppEnv;

const variant = {
  development: { name: 'LEM Dev', suffix: '.dev', scheme: 'lem-dev' },
  preview: { name: 'LEM Preview', suffix: '.preview', scheme: 'lem-preview' },
  production: { name: 'LEM', suffix: '', scheme: 'lem' },
}[APP_ENV];

const BUNDLE_ID = `com.iamjayant.lem${variant.suffix}`;

/** The Expo project this app builds under (an identifier, not a secret). */
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID ?? '2c8b78ea-0cdb-45dd-945f-359dc7b14cb9';
/** Over-the-air updates need expo-updates, so they are opt-in. */
const OTA_UPDATES = process.env.EAS_UPDATES === '1';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: variant.name,
  slug: 'lemken-energy-monitor',
  owner: process.env.EAS_OWNER ?? 'iam-jayant',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: variant.scheme,
  userInterfaceStyle: 'automatic',
  // Runtime version = app version: an OTA update only reaches binaries with the
  // same native layer. Bump `version` whenever native dependencies change.
  runtimeVersion: { policy: 'appVersion' },
  updates: OTA_UPDATES ? { url: `https://u.expo.dev/${EAS_PROJECT_ID}`, fallbackToCacheTimeout: 0 } : undefined,
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: true,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // Development builds talk to a laptop backend over plain HTTP on the LAN.
      // Production keeps App Transport Security fully on (HTTPS only).
      ...(APP_ENV === 'production' ? {} : { NSAppTransportSecurity: { NSAllowsLocalNetworking: true } }),
    },
  },
  android: {
    package: BUNDLE_ID,
    adaptiveIcon: {
      backgroundColor: '#000000',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Only the permissions we use. Notifications: Android 13+ runtime prompt.
    permissions: ['android.permission.POST_NOTIFICATIONS'],
    blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'],
  },
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#000000',
        image: './assets/images/splash-icon.png',
        imageWidth: 120,
      },
    ],
    [
      'expo-notifications',
      {
        color: '#34D399',
        defaultChannel: 'alerts',
      },
    ],
    [
      'expo-build-properties',
      {
        // Plain HTTP to a LAN backend in dev/preview only.
        android: { usesCleartextTraffic: APP_ENV !== 'production' },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    appEnv: APP_ENV,
    eas: EAS_PROJECT_ID ? { projectId: EAS_PROJECT_ID } : undefined,
  },
});
