// Sign-up, ages, profile, preferences, sessions, terms and the store age signal.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  acceptGuardian, account, addSession, adult, ask, born, child, connect, createProfile, fails, race, rpc, send, signUp, sql, teen, TERMS, transaction, value,
} from './helpers.mjs';

const utcToday = new Date().toISOString().slice(0, 10);
const band = (birth, today) => sql('select band, changes_on::text as on from private.band_for($1, $2)', [birth, today]).then((r) => ({ ...r[0] }));

test('ages: the birthday is the first day of the following month', async () => {
  assert.deepEqual(await band('2008-06', '2026-06-30'), { band: 'teen', on: '2026-07-01' });
  assert.deepEqual(await band('2008-06', '2026-07-01'), { band: 'adult', on: null });
  assert.deepEqual(await band('2013-06', '2026-06-30'), { band: 'child', on: '2026-07-01' });
  assert.deepEqual(await band('2013-06', '2026-07-01'), { band: 'teen', on: '2031-07-01' });
  assert.deepEqual(await band('2013-12', '2026-01-01'), { band: 'child', on: '2027-01-01' });
  await fails('age_ineligible', band('2014-06', '2026-06-30'));
  assert.equal((await band('2014-06', '2026-07-01')).band, 'child');
  await fails('age_ineligible', band('2026-06', '2026-06-30'));
  for (const bad of ['2026-07', '2008-13', '2008-00', '2008-6', '08-06', '', null, '1800-01', '1900-01', '2008-06-01']) {
    await fails('invalid_input', band(bad, '2026-06-30'));
  }
});

test('create_profile: adult gets a Note ID, starter stamps and default preferences; the birth month is not kept', async () => {
  const user = await signUp('new');
  assert.deepEqual(await rpc(user, 'my_status'), { state: 'needs_profile', min_app_version: '0.0.0', display_name: null, enrollments: [], children: [] });
  await fails('no_profile', account(user));
  const a = await createProfile(user, '  Zoe\u0301 ', born(30));
  assert.equal(a.profile.display_name, 'Zo\u00e9');
  assert.match(a.profile.note_id, /^NOTE-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$/);
  assert.equal(a.profile.note_id_lookup, true);
  assert.equal(a.profile.terms_version, TERMS);
  assert.deepEqual(a.stamps.unlocked.map((s) => s.stamp), ['heart', 'sprout', 'moon']);
  assert.deepEqual(a.preferences, { theme: 'system', stationery: 'meadow', envelope: 'classic', stamp: 'heart', seal: 'flower',
    animations: true, haptics: true, celebrations: true });
  assert.deepEqual(Object.keys(a).sort(), ['blocked', 'children', 'connections', 'guardian', 'invitations', 'notices', 'preferences', 'profile',
    'recovery_waiting', 'reports', 'requests_in', 'requests_out', 'stamps']);
  await fails('profile_exists', createProfile(user, 'Again', born(30)));
  await fails('profile_exists', rpc(user, 'discard_signup'));
  assert.deepEqual(await rpc(user, 'my_status'), { state: 'active', min_app_version: '0.0.0', display_name: null, enrollments: [], children: [] });
  const stored = JSON.stringify(await sql('select * from private.profiles where id = $1', [user.id]));
  assert.ok(!stored.includes(born(30)));
});

test('create_profile refuses under 12, 12 without a guardian, old terms and disguised names', async () => {
  const user = await signUp('young');
  const make = (extra) => rpc(user, 'create_profile', { p_display_name: 'Name', p_avatar: 'fox', p_birth_month: born(20), p_terms_version: TERMS, ...extra });
  await fails('age_ineligible', make({ p_birth_month: born(11) }));
  await fails('guardian_required', make({ p_birth_month: born(12) }));
  await fails('invalid_input', make({ p_terms_version: '2020-01-1' }));
  await fails('invalid_input', make({ p_avatar: 'dragon' }));
  await fails('empty_text', make({ p_display_name: ' \u200b ' }));
  await fails('too_long', make({ p_display_name: 'x'.repeat(41) }));
  await fails('invalid_input', make({ p_display_name: 'two\nlines' }));
  await fails('invalid_input', make({ p_display_name: 'evil\u202eeman' }));
  await fails('content_blocked', make({ p_display_name: 'KYS' }));
  assert.equal(await value('select count(*)::int from private.profiles where id = $1', [user.id]), 0);
  await rpc(user, 'discard_signup');
  assert.equal(await value('select count(*)::int from auth.users where id = $1', [user.id]), 0);
  await fails('not_signed_in', rpc(user, 'my_status'));
});

test('teens have no Note ID and cannot look anyone up', async () => {
  const [t, a] = await Promise.all([teen(), adult()]);
  const { profile } = await account(t);
  assert.deepEqual([profile.age_band, profile.note_id, profile.note_id_lookup], ['teen', null, false]);
  await fails('not_allowed', rpc(t, 'request_by_note_id', { p_note_id: a.noteId }));
  await fails('not_allowed', rpc(t, 'rotate_note_id'));
  await fails('not_allowed', rpc(t, 'set_note_id_lookup', { p_enabled: true }));
  await fails('not_allowed', rpc(t, 'consent_start', { p_notice_version: '1' }));
});

test('discarding a sign-up while its profile is being created keeps the profile', async () => {
  const user = await signUp('racer');
  const other = await addSession(user);
  const r = await race(
    user, (t) => t.rpc('create_profile', { p_display_name: 'Racer', p_avatar: 'fox', p_birth_month: born(30), p_terms_version: TERMS }),
    other, (t) => t.rpc('discard_signup'));
  assert.equal(r.error?.message, 'profile_exists');
  assert.equal((await rpc(user, 'my_status')).state, 'active');
});

test('profile, Note ID and preferences', async () => {
  const a = await adult();
  await rpc(a, 'update_profile', { p_display_name: 'Renamed', p_avatar: 'owl' });
  const { note_id } = await rpc(a, 'rotate_note_id');
  assert.notEqual(note_id, a.noteId);
  await rpc(a, 'set_note_id_lookup', { p_enabled: false });
  await rpc(a, 'set_preferences', { p_patch: { theme: 'dark', haptics: false, stamp: 'moon' } });
  await fails('stamp_locked', rpc(a, 'set_preferences', { p_patch: { stamp: 'golden' } }));
  for (const bad of [{ theme: 'neon' }, { haptics: 'no' }, { theme: null }, { user_id: a.id }, { unknown: 1 }, ['theme'], 'x']) {
    await fails('invalid_input', rpc(a, 'set_preferences', { p_patch: JSON.stringify(bad) }));
  }
  const s = await account(a);
  assert.deepEqual([s.profile.display_name, s.profile.avatar, s.profile.note_id, s.profile.note_id_lookup], ['Renamed', 'owl', note_id, false]);
  assert.deepEqual([s.preferences.theme, s.preferences.haptics, s.preferences.stamp, s.preferences.animations], ['dark', false, 'moon', true]);
});

test('accept_terms takes only the current version', async () => {
  const a = await adult();
  await sql(`update private.profiles set terms_version = 'old', terms_accepted_at = '2020-01-01' where id = $1`, [a.id]);
  assert.equal((await account(a)).profile.terms_version, 'old');
  await fails('invalid_input', rpc(a, 'accept_terms', { p_terms_version: 'old' }));
  await rpc(a, 'accept_terms', { p_terms_version: TERMS });
  assert.equal((await account(a)).profile.terms_version, TERMS);
  assert.ok(await value(`select terms_accepted_at > now() - interval '1 minute' from private.profiles where id = $1`, [a.id]));
});

test('sessions: listed without other people’s, current marked, others revoked', async () => {
  const [a, b] = await Promise.all([adult(), adult()]);
  const phone = await addSession(a);
  await sql(`update auth.sessions set user_agent = 'Phone', refreshed_at = '2026-01-02 03:04:05' where id = $1`, [phone.session]);
  const list = await rpc(a, 'list_sessions');
  assert.equal(list.length, 2);
  assert.deepEqual([list[0].id, list[0].current], [a.session, true]);
  assert.deepEqual([list[1].user_agent, list[1].last_used_at, list[1].current], ['Phone', '2026-01-02T03:04:05.000Z', false]);
  await rpc(a, 'revoke_other_sessions');
  await fails('not_signed_in', account(phone));
  assert.equal((await rpc(a, 'list_sessions')).length, 1);
  assert.equal((await rpc(b, 'list_sessions')).length, 1);
});

test('bands move on by themselves: teen to adult, child to teen, and child straight to adult', async () => {
  const t = await teen();
  await sql('update private.profiles set band_changes_on = $2 where id = $1', [t.id, utcToday]);
  let p = (await account(t)).profile;
  assert.equal(p.age_band, 'adult');
  assert.match(p.note_id, /^NOTE-/);
  assert.equal(p.note_id_lookup, false, 'lookup is a choice, so it starts switched off');

  const guardian = await adult('Guardian');
  const kid = await child(guardian);
  const friend = await adult('Friend');
  const request = await ask(kid, friend);
  await rpc(friend, 'accept_request', { p_id: request });
  assert.equal((await account(kid)).connections.length, 0);
  await sql(`update private.profiles set band_changes_on = ($2::date - 1) where id = $1`, [kid.id, utcToday]);
  const s = await account(kid);
  assert.equal(s.profile.age_band, 'teen');
  assert.equal(s.guardian, null);
  assert.equal(s.connections.length, 1, 'an acceptance that waited for the guardian takes effect');
  assert.equal(await value(`select band_changes_on = $2::date - 1 + interval '5 years' from private.profiles where id = $1`, [kid.id, utcToday]), true);
  assert.deepEqual((await account(guardian)).children, []);
  await fails('not_found', rpc(guardian, 'child_export', { p_child_id: kid.id }));

  const long = await child(guardian, 'Long');
  await sql(`update private.profiles set band_changes_on = $2::date - interval '5 years' where id = $1`, [long.id, utcToday]);
  p = (await account(long)).profile;
  assert.equal(p.age_band, 'adult');
});

test('the store age signal only lowers, and is harmless when repeated', async () => {
  const a = await adult('Lowered');
  const [friend, stranger] = await Promise.all([adult('Friend'), adult('Stranger')]);
  const connection = await connect(a, friend);
  await rpc(stranger, 'request_by_note_id', { p_note_id: a.noteId });
  await rpc(a, 'request_by_note_id', { p_note_id: stranger.noteId });
  assert.equal((await account(stranger)).requests_in.length, 1);

  assert.deepEqual(await rpc(a, 'apply_age_signal', { p_max_age: 40 }), { state: 'active' });
  assert.equal((await account(a)).profile.age_band, 'adult');
  assert.deepEqual(await rpc(a, 'apply_age_signal', { p_max_age: 15 }), { state: 'active' });
  const s = await account(a);
  assert.deepEqual([s.profile.age_band, s.profile.note_id, s.profile.note_id_lookup], ['teen', null, false]);
  assert.equal(s.connections[0].active, true);
  assert.deepEqual(s.requests_in, [], 'a stranger who used the Note ID can no longer be accepted');
  assert.equal((await account(stranger)).requests_in.length, 0);
  assert.equal((await account(stranger)).requests_out.length, 1, 'and is not told');
  await send(a, connection);

  const changes = () => value('select band_changes_on::text from private.profiles where id = $1', [a.id]);
  const first = await changes();
  assert.equal(first, `${Number(utcToday.slice(0, 4)) + 3}${utcToday.slice(4)}`.replace('-02-29', '-02-28'));
  await rpc(a, 'apply_age_signal', { p_max_age: 17 });
  await rpc(a, 'apply_age_signal', { p_max_age: 99 });
  assert.equal(await changes(), first);
  assert.equal((await account(a)).profile.age_band, 'teen');
  for (const bad of [null, -1, 200]) await fails('invalid_input', rpc(a, 'apply_age_signal', { p_max_age: bad }));

  assert.deepEqual(await rpc(a, 'apply_age_signal', { p_max_age: 12 }), { state: 'consent_required' });
  assert.deepEqual(await rpc(a, 'apply_age_signal', { p_max_age: 12 }), { state: 'consent_required' });
  await fails('consent_required', account(a));
  assert.equal((await account(friend)).connections[0].active, false);

  // A guardian who enrols this address takes over once the person agrees, not before.
  const { consent_id } = await rpc(friend, 'consent_start', { p_notice_version: '1' });
  await rpc(friend, 'consent_test_approve', { p_consent_id: consent_id });
  const { enrollment_id } = await rpc(friend, 'child_enroll', { p_consent_id: consent_id, p_email: a.email, p_display_name: 'Lowered' });
  assert.equal((await rpc(a, 'my_status')).state, 'consent_required');
  await acceptGuardian(a, enrollment_id);
  assert.equal((await rpc(a, 'my_status')).state, 'active');
  assert.equal((await account(a)).guardian.display_name, 'Friend');
  assert.deepEqual(await rpc(a, 'apply_age_signal', { p_max_age: 12 }), { state: 'active' });
});

test('a guardian who turns out to be a minor stops being one', async () => {
  const guardian = await adult();
  const kid = await child(guardian);
  await rpc(guardian, 'apply_age_signal', { p_max_age: 17 });
  assert.equal((await rpc(kid, 'my_status')).state, 'consent_required');
});

test('the giving day and all times are UTC, whatever the session time zone', async () => {
  const t = await transaction();
  try {
    await t.query(`set local time zone 'Pacific/Auckland'`);
    const [r] = await t.query(`select private.utc_day('2026-03-01T23:59:59.999Z')::text as before, private.utc_day('2026-03-02T00:00:00Z')::text as after,
      private.iso('2026-03-01T23:59:59.999Z') as iso`);
    assert.deepEqual({ ...r }, { before: '2026-03-01', after: '2026-03-02', iso: '2026-03-01T23:59:59.999Z' });
  } finally { await t.rollback(); }
});
