// Races. `race` holds the first call's transaction open until the second one is really waiting for it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  account, addSession, adult, answer, ask, born, child, connect, grantedConsent, letterArgs, question, race, rpc, send, setState, signUp, sql, sync, teen, TERMS,
  transaction, untilBlocked, uuid, value, withCode,
} from './helpers.mjs';

const answerArgs = (letter, body) => ({ p_letter_id: letter, p_body: body, p_stationery: 'cloud' });
async function pair() {
  const [a, b] = await Promise.all([adult('Aa'), adult('Bb')]);
  return { a, b, ab: await connect(a, b) };
}

test('two devices send the same letter: one letter, the same reply, counted once', async () => {
  const { a, b, ab } = await pair();
  const args = letterArgs(ab);
  const r = await race(a, (t) => t.rpc('send_letter', args), await addSession(a), (t) => t.rpc('send_letter', args));
  assert.equal(r.error, undefined);
  assert.deepEqual(r.second, { letter: r.first.letter, new_stamp: null });
  assert.equal((await sync(b)).letters.length, 1);
  assert.equal(await value(`select count(*)::int from private.rate_events where user_id = $1 and action = 'letter'`, [a.id]), 1);
});

test('two different people use the same id at once: only one letter', async () => {
  const [one, two] = await Promise.all([pair(), pair()]);
  const id = uuid();
  const r = await race(one.a, (t) => t.rpc('send_letter', letterArgs(one.ab, { p_id: id })),
    two.a, (t) => t.rpc('send_letter', letterArgs(two.ab, { p_id: id })));
  assert.equal(r.error?.message, 'invalid_input');
  assert.deepEqual((await sync(two.b)).letters, []);
});

test('two devices answer: the first wins, a repeat of it is fine', async () => {
  const { a, b, ab } = await pair();
  const other = await addSession(b);
  const [q1, q2] = [await question(a, ab), await question(a, ab)];
  let r = await race(b, (t) => t.rpc('send_answer', answerArgs(q1.id, 'First')), other, (t) => t.rpc('send_answer', answerArgs(q1.id, 'Second')));
  assert.equal(r.error?.message, 'already_answered');
  r = await race(b, (t) => t.rpc('send_answer', answerArgs(q2.id, 'Same')), other, (t) => t.rpc('send_answer', answerArgs(q2.id, 'Same')));
  assert.deepEqual(r.second, r.first);
  assert.deepEqual((await sync(a)).letters.map((l) => l.answer.body).sort(), ['First', 'Same']);
});

for (const [name, fn, args] of [
  ['block', 'block_user', ({ b }) => ({ p_user_id: b.id })],
  ['removal', 'remove_connection', ({ ab }) => ({ p_id: ab })],
]) {
  test(`a ${name} during a send: whichever comes first decides`, async () => {
    const p = await pair();
    let r = await race(p.a, (t) => t.rpc(fn, args(p)), p.b, (t) => t.rpc('send_letter', letterArgs(p.ab)));
    assert.equal(r.error?.message, 'not_connected');
    assert.deepEqual((await sync(p.a)).letters, []);
    const q = await pair();
    r = await race(q.b, (t) => t.rpc('send_letter', letterArgs(q.ab)), q.a, (t) => t.rpc(fn, args(q)));
    assert.equal(r.error, undefined);
    assert.equal((await sync(q.a)).letters.length, 1);
    assert.equal((await account(q.b)).connections[0].active, false);
  });
}

test('a block while a request is being accepted never leaves a connection behind', async () => {
  const [a, b] = await Promise.all([adult(), adult()]);
  const id = await ask(a, b);
  const r = await race(b, (t) => t.rpc('accept_request', { p_id: id }), await addSession(b), (t) => t.rpc('block_user', { p_user_id: id }));
  assert.equal(r.error, undefined);
  assert.equal(await value('select count(*)::int from private.connections where $1 in (user_a, user_b) and ended_at is null', [a.id]), 0);
  const [c, d] = await Promise.all([adult(), adult()]);
  const second = await ask(c, d);
  const s = await race(d, (t) => t.rpc('block_user', { p_user_id: second }), await addSession(d), (t) => t.rpc('accept_request', { p_id: second }));
  assert.equal(s.error?.message, 'not_found');
});

test('two sends cross a stamp threshold: exactly one unlocks it', async () => {
  const { a, b } = await pair();
  const c = await adult();
  const [ab, ac] = [await connect(a, b), await connect(a, c)];
  await sql('insert into private.giving_days select $1, private.utc_day(now()) - i from generate_series(1, 2) i', [a.id]);
  const r = await race(a, (t) => t.rpc('send_letter', letterArgs(ab)), await addSession(a), (t) => t.rpc('send_letter', letterArgs(ac)));
  assert.deepEqual([r.first.new_stamp, r.second.new_stamp], ['strawberry', null]);
  assert.equal((await account(a)).stamps.giving_days, 3);
});

test('two people redeem one code at once: one request', async () => {
  const [a, b, c] = await Promise.all([adult(), adult(), adult()]);
  const { code } = await rpc(a, 'create_invitation');
  const r = await race(b, (t) => t.rpc('redeem_invitation', { p_code: code }), c, (t) => t.rpc('redeem_invitation', { p_code: code }));
  assert.deepEqual([r.first.ok, r.error?.message], [true, 'invalid_code']);
  assert.equal((await account(a)).requests_in.length, 1);
});

test('a limit holds when many requests arrive together', async () => {
  const { a, ab } = await pair();
  await sql(`insert into private.rate_events select $1, 'letter', now() from generate_series(1, 57)`, [a.id]);
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => rpc(a, 'send_letter', letterArgs(ab))));
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 3);
  for (const r of results.filter((x) => x.status === 'rejected')) assert.equal(r.reason.message, 'rate_limited');
});

test('both people delete their copy at once: the letter is purged', async () => {
  const { a, b, ab } = await pair();
  const { id } = await send(a, ab);
  const del = (t) => t.rpc('set_letter_state', { p_letter_id: id, p_patch: { deleted: true } });
  const r = await race(a, del, b, del);
  assert.equal(r.error, undefined);
  assert.equal(await value('select count(*)::int from private.letters where id = $1', [id]), 0);
});

test('both people delete their accounts at once', async () => {
  const { a, b, ab } = await pair();
  await send(a, ab);
  await answer(b, (await question(a, ab)).id);
  const r = await race(withCode(a), (t) => t.rpc('delete_my_account'), withCode(b), (t) => t.rpc('delete_my_account'));
  assert.equal(r.error, undefined);
  assert.equal(await value('select count(*)::int from auth.users where id = any($1)', [[a.id, b.id]]), 0);
  assert.equal(await value('select count(*)::int from private.letters where sender_id = any($1) or recipient_id = any($1)', [[a.id, b.id]]), 0);
});

test('an account is deleted while a letter to it, or from it, is on its way', async () => {
  const p = await pair();
  let r = await race(withCode(p.b), (t) => t.rpc('delete_my_account'), p.a, (t) => t.rpc('send_letter', letterArgs(p.ab)));
  assert.equal(r.error?.message, 'not_connected');
  const q = await pair();
  r = await race(q.b, (t) => t.rpc('send_letter', letterArgs(q.ab)), withCode(await addSession(q.b)), (t) => t.rpc('delete_my_account'));
  assert.equal(r.error, undefined);
  const inbox = await sync(q.a);
  assert.deepEqual([inbox.letters, inbox.removed.length], [[], 1]);
});

test('someone new turns up while an account is being deleted: they are locked too, and nothing of the deleted person remains', async () => {
  const { a, b } = await pair();
  const c = await adult('Cc');
  const { code } = await rpc(a, 'create_invitation');
  const t = await transaction();
  const d = await transaction();
  try {
    // Uncommitted, so the deletion cannot know about this person when it reads who is involved.
    await t.as(c);
    await t.rpc('redeem_invitation', { p_code: code });
    await t.as(a);
    const [request] = (await t.rpc('sync_account')).requests_in;
    await t.rpc('accept_request', { p_id: request.id });
    const { connections } = await t.rpc('sync_account');
    await t.rpc('send_letter', letterArgs(connections.find((x) => x.user_id === c.id).id));

    await d.as(withCode(await addSession(a)));
    const deleting = d.rpc('delete_my_account');
    await untilBlocked(d.client);
    await t.commit();
    await deleting;
    await assert.rejects(sql('select 1 from private.profiles where id = $1 for no key update nowait', [c.id]), { code: '55P03' });
    await d.commit();
  } finally { await t.rollback(); await d.rollback(); }
  assert.deepEqual((await account(b)).connections, []);
  const inbox = await sync(c);
  assert.deepEqual([inbox.letters, inbox.removed.length], [[], 1]);
  assert.equal(await value('select count(*)::int from private.letters where sender_id = $1', [a.id]), 0);
});

test('consent is withdrawn while the child is sending', async () => {
  const guardian = await adult('Guardian');
  const friend = await adult('Friend');
  const kid = await child(guardian, 'Kid');
  const id = await connect(kid, friend, guardian);
  const r = await race(guardian, (t) => t.rpc('child_revoke_consent', { p_child_id: kid.id }), kid, (t) => t.rpc('send_letter', letterArgs(id)));
  assert.equal(r.error?.message, 'consent_required');
  assert.deepEqual((await sync(friend)).letters, []);
});

test('crossing traffic between many people neither deadlocks nor loses a letter', async () => {
  const people = await Promise.all(Array.from({ length: 5 }, (_, i) => adult(`P${i}`)));
  const links = [];
  for (let i = 0; i < 5; i += 1) for (let j = i + 1; j < 5; j += 1) links.push([people[i], people[j], await connect(people[i], people[j])]);
  const cursors = new Map(people.map((p) => [p.id, { cursor: null, seen: new Map() }]));
  const pull = async (p) => {
    const state = cursors.get(p.id);
    let more = true;
    while (more) {
      const page = await sync(p, state.cursor, 5);
      for (const l of page.letters) state.seen.set(l.id, l);
      state.cursor = page.cursor; more = page.has_more;
    }
  };
  const work = [];
  for (let round = 0; round < 4; round += 1) {
    for (const [x, y, id] of links) {
      work.push(rpc(x, 'send_letter', letterArgs(id)), rpc(y, 'send_letter', letterArgs(id)));
      work.push(send(x, id).then((l) => setState(y, l.id, { favorite: true })));
    }
    for (const p of people) work.push(pull(p));
  }
  await Promise.all(work);
  for (const p of people) {
    await pull(p);
    const stored = await sql('select letter_id from private.mailbox where owner_id = $1', [p.id]);
    assert.equal(stored.length, 48);
    assert.equal(cursors.get(p.id).seen.size, 48, 'incremental paging during the traffic missed nothing');
    assert.equal([...cursors.get(p.id).seen.values()].filter((l) => l.favorite).length, stored.length
      && await value('select count(*)::int from private.mailbox where owner_id = $1 and favorite', [p.id]));
  }
});

test('sync never passes a letter that is still being committed', async () => {
  const [me, x, y] = await Promise.all([adult('Me'), adult('Xx'), adult('Yy')]);
  const [cx, cy] = [await connect(me, x), await connect(me, y)];
  const slow = await transaction();
  try {
    await slow.as(x);
    const { letter: early } = await slow.rpc('send_letter', letterArgs(cx));
    // A second sender to the same mailbox cannot overtake: it waits until the first position is settled.
    const late = send(y, cy);
    await new Promise((r) => setTimeout(r, 300));
    const during = await sync(me);
    assert.deepEqual([during.letters, during.cursor], [[], null]);
    await slow.commit();
    const { id } = await late;
    const next = await sync(me, during.cursor);
    assert.deepEqual(next.letters.map((l) => l.id), [early.id, id]);
  } finally { await slow.rollback(); }

  // The same when the first one fails.
  const { cursor } = await sync(me);
  const failing = await transaction();
  try {
    await failing.as(x);
    await failing.rpc('send_letter', letterArgs(cx));
    const late = send(y, cy);
    await new Promise((r) => setTimeout(r, 100));
    await failing.rollback();
    const { id } = await late;
    assert.deepEqual((await sync(me, cursor)).letters.map((l) => l.id), [id]);
  } finally { await failing.rollback(); }
});

test('a letter or answer under way while its writer is suspended does not arrive', async () => {
  for (const answer of [false, true]) {
    const [a, b] = [await adult('Aa'), await adult('Bb')];
    const ab = await connect(a, b);
    const q = await send(b, ab, { p_kind: 'question' });
    const { id } = await rpc(b, 'report', { p_user_id: a.id, p_letter_id: null, p_reason: 'harassment', p_details: '' });
    const { error } = await race(
      'service_role', (t) => t.rpc('mod_act', { p_report_id: id, p_moderator: 'maya', p_action: 'suspend', p_note: null }),
      a, (t) => answer
        ? t.rpc('send_answer', { p_letter_id: q.id, p_body: 'late', p_stationery: 'cloud' })
        : t.rpc('send_letter', letterArgs(ab)));
    assert.equal(error?.message, 'suspended');
  }
});

test('deleting an account wins over what the same person is doing on another device', async () => {
  const actions = {
    send_letter: ({ ab }) => letterArgs(ab),
    report: ({ b }) => ({ p_user_id: b.id, p_letter_id: null, p_reason: 'spam', p_details: '' }),
    request_by_note_id: ({ noteId }) => ({ p_note_id: noteId }),
    redeem_invitation: ({ code }) => ({ p_code: code }),
    set_connection_prefs: ({ ab }) => ({ p_id: ab, p_patch: { favorite: true } }),
  };
  for (const [name, args] of Object.entries(actions)) {
    const { a, b, ab } = await pair();
    const noteId = await value('select note_id from private.profiles where id = $1', [b.id]);
    const { code } = await rpc(b, 'create_invitation');
    const [holder, leaving, acting] = [await transaction(), await transaction(), await transaction()];
    try {
      // Both calls wait for the same person, the deletion first in line. Then they are let go. Most lock both people, in the
      // order of their random ids; set_connection_prefs locks only the caller, and would not wait for the other one.
      const wall = name === 'set_connection_prefs' ? a : b;
      await holder.query('select 1 from private.profiles where id = $1 for no key update', [wall.id]);
      await leaving.as(withCode(a));
      await acting.as(a);
      const deletion = leaving.rpc('delete_my_account').then(() => leaving.commit()).then(() => 'ok', (e) => e.message);
      await untilBlocked(leaving.client);
      const action = acting.rpc(name, args({ b, ab, noteId, code })).then(() => null, (e) => e);
      await untilBlocked(acting.client);
      await holder.rollback();
      const error = await action;
      assert.equal(await deletion, 'ok', name);
      assert.equal(error?.code, 'P0001', `${name}: ${error?.message}`);
    } finally {
      await Promise.all([holder, leaving, acting].map((t) => t.rollback()));
    }
  }
});

test('a guardian who leaves while making an invitation for their child', async () => {
  const guardian = await adult('Guardian');
  const kid = await child(guardian, 'Kid');
  const holder = await transaction();
  const [leaving, acting] = [await transaction(), await transaction()];
  try {
    await holder.query('select 1 from private.profiles where id = $1 for no key update', [kid.id]);
    await leaving.as(withCode(guardian));
    await acting.as(guardian);
    const deletion = leaving.rpc('delete_my_account').then(() => leaving.commit()).then(() => 'ok', (e) => e.message);
    await untilBlocked(leaving.client);
    const action = acting.rpc('child_create_invitation', { p_child_id: kid.id }).then(() => null, (e) => e);
    await untilBlocked(acting.client);
    await holder.rollback();
    assert.equal((await action)?.code, 'P0001');
    assert.equal(await deletion, 'ok');
  } finally {
    await Promise.all([holder, leaving, acting].map((t) => t.rollback()));
  }
});

test('an adult whom the store calls a teen cannot finish a Note ID request that was waiting', async () => {
  const [young, other] = [await adult('Young'), await adult('Other')];
  const noteId = await value('select note_id from private.profiles where id = $1', [other.id]);
  const { error } = await race(young, (t) => t.rpc('apply_age_signal', { p_max_age: 17 }), young, (t) => t.rpc('request_by_note_id', { p_note_id: noteId }));
  assert.equal(error?.message, 'not_allowed');
  assert.equal(await value('select count(*)::int from private.requests where from_id = $1', [young.id]), 0);
});

test('over the limit, a call is refused before it waits for anyone', async () => {
  const [a, b] = [await adult('Aa'), await adult('Bb')];
  const noteId = await value('select note_id from private.profiles where id = $1', [b.id]);
  const { code } = await rpc(b, 'create_invitation');
  await sql(`insert into private.rate_events (user_id, action)
    select $1, action from private.rate_limits, generate_series(1, max) where action in ('note_id_request', 'redeem')`, [a.id]);
  const holder = await transaction();
  try {
    await holder.query('select 1 from private.profiles where id = $1 for no key update', [b.id]);
    for (const [name, args] of [['request_by_note_id', { p_note_id: noteId }], ['redeem_invitation', { p_code: code }]]) {
      const result = await Promise.race([rpc(a, name, args).catch((e) => e.message), new Promise((r) => setTimeout(() => r('waited'), 2000))]);
      assert.equal(result, 'rate_limited', name);
    }
  } finally {
    await holder.rollback();
  }
});

test('a child finishes joining a month late, during the daily clean-up: nobody waits in a circle', async () => {
  const guardian = await adult('Guardian');
  const kid = await signUp('late');
  const { enrollment_id: p_enrollment_id, pairing_code: p_pairing_code } = await rpc(guardian, 'child_enroll',
    { p_consent_id: await grantedConsent(guardian), p_email: kid.email, p_display_name: 'Late' });
  const [joining, cleaning] = [await transaction(), await transaction()];
  try {
    // Holds off the clean-ups of other test files until this one is over.
    await cleaning.query(`select pg_advisory_xact_lock(hashtextextended('purge_expired', 0))`);
    await sql(`update auth.users set created_at = now() - interval '32 days', last_sign_in_at = now() - interval '25 hours' where id = $1`, [kid.id]);
    await sql(`update private.enrollments set created_at = now() - interval '31 days' where id = $1`, [p_enrollment_id]);
    // The first half of create_profile, by its own function; the clean-up runs; then the second half.
    await joining.query('select private.lock_enrollment($1, $2)', [kid.id, p_enrollment_id]);
    await cleaning.as('service_role');
    const cleaned = cleaning.rpc('purge_expired').then(() => cleaning.commit()).then(() => 'done', (e) => e.code);
    await Promise.race([cleaned, untilBlocked(cleaning.client)]);
    await joining.as(kid);
    const joined = await joining.rpc('create_profile', { p_display_name: 'Late', p_avatar: 'fox', p_birth_month: born(12), p_terms_version: TERMS, p_enrollment_id, p_pairing_code })
      .then(() => 'joined', (e) => (e.code === 'P0001' ? e.message : e.code));
    await joining.rollback();
    assert.equal(await cleaned, 'done');
    // The sign-up was older than a day, so it is gone. What matters: no deadlock (40P01) for either of them.
    assert.equal(joined, 'not_signed_in');
  } finally { await joining.rollback(); await cleaning.rollback(); }
});

/** What the app does: the database undid the whole call, so it is made again, at most twice. */
async function again(who, name, args) {
  const seen = [];
  for (let tries = 0; ; tries += 1) {
    try { return { result: await rpc(who, name, args), seen }; } catch (e) {
      if (e.code !== '40P01' || tries === 2) throw e;
      seen.push(e.code);
      await new Promise((r) => setTimeout(r, 50 + Math.random() * 200));
    }
  }
}

test('on a birthday, a call that needs a stranger can meet another one in a circle: one is undone, and trying again works', async () => {
  // Locked in the order of their ids: stranger, friend, birthday child. The birthday call has the last two and then asks for the first.
  const [stranger, friend, who] = [await adult('Stranger'), await teen('Friend'), await teen('Birthday')].sort((x, y) => (x.id < y.id ? -1 : 1));
  const mutual = await connect(stranger, friend);
  await connect(friend, who);
  const { code } = await rpc(stranger, 'create_invitation');
  await sql('update private.profiles set age_band = $2, band_changes_on = private.utc_day(now()), note_id = null, note_id_lookup = false where id = $1', [who.id, 'teen']);
  const holder = await transaction();
  let redeemed, sent;
  try {
    await holder.query('select 1 from private.profiles where id = $1 for no key update', [who.id]);
    redeemed = again(who, 'redeem_invitation', { p_code: code, p_adult_confirmed: true });
    const waiting = async (n) => { for (let i = 0; i < 200; i += 1) {
      if (await value(`select count(*)::int >= $2 from pg_stat_activity where wait_event_type = 'Lock' and query like 'select public.%' and pid in
        (select pid from pg_locks where not granted) and (query like '%redeem_invitation%' or query like '%send_letter%') and $1::uuid is not null`, [who.id, n])) return;
      await new Promise((r) => setTimeout(r, 20)); } throw new Error('nobody waited'); };
    await waiting(1);
    sent = again(stranger, 'send_letter', letterArgs(mutual));
    await waiting(2);
  } finally { await holder.rollback(); }
  const [one, two] = await Promise.all([redeemed, sent]);
  assert.deepEqual([...one.seen, ...two.seen], ['40P01'], 'the circle was really there, and once');
  assert.equal(one.result.ok, true);
  assert.equal(await value('select count(*)::int from private.requests where from_id = $1 and to_id = $2', [who.id, stranger.id]), 1);
  assert.equal(await value(`select count(*)::int from private.rate_events where user_id = $1 and action = 'redeem'`, [who.id]), 1, 'the undone try does not count');
  assert.equal(await value('select count(*)::int from private.letters where sender_id = $1', [stranger.id]), 1);
  assert.equal((await account(who)).profile.age_band, 'adult');
});
