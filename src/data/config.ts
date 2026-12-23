import { publicConfigProblems } from './env';

/**
 * The only place that reads the public build values. Expo replaces each `process.env.EXPO_PUBLIC_…`
 * expression at build time, so they have to be written out in full.
 */
export const config = {
  production: process.env.EXPO_PUBLIC_VARIANT === 'production',
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  /** Empty in development builds that do not set them. */
  supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '',
  siteUrl: (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/+$/, ''),
  /** Cloudflare Turnstile. Empty: no check, and nothing of it is loaded. */
  captchaSiteKey: process.env.EXPO_PUBLIC_CAPTCHA_SITE_KEY ?? '',
  /** The store reviewers' account, or empty. */
  reviewEmail: process.env.EXPO_PUBLIC_REVIEW_EMAIL ?? '',
} as const;

export function assertConfig() {
  const problems = publicConfigProblems(
    {
      EXPO_PUBLIC_SUPABASE_URL: config.supabaseUrl,
      EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: config.supabaseKey,
      EXPO_PUBLIC_SUPPORT_EMAIL: config.supportEmail,
      EXPO_PUBLIC_SITE_URL: config.siteUrl,
      EXPO_PUBLIC_CAPTCHA_SITE_KEY: config.captchaSiteKey,
    },
    config.production,
  );
  if (problems.length > 0) throw new Error(problems.join(' '));
}
