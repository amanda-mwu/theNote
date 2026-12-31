import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ConfigContext, ExpoConfig } from 'expo/config';

type Config = (context: ConfigContext) => ExpoConfig;
type Mods = { android: Record<'dangerous' | 'manifest', (config: unknown) => Promise<{ modResults: unknown }>> };
const CA = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n';
const PILOT = { EXPO_PUBLIC_SUPABASE_URL: 'https://192.168.1.20:55421' };
const REAL = {
  EXPO_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: `sb_publishable_${'a'.repeat(30)}`,
  EXPO_PUBLIC_SITE_URL: 'https://thenote.test-owner.org', EXPO_PUBLIC_SUPPORT_EMAIL: 'help@test-owner.org', EXPO_PUBLIC_CAPTCHA_SITE_KEY: '0x4AAAAAAAabcdefghijklmno',
};

const folder = mkdtempSync(join(tmpdir(), 'the-note-ca-'));
const file = (text: string) => { const path = join(folder, 'ca.crt'); writeFileSync(path, text); return path; };
afterAll(() => rmSync(folder, { recursive: true, force: true }));
const before = process.env;
afterEach(() => { process.env = before; });
const load = (variant: string, values: Record<string, string> = {}) => {
  const kept = Object.entries(before).filter(([name]) => !name.startsWith('EXPO_PUBLIC_') && name !== 'PILOT_CA_FILE' && name !== 'MAILBOX_LOOK_MINUTES');
  process.env = { ...Object.fromEntries(kept), APP_VARIANT: variant, EXPO_PUBLIC_VARIANT: variant, ...values } as unknown as NodeJS.ProcessEnv;
  let config!: ExpoConfig;
  jest.isolateModules(() => { config = jest.requireActual<{ default: Config }>('../../app.config').default({ config: {} } as ConfigContext); });
  return JSON.stringify(config);
};

it('gives the authority of a pilot only to a preview build with an encrypted address', () => {
  const pilot = load('preview', { ...PILOT, PILOT_CA_FILE: file(CA) });
  expect(pilot).toContain('pilot-ca.js');
  expect(pilot).toContain('"usesCleartextTraffic":false');
  for (const plain of [load('production', REAL), load('preview', PILOT), load('development')]) expect(plain).not.toContain('pilot-ca');
  expect(() => load('production', { ...REAL, PILOT_CA_FILE: file(CA) })).toThrow('preview builds only');
  expect(() => load('development', { ...PILOT, PILOT_CA_FILE: file(CA) })).toThrow('preview builds only');
  expect(() => load('preview', { PILOT_CA_FILE: file(CA), EXPO_PUBLIC_SUPABASE_URL: 'http://192.168.1.20:55421' })).toThrow('https');
  expect(() => load('preview', { ...PILOT, PILOT_CA_FILE: file(`${CA}-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----\n`) })).toThrow('one certificate');
});

it('lets the mailbox of an iPhone ask more often than every four hours only in a build for tests', () => {
  const widget = (config: string) => ((JSON.parse(config) as ExpoConfig).plugins!.find((one) => Array.isArray(one) && one[0] === './plugins/mailbox-widget.js') as [string, object])[1];
  const { EXPO_PUBLIC_SUPABASE_URL: server, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publicKey } = REAL;
  expect(widget(load('production', REAL))).toEqual({ server, publicKey, cleartext: false });
  expect(widget(load('production', { ...REAL, MAILBOX_LOOK_MINUTES: '' }))).toEqual({ server, publicKey, cleartext: false });
  const local = { EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:55321' };
  expect(widget(load('preview', { ...local, MAILBOX_LOOK_MINUTES: '5' }))).toEqual({ server: local.EXPO_PUBLIC_SUPABASE_URL, cleartext: true, minutes: 5 });
  expect(() => load('production', { ...REAL, MAILBOX_LOOK_MINUTES: '240' })).toThrow('never for a production build');
  expect(() => load('production', { ...REAL, ...local })).toThrow('https');
  for (const wrong of ['4', '0', '-5', '5.5', '5m', ' 6', '99999']) expect(() => load('preview', { ...local, MAILBOX_LOOK_MINUTES: wrong })).toThrow('whole number');
});

it('protects the letters on the phone in every kind of build', () => {
  for (const config of [load('production', REAL), load('preview', PILOT), load('development')]) {
    const { plugins } = JSON.parse(config) as ExpoConfig;
    expect(plugins).toEqual(expect.arrayContaining(['./plugins/no-reply-cache.js', './plugins/private-recents.js']));
  }
});

it('starts without the memory checks of Android that end the app now and then', async () => {
  for (const config of [load('production', REAL), load('preview', PILOT)]) expect(config).toContain('./plugins/no-memory-sampling.js');
  const { mods } = jest.requireActual<(config: object) => { mods: Mods }>('../../plugins/no-memory-sampling.js')({ name: 'x', slug: 'x' });
  const manifest = { manifest: { application: [{ $: { 'android:name': '.MainApplication' } }] } };
  await mods.android.manifest({ modRequest: { nextMod: (c: unknown) => c }, modResults: manifest });
  expect(manifest.manifest.application[0]?.$).toEqual({ 'android:name': '.MainApplication', 'android:gwpAsanMode': 'never' });
});

it('writes rules that trust this authority alone and allow nothing without encryption', async () => {
  const plugin = jest.requireActual<(config: object, options: object) => { mods: Mods }>('../../plugins/pilot-ca.js');
  const { mods } = plugin({ name: 'x', slug: 'x' }, { certificate: CA });
  mkdirSync(join(folder, 'android'), { recursive: true });
  const run = (mod: keyof Mods['android'], modResults: unknown) =>
    mods.android[mod]({ modRequest: { platformProjectRoot: join(folder, 'android'), nextMod: (c: unknown) => c }, modResults });

  await run('dangerous', {});
  const res = join(folder, 'android/app/src/main/res');
  const rules = readFileSync(join(res, 'xml/pilot_network.xml'), 'utf8');
  expect(readFileSync(join(res, 'raw/pilot_ca.pem'), 'utf8')).toBe(CA);
  expect(rules.match(/cleartextTrafficPermitted="(\w+)"/g)).toEqual(['cleartextTrafficPermitted="false"']);
  expect(rules.match(/<certificates [^>]*>/g)).toEqual(['<certificates src="@raw/pilot_ca" />']);

  const manifest = (attributes: object) => ({ manifest: { application: [{ $: attributes }] } });
  expect((await run('manifest', manifest({}))).modResults).toEqual(manifest({ 'android:networkSecurityConfig': '@xml/pilot_network' }));
  await expect(run('manifest', manifest({ 'android:networkSecurityConfig': '@xml/other' }))).rejects.toThrow('pilot-ca');
});
