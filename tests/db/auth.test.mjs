// The real thing over HTTP: sign-up hook, email code, API roles. Needs the whole local stack, not only the database.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { adult, born, emails, grantedConsent, localApi, rpc, TERMS, transaction, value } from './helpers.mjs';

const MAIL = process.env.TEST_MAIL_URL ?? 'http://127.0.0.1:55324';
let url, key;
before(async () => { ({ url, key } = await localApi()); });

const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const address = () => { const e = `http-${randomUUID()}@example.com`; emails.add(e); return e; };
const start = (c, email, data) => c.auth.signInWithOtp({ email, options: { data } });

async function code(email, since) {
  for (let i = 0; i < 50; i += 1) {
    const { messages } = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    // Older messages hold codes from earlier runs.
    if (messages.length && Date.parse(messages[0].Created) >= since) {
      const mail = await (await fetch(`${MAIL}/api/v1/message/${messages[0].ID}`)).json();
      return mail.HTML.match(/>\s*(\d{8})\s*</)[1];
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('No code arrived');
}
async function signIn(email, data) {
  const c = client();
  const since = Date.now() - 100;
  const { error } = await start(c, email, data);
  assert.equal(error, null);
  const verified = await c.auth.verifyOtp({ email, token: await code(email, since), type: 'email' });
  assert.equal(verified.error, null);
  return c;
}

test('the hook refuses sign-ups without a valid age band, or for a child nobody enrolled, all in the same words', async () => {
  const seen = new Set();
  for (const data of [undefined, {}, { age_band: 'too_young' }, { age_band: 7 }, { age_band: null }, { age_band: 'child' }]) {
    const email = address();
    const { error } = await start(client(), email, data);
    assert.ok(error, JSON.stringify(data));
    seen.add(`${error.status} ${error.message}`);
    assert.equal(await value('select count(*)::int from auth.users where email = $1', [email]), 0);
  }
  assert.deepEqual([...seen], ['403 This account cannot be created.']);
});

test('an adult signs up with an emailed code, works through the API, and can delete the account', async () => {
  const email = address();
  const c = await signIn(email, { age_band: 'adult' });
  const created = await c.rpc('create_profile', { p_display_name: 'Hetty', p_avatar: 'owl', p_birth_month: born(40), p_terms_version: TERMS });
  assert.equal(created.error, null);
  assert.equal(created.data.profile.age_band, 'adult');
  assert.deepEqual((await c.rpc('sync_letters')).data, { letters: [], removed: [], cursor: null, has_more: false });

  // A counted failure looks like any other error to the client, and stays counted.
  const wrong = await c.rpc('redeem_invitation', { p_code: 'WRONGCODE2' });
  assert.deepEqual([wrong.data, wrong.status, wrong.error.message, wrong.error.code], [null, 400, 'invalid_code', 'P0001']);
  const raised = await c.rpc('remove_connection', { p_id: randomUUID() });
  assert.deepEqual([raised.data, raised.status, raised.error.message, raised.error.code], [null, 400, 'not_found', 'P0001']);
  assert.equal(await value(`select count(*)::int from private.rate_events e join auth.users u on u.id = e.user_id
    where u.email = $1 and e.action = 'redeem'`, [email]), 1);

  // Neither tables nor internal helpers are reachable.
  for (const table of ['letters', 'profiles', 'mailbox', 'reports']) assert.ok((await c.from(table).select('id')).error, table);
  assert.ok((await c.schema('private').from('letters').select('id')).error);
  assert.ok((await c.schema('private').rpc('caller_id')).error);
  assert.ok((await c.schema('app').rpc('before_user_created', { event: {} })).error);
  assert.ok((await c.rpc('purge_expired')).error);

  assert.equal((await c.rpc('export_my_data')).error, null, 'the real token proves a recent code');
  assert.equal((await c.rpc('delete_my_account')).error, null);
  assert.equal((await c.rpc('my_status')).error.message, 'not_signed_in');
  assert.equal(await value('select count(*)::int from auth.users where email = $1', [email]), 0);
});

test('nobody gets anything without signing in', async () => {
  const c = client();
  for (const fn of ['my_status', 'sync_account', 'sync_letters', 'purge_expired']) {
    const { status, data, error } = await c.rpc(fn);
    assert.deepEqual([status, data, error.code], [401, null, '42501'], fn);
  }
});

test('an enrolled child can sign up; signing out ends the token', async () => {
  const guardian = await adult('Guardian');
  const email = address();
  const { enrollment_id, pairing_code } = await rpc(guardian, 'child_enroll', { p_consent_id: await grantedConsent(guardian), p_email: email, p_display_name: 'Kit' });
  const c = await signIn(email, { age_band: 'child' });
  assert.deepEqual((await c.rpc('my_status')).data, { state: 'child_enrolled', min_app_version: '0.0.0', display_name: 'Kit', children: [],
    enrollments: [{ enrollment_id, guardian_name: 'Guardian', guardian_email_hint: `${guardian.email.slice(0, 2)}•••@example.com`, display_name: 'Kit' }] });
  const profile = { p_display_name: 'Kit', p_avatar: 'fox', p_birth_month: born(12), p_terms_version: TERMS, p_enrollment_id: enrollment_id };
  // A wrong code looks like any other error to the client, and stays counted.
  const wrong = await c.rpc('create_profile', { ...profile, p_pairing_code: 'nope' });
  assert.deepEqual([wrong.data, wrong.status, wrong.error.message, wrong.error.code], [null, 400, 'wrong_code', 'P0001']);
  assert.equal(await value('select pairing_tries from private.enrollments where id = $1', [enrollment_id]), 1);
  assert.equal((await c.rpc('create_profile', { ...profile, p_pairing_code: pairing_code })).data.profile.age_band, 'child');
  const token = (await c.auth.getSession()).data.session.access_token;
  await c.auth.signOut();
  const old = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  assert.equal((await old.rpc('sync_account')).error.message, 'not_signed_in');
});

const seeded = await value(`select exists (select 1 from auth.users where email = 'mina@example.com')`);
test('the seeded people can sign in', { skip: !seeded && 'no seed data' }, async () => {
  // A second test run asking for a code for the same person would replace this one.
  const t = await transaction();
  let c;
  try {
    await t.query(`select pg_advisory_xact_lock(hashtextextended('test: seeded sign-in', 0))`);
    c = await signIn('mina@example.com');
    // One code per second for each address (max_frequency in config.toml).
    await new Promise((r) => setTimeout(r, 1100));
  } finally { await t.rollback(); }
  const { data } = await c.rpc('sync_account');
  const names = data.connections.map((x) => x.display_name);
  for (const name of ['Ada', 'Kit', 'Theo']) assert.ok(names.includes(name), name);
  assert.equal(data.children[0].display_name, 'Kit');
  assert.ok((await c.rpc('sync_letters')).data.letters.length > 0);
  await c.auth.signOut({ scope: 'local' });
});
