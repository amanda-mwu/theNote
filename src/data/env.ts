/** Public values the app is built with. None of them is a secret. */
export interface PublicValues {
  EXPO_PUBLIC_SUPABASE_URL?: string;
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  EXPO_PUBLIC_SUPPORT_EMAIL?: string;
  EXPO_PUBLIC_SITE_URL?: string;
  EXPO_PUBLIC_CAPTCHA_SITE_KEY?: string;
}

/**
 * What is wrong with the public values, in words; empty when they are fine. `app.config.ts` refuses
 * a production build with it and the app checks again when it starts.
 */
export function publicConfigProblems(values: PublicValues, production: boolean): string[] {
  const problems: string[] = [];
  problems.push(...addressProblem('EXPO_PUBLIC_SUPABASE_URL', values.EXPO_PUBLIC_SUPABASE_URL, production));
  const key = values.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key) problems.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing.');
  else if (!isPublicKey(key)) problems.push('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not a publishable key.');
  const captcha = values.EXPO_PUBLIC_CAPTCHA_SITE_KEY;
  if (captcha) {
    // Secret keys look the same but are longer. Keys that start with 1x, 2x or 3x are for tests and protect nothing.
    if (!(production ? /^0x[\w-]{10,28}$/ : /^[0-3]x[\w-]{10,28}$/).test(captcha)) {
      problems.push('EXPO_PUBLIC_CAPTCHA_SITE_KEY is not a Turnstile site key.');
    }
    if (!production) problems.push(...addressProblem('EXPO_PUBLIC_SITE_URL', values.EXPO_PUBLIC_SITE_URL, false));
  } else if (production) problems.push('EXPO_PUBLIC_CAPTCHA_SITE_KEY is missing.');
  if (production) {
    problems.push(...addressProblem('EXPO_PUBLIC_SITE_URL', values.EXPO_PUBLIC_SITE_URL, true));
    const email = values.EXPO_PUBLIC_SUPPORT_EMAIL ?? '';
    if (!email) problems.push('EXPO_PUBLIC_SUPPORT_EMAIL is missing.');
    else if (!/^[^\s@]+@([^\s@]+\.[^\s@.]+)$/.test(email) || isLocalHost(email.split('@')[1]!)) {
      problems.push('EXPO_PUBLIC_SUPPORT_EMAIL is not a real address.');
    }
  }
  return problems;
}

function addressProblem(name: string, url: string | undefined, production: boolean): string[] {
  if (!url) return [`${name} is missing.`];
  const match = /^(https?):\/\/(\[[^\]]+\]|[^/:?#@\s]+)(:\d+)?(\/[^\s?#]*)?$/i.exec(url);
  if (!match) return [`${name} is not a plain web address.`];
  if (!production) return [];
  if (match[1]!.toLowerCase() !== 'https') return [`${name} must use https.`];
  if (isLocalHost(match[2]!)) return [`${name} points to a local or example address.`];
  return [];
}

/** `sb_publishable_…`, or an older JWT key whose role is `anon`. Never a secret or service key. */
function isPublicKey(key: string): boolean {
  if (key.startsWith('sb_publishable_')) return true;
  const payload = key.split('.')[1];
  if (!payload) return false;
  try {
    return (JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string }).role === 'anon';
  } catch {
    return false;
  }
}

function isLocalHost(name: string): boolean {
  const host = name.toLowerCase().replace(/\.$/, '');
  return (
    host.startsWith('[') ||
    !host.includes('.') ||
    /\.(local|localhost|internal|lan|home|test|example|invalid)$/.test(host) ||
    /(^|\.)example\.(com|org|net)$/.test(host) ||
    /^(0|10|127)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}
