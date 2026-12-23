// Regression tests for the findings in docs/SECURITY.md. Each one is written from the attacker's side.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import {
  account, adult, answer, ask, born, child, connect, createProfile, emails, fails, grantedConsent, letterArgs, purge, question,
  race, rpc, send, setState, signUp, sql, teen, TERMS, transaction, uuid, value, withCode,
} from './helpers.mjs';

const MAIL = process.env.TEST_MAIL_URL ?? 'http://127.0.0.1:55324';
const PASSWORD = 'only-for-this-test-1!';
let url, key;
before(() => {
  url = process.env.SUPABASE_URL; key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    const status = JSON.parse(execSync('supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    url = status.API_URL; key = status.ANON_KEY ?? status.PUBLISHABLE_KEY;
  }
});

const address = () => { const e = `security-${randomUUID()}@example.com`; emails.add(e); return e; };
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function http(method, path, body, token) {
  const r = await fetch(url + path, {
    method, body: JSON.stringify(body),
    headers: { apikey: key, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}
async function mailTo(email, since) {
  for (let i = 0; i < 50; i += 1) {
    const { messages } = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    if (messages.length && Date.parse(messages[0].Created) >= since) {
      return (await (await fetch(`${MAIL}/api/v1/message/${messages[0].ID}`)).json()).HTML;
    }
    await pause(200);
  }
  throw new Error('No mail arrived');
}
const codeIn = (mail) => mail.match(/>\s*(\d{6})\s*</)[1];
/** What the app does: ask for a code, read the mail, enter the code. Returns the access token. */
async function signInWithCode(email) {
  await pause(1100); // one mail per second for each address
  const since = Date.now() - 100;
  assert.equal((await http('POST', '/auth/v1/otp', { email, create_user: true, data: { age_band: 'adult' } })).status, 200);
  const code = codeIn(await mailTo(email, since));
  const { status, body } = await http('POST', '/auth/v1/verify', { type: 'email', email, token: code });
  assert.equal(status, 200);
  return body.access_token;
}
const passwordSignIn = (email) => http('POST', '/auth/v1/token?grant_type=password', { email, password: PASSWORD });
const api = (token, name, args = {}) => http('POST', `/rest/v1/rpc/${name}`, args, token);

test('a password set for an address before its owner joins never opens the account', async () => {
  const email = address();
  await http('POST', '/auth/v1/signup', { email, password: PASSWORD, data: { age_band: 'adult' } });
  await signInWithCode(email);
  const attacker = await passwordSignIn(email);
  const reached = attacker.body?.access_token && (await api(attacker.body.access_token, 'my_status')).status === 200;
  assert.ok(!reached, 'the attacker is signed in to the account of someone else');
});

test('a password set with a stolen session is no way back in after the session was revoked', async () => {
  const email = address();
  const stolen = await signInWithCode(email);
  await http('PUT', '/auth/v1/user', { password: PASSWORD }, stolen);
  const own = await signInWithCode(email);
  await api(own, 'create_profile', { p_display_name: 'Owner', p_avatar: 'owl', p_birth_month: born(40), p_terms_version: TERMS });
  assert.equal((await api(own, 'revoke_other_sessions')).status, 200);
  const back = await passwordSignIn(email);
  const reached = back.body?.access_token && (await api(back.body.access_token, 'sync_account')).status === 200;
  assert.ok(!reached, 'signed in again with the password');
});

test('no way of setting a password works, and codes keep working', async () => {
  const email = address();
  const stored = () => value('select encrypted_password from auth.users where email = $1', [email]);
  const refused = async (how) => {
    assert.equal(await stored(), '', how);
    assert.equal((await passwordSignIn(email)).body.error_code, 'invalid_credentials', how);
  };
  assert.equal((await http('POST', '/auth/v1/signup', { email, password: PASSWORD, data: { age_band: 'adult' } })).status, 200);
  await refused('sign-up');
  let token = await signInWithCode(email);
  assert.equal((await http('PUT', '/auth/v1/user', { password: PASSWORD }, token)).status, 200);
  await refused('a session');

  await pause(1100);
  let since = Date.now() - 100;
  await http('POST', '/auth/v1/recover', { email });
  const recovered = await http('POST', '/auth/v1/verify', { type: 'recovery', email, token: codeIn(await mailTo(email, since)) });
  assert.equal(recovered.status, 200);
  assert.equal((await http('PUT', '/auth/v1/user', { password: PASSWORD }, recovered.body.access_token)).status, 200);
  await refused('a password reset');

  token = await signInWithCode(email);
  await pause(1100);
  since = Date.now() - 100;
  await http('GET', '/auth/v1/reauthenticate', undefined, token);
  const nonce = codeIn(await mailTo(email, since));
  assert.equal((await http('PUT', '/auth/v1/user', { password: PASSWORD, nonce }, token)).status, 200);
  await refused('a fresh code');

  const last = await signInWithCode(email);
  assert.equal((await api(last, 'create_profile', { p_display_name: 'Owner', p_avatar: 'owl', p_birth_month: born(40), p_terms_version: TERMS })).status, 200);
  assert.equal((await api(last, 'export_my_data')).status, 200);
});

test('nobody can make their own account the review account', async () => {
  const email = address();
  const claim = { review: true };
  await http('POST', '/auth/v1/signup', { email, password: PASSWORD, data: { age_band: 'adult', ...claim, app_metadata: claim }, app_metadata: claim, raw_app_meta_data: claim });
  const token = await signInWithCode(email);
  assert.equal((await http('PUT', '/auth/v1/user', { app_metadata: claim }, token)).status, 403);
  await http('PUT', '/auth/v1/user', { password: PASSWORD, data: claim, raw_app_meta_data: claim }, token);
  assert.deepEqual(await sql(`select encrypted_password as password, raw_app_meta_data ? 'review' as review from auth.users where email = $1`, [email]),
    [{ password: '', review: false }]);
  assert.equal((await passwordSignIn(email)).status, 400);
});

test('the review account signs in with its password, which counts as a fresh code, until an administrator ends it', async () => {
  const email = address();
  await api(await signInWithCode(email), 'create_profile', { p_display_name: 'Review', p_avatar: 'owl', p_birth_month: born(40), p_terms_version: TERMS });
  // As described in docs/DATABASE.md.
  await sql(`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"review": true}',
    encrypted_password = extensions.crypt($2, extensions.gen_salt('bf')) where email = $1`, [email, PASSWORD]);
  const { status, body } = await passwordSignIn(email);
  assert.equal(status, 200);
  assert.equal((await api(body.access_token, 'export_my_data')).status, 200);

  const id = body.user.id;
  const session = JSON.parse(Buffer.from(body.access_token.split('.')[1], 'base64url')).session_id;
  const passwordAt = (minutes) => ({ id, session, amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - minutes * 60 }] });
  await rpc(passwordAt(9), 'export_my_data');
  await fails('reauth_required', rpc(passwordAt(11), 'export_my_data'));
  // Only the exact value counts.
  for (const review of ['"true"', '1', 'false', 'null']) {
    await sql(`update auth.users set raw_app_meta_data = raw_app_meta_data || jsonb_build_object('review', $2::jsonb) where id = $1`, [id, review]);
    assert.equal(await value('select encrypted_password from auth.users where id = $1', [id]), '', review);
    await fails('reauth_required', rpc(passwordAt(0), 'export_my_data'));
  }
  assert.equal((await passwordSignIn(email)).status, 400);
});

test('a stolen session cannot move the account to another address', async () => {
  const [email, other] = [address(), address()];
  const token = await signInWithCode(email);
  await pause(1100);
  const since = Date.now() - 100;
  assert.equal((await http('PUT', '/auth/v1/user', { email: other }, token)).status, 200);
  await http('POST', '/auth/v1/verify', { type: 'email_change', email: other, token: codeIn(await mailTo(other, since)) });
  assert.equal(await value('select count(*)::int from auth.users where email = $1', [email]), 1);
  assert.equal(await value('select count(*)::int from auth.users where email = $1', [other]), 0);
});

test('every kind of mail is configured to hold a code and no link', () => {
  const config = readFileSync(new URL('../../supabase/config.toml', import.meta.url), 'utf8');
  for (const kind of ['magic_link', 'confirmation', 'email_change', 'recovery', 'invite', 'reauthentication']) {
    const path = config.match(new RegExp(`\\[auth\\.email\\.template\\.${kind}\\]\\r?\\nsubject = .*\\r?\\ncontent_path = "\\./supabase/(.+)"`))?.[1];
    assert.ok(path, kind);
    const mail = readFileSync(new URL(`../../supabase/${path}`, import.meta.url), 'utf8');
    assert.deepEqual(mail.match(/\{\{.*?\}\}/g), ['{{ .Token }}'], kind);
  }
  assert.match(config, /additional_redirect_urls = \[\]/);
});

test('no mail contains a link that signs in', async () => {
  const email = address();
  await signInWithCode(email);
  await pause(1100);
  const since = Date.now() - 100;
  assert.equal((await http('POST', '/auth/v1/recover', { email })).status, 200);
  assert.doesNotMatch(await mailTo(email, since), /href=|\/verify\?/);
});

test('a deleted account leaves no email address in the auth audit log', async () => {
  const email = address();
  const token = await signInWithCode(email);
  await api(token, 'create_profile', { p_display_name: 'Gone', p_avatar: 'owl', p_birth_month: born(40), p_terms_version: TERMS });
  assert.equal((await api(token, 'delete_my_account')).status, 200);
  assert.equal(await value(`select count(*)::int from auth.audit_log_entries where payload::text like '%' || $1 || '%'`, [email]), 0);
});

test('the auth log is cleared by hand-made deletions too, and after 30 days', async () => {
  const [gone, stays] = [await signUp('gone'), await signUp('stays')];
  const log = (user, days, payload) => value(`insert into auth.audit_log_entries (id, payload, created_at)
    values (gen_random_uuid(), $1, now() - make_interval(days => $2)) returning id`, [payload ?? { actor_id: user.id, actor_username: user.email }, days]);
  const theirs = [await log(gone, 1), await log(gone, 1, { action: 'user_invited', traits: { user_id: gone.id, user_email: gone.email } }),
    await log(gone, 1, { actor_id: uuid(), actor_username: gone.email.toUpperCase() })];
  const [recent, old] = [await log(stays, 29), await log(stays, 31)];
  const left = async (ids) => (await sql('select id from auth.audit_log_entries where id = any($1)', [ids])).map((r) => r.id);
  await sql('delete from auth.users where id = $1', [gone.id]);
  assert.deepEqual(await left([...theirs, recent]), [recent]);
  await purge();
  assert.deepEqual(await left([recent, old]), [recent]);
});

test('a suspended person cannot leave and sign up again with the same address; the refusal is the usual one', async () => {
  const email = address();
  const token = await signInWithCode(email);
  const { body } = await api(token, 'create_profile', { p_display_name: 'Banned', p_avatar: 'owl', p_birth_month: born(40), p_terms_version: TERMS });
  const { id } = body.profile;
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [id]);
  const listed = () => value('select count(*)::int from private.refused_addresses where email_hash = private.email_hash($1)', [email]);
  assert.equal(await listed(), 1);
  // Lifted, and suspended again more than two years before leaving: the period starts anew.
  await sql(`update private.profiles set status = 'active' where id = $1`, [id]);
  assert.equal(await listed(), 0);
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [id]);
  await sql(`update private.refused_addresses set created_at = now() - interval '3 years' where user_id = $1`, [id]);
  await purge();
  assert.equal(await listed(), 0);
  assert.equal((await api(token, 'delete_my_account')).status, 200);
  assert.equal(await listed(), 1);
  assert.equal(await value(`select count(*)::int from private.refused_addresses r where to_jsonb(r)::text ilike '%' || $1 || '%'`, [email]), 0);

  await pause(1100);
  for (const [path, extra] of [['otp', {}], ['signup', { password: PASSWORD }]]) {
    for (const e of [email, email.toUpperCase()]) {
      const r = await http('POST', `/auth/v1/${path}`, { email: e, ...extra, data: { age_band: 'adult' } });
      assert.deepEqual([r.status, r.body.msg ?? r.body.message], [403, 'This account cannot be created.']);
    }
  }
  assert.equal(await value('select count(*)::int from auth.users where lower(email) = $1', [email]), 0);
  await sql(`update private.refused_addresses set created_at = now() - interval '2 years 1 day' where email_hash = private.email_hash($1)`, [email]);
  await purge();
  await signInWithCode(email);
});

test('a letter with a character that cannot be stored is refused whole and not repeated in the reply', async () => {
  const email = address();
  const token = await signInWithCode(email);
  await api(token, 'create_profile', { p_display_name: 'Owner', p_avatar: 'owl', p_birth_month: born(40), p_terms_version: TERMS });
  for (const bad of ['secret words \u0000', 'secret words \ud83d']) {
    const r = await api(token, 'update_profile', { p_display_name: bad, p_avatar: 'owl' });
    assert.equal(r.status, 400);
    assert.ok(!JSON.stringify(r.body).includes('secret words'));
  }
  assert.equal((await api(token, 'sync_account')).body.profile.display_name, 'Owner');
});

test('a stranger who enrols the address of a locked account does not become its guardian unasked', async () => {
  const victim = await adult('Victim');
  await send(victim, await connect(victim, await adult('Friend')), { p_body: 'private words' });
  await rpc(victim, 'apply_age_signal', { p_max_age: 12 });
  const stranger = await adult('Stranger');
  await rpc(stranger, 'child_enroll', { p_consent_id: await grantedConsent(stranger), p_email: victim.email, p_display_name: 'x' });
  await rpc(victim, 'my_status'); // opening the app is not an agreement
  await fails('not_found', rpc(withCode(stranger), 'child_export', { p_child_id: victim.id }));
  await fails('not_found', rpc(withCode(stranger), 'child_delete', { p_child_id: victim.id }));
});

const enroll = async (guardian, email, name = 'Kid') => (await rpc(guardian, 'child_enroll',
  { p_consent_id: await grantedConsent(guardian), p_email: email, p_display_name: name })).enrollment_id;
const offers = async (who) => (await rpc(who, 'my_status')).enrollments.map((e) => [e.enrollment_id, e.guardian_name, e.display_name]);
const accept = (who, id) => rpc(who, 'accept_guardian', { p_enrollment_id: id });

test('a new child sees every guardian who enrolled the address and joins the one it names, not the first', async () => {
  const [stranger, parent] = [await adult('Stranger'), await adult('Parent')];
  const kid = await signUp('kid');
  const first = await enroll(stranger, kid.email, 'Hey you');
  const second = await enroll(parent, kid.email, 'Kit');
  assert.deepEqual(await offers(kid), [[first, 'Stranger', 'Hey you'], [second, 'Parent', 'Kit']]);
  for (const id of [null, uuid(), await enroll(parent, `${uuid()}@example.com`)]) {
    await fails('guardian_required', createProfile(kid, 'Kit', born(12), id));
  }
  assert.equal((await createProfile(kid, 'Kit', born(12), second)).guardian.display_name, 'Parent');
  assert.deepEqual((await account(stranger)).children.map((c) => [c.child_id, c.status]), [[null, 'invited']]);
  // Once there is a guardian, others are neither shown nor accepted.
  assert.deepEqual(await offers(kid), []);
  await fails('not_allowed', accept(kid, first));
  assert.equal((await account(kid)).guardian.display_name, 'Parent');
});

test('a locked account agrees to one guardian; an earlier one who withdrew makes room', async () => {
  const [one, two] = [await adult('One'), await adult('Two')];
  const kid = await child(one);
  const offer = await enroll(two, kid.email);
  await rpc(one, 'child_revoke_consent', { p_child_id: kid.id });
  assert.deepEqual(await offers(kid), [[offer, 'Two', 'Kid']]);
  const other = await enroll(two, `${uuid()}@example.com`);
  for (const id of [null, uuid(), kid.enrollment, other]) await fails('not_found', accept(kid, id));
  assert.equal((await rpc(kid, 'my_status')).state, 'consent_required');

  assert.deepEqual(await accept(kid, offer), { ok: true });
  assert.equal((await account(kid)).guardian.display_name, 'Two');
  assert.equal(await value('select consent_lost_at from private.profiles where id = $1', [kid.id]), null);
  assert.deepEqual((await account(one)).children, []);
  await fails('not_found', rpc(withCode(one), 'child_export', { p_child_id: kid.id }));
  await rpc(withCode(two), 'child_export', { p_child_id: kid.id });
  await fails('not_allowed', accept(two, offer));
  await enroll(one, kid.email); // may offer again, which changes nothing by itself
  assert.equal((await account(kid)).guardian.display_name, 'Two');
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [kid.id]);
  await fails('suspended', accept(kid, offer));
  assert.deepEqual(await offers(kid), []);
});

test('consent withdrawn, or an enrolment removed, while the child agrees leaves no guardian', async () => {
  const [one, two] = [await adult('One'), await adult('Two')];
  const kid = await child(one);
  await rpc(one, 'child_revoke_consent', { p_child_id: kid.id });
  const offer = await enroll(two, kid.email);
  const agree = (t) => t.rpc('accept_guardian', { p_enrollment_id: offer });
  const r = await race(two, (t) => t.rpc('child_revoke_consent', { p_child_id: offer }), kid, agree);
  assert.equal(r.error?.message, 'not_found');
  assert.equal((await rpc(kid, 'my_status')).state, 'consent_required');

  // Purge removes old enrolments without locking the guardian.
  const joining = await signUp('joining');
  const id = await enroll(two, joining.email);
  const t = await transaction();
  try {
    await t.query('delete from private.enrollments where id = $1', [id]);
    const creating = createProfile(joining, 'Joining', born(12), id);
    const outcome = fails('guardian_required', creating);
    await pause(400);
    await t.commit();
    await outcome;
  } finally { await t.rollback(); }
  assert.equal(await value('select count(*)::int from private.profiles where id = $1', [joining.id]), 0);
});

test('someone who was blocked cannot go on writing through the display name', async () => {
  const [ann, bob] = [await adult('Ann'), await adult('Bob')];
  const connection = await connect(ann, bob);
  await send(bob, connection);
  await send(ann, connection);
  await rpc(ann, 'block_user', { p_user_id: bob.id });
  await rpc(bob, 'update_profile', { p_display_name: 'You cannot get rid of me', p_avatar: 'owl' });
  assert.ok(!JSON.stringify(await account(ann)).includes('You cannot get rid of me'));
  // And they do not see what the other person does later.
  await rpc(ann, 'update_profile', { p_display_name: 'Ann with a new name', p_avatar: 'cat' });
  assert.ok(!JSON.stringify(await account(bob)).includes('Ann with a new name'));
});

const rename = (who, name, avatar = 'cloud') => rpc(who, 'update_profile', { p_display_name: name, p_avatar: avatar });

test('names and pictures stay as they were for both, however the connection ended, until they reconnect', async () => {
  const shown = async (who) => (await account(who)).connections.map((c) => [c.display_name, c.avatar, c.active]);
  const guardian = await adult('Guardian');
  const ends = {
    removed: (kid, friend, id) => rpc(friend, 'remove_connection', { p_id: id }),
    'removed by the guardian': (kid, friend, id) => rpc(guardian, 'child_remove_connection', { p_child_id: kid.id, p_connection_id: id }),
    blocked: (kid, friend) => rpc(kid, 'block_user', { p_user_id: friend.id }),
    'without consent': async (kid) => {
      await rpc(guardian, 'child_revoke_consent', { p_child_id: kid.id });
      await enroll(guardian, kid.email);
    },
  };
  for (const [how, end] of Object.entries(ends)) {
    const [kid, friend] = [await child(guardian, 'Kit'), await adult('Finn')];
    const id = await connect(kid, friend, guardian);
    await send(kid, id);
    await send(friend, id);
    await rename(friend, 'Finn before', 'bear');
    assert.deepEqual(await shown(kid), [['Finn before', 'bear', true]]);
    await end(kid, friend, id);
    await rename(friend, 'Finn after');
    await rename(kid, 'Kit after');
    assert.deepEqual([await shown(kid), await shown(friend)], [[['Finn before', 'bear', false]], [['Kit', 'fox', false]]], how);
    if (how !== 'removed') continue;
    await connect(kid, friend, guardian);
    assert.deepEqual([await shown(kid), await shown(friend)], [[['Finn after', 'cloud', true]], [['Kit after', 'cloud', true]]], how);
  }
});

test('the list of blocked people keeps the name the person was known by', async () => {
  const blocked = async (who) => (await account(who)).blocked.map((b) => [b.display_name, b.avatar]);
  const [ann, bob, cyd] = [await adult('Ann'), await adult('Bob'), await adult('Cyd')];
  await send(ann, await connect(ann, bob));
  await rpc(ann, 'remove_connection', { p_id: (await account(ann)).connections[0].id });
  await rename(bob, 'Bob writes again');
  await rpc(ann, 'block_user', { p_user_id: bob.id });
  assert.deepEqual(await blocked(ann), [['Bob', 'fox']]);
  await rename(bob, 'Bob writes once more');
  assert.deepEqual(await blocked(ann), [['Bob', 'fox']]);

  const request = await ask(cyd, ann);
  await rpc(ann, 'block_user', { p_user_id: request });
  await rename(cyd, 'Cyd writes');
  assert.deepEqual(await blocked(ann), [['Bob', 'fox'], ['Cyd', 'fox']]);
});

test('nothing reaches a suspended person, also not when the suspension comes in between', async () => {
  const [ann, bob] = [await adult('Ann'), await adult('Bob')];
  const id = await connect(ann, bob);
  const asked = await question(bob, id);
  const { id: report } = await rpc(ann, 'report', { p_user_id: bob.id, p_letter_id: null, p_reason: 'spam', p_details: '' });
  const r = await race('service_role', (t) => t.rpc('mod_act', { p_report_id: report, p_moderator: 'maya', p_action: 'suspend', p_note: null }),
    ann, (t) => t.rpc('send_letter', letterArgs(id)));
  assert.equal(r.error?.message, 'not_connected');
  await fails('not_connected', send(ann, id));
  await fails('not_connected', answer(ann, asked.id));
  assert.equal((await account(ann)).connections[0].active, true, 'and the app shows no reason');
  await sql(`update private.profiles set status = 'active' where id = $1`, [bob.id]);
  await send(ann, id);
  await answer(ann, asked.id);
});

test('ten consents a day', async () => {
  const guardian = await adult('Guardian');
  const start = () => rpc(guardian, 'consent_start', { p_notice_version: '1' });
  for (let i = 0; i < 10; i += 1) await start();
  await fails('rate_limited', start());
});

test('exports hold the address, the sessions and the appeals, of oneself and of one’s child', async () => {
  const [user, other, guardian] = [await adult('User'), await adult('Other'), await adult('Guardian')];
  const kid = await child(guardian);
  for (const who of [user, other, kid]) {
    await sql(`update auth.sessions set ip = '192.0.2.7', user_agent = $2 where user_id = $1`, [who.id, `phone of ${who.id}`]);
    await sql(`update private.profiles set status = 'suspended' where id = $1`, [who.id]);
    await rpc(who, 'submit_appeal', { p_text: `words of ${who.id}` });
  }
  for (const [who, data] of [[user, await rpc(withCode(user), 'export_my_data')],
    [kid, await rpc(withCode(guardian), 'child_export', { p_child_id: kid.id })]]) {
    assert.equal(data.email, who.email);
    assert.deepEqual(data.sessions.map((s) => [s.user_agent, s.ip, typeof s.created_at, typeof s.last_used_at]), [[`phone of ${who.id}`, '192.0.2.7', 'string', 'string']]);
    assert.deepEqual(data.appeals.map((a) => [a.kind, a.text, a.status, a.decided_at]), [['suspension', `words of ${who.id}`, 'open', null]]);
    assert.ok(!JSON.stringify(data).includes(other.id));
  }
});

test('the seed refuses a database with accounts of real people, and changes nothing there', async () => {
  const seed = readFileSync(new URL('../../supabase/seed.sql', import.meta.url), 'utf8');
  const guard = seed.slice(seed.indexOf('do $$'), seed.indexOf('end $$;') + 7);
  assert.ok(seed.indexOf(guard) < seed.indexOf('update private.settings') && !/^(update|insert|create|delete)/m.test(seed.slice(0, seed.indexOf(guard))));
  for (const email of ['someone@example.org', 'someone@notexample.com', 'x@example.com.example.org', null]) {
    const t = await transaction();
    try {
      await t.query('insert into auth.users (id, email) values (gen_random_uuid(), $1)', [email]);
      await assert.rejects(t.query(guard), /Refusing to seed/, String(email));
    } finally { await t.rollback(); }
  }
});

test('after a connection ended, purge does not show whether the other person kept the letters', async () => {
  const seen = [];
  for (const kept of [true, false]) {
    const [ann, bob] = [await adult('Ann'), await adult('Bob')];
    const connection = await connect(ann, bob);
    const letter = await send(ann, connection);
    await rpc(ann, 'remove_connection', { p_id: connection });
    await setState(ann, letter.id, { deleted: true });
    if (!kept) await setState(bob, letter.id, { deleted: true });
    await sql(`update private.connections set ended_at = now() - interval '31 days' where id = $1`, [connection]);
    await purge();
    const answers = [];
    for (const [name, args] of [
      ['set_connection_prefs', { p_id: connection, p_patch: {} }], ['remove_connection', { p_id: connection }],
      ['block_user', { p_user_id: bob.id }],
    ]) answers.push(await rpc(ann, name, args).then(() => 'ok', (e) => e.message));
    seen.push(answers);
  }
  assert.deepEqual(seen[0], seen[1]);
});

test('an ended connection of which one has no letters left is unknown at once, not only after purge', async () => {
  const guardian = await adult('Guardian');
  const [kid, friend] = [await child(guardian), await adult('Friend')];
  const id = await connect(kid, friend, guardian);
  const letter = await send(friend, id);
  await rpc(friend, 'remove_connection', { p_id: id });
  await rpc(friend, 'set_connection_prefs', { p_id: id, p_patch: { nickname: 'Still here' } });
  await setState(friend, letter.id, { deleted: true });
  await fails('not_found', rpc(friend, 'set_connection_prefs', { p_id: id, p_patch: {} }));
  await fails('not_found', rpc(friend, 'remove_connection', { p_id: id }));
  await fails('not_found', rpc(friend, 'block_user', { p_user_id: kid.id }));
  await fails('not_found', rpc(friend, 'report', { p_user_id: kid.id, p_letter_id: null, p_reason: 'spam', p_details: '' }));
  // A guardian never sees ended connections, so the child's letters do not show there either.
  await fails('not_found', rpc(guardian, 'child_remove_connection', { p_child_id: kid.id, p_connection_id: id }));
  await rpc(kid, 'block_user', { p_user_id: friend.id });
});

test('an open appeal does not outlive the account and the retention period', async () => {
  const user = await adult('Appealer');
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [user.id]);
  const { id } = await rpc(user, 'submit_appeal', { p_text: 'words that must not be kept forever' });
  await rpc(withCode(user), 'delete_my_account');
  await sql(`update private.appeals set created_at = now() - interval '3 years' where id = $1`, [id]);
  await purge();
  // Removes it as well, so that a failure leaves nothing behind.
  const left = await sql('delete from private.appeals where id = $1 returning id', [id]);
  assert.equal(left.length, 0);
});

test('an address a guardian enrolled cannot join as an adult', async () => {
  const guardian = await adult('Guardian');
  const kid = await signUp('kid');
  await rpc(guardian, 'child_enroll', { p_consent_id: await grantedConsent(guardian), p_email: kid.email, p_display_name: 'Kid' });
  await fails('guardian_required', createProfile(kid, 'Kid', born(30)));
  await fails('guardian_required', createProfile(kid, 'Kid', born(15)));
  // An enrolment without valid consent holds nobody up.
  await sql(`update private.consents set status = 'revoked' where guardian_id = $1`, [guardian.id]);
  await createProfile(kid, 'Kid', born(30));
});

test('a teen who uses a code is told when it belongs to an adult, and can cancel', async () => {
  const [young, grownUp] = [await teen(), await adult('Grown Up')];
  const { code } = await rpc(grownUp, 'create_invitation');
  const reply = await rpc(young, 'redeem_invitation', { p_code: code });
  assert.match(JSON.stringify([reply, (await account(young)).requests_out]), /"other_is_adult":true/);
  await rpc(young, 'cancel_request', { p_id: reply.request_id });
  assert.deepEqual((await account(grownUp)).requests_in, []);

  const redeem = async (who, inviter) =>
    (await rpc(who, 'redeem_invitation', { p_code: (await rpc(inviter, 'create_invitation')).code })).other_is_adult;
  assert.equal(await redeem(young, await teen()), false);
  assert.equal(await redeem(grownUp, young), null, 'an adult is not told who is a minor');
  await rpc(grownUp, 'block_user', { p_user_id: await ask(young, grownUp) });
  assert.equal(await redeem(young, grownUp), true, 'the same when the adult blocked them');
});

test('the triggers on the auth tables are there and switched on', async () => {
  assert.deepEqual((await sql(`select tgname, tgenabled from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal order by 1`))
    .map((r) => [r.tgname, r.tgenabled]), [['forget_users', 'O'], ['keep_refused', 'O'], ['no_password', 'O']]);
  const { id, email } = await signUp();
  const copy = await value(`insert into auth.users (id, email, encrypted_password) values (gen_random_uuid(), 'copy-' || $1::text, 'hash')
    returning encrypted_password`, [email]);
  await sql(`delete from auth.users where email = 'copy-' || $1::text`, [email]);
  assert.equal(copy, '', 'also when a row arrives with a password');
  assert.equal(await value('select count(*)::int from auth.users where id = $1', [id]), 1);
});

test('someone else gets the same refusal for every id that is not theirs', async () => {
  const [ann, bob, mallory] = [await adult('Ann'), await adult('Bob'), await adult('Mallory')];
  const connection = await connect(ann, bob);
  const letter = await send(ann, connection);
  for (const id of [letter.id, uuid()]) {
    await fails('not_found', setState(mallory, id, { opened: true }));
    await fails('not_found', rpc(mallory, 'send_answer', { p_letter_id: id, p_body: 'x', p_stationery: 'cloud' }));
  }
  for (const id of [connection, uuid()]) await fails('not_found', rpc(mallory, 'remove_connection', { p_id: id }));
  for (const id of [ann.session, uuid()]) await fails('not_found', rpc(mallory, 'revoke_session', { p_session_id: id }));
});
