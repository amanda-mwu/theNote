#!/usr/bin/env node
// Builds an installable Android app in Docker: npm run build:android:test -- [server address]
// The default address is this computer as seen from the Android emulator.
import { execSync, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2] ?? 'http://10.0.2.2:55321';
const key =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  JSON.parse(execSync('supabase status -o json', { cwd: root, encoding: 'utf8' })).PUBLISHABLE_KEY;
if (!key) throw new Error('Start the local server first, or set EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.');

const env = {
  APP_VARIANT: 'preview',
  EXPO_PUBLIC_VARIANT: 'preview',
  EXPO_PUBLIC_SUPABASE_URL: url,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
  EXPO_PUBLIC_SUPPORT_EMAIL: process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '',
  EXPO_PUBLIC_SITE_URL: process.env.EXPO_PUBLIC_SITE_URL ?? '',
  EXPO_PUBLIC_CAPTCHA_SITE_KEY: process.env.EXPO_PUBLIC_CAPTCHA_SITE_KEY ?? '',
  FRESH: process.env.FRESH ?? '0',
  TASK: process.env.TASK ?? 'assembleRelease',
  ABIS: process.env.ABIS ?? 'arm64-v8a,x86_64',
  WORKERS: process.env.WORKERS ?? '4',
};
const docker = (...args) => {
  const { status } = spawnSync('docker', args, { stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
};

// The build runs code of many packages and can reach the internet. It must not see secrets or letters.
const hidden = readdirSync(root, { withFileTypes: true }).flatMap(({ name }) => {
  if (['.pilot', 'backups', 'test-results'].includes(name)) return ['--mount', `type=tmpfs,destination=/src/${name}`];
  return name.startsWith('.env') && name !== '.env.example' ? ['-v', `/dev/null:/src/${name}:ro`] : [];
});

// The certificate of a home pilot (docs/PILOT.md). The native project with it is never used again, not even after an interrupted build, so that
// no other app can end up trusting it: the mark stays until the next build has thrown that project away.
const ca = process.env.PILOT_CA_FILE;
const pilot = ca ? ['-v', `${resolve(ca)}:/pilot-ca.crt:ro`, '-e', 'PILOT_CA_FILE=/pilot-ca.crt'] : [];
const fresh = ca ? 'touch /work/pilot && rm -f /work/native.sum' : 'if [ -e /work/pilot ]; then rm -f /work/native.sum && rm /work/pilot; fi';

mkdirSync(resolve(root, 'dist'), { recursive: true });
docker('build', '-t', 'the-note-android', resolve(root, 'tools/android-build'));
docker(
  'run', '--rm', ...pilot, '--entrypoint', 'bash',
  '-v', `${root}:/src:ro`, ...hidden, '-v', `${resolve(root, 'dist')}:/out`,
  '-v', 'the-note-android-work:/work', '-v', 'the-note-android-gradle:/root/.gradle',
  ...Object.entries(env).flatMap(([name, value]) => ['-e', `${name}=${value}`]),
  'the-note-android', '-c', `set -e; ${fresh}; exec build-app`,
);
