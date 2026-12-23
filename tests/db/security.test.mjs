// Regression tests for the findings in docs/SECURITY.md. Each one is written from the attacker's side.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import {
  acceptGuardian, account, adult, answer, ask, born, child, connect, createProfile, emails, fails, grantedConsent, letterArgs, localApi, pairingCode, purge, question,
  race, rpc, send, setState, signUp, sql, teen, TERMS, transaction, untilBlocked, uuid, value, withCode,
} from './helpers.mjs';

const MAIL = process.env.TEST_MAIL_URL ?? 'http://127.0.0.1:55324';
const PASSWORD = 'only-for-this-test-1!';
let url, key;
before(async () => { ({ url, key } = await localApi()); });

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
const codeIn = (mail) => mail.match(/>\s*(\d{8})\s*</)[1];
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

test('the review password can only be changed in SQL', async () => {
  const email = address();
  await signInWithCode(email);
  await sql(`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"review": true}',
    encrypted_password = extensions.crypt($2, extensions.gen_salt('bf')) where email = $1`, [email, PASSWORD]);
  const { body } = await passwordSignIn(email);
  // Whoever knows the password cannot change it, with a session or a fresh code. An administrator can, in SQL.
  const other = `${PASSWORD}-other`;
  await http('PUT', '/auth/v1/user', { password: other }, body.access_token);
  await http('PUT', '/auth/v1/user', { password: other }, await signInWithCode(email));
  assert.equal((await http('POST', '/auth/v1/token?grant_type=password', { email, password: other })).status, 400);
  assert.equal((await passwordSignIn(email)).status, 200);
  await sql(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf')) where email = $1`, [email, other]);
  assert.equal((await http('POST', '/auth/v1/token?grant_type=password', { email, password: other })).status, 200);
});

test('a sign-in code works for ten minutes and no longer', async () => {
  const age = (email, minutes) => sql(`update auth.users set confirmation_sent_at = confirmation_sent_at - $2 * interval '1 minute',
    recovery_sent_at = recovery_sent_at - $2 * interval '1 minute' where email = $1`, [email, minutes]);
  for (const [minutes, status] of [[9, 200], [11, 403]]) {
    const email = address();
    await signInWithCode(email); // so that the next mail is for signing in, not for joining
    await pause(1100);
    const since = Date.now() - 100;
    await http('POST', '/auth/v1/otp', { email, create_user: false });
    const code = codeIn(await mailTo(email, since));
    await age(email, minutes);
    const reply = await http('POST', '/auth/v1/verify', { type: 'email', email, token: code });
    assert.equal(reply.status, status, `${minutes} minutes`);
    if (status !== 200) assert.equal(reply.body.error_code, 'otp_expired');
  }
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
    // Moving an account names both addresses, so that nobody agrees to it unknowingly. Any other field could be a link.
    const fields = kind === 'email_change' ? ['{{ .Email }}', '{{ .NewEmail }}', '{{ .Token }}'] : ['{{ .Token }}'];
    assert.deepEqual(mail.match(/\{\{[^]*?\}\}/g), fields, kind);
    assert.doesNotMatch(mail, /href|https?:/i, kind);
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

test('a suspended person cannot leave and start again with the same address; only the owner of the mailbox learns it', async () => {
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

  // Somebody with a list of addresses sees no difference to one that was never used.
  await pause(1100);
  const unused = address();
  for (const data of [{ age_band: 'adult' }, { age_band: 'child' }, {}]) {
    const replies = [];
    for (const e of [email.toUpperCase(), unused]) {
      const { status, body: reply } = await http('POST', '/auth/v1/otp', { email: e, data });
      replies.push([status, JSON.stringify(reply)]);
    }
    assert.deepEqual(replies[0], replies[1], JSON.stringify(data));
    await sql('delete from auth.users where email = any($1)', [[email, unused]]);
  }
  const back = await signInWithCode(email);
  const profile = { p_display_name: 'Back', p_avatar: 'owl', p_terms_version: TERMS };
  for (const age of [40, 15, 12]) {
    const r = await api(back, 'create_profile', { ...profile, p_birth_month: born(age) });
    assert.deepEqual([r.status, r.body.message], [400, 'not_allowed'], String(age));
  }
  await sql(`update private.refused_addresses set created_at = now() - interval '2 years 1 day' where email_hash = private.email_hash($1)`, [email]);
  await purge();
  assert.equal((await api(back, 'create_profile', { ...profile, p_birth_month: born(40) })).status, 200);
});

const act = (id, action) => rpc('service_role', 'mod_act', { p_report_id: id, p_moderator: 'maya', p_action: action, p_note: null });
const report = async (who, other, reason = 'child_safety') =>
  (await rpc(who, 'report', { p_user_id: other.id, p_letter_id: null, p_reason: reason, p_details: '' })).id;
/** The same mailbox signs up again: a new account with the old address. */
async function rejoin(old) {
  const user = await signUp('again');
  await sql('update auth.users set email = $2 where id = $1', [user.id, old.email]);
  return { ...user, email: old.email };
}

test('someone reported for child safety who leaves before the moderator acts is refused all the same', async () => {
  const people = [];
  for (let i = 0; i < 2; i += 1) {
    const [young, bad] = [await teen(), await adult('Bad')];
    await connect(young, bad);
    const id = await report(young, bad);
    const other = await report(young, bad, 'harassment');
    await rpc(withCode(bad), 'delete_my_account');
    people.push({ young, bad, id, other });
  }
  const view = (id) => rpc('service_role', 'mod_view_report', { p_id: id, p_moderator: 'maya' });

  // Has not come back yet.
  const [gone, back] = people;
  assert.deepEqual([(await view(gone.id)).reported, (await view(gone.id)).left_but_known, (await view(gone.other)).left_but_known], [null, true, false]);
  await act(gone.id, 'suspend');
  await fails('not_allowed', createProfile(await rejoin(gone.bad), 'Bad', born(30)));
  await fails('not_found', act(gone.other, 'suspend'));

  // Is back already: the new account is suspended.
  const again = await rejoin(back.bad);
  await createProfile(again, 'Bad again', born(30));
  await act(back.id, 'suspend');
  assert.equal((await rpc(again, 'my_status')).state, 'suspended');
  await rpc(withCode(again), 'delete_my_account');
  await fails('not_allowed', createProfile(await rejoin(back.bad), 'Bad', born(30)));

  // The address goes with the report; other reports never have it.
  assert.deepEqual(await sql('select subject_id, subject_email from private.reports where id = any($1) order by reason::text', [[back.id, back.other]]),
    [{ subject_id: back.bad.id, subject_email: back.bad.email }, { subject_id: null, subject_email: null }]);
  await sql(`update private.reports set closed_at = now() - interval '181 days' where id = $1`, [back.id]);
  await purge();
  assert.equal(await value('select count(*)::int from private.reports where id = $1', [back.id]), 0);
  await sql(`delete from private.audit where report_id = any($1)`, [people.flatMap((p) => [p.id, p.other])]);
});

test('coming back at the very moment of the suspension does not help', async () => {
  const [young, bad] = [await teen(), await adult('Bad')];
  await connect(young, bad);
  const id = await report(young, bad);
  await rpc(withCode(bad), 'delete_my_account');
  const again = await rejoin(bad);
  const profile = { p_display_name: 'Bad', p_avatar: 'owl', p_birth_month: born(30), p_terms_version: TERMS };
  const suspend = (t) => t.rpc('mod_act', { p_report_id: id, p_moderator: 'maya', p_action: 'suspend', p_note: null });
  const r = await race('service_role', suspend, again, (t) => t.rpc('create_profile', profile));
  assert.equal(r.error?.message, 'not_allowed');

  await sql('delete from private.refused_addresses where email_hash = private.email_hash($1)', [bad.email]);
  await sql(`update private.reports set status = 'open', closed_at = null where id = $1`, [id]);
  const other = await race(again, (t) => t.rpc('create_profile', profile), 'service_role', suspend);
  assert.equal(other.error, undefined);
  assert.equal((await rpc(again, 'my_status')).state, 'suspended');
});

test('a legal hold set after the person left still names them, and a report whose people have all left can be closed', async () => {
  const [young, bad] = [await teen(), await adult('Bad')];
  await connect(young, bad);
  const [id, plain, earlier] = [await report(young, bad), await report(young, bad, 'spam'), await report(young, bad, 'threat')];
  const hold = (report_) => rpc('service_role', 'mod_set_legal_hold', { p_report_id: report_, p_moderator: 'maya', p_hold: true });
  await hold(earlier);
  for (const who of [young, bad]) await rpc(withCode(who), 'delete_my_account');
  await hold(id);
  for (const held of [id, earlier]) {
    assert.deepEqual(await sql('select held_reported_id, held_reported_email from private.reports where id = $1', [held]),
      [{ held_reported_id: bad.id, held_reported_email: bad.email }]);
  }
  for (const report_ of [id, plain]) await act(report_, 'dismiss');
  // A held report knows the address too, whatever its reason.
  await act(earlier, 'suspend');
  await fails('not_allowed', createProfile(await rejoin(bad), 'Bad', born(30)));
  await sql('delete from private.audit where report_id = any($1)', [[id, plain, earlier]]);
  await sql('delete from private.reports where id = any($1)', [[id, plain, earlier]]);
});

test('a phone number is stored nowhere', async () => {
  const email = address();
  const token = await signInWithCode(email);
  const digits = `1555${String(Date.now()).slice(-7)}`;
  await http('PUT', '/auth/v1/user', { phone: `+${digits}` }, token);
  const tables = await sql(`select oid::regclass::text as t from pg_class where relnamespace = 'auth'::regnamespace and relkind = 'r'`);
  for (const { t } of tables) {
    assert.equal(await value(`select count(*)::int from ${t} x where to_jsonb(x)::text like '%' || $1 || '%'`, [digits]), 0, t);
  }
  // Also when it arrives another way, and for the review account.
  await sql(`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"review": true}', phone = $2, phone_change = $2,
    phone_confirmed_at = now() where email = $1`, [email, digits]);
  assert.deepEqual(await sql('select phone, phone_change, phone_confirmed_at from auth.users where email = $1', [email]),
    [{ phone: null, phone_change: '', phone_confirmed_at: null }]);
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
const accept = acceptGuardian;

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

const revoke = (guardian, id) => rpc(guardian, 'child_revoke_consent', { p_child_id: id });
const release = (guardian, id) => rpc(guardian, 'child_release', { p_child_id: id });

test('a child cannot replace the guardian who withdrew consent; that guardian can come back or let go', async () => {
  const [parent, other] = [await adult('Parent'), await adult('Other')];
  const [kid, friend] = [await child(parent), await adult('Friend')];
  await send(kid, await connect(kid, friend, parent), { p_body: 'written under the parent' });
  const offer = await enroll(other, kid.email);
  await fails('not_allowed', release(parent, kid.id));
  await revoke(parent, kid.id);

  assert.deepEqual(await rpc(kid, 'my_status'), { state: 'consent_required', min_app_version: '0.0.0', display_name: null, enrollments: [], children: [] });
  for (const id of [offer, null, uuid(), kid.enrollment]) await fails('not_found', accept(kid, id));
  await fails('not_found', release(other, kid.id));
  await fails('not_found', rpc(withCode(other), 'child_export', { p_child_id: kid.id }));
  assert.equal((await rpc(withCode(parent), 'child_export', { p_child_id: kid.id })).letters.length, 1, 'the parent keeps export and deletion');

  // The parent's own offer to a new address of the child counts, and nobody else's does.
  const moved = address();
  await sql('update auth.users set email = $2 where id = $1', [kid.id, moved]);
  await enroll(other, moved);
  const own = await enroll(parent, moved);
  assert.deepEqual(await offers(kid), [[own, 'Parent', 'Kid']]);
  assert.deepEqual(await accept(kid, own), { ok: true });
  assert.deepEqual((await account(parent)).children.map((c) => [c.enrollment_id, c.child_id, c.status]), [[own, kid.id, 'active']]);
  await fails('not_allowed', accept(other, own));

  // Let go: only now can someone else take over, and the parent is out.
  await revoke(parent, kid.id);
  assert.deepEqual(await offers(kid), []);
  assert.deepEqual(await release(parent, kid.id), { ok: true });
  await fails('not_found', release(parent, kid.id));
  assert.deepEqual((await account(parent)).children, []);
  assert.equal((await rpc(kid, 'my_status')).state, 'consent_required');
  assert.ok(await value('select consent_lost_at from private.profiles where id = $1', [kid.id]), 'the 30 days go on');
  const [[next]] = await offers(kid);
  await accept(kid, next);
  assert.equal((await account(kid)).guardian.display_name, 'Other');
  assert.equal(await value('select consent_lost_at from private.profiles where id = $1', [kid.id]), null);
  await fails('not_found', rpc(withCode(parent), 'child_export', { p_child_id: kid.id }));
  await enroll(parent, moved); // may offer again, which changes nothing by itself
  assert.equal((await account(kid)).guardian.display_name, 'Other');
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [kid.id]);
  await fails('suspended', accept(kid, next));
  assert.deepEqual(await offers(kid), []);
});

test('a locked person can always leave, released or not, with a fresh code', async () => {
  const guardian = await adult('Guardian');
  const [held, released, signalled] = [await child(guardian), await child(guardian), await adult('Signalled')];
  for (const kid of [held, released]) await revoke(guardian, kid.id);
  await release(guardian, released.id);
  await rpc(signalled, 'apply_age_signal', { p_max_age: 12 });
  for (const who of [held, released, signalled]) {
    assert.equal((await rpc(who, 'my_status')).state, 'consent_required');
    await fails('reauth_required', rpc(who, 'delete_my_account'));
    await fails('consent_required', rpc(withCode(who), 'export_my_data'));
    assert.deepEqual(await rpc(withCode(who), 'delete_my_account'), { ok: true });
    assert.equal(await value('select count(*)::int from auth.users where id = $1', [who.id]), 0);
  }
  assert.deepEqual((await account(guardian)).children, []);
});

test('two guardians with the same name can be told apart by part of their verified address', async () => {
  const [parent, impostor] = [await adult('Mama'), await adult('Mama')];
  const kid = await signUp('kid');
  await sql(`update auth.users set email = $2 where id = $1`, [parent.id, `mina-${uuid()}@example.com`]);
  await sql(`update auth.users set email = $2 where id = $1`, [impostor.id, `x@${uuid()}.example.com`]);
  await enroll(parent, kid.email);
  await enroll(impostor, kid.email);
  const { enrollments } = await rpc(kid, 'my_status');
  const domain = await value(`select split_part(email, '@', 2) from auth.users where id = $1`, [impostor.id]);
  assert.deepEqual(enrollments.map((e) => [e.guardian_name, e.guardian_email_hint]), [['Mama', 'mi•••@example.com'], ['Mama', `•••@${domain}`]]);
  assert.equal(await value(`select private.email_hint('ab@example.com')`), 'a•••@example.com');
  // The same for an account that is locked.
  const locked = await adult('Locked');
  await rpc(locked, 'apply_age_signal', { p_max_age: 12 });
  await enroll(parent, locked.email);
  assert.equal((await rpc(locked, 'my_status')).enrollments[0].guardian_email_hint, 'mi•••@example.com');
});

test('enrolling an address again never gives it another 30 days', async () => {
  const guardian = await adult('Guardian');
  const consent = await grantedConsent(guardian);
  const [one, two] = [`${uuid()}@example.com`, `${uuid()}@example.com`];
  const again = async (email, id = consent) =>
    (await rpc(guardian, 'child_enroll', { p_consent_id: id, p_email: email, p_display_name: 'Kid' })).enrollment_id;
  const id = await again(one);
  await sql(`update private.enrollments set created_at = now() - interval '31 days' where id = $1`, [id]);
  for (const [email, by] of [[one], [one, await grantedConsent(guardian)], [two], [one]]) {
    assert.equal(await again(email, by ?? await value('select consent_id from private.enrollments where id = $1', [id])), id);
  }
  await purge();
  assert.equal(await value('select count(*)::int from private.enrollments where id = $1', [id]), 0);
});

test('consent withdrawn, or an enrolment removed, while the child agrees leaves no guardian', async () => {
  const [one, two] = [await adult('One'), await adult('Two')];
  const kid = await child(one);
  await revoke(one, kid.id);
  await release(one, kid.id);
  const offer = await enroll(two, kid.email);
  const code = await pairingCode(offer);
  const agree = (t) => t.rpc('accept_guardian', { p_enrollment_id: offer, p_pairing_code: code });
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
  assert.equal((await account(ann)).connections[0].active, false, 'and the app shows it as ended');
  await sql(`update private.profiles set status = 'active' where id = $1`, [bob.id]);
  await send(ann, id);
  await answer(ann, asked.id);
});

test('a suspension looks exactly like a connection that ended, with letters and without', async () => {
  const guardian = await adult('Guardian');
  const seen = [];
  for (const how of ['suspended', 'ended']) {
    const both = [];
    for (const letters of [true, false]) {
      const [kid, bob] = [await child(guardian), await adult('Bob')];
      const id = await connect(kid, bob, guardian);
      if (letters) await send(bob, id);
      const invitation = await rpc(bob, 'create_invitation');
      if (how === 'suspended') await sql(`update private.profiles set status = 'suspended' where id = $1`, [bob.id]);
      else await rpc(bob, 'remove_connection', { p_id: id });
      const outcome = (name, args, who = kid) => rpc(who, name, args).then((r) => r.ok ?? 'ok', (e) => e.message);
      const { connections } = await account(kid);
      both.push([
        connections.map((c) => [c.display_name, c.avatar, c.active]),
        (await account(guardian)).children.find((c) => c.child_id === kid.id).connections,
        await outcome('child_remove_connection', { p_child_id: kid.id, p_connection_id: id }, guardian),
        await outcome('set_connection_prefs', { p_id: id, p_patch: {} }),
        await outcome('send_letter', letterArgs(id)),
        Object.values(await rpc(kid, 'redeem_invitation', { p_code: invitation.code, p_adult_confirmed: true })).map((v) => typeof v),
        (await account(kid)).requests_out.length,
        await outcome('remove_connection', { p_id: id }),
        await outcome('block_user', { p_user_id: bob.id }),
      ]);
      if (how === 'suspended' && letters) assert.deepEqual(connections.map((c) => c.active), [false]);
    }
    seen.push(both);
  }
  assert.deepEqual(seen[0], seen[1]);

  // It comes back when the suspension is lifted.
  const [ann, bob] = [await adult('Ann'), await adult('Bob')];
  const id = await connect(ann, bob);
  await rpc(ann, 'set_connection_prefs', { p_id: id, p_patch: { nickname: 'Bobby' } });
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [bob.id]);
  assert.deepEqual((await account(ann)).connections, []);
  await sql(`update private.profiles set status = 'active' where id = $1`, [bob.id]);
  assert.deepEqual((await account(ann)).connections.map((c) => [c.id, c.nickname, c.active]), [[id, 'Bobby', true]]);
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

test('connecting again starts afresh, whether or not the other person kept letters', async () => {
  for (const [kept, purged] of [[true, true], [false, true], [true, false], [false, false]]) {
    const [ann, bob] = [await adult('Ann'), await adult('Bob')];
    const connection = await connect(ann, bob);
    await rpc(ann, 'set_connection_prefs', { p_id: connection, p_patch: { nickname: 'Bobby', label: 'friend', muted: true } });
    const letter = await send(ann, connection);
    await rpc(ann, 'remove_connection', { p_id: connection });
    await setState(ann, letter.id, { deleted: true });
    if (!kept) await setState(bob, letter.id, { deleted: true });
    if (purged) {
      await sql(`update private.connections set ended_at = now() - interval '31 days' where id = $1`, [connection]);
      await purge();
    }
    const renewed = await connect(ann, bob);
    assert.notEqual(renewed, connection);
    const [c] = (await account(ann)).connections;
    assert.deepEqual([c.id, c.nickname, c.label, c.muted, c.active, Date.now() - Date.parse(c.created_at) < 60000], [renewed, null, null, false, true, true]);
    // A second tap on "accept" does not start yet another one.
    await rpc(bob, 'accept_request', { p_id: await value('select id from private.requests where from_id = $1 order by created_at desc limit 1', [ann.id]) });
    assert.equal((await account(ann)).connections[0].id, renewed);
  }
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

test('a minor is told that a code belongs to an adult before the adult hears anything', async () => {
  const guardian = await adult('Guardian');
  for (const young of [await teen(), await child(guardian)]) {
    const grownUp = await adult('Grown Up');
    const { code } = await rpc(grownUp, 'create_invitation');
    const redeem = (confirmed) => rpc(young, 'redeem_invitation', { p_code: code, ...(confirmed === undefined ? {} : { p_adult_confirmed: confirmed }) });
    for (const no of [undefined, false, null]) {
      assert.deepEqual(await redeem(no), { ok: false, request_id: null, other_is_adult: true });
    }
    // Nothing for the adult to accept first, and nothing for the minor to cancel.
    assert.deepEqual([(await account(grownUp)).requests_in, (await account(young)).requests_out], [[], []]);
    assert.equal(await value('select count(*)::int from private.requests where from_id = $1', [young.id]), 0);
    assert.equal((await account(grownUp)).invitations.length, 1, 'the code is still open');

    const reply = await redeem(true);
    assert.deepEqual([reply.ok, reply.other_is_adult], [true, true]);
    assert.equal((await account(grownUp)).requests_in[0].id, reply.request_id);
    assert.equal(await value(`select count(*)::int from private.rate_events where user_id = $1 and action = 'redeem'`, [young.id]), 4);
    await rpc(young, 'cancel_request', { p_id: reply.request_id });
    assert.deepEqual((await account(grownUp)).requests_in, []);
    await fails('invalid_code', redeem(false));
  }
});

test('the question about an adult is asked alike when the adult blocked the minor, and never to adults', async () => {
  const [young, grownUp] = [await teen(), await adult('Grown Up')];
  const redeem = async (who, inviter, confirmed) => {
    const { code } = await rpc(inviter, 'create_invitation');
    const { request_id: id, ...rest } = await rpc(who, 'redeem_invitation', { p_code: code, p_adult_confirmed: confirmed });
    return [typeof id, rest];
  };
  assert.deepEqual(await redeem(young, await teen(), false), ['string', { ok: true, other_is_adult: false }]);
  assert.deepEqual(await redeem(grownUp, young, false), ['string', { ok: true, other_is_adult: null }], 'an adult is not told who is a minor');
  await rpc(grownUp, 'block_user', { p_user_id: await ask(young, grownUp) });
  assert.deepEqual(await redeem(young, grownUp, false), ['object', { ok: false, other_is_adult: true }]);
  assert.deepEqual(await redeem(young, grownUp, true), ['string', { ok: true, other_is_adult: true }]);
  assert.deepEqual((await account(grownUp)).requests_in, []);
});

test('the triggers on the auth tables are there and switched on', async () => {
  assert.deepEqual((await sql(`select tgname, tgenabled from pg_trigger where tgrelid in ('auth.users'::regclass, 'auth.identities'::regclass) and not tgisinternal order by 1`))
    .map((r) => [r.tgname, r.tgenabled]), ['follow_address', 'forget_users', 'keep_refused', 'no_identity_metadata', 'no_password', 'no_phone', 'no_user_metadata'].map((n) => [n, 'O']));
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

// Third round -----------------------------------------------------------------------------------

const enrolled = async (guardian, email) => rpc(guardian, 'child_enroll',
  { p_consent_id: await grantedConsent(guardian), p_email: email, p_display_name: 'Kid' });
const other = (code) => String((Number(code) + 1) % 1e6).padStart(6, '0');
const codes = async (guardian) => {
  const { children } = await rpc(guardian, 'my_status');
  assert.deepEqual((await account(guardian)).children, children, 'the same in both places');
  return children.map((c) => [c.enrollment_id, c.status, c.pairing_code]);
};

test('two offers that look the same: only the code the parent told joins the parent', async () => {
  const [parent, impostor] = [await adult('Mama'), await adult('Mama')];
  await sql(`update auth.users set email = $2 where id = $1`, [parent.id, `mina.a-${uuid()}@example.com`]);
  await sql(`update auth.users set email = $2 where id = $1`, [impostor.id, `mina.b-${uuid()}@example.com`]);
  for (const locked of [false, true]) {
    const kid = locked ? await adult('Locked') : await signUp('kid');
    if (locked) await rpc(kid, 'apply_age_signal', { p_max_age: 12 });
    const fake = await enrolled(impostor, kid.email);
    const real = await enrolled(parent, kid.email);
    assert.match(real.pairing_code, /^\d{6}$/);
    const status = await rpc(kid, 'my_status');
    const looks = status.enrollments.map(({ enrollment_id: _, ...rest }) => JSON.stringify(rest));
    assert.equal(looks[0], looks[1], 'the scenario: nothing the child sees tells them apart');
    for (const { pairing_code: code } of [fake, real]) assert.ok(!JSON.stringify(status).includes(code));
    assert.ok(!/pairing|tries/.test(JSON.stringify([status.enrollments, status.children])));

    const join = (e, code) => (locked ? acceptGuardian(kid, e.enrollment_id, code) : createProfile(kid, 'Kid', born(12), e.enrollment_id, code));
    // The child picks the wrong one and enters what the parent said.
    if (fake.pairing_code !== real.pairing_code) await fails('wrong_code', join(fake, real.pairing_code));
    for (const missing of [null, '', real.pairing_code.slice(0, 5), `${real.pairing_code}0`]) await fails('wrong_code', join(real, missing));
    assert.deepEqual((await account(impostor)).children.map((c) => c.child_id).filter((id) => id === kid.id), []);
    await join(real, ` ${real.pairing_code.slice(0, 3)} ${real.pairing_code.slice(3)} `);
    assert.equal((await account(kid)).guardian.display_name, 'Mama');
    assert.ok((await account(parent)).children.some((c) => c.child_id === kid.id));
    // Stored only while the enrolment waits.
    assert.deepEqual(await sql('select pairing_code from private.enrollments where id = $1', [real.enrollment_id]), [{ pairing_code: null }]);
    assert.ok((await codes(parent)).some(([id, state, code]) => id === real.enrollment_id && state === 'active' && code === null));
  }
});

test('five wrong pairing codes use the code up, also the right one after that, until the guardian makes a new one', async () => {
  const [parent, stranger] = [await adult('Parent'), await adult('Stranger')];
  const [kid, locked] = [await signUp('kid'), await adult('Locked')];
  await rpc(locked, 'apply_age_signal', { p_max_age: 12 });
  for (const who of [kid, locked]) {
    const { enrollment_id: id, pairing_code: code } = await enrolled(parent, who.email);
    const join = (c) => (who === locked ? acceptGuardian(who, id, c) : createProfile(who, 'Kid', born(12), id, c));
    const shown = async () => (await codes(parent)).find((c) => c[0] === id)[2];
    for (let i = 0; i < 4; i += 1) await fails('wrong_code', join(other(code)));
    assert.equal(await shown(), code, 'the guardian can read it again');
    await fails('wrong_code', join(other(code)));
    for (let i = 0; i < 2; i += 1) await fails('wrong_code', join(code));
    assert.equal(await shown(), null);
    await fails('wrong_code', join(null));

    await fails('not_found', rpc(stranger, 'child_new_pairing_code', { p_enrollment_id: id }));
    const { pairing_code: next } = await rpc(parent, 'child_new_pairing_code', { p_enrollment_id: id });
    assert.equal(await shown(), next);
    // Five new tries, and an earlier code is just another wrong one.
    if (next !== code) await fails('wrong_code', join(code));
    for (let i = 0; i < 3; i += 1) await fails('wrong_code', join(other(next)));
    await join(next);
    await fails('not_found', rpc(parent, 'child_new_pairing_code', { p_enrollment_id: id }));
  }
});

test('guesses sent at the same moment are all counted', async () => {
  const parent = await adult('Parent');
  const kid = await signUp('kid');
  const { enrollment_id: id, pairing_code: code } = await enrolled(parent, kid.email);
  const results = await Promise.allSettled(Array.from({ length: 7 }, () => createProfile(kid, 'Kid', born(12), id, other(code))));
  assert.deepEqual([...new Set(results.map((r) => r.reason?.message))], ['wrong_code']);
  assert.deepEqual(await sql('select pairing_code, pairing_tries from private.enrollments where id = $1', [id]), [{ pairing_code: null, pairing_tries: 5 }]);
  await fails('wrong_code', createProfile(kid, 'Kid', born(12), id, code));

  // The right code, sent while the fifth wrong one is still being handled, comes too late.
  const locked = await adult('Locked');
  await rpc(locked, 'apply_age_signal', { p_max_age: 12 });
  const { enrollment_id: offer, pairing_code: right } = await enrolled(parent, locked.email);
  await sql('update private.enrollments set pairing_tries = 4 where id = $1', [offer]);
  const guess = (c) => (t) => t.rpc('accept_guardian', { p_enrollment_id: offer, p_pairing_code: c }).catch((e) => e.message);
  const r = await race(locked, guess(other(right)), locked, guess(right));
  assert.deepEqual([r.first, r.second], ['wrong_code', 'wrong_code']);
  assert.equal((await rpc(locked, 'my_status')).state, 'consent_required');
});

test('enrolling again keeps the code; another address gets another code; withdrawn consent shows none', async () => {
  const parent = await adult('Parent');
  const [one, two] = [`${uuid()}@example.com`, `${uuid()}@example.com`];
  const consent = await grantedConsent(parent);
  const again = (email, id = consent) => rpc(parent, 'child_enroll', { p_consent_id: id, p_email: email, p_display_name: 'Kid' });
  const first = await again(one);
  await sql('update private.enrollments set pairing_tries = 3 where id = $1', [first.enrollment_id]);
  assert.deepEqual(await again(one), first);
  assert.equal(await value('select pairing_tries from private.enrollments where id = $1', [first.enrollment_id]), 3, 'and gives no new tries');
  await sql(`update private.enrollments set pairing_code = null, pairing_tries = 5 where id = $1`, [first.enrollment_id]);
  assert.match((await again(one)).pairing_code, /^\d{6}$/);
  // Same six digits by chance: one in a million.
  await sql(`update private.enrollments set pairing_code = '000000', pairing_tries = 4 where id = $1`, [first.enrollment_id]);
  const moved = await again(two);
  assert.equal(moved.enrollment_id, first.enrollment_id);
  assert.notEqual(moved.pairing_code, '000000');
  assert.equal(await value('select pairing_tries from private.enrollments where id = $1', [first.enrollment_id]), 0);
  assert.deepEqual(await codes(parent), [[moved.enrollment_id, 'invited', moved.pairing_code]]);
  await revoke(parent, moved.enrollment_id);
  assert.deepEqual(await codes(parent), [[moved.enrollment_id, 'consent_revoked', null]]);
});

const comeBack = async (old, age, enrollment) => createProfile(await rejoin(old), 'Back', born(age), enrollment);
const removeAgain = (email) => sql('delete from auth.users where email = $1', [email]);

test('a child account that was left cannot come back as a teen or an adult, only with a guardian', async () => {
  const guardian = await adult('Guardian');
  const [withdrawn, active, purged] = [await child(guardian), await child(guardian), await child(guardian)];
  const [signalled, signalledTeen] = [await adult('Signalled'), await teen('Signalled')];
  for (const who of [signalled, signalledTeen]) await rpc(who, 'apply_age_signal', { p_max_age: 12 });
  for (const kid of [withdrawn, purged]) await revoke(guardian, kid.id);
  await sql(`update private.profiles set consent_lost_at = now() - interval '31 days' where id = $1`, [purged.id]);
  await purge();
  for (const who of [withdrawn, active, signalled, signalledTeen]) await rpc(withCode(who), 'delete_my_account');
  for (const who of [withdrawn, active, purged, signalled, signalledTeen]) {
    assert.equal(await value('select count(*)::int from auth.users where id = $1', [who.id]), 0);
    for (const age of [15, 30, 12]) {
      await fails('guardian_required', comeBack(who, age));
      await removeAgain(who.email);
    }
  }
  assert.equal(await value(`select count(*)::int from private.age_locked_addresses a where to_jsonb(a)::text ilike '%' || $1 || '%'`, [withdrawn.email]), 0);

  // With a guardian it works; leaving again starts over, the guardian's own deletion leaves nothing behind.
  const kid = await rejoin(withdrawn);
  await createProfile(kid, 'Kid', born(12), (await enrolled(guardian, kid.email)).enrollment_id);
  await rpc(withCode(guardian), 'child_delete', { p_child_id: kid.id });
  assert.equal((await comeBack(withdrawn, 15)).profile.age_band, 'teen');

  // Twelve months, no more and no less.
  const age = (who, period) => sql(`update private.age_locked_addresses set created_at = now() - $2::interval where email_hash = private.email_hash($1)`, [who.email, period]);
  await age(active, '12 months 1 day');
  await age(purged, '11 months 28 days');
  await purge();
  assert.equal((await comeBack(active, 15)).profile.age_band, 'teen');
  await fails('guardian_required', comeBack(purged, 15));
});

test('leaving as an adult, or after turning 13, locks nothing', async () => {
  const guardian = await adult('Guardian');
  const [grown, grownUp] = [await child(guardian), await adult('Grown Up')];
  await sql(`update private.profiles set band_changes_on = private.utc_day(now()) where id = $1`, [grown.id]);
  for (const who of [grown, grownUp]) {
    await rpc(withCode(who), 'delete_my_account');
    assert.equal((await comeBack(who, 15)).profile.age_band, 'teen');
  }
});

test('an accepted age appeal removes the lock on the address, a refused one does not', async () => {
  for (const uphold of [true, false]) {
    const [left, now] = [await adult('Left'), await adult('Now')];
    await rpc(left, 'apply_age_signal', { p_max_age: 12 });
    await rpc(withCode(left), 'delete_my_account');
    // The same mailbox, moved to an account that already existed.
    await sql('update auth.users set email = $2 where id = $1', [now.id, left.email]);
    await rpc(now, 'apply_age_signal', { p_max_age: 12 });
    const { id } = await rpc(now, 'submit_appeal', { p_text: 'I am an adult' });
    await rpc('service_role', 'mod_decide_appeal', { p_id: id, p_moderator: 'maya', p_uphold: uphold });
    assert.equal(await value('select count(*)::int from private.age_locked_addresses where email_hash = private.email_hash($1)', [left.email]), uphold ? 1 : 0);
    if (!uphold) {
      await sql('delete from private.audit where appeal_id = $1', [id]);
      await rpc(withCode(now), 'delete_my_account');
      assert.equal((await comeBack(left, 30)).profile.age_band, 'adult');
    }
  }
});

test('a report filed while the other person’s account is being deleted answers not_found', async () => {
  for (const reason of ['child_safety', 'spam']) {
    const [ann, bob] = [await adult('Ann'), await adult('Bob')];
    const letter = await send(bob, await connect(ann, bob));
    const file = (t) => t.rpc('report', { p_user_id: bob.id, p_letter_id: letter.id, p_reason: reason, p_details: '' });
    const r = await race(withCode(bob), (t) => t.rpc('delete_my_account'), ann, file);
    assert.deepEqual([r.error?.code, r.error?.message], ['P0001', 'not_found']);
  }
  // The other way round the report is there, and knows whom it is about.
  const [ann, bob] = [await adult('Ann'), await adult('Bob')];
  await connect(ann, bob);
  const r = await race(ann, (t) => t.rpc('report', { p_user_id: bob.id, p_letter_id: null, p_reason: 'child_safety', p_details: '' }),
    withCode(bob), (t) => t.rpc('delete_my_account'));
  assert.equal(r.error, undefined);
  assert.deepEqual(await sql('select reported_id, subject_id, subject_email from private.reports where id = $1', [r.first.id]),
    [{ reported_id: null, subject_id: bob.id, subject_email: bob.email }]);
});

test('changing the address before leaving does not help someone reported for child safety', async () => {
  const [young, bad] = [await teen(), await adult('Bad')];
  await connect(young, bad);
  const [id, plain] = [await report(young, bad), await report(young, bad, 'spam')];
  const move = async (email, run = sql) => { emails.add(email); await run('update auth.users set email = $2 where id = $1', [bad.id, email]); return email; };
  const kept = () => value('select subject_email from private.reports where id = $1', [id]);
  const next = await move(address());
  assert.equal(await kept(), next);
  assert.equal(await value('select subject_email from private.reports where id = $1', [plain]), null);

  // A change that is under way while the report is filed is not missed either.
  await sql('delete from private.reports where id = $1', [id]);
  const last = address();
  const a = await transaction();
  let late;
  try {
    await move(last, a.query);
    const filing = report(young, bad);
    await pause(400);
    await a.commit();
    late = await filing;
  } finally { await a.rollback(); }
  assert.equal(await value('select subject_email from private.reports where id = $1', [late]), last);

  await rpc(withCode(bad), 'delete_my_account');
  await act(late, 'suspend');
  await fails('not_allowed', comeBack({ email: last }, 30));
});

test('accepting a request again answers the same for a suspended and a removed contact', async () => {
  const outcomes = [];
  for (const how of ['suspended', 'removed', 'still there']) {
    const [ann, bob] = [await adult('Ann'), await adult('Bob')];
    const request = await ask(bob, ann);
    const again = () => rpc(ann, 'accept_request', { p_id: request }).then((r) => r.ok, (e) => e.message);
    assert.equal(await again(), true);
    if (how === 'suspended') await sql(`update private.profiles set status = 'suspended' where id = $1`, [bob.id]);
    if (how === 'removed') await rpc(bob, 'remove_connection', { p_id: await value('select id from private.connections where user_a = $1 or user_b = $1', [bob.id]) });
    outcomes.push(await again());
  }
  assert.deepEqual(outcomes, ['not_found', 'not_found', true]);
});

test('a guardian who is a minor after all, or suspended, can still let the child go', async () => {
  const ways = {
    teen: (g) => rpc(g, 'apply_age_signal', { p_max_age: 15 }),
    child: (g) => rpc(g, 'apply_age_signal', { p_max_age: 12 }),
    suspended: async (g) => {
      const reporter = await adult('Reporter');
      await connect(reporter, g);
      await act(await report(reporter, g, 'spam'), 'suspend');
    },
  };
  for (const [how, lower] of Object.entries(ways)) {
    const [guardian, next] = [await adult('Guardian'), await adult('Next')];
    const [kid, second] = [await child(guardian), await child(guardian)];
    const { enrollment_id: waiting } = await enrolled(guardian, `${uuid()}@example.com`);
    await fails('not_allowed', release(guardian, kid.id));
    await lower(guardian);
    // The only list a suspended guardian can still read.
    const { children } = await rpc(guardian, 'my_status');
    assert.deepEqual(children.map((c) => [c.child_id, c.status, c.pairing_code]).sort(),
      [[kid.id, 'consent_revoked', null], [second.id, 'consent_revoked', null], [null, 'consent_revoked', null]].sort(), how);
    await fails('not_found', release(next, kid.id));
    assert.deepEqual(await release(guardian, kid.id), { ok: true }, how);
    await accept(kid, (await enrolled(next, kid.email)).enrollment_id);
    assert.equal((await account(kid)).guardian.display_name, 'Next');

    const remove = (who, id) => rpc(who, 'child_delete', { p_child_id: id });
    if (how === 'suspended') {
      await fails('suspended', remove(withCode(guardian), second.id));
    } else {
      await fails('reauth_required', remove(guardian, second.id));
      for (const id of [second.id, waiting]) assert.deepEqual(await remove(withCode(guardian), id), { ok: true });
      assert.equal(await value('select count(*)::int from auth.users where id = $1', [second.id]), 0);
      assert.equal(await value('select count(*)::int from private.age_locked_addresses where email_hash = private.email_hash($1)', [second.email]), 0);
    }
    await fails('not_found', remove(withCode(next), waiting));
    // Everything else a guardian does stays closed.
    const refusal = { teen: 'not_allowed', child: 'consent_required', suspended: 'suspended' }[how];
    for (const [fn, args] of [['child_export', { p_child_id: second.id }], ['child_revoke_consent', { p_child_id: second.id }],
      ['consent_start', { p_notice_version: '1' }], ['child_new_pairing_code', { p_enrollment_id: waiting }]]) {
      await fails(refusal, rpc(withCode(guardian), fn, args));
    }
  }
});

test('a guardian who is suspended or called a minor while enrolling a child enrols nobody', async () => {
  const ways = {
    suspended: async (g) => {
      const reporter = await adult('Reporter');
      await connect(reporter, g);
      const id = await report(reporter, g, 'spam');
      return ['service_role', (t) => t.rpc('mod_act', { p_report_id: id, p_moderator: 'maya', p_action: 'suspend', p_note: null })];
    },
    not_allowed: async (g) => [g, (t) => t.rpc('apply_age_signal', { p_max_age: 15 })],
  };
  for (const [refusal, prepare] of Object.entries(ways)) {
    const guardian = await adult('Guardian');
    const consent = await grantedConsent(guardian);
    const [who, lower] = await prepare(guardian);
    const { error } = await race(who, lower, guardian, (t) => t.rpc('child_enroll', { p_consent_id: consent, p_email: address(), p_display_name: 'Kid' }));
    assert.equal(error?.message, refusal);
    assert.equal(await value('select count(*)::int from private.enrollments where guardian_id = $1', [guardian.id]), 0);
  }
});

const suspended = (who, yes = true) => sql(`update private.profiles set status = $2 where id = $1`, [who.id, yes ? 'suspended' : 'active']);

test('a request of someone who was suspended is gone, and comes back when the suspension is lifted', async () => {
  const [bad, ann] = [await adult('Bad'), await adult('Ann')];
  const request = await ask(bad, ann);
  const calm = await ask(await adult('Calm'), ann);
  const shown = async () => (await account(ann)).requests_in.map((r) => r.id);
  assert.deepEqual(await shown(), [request, calm]);
  await suspended(bad);
  assert.deepEqual(await shown(), [calm]);
  await fails('not_found', rpc(ann, 'accept_request', { p_id: request }));
  // The same answers as for a request that was cancelled.
  const cancelled = await ask(await adult('Changed'), ann);
  await sql('update private.requests set cancelled_at = now() where id = $1', [cancelled]);
  await fails('not_found', rpc(ann, 'accept_request', { p_id: cancelled }));
  await suspended(bad, false);
  assert.deepEqual(await shown(), [request, calm]);
  assert.equal(await value('select count(*)::int from private.connections where $1 in (user_a, user_b)', [ann.id]), 0);
  await rpc(ann, 'accept_request', { p_id: request });
  assert.equal((await account(ann)).connections[0].active, true);
});

test('suspended while the other person says yes: no connection', async () => {
  const [bad, ann, reporter] = [await adult('Bad'), await adult('Ann'), await adult('Reporter')];
  await connect(reporter, bad);
  const [request, id] = [await ask(bad, ann), await report(reporter, bad, 'spam')];
  const { error } = await race('service_role', (t) => t.rpc('mod_act', { p_report_id: id, p_moderator: 'maya', p_action: 'suspend', p_note: null }),
    ann, (t) => t.rpc('accept_request', { p_id: request }));
  assert.equal(error?.message, 'not_found');
});

test('a guardian neither sees nor approves the request of someone suspended', async () => {
  const [bad, guardian] = [await adult('Bad'), await adult('Guardian')];
  const kid = await child(guardian);
  const request = await ask(bad, kid);
  await rpc(kid, 'accept_request', { p_id: request });
  const pending = async () => (await account(guardian)).children[0].pending.map((r) => r.id);
  assert.deepEqual(await pending(), [request]);
  await suspended(bad);
  assert.deepEqual(await pending(), []);
  await fails('not_found', rpc(guardian, 'child_decide_request', { p_request_id: request, p_approve: true }));
  await suspended(bad, false);
  await rpc(guardian, 'child_decide_request', { p_request_id: request, p_approve: true });
  assert.equal((await account(kid)).connections.length, 1);
});

test('a child who asked someone, now suspended after saying yes, sees what it would see of any request, until the suspension is lifted', async () => {
  const views = [];
  for (const how of ['ignored', 'suspended']) {
    const [bob, reporter, guardian] = [await adult('Bob'), await adult('Reporter'), await adult('Guardian')];
    await connect(reporter, bob);
    const kid = await child(guardian);
    const request = await ask(kid, bob);
    if (how === 'suspended') {
      await rpc(bob, 'accept_request', { p_id: request });
      await act(await report(reporter, bob, 'spam'), 'suspend');
    }
    const view = async () => {
      const [k, g] = [await account(kid), await account(guardian)];
      return { out: k.requests_out.map((r) => r.hint), connections: k.connections.length, pending: g.children[0].pending.map((r) => r.display_name), theirs: g.children[0].connections.length };
    };
    const before = await view();
    assert.deepEqual(await rpc(guardian, 'child_decide_request', { p_request_id: request, p_approve: true }), { ok: true });
    views.push([before, await view()]);
    if (how === 'suspended') {
      const { id } = await rpc(bob, 'submit_appeal', { p_text: 'Please' });
      await rpc('service_role', 'mod_decide_appeal', { p_id: id, p_moderator: 'maya', p_uphold: false });
      await sql('delete from private.audit where appeal_id = $1', [id]);
      assert.deepEqual(await view(), { out: [], connections: 1, pending: [], theirs: 1 });
    }
  }
  assert.deepEqual(views[0], views[1]);
});

test('nobody can keep data of their own in the sign-in record', async () => {
  const email = address();
  const secret = `canary-${randomUUID()}`;
  await http('POST', '/auth/v1/otp', { email, create_user: true, data: { age_band: 'adult', secret, nested: { secret } } });
  const token = await signInWithCode(email);
  assert.equal((await http('PUT', '/auth/v1/user', { data: { secret, note: 'x'.repeat(100_000), age_band: secret, email_verified: secret } }, token)).status, 200);
  const row = async () => (await sql(`select u.raw_user_meta_data as meta, i.identity_data as identity, u.id, u.email_confirmed_at is not null as confirmed
    from auth.users u join auth.identities i on i.user_id = u.id where u.email = $1`, [email]))[0];
  const { meta, identity, id, confirmed } = await row();
  assert.ok(confirmed);
  for (const kept of [meta, identity]) assert.ok(!JSON.stringify(kept).includes(secret), JSON.stringify(kept));
  for (const k of Object.keys(meta)) assert.ok(['age_band', 'email_verified', 'phone_verified'].includes(k), k);
  assert.deepEqual([identity.sub, identity.email], [id, email]);
  assert.equal((await http('PUT', '/auth/v1/user', { data: { age_band: 'teen' } }, token)).status, 200);
  assert.equal((await row()).meta.age_band, 'teen');
  await sql(`update auth.users set raw_user_meta_data = '[1]' where id = $1`, [id]);
  assert.deepEqual((await row()).meta, {});
  // An address change still works all the way, and reaches the identity.
  const next = address();
  await pause(1100);
  const since = Date.now() - 100;
  assert.equal((await http('PUT', '/auth/v1/user', { email: next }, token)).status, 200);
  for (const e of [email, next]) assert.equal((await http('POST', '/auth/v1/verify', { type: 'email_change', email: e, token: codeIn(await mailTo(e, since)) })).status, 200);
  assert.equal(await value('select identity_data ->> \'email\' from auth.identities where user_id = $1', [id]), next);
  await signInWithCode(next);
});

test('an adult whom the store called a teen cannot leave and come back as an adult', async () => {
  const lowered = await adult('Lowered');
  await rpc(lowered, 'apply_age_signal', { p_max_age: 15 });
  await rpc(withCode(lowered), 'delete_my_account');
  await fails('not_allowed', comeBack(lowered, 30));
  await removeAgain(lowered.email);
  const back = await comeBack(lowered, 15);
  assert.equal(back.profile.age_band, 'teen');
  // Leaving as that teen does not undo it.
  const id = await value('select id from auth.users where email = $1', [lowered.email]);
  await rpc(withCode({ id, session: await value('select id from auth.sessions where user_id = $1', [id]) }), 'delete_my_account');
  await fails('not_allowed', comeBack(lowered, 30));
  await removeAgain(lowered.email);
  await sql(`update private.age_locked_addresses set created_at = now() - interval '12 months 1 day' where email_hash = private.email_hash($1)`, [lowered.email]);
  await purge();
  assert.equal((await comeBack(lowered, 30)).profile.age_band, 'adult');

  // The stricter lock wins, in either order.
  for (const ages of [[12, 15], [15, 12]]) {
    const email = address();
    for (const p_max_age of ages) {
      const one = await adult('One');
      await sql('update auth.users set email = $2 where id = $1', [one.id, email]);
      await rpc(one, 'apply_age_signal', { p_max_age });
      await rpc(withCode(one), 'delete_my_account');
    }
    await fails('guardian_required', comeBack({ email }, 15));
  }
});

test('the address the guardian enrolled is locked too when the child leaves under another one', async () => {
  const guardian = await adult('Guardian');
  for (const by of ['child', 'guardian']) {
    const kid = await child(guardian);
    const next = address();
    await sql('update auth.users set email = $2 where id = $1', [kid.id, next]);
    if (by === 'child') await rpc(withCode(kid), 'delete_my_account');
    else await rpc(withCode(guardian), 'child_delete', { p_child_id: kid.id });
    for (const email of [kid.email, next]) {
      if (by === 'child') await fails('guardian_required', comeBack({ email }, 15));
      else assert.equal((await comeBack({ email }, 15)).profile.age_band, 'teen');
    }
  }
});

test('every way an account ends is noted by its id, for 35 days, and nobody can read that', async () => {
  const noted = (id) => value('select deleted_on = private.utc_day(now()) from private.deletions where id = $1', [id]);
  const guardian = await adult('Guardian');
  const [own, byGuardian, purged, byHand, unfinished, forgotten] = [await adult('Own'), await child(guardian), await child(guardian), await adult('Hand'),
    await signUp('unfinished'), await signUp('forgotten')];
  await rpc(withCode(own), 'delete_my_account');
  await rpc(withCode(guardian), 'child_delete', { p_child_id: byGuardian.id });
  await revoke(guardian, purged.id);
  await sql(`update private.profiles set consent_lost_at = now() - interval '31 days' where id = $1`, [purged.id]);
  await sql(`update auth.users set created_at = now() - interval '2 days', last_sign_in_at = null where id = $1`, [forgotten.id]);
  await purge();
  await sql('delete from auth.users where id = $1', [byHand.id]);
  await rpc(unfinished, 'discard_signup');
  for (const who of [own, byGuardian, purged, byHand, unfinished, forgotten]) assert.equal(await noted(who.id), true);
  assert.equal(await noted(guardian.id), undefined);

  await sql('update private.deletions set deleted_on = deleted_on - 35 where id = $1', [own.id]);
  await sql('update private.deletions set deleted_on = deleted_on - 36 where id = $1', [byHand.id]);
  await purge();
  assert.deepEqual([await noted(own.id), await noted(byHand.id)], [false, undefined]);

  for (const role of ['anon', guardian, 'service_role']) {
    const t = await transaction();
    try {
      await t.as(role);
      await assert.rejects(t.query('select * from private.deletions'), (e) => e.code === '42501');
    } finally { await t.rollback(); }
  }
});

test('my_status names the oldest app that still works, also before there is a profile', async () => {
  const [ann, fresh] = [await adult('Ann'), await signUp('fresh')];
  const t = await transaction();
  try {
    for (const who of [ann, fresh]) {
      await t.as(who);
      assert.equal((await t.rpc('my_status')).min_app_version, '0.0.0');
      await t.admin();
    }
    await t.query(`update private.settings set min_app_version = '1.12.3'`);
    await t.as(ann);
    assert.equal((await t.rpc('my_status')).min_app_version, '1.12.3');
    await t.admin();
    await assert.rejects(t.query(`update private.settings set min_app_version = 'latest'`), (e) => e.code === '23514');
  } finally { await t.rollback(); }
});

const move = async (who) => {
  const email = address();
  await sql('update auth.users set email = $2 where id = $1', [who.id, email]);
  return email;
};
const locksOf = (list) => sql(`select max_band, user_id from private.age_locked_addresses where email_hash in (select private.email_hash(e) from unnest($1::text[]) e) order by 1`, [list]);

test('changing the address and leaving is no way around the age lock either', async () => {
  const guardian = await adult('Guardian');
  const cases = [
    ['not_allowed', 'teen', await adult('Lowered'), 15],
    ['guardian_required', 'child', await adult('Lowered'), 12],
    ['guardian_required', 'child', await child(guardian)],
  ];
  for (const [refusal, band, who, p_max_age] of cases) {
    if (p_max_age) await rpc(who, 'apply_age_signal', { p_max_age });
    const used = [who.email, await move(who), await move(who)];
    assert.deepEqual(await locksOf(used), [{ max_band: band, user_id: who.id }, { max_band: band, user_id: who.id }]);
    await rpc(withCode(who), 'delete_my_account');
    assert.deepEqual(await locksOf(used), used.map(() => ({ max_band: band, user_id: null })), 'nothing links them any more');
    for (const email of used) {
      await fails(refusal, comeBack({ email }, 30));
      await removeAgain(email);
    }
    // Moving on from it once more, or leaving with it, starts the 12 months again.
    const since = (email) => value('select extract(day from now() - created_at)::int from private.age_locked_addresses where email_hash = private.email_hash($1)', [email]);
    const again = await adult('Again');
    await rpc(again, 'apply_age_signal', { p_max_age: 12 });
    for (const [email, leave] of [[used[1], () => move(again)], [used[2], () => rpc(withCode(again), 'delete_my_account')]]) {
      await sql(`update private.age_locked_addresses set created_at = now() - interval '100 days' where email_hash = private.email_hash($1)`, [email]);
      assert.equal(await since(email), 100);
      await sql('update auth.users set email = $2 where id = $1', [again.id, email]);
      await leave();
      assert.equal(await since(email), 0);
    }
    if (band === 'teen') assert.equal((await comeBack({ email: used[0] }, 15)).profile.age_band, 'teen');
    assert.equal(await value(`select count(*)::int from private.age_locked_addresses a where to_jsonb(a)::text ilike '%' || $1 || '%'`, [used[0]]), 0);
    // Twelve months, no more and no less.
    const age = (email, period) => sql('update private.age_locked_addresses set created_at = now() - $2::interval where email_hash = private.email_hash($1)', [email, period]);
    await age(used[0], '12 months 1 day');
    await age(used[1], '11 months 28 days');
    await purge();
    await removeAgain(used[0]);
    assert.equal((await comeBack({ email: used[0] }, 30)).profile.age_band, 'adult');
    await fails('guardian_required', comeBack({ email: used[1] }, 30)); // the later child's lock is the stricter one
  }
});

test('through the auth service, a locked account changes its address like anyone else, and the earlier one is locked', async () => {
  const replies = [];
  for (const lowered of [false, true]) {
    const [email, next] = [address(), address()];
    const token = await signInWithCode(email);
    await api(token, 'create_profile', { p_display_name: 'Mover', p_avatar: 'owl', p_birth_month: born(40), p_terms_version: TERMS });
    if (lowered) assert.equal((await api(token, 'apply_age_signal', { p_max_age: 15 })).status, 200);
    await pause(1100);
    const since = Date.now() - 100;
    const seen = [(await http('PUT', '/auth/v1/user', { email: next }, token)).status];
    for (const e of [email, next]) {
      const { status, body } = await http('POST', '/auth/v1/verify', { type: 'email_change', email: e, token: codeIn(await mailTo(e, since)) });
      seen.push(status, Object.keys(body).sort());
    }
    replies.push(seen);
    assert.equal(await value('select count(*)::int from auth.users where email = $1', [next]), 1);
    assert.equal((await locksOf([email])).length, lowered ? 1 : 0);
  }
  assert.deepEqual(replies[0], replies[1]);
});

test('an adult, a teen by their own word, and someone lowered only afterwards can use an earlier address again', async () => {
  const [grown, young, later] = [await adult('Grown'), await teen('Young'), await adult('Later')];
  for (const who of [grown, young, later]) {
    const next = await move(who);
    if (who === later) await rpc(who, 'apply_age_signal', { p_max_age: 15 });
    await rpc(withCode(who), 'delete_my_account');
    assert.deepEqual(await locksOf([who.email]), []);
    assert.equal((await comeBack(who, 30)).profile.age_band, 'adult');
    assert.equal((await locksOf([next])).length, who === later ? 1 : 0);
  }
});

test('an accepted appeal, a birthday and the guardian’s deletion lift the locks on all earlier addresses, and only those of that account', async () => {
  const [guardian, stranger] = [await adult('Guardian'), await adult('Stranger')];
  await rpc(stranger, 'apply_age_signal', { p_max_age: 12 });
  await move(stranger);
  const lowered = async (name, p_max_age) => {
    const who = await adult(name);
    await rpc(who, 'apply_age_signal', { p_max_age });
    return { who, used: [who.email, await move(who), await move(who)] };
  };
  const birthday = async (who) => {
    await sql('update private.profiles set band_changes_on = private.utc_day(now()) where id = $1', [who.id]);
    await account(who).catch(() => undefined); // the next call moves them on
  };

  const appeal = await lowered('Appeal', 12);
  const { id } = await rpc(appeal.who, 'submit_appeal', { p_text: 'I am an adult' });
  await rpc('service_role', 'mod_decide_appeal', { p_id: id, p_moderator: 'maya', p_uphold: false });
  await sql('delete from private.audit where appeal_id = $1', [id]);
  assert.deepEqual(await locksOf(appeal.used), []);

  const older = await lowered('Older', 12);
  await birthday(older.who);
  assert.deepEqual((await locksOf(older.used)).map((l) => l.max_band), ['teen', 'teen'], '13 now, still not the adult they said');
  await rpc(older.who, 'apply_age_signal', { p_max_age: 12 });
  assert.deepEqual((await locksOf(older.used)).map((l) => l.max_band), ['child', 'child']);
  const grown = await lowered('Grown', 15);
  await birthday(grown.who);
  assert.deepEqual(await locksOf(grown.used), []);

  const kid = await child(guardian);
  const used = [kid.email, await move(kid)];
  assert.equal((await locksOf(used)).length, 1);
  await rpc(withCode(guardian), 'child_delete', { p_child_id: kid.id });
  assert.deepEqual(await locksOf(used), []);

  assert.deepEqual(await locksOf([stranger.email]), [{ max_band: 'child', user_id: stranger.id }]);
});

test('a stricter lock that another account left on an address stays when the next one passes through', async () => {
  const [left, next] = [await adult('Left'), await adult('Next')];
  await rpc(left, 'apply_age_signal', { p_max_age: 12 });
  await rpc(withCode(left), 'delete_my_account');
  await rpc(next, 'apply_age_signal', { p_max_age: 15 });
  await sql('update auth.users set email = $2 where id = $1', [next.id, left.email]);
  await move(next);
  await sql('update private.profiles set band_changes_on = private.utc_day(now()) where id = $1', [next.id]);
  assert.equal((await account(next)).profile.age_band, 'adult');
  assert.deepEqual(await locksOf([left.email, next.email]), [{ max_band: 'child', user_id: null }]);
});

test('an address that changes while the account is being deleted is locked as well', async () => {
  const who = await adult('Hasty');
  await rpc(who, 'apply_age_signal', { p_max_age: 15 });
  const next = address();
  const { error } = await race('service_role', async (t) => { await t.admin(); await t.query('update auth.users set email = $2 where id = $1', [who.id, next]); },
    withCode(who), (t) => t.rpc('delete_my_account'));
  assert.equal(error, undefined);
  assert.deepEqual((await locksOf([who.email, next])).map((l) => l.max_band), ['teen', 'teen']);
});

const changeAddress = (who, next) => async (t) => { await t.admin(); await t.query('update auth.users set email = $2 where id = $1', [who.id, next]); };

test('an address that changes while an appeal is accepted, or a birthday settled, leaves no lock behind', async () => {
  for (const how of ['appeal', 'birthday']) {
    const who = await adult('Settled');
    await rpc(who, 'apply_age_signal', { p_max_age: how === 'appeal' ? 12 : 15 });
    let first;
    if (how === 'appeal') {
      const { id } = await rpc(who, 'submit_appeal', { p_text: 'I am an adult' });
      first = ['service_role', (t) => t.rpc('mod_decide_appeal', { p_id: id, p_moderator: 'maya', p_uphold: false })];
    } else {
      await sql('update private.profiles set band_changes_on = private.utc_day(now()) where id = $1', [who.id]);
      first = [who, (t) => t.rpc('sync_account')];
    }
    const next = address();
    const { error } = await race(...first, 'service_role', changeAddress(who, next));
    assert.equal(error, undefined);
    assert.equal(await value('select email from auth.users where id = $1', [who.id]), next);
    assert.deepEqual(await locksOf([who.email, next]), [], how);
    if (how === 'appeal') await sql(`delete from private.audit where appeal_id in (select id from private.appeals where user_id = $1)`, [who.id]);
  }
});

test('changing the address and whatever else changes the account wait for each other, never in a circle', async () => {
  const guardian = await adult('Guardian');
  const birthday = (who) => sql('update private.profiles set band_changes_on = private.utc_day(now()) where id = $1', [who.id]);
  const childSafety = (id) => (t) => t.rpc('report', { p_user_id: id, p_letter_id: null, p_reason: 'child_safety', p_details: '' });
  // Who changes the address, who acts, and how.
  const ways = {
    'report child_safety': async () => {
      const [by, who] = [await adult('By'), await adult('About')];
      await connect(by, who);
      return [who, by, childSafety(who.id)];
    },
    'report child_safety about a request': async () => {
      const [by, who] = [await adult('By'), await adult('About')];
      return [who, by, childSafety(await ask(who, by))];
    },
    'report child_safety on the birthday of whoever reports': async () => {
      const [by, who] = [await teen('By'), await teen('About')];
      await connect(by, who);
      await birthday(by);
      return [who, by, childSafety(who.id)];
    },
    'delete_my_account on a birthday': async () => { const who = await teen('One'); await birthday(who); return [who, withCode(who), (t) => t.rpc('delete_my_account')]; },
    'apply_age_signal on a birthday': async () => { const who = await teen('One'); await birthday(who); return [who, who, (t) => t.rpc('apply_age_signal', { p_max_age: 15 })]; },
    // A guardian whom the store called 17 a year ago.
    "child_delete on the guardian's birthday": async () => {
      const young = await adult('Guardian');
      const who = await child(young);
      await rpc(young, 'apply_age_signal', { p_max_age: 17 });
      await birthday(young);
      return [who, withCode(young), (t) => t.rpc('child_delete', { p_child_id: who.id })];
    },
    'purge_expired, unused for a year and consent lost unnoticed': async () => {
      const who = await child(guardian);
      await revoke(guardian, who.id);
      await sql(`update private.profiles set consent_lost_at = null, created_at = now() - interval '13 months' where id = $1`, [who.id]);
      await sql('delete from auth.sessions where user_id = $1', [who.id]);
      await sql('update auth.users set last_sign_in_at = null where id = $1', [who.id]);
      return [who, 'service_role', (t) => t.rpc('purge_expired')];
    },
    delete_my_account: async () => { const who = await adult('One'); return [who, withCode(who), (t) => t.rpc('delete_my_account')]; },
    apply_age_signal: async () => { const who = await adult('One'); return [who, who, (t) => t.rpc('apply_age_signal', { p_max_age: 15 })]; },
    purge_expired: async () => {
      const who = await child(guardian);
      await revoke(guardian, who.id);
      await sql(`update private.profiles set consent_lost_at = now() - interval '31 days' where id = $1`, [who.id]);
      return [who, 'service_role', (t) => t.rpc('purge_expired')];
    },
  };
  const circles = [];
  for (const [name, prepare] of Object.entries(ways)) {
    const [who, actor, act] = await prepare();
    const [holder, a, b] = [await transaction(), await transaction(), await transaction()];
    try {
      // Both wait for the profile, the other action first in line. Then they are let go.
      await holder.query('select 1 from private.profiles where id = $1 for no key update', [who.id]);
      await a.as(actor);
      const one = act(a).then(() => null, (e) => e.message);
      await untilBlocked(a.client);
      const two = changeAddress(who, address())(b).then(() => null, (e) => e.message);
      await untilBlocked(b.client);
      await holder.commit();
      const first = await one;
      await (first ? a.rollback() : a.commit());
      const second = await two;
      if (!second) await b.commit();
      if (first || second) circles.push(`${name}: ${first ?? second}`);
    } finally { await Promise.all([holder, a, b].map((t) => t.rollback())); }
  }
  assert.deepEqual(circles, []);
});

test('settling a birthday does not lock friends out of order', async () => {
  const pair = [await teen('One'), await teen('Two')].sort((x, y) => (x.id < y.id ? -1 : 1));
  const [friend, who] = pair;
  const connection = await connect(friend, who);
  await sql('update private.profiles set band_changes_on = private.utc_day(now()) where id = $1', [who.id]);
  const [holder, a, b] = [await transaction(), await transaction(), await transaction()];
  try {
    await holder.query('select 1 from private.profiles where id = $1 for no key update', [friend.id]);
    await a.as(friend);
    await b.as(who);
    const one = a.rpc('send_letter', letterArgs(connection)).then(() => a.commit(), (e) => a.rollback().then(() => e.message));
    await untilBlocked(a.client);
    const two = b.rpc('send_letter', letterArgs(connection)).then(() => b.commit(), (e) => b.rollback().then(() => e.message));
    await untilBlocked(b.client);
    await holder.commit();
    assert.deepEqual([await one, await two].filter((x) => typeof x === 'string'), []);
  } finally { await Promise.all([holder, a, b].map((t) => t.rollback())); }
});
