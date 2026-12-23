// Shared by the database tests. Behaviour is always exercised as `authenticated`, `anon` or `service_role` with the
// claims the API would set and a real auth.sessions row; the postgres role only prepares and inspects data.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { after } from 'node:test';
import pg from 'pg';

const connectionString = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:55322/postgres';
const host = new URL(connectionString).hostname;
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) throw new Error(`Refusing to run tests against ${host}`);

export const pool = new pg.Pool({ connectionString, max: 8 });
export const uuid = randomUUID;
export const TERMS = '2026-12-1';

const tag = `t${randomUUID().slice(0, 8)}`;
const users = new Set();
const consents = new Set();
const testAddresses = new Set();
/** Addresses used to sign up over HTTP; whoever got an account is removed at the end. */
export const emails = new Set();

after(async () => {
  const ids = [...users];
  await pool.query(
    `delete from private.audit where report_id in (select id from private.reports where reporter_id = any($1) or reported_id = any($1))
       or appeal_id in (select id from private.appeals where user_id = any($1))`, [ids]);
  for (const { id } of await sql('select id from private.consents where guardian_id = any($1)', [ids])) consents.add(id);
  await pool.query('delete from private.reports where reporter_id = any($1) or reported_id = any($1) or held_reported_id = any($1)', [ids]);
  const removed = await sql('delete from auth.users where id = any($1) or email = any($2) returning id', [ids, [...emails]]);
  await pool.query('delete from private.deletions where id = any($1)', [[...ids, ...removed.map((u) => u.id)]]);
  await pool.query('delete from private.consents where id = any($1)', [[...consents]]);
  const addresses = [...emails, ...testAddresses];
  for (const table of ['refused_addresses', 'age_locked_addresses']) {
    await pool.query(`delete from private.${table} where email_hash in (select private.email_hash(e) from unnest($1::text[]) e)`, [addresses]);
  }
  await pool.end();
});

/** Runs SQL as postgres, for preparing and inspecting. */
export const sql = async (text, params) => (await pool.query(text, params)).rows;
export const value = async (text, params) => Object.values((await sql(text, params))[0] ?? { none: undefined })[0];

/** Address and public key of the local API. One at a time: the command fails when two copies write its settings file. */
export async function localApi() {
  const { SUPABASE_URL: url, SUPABASE_ANON_KEY: key } = process.env;
  if (url && key) return { url, key };
  const t = await transaction();
  try {
    await t.query(`select pg_advisory_xact_lock(hashtextextended('test: supabase status', 0))`);
    const status = JSON.parse(execSync('supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    return { url: status.API_URL, key: status.ANON_KEY ?? status.PUBLISHABLE_KEY };
  } finally { await t.rollback(); }
}

/** `YYYY-MM` for someone who turned this age some months ago. */
export function born(age, monthsAgo = 6) {
  const d = new Date();
  const m = new Date(Date.UTC(d.getUTCFullYear() - age, d.getUTCMonth() - monthsAgo - 1, 1));
  return m.toISOString().slice(0, 7);
}

/** An auth user with one session and no profile. */
export async function signUp(name = 'user') {
  const user = { id: uuid(), session: uuid(), email: `${tag}-${name}-${uuid().slice(0, 8)}@example.com`, amr: null };
  users.add(user.id);
  testAddresses.add(user.email);
  await sql(
    `insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, last_sign_in_at, created_at, updated_at)
     values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, now(), now(), now(), now())`,
    [user.id, user.email]);
  await addSession(user, user.session);
  return user;
}

export async function addSession(user, session = uuid()) {
  await sql('insert into auth.sessions (id, user_id, created_at, updated_at) values ($1, $2, now(), now())', [session, user.id]);
  return { ...user, session };
}

export const claimsOf = (user) => JSON.stringify({
  sub: user.id, role: 'authenticated', session_id: user.session, aal: 'aal1', ...(user.amr ? { amr: user.amr } : {}),
});
/** The same person with a token that says an email code was entered `minutes` ago. */
export const withCode = (user, minutes = 0) =>
  ({ ...user, amr: [{ method: 'otp', timestamp: Math.floor(Date.now() / 1000) - minutes * 60 }] });

export async function become(client, who) {
  if (who === 'anon' || who === 'service_role') {
    await client.query(`set local role ${who}`);
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role: who })]);
  } else {
    await client.query('set local role authenticated');
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [claimsOf(who)]);
  }
}

/** A connection with an open transaction, for tests that need two at once or a rollback at the end. */
export async function transaction() {
  const client = await pool.connect();
  await client.query('begin');
  let open = true;
  const end = (how) => async () => {
    if (!open) return;
    open = false;
    try { await client.query(how); } finally { client.release(); }
  };
  return {
    client,
    as: (who) => become(client, who),
    admin: async () => { await client.query('reset role'); },
    query: async (text, params) => (await client.query(text, params)).rows,
    rpc: (name, args) => call(client, name, args),
    commit: end('commit'),
    rollback: end('rollback'),
  };
}

export async function call(client, name, args = {}) {
  const keys = Object.keys(args);
  const { rows } = await client.query(
    `select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map((k) => args[k]));
  const r = rows[0].r;
  // A failure that keeps its rate count arrives as a value (see private.soft_error).
  if (r?.code === 'P0001') throw Object.assign(new Error(r.message), { code: r.code, soft: true });
  return r;
}

/** One API request: its own transaction, committed on success. */
export async function rpc(who, name, args) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await become(client, who);
    // Like PostgREST: a returned failure still commits.
    let soft;
    const r = await call(client, name, args).catch((e) => { if (!e.soft) throw e; soft = e; });
    await client.query('commit');
    if (soft) throw soft;
    return r;
  } catch (e) {
    if (!e.soft) await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}

/** Expects one of the contract's error codes. */
export const fails = (code, promise) => assert.rejects(promise, (e) => {
  assert.equal(`${e.code} ${e.message}`, `P0001 ${code}`);
  return true;
});
export const denied = (promise) => assert.rejects(promise, (e) => {
  assert.equal(e.code, '42501', `${e.code} ${e.message}`);
  return true;
});

/** What the guardian of this enrolment would tell the child. */
export const pairingCode = async (enrollment) =>
  (enrollment ? await value('select pairing_code from private.enrollments where id = $1', [enrollment]) : null) ?? null;

export const createProfile = async (user, name, birthMonth, enrollment = null, code) => rpc(user, 'create_profile',
  { p_display_name: name, p_avatar: 'fox', p_birth_month: birthMonth, p_terms_version: TERMS, p_enrollment_id: enrollment,
    p_pairing_code: code === undefined ? await pairingCode(enrollment) : code });
export const acceptGuardian = async (user, enrollment, code) => rpc(user, 'accept_guardian',
  { p_enrollment_id: enrollment, p_pairing_code: code === undefined ? await pairingCode(enrollment) : code });

export async function person(name = 'Adult', age = 30) {
  const user = await signUp(name.toLowerCase().replaceAll(' ', ''));
  const account = await createProfile(user, name, born(age));
  return { ...user, noteId: account.profile.note_id };
}
export const adult = (name = 'Adult') => person(name, 30);
export const teen = (name = 'Teen') => person(name, 15);

export async function grantedConsent(guardian) {
  const { consent_id } = await rpc(guardian, 'consent_start', { p_notice_version: 'test-1' });
  consents.add(consent_id);
  await rpc(guardian, 'consent_test_approve', { p_consent_id: consent_id });
  return consent_id;
}

export async function child(guardian, name = 'Child') {
  const user = await signUp(name.toLowerCase());
  const consent = await grantedConsent(guardian);
  const { enrollment_id } = await rpc(guardian, 'child_enroll', { p_consent_id: consent, p_email: user.email, p_display_name: name });
  await createProfile(user, name, born(12), enrollment_id);
  return { ...user, consent, enrollment: enrollment_id };
}

export const account = (user) => rpc(user, 'sync_account');

/** The guest redeems the inviter's code; returns the request id. */
export async function ask(guest, inviter) {
  const { code } = await rpc(inviter, 'create_invitation');
  await rpc(guest, 'redeem_invitation', { p_code: code, p_adult_confirmed: true });
  return value('select id from private.requests where from_id = $1 and to_id = $2 order by created_at desc limit 1', [guest.id, inviter.id]);
}

export async function connect(a, b, guardian) {
  const request = await ask(a, b);
  await rpc(b, 'accept_request', { p_id: request });
  if (guardian) await rpc(guardian, 'child_decide_request', { p_request_id: request, p_approve: true });
  return connectionId(a, b);
}
export const connectionId = (a, b) =>
  value('select id from private.connections where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)', [a.id, b.id]);

export const letterArgs = (connection, extra = {}) => ({
  p_id: uuid(), p_kind: 'note', p_connection_id: connection, p_body: 'Hello from a test', p_stationery: 'meadow',
  p_envelope: 'classic', p_stamp: 'heart', p_seal: 'flower', ...extra,
});
export async function send(user, connection, extra) {
  return (await rpc(user, 'send_letter', letterArgs(connection, extra))).letter;
}
export const question = (user, connection, body = 'What made you smile?') => send(user, connection, { p_kind: 'question', p_body: body });
export const answer = (user, letter, body = 'You did') =>
  rpc(user, 'send_answer', { p_letter_id: letter, p_body: body, p_stationery: 'cloud' });
export const setState = (user, letter, patch) => rpc(user, 'set_letter_state', { p_letter_id: letter, p_patch: patch });
export const sync = (user, cursor = null, limit = 200) => rpc(user, 'sync_letters', { p_cursor: cursor, p_limit: limit });

/** Runs the retention job; when another test run is in the middle of it, waits for its turn. */
export async function purge() {
  for (let i = 0; i < 100; i += 1) {
    const result = await rpc('service_role', 'purge_expired');
    if (!result.running) return result;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Another purge never finished');
}

/** Resolves once a query from this backend is waiting for a lock, so a race is really a race. */
export async function untilBlocked(client) {
  for (let i = 0; i < 200; i += 1) {
    if (await value(`select wait_event_type = 'Lock' from pg_stat_activity where pid = $1`, [client.processID])) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('The second transaction never had to wait');
}

/** Runs `first` in an open transaction, starts `second`, waits until it is blocked, then commits the first. */
export async function race(firstUser, first, secondUser, second) {
  const a = await transaction();
  const b = await transaction();
  try {
    await a.as(firstUser);
    await b.as(secondUser);
    const one = await first(a);
    const pending = second(b).then((result) => ({ result }), (error) => ({ error }));
    await untilBlocked(b.client);
    await a.commit();
    const two = await pending;
    if (two.error) await b.rollback(); else await b.commit();
    return { first: one, second: two.result, error: two.error };
  } finally {
    await a.rollback();
    await b.rollback();
  }
}
