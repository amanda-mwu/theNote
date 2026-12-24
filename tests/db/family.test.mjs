// Children, guardians and consent.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  acceptGuardian, account, adult, answer, ask, born, child, connect, createProfile, fails, grantedConsent, letterArgs, question, rpc, send, setState, signUp, sql,
  sync, teen, transaction, uuid, value, withCode,
} from './helpers.mjs';

const enroll = (guardian, consent, email, name = 'Kid') =>
  rpc(guardian, 'child_enroll', { p_consent_id: consent, p_email: email, p_display_name: name });

test('enrolment: consent first, a 12-year-old joins with the enrolled address only, and no address is stored', async () => {
  const guardian = await adult('Guardian');
  const kid = await signUp('kid');
  const { consent_id: pending, mode, url } = await rpc(guardian, 'consent_start', { p_notice_version: ' notice-3 ' });
  assert.deepEqual([mode, url], ['test', null]);
  assert.equal(await value('select notice_version from private.consents where id = $1', [pending]), 'notice-3');
  assert.deepEqual(await rpc(guardian, 'consent_status', { p_consent_id: pending }), { status: 'pending' });
  await fails('consent_required', enroll(guardian, pending, kid.email));
  await fails('empty_text', rpc(guardian, 'consent_start', { p_notice_version: null }));
  await fails('too_long', rpc(guardian, 'consent_start', { p_notice_version: 'x'.repeat(51) }));

  const consent = await grantedConsent(guardian);
  const { enrollment_id, pairing_code } = await enroll(guardian, consent, ` ${kid.email.toUpperCase()} `, 'Kit');
  assert.deepEqual(await enroll(guardian, consent, kid.email, 'Kit'), { enrollment_id, pairing_code }, 'the same again is harmless');
  const stored = JSON.stringify([await sql('select * from private.enrollments where id = $1', [enrollment_id]), await sql('select * from private.consents where id = $1', [consent])]);
  assert.ok(!stored.toLowerCase().includes(kid.email));
  assert.deepEqual((await account(guardian)).children.map(({ enrollment_id: e, child_id, display_name, status }) => [e, child_id, display_name, status]),
    [[enrollment_id, null, 'Kit', 'invited']]);

  assert.deepEqual(await rpc(kid, 'my_status'), { state: 'child_enrolled', min_app_version: '0.0.0', display_name: 'Kit', children: [],
    enrollments: [{ enrollment_id, guardian_name: 'Guardian', guardian_email_hint: `${guardian.email.slice(0, 2)}•••@example.com`, display_name: 'Kit' }] });
  const other = await signUp('other');
  await fails('guardian_required', createProfile(other, 'Other', born(12)));
  await fails('guardian_required', createProfile(other, 'Other', born(12), enrollment_id));
  await fails('guardian_required', createProfile(kid, 'Kit', born(12)));
  const s = await createProfile(kid, 'Kit', born(12), enrollment_id);
  assert.deepEqual([s.profile.age_band, s.profile.note_id, s.guardian], ['child', null, { display_name: 'Guardian', sharing_enabled: true }]);
  const [c] = (await account(guardian)).children;
  assert.deepEqual([c.child_id, c.status, c.sharing_enabled], [kid.id, 'active', true]);

  await fails('invalid_input', enroll(guardian, consent, 'sibling@example.com'));
  await fails('not_allowed', rpc(kid, 'request_by_note_id', { p_note_id: guardian.noteId }));
});

test('nobody can be their own guardian or approve for themselves', async () => {
  const guardian = await adult('Guardian');
  const consent = await grantedConsent(guardian);
  await fails('not_allowed', enroll(guardian, consent, guardian.email.toUpperCase()));
  for (const bad of ['', 'x', 'a@b', 'a b@example.com', null]) await fails('invalid_input', enroll(guardian, consent, bad));
  const kid = await child(guardian);
  const request = await ask(kid, await adult('Friend'));
  for (const [fn, args] of [['consent_start', { p_notice_version: '1' }], ['consent_test_approve', { p_consent_id: consent }],
    ['child_decide_request', { p_request_id: request, p_approve: true }], ['child_set_sharing', { p_child_id: kid.id, p_enabled: true }],
    ['child_enroll', { p_consent_id: consent, p_email: kid.email, p_display_name: 'Me' }]]) {
    await fails('not_allowed', rpc(kid, fn, args));
  }
  // Another adult cannot approve either, not even the person who wants to connect.
  const friend = await adult('Pushy');
  const second = await ask(friend, kid);
  await fails('not_found', rpc(friend, 'child_decide_request', { p_request_id: second, p_approve: true }));
});

test('a child connects only when the other person, or the child, and the guardian agree, in any order', async () => {
  const guardian = await adult('Guardian');
  const kid = await child(guardian, 'Kid');
  const [f1, f2, f3, f4] = await Promise.all([adult('Fa'), teen('Fb'), adult('Fc'), adult('Fd')]);
  const active = async () => (await account(kid)).connections.map((c) => c.display_name).sort();

  // The child redeems; the friend accepts; then the guardian.
  const one = await ask(kid, f1);
  assert.deepEqual(await rpc(f1, 'accept_request', { p_id: one }), { ok: true, needs_guardian: false });
  assert.deepEqual([await active(), (await account(f1)).connections, (await account(f1)).requests_in], [[], [], []]);
  const [child1] = (await account(guardian)).children;
  assert.deepEqual(child1.pending.map((p) => [p.id, p.display_name, p.other_is_adult]), [[one, 'Fa', true]]);
  await rpc(guardian, 'child_decide_request', { p_request_id: one, p_approve: true });
  assert.deepEqual(await active(), ['Fa']);

  // Somebody redeems the child's code; the guardian approves before the child accepts.
  const two = await ask(f2, kid);
  assert.equal((await account(kid)).requests_in[0].other_is_adult, false);
  await rpc(guardian, 'child_decide_request', { p_request_id: two, p_approve: true });
  assert.deepEqual(await active(), ['Fa']);
  assert.deepEqual(await rpc(kid, 'accept_request', { p_id: two }), { ok: true, needs_guardian: false });
  assert.deepEqual(await active(), ['Fa', 'Fb']);

  // The child accepts first and is told to wait; the guardian says no; nobody outside notices.
  const three = await ask(f3, kid);
  assert.deepEqual(await rpc(kid, 'accept_request', { p_id: three }), { ok: true, needs_guardian: true });
  await rpc(guardian, 'child_decide_request', { p_request_id: three, p_approve: false });
  await fails('not_found', rpc(guardian, 'child_decide_request', { p_request_id: three, p_approve: true }));
  assert.deepEqual([await active(), (await account(f3)).requests_out.length], [['Fa', 'Fb'], 1]);

  // A code the guardian made for the child.
  const { code } = await rpc(guardian, 'child_create_invitation', { p_child_id: kid.id });
  await rpc(f4, 'redeem_invitation', { p_code: code });
  assert.equal((await account(kid)).requests_in[0].display_name, 'Fd');

  const { connections } = (await account(guardian)).children[0];
  assert.deepEqual(Object.keys(connections[0]).sort(), ['avatar', 'display_name', 'id']);
  await rpc(guardian, 'child_remove_connection', { p_child_id: kid.id, p_connection_id: connections[0].id });
  assert.deepEqual(await active(), ['Fb']);
});

test('two children of different guardians need both guardians', async () => {
  const [g1, g2] = await Promise.all([adult('Ga'), adult('Gb')]);
  const [k1, k2] = [await child(g1, 'Ka'), await child(g2, 'Kb')];
  const id = await ask(k1, k2);
  await rpc(k2, 'accept_request', { p_id: id });
  await rpc(g1, 'child_decide_request', { p_request_id: id, p_approve: true });
  assert.deepEqual((await account(k1)).connections, []);
  await rpc(g2, 'child_decide_request', { p_request_id: id, p_approve: true });
  assert.equal((await account(k1)).connections.length, 1);
});

test('pausing stops the child from writing, not from reading', async () => {
  const guardian = await adult('Guardian');
  const [kid, friend] = [await child(guardian), await adult('Friend')];
  const id = await connect(kid, friend, guardian);
  await rpc(guardian, 'child_set_sharing', { p_child_id: kid.id, p_enabled: false });
  const q = await question(friend, id);
  await fails('sharing_paused', rpc(kid, 'send_letter', letterArgs(id)));
  await fails('sharing_paused', answer(kid, q.id));
  assert.equal((await sync(kid)).letters.length, 1);
  assert.equal((await account(kid)).guardian.sharing_enabled, false);
  await rpc(guardian, 'child_set_sharing', { p_child_id: kid.id, p_enabled: true });
  await answer(kid, q.id);
});

test('withdrawing consent ends access and connections; reporting still works; a new consent restores access', async () => {
  const guardian = await adult('Guardian');
  const [kid, friend] = [await child(guardian), await adult('Friend')];
  const id = await connect(kid, friend, guardian);
  const letter = await send(friend, id);
  const invitation = await rpc(kid, 'create_invitation');
  const open = await ask(await adult('Late'), kid);
  await rpc(guardian, 'child_revoke_consent', { p_child_id: kid.id });
  await rpc(guardian, 'child_revoke_consent', { p_child_id: kid.id });

  assert.equal((await rpc(kid, 'my_status')).state, 'consent_required');
  await fails('consent_required', sync(kid));
  await fails('not_connected', rpc(friend, 'send_letter', letterArgs(id)));
  await fails('invalid_code', rpc(friend, 'redeem_invitation', { p_code: invitation.code }));
  await fails('not_found', rpc(guardian, 'child_decide_request', { p_request_id: open, p_approve: true }));
  await fails('consent_required', rpc(guardian, 'child_create_invitation', { p_child_id: kid.id }));
  await rpc(kid, 'report', { p_user_id: friend.id, p_letter_id: letter.id, p_reason: 'harassment', p_details: '' });
  assert.equal((await account(guardian)).children[0].status, 'consent_revoked');
  assert.deepEqual(await rpc(guardian, 'consent_status', { p_consent_id: kid.consent }), { status: 'revoked' });
  await fails('consent_required', enroll(guardian, kid.consent, kid.email));

  await enroll(guardian, await grantedConsent(guardian), kid.email);
  const s = await account(kid);
  assert.deepEqual([s.connections.length, s.connections[0].active], [1, false]);
  assert.equal(await value('select consent_lost_at from private.profiles where id = $1', [kid.id]), null);
});

test('test consent is worth nothing in production', async () => {
  const guardian = await adult('Guardian');
  const kid = await child(guardian);
  const joining = await signUp('joining');
  const { enrollment_id } = await enroll(guardian, await grantedConsent(guardian), joining.email, 'Joining');
  const { consent_id: pending } = await rpc(guardian, 'consent_start', { p_notice_version: '1' });

  const t = await transaction();
  const attempt = async (who, run) => {
    await t.query('savepoint s');
    await t.as(who);
    try { return await run(); } finally { await t.query('rollback to savepoint s'); }
  };
  try {
    await t.query(`update private.settings set environment = 'production'`);
    assert.equal((await attempt(kid, () => t.rpc('my_status'))).state, 'consent_required');
    await fails('consent_required', attempt(kid, () => t.rpc('sync_letters')));
    assert.equal((await attempt(joining, () => t.rpc('my_status'))).state, 'needs_profile');
    await fails('guardian_required', attempt(joining, () => t.rpc('create_profile',
      { p_display_name: 'J', p_avatar: 'fox', p_birth_month: born(12), p_terms_version: '2026-12-1', p_enrollment_id: enrollment_id })));
    await fails('not_allowed', attempt(guardian, () => t.rpc('consent_test_approve', { p_consent_id: pending })));
    await t.query('savepoint without_settings');
    await t.query('delete from private.settings');
    await fails('not_allowed', attempt(guardian, () => t.rpc('consent_test_approve', { p_consent_id: pending })));
    await t.query('rollback to savepoint without_settings');
    assert.equal((await attempt(guardian, () => t.rpc('consent_start', { p_notice_version: '1' }))).mode, 'unavailable');
    await fails('invalid_input', attempt('service_role', () => t.rpc('consent_record',
      { p_consent_id: pending, p_provider: 'test', p_provider_ref: 'x', p_granted: true })));
    const hook = (email) => t.query('select app.before_user_created($1) as r', [{ user: { email, user_metadata: { age_band: 'child' } } }]);
    assert.ok((await hook(joining.email))[0].r.error);

    // A live provider makes it work.
    await t.query(`update private.settings set consent_provider = 'acme', consent_url = 'https://consent.example/{consent_id}'`);
    const live = await attempt(guardian, () => t.rpc('consent_start', { p_notice_version: '1' }));
    assert.deepEqual([live.mode, live.url], ['live', `https://consent.example/${live.consent_id}`]);
    await t.as('service_role');
    await fails('invalid_input', attempt('service_role', () => t.rpc('consent_record',
      { p_consent_id: pending, p_provider: 'other', p_provider_ref: 'x', p_granted: true })));
    await t.as('service_role');
    assert.deepEqual(await t.rpc('consent_record', { p_consent_id: pending, p_provider: 'acme', p_provider_ref: uuid(), p_granted: true }), { status: 'granted' });
    await t.as(guardian);
    await t.rpc('child_enroll', { p_consent_id: pending, p_email: kid.email, p_display_name: 'Kid' });
    await t.as(kid);
    assert.equal((await t.rpc('my_status')).state, 'active');
  } finally { await t.rollback(); }
  assert.equal(await value('select environment from private.settings'), 'development');
});

test('the consent webhook: decided once, no reuse of a reference, a later "no" withdraws', async () => {
  const guardian = await adult('Guardian');
  const record = (id, ref, granted) => rpc('service_role', 'consent_record',
    { p_consent_id: id, p_provider: 'acme', p_provider_ref: ref, p_granted: granted });
  const start = async () => (await rpc(guardian, 'consent_start', { p_notice_version: '1' })).consent_id;
  const [one, two] = [await start(), await start()];
  const ref = uuid();
  assert.deepEqual(await record(one, ref, true), { status: 'granted' });
  assert.deepEqual(await record(one, ref, true), { status: 'granted' });
  await fails('invalid_input', record(two, ref, true));
  assert.deepEqual(await record(two, uuid(), false), { status: 'declined' });
  assert.deepEqual(await record(two, uuid(), true), { status: 'declined' });
  await fails('not_found', record(uuid(), uuid(), true));
  await fails('not_found', rpc(guardian, 'consent_test_approve', { p_consent_id: two }));

  const kid = await signUp('kid');
  const { enrollment_id } = await enroll(guardian, one, kid.email);
  await createProfile(kid, 'Kid', born(12), enrollment_id);
  await connect(kid, guardian, guardian);
  assert.deepEqual(await record(one, ref, false), { status: 'revoked' });
  assert.equal((await rpc(kid, 'my_status')).state, 'consent_required');
  assert.equal((await account(guardian)).connections.length, 0);
});

test('the guardian’s export holds what the child wrote and nothing others wrote', async () => {
  const guardian = await adult('Guardian');
  const [kid, friend] = [await child(guardian), await adult('Friend')];
  const id = await connect(kid, friend, guardian);
  await send(kid, id, { p_body: 'written by the child' });
  await send(friend, id, { p_body: 'private words of the friend' });
  await answer(kid, (await question(friend, id, 'question of the friend')).id, 'answer by the child');
  await answer(friend, (await question(kid, id, 'question by the child')).id, 'reply of the friend');
  await fails('reauth_required', rpc(guardian, 'child_export', { p_child_id: kid.id }));
  await fails('reauth_required', rpc(withCode(guardian, 11), 'child_export', { p_child_id: kid.id }));
  const data = await rpc(withCode(guardian), 'child_export', { p_child_id: kid.id });
  assert.deepEqual(Object.keys(data).sort(), ['answers', 'appeals', 'connections', 'email', 'exported_at', 'letters', 'preferences',
    'profile', 'sessions']);
  assert.ok(!('stamp' in data.preferences));
  assert.deepEqual(data.letters.map((l) => l.body), ['written by the child', 'question by the child']);
  assert.deepEqual(data.answers.map((l) => l.body), ['answer by the child']);
  assert.ok(!JSON.stringify(data).includes('of the friend'));
  for (let i = 0; i < 4; i += 1) await rpc(withCode(guardian), 'child_export', { p_child_id: kid.id });
  await fails('rate_limited', rpc(withCode(guardian), 'child_export', { p_child_id: kid.id }));
});

test('deleting a child, joined or only invited; the consent cannot be used again but its record stays', async () => {
  const guardian = await adult('Guardian');
  const [kid, friend] = [await child(guardian), await adult('Friend')];
  const letter = await send(kid, await connect(kid, friend, guardian));
  await fails('reauth_required', rpc(guardian, 'child_delete', { p_child_id: kid.id }));
  assert.equal((await rpc(kid, 'my_status')).state, 'active');
  await rpc(withCode(guardian), 'child_delete', { p_child_id: kid.id });
  assert.equal(await value('select count(*)::int from auth.users where id = $1', [kid.id]), 0);
  assert.deepEqual((await sync(friend)).removed, [letter.id]);
  assert.deepEqual((await account(guardian)).children, []);
  assert.deepEqual(await sql('select status, ended_at is not null as ended from private.consents where id = $1', [kid.consent]), [{ status: 'granted', ended: true }]);
  await fails('consent_required', enroll(guardian, kid.consent, 'again@example.com'));

  const { enrollment_id } = await enroll(guardian, await grantedConsent(guardian), `${uuid()}@example.com`);
  await fails('reauth_required', rpc(guardian, 'child_delete', { p_child_id: enrollment_id }));
  await rpc(withCode(guardian), 'child_delete', { p_child_id: enrollment_id });
  assert.deepEqual((await account(guardian)).children, []);
});

test('a guardian who deletes the account or is suspended has withdrawn consent', async () => {
  const [g1, g2, reporter] = await Promise.all([adult('Ga'), adult('Gb'), adult('Reporter')]);
  const [k1, k2] = [await child(g1, 'Ka'), await child(g2, 'Kb')];
  const [f1, f2] = await Promise.all([adult('Fa'), adult('Fb')]);
  await connect(k1, f1, g1);
  await connect(k2, f2, g2);
  await rpc(withCode(g1), 'delete_my_account');
  await connect(reporter, g2);
  const { id } = await rpc(reporter, 'report', { p_user_id: g2.id, p_letter_id: null, p_reason: 'threat', p_details: '' });
  await rpc('service_role', 'mod_act', { p_report_id: id, p_moderator: 'mod', p_action: 'suspend', p_note: null });
  for (const [kid, friend] of [[k1, f1], [k2, f2]]) {
    assert.equal((await rpc(kid, 'my_status')).state, 'consent_required');
    assert.deepEqual((await account(friend)).connections, []);
    assert.ok(await value('select consent_lost_at from private.profiles where id = $1', [kid.id]));
  }
  assert.equal(await value('select status from private.consents where id = $1', [k1.consent]), 'revoked', 'the record outlives the guardian');
  // Another guardian can take over with a consent of their own.
  const { enrollment_id } = await enroll(f1, await grantedConsent(f1), k1.email);
  assert.deepEqual(await rpc(k1, 'my_status'), { state: 'consent_required', min_app_version: '0.0.0', display_name: null, children: [],
    enrollments: [{ enrollment_id, guardian_name: 'Fa', guardian_email_hint: `${f1.email.slice(0, 2)}•••@example.com`, display_name: 'Kid' }] });
  assert.deepEqual(await acceptGuardian(k1, enrollment_id), { ok: true });
  assert.equal((await rpc(k1, 'my_status')).state, 'active');
});

test('a child may delete and archive like anyone else', async () => {
  const guardian = await adult('Guardian');
  const kid = await child(guardian);
  const l = await send(guardian, await connect(kid, guardian, guardian));
  await setState(kid, l.id, { archived: true });
  await rpc(withCode(kid), 'delete_my_account');
  assert.deepEqual((await account(guardian)).children, []);
});
