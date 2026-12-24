// Reports, moderation, export, account deletion and retention.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  acceptGuardian, account, adult, answer, ask, child, connect, denied, fails, grantedConsent, purge, question, rpc, send, setState, signUp, sql, sync,
  teen, transaction, uuid, value, withCode,
} from './helpers.mjs';

const report = (who, other, letter = null, reason = 'harassment', details = '') =>
  rpc(who, 'report', { p_user_id: other.id, p_letter_id: letter, p_reason: reason, p_details: details });
const act = (id, action, note = null) => rpc('service_role', 'mod_act', { p_report_id: id, p_moderator: 'maya', p_action: action, p_note: note });
const view = (id) => rpc('service_role', 'mod_view_report', { p_id: id, p_moderator: 'maya' });
const exists = (table, id) => value(`select exists (select 1 from ${table} where id = $1)`, [id]);
async function pair() {
  const [a, b] = await Promise.all([adult('Aa'), adult('Bb')]);
  return { a, b, ab: await connect(a, b) };
}

test('a report copies only the reported letter; the moderator’s view is logged and people cannot reach it', async () => {
  const { a, b, ab } = await pair();
  await send(a, ab, { p_body: 'unrelated secret' });
  const bad = await send(a, ab, { p_body: 'reported words' });
  const { id } = await report(b, a, bad.id, 'threat', ' please look ');
  await setState(b, bad.id, { deleted: true });
  await setState(a, bad.id, { deleted: true });

  const listed = (await rpc('service_role', 'mod_list_reports')).find((r) => r.id === id);
  assert.deepEqual([listed.reason, listed.has_letter], ['threat', true]);
  assert.ok(!JSON.stringify(listed).includes('reported words'), 'the list has no content');
  const seen = await view(id);
  assert.ok(!JSON.stringify(seen).includes('unrelated secret'));
  assert.deepEqual([seen.letter.body, seen.letter.written_by, seen.details, seen.reporter.id, seen.reported.id, seen.reported.reports],
    ['reported words', 'reported', 'please look', b.id, a.id, 1]);
  assert.deepEqual(await sql('select moderator, action from private.audit where report_id = $1', [id]), [{ moderator: 'maya', action: 'view' }]);
  await fails('invalid_input', rpc('service_role', 'mod_view_report', { p_id: id, p_moderator: ' ' }));
  assert.deepEqual((await account(b)).reports.map((r) => [r.id, r.status]), [[id, 'open']]);
  assert.deepEqual((await account(a)).reports, []);
  for (const who of ['anon', a]) await denied(rpc(who, 'mod_view_report', { p_id: id, p_moderator: 'x' }));
});

test('reports need a real relation, a letter of that person, a known reason, and stop at 20 a day', async () => {
  const { a, b, ab } = await pair();
  const c = await adult('Cc');
  const l = await send(a, ab);
  const other = await send(c, await connect(a, c));
  await fails('not_found', report(b, a, other.id));
  await fails('not_found', report(b, a, uuid()));
  await fails('not_found', report(b, c));
  await fails('invalid_input', report(b, a, null, 'boring'));
  await fails('too_long', report(b, a, null, 'spam', 'x'.repeat(1001)));
  for (let i = 0; i < 20; i += 1) await report(b, a, l.id, 'spam');
  await fails('rate_limited', report(b, a));
});

test('urgent reports come first and leave an alert without content', async () => {
  const { a, b, ab } = await pair();
  const l = await send(a, ab, { p_body: 'worrying words' });
  const plain = await report(b, a, l.id, 'spam');
  const threat = await report(b, a, l.id, 'threat');
  const harm = await report(b, a, l.id, 'self_harm');
  const urgent = await report(b, a, l.id, 'child_safety', 'details here');
  const ids = (await rpc('service_role', 'mod_list_reports')).map((r) => r.id);
  assert.deepEqual(ids.filter((id) => [plain.id, threat.id, harm.id, urgent.id].includes(id)), [urgent.id, threat.id, harm.id, plain.id]);
  const alerts = await sql('select * from private.report_alerts where id = any($1) order by reason', [[plain.id, threat.id, harm.id, urgent.id]]);
  assert.deepEqual(alerts.map((r) => [r.id, r.reason, Object.keys(r).length]),
    [[urgent.id, 'child_safety', 3], [harm.id, 'self_harm', 3], [threat.id, 'threat', 3]]);
});

test('moderator actions: warn, escalate, remove a letter or only an answer, suspend; every one is audited', async () => {
  const { a, b, ab } = await pair();
  const l = await send(a, ab);
  const q = await question(b, ab);
  await answer(a, q.id, 'nasty answer');
  const { cursor } = await sync(b);
  const [r1, r2, r3, r4] = [await report(b, a, l.id), await report(b, a, q.id), await report(b, a), await report(b, a)];
  await fails('invalid_input', act(r1.id, 'obliterate'));
  await fails('not_found', act(uuid(), 'warn'));
  await fails('invalid_input', act(r3.id, 'remove_letter'));

  await act(r1.id, 'escalate');
  assert.equal((await account(b)).reports.find((r) => r.id === r1.id).status, 'open');
  await act(r1.id, 'remove_letter', 'breaks a rule');
  await act(r2.id, 'remove_letter');
  const page = await sync(b, cursor);
  assert.deepEqual(page.removed, [l.id]);
  assert.deepEqual(page.letters.map((x) => [x.id, x.answer]), [[q.id, null]], 'the reporter keeps their own question');
  assert.deepEqual((await sync(a)).removed, [l.id]);

  await act(r3.id, 'warn');
  await fails('not_allowed', act(r3.id, 'suspend'));
  await act(r4.id, 'suspend');
  assert.equal((await rpc(a, 'my_status')).state, 'suspended');
  await fails('suspended', sync(a));
  assert.deepEqual((await sql('select action, note from private.audit where report_id = $1 order by id', [r1.id])).map((r) => ({ ...r })),
    [{ action: 'escalate', note: null }, { action: 'remove_letter', note: 'breaks a rule' }]);
  assert.equal((await account(b)).reports.every((r) => r.status === 'closed'), true);
  assert.equal(await value(`select count(*)::int from private.audit where report_id = any($1)`, [[r1.id, r2.id, r3.id, r4.id]]), 5);
});

test('one action suspends the writer and removes the letter, and a held report keeps its copy', async () => {
  const { a, b, ab } = await pair();
  const [bad, other] = [await send(a, ab, { p_body: 'must go' }), await send(a, ab, { p_body: 'stays' })];
  const { cursor } = await sync(b);
  const [r, without] = [await report(b, a, bad.id, 'child_safety'), await report(b, a)];
  await fails('invalid_input', act(without.id, 'suspend_and_remove'));
  assert.equal((await rpc(a, 'my_status')).state, 'active', 'a refused action changes nothing');
  await rpc('service_role', 'mod_set_legal_hold', { p_report_id: r.id, p_moderator: 'maya', p_hold: true });
  await act(r.id, 'suspend_and_remove', 'both');
  assert.equal((await rpc(a, 'my_status')).state, 'suspended');
  assert.deepEqual((await sync(b, cursor)).removed, [bad.id]);
  assert.equal(await value('select count(*)::int from private.letters where id = $1', [other.id]), 1);
  assert.equal(await value('select status::text from private.reports where id = $1', [r.id]), 'closed');
  assert.equal(await value('select count(*)::int from private.notices where user_id = $1', [a.id]), 0, 'no warning');
  assert.match(JSON.stringify(await value('select snapshot from private.reports where id = $1', [r.id])), /must go/);
  assert.equal(await value("select count(*)::int from private.audit where report_id = $1 and action = 'suspend_and_remove'", [r.id]), 1);
});

test('appeals: p_uphold true keeps the suspension, false lifts it', async () => {
  const { a, b } = await pair();
  await fails('not_allowed', rpc(a, 'submit_appeal', { p_text: 'x' }));
  await act((await report(b, a)).id, 'suspend');
  const first = await rpc(a, 'submit_appeal', { p_text: 'first' });
  assert.deepEqual(await rpc(a, 'submit_appeal', { p_text: 'better words' }), first);
  await fails('invalid_input', rpc('service_role', 'mod_list_appeals', { p_moderator: ' ' }));
  const t = await transaction();
  try {
    await t.as('service_role');
    assert.equal((await t.rpc('mod_list_appeals', { p_moderator: 'maya' })).find((x) => x.id === first.id).text, 'better words');
    await t.admin();
    assert.equal((await t.query(`select 1 from private.audit where action = 'list_appeals' and moderator = 'maya' and at >= now()`)).length, 1);
  } finally { await t.rollback(); }
  const decide = (id, uphold) => rpc('service_role', 'mod_decide_appeal', { p_id: id, p_moderator: 'maya', p_uphold: uphold });
  await fails('invalid_input', decide(first.id, null));
  await decide(first.id, true);
  assert.equal((await rpc(a, 'my_status')).state, 'suspended');
  await fails('not_found', decide(first.id, false));
  const second = await rpc(a, 'submit_appeal', { p_text: 'again' });
  await decide(second.id, false);
  assert.equal((await rpc(a, 'my_status')).state, 'active');
  assert.deepEqual((await sql('select action from private.audit where appeal_id = any($1) order by id', [[first.id, second.id]])).map((r) => r.action),
    ['uphold_suspension', 'lift_suspension']);
});

test('a warning shows up as a notice without the moderator’s note, until it is dismissed', async () => {
  const { a, b } = await pair();
  const { id } = await report(b, a);
  await act(id, 'warn', 'internal words');
  const { notices } = await account(a);
  assert.deepEqual(notices.map((n) => [n.kind, Object.keys(n).sort()]), [['warning', ['created_at', 'id', 'kind']]]);
  assert.ok(!JSON.stringify(await account(a)).includes('internal words'));
  assert.deepEqual((await account(b)).notices, []);
  assert.deepEqual(await rpc(b, 'dismiss_notice', { p_id: notices[0].id }), { ok: true }, 'someone else’s id does nothing');
  assert.equal((await account(a)).notices.length, 1);
  for (let i = 0; i < 2; i += 1) assert.deepEqual(await rpc(a, 'dismiss_notice', { p_id: notices[0].id }), { ok: true });
  assert.deepEqual((await account(a)).notices, []);

  const second = await report(b, a);
  await rpc(withCode(a), 'delete_my_account');
  await fails('not_found', act(second.id, 'warn'));
  await act(second.id, 'dismiss');
});

test('a suspended person can still take their data and leave, with a fresh code', async () => {
  const { a, b, ab } = await pair();
  const l = await send(a, ab, { p_body: 'my words' });
  await act((await report(b, a)).id, 'suspend');
  await fails('suspended', account(a));
  for (const fn of ['export_my_data', 'delete_my_account']) await fails('reauth_required', rpc(a, fn));
  assert.deepEqual((await rpc(withCode(a), 'export_my_data')).letters.map((x) => x.body), ['my words']);
  await rpc(withCode(a), 'delete_my_account');
  assert.deepEqual((await sync(b)).removed, [l.id]);
});

const signal = (who, max) => rpc(who, 'apply_age_signal', { p_max_age: max });
const decide = (id, uphold) => rpc('service_role', 'mod_decide_appeal', { p_id: id, p_moderator: 'maya', p_uphold: uphold });
const appeal = (who, text = 'I am an adult') => rpc(who, 'submit_appeal', { p_text: text });

test('an account locked by an age signal alone can appeal; success restores the band for good', async () => {
  const [a, t, s] = [await adult('Aa'), await teen('Tt'), await adult('Ss')];
  const changes = (who) => value('select band_changes_on::text from private.profiles where id = $1', [who.id]);
  const teenChanges = await changes(t);

  assert.deepEqual(await signal(a, 15), { state: 'active' });
  await fails('not_allowed', appeal(a));
  for (const who of [a, t]) {
    assert.deepEqual(await signal(who, 10), { state: 'consent_required' });
    const { id } = await appeal(who, 'first');
    assert.deepEqual(await appeal(who), { id });
    await decide(id, false);
    assert.equal((await rpc(who, 'my_status')).state, 'active');
    assert.deepEqual(await signal(who, 10), { state: 'active' });
  }
  const adultNow = (await account(a)).profile;
  assert.deepEqual([adultNow.age_band, adultNow.note_id_lookup], ['adult', false], 'the band before the first signal');
  assert.match(adultNow.note_id, /^NOTE-/);
  assert.deepEqual([(await account(t)).profile.age_band, await changes(t)], ['teen', teenChanges]);

  // Turned down: still locked, and may ask again. Suspension and age are separate appeals.
  await signal(s, 10);
  const first = await appeal(s);
  await decide(first.id, true);
  assert.equal((await rpc(s, 'my_status')).state, 'consent_required');
  const age = await appeal(s);
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [s.id]);
  const suspension = await appeal(s);
  assert.notEqual(age.id, suspension.id);
  await decide(suspension.id, false);
  assert.equal((await rpc(s, 'my_status')).state, 'consent_required');
  await decide(age.id, false);
  assert.equal((await rpc(s, 'my_status')).state, 'active');
  assert.deepEqual((await sql('select action from private.audit where appeal_id = any($1) order by id', [[first.id, age.id, suspension.id]]))
    .map((r) => r.action), ['uphold_age', 'lift_suspension', 'lift_age']);
});

test('a birthday that passed while the account was locked counts after a successful appeal', async () => {
  const t = await teen();
  await signal(t, 10);
  await sql(`update private.profiles set changes_on_before_signal = private.utc_day(now()) - 1 where id = $1`, [t.id]);
  await decide((await appeal(t)).id, false);
  assert.equal((await account(t)).profile.age_band, 'adult');
});

test('a child who ever had a guardian cannot appeal, also after the guardian left', async () => {
  const guardian = await adult('Guardian');
  const kid = await child(guardian);
  const grown = await child(guardian, 'Grown');
  await sql(`update private.profiles set band_changes_on = private.utc_day(now()) where id = $1`, [grown.id]);
  assert.equal((await account(grown)).profile.age_band, 'teen');
  await rpc(withCode(guardian), 'delete_my_account');
  await signal(grown, 10);
  for (const who of [kid, grown]) {
    assert.equal((await rpc(who, 'my_status')).state, 'consent_required');
    await fails('consent_required', appeal(who));
  }

  // Accepted a guardian while the appeal was waiting: the guardian decides from now on.
  const [a, parent] = [await adult('Aa'), await adult('Parent')];
  await signal(a, 10);
  const { id } = await appeal(a);
  const { enrollment_id } = await rpc(parent, 'child_enroll', { p_consent_id: await grantedConsent(parent), p_email: a.email, p_display_name: 'Aa' });
  await acceptGuardian(a, enrollment_id);
  assert.equal((await rpc(a, 'my_status')).state, 'active');
  await fails('not_allowed', decide(id, false));
  await decide(id, true);
  assert.equal((await account(a)).profile.age_band, 'child');
});

test('purge waits for an open appeal, and looks again once it has the lock', async () => {
  const [open, decided, late] = [await adult('Open'), await adult('Decided'), await adult('Late')];
  for (const who of [open, decided, late]) await signal(who, 10);
  await appeal(open);
  const { id: closed } = await appeal(decided);
  await decide(closed, true);
  const lapse = (who) => sql(`update private.profiles set consent_lost_at = now() - interval '31 days' where id = $1`, [who.id]);
  await lapse(open);
  await lapse(decided);
  await purge();
  assert.deepEqual([await exists('auth.users', open.id), await exists('auth.users', decided.id)], [true, false]);
  // Nothing leads from the audit row to the person any more, so the usual clean-up cannot find it.
  await sql('delete from private.audit where appeal_id = $1', [closed]);

  await lapse(late);
  const t = await transaction();
  try {
    await t.as(late);
    await t.rpc('submit_appeal', { p_text: 'just in time' });
    const purging = purge();
    await new Promise((r) => setTimeout(r, 400));
    await t.commit();
    await purging;
  } finally { await t.rollback(); }
  assert.equal(await exists('auth.users', late.id), true);
});

test('export needs a fresh code, holds one’s own mailbox, and is limited to 5 a day', async () => {
  const { a, b, ab } = await pair();
  await send(a, ab, { p_body: 'mine' });
  await send(b, ab, { p_body: 'theirs, sent to me' });
  const gone = await send(b, ab, { p_body: 'deleted by me' });
  await setState(a, gone.id, { deleted: true });
  await rpc(b, 'set_connection_prefs', { p_id: ab, p_patch: { nickname: 'secret nickname' } });
  await fails('reauth_required', rpc(a, 'export_my_data'));
  await fails('reauth_required', rpc(withCode(a, 11), 'export_my_data'));
  await fails('reauth_required', rpc(withCode(a, -30), 'export_my_data'));
  await fails('reauth_required', rpc({ ...a, amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] }, 'export_my_data'));
  const data = await rpc(withCode(a, 9), 'export_my_data');
  assert.deepEqual(data.letters.map((l) => l.body), ['mine', 'theirs, sent to me']);
  assert.deepEqual(Object.keys(data).sort(), ['account', 'appeals', 'email', 'exported_at', 'letters', 'reports_made', 'sessions', 'terms_accepted_at']);
  assert.equal(data.account.profile.id, a.id);
  assert.ok(!JSON.stringify(data).includes('secret nickname'));
  for (let i = 0; i < 4; i += 1) await rpc(withCode(a), 'export_my_data');
  await fails('rate_limited', rpc(withCode(a), 'export_my_data'));
});

test('deleting an account removes everything that person wrote, from both mailboxes, and keeps what others wrote', async () => {
  const { a, b, ab } = await pair();
  const c = await adult('Cc');
  const fromA = await send(a, ab);
  const fromB = await send(b, ab);
  const askedByA = await question(a, ab);
  await answer(b, askedByA.id, 'answer to a');
  const askedByB = await question(b, ab);
  await answer(a, askedByB.id, 'answer by a');
  const unread = await send(b, ab);
  await setState(b, unread.id, { deleted: true });
  const request = await ask(a, c);
  const { id: reportId } = await report(b, a, fromA.id);
  const { cursor } = await sync(b);

  await fails('reauth_required', rpc(a, 'delete_my_account'));
  await rpc(withCode(a), 'delete_my_account');
  await fails('not_signed_in', rpc(a, 'my_status'));

  const page = await sync(b, cursor);
  assert.deepEqual(page.removed.sort(), [fromA.id, askedByA.id].sort());
  assert.deepEqual(page.letters.map((l) => [l.id, l.answer]), [[askedByB.id, null]]);
  assert.deepEqual((await sync(b)).letters.map((l) => l.id).sort(), [fromB.id, askedByB.id].sort());
  assert.deepEqual((await account(b)).connections, []);
  assert.deepEqual((await account(c)).requests_in, []);
  assert.equal(await exists('private.letters', unread.id), false, 'a letter nobody can read any more is gone');
  assert.equal(await exists('private.requests', request), false);

  // Nothing links back to the profile, apart from ids on letters that belong to their writer, and the bare id for a restore.
  const tables = await sql(`select c.oid::regclass::text as t from pg_class c where relnamespace = 'private'::regnamespace and relkind = 'r'`);
  for (const { t } of tables) {
    if (['private.letters', 'private.mailbox', 'private.deletions'].includes(t)) continue;
    assert.equal(await value(`select count(*)::int from ${t} x where to_jsonb(x)::text like '%' || $1 || '%'`, [a.id]), 0, t);
  }
  assert.equal(await value('select count(*)::int from auth.sessions where user_id = $1', [a.id]), 0);
  const seen = await view(reportId);
  assert.deepEqual([seen.reported, seen.letter.body], [null, fromA.body]);
  await setState(b, fromB.id, { deleted: true });
  assert.equal(await exists('private.letters', fromB.id), false);
});

test('an auth user removed by hand still leaves tombstones for the other person', async () => {
  const { a, b, ab } = await pair();
  const l = await send(a, ab);
  const { cursor } = await sync(b);
  await sql('delete from auth.users where id = $1', [a.id]);
  assert.deepEqual((await sync(b, cursor)).removed, [l.id]);
});

test('a legal hold survives purge and account deletion, and lasts at least a year', async () => {
  const { a, b, ab } = await pair();
  const l = await send(a, ab, { p_body: 'evidence' });
  const [held, plain] = [await report(b, a, l.id, 'child_safety'), await report(b, a, l.id)];
  const hold = (id, on) => rpc('service_role', 'mod_set_legal_hold', { p_report_id: id, p_moderator: 'maya', p_hold: on });
  await hold(held.id, true);
  await hold(held.id, true);
  for (const { id } of [held, plain]) await act(id, 'dismiss');
  await rpc(withCode(a), 'delete_my_account');
  await sql(`update private.reports set closed_at = now() - interval '181 days' where id = any($1)`, [[held.id, plain.id]]);
  await sql(`update private.audit set at = now() - interval '3 years' where report_id = any($1)`, [[held.id, plain.id]]);
  await purge();
  assert.deepEqual([await exists('private.reports', held.id), await exists('private.reports', plain.id)], [true, false]);
  assert.deepEqual(await sql(`select reported_id, held_reported_id, held_reported_email, held_reporter_email, snapshot ->> 'body' as body
    from private.reports where id = $1`, [held.id]),
  [{ reported_id: null, held_reported_id: a.id, held_reported_email: a.email, held_reporter_email: b.email, body: 'evidence' }]);
  assert.equal(await value('select count(*)::int from private.audit where report_id = $1', [held.id]), 3);
  assert.equal(await value('select count(*)::int from private.audit where report_id = $1', [plain.id]), 0);

  await fails('not_allowed', hold(held.id, false));
  await sql(`update private.reports set held_at = now() - interval '366 days' where id = $1`, [held.id]);
  await hold(held.id, false);
  await purge();
  assert.equal(await exists('private.reports', held.id), false);
  await sql('delete from private.audit where report_id = $1', [held.id]);
});

test('purge removes what is past its date and nothing that is one day short of it', async () => {
  const guardian = await adult('Guardian');
  const { a, b, ab } = await pair();
  const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
  const rows = {};
  const put = async (name, table, text, params) => { rows[name] = [table, await value(`${text} returning id`, params)]; };

  for (const [name, days] of [['old', 31], ['new', 29]]) {
    await put(`invitation ${name}`, 'private.invitations', `insert into private.invitations (inviter_id, code_hash, expires_at) values ($1, $2, $3)`, [a.id, Buffer.from(uuid()), ago(days)]);
    await put(`pending consent ${name}`, 'private.consents', `insert into private.consents (guardian_id, notice_version, created_at) values ($1, '1', $2)`, [guardian.id, ago(days)]);
    const { enrollment_id } = await rpc(guardian, 'child_enroll', { p_consent_id: await grantedConsent(guardian), p_email: `${uuid()}@example.com`, p_display_name: 'X' });
    await sql('update private.enrollments set created_at = $2 where id = $1', [enrollment_id, ago(days)]);
    rows[`enrollment ${name}`] = ['private.enrollments', enrollment_id];
    const kid = await child(guardian, 'Kid');
    await rpc(guardian, 'child_revoke_consent', { p_child_id: kid.id });
    await sql('update private.profiles set consent_lost_at = $2 where id = $1', [kid.id, ago(days)]);
    rows[`child without consent ${name}`] = ['auth.users', kid.id];
  }
  for (const [name, days] of [['old', 367], ['new', 360]]) {
    const kid = await child(guardian, 'Idle');
    await sql('update private.profiles set created_at = $2 where id = $1', [kid.id, ago(days)]);
    await sql('update auth.users set last_sign_in_at = $2 where id = $1', [kid.id, ago(days)]);
    await sql('update auth.sessions set created_at = $2, updated_at = $2 where user_id = $1', [kid.id, ago(days)]);
    rows[`idle child ${name}`] = ['auth.users', kid.id];
  }
  const busy = await child(guardian, 'Busy');
  await sql('update private.profiles set created_at = $2 where id = $1', [busy.id, ago(500)]);
  await sql('update auth.users set last_sign_in_at = $2 where id = $1', [busy.id, ago(500)]);
  rows['child with a recent session new'] = ['auth.users', busy.id];
  for (const [name, days] of [['old', 1.05], ['new', 0.95]]) {
    const u = await signUp('unfinished');
    await sql('update auth.users set created_at = $2, last_sign_in_at = $2 where id = $1', [u.id, ago(days)]);
    rows[`unfinished sign-up ${name}`] = ['auth.users', u.id];
  }
  for (const [name, days] of [['old', 0.01], ['new', -0.05]]) {
    await put(`request ${name}`, 'private.requests', `insert into private.requests (from_id, via, hint, expires_at) values ($1, 'note_id', 'x', $2)`, [a.id, ago(days)]);
  }
  for (const [name, days] of [['old', 181], ['new', 179]]) {
    await put(`report ${name}`, 'private.reports', `insert into private.reports (reporter_id, reason, status, closed_at) values ($1, 'spam', 'closed', $2)`, [a.id, ago(days)]);
    await put(`appeal ${name}`, 'private.appeals', `insert into private.appeals (user_id, kind, body, status, decided_at) values ($1, 'age', 'x', 'upheld', $2)`, [a.id, ago(days)]);
  }
  await put('open report new', 'private.reports', `insert into private.reports (reporter_id, reason, created_at) values ($1, 'spam', $2)`, [a.id, ago(900)]);
  for (const [name, days] of [['old', 732], ['new', 729]]) {
    await put(`audit ${name}`, 'private.audit', `insert into private.audit (moderator, action, at) values ('test', 'view', $1)`, [ago(days)]);
  }
  for (const [name, days] of [['old', 1097], ['new', 1094]]) {
    await put(`consent record ${name}`, 'private.consents', `insert into private.consents (guardian_id, notice_version, status, provider, decided_at, ended_at) values ($1, '1', 'granted', 'test', $2, $2)`, [guardian.id, ago(days)]);
  }
  await sql(`insert into private.rate_events values ($1, 'old', now() - interval '169 hours'), ($1, 'new', now() - interval '167 hours')`, [a.id]);
  const kept = await send(a, ab);
  await setState(a, kept.id, { deleted: true });
  const c = await adult('Cc');
  const ac = await connect(a, c);
  await rpc(a, 'remove_connection', { p_id: ac });
  await sql(`update private.connections set ended_at = now() - interval '31 days' where id = $1`, [ac]);
  rows['ended connection without letters old'] = ['private.connections', ac];
  rows['letter one person still has new'] = ['private.letters', kept.id];

  await purge();
  for (const [name, [table, id]] of Object.entries(rows)) assert.equal(await exists(table, id), !name.endsWith('old'), name);
  assert.deepEqual((await sql(`select action from private.rate_events where user_id = $1 and action in ('old', 'new')`, [a.id])).map((r) => r.action), ['new']);
  assert.equal((await sync(b)).letters.length, 1);
  await sql('delete from private.audit where id = $1', [rows['audit new'][1]]);
});

test('purge finds children who lost consent without anyone noticing, and starts their 30 days', async () => {
  const guardian = await adult('Guardian');
  const kid = await child(guardian);
  await sql('delete from auth.users where id = $1', [guardian.id]);
  await purge();
  assert.ok(await value(`select consent_lost_at > now() - interval '1 minute' from private.profiles where id = $1`, [kid.id]));
});

test('a purge already running makes a second one step aside', async () => {
  const t = await transaction();
  try {
    await t.query(`select pg_advisory_xact_lock(hashtextextended('purge_expired', 0))`);
    assert.deepEqual(await rpc('service_role', 'purge_expired'), { running: true });
  } finally { await t.rollback(); }
});
