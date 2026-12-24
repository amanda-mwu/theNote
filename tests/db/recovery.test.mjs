// Coming back with a recovery code when the old mailbox is gone. The first part goes over HTTP with real mailed codes, the rest sets
// the same state in SQL to hold it at one moment.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import {
  account, addSession, adult, born, child, connect, emails, fails, grantedConsent, localApi, purge, race, rpc, send, signUp, sql, sync, teen, TERMS, transaction,
  untilBlocked, value, withCode,
} from './helpers.mjs';

const MAIL = process.env.TEST_MAIL_URL ?? 'http://127.0.0.1:55324';
const REFUSED = { error: { http_code: 403, message: 'This account cannot be created.' } };
const WRONG = '23456789ABCDEFGHJKMNPQRS';
let url, key;
before(async () => { ({ url, key } = await localApi()); });

/** A code that still waits. */
const newCode = async (user) => (await rpc(withCode(user), 'create_recovery_code')).code;
/** Lets days pass for the codes of this person. */
const later = (id, days = 7) => sql(`update private.recovery_codes set works_from = works_from - $2 * interval '1 day' where user_id = $1`, [id, days]);
/** A code that works. */
const makeCode = async (user) => { const code = await newCode(user); await later(user.id); return code; };
const status = (user) => rpc(user, 'recovery_code_status');
const NONE = { working: null, waiting: null };
const today = () => new Date().toISOString().slice(0, 10);
const finish = (user, code) => rpc(user, 'finish_recovery', { p_code: code });
/** Somebody who has just proved a new address and has no profile. */
const arrival = async () => withCode(await signUp('new'));
/** Everything the sign-in service holds about these people. */
const signIn = (ids) => sql(`select u.id, u.email, u.email_change, u.recovery_token, u.recovery_sent_at, u.email_change_token_new, u.email_change_token_current, u.email_confirmed_at,
    (select jsonb_agg(i.identity_data ->> 'email') from auth.identities i where i.user_id = u.id) as identities,
    (select count(*)::int from auth.sessions s where s.user_id = u.id) as sessions,
    (select count(*)::int from auth.one_time_tokens t where t.user_id = u.id) as tokens,
    (select count(*)::int from auth.refresh_tokens r where r.user_id = u.id::text) as refresh_tokens,
    (select count(*)::int from auth.flow_state f where f.user_id = u.id) as flows,
    (select to_jsonb(c) from private.recovery_codes c where c.user_id = u.id) as code
  from auth.users u where u.id = any ($1) order by u.id`, [ids]);
/** The refusal, and that it changed nothing for the account and ended the temporary sign-up. */
async function refuses(problem, owner, code, visitor) {
  const earlier = await signIn([owner.id]);
  await fails(problem, finish(visitor, code));
  assert.deepEqual(await signIn([owner.id]), earlier);
  assert.equal(await value('select count(*)::int from auth.users where id = $1', [visitor.id]), 0, 'the temporary sign-up is gone');
}

// Over HTTP ------------------------------------------------------------------------------------

const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const address = () => { const e = `recovery-${randomUUID()}@example.com`; emails.add(e); return e; };
const messages = async (email) =>
  (await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json()).messages;
async function mailedCode(email, after = 0) {
  for (let i = 0; i < 50; i += 1) {
    const list = await messages(email);
    if (list.length > after) return (await (await fetch(`${MAIL}/api/v1/message/${list[0].ID}`)).json()).HTML.match(/>\s*(\d{8})\s*</)[1];
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('No code arrived');
}
async function enter(email, data) {
  const c = client();
  const count = (await messages(email)).length;
  assert.equal((await c.auth.signInWithOtp({ email, options: { data, shouldCreateUser: data !== undefined } })).error, null);
  const { data: { user }, error } = await c.auth.verifyOtp({ email, token: await mailedCode(email, count), type: 'email' });
  assert.equal(error, null);
  return Object.assign(c, { userId: user.id });
}
async function httpAdult(email = address()) {
  const c = await enter(email, { age_band: 'adult' });
  const created = await c.rpc('create_profile', { p_display_name: 'Lena', p_avatar: 'owl', p_birth_month: born(40), p_terms_version: TERMS });
  assert.equal(created.error, null);
  return Object.assign(c, { email });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('with the code and a new mailbox the same account goes on, and the old address opens nothing', async () => {
  const old = await httpAdult();
  const friend = await adult('Friend');
  const connection = await connect({ ...friend }, { id: old.userId, session: await value('select id from auth.sessions where user_id = $1', [old.userId]) });
  const letter = await send(friend, connection);
  const { data: made, error } = await old.rpc('create_recovery_code');
  assert.equal(error, null);
  assert.match(made.code, /^[2-9A-HJKMNP-TV-Z]{24}$/);
  await later(old.userId);
  assert.equal((await old.rpc('create_recovery_code')).error, null); // a second one waits
  const { data: { session } } = await old.auth.getSession();
  // The owner of the old mailbox has a change of address and a sign-in code waiting.
  await wait(1100);
  assert.equal((await old.auth.updateUser({ email: address() })).error, null);
  await wait(1100);
  const oldMails = (await messages(old.email)).length;
  assert.equal((await client().auth.signInWithOtp({ email: old.email, options: { shouldCreateUser: false } })).error, null);
  const oldCode = await mailedCode(old.email, oldMails);
  // And a sign-in of the kind websites use, half done.
  await sql(`insert into auth.flow_state (id, user_id, auth_code, provider_type, authentication_method)
    values (gen_random_uuid(), $1, gen_random_uuid(), 'email', 'otp')`, [old.userId]);

  const next = address();
  const visitor = await enter(next, { recovery_code: made.code.toLowerCase().replace(/(.{4})/g, '$1-') });
  assert.notEqual(visitor.userId, old.userId);
  assert.deepEqual((await visitor.rpc('finish_recovery', { p_code: made.code })).data, { ok: true });

  const [now] = await signIn([old.userId]);
  assert.deepEqual({ ...now, email_confirmed_at: null, code: { ...now.code, moved_at: null } }, {
    id: old.userId, email: next, email_change: '', recovery_token: '', recovery_sent_at: null, email_change_token_new: '', email_change_token_current: '',
    email_confirmed_at: null, identities: [next], sessions: 0, tokens: 0, refresh_tokens: 0, flows: 0, 
    code: { user_id: old.userId, working_hash: null, working_made_on: null, waiting_hash: null, waiting_id: null, waiting_made_on: null, works_from: null, moved_at: null } });
  assert.equal(await value('select count(*)::int from auth.users where id = $1 or email = $2', [visitor.userId, old.email]), 0);
  assert.equal(await value('select count(*)::int from auth.identities where email = $1', [old.email]), 0);

  // Every old way in: our functions, the auth service with the old token, a refresh, the waiting code, a new code.
  assert.equal((await old.rpc('my_status')).error.message, 'not_signed_in');
  assert.ok((await client().auth.getUser(session.access_token)).error);
  assert.equal((await client().auth.refreshSession({ refresh_token: session.refresh_token })).error.status, 400);
  assert.ok((await client().auth.verifyOtp({ email: old.email, token: oldCode, type: 'email' })).error);
  await wait(2100);
  assert.ok((await client().auth.signInWithOtp({ email: old.email, options: { shouldCreateUser: false } })).error);

  const back = await enter(next);
  assert.equal(back.userId, old.userId);
  const snapshot = (await back.rpc('sync_account')).data;
  assert.deepEqual([snapshot.profile.id, snapshot.connections[0].id], [old.userId, connection]);
  assert.equal((await back.rpc('sync_letters')).data.letters[0].id, letter.id);
  assert.equal((await back.rpc('sync_account')).data.recovery_waiting, null);
  assert.deepEqual((await back.rpc('recovery_code_status')).data, NONE);
  // The used code lets nobody in any more.
  assert.equal((await client().auth.signInWithOtp({ email: address(), options: { data: { recovery_code: made.code } } })).error.status, 403);
});

test('a wrong code creates nothing and mails nobody; an address with an account gets its usual code whatever the recovery code', async () => {
  const known = await httpAdult();
  const { code } = (await known.rpc('create_recovery_code')).data;
  await later(known.userId);
  const seen = new Set();
  for (const recovery_code of [WRONG, '', null, 7, { a: 1 }, code.slice(1), `${code}2`]) {
    const email = address();
    // An age band next to it does not help.
    const { error } = await client().auth.signInWithOtp({ email, options: { data: { recovery_code, age_band: 'adult' } } });
    seen.add(`${error.status} ${error.message}`);
    assert.equal(await value('select count(*)::int from auth.users where email = $1', [email]), 0);
    assert.equal((await messages(email)).length, 0);
  }
  assert.deepEqual([...seen], ['403 This account cannot be created.']);

  const other = await httpAdult();
  for (const recovery_code of [code, WRONG]) {
    await wait(1100);
    const c = await enter(other.email, { recovery_code });
    // Whoever has an account hears the same about both codes.
    assert.equal((await c.rpc('finish_recovery', { p_code: recovery_code })).error.message, 'profile_exists');
    assert.equal(c.userId, other.userId);
  }
  assert.notEqual((await known.rpc('recovery_code_status')).data.working, null);
});

test('the code is stored nowhere but as a hash', async () => {
  const old = await httpAdult();
  const { code } = (await old.rpc('create_recovery_code')).data;
  await later(old.userId);
  const visitor = await enter(address(), { recovery_code: code });
  const holds = async () => {
    const found = [];
    for (const { t } of await sql(`select oid::regclass::text as t from pg_class where relkind = 'r' and relnamespace in ('auth'::regnamespace, 'private'::regnamespace)`)) {
      // Binary columns read as hexadecimal digits.
      if (await value(`select exists (select 1 from ${t} x where position($1 in x::text) > 0 or position($2 in x::text) > 0)`,
        [code, Buffer.from(code).toString('hex')])) found.push(t);
    }
    return found;
  };
  assert.deepEqual(await holds(), []);
  // The search itself finds one that is there.
  await sql(`update private.profiles set display_name = $2 where id = $1`, [old.userId, code]);
  assert.deepEqual(await holds(), ['private.profiles']);
  await visitor.rpc('discard_signup');
});

// Making one -----------------------------------------------------------------------------------

test('making a code needs a fresh sign-in, ten a day', async () => {
  const a = await adult();
  await fails('reauth_required', rpc(a, 'create_recovery_code'));
  await fails('reauth_required', rpc(withCode(a, 11), 'create_recovery_code'));
  assert.deepEqual(await status(a), NONE);
  await newCode(a);
  await sql(`insert into private.rate_events select $1, 'recovery_code', now() from generate_series(1, 9)`, [a.id]);
  await fails('rate_limited', newCode(a));
});

test('a new code works after seven days; until then the one before does, and then no longer', async () => {
  const hook = async (code) => Object.keys(await value('select app.before_user_created($1)', [{ user: { email: 'x@example.com', user_metadata: { recovery_code: code } } }])).length === 0;
  const days = (iso) => Math.round((Date.parse(iso) - Date.now()) / 864e5 * 1000) / 1000;
  const a = await adult();
  const { code: first, ...made } = await rpc(withCode(a), 'create_recovery_code');
  assert.deepEqual(await status(a), { working: null, waiting: made });
  assert.deepEqual([made.made_on, days(made.works_from)], [today(), 7]);
  assert.equal(await hook(first), false);
  await refuses('invalid_code', a, first, await arrival());
  await later(a.id, 6.99);
  assert.equal(await hook(first), false, 'one minute too early');
  await later(a.id, 0.01);
  assert.equal(await hook(first), true);
  assert.deepEqual(await status(a), { working: { made_on: today() }, waiting: null });
  await sql(`update private.recovery_codes set waiting_made_on = '2026-01-02' where user_id = $1`, [a.id]);
  assert.deepEqual((await status(a)).working, { made_on: '2026-01-02' });

  // The second waits, the third takes its place and waits seven days of its own; the first goes on working.
  const second = await newCode(a);
  const { id } = (await status(a)).waiting;
  await later(a.id, 5);
  const third = await newCode(a);
  const at = await status(a);
  assert.deepEqual([at.working, days(at.waiting.works_from)], [{ made_on: '2026-01-02' }, 7]);
  assert.ok(id !== at.waiting.id && id !== made.id, 'each code has an id of its own');
  await later(a.id, 6);
  assert.deepEqual([await hook(first), await hook(second), await hook(third)], [true, false, false]);
  await later(a.id, 1);
  assert.deepEqual([await hook(first), await hook(second), await hook(third)], [false, false, true]);
  await refuses('invalid_code', a, first, await arrival());
  // Using the working one also ends the one that waits.
  const fourth = await newCode(a);
  await finish(await arrival(), third);
  await later(a.id);
  assert.deepEqual([await hook(third), await hook(fourth)], [false, false]);
});

test('an open session removes every code at once, and all phones hear that one waits; nobody else does', async () => {
  const [a, b] = [await adult(), await adult()];
  await connect(a, b);
  const phone = await addSession(a);
  await makeCode(b);
  const seen = await account(b);
  const working = await makeCode(a);
  const begun = (await account(phone)).recovery_waiting;
  assert.ok(Date.parse(begun.works_from) <= Date.now(), 'whoever opens the app only after the seven days still hears of it');
  assert.equal((await status(a)).waiting, null, 'though it waits no longer');
  const waiting = await newCode(a);
  const told = (await account(phone)).recovery_waiting;
  assert.deepEqual(told, (await status(a)).waiting);
  assert.notEqual(told.id, begun.id);
  assert.deepEqual(Object.keys(told).sort(), ['id', 'made_on', 'works_from']);
  assert.deepEqual(await account(b), seen);
  assert.notEqual(seen.recovery_waiting.id, told.id);
  assert.ok(!JSON.stringify(await rpc(withCode(a), 'export_my_data')).includes(told.id));
  const t = await transaction();
  try {
    await t.as(b);
    assert.deepEqual(await t.query('select user_id from private.recovery_codes'), [{ user_id: b.id }]);
    await t.query('savepoint one');
    await assert.rejects(t.query('select waiting_hash from private.recovery_codes'), { code: '42501' });
  } finally { await t.rollback(); }

  assert.deepEqual(await rpc(phone, 'remove_recovery_code'), { ok: true }); // without a fresh code
  assert.deepEqual([await status(a), (await account(a)).recovery_waiting], [NONE, null]);
  for (const code of [working, waiting]) await refuses('invalid_code', a, code, await arrival());
  assert.notEqual((await status(b)).working, null, 'only the own ones');
  const c = await adult();
  assert.deepEqual(await rpc(c, 'remove_recovery_code'), { ok: true }, 'also without any');
});

test('a moved account uses up an invitation for its new address', async () => {
  const a = await adult();
  const visitor = await arrival();
  await sql('select private.invite_address($1)', [visitor.email]);
  const left = () => value('select count(*)::int from private.invited_addresses where email_hash = private.email_hash($1)', [visitor.email]);
  assert.equal(await left(), 1);
  await finish(visitor, await makeCode(a));
  assert.equal(await left(), 0);
});

test('no code for a child, for the store reviewers, or for a suspended person', async () => {
  const guardian = await adult();
  const kid = await child(guardian);
  await fails('not_allowed', makeCode(kid));
  const review = await adult();
  await sql(`update auth.users set raw_app_meta_data = '{"review": true}' where id = $1`, [review.id]);
  await fails('not_allowed', makeCode(review));
  const bad = await adult();
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [bad.id]);
  await fails('suspended', makeCode(bad));
  assert.match(await makeCode(await teen()), /^\w{24}$/);
});

// Refusals -------------------------------------------------------------------------------------

test('a wrong, replaced or used code ends the temporary sign-up; an account that exists is left alone', async () => {
  const a = await adult();
  const code = await makeCode(a);
  for (const wrong of [WRONG, null, '', `${code}X`]) await refuses('invalid_code', a, wrong, await arrival());
  await fails('reauth_required', finish(await signUp('late'), code));
  await fails('reauth_required', finish(withCode(await signUp('late'), 11), code));
  const other = await adult();
  await fails('profile_exists', finish(withCode(other), code));
  await fails('profile_exists', finish(withCode(a), code));
  assert.equal((await rpc(other, 'my_status')).state, 'active');

  const visitor = await arrival();
  await finish(visitor, ` ${code.slice(0, 8)}-${code.slice(8).toLowerCase()} `);
  assert.equal(await value('select email from auth.users where id = $1', [a.id]), visitor.email);
  await refuses('invalid_code', a, code, await arrival());
});

test('recovery lifts nothing: suspended, child and reviewers’ accounts stay as they are', async () => {
  const bad = await adult();
  const badCode = await makeCode(bad);
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [bad.id]);
  await refuses('suspended', bad, badCode, await arrival());
  assert.equal(await value('select status from private.profiles where id = $1', [bad.id]), 'suspended');

  // Lowered by the store after the code was made.
  const young = await adult();
  const youngCode = await makeCode(young);
  await rpc(young, 'apply_age_signal', { p_max_age: 12 });
  await refuses('not_allowed', young, youngCode, await arrival());
  assert.equal((await rpc(young, 'my_status')).state, 'consent_required');

  const review = await adult();
  const reviewCode = await makeCode(review);
  await sql(`update auth.users set raw_app_meta_data = '{"review": true}' where id = $1`, [review.id]);
  await refuses('not_allowed', review, reviewCode, await arrival());
});

test('not to an address that is refused, age-locked, or enrolled by a guardian', async () => {
  const a = await adult();
  const code = await makeCode(a);
  const refused = await arrival();
  await sql('insert into private.refused_addresses (email_hash) values (private.email_hash($1))', [refused.email]);
  await refuses('not_allowed', a, code, refused);
  const locked = await arrival();
  await sql(`insert into private.age_locked_addresses (email_hash, max_band) values (private.email_hash($1), 'teen')`, [locked.email]);
  await refuses('not_allowed', a, code, locked);
  const enrolled = await arrival();
  const guardian = await adult();
  await rpc(guardian, 'child_enroll', { p_consent_id: await grantedConsent(guardian), p_email: enrolled.email, p_display_name: 'Kid' });
  await refuses('not_allowed', a, code, enrolled);
  await finish(await arrival(), code); // the code itself was fine all the time
});

test('a teen whom the store lowered stays locked, under both addresses', async () => {
  const t = await adult();
  const code = await makeCode(t);
  await rpc(t, 'apply_age_signal', { p_max_age: 17 });
  const visitor = await arrival();
  await finish(visitor, code);
  assert.equal(await value('select age_band from private.profiles where id = $1', [t.id]), 'teen');
  assert.equal(await value('select max_band from private.age_locked_addresses where email_hash = private.email_hash($1)', [t.email]), 'teen');
});

// The door -------------------------------------------------------------------------------------

test('on a server for invited people only a right code lets a new address in, ten a day, and it gets no account of its own', async () => {
  const a = await adult();
  const code = await makeCode(a);
  const guest = withCode(await signUp('guest'));
  const t = await transaction();
  try {
    await t.query(`update private.settings set registration = 'invited', adults_only = true`);
    const hook = async (metadata) =>
      (await t.query('select app.before_user_created($1) as r', [{ user: { email: 'nobody-invited@example.com', user_metadata: metadata } }]))[0].r;
    // Only rows this transaction wrote: the other test files write to the same table at the same time, and theirs show up once committed.
    const traces = async () => (await t.query(`select count(*)::int as n from private.rate_events where pg_xact_status(xmin::text::xid8) = 'in progress'`))[0].n;
    for (const metadata of [{ recovery_code: WRONG }, { recovery_code: WRONG, age_band: 'adult' }, { recovery_code: null }, { age_band: 'adult' }, undefined]) {
      assert.deepEqual(await hook(metadata), REFUSED);
    }
    assert.equal(await traces(), 0, 'wrong codes leave no trace and count against nobody');
    for (let i = 0; i < 10; i += 1) assert.deepEqual(await hook({ recovery_code: code }), {});
    assert.equal(await traces(), 10, 'right ones do');
    assert.deepEqual(await hook({ recovery_code: code }), REFUSED);
    await t.query(`update private.rate_events set at = at - interval '1 day' where user_id = $1`, [a.id]);
    assert.deepEqual(await hook({ recovery_code: code }), {}, 'and again the next day');

    await t.as(guest);
    await t.query('savepoint one');
    await fails('not_allowed', t.rpc('create_profile', { p_display_name: 'Guest', p_avatar: 'fox', p_birth_month: born(30), p_terms_version: TERMS }));
    await t.query('rollback to savepoint one');
    assert.deepEqual(await t.rpc('finish_recovery', { p_code: code }), { ok: true });
  } finally { await t.rollback(); }
});

test('an unfinished recovery is gone after a day, and deleting the account takes the code along', async () => {
  const a = await adult();
  const code = await makeCode(a);
  const visitor = await arrival();
  await sql(`update auth.users set created_at = now() - interval '25 hours', last_sign_in_at = now() - interval '25 hours' where id = $1`, [visitor.id]);
  await purge();
  assert.equal(await value('select count(*)::int from auth.users where id = $1', [visitor.id]), 0);
  await rpc(withCode(a), 'delete_my_account');
  assert.equal(await value('select count(*)::int from private.recovery_codes where user_id = $1', [a.id]), 0);
  await fails('invalid_code', finish(await arrival(), code));
});

// All or nothing -------------------------------------------------------------------------------

test('a fault at any step leaves everything as it was, and the code still works', async () => {
  const a = await adult();
  const code = await makeCode(a);
  const visitor = await arrival();
  await sql(`insert into auth.identities (provider_id, user_id, identity_data, provider) values ($1, $2::uuid, jsonb_build_object('sub', $1::text, 'email', $3::text), 'email')`,
    [a.id, a.id, a.email]);
  const earlier = await signIn([a.id, visitor.id]);
  const steps = [['delete', 'auth.users'], ['update', 'auth.users'], ['update', 'auth.identities'], ['delete', 'auth.one_time_tokens'], ['delete', 'auth.flow_state'],
    ['delete', 'auth.sessions'], ['delete', 'auth.refresh_tokens'], ['delete', 'private.invited_addresses'], ['update', 'private.recovery_codes']];
  const body = await value(`select pg_get_functiondef('public.finish_recovery(text)'::regprocedure)`);
  for (const [verb, table] of steps) {
    const statement = verb === 'delete' ? `delete from ${table}` : `update ${table} set`;
    assert.equal(body.split(statement).length, 2, `${statement} is one step`);
    const t = await transaction();
    try {
      // The same function, with a fault right after this statement.
      const at = body.indexOf(';', body.indexOf(statement)) + 1;
      await t.query(`${body.slice(0, at)} raise exception 'fault'; ${body.slice(at)}`);
      await t.query('savepoint one');
      await t.as(visitor);
      await assert.rejects(t.rpc('finish_recovery', { p_code: code }), /fault/, statement);
      await t.query('rollback to savepoint one');
      await t.admin();
      assert.deepEqual((await t.query('select id, email from auth.users where id = any ($1) order by id', [[a.id, visitor.id]])),
        earlier.map(({ id, email }) => ({ id, email })));
    } finally { await t.rollback(); }
  }
  assert.deepEqual(await signIn([a.id, visitor.id]), earlier);
  await finish(visitor, code);
  assert.deepEqual((await signIn([a.id, visitor.id])).map((u) => [u.id, u.email, u.identities, u.sessions]), [[a.id, visitor.email, [visitor.email], 0]]);
});

test('two attempts at once: with two new addresses one wins, with the same one it happens once', async () => {
  const a = await adult();
  let code = await makeCode(a);
  const [one, two] = [await arrival(), await arrival()];
  const go = (t) => t.rpc('finish_recovery', { p_code: code });
  const r = await race(one, go, two, go);
  assert.deepEqual([r.first, r.error?.message], [{ ok: true }, 'invalid_code']);
  assert.equal(await value('select email from auth.users where id = $1', [a.id]), one.email);

  const back = await addSession(a);
  code = await makeCode(back);
  const three = await arrival();
  const s = await race(three, go, withCode(await addSession(three)), go);
  assert.deepEqual([s.first, s.error?.message], [{ ok: true }, 'not_signed_in']);
  assert.equal(await value('select email from auth.users where id = $1', [a.id]), three.email);
});

test('whatever is decided while a recovery waits counts', async () => {
  const run = async (prepare, problem) => {
    const a = await adult();
    const code = await makeCode(a);
    const visitor = await arrival();
    const t = await transaction();
    const v = await transaction();
    try {
      await prepare(t, a, visitor);
      await v.as(visitor);
      const result = v.rpc('finish_recovery', { p_code: code }).then(() => 'moved', (e) => e.message);
      await untilBlocked(v.client);
      await t.commit();
      assert.equal(await result, problem);
    } finally { await t.rollback(); await v.rollback(); }
  };
  await run(async (t, a) => {
    await t.query('select private.lock_with_related(array[$1::uuid])', [a.id]);
    await t.query(`update private.profiles set status = 'suspended' where id = $1`, [a.id]);
  }, 'suspended');
  await run(async (t, a) => { await t.as(a); await t.rpc('remove_recovery_code'); }, 'invalid_code');
  await run(async (t, a) => { await t.as(withCode(a)); await t.rpc('create_recovery_code'); }, 'moved'); // that one would only wait
  await run(async (t, a) => { await t.as(withCode(a)); await t.rpc('delete_my_account'); }, 'invalid_code');
  await run(async (t, a, visitor) => {
    await t.as(visitor);
    await t.rpc('create_profile', { p_display_name: 'New', p_avatar: 'fox', p_birth_month: born(30), p_terms_version: TERMS });
  }, 'profile_exists');
  await run((t, a, visitor) => t.query(`update auth.users set email = 'other-' || email where id = $1`, [visitor.id]), 'not_allowed');
  await run((t, a, visitor) => t.query('update auth.users set email_confirmed_at = null where id = $1', [visitor.id]), 'not_allowed');
});

test('an old session cannot make a new code while the recovery ends it', async () => {
  const a = await adult();
  const code = await makeCode(a);
  const r = await race(await arrival(), (t) => t.rpc('finish_recovery', { p_code: code }), withCode(a), (t) => t.rpc('create_recovery_code'));
  assert.deepEqual([r.first, r.error?.message], [{ ok: true }, 'not_signed_in']);
  assert.deepEqual(await status(await addSession(a)), NONE);
});

test('nobody makes a code while being suspended', async () => {
  const a = await adult();
  const suspend = async (t) => { await t.admin(); await t.query(`update private.profiles set status = 'suspended' where id = $1`, [a.id]); };
  const r = await race(a, suspend, withCode(a), (t) => t.rpc('create_recovery_code'));
  assert.equal(r.error?.message, 'suspended');
});

test('what the auth service began before the move it cannot finish; two seconds later it works as usual', async () => {
  const a = await adult();
  const code = await makeCode(a);
  const own = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:55322/postgres');
  own.username = 'supabase_auth_admin';
  const service = new pg.Client(own.toString());
  await service.connect();
  const signsIn = () => service.query('update auth.users set last_sign_in_at = now() where id = $1', [a.id]);
  try {
    await service.query('begin');
    await service.query('select email from auth.users where id = $1', [a.id]);
    await finish(await arrival(), code);
    await wait(2100); // for as long as its transaction lasts
    await assert.rejects(signsIn(), /has just moved/);
    await service.query('rollback');
    await signsIn();
    // Held back for longer than that before its transaction began: it still thinks of the old address, and writes in the order it always does.
    const token = (type, about) => service.query(`insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
      values (gen_random_uuid(), $1, $2, $3, $4)`, [a.id, type, randomUUID(), about]);
    const late = async (...steps) => {
      await service.query('begin');
      try { for (const step of steps) await step(); await service.query('commit'); } catch (e) { await service.query('rollback'); return e.message; }
      return 'done';
    };
    const { email: now } = (await signIn([a.id]))[0];
    const code8 = () => service.query('update auth.users set recovery_token = $2, recovery_sent_at = now() where id = $1', [a.id, randomUUID()]);
    const change = (to) => service.query(`update auth.users set email_change = $2, email_change_sent_at = now() where id = $1`, [a.id, to]);
    const before = await signIn([a.id]);
    const other = `third-${randomUUID()}@example.com`;
    assert.match(await late(code8, () => token('recovery_token', a.email)), /earlier address/);
    assert.match(await late(() => change(other), () => token('email_change_token_current', a.email), () => token('email_change_token_new', other)), /earlier address/);
    assert.deepEqual(await signIn([a.id]), before, 'nothing of it stays');
    // The same for the address the account has.
    assert.equal(await late(code8, () => token('recovery_token', now.toUpperCase())), 'done');
    assert.equal(await late(() => change(other), () => token('email_change_token_current', now), () => token('email_change_token_new', other)), 'done');
  } finally { await service.end(); }
  const other = await adult();
  assert.equal((await account(other)).profile.id, other.id);
});

test('the codes the auth service stores name the address they are for', async () => {
  // Real requests: the trigger on its codes relies on this, and an update of Auth might change it.
  const a = await httpAdult();
  await wait(1100);
  const next = address();
  assert.equal((await a.auth.updateUser({ email: next })).error, null);
  const kept = await sql(`select token_type::text as type, relates_to as about from auth.one_time_tokens where user_id = $1 order by 1`, [a.userId]);
  assert.deepEqual(kept, [{ type: 'email_change_token_current', about: a.email }, { type: 'email_change_token_new', about: next }]);
  await wait(1100);
  assert.equal((await client().auth.signInWithOtp({ email: a.email, options: { shouldCreateUser: false } })).error, null);
  assert.equal(await value(`select relates_to from auth.one_time_tokens where user_id = $1 and token_type = 'recovery_token'`, [a.userId]), a.email);
});

test('the owner of the old mailbox enters a code, or renews a session, while the account moves: neither gets in', async () => {
  const old = await httpAdult();
  const { code } = (await old.rpc('create_recovery_code')).data;
  await later(old.userId);
  await wait(1100);
  const count = (await messages(old.email)).length;
  assert.equal((await client().auth.signInWithOtp({ email: old.email, options: { shouldCreateUser: false } })).error, null);
  const token = await mailedCode(old.email, count);
  const { data: { session } } = await old.auth.getSession();
  const t = await transaction();
  try {
    await t.as(await arrival());
    await t.rpc('finish_recovery', { p_code: code });
    // The auth service still reads the account as it was, and then has to wait.
    const attempts = [client().auth.verifyOtp({ email: old.email, token, type: 'email' }),
      client().auth.refreshSession({ refresh_token: session.refresh_token })];
    const waiting = () => value(`select count(*)::int from pg_stat_activity where usename = 'supabase_auth_admin' and wait_event_type = 'Lock'`);
    for (let i = 0; i < 100 && await waiting() < 1; i += 1) await wait(20);
    assert.ok(await waiting() >= 1, 'really a race');
    await wait(200);
    await t.commit();
    for (const { data, error } of await Promise.all(attempts)) assert.deepEqual([data.session, Boolean(error)], [null, true]);
  } finally { await t.rollback(); }
  assert.deepEqual((await signIn([old.userId])).map((u) => [u.sessions, u.refresh_tokens]), [[0, 0]]);
});

test('letters, both ways, are there afterwards, and the friend sees no change', async () => {
  const [a, b] = [await adult('Aa'), await adult('Bb')];
  const ab = await connect(a, b);
  await send(a, ab);
  await send(b, ab);
  const [mine, theirs, friend] = [await sync(a), await sync(b), await account(b)];
  await finish(await arrival(), await makeCode(a));
  assert.deepEqual(await sync(await addSession(a)), mine);
  assert.deepEqual([await sync(b), await account(b)], [theirs, friend]);
});
