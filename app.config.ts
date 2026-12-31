import { readFileSync } from 'node:fs';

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

// The home pilot (docs/PILOT.md) has a certificate authority of its own. Only its app may trust it.
const pilotCa = process.env.PILOT_CA_FILE ? readFileSync(process.env.PILOT_CA_FILE, 'utf8') : null;
if (pilotCa !== null) {
  if (variant !== 'preview') throw new Error('PILOT_CA_FILE is for preview builds only.');
  if (!/^-----BEGIN CERTIFICATE-----\n[\w+/=\n]+-----END CERTIFICATE-----\n$/.test(pilotCa)) throw new Error('PILOT_CA_FILE must hold one certificate and nothing else.');
  if (!process.env.EXPO_PUBLIC_SUPABASE_URL?.startsWith('https://')) throw new Error('A pilot build needs an https address.');
}

// How often the mailbox on the home screen of an iPhone asks the server: every four hours. Nobody waits that long in a test (docs/WIDGET.md).
const lookMinutes = process.env.MAILBOX_LOOK_MINUTES;
if (lookMinutes) {
  if (production) throw new Error('MAILBOX_LOOK_MINUTES is for tests, never for a production build.');
  if (!/^\d{1,4}$/.test(lookMinutes) || Number(lookMinutes) < 5) throw new Error('MAILBOX_LOOK_MINUTES must be a whole number, 5 or more.');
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
  // Made by `eas init`, see docs/RELEASE.md. Not a secret.
  extra: process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {},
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
        collected('OtherUserContent'), // nicknames, labels and preferences
        collected('CustomerSupport'), // reports and appeals
        collected('OtherDataTypes'), // age band; device signals of the sign-in check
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
      'android.permission.FOREGROUND_SERVICE', // of the library that wakes the app for the mailbox; that work never needs it
      // Added by libraries for push messages and install tracking. The app has neither.
      'com.google.android.c2dm.permission.RECEIVE',
      'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
      // Numbers on the app icon. The app never shows one.
      'android.permission.READ_APP_BADGE',
      'com.sec.android.provider.badge.permission.READ',
      'com.sec.android.provider.badge.permission.WRITE',
      'com.htc.launcher.permission.READ_SETTINGS',
      'com.htc.launcher.permission.UPDATE_SHORTCUT',
      'com.sonyericsson.home.permission.BROADCAST_BADGE',
      'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
      'com.anddoes.launcher.permission.UPDATE_COUNT',
      'com.majeur.launcher.permission.UPDATE_BADGE',
      'com.huawei.android.launcher.permission.CHANGE_BADGE',
      'com.huawei.android.launcher.permission.READ_SETTINGS',
      'com.huawei.android.launcher.permission.WRITE_SETTINGS',
      'com.oppo.launcher.permission.READ_SETTINGS',
      'com.oppo.launcher.permission.WRITE_SETTINGS',
      'me.everything.badger.permission.BADGE_COUNT_READ',
      'me.everything.badger.permission.BADGE_COUNT_WRITE',
      // Only the development menu draws over other apps.
      ...(variant === 'development' ? [] : ['android.permission.SYSTEM_ALERT_WINDOW']),
    ],
  },
  web: { bundler: 'metro', output: 'single', favicon: image('favicon') },
  plugins: [
    './plugins/private-recents.js',
    './plugins/escape-closes-dialogs.js',
    './plugins/no-reply-cache.js',
    './plugins/no-memory-sampling.js',
    ['./plugins/mailbox-widget.js', {
      server: process.env.EXPO_PUBLIC_SUPABASE_URL, publicKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, cleartext,
      ...(lookMinutes && { minutes: Number(lookMinutes) }),
    }],
    './plugins/newest-address.js',
    ...(pilotCa === null ? [] : [['./plugins/pilot-ca.js', { certificate: pilotCa }] as [string, { certificate: string }]]),
    ['expo-router', { root: './src/app', sitemap: false }],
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
