#!/usr/bin/env node
// Proves that a backup can be restored: loads it into a throwaway server of its own and compares. docs/RECOVERY.md.
//   node scripts/restore-check.mjs <backup folder> [--key <file>] [--container <name>] [--ids <ids file>] [--migrations <folder>]
//   node scripts/restore-check.mjs --exercise [--keep]     the whole drill, with synthetic people on a server of its own that is then lost
// The server that was backed up is not needed; it may be gone. The copy uses the versions named in the backup; for an old one that names
// none, --container is asked. It runs in containers named `the-note-restore-…`, keeps its data in memory, listens on 127.0.0.1 only and is
// removed at the end.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { afterRestoreSql, asPerson, backup, checkBackup, confirmRestored, connect, differences, docker, imagesFor, leftSince, needDocker, openData, phoneOf,
  readManifest, restore, saveIds, sessions, writeBackup } from './backup.mjs';
import { KEY_FILE, homeOf, newKey, readKey } from './backup-crypto.mjs';

let migrationFiles = resolve(import.meta.dirname, '../supabase/migrations');
const COPY = `the-note-restore-${process.pid}`;
/** The server of the drill, which is lost after the backup. */
const SOURCE = `the-note-drill-${process.pid}-db-1`;
const authOf = (name) => (name === SOURCE ? name.replace('-db-', '-auth-') : `${name}-auth`);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function step(name, work) {
  const start = Date.now();
  const detail = await work();
  console.log(`ok  ${name}${typeof detail === 'string' ? `: ${detail}` : ''} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
}
const same = (found, what = 'the copy') => { if (found.length) throw new Error(`${what} is not the same:\n  ${found.slice(0, 20).join('\n  ')}${found.length > 20 ? `\n  and ${found.length - 20} more` : ''}`); };

/** Runs a script as postgres in the copy; stops at the first error. */
const psql = (sql, flags = []) => docker(['exec', '-i', '-e', 'PGCLIENTENCODING=UTF8', COPY, 'psql', '-U', 'postgres', '-d', 'postgres', '-Xq', '-v', 'ON_ERROR_STOP=1',
  '-v', 'VERBOSITY=sqlstate', '-o', '/dev/null', ...flags], { input: sql, quiet: false });

// The throwaway server -------------------------------------------------------------------------

/** An empty server like a new project: Postgres, then the auth service, which makes its own tables. */
async function startServer(name, { db: image, auth: authImage }, withPort) {
  await needDocker([image, authImage]);
  const secret = randomBytes(32).toString('hex');
  const password = randomBytes(24).toString('hex');
  await docker(['run', '--detach', '--rm', '--name', name, '--memory', '1g', '--tmpfs', '/var/lib/postgresql/data:size=1g', '--env', 'POSTGRES_PASSWORD',
    '--publish', '127.0.0.1::9999', ...(withPort ? ['--publish', '127.0.0.1::5432'] : []), image], { env: { POSTGRES_PASSWORD: password } });
  const until = async (what, ready) => {
    for (let i = 0; i < 300; i += 1) { if (await ready().catch(() => false)) return; await wait(200); }
    throw new Error(`${what} did not start`);
  };
  // Over TCP: the first start, which only prepares the files, answers on the socket alone.
  await until('Postgres', async () => { await docker(['exec', name, 'pg_isready', '-q', '-h', '127.0.0.1', '-U', 'postgres']); return true; });
  const env = {
    GOTRUE_API_HOST: '0.0.0.0', GOTRUE_API_PORT: '9999', API_EXTERNAL_URL: 'http://127.0.0.1', GOTRUE_SITE_URL: 'thenote://', GOTRUE_DB_DRIVER: 'postgres',
    GOTRUE_DB_DATABASE_URL: 'postgres://supabase_auth_admin@127.0.0.1:5432/postgres', GOTRUE_JWT_SECRET: secret, GOTRUE_JWT_EXP: '3600',
    GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_JWT_ADMIN_ROLES: 'service_role', GOTRUE_EXTERNAL_EMAIL_ENABLED: 'true',
    GOTRUE_DISABLE_SIGNUP: 'false', GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED: 'true', GOTRUE_HOOK_BEFORE_USER_CREATED_URI: 'pg-functions://postgres/app/before_user_created',
  };
  await docker(['run', '--detach', '--rm', '--name', authOf(name), '--memory', '256m', '--network', `container:${name}`, ...Object.keys(env).flatMap((k) => ['--env', k]), authImage], { env });
  const port = async (inner) => (await docker(['port', name, String(inner)])).trim().split(':').at(-1);
  const auth = `http://127.0.0.1:${await port(9999)}`;
  await until('The auth service', async () => (await fetch(`${auth}/health`)).ok);
  return { auth, secret, password, port: withPort ? await port(5432) : null, images: `${image.split('/').at(-1)}, ${authImage.split('/').at(-1)}` };
}

function removeServers(names = [COPY, SOURCE]) {
  for (const name of names.flatMap((n) => [authOf(n), n])) try { execFileSync('docker', ['rm', '--force', '--volumes', name], { stdio: 'ignore' }); } catch { /* never started */ }
}

/** The migrations the backup was made with, from this checkout, each in one transaction. */
async function migrate(versions) {
  const files = (await readdir(migrationFiles)).filter((f) => f.endsWith('.sql')).sort();
  const missing = (versions ?? []).filter((v) => !files.some((f) => f.startsWith(`${v}_`)));
  if (missing.length) throw new Error(`This checkout has no migration ${missing.join(', ')}. Check out the version the server ran.`);
  const wanted = files.filter((f) => !versions || versions.includes(f.split('_')[0]));
  for (const file of wanted) await psql(await readFile(join(migrationFiles, file), 'utf8'), ['--single-transaction']);
  return `${wanted.length} files`;
}

/** A project folder of our own for the Supabase command line, so that it never touches the real one. */
async function project() {
  const dir = await mkdtemp(join(tmpdir(), 'the-note-restore-'));
  await cp(migrationFiles, join(dir, 'supabase/migrations'), { recursive: true });
  await writeFile(join(dir, 'supabase/config.toml'), 'project_id = "the-note-restore"\n[db]\nmajor_version = 17\n');
  return dir;
}

/** `supabase db push`, the way migrations reach a hosted server. Null when it succeeded, otherwise what it said. */
function push(copy, dir) {
  try {
    execFileSync(`supabase db push --yes --workdir "${dir}" --db-url "postgresql://postgres@127.0.0.1:${copy.port}/postgres?sslmode=disable"`,
      { shell: true, stdio: 'pipe', env: { ...process.env, PGPASSWORD: copy.password } });
    return null;
  } catch (e) { return `${e.stdout}${e.stderr}`; }
}

// Behaviour ------------------------------------------------------------------------------------

const transaction = async (db, work) => { await db.run('begin'); try { return await work(); } finally { await db.run('rollback'); } };
const refused = async (work) => { try { await work(); return null; } catch (e) { return e.code; } };

/** Each phone receives exactly what it received from the original. */
const phones = (db, manifest) => transaction(db, async () => {
  const found = [];
  const people = await sessions(db);
  if (people.length !== Object.keys(manifest.phones).length) found.push('not everyone is still signed in');
  for (const s of people) if ((await phoneOf(db, s)).hash !== manifest.phones[s.sub]) found.push(`the phone of ${s.sub}`);
  return found;
});

/** Nobody reaches anything that is not theirs, reading the tables directly as the API's roles. Returns what is wrong. */
const permissions = (db) => transaction(db, async () => {
  const found = [];
  const expect = (ok, what) => { if (!ok) found.push(what); };
  const seen = `select (select count(*) from private.letters) as letters, (select count(*) from private.answers) as answers,
    (select count(*) from private.mailbox) as mailbox, (select count(id) from private.profiles) as profiles, (select count(*) from private.preferences) as preferences`;
  for (const s of await sessions(db)) {
    const own = await db.one(`select (select count(*) from private.mailbox m join private.letters l on l.id = m.letter_id where owner_id = $1 and not removed) as letters,
      (select count(*) from private.mailbox m join private.answers a on a.letter_id = m.letter_id where owner_id = $1 and not removed) as answers,
      (select count(*) from private.mailbox where owner_id = $1) as mailbox, (select count(*) from private.profiles where id = $1) as profiles,
      (select count(*) from private.preferences where user_id = $1) as preferences`, [s.sub]);
    const got = await asPerson(db, s, () => db.one(seen));
    for (const k of Object.keys(own)) expect(got[k] === own[k], `${s.sub} sees ${got[k]} ${k} instead of ${own[k]}`);
  }
  // A plain Supabase server lets the API's roles call every new function in `public`, unless the migrations take that away.
  // One is meant for visitors: the look with the key of a mailbox.
  for (const f of await db.rows(`select p.oid::regprocedure::text as name, has_function_privilege('anon', p.oid, 'execute') as anon from pg_proc p
    where pronamespace = 'public'::regnamespace and (has_function_privilege('anon', p.oid, 'execute') and p.oid is distinct from to_regprocedure('public.mailbox_look(text)')
      or has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute'))`)) {
    found.push(`${f.anon ? 'anyone, even signed out,' : 'every signed-in person and the moderator tool alike'} can call ${f.name}`);
  }
  const nobody = { sub: randomUUID(), session_id: randomUUID() };
  for (const role of ['anon', 'authenticated', 'service_role']) {
    for (const sql of ['select pepper from private.settings', 'select id from private.connections', 'select email_hash from private.refused_addresses',
      `update private.letters set body = 'x'`, 'delete from private.mailbox', ...(role === 'authenticated' ? [] : ['select body from private.letters'])]) {
      expect(await asPerson(db, nobody, () => refused(() => db.run(sql)), role) === '42501', `${role} may: ${sql}`);
    }
  }
  expect(await asPerson(db, nobody, () => refused(() => db.run('select public.sync_letters()'))) === 'P0001', 'a token without a session is accepted');
  expect(await asPerson(db, {}, () => refused(() => db.run('select public.sync_letters()')), 'anon') === '42501', 'anon may sync');
  expect(await asPerson(db, nobody, () => refused(() => db.run('select public.mod_list_reports()'))) === '42501', 'anyone may list reports');
  return found;
});

/** Signs in through the real auth service, as someone whose row is complete enough for it. No mail is sent. */
async function signIn(db, copy, who) {
  const person = await db.one(`select u.id, u.email from auth.users u join private.profiles p on p.id = u.id and p.status = 'active' and p.age_band <> 'child'
    where u.confirmation_token is not null and exists (select 1 from auth.identities i where i.user_id = u.id) and ($1::uuid is null or u.id = $1::uuid)
    order by (select count(*) from private.mailbox where owner_id = u.id) desc limit 1`, [who]);
  if (!person) return 'NOT TESTED, nobody suitable in this backup';
  const part = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const head = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ role: 'service_role', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 300 })}`;
  const admin = `${head}.${createHmac('sha256', copy.secret).update(head).digest('base64url')}`;
  const http = async (method, path, body, token) => {
    const r = await fetch(copy.auth + path, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) } });
    return { status: r.status, body: await r.json() };
  };
  const link = await http('POST', '/admin/generate_link', { type: 'magiclink', email: person.email }, admin);
  assert.equal(link.status, 200, `the auth service answered ${link.status} when asked for a code`);
  const { status, body } = await http('POST', '/verify', { type: 'email', email: person.email, token: link.body.email_otp });
  assert.equal(status, 200, `the auth service answered ${status} to the code`);
  const claims = JSON.parse(Buffer.from(body.access_token.split('.')[1], 'base64url'));
  assert.equal(claims.sub, person.id, 'the code belongs to another account');
  const phone = await transaction(db, () => phoneOf(db, claims));
  assert.ok(!phone.refused, `the server refused the new sign-in: ${phone.refused}`);
  const { n } = await db.one('select count(*) as n from private.mailbox where owner_id = $1 and not removed', [person.id]);
  assert.equal(phone.letters.length, n, 'letters are missing after signing in');
  // Passwords stay impossible.
  const password = randomBytes(16).toString('hex');
  assert.equal((await http('PUT', `/admin/users/${person.id}`, { password }, admin)).status, 200, 'the password could not be tried');
  assert.equal((await http('POST', '/token?grant_type=password', { email: person.email, password })).status, 400, 'a password works');
  return `code accepted, ${n} letters arrive, a password is refused`;
}

// Breaking it on purpose -----------------------------------------------------------------------

const BREAKS = [
  ['a letter is lost', `set local session_replication_role = replica; delete from private.letters where id = (select min(id::text)::uuid from private.letters)`, /private\.letters: \d+ rows/],
  ['one character of a letter', `update private.letters set body = overlay(body placing '~' from 1) where id = (select min(id::text)::uuid from private.letters)`, /private\.letters: contents/],
  ['one word of an answer', `update private.answers set body = body || ' not' where letter_id = (select min(letter_id::text)::uuid from private.answers)`, /private\.answers: contents/],
  ['one letter leaves the archive', `update private.mailbox set archived = false where (owner_id, seq) = (select owner_id, seq from private.mailbox where archived order by 1, 2 limit 1)`, /private\.mailbox: contents/],
  ['a block is lost', 'delete from private.blocks where blocked_id = (select min(blocked_id::text)::uuid from private.blocks)', /private\.blocks: \d+ rows/],
  ['another hashing key', 'update private.settings set pepper = extensions.gen_random_bytes(32)', /private\.settings: contents/],
  ['a recovery code is lost', 'delete from private.recovery_codes', /private\.recovery_codes: \d+ rows/],
  ['the key of a mailbox is lost', 'delete from private.mailbox_keys', /private\.mailbox_keys: \d+ rows/],
  ['an invitation is lost', 'delete from private.invited_addresses', /private\.invited_addresses: \d+ rows/],
  ['anyone may register', `update private.settings set registration = 'open'`, /private\.settings: contents/],
  ['a missing sign-in identity', 'delete from auth.identities where id = (select min(id::text)::uuid from auth.identities)', /auth\.identities: \d+ rows/],
  ['a grant is gone', 'revoke execute on function public.sync_letters(text, integer) from authenticated', /function public\.sync_letters\(text,integer\): differs/],
  ['a grant too many', 'grant select on private.letters to anon', /table private\.letters: differs/],
  ['row-level security off', 'alter table private.letters disable row level security', /table private\.letters: differs/, /sees \d+ letters instead/],
  ['everyone may moderate', 'grant execute on function public.mod_view_report(uuid, text) to anon', /function public\.mod_view_report\(uuid,text\): differs/, /signed out, can call public\.mod_view_report/],
  ['a policy is gone', 'drop policy own on private.mailbox', /policy private\.mailbox\.own: missing/, /sees 0 mailbox instead/],
  ['a trigger is gone', 'drop trigger letters_deleted on private.letters', /trigger private\.letters\.letters_deleted: missing/],
  ['the password trigger is off', 'alter table auth.users disable trigger no_password', /trigger auth\.users\.no_password: differs/],
  ['a changed function', `create or replace function private.is_development() returns boolean language sql stable set search_path = '' as 'select true'`, /function private\.is_development\(\): differs/],
  ['a constraint is gone', 'alter table private.connections drop constraint connections_user_a_user_b_key', /constraint private\.connections\.connections_user_a_user_b_key: missing/],
  ['a counter starts again', `select setval('private.audit_id_seq', 1000000)`, /sequence position private\.audit_id_seq: differs/],
];

/** Every break has to be noticed, and taking it back has to make the copy the same again. */
async function breakIt(manifest) {
  // The superuser, because our own role may not touch the triggers of the auth service.
  const db = await connect(COPY, 'supabase_admin');
  // Sequences do not take part in rollbacks.
  const { at } = await db.one('select last_value as at from private.audit_id_seq');
  try {
    for (const [name, sql, expected, visible] of BREAKS) {
      await db.run('begin');
      await db.run(sql);
      const found = await differences(db, manifest);
      // The same transaction, so the check may not begin or end one.
      const inside = { ...db, run: (text, params) => (['begin', 'rollback'].includes(text) ? null : db.run(text, params)) };
      const wrong = visible ? await permissions(inside) : [];
      await db.run('rollback');
      assert.ok(found.some((f) => expected.test(f)), `not noticed: ${name} (${found.join('; ') || 'no difference'})`);
      if (visible) assert.ok(wrong.some((w) => visible.test(w)), `the permission check missed: ${name}`);
    }
    await db.run(`select setval('private.audit_id_seq', $1)`, [at]);
    same(await differences(db, manifest));
  } finally { await db.end(); }
  return `${BREAKS.length} of ${BREAKS.length} noticed`;
}

/** The files themselves are broken in tests/scripts/encryption.test.mjs. Here: what only the database's own tool notices. */
async function breakFiles(path, base, key) {
  const manifest = await readManifest(path, key);
  const check = async (name, tables, dump) => {
    await writeBackup(join(base, name), key, { ...manifest, tables }, dump);
    return checkBackup(join(base, name), COPY, key);
  };
  const same = async (to) => pipeline(await openData(path, key), to);
  assert.deepEqual(await check('unchanged', manifest.tables, same), []);
  assert.deepEqual(await check('forgotten', { ...manifest.tables, 'private.forgotten': { rows: 1 } }, same), ['no data for private.forgotten']);
  assert.match((await check('nonsense', manifest.tables, async (to) => { to.end('no dump'); })).join(), /cannot be read by the database tools/);
  return 'a table without data, something else than a dump: refused';
}

// Synthetic people -----------------------------------------------------------------------------

/** People on the drill's server whose data covers every table. */
async function people() {
  const h = await import('../tests/db/helpers.mjs');
  h.pool.on('error', () => undefined); // its server is going to be lost
  h.pool.options.idleTimeoutMillis = 100; // the program ends, and the helpers clean up, once no connection is left
  const { rpc, send, sql } = h;
  const [mina, theo, ada, noor, vic, sol] = await Promise.all(['Mina', 'Theo', 'Ada', 'Noor', 'Vic', 'Sol'].map((n) => h.adult(n)));
  const remy = await h.teen('Remy');
  const kit = await h.child(mina, 'Kit');
  const all = [mina, theo, ada, noor, vic, sol, remy, kit];
  const ids = all.map((p) => p.id);

  // What the auth service writes for a sign-up, so that it can sign them in later.
  await sql(`update auth.users set confirmation_token = '', recovery_token = '', email_change = '', email_change_token_new = '', email_change_token_current = '',
    phone_change_token = '', reauthentication_token = '', raw_app_meta_data = '{"provider":"email","providers":["email"]}', raw_user_meta_data = '{"age_band":"adult"}' where id = any($1)`, [ids]);
  await sql(`insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    select id::text, id, jsonb_build_object('sub', id, 'email', email, 'email_verified', true), 'email', now(), now(), now() from auth.users where id = any($1)`, [ids]);
  await sql(`insert into auth.refresh_tokens (instance_id, token, user_id, session_id, revoked, created_at, updated_at)
    select '00000000-0000-0000-0000-000000000000', $1, user_id::text, id, false, now(), now() from auth.sessions where id = $2`, [`drill-${randomUUID()}`, mina.session]);
  await sql(`insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address) values ('00000000-0000-0000-0000-000000000000', $1, $2, now(), '')`,
    [randomUUID(), { action: 'login', actor_id: mina.id, actor_username: mina.email }]);

  const minaTheo = await h.connect(theo, mina);
  const theoAda = await h.connect(theo, ada);
  const adaRemy = await h.connect(remy, ada);
  const kitMina = await h.connect(kit, mina, mina);
  const adaVic = await h.connect(ada, vic);
  await rpc(mina, 'set_connection_prefs', { p_id: minaTheo, p_patch: { nickname: 'Bär 🐻', label: 'custom', label_custom: 'my person', color: 'berry', favorite: true, stationery: 'garden' } });
  await rpc(theo, 'set_connection_prefs', { p_id: theoAda, p_patch: { label: 'friend', muted: true } });
  await rpc(mina, 'set_preferences', { p_patch: { theme: 'dark', stationery: 'midnight', seal: 'star', animations: false } });

  const first = await send(mina, minaTheo, { p_body: 'Grüße aus dem Zug 🚂\n„Bis später“, 雪の日に. \\n ist kein Umbruch, $1 kein Platzhalter' });
  const asked = await h.question(mina, minaTheo, 'What is a small thing we should do every winter?');
  await h.answer(theo, asked.id, "Walk to the lake on the first frozen morning, then soup. It's cold.");
  await h.question(theo, minaTheo, 'Which song have you been humming all week?'); // stays unanswered
  const shelved = await send(theo, minaTheo, { p_body: 'For the archive' });
  const dropped = await send(theo, minaTheo, { p_body: 'Mina removed her copy' });
  const gone = await send(theo, minaTheo, { p_body: 'Both removed it' });
  const removed = await send(vic, adaVic, { p_body: 'A moderator removed this one' });
  const reported = await send(vic, adaVic, { p_body: 'Ada reported this one' });
  await send(ada, theoAda, { p_body: 'From Ada to Theo' });
  await h.answer(ada, (await h.question(theo, theoAda, 'Lunch?')).id, 'Yes');
  await send(theo, theoAda, { p_body: 'From Theo to Ada' });
  await send(remy, adaRemy, { p_body: 'From Remy' });
  await send(kit, kitMina, { p_body: 'I peeked. Thank you for the strawberries.' });
  await h.setState(theo, first.id, { opened: true, favorite: true });
  await h.setState(theo, asked.id, { opened: true, later: true });
  await h.setState(mina, shelved.id, { opened: true, archived: true });
  await h.setState(mina, dropped.id, { deleted: true });
  await h.setState(mina, gone.id, { deleted: true });
  await h.setState(theo, gone.id, { deleted: true });

  // Safety: a removed letter, a warning, a report on hold, one about a child's safety, a block, a suspension with an appeal.
  const act = (id, action) => rpc('service_role', 'mod_act', { p_report_id: id, p_moderator: 'drill', p_action: action });
  const report = async (who, whom, letter, reason) => (await rpc(who, 'report', { p_user_id: whom.id, p_letter_id: letter, p_reason: reason, p_details: 'Drill' })).id;
  await act(await report(ada, vic, removed.id, 'harassment'), 'remove_letter');
  await act(await report(ada, vic, null, 'spam'), 'warn');
  const held = await report(ada, vic, reported.id, 'threat');
  await rpc('service_role', 'mod_set_legal_hold', { p_report_id: held, p_moderator: 'drill', p_hold: true });
  // They have to know each other, or there is nothing to report.
  await h.connect(noor, sol);
  await act(await report(noor, sol, null, 'child_safety'), 'suspend');
  await rpc(sol, 'submit_appeal', { p_text: 'Please look again' });
  await rpc(ada, 'block_user', { p_user_id: vic.id });

  // A request on its way, an earlier Note ID, a code nobody has used, a child who has not joined, one who left.
  await rpc(theo, 'set_note_id_lookup', { p_enabled: true });
  await rpc(noor, 'request_by_note_id', { p_note_id: theo.noteId });
  await rpc(noor, 'rotate_note_id');
  const { code } = await rpc(theo, 'create_invitation');
  const waiting = { email: `drill-${randomUUID().slice(0, 8)}@example.com` };
  h.emails.add(waiting.email);
  const offer = await rpc(mina, 'child_enroll', { p_consent_id: await h.grantedConsent(mina), p_email: waiting.email, p_display_name: 'Pip' });
  const lea = await h.child(mina, 'Lea');
  await rpc(h.withCode(lea), 'delete_my_account');
  // Kit signed in once, 13 months ago, and has used the app ever since.
  await sql(`update auth.users set last_sign_in_at = now() - interval '13 months', created_at = now() - interval '13 months' where id = $1`, [kit.id]);
  await sql(`update private.profiles set created_at = now() - interval '13 months' where id = $1`, [kit.id]);
  await sql(`update auth.sessions set created_at = now() - interval '13 months', updated_at = now() - interval '1 day',
    refreshed_at = (now() - interval '1 day') at time zone 'UTC' where user_id = $1`, [kit.id]);
  // Noor's code has waited its 7 days, Theo's has not.
  const { code: recovery } = await rpc(h.withCode(noor), 'create_recovery_code');
  await sql(`update private.recovery_codes set works_from = now() - interval '1 minute' where user_id = $1`, [noor.id]);
  await rpc(h.withCode(theo), 'create_recovery_code');
  // Mina's iPhone has a mailbox on the home screen.
  const { key: mailbox } = await rpc(mina, 'create_mailbox_key');
  // Last, because nobody else could join after it: the switches of a private server, and somebody who may still come.
  const invited = `drill-${randomUUID().slice(0, 8)}@example.com`;
  await sql('select private.invite_address($1)', [invited]);
  await sql(`update private.settings set registration = 'invited', adults_only = true`);
  return { h, mina, theo, ada, noor, vic, sol, remy, kit, lea, minaTheo, code, waiting, offer, held, ids, recovery, invited, mailbox };
}

/** Things only the right data and the right hashing key make possible, done in the copy and taken back. */
const stillWorks = (db, p) => transaction(db, async () => {
  const call = async (who, sql, params) => {
    await db.run('savepoint call');
    const role = typeof who === 'string' ? who : 'authenticated';
    await db.run(`set local role ${role}`);
    await db.run(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(typeof who === 'string' ? { role } : { role, sub: who.id, session_id: who.session,
      amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) }] })]);
    try {
      const { r } = await db.one(`select public.${sql} as r`, params);
      await db.run('reset role');
      return r?.code === 'P0001' ? r.message : r;
    } catch (e) { await db.run('rollback to savepoint call'); return e.message; }
  };
  const arrive = async (email) => {
    const user = { id: randomUUID(), session: randomUUID() };
    await db.run(`insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, last_sign_in_at, created_at, updated_at)
      values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, now(), now(), now(), now())`, [user.id, email]);
    await db.run('insert into auth.sessions (id, user_id, created_at, updated_at) values ($1, $2, now(), now())', [user.session, user.id]);
    return user;
  };
  const profile = (who, age, ...enrollment) => call(who, `create_profile('Someone', 'fox', $1, $2${enrollment.length ? ', $3, $4' : ''})`, [p.h.born(age), p.h.TERMS, ...enrollment]);

  assert.deepEqual(await call('anon', 'mailbox_look($1)', [p.mailbox]), { mail: 'everything' }, 'the key of a mailbox while its session is there');
  assert.equal(await profile(await arrive('stranger@example.com'), 30), 'not_allowed', 'a private server lets a stranger in');
  assert.equal(await profile(await arrive(p.waiting.email), 12), 'not_allowed', 'a server for adults lets a child in');
  assert.equal((await profile(await arrive(p.invited), 30)).profile?.age_band, 'adult', 'an invited address');
  assert.deepEqual(await call(await arrive('found@example.com'), 'finish_recovery($1)', [p.recovery]), { ok: true }, 'a recovery code from before the backup');
  assert.equal((await db.one('select email from auth.users where id = $1', [p.noor.id])).email, 'found@example.com');
  assert.equal(await call(await arrive('late@example.com'), 'finish_recovery($1)', [p.recovery]), 'invalid_code', 'the code works twice');
  await db.run('insert into auth.sessions (id, user_id, created_at, updated_at) values ($1, $2, now(), now())', [p.noor.session, p.noor.id]);
  await db.run('delete from auth.users where email = $1', [p.waiting.email]);
  await db.run(`update private.settings set registration = 'open', adults_only = false`);

  assert.equal((await call(p.noor, 'redeem_invitation($1, true)', [p.code])).ok, true, 'an invitation from before the backup');
  assert.equal(await call(p.noor, 'redeem_invitation($1, true)', ['2222222222']), 'invalid_code');
  const pip = await arrive(p.waiting.email);
  assert.equal((await call(pip, 'my_status()')).state, 'child_enrolled');
  assert.equal(await profile(pip, 12, p.offer.enrollment_id, p.offer.pairing_code === '111111' ? '222222' : '111111'), 'wrong_code');
  assert.equal((await profile(pip, 12, p.offer.enrollment_id, p.offer.pairing_code)).profile?.age_band, 'child', 'a pairing code from before the backup');
  assert.equal(await profile(await arrive(p.lea.email), 15), 'guardian_required', 'an address locked by age');
  assert.equal(await call(p.sol, 'sync_letters()'), 'suspended');
  await db.run('delete from auth.users where id = $1', [p.sol.id]);
  assert.equal(await profile(await arrive(p.sol.email), 30), 'not_allowed', 'a refused address');
  assert.equal(await call('service_role', `mod_set_legal_hold($1, 'drill', false)`, [p.held]), 'not_allowed', 'a hold within its first year');

  const { cursor } = await call(p.theo, 'sync_letters()');
  const id = randomUUID();
  const sent = await call(p.mina, `send_letter($1, 'note', $2, 'After the restore', 'meadow', 'classic', 'teacup', 'leaf')`, [id, p.minaTheo]);
  assert.equal(sent.letter?.id, id, `a new letter: ${JSON.stringify(sent)}`);
  assert.deepEqual((await call(p.theo, 'sync_letters($1)', [cursor])).letters.map((l) => l.id), [id], 'only the new letter arrives');
  return 'the private server\'s rules, recovery code, old invitation, pairing code, refused and locked addresses, legal hold, new letter';
});

/** A migration that fails half way, the corrected one, and one that reverses it. */
async function badMigration(db, copy, dir, manifest) {
  const file = (name) => join(dir, 'supabase/migrations', name);
  const applied = async () => (await db.one(`select count(*) as n from supabase_migrations.schema_migrations where version like '2099%'`)).n;
  await writeFile(file('20991231000100_topic.sql'), `alter table private.letters add column mood text;
update private.letters set body = 'overwritten';
create table private.half (id integer);
select 1 / 0;
`);
  assert.match(push(copy, dir) ?? 'accepted', /division by zero/, 'the bad migration did not fail as planned');
  assert.equal(await applied(), 0, 'the bad migration is recorded as applied');
  same(await differences(db, manifest), 'after the failed migration the copy');
  await writeFile(file('20991231000100_topic.sql'), 'create table private.half (id integer);\n');
  assert.equal(push(copy, dir), null);
  assert.ok((await differences(db, manifest)).length);
  await writeFile(file('20991231000200_undo_topic.sql'), 'drop table private.half;\n');
  assert.equal(push(copy, dir), null);
  assert.equal(await applied(), 2);
  same(await differences(db, manifest), 'after the reversing migration the copy');
  return 'nothing left of the failed one; corrected, then reversed with a new one';
}

/** The server got another migration since the backup: refused with advice, and on request loaded with all data compared. */
async function newerServer(copy, dir, path) {
  const db = await connect(COPY, 'supabase_admin');
  try {
    await db.run('truncate auth.users, auth.flow_state, private.deletions cascade');
    await writeFile(join(dir, 'supabase/migrations/20991231000300_newer.sql'), `alter table private.age_locked_addresses add column mood text default 'new';
create table private.newer (id integer primary key);
insert into private.newer values (1);
insert into private.rate_limits (action, per, max) values ('newer', '1 day', 5);
create table private.newer_link (action text, per interval, foreign key (action, per) references private.rate_limits (action, per));
insert into private.newer_link select action, per from private.rate_limits limit 1;
alter table private.settings add column door text not null default 'open', add column bell integer;
update private.settings set door = 'closed', bell = 2;
`);
    assert.equal(push(copy, dir), null);
    const target = { container: COPY, path };
    // A filled new table that refers to one the backup replaces: only the safe way is left.
    for (const newer of [false, true]) {
      await assert.rejects(restore({ ...target, newer }), /^Error: Nothing was loaded[^]*cannot be used here[^]*private\.newer_link, which refers to private\.rate_limits/);
    }
    await db.run('drop table private.newer_link');
    // Something that the backup has and the newer files removed: likewise.
    await db.run('alter table private.preferences rename column seal to removed');
    await assert.rejects(restore({ ...target, newer: true }), /^Error: Nothing was loaded[^]*cannot be used here: these files removed private\.preferences\.seal, /);
    await db.run('alter table private.preferences rename column removed to seal');
    await assert.rejects(restore(target), (e) => /^Nothing was loaded/.test(e.message) && e.message.includes('20991231000300') && e.message.includes('private.newer')
      && /Rather not here: private\.rate_limits already holds[^]*fill these new columns: private\.age_locked_addresses\.mood/.test(e.message));
    assert.equal((await db.one('select count(*) as n from auth.users')).n, 0);
    assert.deepEqual(await restore({ ...target, newer: true }), { rows: ['private.rate_limits (1)'], columns: ['private.age_locked_addresses.mood'] });
    assert.deepEqual(await db.one('select door, bell, registration, adults_only from private.settings'), { door: 'closed', bell: 2, registration: 'invited', adults_only: true },
      'a switch that the backup does not know went back to open');
    assert.match(await confirmRestored({ ...target, newer: true }), /All data of the backup is here and the same[^]*private\.age_locked_addresses\.mood/);
    assert.equal((await db.one('select count(*) as n from private.newer')).n, 1, 'what the new migration put there is gone');
    // Accepting new objects accepts no changed data, and without accepting the comparison stays strict.
    await assert.rejects(confirmRestored(target), /not the same/);
    await db.run(`update private.letters set body = body || '.' where id = (select min(id::text)::uuid from private.letters)`);
    await assert.rejects(confirmRestored({ ...target, newer: true }), /table private\.letters: contents differ/);
    await db.run(`update private.letters set body = left(body, -1) where id = (select min(id::text)::uuid from private.letters)`);
    await db.run(`update private.age_locked_addresses set created_at = created_at - interval '1 day'`);
    await assert.rejects(confirmRestored({ ...target, newer: true }), /table private\.age_locked_addresses: contents differ/);
  } finally { await db.end(); }
  return 'refused with advice; on request loaded and compared, and what the newer files lost is named';
}

/** What a deletion touches: letters, mailboxes, connections and profiles of these people. */
const STATE = `select (select jsonb_agg(l order by l) from (select id::text || body as l from private.letters where sender_id = any ($1::uuid[])) x) as letters,
    (select jsonb_agg(m order by m) from (select concat_ws(' ', owner_id, letter_id, removed, archived, favorite, later) as m from private.mailbox where owner_id = any ($1::uuid[])) x) as mailbox,
    (select jsonb_agg(c order by c) from (select concat_ws(' ', id, ended_at is null) as c from private.connections where user_a = any ($1::uuid[]) or user_b = any ($1::uuid[])) x) as connections,
    (select jsonb_agg(id order by id) from private.profiles where id = any ($1::uuid[])) as profiles`;

/** Ada left after the backup. Restoring brings her back; the deletion is repeated and has to end like the original. */
async function replay(db, p, manifest, idsFile, original) {
  const ids = JSON.parse(await readFile(idsFile, 'utf8'));
  assert.throws(() => leftSince(manifest, { ...ids, key_id: 'x' }), /another database/);
  assert.throws(() => leftSince(manifest, { ...ids, made_at: '2000-01-01T00:00:00.000Z' }), /older/);
  assert.throws(() => leftSince(manifest, { ...ids, deleted: undefined }), /no id list/);
  assert.throws(() => leftSince({ ...manifest, made_at: new Date(Date.parse(ids.made_at) - 36 * 86_400_000).toISOString() }, ids), /35 days/);
  // Accounts that vanished in an accident are not mistaken for people who left.
  const accident = leftSince(manifest, { ...ids, users: [] });
  assert.ok(accident.lost.includes(p.mina.id) && !accident.left.includes(p.mina.id));
  const { left, moved } = leftSince(manifest, ids);
  assert.ok(left.includes(p.ada.id) && !left.includes(p.mina.id));
  assert.equal((await db.one('select count(*) as n from auth.users where id = $1', [p.ada.id])).n, 1, 'the restore did not bring Ada back');
  assert.deepEqual(moved, [p.noor.id]);
  const address = async () => (await db.one(`select email, (select identity_data ->> 'email' from auth.identities where user_id = u.id) as identity from auth.users u where id = $1`, [p.noor.id]));
  assert.deepEqual(await address(), { email: p.noor.email, identity: p.noor.email }, 'the restore did not bring the old address back');

  // Without noting when people were last here, the clean-up would take Kit's account.
  const lost = await transaction(db, async () => {
    await db.run('delete from auth.sessions');
    return (await db.one('select $1::uuid = any (private.children_to_purge()) as yes', [p.kit.id])).yes;
  });
  assert.equal(lost, true, 'the case this guards against does not happen any more; simplify after-restore');

  // Theo's code waited at the time of the backup. By now its days are over, and he may have ended it since, because a thief had made it.
  await db.run(`update private.recovery_codes set works_from = $1::timestamptz + interval '1 second' where user_id = $2`, [manifest.made_at, p.theo.id]);
  const keys = async () => (await db.one('select count(*) as n from private.mailbox_keys')).n;
  assert.ok(await keys() > 0, 'no key of a mailbox came back, so its end cannot be seen');
  await psql(afterRestoreSql(manifest, { left, moved }));
  assert.equal(await keys(), 0, 'a key of a mailbox outlives the session it belongs to');
  assert.deepEqual((await db.one('select public.mailbox_look($1) as r', [p.mailbox])).r, { mail: null });
  assert.deepEqual(await db.rows(`select user_id as id, works_from > now() + interval '6 days' as waits from private.recovery_codes order by 2`),
    [{ id: p.noor.id, waits: false }, { id: p.theo.id, waits: true }]);
  const copy = await db.one(STATE, [p.ids]);
  assert.deepEqual(copy, original, 'the copy and the server Ada left disagree');
  assert.ok(!copy.profiles.includes(p.ada.id) && copy.profiles.includes(p.kit.id));
  const traces = await db.one(`select (select count(*) from auth.users where id = $1) + (select count(*) from auth.identities where user_id = $1)
    + (select count(*) from private.letters where sender_id = $1) + (select count(*) from private.answers where author_id = $1)
    + (select count(*) from private.mailbox where owner_id = $1) as n, (select count(*) from auth.sessions) as sessions`, [p.ada.id]);
  assert.deepEqual(traces, { n: 0, sessions: 0 });
  // The old address, whose mailbox Noor had lost, opens nothing; the code on her paper does.
  const closed = `moved-${p.noor.id}@the-note.invalid`;
  assert.deepEqual(await address(), { email: closed, identity: closed });
  assert.equal((await db.one('select private.recovery_owner(private.recovery_hash($1)) as id', [p.recovery])).id, p.noor.id);
  return `${left.length} deletion(s) repeated, ${moved.length} old address closed, everyone signed out, the child in use kept`;
}

// ----------------------------------------------------------------------------------------------

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { exercise: { type: 'boolean' }, keep: { type: 'boolean' },
    container: { type: 'string' }, ids: { type: 'string' }, migrations: { type: 'string' }, key: { type: 'string' } } });
  const { exercise, keep, container } = values;
  if (exercise ? positionals.length || container || values.ids : positionals.length !== 1) {
    console.error('Usage: node scripts/restore-check.mjs <backup folder> [--key <file>] [--container <name>] [--ids <ids file>] [--migrations <folder>]\n       node scripts/restore-check.mjs --exercise [--keep]');
    process.exitCode = 2;
    return;
  }
  if (values.migrations) migrationFiles = resolve(values.migrations);
  const start = Date.now();
  let path = exercise ? null : resolve(positionals[0]);
  let ids = values.ids && resolve(values.ids);
  let key = values.key && resolve(values.key);
  let copy; let db; let p; let dir; let starting; let base; let original;
  // In the drill, losing the servers makes the next step fail, and the usual clean-up follows.
  process.on('SIGINT', () => { removeServers(); if (!exercise) process.exit(130); });
  try {
    if (!exercise) {
      const manifest = await readManifest(path, key).catch((e) => { throw e.code === 'ENOENT' ? new Error(`${path} is not a backup: it has no readable manifest.`) : e; });
      starting = startServer(COPY, await imagesFor(manifest, container));
      starting.catch(() => undefined);
      await step('the files', async () => {
        await starting; // its tools read the file
        const problems = await checkBackup(path, COPY, key);
        if (problems.length) throw new Error(problems.join('\n'));
      });
    } else {
      base = await mkdtemp(join(tmpdir(), 'the-note-drill-'));
      process.env.PILOT_SECRETS = join(base, 'secrets');
      const images = await imagesFor({});
      starting = startServer(COPY, images, true);
      starting.catch(() => undefined);
      dir = await project();
      await step('a server with synthetic people', async () => {
        const source = await startServer(SOURCE, images, true);
        assert.equal(push(source, dir), null);
        await docker(['exec', SOURCE, 'psql', '-U', 'postgres', '-Xqc', `update private.settings set environment = 'development'`]);
        process.env.TEST_DATABASE_URL = `postgresql://postgres:${source.password}@127.0.0.1:${source.port}/postgres`;
        p = await people();
      });
      const out = join(base, 'backups');
      await step('encrypted backup, taken while the server runs', async () => { path = await backup({ container: SOURCE, out, warn: () => undefined }); });
      await step('afterwards Ada deletes her account, and Noor moves to another address', async () => {
        await p.h.rpc(p.h.withCode(p.ada), 'delete_my_account');
        assert.deepEqual(await p.h.rpc(p.h.withCode(await p.h.signUp('new')),'finish_recovery', { p_code: p.recovery }), { ok: true });
        ids = await saveIds({ container: SOURCE, out });
        [original] = await p.h.sql(STATE, [p.ids]);
      });
      await starting;
      await step('damaged backup files', () => breakFiles(path, base, readKey(join(homeOf(SOURCE), KEY_FILE))));
      await step('the computer is lost', async () => {
        // The server and every secret. What is left: the backup, the id list and the copy of the key.
        key = join(base, 'kept.txt');
        await cp(join(homeOf(SOURCE), KEY_FILE), key);
        p.h.pool.query = async () => ({ rows: [] }); // nothing is left for the helpers to clean up
        removeServers([SOURCE]);
        await rm(process.env.PILOT_SECRETS, { recursive: true });
        await assert.rejects(checkBackup(path), /not on this computer/);
        await assert.rejects(restore({ container: COPY, path, key: newKey() }), /wrong key/);
      });
    }
    const manifest = await readManifest(path, key);
    if (exercise) {
      const empty = Object.keys(manifest.tables).filter((t) => t.startsWith('private.') && !manifest.tables[t].rows);
      assert.deepEqual(empty, [], 'the synthetic people leave tables empty');
    }
    await step('empty server', async () => { copy = await starting; return copy.images; });
    await step('migrations from zero', async () => {
      if (!exercise) return migrate(manifest.migrations);
      assert.equal(push(copy, dir), null);
      return 'supabase db push';
    });
    await step('restore', () => restore({ container: COPY, path, key }));
    // One without accounts leaves nothing to refuse for.
    if (manifest.users.length) await step('a second restore is refused', () => assert.rejects(restore({ container: COPY, path, key }), /already has accounts/));
    db = await connect(COPY);
    await step('comparison', async () => {
      same(await differences(db, manifest));
      const total = Object.values(manifest.tables).reduce((n, t) => n + t.rows, 0);
      return `${Object.keys(manifest.tables).length} tables with ${total} rows, ${Object.keys(manifest.catalogue).length} definitions and rights`;
    });
    await step('what each phone receives', async () => { same(await phones(db, manifest), 'what people see'); return `${Object.keys(manifest.phones).length} people`; });
    await step('permissions', async () => same(await permissions(db), 'access'));
    if (exercise) {
      await step('using it', () => stillWorks(db, p));
      await step('broken on purpose', async () => {
        // Using it moved a counter, which a rollback does not take back.
        await db.run(`select setval('private.audit_id_seq', greatest((select max(id) from private.audit), 1))`);
        return breakIt(manifest);
      });
      await step('bad migration', () => badMigration(db, copy, dir, manifest));
      await step('people who left since', () => replay(db, p, manifest, ids, original));
    } else {
      const { left, moved } = ids ? leftSince(manifest, JSON.parse(await readFile(ids, 'utf8'))) : { left: [] };
      await step('the steps after a restore', async () => { await psql(afterRestoreSql(manifest, { left, moved })); return ids ? `${left.length} deletion(s) repeated` : 'without an id list, so no deletions repeated'; });
    }
    await step('sign-in', () => signIn(db, copy, p?.mina.id ?? null));
    if (exercise) {
      // In the form from before the encryption, which must stay restorable. These people are made up; real letters are never written like this.
      const plain = join(base, 'plain');
      await step('a server newer than the backup, and an old backup that is not encrypted', async () => {
        await mkdir(plain);
        await pipeline(await openData(path, key), createWriteStream(join(plain, 'data.dump')));
        await writeFile(join(plain, 'manifest.json'), JSON.stringify(manifest));
        return newerServer(copy, dir, plain);
      });
    }
    if (exercise) {
      const kinds = Object.entries(manifest.tables).filter(([, t]) => t.rows).map(([name, t]) => `${name.replace('private.', '')} ${t.rows}`);
      console.log(`\nRows restored and compared: ${kinds.join(', ')}`);
    }
    console.log(`\nThe backup can be restored. ${Math.round((Date.now() - start) / 1000)} s`);
  } finally {
    await db?.end();
    await starting?.catch(() => undefined);
    removeServers();
    if (dir) await rm(dir, { recursive: true, force: true });
    if (base && keep) console.log(`Kept: ${base}`);
    else if (base) await rm(base, { recursive: true, force: true, maxRetries: 5 });
  }
}

await main().catch((e) => { console.error(`FAILED: ${e.message}`); process.exitCode = 1; });
