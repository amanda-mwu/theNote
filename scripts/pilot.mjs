#!/usr/bin/env node
// The private pilot: a server on this computer for two people in the same home network. Guide: docs/PILOT.md.
//   node scripts/pilot.mjs start | stop | status | build | browser | erase --yes     [--address 192.168.…]
// It is separate from the development server: own database, own secrets, real (`production`) rules, so age 12 stays closed.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { backup, KEEP_DAYS } from './backup.mjs';

const root = resolve(import.meta.dirname, '..');
const NAME = process.env.PILOT_NAME ?? 'the-note-pilot';
const PORT = Number(process.env.PILOT_PORT ?? 55421);
const MAIL_PORT = Number(process.env.PILOT_MAIL_PORT ?? 55424);
const home = join(root, '.pilot', NAME);
const www = join(home, 'www');
const stateFile = join(home, 'server.json');
/** The key that signs the app, and its password. They outlive the server: with another key, Android would refuse the next app over the old one. */
const SIGNING = ['app.p12', 'app.pass'];
const db = `${NAME}-db-1`;

const say = (text = '') => console.log(text);
class Problem extends Error {}
const stopWith = (...lines) => { throw new Problem(lines.join('\n')); };

const run = (program, args, options = {}) => spawnSync(program, args, { cwd: root, encoding: 'utf8', ...options });
const docker = (args, options) => run('docker', args, options);
const psql = (sql, ...args) => {
  const r = docker(['exec', '-i', db, 'psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres', ...args], { input: sql });
  if (r.status !== 0) stopWith('The database refused a step:', r.stderr.trim().split('\n').slice(0, 4).join('\n'));
  return r.stdout.trim();
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const readState = () => (existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : null);
const saveState = (state) => writeFileSync(stateFile, JSON.stringify(state, null, 2), { mode: 0o600 });

const token = (secret, claims) => {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const text = `${part({ alg: 'HS256', typ: 'JWT' })}.${part(claims)}`;
  return `${text}.${createHmac('sha256', secret).update(text).digest('base64url')}`;
};

/** Made once and kept in .pilot, which Git ignores. A lost file means a lost server: the database password is in it. */
function prepare() {
  mkdirSync(www, { recursive: true });
  const known = readState();
  if (known) return known;
  if (docker(['volume', 'inspect', `${NAME}_db`]).status === 0) {
    stopWith('A pilot database exists on this computer, but its key file is gone:', `  ${stateFile}`,
      'Put the file back, or read "Starting over" in docs/PILOT.md.');
  }
  const jwtSecret = randomBytes(48).toString('base64url');
  const state = {
    dbPassword: randomBytes(32).toString('hex'),
    jwtSecret,
    anon: token(jwtSecret, { role: 'anon', iss: 'the-note-pilot', exp: Math.floor(Date.now() / 1000) + 5 * 365 * 86400 }),
    // Public: it is built into the app.
    key: `sb_publishable_${randomBytes(24).toString('base64url')}`,
    build: null,
  };
  saveState(state);
  return state;
}

const compose = (state, args, options) => docker(['compose', '-f', join(root, 'tools/pilot/compose.yaml'), ...args], {
  ...options,
  env: {
    ...process.env, PILOT_NAME: NAME, PILOT_PORT: String(PORT), PILOT_MAIL_PORT: String(MAIL_PORT), PILOT_WWW: www,
    PILOT_DB_PASSWORD: state.dbPassword, PILOT_JWT_SECRET: state.jwtSecret, PILOT_ANON: state.anon, PILOT_KEY: state.key,
  },
});

async function checkTools() {
  const [major] = process.versions.node.split('.').map(Number);
  if (major < 22) stopWith(`Node.js ${process.versions.node} is too old. Install version 24 from https://nodejs.org, then try again.`);
  if (docker(['--version']).error) stopWith('Docker Desktop is not installed.', 'Get it from https://www.docker.com/products/docker-desktop, then try again.');
  if (docker(['info']).status !== 0) {
    const app = 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe';
    if (process.platform !== 'win32' || !existsSync(app)) stopWith('Docker is installed but not running. Start Docker Desktop, wait until it is ready, then try again.');
    say('Docker is not running. Starting Docker Desktop; this can take two minutes …');
    say('(Docker also starts containers of your other projects if they are set to start by themselves.)');
    run('powershell.exe', ['-NoProfile', '-Command', `Start-Process -FilePath '${app}'`]);
    for (let i = 0; docker(['info']).status !== 0; i += 1) {
      if (i > 40) stopWith('Docker Desktop did not become ready. Open it, look for a message there, then try again.');
      await sleep(4000);
    }
  }
}

const isHome = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
/** The address other devices use for this computer: that of the connection which leads to the internet. Sends nothing. */
async function localAddress() {
  const asked = process.argv.indexOf('--address');
  if (asked > 0) return process.argv[asked + 1];
  const ip = await new Promise((done) => {
    const socket = createSocket('udp4');
    socket.on('error', () => done(null));
    socket.connect(53, '192.0.2.1', () => { const { address } = socket.address(); socket.close(); done(address); });
  });
  if (!ip) stopWith('This computer is not connected to a network. Connect it to the same Wi-Fi as the phones, then try again.');
  if (!isHome(ip)) {
    stopWith(`This computer's address (${ip}) is not a home network address.`, 'Turn off a VPN if you use one, or name the address: --address 192.168.x.x');
  }
  return ip;
}

const isFree = (port) => new Promise((done) => {
  const server = createServer().once('error', () => done(false)).once('listening', () => server.close(() => done(true)));
  server.listen(port, '0.0.0.0');
});
const running = () => docker(['ps', '--filter', `label=com.docker.compose.project=${NAME}`, '--format', '{{.Names}}']).stdout.trim().split('\n').filter(Boolean);

/** Server rules in their order. Each is applied once, whole or not at all. An applied file may not change afterwards. */
function applyMigrations() {
  psql(`create schema if not exists pilot; revoke all on schema pilot from public;
    create table if not exists pilot.migrations (name text primary key, sum text not null, applied_at timestamptz not null default now());`);
  const done = new Map(psql('select name, sum from pilot.migrations').split('\n').filter(Boolean).map((line) => line.split('|')));
  const folder = join(root, 'supabase/migrations');
  const files = readdirSync(folder).filter((file) => file.endsWith('.sql')).sort()
    .map((name) => ({ name, text: readFileSync(join(folder, name), 'utf8').replaceAll('\r\n', '\n') }))
    .map((file) => ({ ...file, sum: createHash('sha256').update(file.text).digest('hex') }));
  const changed = files.filter((file) => done.has(file.name) && done.get(file.name) !== file.sum);
  if (changed.length > 0) {
    stopWith('The project now has different server rules than the ones your pilot database was made with:',
      ...changed.map((file) => `  ${file.name}`), 'Nothing was changed. See "When the server rules change" in docs/PILOT.md.');
  }
  const fresh = files.filter((file) => !done.has(file.name));
  if (fresh.length === 0) return 0;
  psql(['begin;', ...fresh.flatMap((file) => [file.text, `insert into pilot.migrations (name, sum) values ('${file.name}', '${file.sum}');`]), 'commit;'].join('\n'));
  return done.size === 0 ? 0 : fresh.length;
}

async function answers(url, options, expected) {
  for (let i = 0; i < 40; i += 1) {
    const reply = await fetch(url, { ...options, signal: AbortSignal.timeout(3000) }).catch(() => null);
    if (reply && expected(reply.status, await reply.text())) return true;
    await sleep(750);
  }
  return false;
}

/** Everything a phone needs, asked the way a phone asks; and that the rest is really closed. */
async function checkServer(state, address) {
  const base = `http://${address}:${PORT}`;
  const headers = { apikey: state.key, 'content-type': 'application/json' };
  if (!await answers(`${base}/`, {}, (s) => s === 200)) stopWith(`The server does not answer at ${base}.`, 'Look at "If something goes wrong" in docs/PILOT.md.');
  if (!await answers(`${base}/site/terms.html`, {}, (s) => s === 200)) stopWith('The terms and privacy pages do not open.');
  if (!await answers(`${base}/auth/v1/verify`, { method: 'POST', headers, body: '{}' }, (s) => s === 400 || s === 422)) stopWith('The sign-in service does not answer.');
  if (!await answers(`${base}/rest/v1/rpc/my_status`, { method: 'POST', headers, body: '{}' }, (s, text) => (s === 401 || s === 403) && text.includes('permission denied'))) stopWith('The letter service does not answer.');
  for (const path of ['/auth/v1/admin/users', '/auth/v1/settings', '/rest/v1/', '/rest/v1/profiles', '/api/v1/messages']) {
    const { status } = await fetch(base + path, { headers });
    if (status !== 404) stopWith(`Stopped for safety: ${path} should be closed to the network, but answered ${status}.`);
  }
  // Asked as a visitor and in the database, for every function there is.
  const open = psql(`select string_agg(proname, ', ') from pg_proc where pronamespace = 'public'::regnamespace
    and (has_function_privilege('anon', oid, 'execute')
      or has_function_privilege('authenticated', oid, 'execute') and (proname like 'mod\\_%' or proname in ('purge_expired', 'consent_record'))
      or has_function_privilege('authenticated', oid, 'execute') and has_function_privilege('service_role', oid, 'execute'))`);
  if (open) stopWith('Stopped for safety: these functions are open to the wrong people:', open);
  if (await fetch(`http://${address}:${MAIL_PORT}/`, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false)) {
    stopWith('Stopped for safety: the mailbox with the sign-in codes can be reached from the network.');
  }
}

function writePage(state) {
  const app = existsSync(join(www, 'the-note.apk'));
  writeFileSync(join(www, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>The Note pilot</title><style>body{font:18px/1.5 system-ui;max-width:28em;margin:3em auto;padding:0 1.5em;background:#fff9f1;color:#3b2a33}
a{display:inline-block;padding:.8em 1.2em;border-radius:1em;background:#913552;color:#fff;text-decoration:none}</style>
<h1>This phone can reach The Note</h1>${app
    ? '<p>Android: download the test app, open the file and allow the installation when the phone asks.</p><p><a href="/the-note.apk">Download the test app</a></p>'
    : '<p>The test app has not been built yet.</p>'}</html>\n`);
  return app && state.build;
}

async function backupBefore(reason) {
  // By age only: someone who restarts again and again after a mishap must not push out the good ones.
  const made = await backup({ container: db, out: join(root, 'backups', NAME), days: KEEP_DAYS, warn: say });
  if (made) say(`Backup made (${reason}).`);
}

/** A server that failed a check must not stay up, nor come back by itself with the next restart of the computer. */
async function orStop(work) {
  try {
    await work();
  } catch (error) {
    const state = readState();
    if (state && running().length > 0) {
      error.message += compose(state, ['stop']).status === 0
        ? '\n\nThe server was stopped again. Accounts and letters are kept.'
        : '\n\nATTENTION: the server could not be stopped and may still be reachable. Quit Docker Desktop.';
    }
    throw error;
  }
}

async function start() {
  await checkTools();
  const address = await localAddress();
  const state = prepare();
  if (running().length === 0) {
    for (const port of [PORT, MAIL_PORT]) if (!await isFree(port)) stopWith(`Another program on this computer already uses port ${port}. Close it, then try again.`);
  }
  await orStop(() => launch(state, address));
  instructions(state, address);
}

async function launch(state, address) {
  say('Starting the server …');
  writePage(state);
  const existing = docker(['volume', 'inspect', `${NAME}_db`]).status === 0;
  const up = (...services) => {
    const r = compose(state, ['up', '-d', '--wait', '--wait-timeout', '180', ...services]);
    if (r.status !== 0) stopWith('Docker could not start the server:', r.stderr.trim().split('\n').slice(-5).join('\n'));
  };
  up('db');
  // The image makes these accounts without the password the services use.
  docker(['exec', '-i', db, 'psql', '-X', '-q', '-U', 'supabase_admin', '-d', 'postgres'], {
    input: `alter user authenticator with password '${state.dbPassword}'; alter user supabase_auth_admin with password '${state.dbPassword}';`,
  });
  up('mail', 'gateway', 'auth');
  for (let i = 0; psql("select to_regclass('auth.one_time_tokens') is not null and to_regclass('auth.sessions') is not null") !== 't'; i += 1) {
    if (i > 60) stopWith('The sign-in service did not get ready.');
    await sleep(1000);
  }
  await sleep(existing ? 0 : 3000); // the sign-in service finishes its own tables
  if (existing) await backupBefore('before starting').catch((error) => stopWith('No backup could be made, so nothing was changed.', error.message));
  const added = applyMigrations();
  if (added) say(`${added} new server rule file(s) applied.`);
  if (psql('select environment from private.settings') !== 'production') stopWith('Stopped for safety: the pilot database is not in production mode.');
  psql('select public.purge_expired()');
  up('rest');
  await checkServer(state, address);
}

function instructions(state, address) {
  const base = `http://${address}:${PORT}`;
  const { build } = state;
  const people = Number(psql('select count(*) from private.profiles'));
  say(`\nThe Note is running. Accounts so far: ${people}.\n`);
  if (!build) {
    say('Next: make the test app for the phones (about 5 minutes, the first time 20):');
    say('  BUILD-ANDROID-TEST.ps1');
  } else if (build.address !== address) {
    say(`ATTENTION: this computer's address changed from ${build.address} to ${address}. The app on the phones looks for the old one.`);
    say('Run BUILD-ANDROID-TEST.ps1 again and install the new app over the old one; nothing is lost.');
    say('To avoid this, reserve a fixed address for this computer in your router.');
  } else {
    say('On each Android phone, in the same Wi-Fi as this computer:');
    say(`  1. Open this address in the browser:  ${base}`);
    say('  2. Download the test app and install it.');
    say('  3. Create an account in the app.');
  }
  say(`\nSign-in codes arrive here, on this computer only:  http://127.0.0.1:${MAIL_PORT}`);
  say('The connection inside your Wi-Fi is not encrypted. Use it at home, not in a public Wi-Fi.');
  if (docker(['ps', '--format', '{{.Names}}']).stdout.includes('supabase_db_the-note\n')) {
    say('\nNote: the development server is running too, and devices in your network can reach it. Stop it when you do not need it: supabase stop');
  }
  say('\nTo stop: STOP-THE-NOTE.ps1. Accounts and letters stay.');
}

async function stop() {
  const state = readState();
  if (!state || running().length === 0) return say('The Note pilot is not running.');
  await backupBefore('before stopping').catch((error) => say(`No backup was made: ${error.message}`));
  if (compose(state, ['stop']).status !== 0) stopWith('Docker could not stop the server. Open Docker Desktop to see why.');
  say('The Note has stopped. Accounts and letters are kept. Letters written on a phone now are sent after the next start.');
}

/**
 * Signs the app with a key of this pilot. The one from the Android template is public: anyone could make an app that installs over it.
 * Without a network, and after the build, so that no package of the build ever sees the key.
 */
function signApp() {
  const passFile = join(home, SIGNING[1]);
  if (!existsSync(passFile)) writeFileSync(passFile, randomBytes(24).toString('hex'), { mode: 0o600 });
  const r = docker(['run', '--rm', '--network', 'none', '-e', 'PASS', '-v', `${join(root, 'dist')}:/in:ro`, '-v', `${home}:/key`,
    '--entrypoint', 'bash', 'the-note-android', '-c', `set -e
    [ -f /key/app.p12 ] || keytool -genkeypair -keystore /key/app.p12 -storetype PKCS12 -storepass:env PASS -alias app \
      -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=The Note pilot"
    signer=$(ls -d "$ANDROID_HOME"/build-tools/*/apksigner | tail -1)
    "$signer" sign --ks /key/app.p12 --ks-pass env:PASS --ks-key-alias app --out /tmp/app.apk /in/app-release.apk
    "$signer" verify --print-certs /tmp/app.apk | grep "CN=The Note pilot"
    cp /tmp/app.apk /key/www/the-note.apk`], { env: { ...process.env, PASS: readFileSync(passFile, 'utf8') } });
  if (r.status !== 0) stopWith('The app was built but could not be signed:', (r.stderr + r.stdout).trim().split('\n').slice(-3).join('\n'));
}

async function build() {
  await checkTools();
  const address = await localAddress();
  const state = prepare();
  say(`Building the Android test app for ${address}. This takes about 5 minutes, the first time about 20 …`);
  const log = join(home, 'build.log');
  const r = run(process.execPath, ['scripts/build-android.mjs', `http://${address}:${PORT}`], {
    env: { ...process.env, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: state.key, EXPO_PUBLIC_CAPTCHA_SITE_KEY: '', EXPO_PUBLIC_SITE_URL: `http://${address}:${PORT}/site`, EXPO_PUBLIC_SUPPORT_EMAIL: '' },
    maxBuffer: 1 << 28,
  });
  writeFileSync(log, `${r.stdout}\n${r.stderr}`);
  if (r.status !== 0) stopWith('The app could not be built. The full record is in:', `  ${log}`);
  signApp();
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  state.build = { address, commit, at: new Date().toISOString() };
  saveState(state);
  writePage(state);
  say('Done. Now run START-THE-NOTE.ps1; it says how to get the app onto the phones.');
}

async function browser() {
  await start();
  const state = readState();
  say('\nOpening the browser preview at http://localhost:8081 (quick look only: its storage is not encrypted). Close with Ctrl+C.');
  run('npx', ['expo', 'start', '--web', '--port', '8081'], {
    stdio: 'inherit', shell: true,
    env: { ...process.env, APP_VARIANT: 'development', EXPO_PUBLIC_VARIANT: 'development', EXPO_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${PORT}`, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: state.key },
  });
}

async function status() {
  await checkTools();
  const names = running();
  if (names.length === 0) return say('The Note pilot is not running.');
  const state = readState();
  const address = await localAddress();
  await orStop(() => checkServer(state, address));
  instructions(state, address);
}

function erase() {
  if (!process.argv.includes('--yes')) stopWith('This deletes every pilot account and letter on this computer for good. If you mean it, add --yes.');
  const state = readState();
  if (state && compose(state, ['down', '--volumes']).status !== 0) stopWith('Docker could not remove the pilot server.');
  for (const name of existsSync(home) ? readdirSync(home) : []) {
    if (!SIGNING.includes(name)) rmSync(join(home, name), { recursive: true, force: true });
  }
  say('The pilot server and its data are gone. Kept: the backups folder, and the key that signs the app, so that the next app installs over the old one.');
}

const commands = { start, stop, status, build, browser, erase };
const command = commands[process.argv[2]];
try {
  if (!command) stopWith(`Usage: node scripts/pilot.mjs ${Object.keys(commands).join(' | ')}`);
  await command();
} catch (error) {
  console.error(`\n${error instanceof Problem ? error.message : `Something unexpected happened: ${error.message}`}`);
  process.exitCode = 1;
}
