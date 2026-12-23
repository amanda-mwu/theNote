import type { ConfigContext, ExpoConfig } from 'expo/config';

import { publicConfigProblems, type PublicValues } from './src/data/env.ts';

const VARIANTS = {
  development: { name: 'The Note (Dev)', id: 'dev.thenote.app.dev' },
  preview: { name: 'The Note (Preview)', id: 'dev.thenote.app.preview' },
  production: { name: 'The Note', id: 'dev.thenote.app' },
} as const;
type Variant = keyof typeof VARIANTS;

const variant = (process.env.APP_VARIANT ?? 'development') as Variant;
if (!(variant in VARIANTS)) throw new Error(`APP_VARIANT must be one of ${Object.keys(VARIANTS).join(', ')}.`);
const production = variant === 'production';

// Development and preview builds may use a local server; a production build may not be made without
// the real one. The values are public, but a wrong one would ship an app that cannot work.
if (production) {
  const problems = publicConfigProblems(process.env as PublicValues, true);
  if (process.env.EXPO_PUBLIC_VARIANT !== 'production') problems.push('EXPO_PUBLIC_VARIANT must be production.');
  if (problems.length > 0) throw new Error(`Production build refused:\n- ${problems.join('\n- ')}`);
}

const image = (name: string) => `./assets/images/${name}.png`;
const cleartext = !production && Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL?.startsWith('http://'));

// The page colours of both themes (src/ui/theme), for the moment before the app draws.
const PAPER = '#FFF9F1';
const NIGHT = '#231A20';

const collected = (type: string) => ({
  NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
  NSPrivacyCollectedDataTypeLinked: true,
  NSPrivacyCollectedDataTypeTracking: false,
  NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
});
const accessed = (type: string, reason: string) => ({
  NSPrivacyAccessedAPIType: `NSPrivacyAccessedAPICategory${type}`,
  NSPrivacyAccessedAPITypeReasons: [reason],
});

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: VARIANTS[variant].name,
  slug: 'the-note',
  scheme: 'thenote',
  version: '0.1.0',
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  icon: image('icon'),
  // The browser version is a development preview without encryption, so it is never built for release.
  platforms: production ? ['ios', 'android'] : ['ios', 'android', 'web'],
  ios: {
    bundleIdentifier: VARIANTS[variant].id,
    supportsTablet: true,
    icon: { light: image('icon'), dark: image('icon-dark'), tinted: image('icon-tinted') },
    config: {
      // On iOS every algorithm comes from Apple's system: HTTPS, the Keychain, and SQLCipher, which
      // expo-sqlite builds with CommonCrypto (SQLCIPHER_CRYPTO_CC). That use is exempt. Decide again
      // if a library with its own cryptography is added. See docs/ARCHITECTURE.md.
      usesNonExemptEncryption: false,
    },
    entitlements: { 'com.apple.developer.declared-age-range': true },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [
        collected('EmailAddress'),
        collected('Name'),
        collected('UserID'),
        collected('EmailsOrTextMessages'),
        collected('OtherUserContent'), // reports, appeals and preferences
        collected('OtherDataTypes'), // age band
      ],
      NSPrivacyAccessedAPITypes: [
        accessed('UserDefaults', 'CA92.1'),
        accessed('FileTimestamp', 'C617.1'),
        accessed('DiskSpace', 'E174.1'),
        accessed('SystemBootTime', '35F9.1'),
      ],
    },
  },
  android: {
    package: VARIANTS[variant].id,
    allowBackup: false,
    adaptiveIcon: {
      foregroundImage: image('adaptive-foreground'),
      backgroundImage: image('adaptive-background'),
      monochromeImage: image('adaptive-monochrome'),
    },
    permissions: [
      'android.permission.INTERNET',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.VIBRATE',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.RECEIVE_BOOT_COMPLETED', // keeps the daily reminder after a restart
    ],
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.ACCESS_WIFI_STATE',
      'android.permission.CAMERA',
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_CONTACTS',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.USE_EXACT_ALARM',
      'android.permission.USE_BIOMETRIC',
      'android.permission.USE_FINGERPRINT',
      'com.google.android.gms.permission.AD_ID',
      // Only the development menu draws over other apps.
      ...(variant === 'development' ? [] : ['android.permission.SYSTEM_ALERT_WINDOW']),
    ],
  },
  web: { bundler: 'metro', output: 'single', favicon: image('favicon') },
  plugins: [
    ['expo-router', { root: './src/app' }],
    ['expo-sqlite', { useSQLCipher: true, enableFTS: false }],
    // Biometrics are not used, so no Face ID text is added.
    ['expo-secure-store', { configureAndroidBackup: false, faceIDPermission: false }],
    ['expo-notifications', { icon: image('notification'), color: '#913552', enableRemoteNotifications: false }],
    [
      'expo-splash-screen',
      {
        image: image('splash'),
        imageWidth: 200,
        resizeMode: 'contain',
        backgroundColor: PAPER,
        dark: { image: image('splash-dark'), backgroundColor: NIGHT },
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          usesCleartextTraffic: cleartext,
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
        },
      },
    ],
  ],
  experiments: { typedRoutes: true },
});
