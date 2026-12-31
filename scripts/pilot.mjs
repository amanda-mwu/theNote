#!/usr/bin/env node
// The private pilot: a server on this computer for two people in the same home network. Guide: docs/PILOT.md.
//   node scripts/pilot.mjs start | install | stop | status | build | browser | erase --yes     [--address 192.168.…]
//   node scripts/pilot.mjs invite <email> | withdraw <email> | usage
// It is separate from the development server: own database, own secrets, own certificate authority, real (`production`) rules.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createWebServer } from 'node:http';
import { request } from 'node:https';
import { createServer, isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { ask, authorityFits, doorProblems, fingerprint, isOpen, makeAuthority, makeServerCertificate, serverCertificateFits, unexpectedDoors } from '../tools/pilot/tls.mjs';
import { backup, KEEP_DAYS } from './backup.mjs';
import { backupNotice, reason } from './backup-care.mjs';

const root = resolve(import.meta.dirname, '..');
const NAME = process.env.PILOT_NAME ?? 'the-note-pilot';
const PORT = Number(process.env.PILOT_PORT ?? 55421);
const MAIL_PORT = Number(process.env.PILOT_MAIL_PORT ?? 55424);
const PAGES_PORT = Number(process.env.PILOT_PAGES_PORT ?? PORT + 1);
const DOOR_PORT = Number(process.env.PILOT_DOOR_PORT ?? PORT + 2);
/** On this computer only, and only for the browser preview. */
const BRIDGE_PORT = Number(process.env.PILOT_BRIDGE_PORT ?? PORT + 4);
/** The browser preview's page. The server accepts a page from here only: tools/pilot/gateway.conf names the same port. */
const WEB_PORT = 8090;
const ALL_PORTS = [PORT, PAGES_PORT, DOOR_PORT, MAIL_PORT];
/** Only the tests make it shorter. */
const DOOR_SECONDS = Math.min(Number(process.env.PILOT_DOOR_SECONDS) || 1800, 1800);
const home = join(root, '.pilot', NAME);
const www = join(home, 'www');
const appFile = join(www, 'the-note.apk');
/** The authority the app trusts, and the server's certificate. The authority's key never leaves this computer and no container sees it. */
const CA = [join(home, 'ca.key'), join(home, 'ca.crt')];
const SERVER = [join(home, 'tls/server.key'), join(home, 'tls/server.crt')];
const stateFile = join(home, 'server.json');
/** The key that signs the app, and its password. They outlive the server: with another key, Android would refuse the next app over the old one. */
const SIGNING = ['app.p12', 'app.pass'];
/** So do these: without the key nobody can open the backups that are kept. */
const BACKUP_FILES = ['backup.key', 'backup-settings.json', 'backup-status.json'];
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

const readPair = ([key, cert]) => (existsSync(key) && existsSync(cert) ? { key: readFileSync(key, 'utf8'), cert: readFileSync(cert, 'utf8') } : {});
const writePair = ([keyFile, certFile], { key, cert }) => {
  writeFileSync(keyFile, key, { mode: 0o600 });
  writeFileSync(certFile, cert);
};
const authority = () => readPair(CA);

/**
 * Makes the server's certificate when it is missing, nearly over or for another address. The authority is made once and never replaced: the
 * apps on the phones trust only this one, and a wrong clock would be enough to make it look over.
 */
function certificates(address) {
  mkdirSync(join(home, 'tls'), { recursive: true });
  if (!CA.some((file) => existsSync(file))) writePair(CA, makeAuthority(`The Note pilot ${NAME}`));
  if (!authorityFits(authority())) {
    stopWith(`The certificate the app trusts does not fit today's date, or its files are damaged. This computer says it is ${new Date().toDateString()}.`,
      'If that is wrong, set the date in Windows and start again. Nothing was changed.',
      'If it is right, see "The certificate the app trusts does not fit today\'s date" in docs/PILOT.md.');
  }
  const addresses = [address, '127.0.0.1'];
  if (!serverCertificateFits(readPair(SERVER), authority(), addresses)) writePair(SERVER, makeServerCertificate(authority(), addresses));
}

/** Where the network finds this server: the address at home, never all addresses. Start sets it; stopping needs none. */
let doorAddress = '127.0.0.1';
const compose = (state, args, options) => docker(['compose', '-f', join(root, 'tools/pilot/compose.yaml'), ...args], {
  ...options,
  env: {
    ...process.env, PILOT_NAME: NAME, PILOT_PORT: String(PORT), PILOT_MAIL_PORT: String(MAIL_PORT), PILOT_WWW: www,
    PILOT_PAGES_PORT: String(PAGES_PORT), PILOT_DOOR_PORT: String(DOOR_PORT), PILOT_DOOR_SECONDS: String(DOOR_SECONDS),
    PILOT_TLS: join(home, 'tls'), PILOT_ADDRESS: doorAddress,
    PILOT_DB_PASSWORD: state.dbPassword, PILOT_JWT_SECRET: state.jwtSecret, PILOT_ANON: state.anon, PILOT_KEY: state.key,
  },
});

async function checkTools() {
  const [major] = process.versions.node.split('.').map(Number);
  if (major < 24) stopWith(`Node.js ${process.versions.node} is too old. Install version 24 from https://nodejs.org, then try again.`);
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
/** The range of private networks such as Tailscale. Only used when named, never guessed. */
const isPrivateNetwork = (ip) => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip);
/** The address other devices use for this computer: that of the connection which leads to the internet. Sends nothing. */
async function localAddress(state) {
  const asked = process.argv.indexOf('--address');
  if (asked > 0) {
    const named = process.argv[asked + 1] ?? '';
    if (!isIPv4(named) || !(isHome(named) || isPrivateNetwork(named))) {
      stopWith('After --address comes the address of this computer in your home (192.168.1.20, for example) or in a private network (100.64 to 100.127).');
    }
    saveState(Object.assign(state, { address: named }));
    return named;
  }
  // The one named last time, as long as this computer still has it.
  if (state.address && Object.values(networkInterfaces()).flat().some(({ address }) => address === state.address)) return state.address;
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

const canListen = (port, host) => new Promise((done) => {
  const server = createServer().once('error', () => done(false)).once('listening', () => server.close(() => done(true)));
  server.listen(port, host);
});
/** Asked for each address: Windows lets one program listen everywhere and another at one address, at the same port. */
async function isFree(port, address) {
  for (const host of ['0.0.0.0', '127.0.0.1', address]) if (!await canListen(port, host)) return false;
  return true;
}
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
  const last = [...done.keys()].sort().at(-1) ?? '';
  const late = fresh.filter((file) => file.name < last);
  if (late.length > 0) {
    stopWith('These server rules belong before others that your pilot database already has:', ...late.map((file) => `  ${file.name}`),
      'Nothing was changed. See "When the server rules change" in docs/PILOT.md.');
  }
  if (fresh.length === 0) return 0;
  psql(['begin;', ...fresh.flatMap((file) => [file.text, `insert into pilot.migrations (name, sum) values ('${file.name}', '${file.sum}');`]), 'commit;'].join('\n'));
  return done.size === 0 ? 0 : fresh.length;
}

/** Whether a check met the gateway's limit. All devices share it, so anybody in the Wi-Fi can use it up: that is no fault of this server. */
let busy = false;
async function answers(url, options, expected) {
  for (let i = 0, refused = 0; i < 40; i += 1) {
    const reply = await ask(url, options).catch(() => null);
    if (reply && expected(reply.status, reply.text)) return true;
    if (reply?.status === 429 && (refused += 1) === 12) return (busy = true);
    await sleep(750);
  }
  return false;
}

function checkRules() {
  if (psql('select environment, registration, adults_only from private.settings') !== 'production|invited|t') {
    stopWith('Stopped for safety: the pilot database does not hold to its rules (production, invited people only, adults only).');
  }
}

/** Everything a phone needs, asked the way a phone asks; and that the rest is really closed. */
async function checkServer(state, address) {
  busy = false;
  const base = `https://${address}:${PORT}`;
  const pages = `http://${address}:${PAGES_PORT}`;
  const { cert: ca } = authority();
  const headers = { apikey: state.key, 'content-type': 'application/json' };
  const post = { method: 'POST', headers, body: '{}', ca };
  if (!await answers(`${base}/`, { ca }, (s) => s === 404)) stopWith(`The server does not answer at ${base}.`, 'Look at "If something goes wrong" in docs/PILOT.md.');
  if (!await answers(`${pages}/terms.html`, {}, (s) => s === 200)) stopWith('The terms and privacy pages do not open.');
  if (!await answers(`${base}/auth/v1/verify`, post, (s) => s === 400 || s === 422)) stopWith('The sign-in service does not answer.');
  if (!await answers(`${base}/rest/v1/rpc/my_status`, post, (s, text) => (s === 401 || s === 403) && text.includes('permission denied'))) stopWith('The letter service does not answer.');

  const wrong = await doorProblems(address, PORT, authority());
  if (wrong.length > 0) stopWith('Stopped for safety:', ...wrong.map((problem) => `  ${problem}`));
  for (const path of ['/auth/v1/admin/users', '/auth/v1/settings', '/rest/v1/', '/rest/v1/profiles', '/api/v1/messages', '/the-note.apk']) {
    const { status } = await ask(base + path, { headers, ca });
    if (status !== 404) stopWith(`Stopped for safety: ${path} should be closed to the network, but answered ${status}.`);
  }
  for (const path of ['/auth/v1/verify', '/rest/v1/rpc/my_status', '/the-note.apk']) {
    const { status } = await ask(pages + path, { headers });
    if (status !== 404) stopWith(`Stopped for safety: ${path} should not be reachable without encryption, but answered ${status}.`);
  }
  // Docker's own list of open ports, so that a door nobody thought of is found too.
  const extra = unexpectedDoors(publishedPorts(), [`gateway ${address}:${PORT}`, `gateway 127.0.0.1:${PORT}`, `gateway ${address}:${PAGES_PORT}`,
    `gateway 127.0.0.1:${MAIL_PORT}`, `door ${address}:${DOOR_PORT}`]);
  if (extra.length > 0) stopWith('Stopped for safety: these ports should not be open:', ...extra.map((door) => `  ${door}`));
  const policies = docker(['inspect', '--format', '{{.HostConfig.RestartPolicy.Name}}', ...running()]).stdout.trim().split('\n');
  if (policies.some((policy) => policy !== 'no')) stopWith('Stopped for safety: parts of the server would come back by themselves, in any network.');
  if (await isOpen(address, MAIL_PORT)) stopWith('Stopped for safety: the mailbox with the sign-in codes can be reached from the network.');
  const mailbox = `http://127.0.0.1:${MAIL_PORT}/api/v1/messages`;
  if (!await answers(mailbox, {}, (s) => s === 200)) stopWith('The mailbox does not answer.');
  // As a web page would that is open on this computer: under its own name, or from its own origin.
  for (const foreign of [{ host: 'mail.example' }, { origin: 'http://mail.example' }]) {
    if ((await ask(mailbox, { headers: foreign }).catch(() => null))?.status === 200) stopWith('Stopped for safety: a web page could read the mailbox with the sign-in codes.');
  }
  checkRules();
  if (docker(['inspect', '--format', '{{.State.Health.Status}}', `${NAME}-cleaner-1`]).stdout?.trim() !== 'healthy') {
    stopWith('Stopped for safety: the daily clean-up does not work, so what should be deleted would stay.');
  }
  // A stranger is refused without being told, so the gateway's answer proves nothing. The sign-in service itself is asked too, and the database.
  const email = `nobody-${randomBytes(8).toString('hex')}@example.com`;
  const body = JSON.stringify({ email, create_user: true, data: { age_band: 'adult' } });
  const direct = docker(['exec', `${NAME}-gateway-1`, 'wget', '-q', '-O', '-', '-T', '10', '--header', 'Content-Type: application/json', '--post-data', body, 'http://auth:9999/otp']);
  if (psql(`delete from auth.users where email = '${email}' returning 'begun'`)) stopWith('Stopped for safety: someone who is not invited could open an account.');
  if (/ 429 /.test(direct.stderr)) busy = true;
  else if (!/ 403 /.test(direct.stderr)) stopWith('Stopped for safety: the sign-in service did not refuse someone who is not invited.');
  let told;
  await answers(`${base}/auth/v1/otp`, { ...post, body }, (status, text) => { told = `${status} ${text}`; return status !== 429; });
  if (told !== '200 {}' && !told?.startsWith('429 ')) stopWith(`Stopped for safety: the answer to a stranger tells who is invited (${told}).`);
  // Asked as a visitor and in the database, for every function there is. Visitors have one: the look of the iPhone's mailbox (docs/WIDGET.md).
  const open = psql(`select string_agg(proname, ', ') from pg_proc where pronamespace = 'public'::regnamespace
    and (has_function_privilege('anon', oid, 'execute') and oid is distinct from to_regprocedure('public.mailbox_look(text)')
      or has_function_privilege('authenticated', oid, 'execute') and (proname like 'mod\\_%' or proname in ('purge_expired', 'consent_record'))
      or has_function_privilege('authenticated', oid, 'execute') and has_function_privilege('service_role', oid, 'execute'))`);
  if (open) stopWith('Stopped for safety: these functions are open to the wrong people:', open);
  if (busy) say('\nThe server is busy: a device in your network sends it very many requests. It goes on, but not every check got an answer. Try again later: node scripts/pilot.mjs status');
}

function publishedPorts() {
  const names = running();
  const r = docker(['inspect', '--format', '{{index .Config.Labels "com.docker.compose.service"}} {{json .NetworkSettings.Ports}}', ...names]);
  if (names.length === 0 || r.status !== 0) stopWith('Docker did not say which ports are open.');
  return Object.fromEntries(r.stdout.trim().split('\n').map((line) => [line.slice(0, line.indexOf(' ')), JSON.parse(line.slice(line.indexOf(' ')))]));
}

/** Why the app that was built last cannot talk to this server, or null. */
function appProblem({ build }, address) {
  if (!build || !existsSync(appFile)) return 'The app for the phones has not been made yet.';
  if (build.ca !== fingerprint(authority().cert)) return 'The app on the phones was made before this server got its present certificate and cannot connect.';
  if (build.address !== address) return `This computer's address changed from ${build.address} to ${address}. The app on the phones looks for the old one.`;
  return null;
}

const tellAboutBackups = () => { for (const line of backupNotice({ container: db, running: running().includes(db) })) say(`${line}\n`); };

async function backupBefore(what) {
  // By age only: someone who restarts again and again after a mishap must not push out the good ones.
  const made = await backup({ container: db, out: join(root, 'backups', NAME), days: KEEP_DAYS, warn: say });
  if (made) say(`Backup made (${what}).`);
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

async function start({ quiet = false } = {}) {
  await checkTools();
  tellAboutBackups(); // now, because the next backup would hide that the last one failed
  const state = prepare();
  const address = await localAddress(state);
  certificates(address);
  if (running().length === 0) {
    for (const port of ALL_PORTS) {
      // Docker needs a moment to let go of a port after a stop.
      let free = await isFree(port, address);
      for (let i = 0; !free && i < 20; i += 1) { await sleep(500); free = await isFree(port, address); }
      if (!free) stopWith(`Another program on this computer already uses port ${port}. Close it, then try again.`);
    }
  }
  await orStop(() => launch(state, address));
  await askForPeople();
  if (!quiet) await instructions(state, address);
  return { state, address };
}

async function launch(state, address) {
  say('Starting the server …');
  doorAddress = address;
  // Whatever ran until now, nobody gets in before the rules are set and the checks begin.
  if (running().length > 0 && compose(state, ['stop', 'gateway', 'door']).status !== 0) stopWith('Docker could not close the doors of the running server.');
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
  up('mail', 'auth');
  for (let i = 0; psql("select to_regclass('auth.one_time_tokens') is not null and to_regclass('auth.sessions') is not null") !== 't'; i += 1) {
    if (i > 60) stopWith('The sign-in service did not get ready.');
    await sleep(1000);
  }
  await sleep(existing ? 0 : 3000); // the sign-in service finishes its own tables
  if (existing) await backupBefore('before starting')
    .catch((error) => stopWith('No backup could be made, so nothing was changed.', reason(error)));
  const added = applyMigrations();
  if (added) say(`${added} new server rule file(s) applied.`);
  psql("update private.settings set registration = 'invited', adults_only = true");
  checkRules();
  // The door to the network comes last. The cleaner is ready when it has removed once what is over, and goes on daily.
  up('rest', 'cleaner');
  // Always a new one: it reads its rules and certificate only when it starts, and one that once failed to get its ports would stay without.
  up('--no-deps', '--force-recreate', 'gateway');
  await checkServer(state, address);
  if (!state.startedByHand) saveState(Object.assign(state, { startedByHand: true }));
}

async function instructions(state, address) {
  const [people, invited] = psql('select count(*), private.invited_count() from private.profiles').split('|');
  say(`\nThe Note is running. Accounts: ${people}. Unused invitations: ${invited}.\n`);
  const problem = appProblem(state, address);
  if (problem) {
    say(problem);
    say('Next: run BUILD-ANDROID-TEST.ps1 (about 5 minutes, the first time 20), then install the app on the phones.');
    if (state.build) say('Install it over the old one; nothing is lost. A fixed address for this computer in your router keeps the address from changing.');
  } else {
    say('Phones with the app can connect now, in the same Wi-Fi as this computer.');
    say(`To put the app on an Android phone, copy this file with a USB cable and open it on the phone:\n  ${appFile}`);
    say('Without a cable: START-THE-NOTE.ps1 -Install. That download is not encrypted; read about it in docs/PILOT.md first.');
  }
  if (await isOpen(address, DOOR_PORT)) say(`\nThe download of the app is still open: http://${address}:${DOOR_PORT}`);
  say(`\nSign-in codes arrive here, on this computer only:  http://127.0.0.1:${MAIL_PORT}`);
  if (docker(['ps', '--format', '{{.Names}}']).stdout.includes('supabase_db_the-note\n')) {
    say('\nNote: the development server is running too, and devices in your network can reach it. Stop it when you do not need it: supabase stop');
  }
  say('\nTo stop: STOP-THE-NOTE.ps1. Accounts and letters stay. After a restart of the computer the server stays off until you start it.');
}

/** The address goes to the database as a bound value: not in the command line, not in the text of the statement and so in no log. */
function withAddress(sql, email) {
  const r = docker(['exec', '-i', '-e', 'EMAIL', db, 'psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], {
    input: `\\getenv email EMAIL\n${sql} \\bind :email \\g\n`, env: { ...process.env, EMAIL: email },
  });
  if (r.status !== 0) stopWith('The database did not accept this address.');
  return r.stdout.trim();
}
function inviteOne(email) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? '')) return say('That is not an email address.');
  const result = withAddress('select private.invite_address($1)', email);
  say({
    invited: 'Invited. One account can be made with this address.',
    already_invited: 'This address was already invited.',
    has_account: 'This address already has an account.',
  }[result]);
}
const mustRun = async () => {
  await checkTools();
  if (!running().includes(db)) stopWith('The Note pilot is not running. Start it first: START-THE-NOTE.ps1');
};
async function invite() {
  await mustRun();
  inviteOne(process.argv[3]);
}
async function withdraw() {
  await mustRun();
  if (!process.argv[3]) stopWith('Name the address: node scripts/pilot.mjs withdraw name@example.com');
  say(withAddress('select private.withdraw_address($1)', process.argv[3]) === 't'
    ? 'The invitation is withdrawn.' : 'There is no unused invitation for this address. An account that exists stays.');
}

/** How full the database is. Totals only. */
async function usage() {
  await mustRun();
  const { status } = run(process.execPath, ['scripts/usage.mjs', '--container', db, ...process.argv.slice(3)], { stdio: 'inherit' });
  if (status !== 0) stopWith('The size could not be read.');
}

/** Asks for the two people until both are invited or have an account. Only where someone can answer. */
async function askForPeople() {
  const missing = () => 2 - Number(psql('select (select count(*) from private.profiles) + private.invited_count()'));
  if (missing() <= 0) return;
  if (!process.stdin.isTTY) return say('\nNobody can open an account without an invitation: node scripts/pilot.mjs invite <email>');
  say('\nOnly invited people can open an account. The addresses can be made up: codes never leave this computer.');
  const line = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (let tries = 0; missing() > 0 && tries < 6; tries += 1) {
      const email = (await line.question('Email address to invite (only Enter: later): ')).trim();
      if (!email) break;
      inviteOne(email);
    }
  } finally {
    line.close();
  }
}

/** Opens the unencrypted download for half an hour. The container ends by itself, also when this script or its window is long gone. */
async function install() {
  const { state, address } = await start({ quiet: true });
  const problem = appProblem(state, address);
  if (problem) stopWith(problem, 'Run BUILD-ANDROID-TEST.ps1 first.');
  writeFileSync(join(www, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>The Note pilot</title><style>body{font:18px/1.5 system-ui;max-width:28em;margin:3em auto;padding:0 1.5em;background:#fff9f1;color:#3b2a33}
a{display:inline-block;padding:.8em 1.2em;border-radius:1em;background:#913552;color:#fff;text-decoration:none}</style>
<h1>This phone can reach The Note</h1><p>Download the test app, open the file and allow the installation when the phone asks.</p>
<p><a href="/the-note.apk">Download the test app</a></p><p>Only at home, in a Wi-Fi you trust.</p></html>\n`);
  await orStop(async () => {
    // A new container each time, so that the half hour starts again.
    const r = compose(state, ['up', '-d', '--no-deps', '--force-recreate', 'door']);
    if (r.status !== 0) stopWith('The download could not be opened:', r.stderr.trim().split('\n').slice(-3).join('\n'));
    if (!await answers(`http://${address}:${DOOR_PORT}/`, {}, (s) => s === 200)) stopWith('The download does not answer.');
    await checkServer(state, address);
  });
  say(`\nFor the next ${DOOR_SECONDS / 60} minutes, on each Android phone in the same Wi-Fi:`);
  say(`  1. Open this address in the browser:  http://${address}:${DOOR_PORT}`);
  say('  2. Download the test app and install it.');
  say('Then the download closes by itself. STOP-THE-NOTE.ps1 closes it at once, together with the server.');
  say('\nThis one download is not encrypted. Somebody who attacks your Wi-Fi in this half hour could hand the phone a false app. If you');
  say(`share the Wi-Fi with people you don't know, copy the file with a USB cable instead:\n  ${appFile}`);
}

async function stop() {
  const state = readState();
  if (state && docker(['info']).status !== 0) {
    say('Docker is not running, and so neither is The Note. Nothing of it can be reached.');
    return say(state.startedByHand
      ? 'It does not come back together with Docker, only with START-THE-NOTE.ps1.'
      : 'ATTENTION: an older version started this server last, so it could come back together with Docker, in any network. At home, start Docker and run STOP-THE-NOTE.ps1 again.');
  }
  if (!state || running().length === 0) return say('The Note pilot is not running.');
  // Where it can be reached, as Docker knows it: this computer may have another address by now.
  const doors = Object.values(publishedPorts()).flatMap((ports) => Object.values(ports ?? {}).flat()).filter(Boolean)
    .map(({ HostIp, HostPort }) => ({ host: isIPv4(HostIp) && HostIp !== '0.0.0.0' ? HostIp : '127.0.0.1', port: Number(HostPort) }));
  const openPorts = async () => {
    const open = await Promise.all(doors.map(({ host, port }) => isOpen(host, port)));
    return [...new Set(doors.filter((_, i) => open[i]).map(({ port }) => port))];
  };
  await backupBefore('before stopping').catch((error) => say(`No backup was made: ${reason(error)}`));
  if (compose(state, ['stop']).status !== 0) stopWith('Docker could not stop the server. Open Docker Desktop to see why.');
  for (let i = 0; i < 10 && (await openPorts()).length > 0; i += 1) await sleep(500);
  const open = await openPorts();
  if (open.length > 0) stopWith(`ATTENTION: the server was stopped, but something still answers at port ${open.join(' and ')}. Quit Docker Desktop, or restart the computer.`);
  say('The Note has stopped and its ports are closed. Accounts and letters are kept. Letters written on a phone now are sent after the next start.');
}

/**
 * Signs the app with a key of this pilot. The one from the Android template is public: anyone could make an app that installs over it.
 * Without a network, and after the build, so that no package of the build ever sees the key. The container gets this key and the folder for the
 * app, nothing else of this pilot.
 */
function signApp() {
  const passFile = join(home, SIGNING[1]);
  if (!existsSync(passFile)) writeFileSync(passFile, randomBytes(24).toString('hex'), { mode: 0o600 });
  const keyFile = join(home, SIGNING[0]);
  if (!existsSync(keyFile)) writeFileSync(keyFile, '', { mode: 0o600 }); // Docker would make a folder of a missing file
  const r = docker(['run', '--rm', '--network', 'none', '-e', 'PASS', '-v', `${join(root, 'dist')}:/in:ro`, '-v', `${keyFile}:/key/app.p12`, '-v', `${www}:/key/www`,
    '--entrypoint', 'bash', 'the-note-android', '-c', `set -e
    [ -s /key/app.p12 ] || { keytool -genkeypair -keystore /tmp/app.p12 -storetype PKCS12 -storepass:env PASS -alias app \
      -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=The Note pilot"; cat /tmp/app.p12 > /key/app.p12; }
    signer=$(ls -d "$ANDROID_HOME"/build-tools/*/apksigner | tail -1)
    "$signer" sign --ks /key/app.p12 --ks-pass env:PASS --ks-key-alias app --out /tmp/app.apk /in/app-release.apk
    "$signer" verify --print-certs /tmp/app.apk | grep "CN=The Note pilot"
    cp /tmp/app.apk /key/www/the-note.apk`], { env: { ...process.env, PASS: readFileSync(passFile, 'utf8') } });
  if (r.status !== 0) stopWith('The app was built but could not be signed:', (r.stderr + r.stdout).trim().split('\n').slice(-3).join('\n'));
}

/** The commit the sources are at. New files count as changes too: they can be built in. */
function sources() {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  return `${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? '-dirty' : ''}`;
}

async function build() {
  await checkTools();
  const state = prepare();
  const address = await localAddress(state);
  certificates(address);
  say(`Building the Android test app for ${address}. This takes about 5 minutes, the first time about 20 …`);
  const log = join(home, 'build.log');
  const before = sources();
  const r = run(process.execPath, ['scripts/build-android.mjs', `https://${address}:${PORT}`], {
    env: {
      ...process.env, PILOT_CA_FILE: CA[1], EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: state.key, EXPO_PUBLIC_CAPTCHA_SITE_KEY: '',
      EXPO_PUBLIC_SITE_URL: `http://${address}:${PAGES_PORT}`, EXPO_PUBLIC_SUPPORT_EMAIL: '',
    },
    maxBuffer: 1 << 28,
  });
  writeFileSync(log, `${r.stdout}\n${r.stderr}`);
  if (r.status !== 0) stopWith('The app could not be built. The full record is in:', `  ${log}`);
  signApp();
  const commit = before === sources() ? before : `${before.replace('-dirty', '')}-dirty`;
  state.build = { address, ca: fingerprint(authority().cert), commit, at: new Date().toISOString() };
  saveState(state);
  say('Done. Now run START-THE-NOTE.ps1; it says how to get the app onto the phones.');
}

/** The browser does not know the pilot's certificate. A stand-in on this computer does, only while the preview is open. */
async function browser() {
  // Asked by connecting: on Windows a port can look free although a program listens on it for all addresses. On another port the app would say "offline".
  for (const port of [WEB_PORT, BRIDGE_PORT]) {
    if (await isOpen('127.0.0.1', port) || await isOpen('::1', port)) {
      stopWith(`The browser preview needs port ${port}, and a program on this computer already uses it.`,
        'Perhaps a preview is still open in another window: press Ctrl+C there. Then try again.');
    }
  }
  const { state } = await start();
  const { cert: ca } = authority();
  const bridge = createWebServer((from, to) => {
    const { host: _host, ...headers } = from.headers;
    const call = request(`https://127.0.0.1:${PORT}${from.url}`, { method: from.method, headers, ca }, (reply) => {
      to.writeHead(reply.statusCode, reply.headers);
      reply.pipe(to);
    });
    call.on('error', () => to.destroy());
    from.pipe(call);
  });
  await new Promise((done, fail) => { bridge.once('error', fail).listen(BRIDGE_PORT, '127.0.0.1', done); });
  say(`\nOpening the browser preview at http://localhost:${WEB_PORT} (quick look only: its storage is not encrypted). Close with Ctrl+C.`);
  const expo = spawn(`npx expo start --web --port ${WEB_PORT}`, {
    cwd: root, stdio: 'inherit', shell: true,
    env: { ...process.env, APP_VARIANT: 'development', EXPO_PUBLIC_VARIANT: 'development', EXPO_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${BRIDGE_PORT}`, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: state.key },
  });
  await new Promise((done) => { expo.once('exit', done); });
  bridge.close();
  bridge.closeAllConnections();
}

async function status() {
  await checkTools();
  tellAboutBackups();
  if (running().length === 0) return say('The Note pilot is not running.');
  const state = readState();
  const address = await localAddress(state);
  await orStop(() => checkServer(state, address));
  await instructions(state, address);
  say('More about the backups: node scripts/auto-backup.mjs status');
}

function erase() {
  if (!process.argv.includes('--yes')) stopWith('This deletes every pilot account and letter on this computer for good. If you mean it, add --yes.');
  const state = readState();
  if (state && compose(state, ['down', '--volumes']).status !== 0) stopWith('Docker could not remove the pilot server.');
  for (const name of existsSync(home) ? readdirSync(home) : []) {
    if (![...SIGNING, ...BACKUP_FILES].includes(name)) rmSync(join(home, name), { recursive: true, force: true });
  }
  say('The pilot server and its data are gone. Kept: the backups with their key, and the key that signs the app, so that the next app installs over the old one.');
}

const commands = { start, install, stop, status, build, browser, erase, invite, withdraw, usage };
const command = commands[process.argv[2]];
try {
  if (!command) stopWith(`Usage: node scripts/pilot.mjs ${Object.keys(commands).join(' | ')}`);
  await command();
} catch (error) {
  console.error(`\n${error instanceof Problem ? error.message : `Something unexpected happened: ${error.message}`}`);
  process.exitCode = 1;
}
