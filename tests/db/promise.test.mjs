// The core promise, tested from the sender's chair: whatever the other person did, every reply to everything the sender
// can try afterwards is the same. Ids, times and codes are replaced by labels; everything else has to match exactly.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  account, adult, answer, child, connect, fails, letterArgs, purge, question, rpc, send, setState, sql, sync, value, withCode,
} from './helpers.mjs';

/** Replaces what differs between any two pairs of people, in order of appearance. */
function normaliser() {
  const names = new Map();
  const label = (kind) => (match) => {
    if (!names.has(match)) names.set(match, `${kind}${names.size}`);
    return names.get(match);
  };
  return (v) => JSON.stringify(v ?? null)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, label('id'))
    .replace(/t[0-9a-f]{8}-[a-z]+-[0-9a-f]{8}@example\.com/g, 'EMAIL')
    .replace(/NOTE-\w{6}/g, label('note'))
    .replace(/"code":"\w{10}"/g, '"code":"CODE"')
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'TIME').replace(/"\d{4}-\d\d-\d\d"/g, '"DAY"');
}

/** Two people with letters both ways; then the other one does something; then the sender tries everything. */
async function whatTheSenderSees(act) {
  const [x, y] = await Promise.all([adult('Sender'), adult('Reader')]);
  const c = await connect(x, y);
  const [note, open, answered] = [await send(x, c), await question(x, c), await question(x, c)];
  await answer(y, answered.id);
  const asked = await question(y, c);
  const { cursor } = await sync(x);
  await act({ x, y, c, letters: [note, open, answered] });

  const clean = normaliser();
  const seen = [];
  const attempt = async (what, name, args, who = x) => {
    const reply = await rpc(who, name, args).catch((e) => ({ error: `${e.code} ${e.message}` }));
    seen.push(`${what}: ${clean(reply)}`);
  };
  const look = async (when) => {
    await attempt(`account ${when}`, 'sync_account', {});
    await attempt(`letters ${when}`, 'sync_letters', { p_cursor: cursor, p_limit: 200 });
  };
  await look('first');
  await attempt('write', 'send_letter', letterArgs(c));
  await attempt('repeat', 'send_letter', letterArgs(c, { p_id: note.id }));
  await attempt('answer', 'send_answer', { p_letter_id: asked.id, p_body: 'Mine', p_stationery: 'cloud' });
  await attempt('nickname', 'set_connection_prefs', { p_id: c, p_patch: JSON.stringify({ nickname: 'Pal', muted: true }) });
  await look('after writing');
  await attempt('export', 'export_my_data', {}, withCode(x));
  await attempt('report', 'report', { p_user_id: y.id, p_letter_id: answered.id, p_reason: 'other', p_details: 'x' });
  await attempt('delete', 'set_letter_state', { p_letter_id: note.id, p_patch: JSON.stringify({ deleted: true }) });
  await attempt('repeat deleted', 'send_letter', letterArgs(c, { p_id: note.id }));
  await attempt('remove', 'remove_connection', { p_id: c });
  await attempt('block', 'block_user', { p_user_id: y.id });
  await look('after blocking');
  await attempt('unblock', 'unblock_user', { p_user_id: y.id });
  await look('last');
  return seen;
}

const compare = (expected, actual, name) => {
  assert.equal(actual.length, expected.length);
  actual.forEach((line, i) => assert.equal(line, expected[i], `"${name}" can be told apart by: ${line.split(':')[0]}`));
};

test('while connected, no reply tells what the reader did with the letters', async () => {
  const patch = (p) => async ({ y, letters }) => { for (const l of letters) await setState(y, l.id, p); };
  const nothing = await whatTheSenderSees(async () => undefined);
  assert.ok(nothing.some((l) => l.startsWith('write: {"letter"')), 'the script really writes');
  for (const [name, act] of Object.entries({
    opened: patch({ opened: true }),
    'put away': patch({ opened: true, archived: true, later: true, favorite: true }),
    deleted: patch({ deleted: true }),
    reported: async ({ x, y, letters }) => {
      for (const l of letters) await rpc(y, 'report', { p_user_id: x.id, p_letter_id: l.id, p_reason: 'child_safety', p_details: 'x' });
    },
    'muted and renamed': async ({ y, c }) => rpc(y, 'set_connection_prefs', { p_id: c, p_patch: JSON.stringify({ muted: true, nickname: 'Pest', color: 'sage' }) }),
  })) compare(nothing, await whatTheSenderSees(act), name);
});

test('once it ended, no reply tells a removal, a block, a report or a suspension apart', async () => {
  const removed = await whatTheSenderSees(({ y, c }) => rpc(y, 'remove_connection', { p_id: c }));
  assert.ok(removed.some((l) => l === 'write: {"error":"P0001 not_connected"}'), 'the connection really ended');
  const block = ({ x, y }) => rpc(y, 'block_user', { p_user_id: x.id });
  for (const [name, act] of Object.entries({
    blocked: block,
    'deleted everything and blocked': async (p) => {
      for (const l of p.letters) await setState(p.y, l.id, { deleted: true });
      await block(p);
    },
    'reported and blocked': async (p) => {
      await rpc(p.y, 'report', { p_user_id: p.x.id, p_letter_id: p.letters[0].id, p_reason: 'harassment', p_details: '' });
      await block(p);
    },
    suspended: ({ y }) => sql(`update private.profiles set status = 'suspended' where id = $1`, [y.id]),
  })) compare(removed, await whatTheSenderSees(act), name);
});

/** The hints of the requests that somebody sees as still waiting. */
const waiting = async (user) => (await account(user)).requests_out.map((r) => r.hint);
const ENDINGS = [
  ['removed', (y, x, c) => rpc(y, 'remove_connection', { p_id: c }), async () => undefined],
  ['blocked', (y, x) => rpc(y, 'block_user', { p_user_id: x.id }), (y, x) => rpc(y, 'unblock_user', { p_user_id: x.id })],
];

test('blocking someone after asking by Note ID does not show whether they had blocked first', async () => {
  const seen = {};
  for (const [name, act] of ENDINGS) {
    const [x, y] = await Promise.all([adult(), adult()]);
    const c = await connect(x, y);
    await send(x, c);
    await act(y, x, c);
    await rpc(x, 'request_by_note_id', { p_note_id: y.noteId });
    assert.deepEqual(await waiting(x), [y.noteId], 'so far both look the same');
    await rpc(x, 'block_user', { p_user_id: y.id });
    seen[name] = (await waiting(x)).length;
  }
  assert.equal(seen.blocked, seen.removed, `requests still shown: ${JSON.stringify(seen)}`);
});

test('connecting again does not show that one had been blocked before', async () => {
  const seen = {};
  for (const [name, act, undo] of ENDINGS) {
    const [x, y] = await Promise.all([adult(), adult()]);
    await act(y, x, await connect(x, y));
    await rpc(x, 'request_by_note_id', { p_note_id: y.noteId });
    await undo(y, x);
    await connect(y, x);
    assert.equal((await account(x)).connections[0].active, true);
    seen[name] = (await waiting(x)).length;
  }
  assert.equal(seen.blocked, seen.removed, `requests still shown while connected: ${JSON.stringify(seen)}`);
});

test('a letter that waited on a phone is refused in the same words after a removal and after a block, and never arrives', async () => {
  for (const act of [(y, x, c) => rpc(y, 'remove_connection', { p_id: c }), (y, x) => rpc(y, 'block_user', { p_user_id: x.id })]) {
    const [x, y] = await Promise.all([adult(), adult()]);
    const c = await connect(x, y);
    await act(y, x, c);
    await assert.rejects(send(x, c), { message: 'not_connected' });
    assert.deepEqual((await sync(y)).letters, []);
    assert.deepEqual((await account(x)).connections, []);
  }
});

const suspend = (y) => sql(`update private.profiles set status = 'suspended' where id = $1`, [y.id]);
const ask = (x, noteId) => rpc(x, 'request_by_note_id', { p_note_id: noteId });
const remove = (y, x, c) => rpc(y, 'remove_connection', { p_id: c });
const block = (y, x) => rpc(y, 'block_user', { p_user_id: x.id });
/** Why a request by Note ID does not reach someone. `before` it is sent, `after`, and what makes meeting again possible. */
const REASONS = {
  ignored: { before: remove },
  declined: { before: remove, after: async (y) => rpc(y, 'decline_request', { p_id: (await account(y)).requests_in[0].id }) },
  'declined, cancelled and asked again': {
    before: async (y, x, c) => {
      await remove(y, x, c);
      await ask(x, y.noteId);
      await rpc(y, 'decline_request', { p_id: (await account(y)).requests_in[0].id });
      await rpc(x, 'cancel_request', { p_id: (await account(x)).requests_out[0].id });
    },
  },
  blocked: { before: block, undo: (y, x) => rpc(y, 'unblock_user', { p_user_id: x.id }) },
  'not found by Note ID': { before: async (...p) => { await remove(...p); await rpc(p[0], 'set_note_id_lookup', { p_enabled: false }); } },
  'has a new Note ID': { before: async (...p) => { await remove(...p); await rpc(p[0], 'rotate_note_id'); } },
  'has had two new Note IDs, one after the request': {
    before: async (...p) => { await remove(...p); await rpc(p[0], 'rotate_note_id'); }, after: (y) => rpc(y, 'rotate_note_id') },
  'turned out to be a teen': { before: async (...p) => { await remove(...p); await rpc(p[0], 'apply_age_signal', { p_max_age: 15 }); } },
  'suspended while connected': { before: suspend, undo: (y) => sql(`update private.profiles set status = 'active' where id = $1`, [y.id]), stillConnected: true },
};
const LATER = {
  'block, unblock and ask again': async (x, y, look) => {
    await rpc(x, 'block_user', { p_user_id: y.id });
    await look();
    await rpc(x, 'unblock_user', { p_user_id: y.id });
    await look();
    await ask(x, y.noteId);
  },
  'meet by the sender’s code': async (x, y, look, why) => { await why.undo?.(y, x); if (!why.stillConnected) await connect(y, x); },
  'meet by the other person’s code': async (x, y, look, why) => { await why.undo?.(y, x); if (!why.stillConnected) await connect(x, y); },
  'ask twice and cancel': async (x, y, look) => {
    await ask(x, y.noteId);
    await look();
    await rpc(x, 'cancel_request', { p_id: (await account(x)).requests_out[0].id });
    await look();
    await ask(x, y.noteId);
  },
  'the other person leaves': (x, y) => sql('delete from auth.users where id = $1', [y.id]),
  'the request expires': async (x, y, look) => {
    await sql(`update private.requests set expires_at = now() - interval '1 second' where from_id = $1`, [x.id]);
    await look();
    await purge();
    await ask(x, y.noteId);
  },
  'the sender is lowered to teen': (x) => rpc(x, 'apply_age_signal', { p_max_age: 15 }),
};

for (const [later, step] of Object.entries(LATER)) {
  test(`why a request did not arrive never shows: ${later}`, async () => {
    const seen = {};
    for (const [name, why] of Object.entries(REASONS)) {
      // A suspension that is lifted leaves the two connected, which is what lifting is for.
      if (why.stillConnected && later.startsWith('meet')) continue;
      const [x, y] = await Promise.all([adult('Sender'), adult('Reader')]);
      const c = await connect(x, y);
      await send(y, c); // so that the sender can always block
      await why.before(y, x, c);
      const states = [];
      const look = async () => {
        const out = (await rpc(withCode(x), 'export_my_data')).account.requests_out;
        assert.deepEqual((await account(x)).requests_out, out);
        states.push(out.map((r) => [Object.keys(r).sort().join(), r.hint === y.noteId]));
        assert.ok(!JSON.stringify(out).includes(y.id), 'the target is never named');
      };
      states.push(await ask(x, y.noteId));
      await why.after?.(y, x);
      await look();
      await step(x, y, look, why);
      await look();
      seen[name] = states;
    }
    for (const [name, states] of Object.entries(seen)) assert.deepEqual(states, seen.ignored, name);
    assert.ok(seen.ignored[1].length === 1, 'the request was really listed');
  });
}

test('someone who was not reached is not told either, and a Note ID that was given up is never handed out again', async () => {
  const [x, y] = await Promise.all([adult('Sender'), adult('Reader')]);
  await block(y, x, await connect(x, y).then(async (c) => { await send(x, c); return c; }));
  await ask(x, y.noteId);
  const { requests_in: listed } = await account(y);
  const exported = (await rpc(withCode(y), 'export_my_data')).account.requests_in;
  assert.deepEqual([listed, exported], [[], []]);
  await rpc(y, 'unblock_user', { p_user_id: x.id });
  assert.deepEqual((await account(y)).requests_in, []);
  const id = await value('select id from private.requests where from_id = $1 and target_id = $2 and to_id is null', [x.id, y.id]);
  assert.ok(id);
  for (const fn of ['accept_request', 'decline_request']) await fails('not_found', rpc(y, fn, { p_id: id }));

  await rpc(y, 'rotate_note_id');
  assert.equal(await value('select user_id from private.retired_note_ids where note_id = $1', [y.noteId]), y.id);
  assert.deepEqual(await ask(y, y.noteId), { ok: true }, 'one’s own old one is like any unknown one');
  assert.equal((await account(y)).requests_out.length, 1);
  await sql('delete from auth.users where id = $1', [y.id]);
  assert.equal(await value('select count(*)::int from private.retired_note_ids where note_id = $1', [y.noteId]), 0);
  await rpc(x, 'cancel_request', { p_id: id });
  await ask(x, y.noteId);
  assert.deepEqual(await waiting(x), [y.noteId], 'a person who left, like a Note ID that never existed');
});

test('a guardian sees the same after the child asked, whatever the other person did, and so does the child', async () => {
  const redeem = async (kid, y) => rpc(kid, 'redeem_invitation', { p_code: (await rpc(y, 'create_invitation')).code, p_adult_confirmed: true });
  const reasons = {
    ignored: {},
    declined: { after: async (y) => rpc(y, 'decline_request', { p_id: (await account(y)).requests_in[0].id }) },
    'declined and code used again': {
      before: async (y, kid) => {
        await redeem(kid, y);
        await rpc(y, 'decline_request', { p_id: (await account(y)).requests_in[0].id });
        await rpc(kid, 'cancel_request', { p_id: (await account(kid)).requests_out[0].id });
      },
    },
    blocked: { before: block },
    'blocked afterwards': { after: block },
    suspended: { code: true, before: suspend },
  };
  for (const approve of [true, false, 'child cancels']) {
    const seen = {};
    for (const [name, why] of Object.entries(reasons)) {
      const guardian = await adult('Guardian');
      const [kid, y] = [await child(guardian), await adult('Reader')];
      const c = await connect(kid, y, guardian);
      if (!why.code) await remove(y, kid, c);
      const early = why.code ? await rpc(y, 'create_invitation') : null;
      if (why.before) {
        // Blocking needs someone to block; a request that is waiting will do.
        if (why.before === block) {
          const { request_id: id } = await redeem(kid, y);
          await block(y, { id });
          await rpc(kid, 'cancel_request', { p_id: id });
        } else await why.before(y, kid);
      }
      const { request_id: id } = early
        ? await rpc(kid, 'redeem_invitation', { p_code: early.code, p_adult_confirmed: true }) : await redeem(kid, y);
      await why.after?.(y, { id });
      const states = [];
      const look = async () => states.push([
        (await account(guardian)).children[0].pending.map(({ id: _, created_at: __, ...rest }) => rest),
        (await account(kid)).requests_out.map((r) => r.hint)]);
      await look();
      const decide = (p_approve) => rpc(guardian, 'child_decide_request', { p_request_id: id, p_approve }).catch((e) => e.message);
      if (approve === 'child cancels') states.push(await rpc(kid, 'cancel_request', { p_id: id }));
      else states.push(await decide(approve));
      await look();
      states.push(await decide(true), await decide(false));
      await look();
      seen[name] = states;
    }
    for (const [name, states] of Object.entries(seen)) assert.deepEqual(states, seen.ignored, `${name}, ${approve}`);
    assert.equal(seen.ignored[0][0].length, 1, 'there was something to decide');
    assert.deepEqual(seen.ignored[2][0], [], 'and once decided or cancelled it is gone');
  }
});

test('one decision of the guardian covers every request of the child to the same person', async () => {
  const guardian = await adult('Guardian');
  const [kid, y] = [await child(guardian), await adult('Reader')];
  for (let i = 0; i < 2; i += 1) {
    await rpc(kid, 'redeem_invitation', { p_code: (await rpc(y, 'create_invitation')).code, p_adult_confirmed: true });
  }
  const pending = async () => (await account(guardian)).children[0].pending;
  assert.equal((await pending()).length, 2);
  assert.equal((await account(y)).requests_in.length, 1, 'only the first arrived');
  // The guardian decides on the one that did not arrive.
  await rpc(guardian, 'child_decide_request', { p_request_id: (await pending())[1].id, p_approve: true });
  assert.deepEqual(await pending(), []);
  await rpc(y, 'accept_request', { p_id: (await account(y)).requests_in[0].id });
  assert.equal((await account(kid)).connections.length, 1);
  assert.deepEqual((await account(kid)).requests_out, []);
});
