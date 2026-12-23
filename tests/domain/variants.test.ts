import type { ConfigContext, ExpoConfig } from 'expo/config';

type Config = (context: ConfigContext) => ExpoConfig;
const REAL = {
  EXPO_PUBLIC_VARIANT: 'production', EXPO_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: `sb_publishable_${'a'.repeat(30)}`,
  EXPO_PUBLIC_SITE_URL: 'https://thenote.test-owner.org', EXPO_PUBLIC_SUPPORT_EMAIL: 'help@test-owner.org', EXPO_PUBLIC_CAPTCHA_SITE_KEY: '0x4AAAAAAAabcdefghijklmno',
};

const before = process.env;
afterEach(() => { process.env = before; });
const load = (variant: string, values: Record<string, string> = {}) => {
  const kept = Object.entries(before).filter(([name]) => !name.startsWith('EXPO_PUBLIC_'));
  process.env = { ...Object.fromEntries(kept), APP_VARIANT: variant, ...values } as unknown as NodeJS.ProcessEnv;
  let config!: ExpoConfig;
  jest.isolateModules(() => { config = jest.requireActual<{ default: Config }>('../../app.config').default({ config: {} } as ConfigContext); });
  return config;
};

it('gives each kind of build a name and an id of its own, so that all three fit on one phone', () => {
  const all = [load('development'), load('preview'), load('production', REAL)];
  expect(all.map((c) => c.name)).toEqual(['The Note (Dev)', 'The Note (Preview)', 'The Note']);
  expect(all.map((c) => c.ios?.bundleIdentifier)).toEqual(['dev.thenote.app.dev', 'dev.thenote.app.preview', 'dev.thenote.app']);
  expect(all.map((c) => c.android?.package)).toEqual(all.map((c) => c.ios?.bundleIdentifier));
  expect(all.map((c) => c.version)).toEqual(['0.1.0', '0.1.0', '0.1.0']);
  expect(all[2]!.platforms).toEqual(['ios', 'android']);
});

it('refuses a production build without real values', () => {
  expect(() => load('production')).toThrow('Production build refused');
  expect(() => load('production', { ...REAL, EXPO_PUBLIC_SUPABASE_URL: 'http://192.168.0.2:55321' })).toThrow('Production build refused');
  expect(() => load('production', { ...REAL, EXPO_PUBLIC_VARIANT: 'development' })).toThrow('EXPO_PUBLIC_VARIANT');
  expect(() => load('staging')).toThrow('APP_VARIANT');
});
