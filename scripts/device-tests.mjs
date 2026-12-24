#!/usr/bin/env node
// Runs the journeys in .maestro on a connected Android phone or emulator: npm run test:device -- [flow files]
// Needs Maestro and Java 17, the local server with its seed, and the test build (npm run build:android:test).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const windows = process.platform === 'win32';
const local = join(process.env.LOCALAPPDATA ?? '', 'maestro/maestro/bin/maestro.bat');
const maestro = process.env.MAESTRO ?? (windows && existsSync(local) ? local : 'maestro');
const out = join(root, 'test-results/device');
mkdirSync(join(out, 'shots'), { recursive: true });
const flows = process.argv.slice(2);
const { status } = spawnSync(
  `"${maestro}"`,
  ['test', ...['NAME', 'NEWEST'].flatMap((name) => (process.env[name] ? ['-e', `${name}=${process.env[name]}`] : [])), '-e', `APP_ID=${process.env.APP_ID ?? 'dev.thenote.app.preview'}`,
    ...(flows.length ? flows : ['.maestro']).map((f) => `"${resolve(root, f)}"`)],
  { cwd: out, stdio: 'inherit', shell: true, env: { ...process.env, MAESTRO_CLI_NO_ANALYTICS: '1' } },
);
process.exit(status ?? 1);
