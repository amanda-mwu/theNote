// Letters, answers, stamps, private state, limits and sync.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import {
  account, addSession, adult, answer, connect, fails, letterArgs, question, rpc, send, setState, sql, sync, uuid, value,
} from './helpers.mjs';

let a, b, ab;
before(async () => {
  [a, b] = await Promise.all([adult('Ana'), adult('Ben')]);
  ab = await connect(a, b);
});
const attempt = (extra, who = a) => rpc(who, 'send_letter', letterArgs(ab, extra));

test('a letter arrives with its style, and both see it from their own side', async () => {
  const [x, y] = await Promise.all([adult(), adult()]);
  const c = await connect(x, y);
  const args = letterArgs(c, { p_body: '  Cafe\u0301 \u{1F98A}\n', p_stationery: 'sunset', p_envelope: 'kraft', p_stamp: 'moon', p_seal: 'leaf' });
  const { letter, new_stamp } = await rpc(x, 'send_letter', args);
  assert.equal(new_stamp, 'crane');
  assert.match(letter.sent_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  const { sent_at, ...rest } = letter;
  assert.deepEqual(rest, { id: args.p_id, kind: 'note', mine: true, other_id: y.id, body: 'Caf\u00e9 \u{1F98A}', stationery: 'sunset',
    envelope: 'kraft', stamp: 'moon', seal: 'leaf', answer: null, opened_at: null, favorite: false, archived: false, later: false });
  assert.deepEqual((await sync(y)).letters, [{ ...letter, mine: false, other_id: x.id }]);
});

test('text limits count code points after trimming', async () => {
  await attempt({ p_body: ` ${'\u{1F98A}'.repeat(1500)}\u00a0` });
  await fails('too_long', attempt({ p_body: 'x'.repeat(1501) }));
  await fails('too_long', attempt({ p_kind: 'question', p_body: 'x'.repeat(401) }));
  await fails('too_long', attempt({ p_body: 'x'.repeat(100000) }));
  for (const empty of ['', '   \n', '\u3000\ufeff', '\u200b', null]) await fails('empty_text', attempt({ p_body: empty }));
});

test('unknown styles, kinds and missing values are refused without leaving anything behind', async () => {
  const earlier = await value('select count(*)::int from private.letters where sender_id = $1', [a.id]);
  for (const bad of [{ p_kind: 'poem' }, { p_stationery: 'lava' }, { p_envelope: null }, { p_stamp: 'gold' }, { p_seal: '' }, { p_id: null }]) {
    await fails('invalid_input', attempt(bad));
  }
  await fails('not_connected', attempt({ p_connection_id: uuid() }));
  await fails('not_connected', attempt({ p_connection_id: null }));
  assert.equal(await value('select count(*)::int from private.letters where sender_id = $1', [a.id]), earlier);
});

test('the content filter sees through case, accents, digits and punctuation, and lets worried friends through', async () => {
  for (const bad of ['Go kill yourself.', 'just K1LL   yourself', 'go d\u00ede', '\uff4b\uff59\uff53', 'I will k\u200bill you!', "I'm going to kill you"]) {
    await fails('content_blocked', attempt({ p_body: bad }));
  }
  const q = await question(a, ab);
  await fails('content_blocked', answer(b, q.id, 'you should die'));
  for (const fine of ['Please don\u2019t kill yourself, I am coming over', 'That exam nearly killed me', 'skys the limit', 'I will die 4 this cake']) {
    await attempt({ p_body: fine });
  }
});

test('the same id again returns the stored letter; another person cannot take or probe it', async () => {
  const args = letterArgs(ab, { p_body: 'Once' });
  const first = await rpc(a, 'send_letter', args);
  const again = await rpc(a, 'send_letter', { ...args, p_body: 'Changed' });
  assert.deepEqual(again, { letter: first.letter, new_stamp: null });
  await fails('invalid_input', rpc(b, 'send_letter', args));
  assert.equal((await sync(b)).letters.filter((l) => l.id === args.p_id).length, 1);
});

test('retrying after deleting one’s own copy says the same whether or not the other person deleted theirs', async () => {
  const kept = letterArgs(ab);
  const purged = letterArgs(ab);
  for (const args of [kept, purged]) {
    await rpc(a, 'send_letter', args);
    await setState(a, args.p_id, { deleted: true });
  }
  await setState(b, purged.p_id, { deleted: true });
  assert.equal(await value('select count(*)::int from private.letters where id = $1', [purged.p_id]), 0);
  for (const args of [kept, purged]) await fails('not_found', rpc(a, 'send_letter', args));
  assert.equal(await value('select count(*)::int from private.letters where id = any($1)', [[kept.p_id, purged.p_id]]), 1);
});

test('answers: one only, the same again is fine, a different one is refused', async () => {
  const q = await question(a, ab);
  const { letter } = await answer(b, q.id, ' Yes ');
  assert.deepEqual([letter.answer.body, letter.answer.stationery, letter.mine], ['Yes', 'cloud', false]);
  assert.deepEqual(await answer(b, q.id, 'Yes'), { letter });
  await fails('already_answered', answer(b, q.id, 'No'));
  await fails('empty_text', answer(b, q.id, ' '));
  await fails('too_long', answer(b, q.id, 'x'.repeat(1501)));
  assert.equal((await sync(a)).letters.find((l) => l.id === q.id).answer.body, 'Yes');
  await setState(b, q.id, { deleted: true });
  await fails('not_found', answer(b, q.id, 'Yes'));
});

test('answering needs a connection, but repeating a delivered answer does not', async () => {
  const [x, y] = await Promise.all([adult(), adult()]);
  const c = await connect(x, y);
  const [one, two] = [await question(x, c), await question(x, c)];
  await answer(y, one.id, 'Sent');
  await rpc(x, 'remove_connection', { p_id: c });
  await fails('not_connected', answer(y, two.id));
  assert.equal((await answer(y, one.id, 'Sent')).letter.answer.body, 'Sent');
});

test('nothing the recipient does changes anything the sender can see', async () => {
  const [x, y] = await Promise.all([adult(), adult()]);
  const c = await connect(x, y);
  const letters = [await send(x, c), await question(x, c)];
  const everything = async () => JSON.stringify([await account(x), await sync(x), await rpc(x, 'list_sessions'),
    await value(`select jsonb_agg(to_jsonb(m)) from private.mailbox m where owner_id = $1`, [x.id]),
    await value('select last_seq::text from private.mailbox_counters where owner_id = $1', [x.id])]);
  const earlier = await everything();
  const { cursor } = await sync(x);
  for (const l of letters) {
    await setState(y, l.id, { opened: true, favorite: true, archived: true, later: true });
    await rpc(y, 'report', { p_user_id: x.id, p_letter_id: l.id, p_reason: 'other', p_details: 'x' });
    await setState(y, l.id, { deleted: true });
  }
  assert.equal(await everything(), earlier);
  assert.deepEqual(await sync(x, cursor), { letters: [], removed: [], cursor, has_more: false });
  // Nor does it matter to the sender's devices that the letter was purged once both deleted it.
  await setState(x, letters[0].id, { deleted: true });
  const own = await sync(x, cursor);
  assert.deepEqual(own.removed, [letters[0].id]);
  assert.equal(await value('select count(*)::int from private.letters where id = $1', [letters[0].id]), 0);
});

test('when the other person deletes last, the first person’s devices hear nothing new', async () => {
  const [x, y] = await Promise.all([adult(), adult()]);
  const l = await send(x, await connect(x, y));
  await setState(x, l.id, { deleted: true });
  const { cursor } = await sync(x);
  await setState(y, l.id, { deleted: true });
  assert.deepEqual(await sync(x, cursor), { letters: [], removed: [], cursor, has_more: false });
});

test('private state: validated, idempotent and carried to one’s other devices', async () => {
  const l = await send(a, ab);
  const { cursor } = await sync(b);
  await setState(b, l.id, { opened: true, later: true });
  const phone = await addSession(b);
  const [seen] = (await sync(phone, cursor)).letters;
  assert.deepEqual([seen.id, seen.later, seen.favorite], [l.id, true, false]);
  assert.ok(seen.opened_at);
  await setState(b, l.id, { opened: true, later: false });
  const [later] = (await sync(phone, cursor)).letters;
  assert.deepEqual([later.opened_at, later.later], [seen.opened_at, false]);
  for (const bad of [{ opened: false }, { deleted: false }, { opened: null }, { favorite: 'yes' }, { body: 'x' }, { seq: 1 }]) {
    await fails('invalid_input', setState(b, l.id, bad));
  }
  await setState(b, l.id, { deleted: true });
  await setState(b, l.id, { deleted: true });
  await fails('not_found', setState(b, l.id, { favorite: true }));
  assert.ok((await sync(phone, cursor)).removed.includes(l.id));
});

test('stamps unlock at their thresholds, one giving day per UTC date, and cannot be claimed', async () => {
  const thresholds = await sql('select stamp::text, giving_days as days from private.stamps where giving_days > 0 order by 2');
  const [x, y] = await Promise.all([adult(), adult()]);
  const c = await connect(x, y);
  const setDays = async (n) => {
    await sql('delete from private.giving_days where user_id = $1', [x.id]);
    await sql('insert into private.giving_days select $1, private.utc_day(now()) - i from generate_series(1, $2::int) i', [x.id, n]);
  };
  for (const { stamp, days } of thresholds) {
    await setDays(days - 1);
    await sql('delete from private.unlocked_stamps where user_id = $1 and stamp = $2', [x.id, stamp]);
    await sql('delete from private.rate_events where user_id = $1', [x.id]);
    await fails('stamp_locked', rpc(x, 'send_letter', letterArgs(c, { p_stamp: stamp })));
    assert.equal((await rpc(x, 'send_letter', letterArgs(c))).new_stamp, stamp);
    assert.equal((await rpc(x, 'send_letter', letterArgs(c, { p_stamp: stamp, p_kind: 'question' }))).new_stamp, null, 'one day counts once');
    assert.equal((await account(x)).stamps.giving_days, days);
  }
  await setDays(9);
  assert.equal((await rpc(x, 'send_letter', letterArgs(c))).new_stamp, null, 'no stamp between thresholds');
  assert.equal((await account(x)).stamps.unlocked.length, 12);
  // Receiving and answering earn nothing.
  await answer(y, (await question(x, c)).id);
  assert.deepEqual([(await account(y)).stamps.giving_days, (await account(y)).stamps.unlocked.length], [0, 3]);
});

test('yesterday, one millisecond before midnight UTC, was another giving day', async () => {
  const [x, y] = await Promise.all([adult(), adult()]);
  const c = await connect(x, y);
  await sql(`insert into private.giving_days values ($1, private.utc_day(date_trunc('day', now(), 'UTC') - interval '1 millisecond'))`, [x.id]);
  await send(x, c);
  assert.equal((await account(x)).stamps.giving_days, 2);
  assert.equal(await value('select max(day) = private.utc_day(max(l.sent_at)) from private.giving_days g join private.letters l on l.sender_id = g.user_id where user_id = $1', [x.id]), true);
});

test('stamps and giving days survive the deletion of the letters that earned them', async () => {
  const [x, y] = await Promise.all([adult(), adult()]);
  const l = await send(x, await connect(x, y));
  for (const who of [x, y]) await setState(who, l.id, { deleted: true });
  const { stamps } = await account(x);
  assert.deepEqual([stamps.giving_days, stamps.unlocked.map((s) => s.stamp).includes('crane')], [1, true]);
});

test('limits: 60 letters an hour, 200 a day, 60 answers an hour; repeats are free', async () => {
  const [x, y] = await Promise.all([adult(), adult()]);
  const c = await connect(x, y);
  const fill = (who, action, n, ago) => sql(
    `insert into private.rate_events select $1, $2, now() - $4::interval from generate_series(1, $3::int)`, [who.id, action, n, ago]);
  const q = await question(x, c);
  await fill(x, 'letter', 58, '59 minutes');
  const last = letterArgs(c);
  await rpc(x, 'send_letter', last);
  await fails('rate_limited', rpc(x, 'send_letter', letterArgs(c)));
  await rpc(x, 'send_letter', last);
  await sql(`update private.rate_events set at = now() - interval '61 minutes' where user_id = $1`, [x.id]);
  await rpc(x, 'send_letter', letterArgs(c));
  await fill(x, 'letter', 139, '23 hours');
  await fails('rate_limited', rpc(x, 'send_letter', letterArgs(c)));
  await sql(`update private.rate_events set at = now() - interval '25 hours' where user_id = $1`, [x.id]);
  await rpc(x, 'send_letter', letterArgs(c));

  await fill(y, 'answer', 59, '59 minutes');
  await answer(y, q.id, 'Sixtieth');
  await answer(y, q.id, 'Sixtieth');
  await sql('delete from private.rate_events where user_id = $1', [x.id]);
  await fails('rate_limited', answer(y, (await question(x, c)).id));
});

test('sync pages through everything once, in order, and then only what changed', async () => {
  const [x, y] = await Promise.all([adult(), adult()]);
  const c = await connect(x, y);
  assert.deepEqual(await sync(x), { letters: [], removed: [], cursor: null, has_more: false });
  const sent = [];
  for (let i = 0; i < 7; i += 1) sent.push((await send(i % 2 ? x : y, c, { p_body: `n${i}` })).id);
  await setState(x, sent[3], { deleted: true });
  const got = []; const removed = []; let cursor = null; let pages = 0; let more = true;
  while (more) {
    const page = await sync(x, cursor, 3);
    assert.ok(page.letters.length + page.removed.length <= 3);
    got.push(...page.letters.map((l) => l.id)); removed.push(...page.removed);
    ({ cursor, has_more: more } = page); pages += 1;
  }
  assert.equal(pages, 3);
  assert.deepEqual(got, sent.filter((id) => id !== sent[3]));
  assert.deepEqual(removed, [sent[3]]);
  await setState(x, sent[0], { favorite: true });
  const next = await sync(x, cursor);
  assert.deepEqual([next.letters.map((l) => l.id), next.has_more], [[sent[0]], false]);
  assert.equal((await sync(x, null, 100000)).letters.length, 6);
  assert.equal((await sync(x, null, -5)).letters.length, 1);
  for (const bad of ['abc', '-1', '', '1e9', '9'.repeat(40)]) await fails('invalid_input', sync(x, bad));
});

test('a position the mailbox has not reached, as after a restore, is refused; the last one is not, even when that letter is gone', async () => {
  const [x, y] = await Promise.all([adult(), adult()]);
  const c = await connect(x, y);
  await fails('invalid_input', sync(x, '1'));
  assert.deepEqual((await sync(x, '0')).letters, []);
  await send(y, c);
  const last = await send(y, c);
  const { cursor } = await sync(x);
  const nothingNew = { letters: [], removed: [], cursor, has_more: false };
  assert.deepEqual(await sync(x, cursor), nothingNew);
  await fails('invalid_input', sync(x, String(Number(cursor) + 1)));
  await setState(x, last.id, { deleted: true });
  const gone = await sync(x, cursor);
  assert.deepEqual(gone.removed, [last.id]);
  assert.deepEqual(await sync(x, gone.cursor), { ...nothingNew, cursor: gone.cursor });
  await fails('invalid_input', sync(x, String(Number(gone.cursor) + 1)));
});
