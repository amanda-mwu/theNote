// Private registration: invited addresses only, adults only. The settings are changed inside transactions that are rolled back, so
// that the other files, which run at the same time, never see them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  adult, born, child, connect, denied, fails, grantedConsent, letterArgs, rpc, signUp, sql, teen, TERMS, transaction, untilBlocked, value,
} from './helpers.mjs';

const REFUSED = { error: { http_code: 403, message: 'This account cannot be created.' } };
const profile = (age, extra = {}) => ({ p_display_name: 'New', p_avatar: 'fox', p_birth_month: born(age), p_terms_version: TERMS, ...extra });

/** Runs the test under these settings and forgets everything afterwards. */
async function under({ invited = false, adultsOnly = false }, work) {
  const t = await transaction();
  const admin = async (text, params) => { await t.admin(); return Object.values((await t.query(text, params))[0] ?? { none: undefined })[0]; };
  try {
    await admin('update private.settings set registration = $1, adults_only = $2', [invited ? 'invited' : 'open', adultsOnly]);
    await work({
      admin,
      hook: async (email, age_band) => { await t.admin(); return (await t.query('select app.before_user_created($1) as r', [{ user: { email, user_metadata: { age_band } } }]))[0].r; },
      invite: (email) => admin('select private.invite_address($1)', [email]),
      withdraw: (email) => admin('select private.withdraw_address($1)', [email]),
      as: async (who, name, args) => {
        await t.as(who);
        await t.query('savepoint one');
        try { return await t.rpc(name, args); } catch (e) { await t.query('rollback to savepoint one'); throw e; }
      },
    });
  } finally { await t.rollback(); }
}

test('a server is open to everyone until its owner says otherwise', async () => {
  const [row] = await sql(`select column_name as n, column_default as d from information_schema.columns
    where table_schema = 'private' and table_name = 'settings' and column_name = 'registration'`);
  assert.equal(row.d, `'open'::text`);
  await under({}, async ({ hook }) => {
    for (const band of ['teen', 'adult']) assert.deepEqual(await hook('anyone@example.com', band), {});
  });
});

test('invited only: an invited address signs up, any other is refused in the usual words', async () => {
  const [guest, stranger] = [await signUp('guest'), await signUp('stranger')];
  await under({ invited: true }, async ({ hook, invite, as }) => {
    assert.equal(await invite(`  ${guest.email.toUpperCase()} `), 'invited');
    assert.equal(await invite(guest.email), 'already_invited');
    assert.deepEqual(await hook(guest.email, 'adult'), {});
    // Not invited, invited without an age, and an address that is missing: one and the same reply.
    for (const [email, band] of [[stranger.email, 'adult'], [stranger.email, 'teen'], [guest.email, undefined], [undefined, 'adult']]) {
      assert.deepEqual(await hook(email, band), REFUSED);
    }
    // Signed up before the rule, or through any other door.
    await fails('not_allowed', as(stranger, 'create_profile', profile(30)));
    assert.equal((await as(guest, 'create_profile', profile(30))).profile.age_band, 'adult');
  });
});

test('one invitation makes one account, also when that account moves to another address', async () => {
  const [guest, again] = [await signUp('guest'), await signUp('again')];
  await under({ invited: true }, async ({ admin, hook, invite, as }) => {
    await admin('delete from private.invited_addresses');
    await invite(guest.email);
    assert.equal(await admin('select private.invited_count()'), 1);
    await as(guest, 'create_profile', profile(30));
    assert.equal(await admin('select private.invited_count()'), 0);
    assert.equal(await invite(guest.email), 'has_account');
    assert.equal(await admin('select private.invited_count()'), 0, 'nothing stored for somebody who is here already');

    // The account goes on under an address nobody invited, and its old address opens no second one.
    await admin('update auth.users set email = $2 where id = $1', [guest.id, `moved-${guest.email}`]);
    assert.equal((await as(guest, 'my_status')).state, 'active');
    assert.deepEqual(await hook(guest.email, 'adult'), REFUSED);
    await admin('update auth.users set email = $2 where id = $1', [again.id, guest.email]);
    await fails('not_allowed', as(again, 'create_profile', profile(30)));
  });
});

test('whoever changes the address between signing up and the profile has to be invited under the new one', async () => {
  const guest = await signUp('guest');
  await under({ invited: true }, async ({ admin, invite, as }) => {
    await invite(guest.email);
    await admin('update auth.users set email = $2 where id = $1', [guest.id, `other-${guest.email}`]);
    await fails('not_allowed', as(guest, 'create_profile', profile(30)));
  });
});

test('a withdrawn invitation is gone; an account made with it stays', async () => {
  const [one, two] = [await signUp('one'), await signUp('two')];
  await under({ invited: true }, async ({ hook, invite, withdraw, as }) => {
    await invite(one.email);
    await invite(two.email);
    assert.equal(await withdraw(one.email.toUpperCase()), true);
    assert.equal(await withdraw(one.email), false);
    assert.deepEqual(await hook(one.email, 'adult'), REFUSED);
    await fails('not_allowed', as(one, 'create_profile', profile(30)));
    await as(two, 'create_profile', profile(30));
    assert.equal(await withdraw(two.email), false);
    assert.equal((await as(two, 'my_status')).state, 'active');
  });
});

test('an invitation withdrawn while the account is being made: whichever comes first decides', async () => {
  const guest = await signUp('guest');
  await sql('select private.invite_address($1)', [guest.email]);
  const [owner, joining] = [await transaction(), await transaction()];
  try {
    await owner.query('select private.withdraw_address($1)', [guest.email]);
    await joining.query(`update private.settings set registration = 'invited'`);
    await joining.as(guest);
    const result = joining.rpc('create_profile', profile(30)).then(() => 'joined', (e) => e.message);
    await untilBlocked(joining.client);
    await owner.commit();
    assert.equal(await result, 'not_allowed');
  } finally { await owner.rollback(); await joining.rollback(); }
});

test('adults only: nobody younger gets in, whatever the sign-up said, not even with a guardian', async () => {
  const guardian = await adult('Guardian');
  const [kid, young] = [await signUp('kid'), await signUp('young')];
  const { enrollment_id } = await rpc(guardian, 'child_enroll',
    { p_consent_id: await grantedConsent(guardian), p_email: kid.email, p_display_name: 'Kid' });
  const p_pairing_code = await value('select pairing_code from private.enrollments where id = $1', [enrollment_id]);
  await under({}, async ({ hook }) => assert.deepEqual(await hook(kid.email, 'child'), {}, 'allowed without the rule'));
  await under({ adultsOnly: true }, async ({ hook, as }) => {
    for (const band of ['child', 'teen', undefined]) assert.deepEqual(await hook(kid.email, band), REFUSED);
    assert.deepEqual(await hook('grown@example.com', 'adult'), {});
    // Said "adult" at sign-up; the birth month says otherwise.
    await fails('not_allowed', as(young, 'create_profile', profile(17)));
    await fails('not_allowed', as(kid, 'create_profile', profile(12, { p_enrollment_id: enrollment_id, p_pairing_code })));
    assert.equal((await as(young, 'create_profile', profile(18))).profile.age_band, 'adult');
  });
});

test('people who are here already notice neither rule', async () => {
  const [guardian, young] = [await adult('Guardian'), await teen('Young')];
  const kid = await child(guardian);
  const ab = await connect(guardian, young);
  // A child whose guardian comes back after withdrawing: an account that exists, not a new one.
  await rpc(guardian, 'child_revoke_consent', { p_child_id: kid.id });
  await rpc(guardian, 'child_release', { p_child_id: kid.id });
  const other = await adult('Other');
  const { enrollment_id } = await rpc(other, 'child_enroll', { p_consent_id: await grantedConsent(other), p_email: kid.email, p_display_name: 'Kid' });
  await under({ invited: true, adultsOnly: true }, async ({ admin, as }) => {
    for (const who of [guardian, young]) assert.equal((await as(who, 'my_status')).state, 'active');
    assert.ok((await as(young, 'send_letter', letterArgs(ab))).letter.id);
    const p_pairing_code = await admin('select pairing_code from private.enrollments where id = $1', [enrollment_id]);
    await as(kid, 'accept_guardian', { p_enrollment_id: enrollment_id, p_pairing_code });
    assert.equal((await as(kid, 'my_status')).state, 'active');
  });
});

test('only the owner of the database can invite, withdraw or count', async () => {
  await fails('invalid_input', sql(`select private.invite_address('no address')`));
  await fails('invalid_input', sql('select private.invite_address(null)'));
  const person = await adult();
  for (const who of [person, 'anon', 'service_role']) {
    for (const call of [`private.invite_address('x@example.com')`, `private.withdraw_address('x@example.com')`, 'private.invited_count()',
      `private.may_register('\\x00')`, '(select count(*) from private.invited_addresses)', '(select registration from private.settings)']) {
      const t = await transaction();
      try { await t.as(who); await denied(t.query(`select ${call}`)); } finally { await t.rollback(); }
    }
  }
});
