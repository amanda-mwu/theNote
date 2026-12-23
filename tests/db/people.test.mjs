// Requests, invitations, connections, blocks and the promise that a "no" is never shown.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  account, adult, ask, connect, connectionId, fails, letterArgs, rpc, send, setState, sql, teen, uuid, value,
} from './helpers.mjs';

const request = (user, noteId) => rpc(user, 'request_by_note_id', { p_note_id: noteId });
/** What the sender sees, without the parts that differ for any two requests. */
const seen = async (user) => (await account(user)).requests_out.map(({ id, created_at, expires_at, hint, ...rest }) => ({
  rest, id: typeof id, hint: hint.replace(/NOTE-\w{6}/, 'NOTE-X'), days: Math.round((Date.parse(expires_at) - Date.parse(created_at)) / 864e5),
}));

test('unknown, declined, blocked, hidden, suspended and ordinary Note IDs look identical to the sender', async () => {
  const targets = await Promise.all(['Plain', 'Declines', 'Blocks', 'Hidden', 'Suspended', 'Deletes'].map((n) => adult(n)));
  const [plain, declines, blocks, hidden, suspended, deletes] = targets;
  const askers = await Promise.all([...targets, null].map(() => adult('Asker')));

  await connect(askers[2], blocks);
  await rpc(blocks, 'block_user', { p_user_id: askers[2].id });
  await rpc(hidden, 'set_note_id_lookup', { p_enabled: false });
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [suspended.id]);

  const replies = [];
  const views = [];
  for (const [i, asker] of askers.entries()) {
    replies.push(await request(asker, targets[i]?.noteId ?? 'NOTE-ZZZZZZ'));
    if (targets[i] === declines) {
      await rpc(declines, 'decline_request', { p_id: (await account(declines)).requests_in[0].id });
    }
    if (targets[i] === deletes) await sql('delete from auth.users where id = $1', [deletes.id]);
    views.push(await seen(asker));
  }
  for (const r of replies) assert.deepEqual(r, { ok: true });
  for (const v of views) assert.deepEqual(v, [{ rest: {}, id: 'string', hint: 'NOTE-X', days: 30 }]);
  // The targets themselves: only the ordinary one is asked anything.
  assert.equal((await account(plain)).requests_in.length, 1);
  for (const t of [declines, blocks, hidden]) assert.equal((await account(t)).requests_in.length, 0);

  // Asking again, and cancelling, behave the same for all of them too.
  for (const [i, asker] of askers.entries()) {
    assert.deepEqual(await request(asker, targets[i]?.noteId ?? 'NOTE-ZZZZZZ'), { ok: true });
    const [out] = (await account(asker)).requests_out;
    assert.deepEqual(await rpc(asker, 'cancel_request', { p_id: out.id }), { ok: true });
    assert.deepEqual(await seen(asker), []);
  }
});

test('cancelling and asking again does not get past a "no"', async () => {
  const [a, b] = await Promise.all([adult(), adult()]);
  await request(a, b.noteId);
  await rpc(b, 'decline_request', { p_id: (await account(b)).requests_in[0].id });
  await rpc(a, 'cancel_request', { p_id: (await account(a)).requests_out[0].id });
  await request(a, b.noteId);
  assert.equal((await account(b)).requests_in.length, 0);
  assert.equal((await account(a)).requests_out.length, 1);
  // A new Note ID leads to the same person, and to the same "no".
  const { note_id } = await rpc(b, 'rotate_note_id');
  await request(a, note_id);
  assert.equal((await account(b)).requests_in.length, 0);
});

test('Note IDs: own and malformed ones are refused, spaces and case are forgiven, limited to 10 a day', async () => {
  const [a, b] = await Promise.all([adult(), adult()]);
  await fails('invalid_input', request(a, a.noteId));
  for (const bad of ['', null, 'NOTE-12', 'NOTE-OOOOOO', 'x'.repeat(5000)]) await fails('invalid_input', request(a, bad));
  await request(a, ` ${b.noteId.toLowerCase()} `);
  assert.equal((await account(b)).requests_in[0].other_is_adult, null);
  for (let i = 0; i < 9; i += 1) await request(a, 'NOTE-ZZZZZ' + '23456789A'[i]);
  await fails('rate_limited', request(a, 'NOTE-ZZZZZB'));
  assert.equal((await account(a)).requests_out.length, 10);
});

test('an expired request disappears for both and cannot be accepted', async () => {
  const [a, b] = await Promise.all([adult(), adult()]);
  await request(a, b.noteId);
  const [{ id }] = (await account(b)).requests_in;
  await sql(`update private.requests set expires_at = now() - interval '1 second' where id = $1`, [id]);
  await fails('not_found', rpc(b, 'accept_request', { p_id: id }));
  assert.equal((await account(a)).requests_out.length + (await account(b)).requests_in.length, 0);
});

test('invitations: one use, not one’s own, not revoked, not expired; every failure is the same and is counted', async () => {
  const [a, b, c] = await Promise.all([adult(), teen(), adult()]);
  const invite = () => rpc(a, 'create_invitation');
  const redeem = (who, code) => rpc(who, 'redeem_invitation', { p_code: code, p_adult_confirmed: true });

  const one = await invite();
  assert.match(one.code, /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{10}$/);
  assert.equal(Math.round((Date.parse(one.expires_at) - Date.now()) / 864e5), 7);
  const stored = JSON.stringify(await sql('select * from private.invitations where id = $1', [one.id]));
  assert.ok(!stored.includes(one.code), 'only a hash is stored');
  assert.deepEqual((await account(a)).invitations.map((i) => Object.keys(i).sort()), [['created_at', 'expires_at', 'id']]);

  await fails('invalid_code', redeem(a, one.code));
  const reply = await redeem(b, `${one.code.slice(0, 5).toLowerCase()}-${one.code.slice(5)} `);
  assert.deepEqual(reply, { ok: true, request_id: (await account(b)).requests_out[0].id, other_is_adult: true });
  assert.deepEqual((await account(b)).requests_out.map((r) => r.hint), ['Invitation']);
  assert.equal((await account(a)).connections.length, 0, 'the inviter still has to accept');
  await fails('invalid_code', redeem(c, one.code));
  await fails('invalid_code', redeem(b, one.code));

  const revoked = await invite();
  await rpc(a, 'revoke_invitation', { p_id: revoked.id });
  await fails('invalid_code', redeem(c, revoked.code));
  const expired = await invite();
  await sql(`update private.invitations set expires_at = now() where id = $1`, [expired.id]);
  await fails('invalid_code', redeem(c, expired.code));
  await fails('invalid_code', redeem(c, 'WRONGCODE2'));
  await fails('invalid_code', redeem(c, null));

  const failed = () => value(`select count(*)::int from private.rate_events where user_id = $1 and action = 'redeem'`, [c.id]);
  assert.equal(await failed(), 5);
  for (let i = 0; i < 5; i += 1) await fails('invalid_code', redeem(c, 'WRONGCODE2'));
  await fails('rate_limited', redeem(c, (await invite()).code));
});

test('10 invitations a day', async () => {
  const a = await adult();
  for (let i = 0; i < 10; i += 1) await rpc(a, 'create_invitation');
  await fails('rate_limited', rpc(a, 'create_invitation'));
});

test('a blocked person who redeems a code learns nothing', async () => {
  const [a, blocked, other] = await Promise.all([adult(), adult(), adult()]);
  await connect(a, blocked);
  await rpc(a, 'block_user', { p_user_id: blocked.id });
  const codes = [await rpc(a, 'create_invitation'), await rpc(a, 'create_invitation')];
  const results = [];
  for (const [i, who] of [blocked, other].entries()) {
    const { request_id, ...reply } = await rpc(who, 'redeem_invitation', { p_code: codes[i].code });
    assert.equal(request_id, (await account(who)).requests_out[0].id);
    results.push([reply, await seen(who)]);
    await fails('invalid_code', rpc(who, 'redeem_invitation', { p_code: codes[i].code }));
  }
  assert.deepEqual(results[0], results[1]);
  assert.deepEqual(results[0][0], { ok: true, other_is_adult: null });
  assert.equal((await account(a)).requests_in.length, 1);
});

test('accepting connects both, twice is fine, and settles every other request between them', async () => {
  const [a, b] = await Promise.all([adult('Aa'), adult('Bb')]);
  await request(a, b.noteId);
  await request(b, a.noteId);
  const [{ id }] = (await account(b)).requests_in;
  await fails('not_found', rpc(a, 'accept_request', { p_id: id }));
  await rpc(b, 'accept_request', { p_id: id });
  await rpc(b, 'accept_request', { p_id: id });
  await fails('not_found', rpc(b, 'decline_request', { p_id: id }));
  for (const [me, name] of [[a, 'Bb'], [b, 'Aa']]) {
    const s = await account(me);
    assert.deepEqual([s.requests_in, s.requests_out], [[], []]);
    assert.equal(s.connections.length, 1);
    assert.deepEqual([s.connections[0].display_name, s.connections[0].active, s.connections[0].favorite], [name, true, false]);
  }
});

test('nicknames and labels are private to their owner and validated', async () => {
  const [a, b] = await Promise.all([adult(), adult()]);
  const id = await connect(a, b);
  const prefs = (patch) => rpc(a, 'set_connection_prefs', { p_id: id, p_patch: JSON.stringify(patch) });
  await prefs({ nickname: ' Sunny ', label: 'custom', label_custom: 'Pen pal', color: 'sage', favorite: true, muted: true, stationery: 'cloud' });
  let mine = (await account(a)).connections[0];
  assert.deepEqual([mine.nickname, mine.label, mine.label_custom, mine.color, mine.favorite, mine.muted, mine.stationery],
    ['Sunny', 'custom', 'Pen pal', 'sage', true, true, 'cloud']);
  const theirs = (await account(b)).connections[0];
  assert.deepEqual([theirs.nickname, theirs.label, theirs.color, theirs.favorite, theirs.muted], [null, null, null, false, false]);
  await prefs({ label: 'friend' });
  mine = (await account(a)).connections[0];
  assert.deepEqual([mine.label, mine.label_custom, mine.nickname], ['friend', null, 'Sunny']);
  await prefs({ nickname: '', label: null, color: null });
  mine = (await account(a)).connections[0];
  assert.deepEqual([mine.nickname, mine.label, mine.color], [null, null, null]);
  await fails('too_long', prefs({ nickname: 'x'.repeat(41) }));
  await fails('too_long', prefs({ label: 'custom', label_custom: 'x'.repeat(25) }));
  for (const bad of [{ label: 'enemy' }, { color: 'red' }, { favorite: null }, { owner_id: b.id }, { ended_at: null }]) {
    await fails('invalid_input', prefs(bad));
  }
});

test('removal and blocking look the same to the other person, and reconnecting needs both', async () => {
  const [a, removed, blocked] = await Promise.all([adult('A'), adult('Same'), adult('Same')]);
  const ids = [await connect(a, removed), await connect(a, blocked)];
  for (const [i, who] of [removed, blocked].entries()) await send(who, ids[i]);
  await rpc(a, 'remove_connection', { p_id: ids[0] });
  await rpc(a, 'block_user', { p_user_id: blocked.id });

  const view = async (who) => {
    const s = await account(who);
    const [{ id, created_at, ...c }] = s.connections;
    return { c, blocked: s.blocked, out: s.requests_out, incoming: s.requests_in };
  };
  const one = await view(removed);
  assert.equal(one.c.active, false);
  assert.deepEqual(one, await view(blocked));
  for (const [i, who] of [removed, blocked].entries()) {
    await fails('not_connected', rpc(who, 'send_letter', letterArgs(ids[i])));
    await fails('not_connected', rpc(a, 'send_letter', letterArgs(ids[i])));
    assert.deepEqual(await request(who, a.noteId), { ok: true });
  }
  assert.deepEqual((await seen(removed)), (await seen(blocked)));
  const s = await account(a);
  assert.deepEqual(s.blocked.map((x) => x.user_id), [blocked.id]);
  assert.equal(s.requests_in.length, 1);

  await rpc(a, 'unblock_user', { p_user_id: blocked.id });
  assert.deepEqual((await account(a)).blocked, []);
  assert.equal((await account(blocked)).connections[0].active, false, 'unblocking does not reconnect');
  await connect(a, blocked);
  const renewed = await connectionId(a, blocked);
  assert.notEqual(renewed, ids[1]);
  await fails('not_connected', send(blocked, ids[1]));
  assert.equal((await account(blocked)).connections[0].active, true);
  await send(blocked, renewed);
});

test('an ended connection stays only while the person still has letters', async () => {
  const [a, b] = await Promise.all([adult(), adult()]);
  const id = await connect(a, b);
  const letter = await send(a, id);
  await rpc(b, 'remove_connection', { p_id: id });
  await rpc(b, 'remove_connection', { p_id: id });
  assert.equal((await account(a)).connections[0].active, false);
  await setState(b, letter.id, { deleted: true });
  assert.deepEqual((await account(b)).connections, []);
  assert.equal((await account(a)).connections.length, 1);
});

test('someone who asks can be blocked and reported from the request alone', async () => {
  const [stranger, t] = await Promise.all([adult('Stranger'), teen()]);
  const id = await ask(stranger, t);
  const [incoming] = (await account(t)).requests_in;
  assert.deepEqual([incoming.id, incoming.other_is_adult], [id, true]);
  await fails('not_found', rpc(stranger, 'block_user', { p_user_id: id }));
  await rpc(t, 'report', { p_user_id: id, p_letter_id: null, p_reason: 'child_safety', p_details: '' });
  await rpc(t, 'block_user', { p_user_id: id });
  const s = await account(t);
  assert.deepEqual([s.requests_in.length, s.blocked[0].display_name, s.reports[0].status], [0, 'Stranger', 'open']);
  assert.equal((await account(stranger)).requests_out.length, 1);
  await fails('not_found', rpc(t, 'accept_request', { p_id: id }));
});

test('unknown ids give the same answer as existing strangers', async () => {
  const [a, stranger] = await Promise.all([adult(), adult()]);
  for (const id of [stranger.id, uuid()]) {
    await fails('not_found', rpc(a, 'block_user', { p_user_id: id }));
    await fails('not_found', rpc(a, 'report', { p_user_id: id, p_letter_id: null, p_reason: 'spam', p_details: '' }));
  }
  await fails('invalid_input', rpc(a, 'block_user', { p_user_id: a.id }));
});
