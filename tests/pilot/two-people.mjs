#!/usr/bin/env node
// Plays the pilot through its network address with two made-up people. Needs a trial server of its own:
//   PILOT_NAME=the-note-trial PILOT_PORT=55431 PILOT_MAIL_PORT=55434   first `node scripts/pilot.mjs start`, then this file.
// It refuses the server real people use, and any server where someone is already there.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Agent, request } from 'node:https';
import { resolve } from 'node:path';
import { ask } from '../../tools/pilot/tls.mjs';

const name = process.env.PILOT_NAME;
assert.ok(name && name !== 'the-note-pilot', 'Use a trial server with a name of its own.');
const root = resolve(import.meta.dirname, '../..');
const { key } = JSON.parse(readFileSync(resolve(root, '.pilot', name, 'server.json'), 'utf8'));
const ca = readFileSync(resolve(root, '.pilot', name, 'ca.crt'), 'utf8');
const base = `https://${process.env.PILOT_ADDRESS ?? '127.0.0.1'}:${process.env.PILOT_PORT}`;
const mail = `http://127.0.0.1:${process.env.PILOT_MAIL_PORT}/api/v1`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const psql = (sql) =>
  execFileSync('docker', ['exec', '-i', `${name}-db-1`, 'psql', '-X', '-At', '-U', 'postgres'], { input: sql, encoding: 'utf8' }).trim();
assert.equal(psql('select count(id) from private.profiles'), '0', 'Someone is already there.');

// The browser preview may read the answers, and no other page. Named twice, a browser throws the answer away, and the app says "offline".
for (const path of ['/auth/v1/otp', '/auth/v1/verify', '/rest/v1/rpc/my_status']) {
  for (const [origin, allowed] of [['http://localhost:8090', 'http://localhost:8090'], ['http://evil.example', undefined]]) {
    const { headers } = await ask(base + path, { method: 'POST', body: '{}', ca, headers: { apikey: key, 'content-type': 'application/json', origin } });
    assert.equal(headers['access-control-allow-origin'], allowed, `${path} for a page at ${origin}`);
    assert.equal(headers['access-control-allow-credentials'], undefined, path);
  }
}

const post = async (path, body, token) => {
  const { status, text } = await ask(base + path, {
    method: 'POST', body: JSON.stringify(body), ca,
    headers: { apikey: key, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
  });
  const value = text ? JSON.parse(text) : null;
  if (status >= 300) throw new Error(value?.message ?? value?.msg ?? String(status));
  return value;
};
async function codeFor(email, after = 0) {
  for (let i = 0; i < 40; i += 1) {
    const { messages } = await (await fetch(`${mail}/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (messages.length > after) return /\b\d{8}\b/.exec((await (await fetch(`${mail}/message/${messages[0].ID}`)).json()).Text)[0];
    await sleep(250);
  }
  throw new Error('No code arrived');
}
const pilot = (...args) => execFileSync(process.execPath, [resolve(root, 'scripts/pilot.mjs'), ...args], { cwd: root, encoding: 'utf8' });
const send = (email, data) => ask(`${base}/auth/v1/otp`, {
  method: 'POST', ca, timeout: 15_000, headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ email, create_user: Boolean(data), data }),
});
/** How many requests for a code the sign-in service has dealt with. The gateway answers before that. */
const dealtWith = () => {
  const { stdout, stderr } = spawnSync('docker', ['logs', `${name}-auth-1`], { encoding: 'utf8', maxBuffer: 1 << 28 });
  return (stdout + stderr).split('\n').filter((line) => line.includes('request completed') && line.includes('"path":"/otp"')).length;
};
async function askCode(email, data) {
  const before = dealtWith();
  const reply = await send(email, data);
  for (let i = 0; dealtWith() === before; i += 1) {
    assert.ok(i < 60, 'the request for a code never reached the sign-in service');
    await sleep(150);
  }
  return reply;
}
const signUp = (email, band = 'adult') => askCode(email, { age_band: band });
const session = async (email, after) => post('/auth/v1/verify', { type: 'email', email, token: await codeFor(email, after) });
const enter = async (email, after) => (await session(email, after)).access_token;
const caller = (token) => (fn, args = {}) => post(`/rest/v1/rpc/${fn}`, args, token);
const answer = ({ status, text, headers: { date: _date, ...headers } }) => ({ status, text, headers });
/** Refused without a word: no account is begun and no code is sent, but the answer looks as always. */
async function refused(email, data, why) {
  const reply = answer(await askCode(email, data));
  assert.equal(psql(`select count(*) from auth.users where email = '${email}'`), '0', why);
  const { messages } = JSON.parse((await ask(`${mail}/search?query=${encodeURIComponent(`to:${email}`)}`)).text);
  assert.equal(messages.length, 0, why);
  return reply;
}
async function person(display) {
  const email = `${display.toLowerCase()}-${Date.now()}@example.com`;
  const toStranger = await refused(email, { age_band: 'adult' }, 'nobody without an invitation');
  assert.match(pilot('invite', email), /^Invited/);
  await refused(email, { age_band: 'teen' }, 'adults only');
  assert.deepEqual(answer(await signUp(email)), toStranger, 'the answer tells who is invited');
  assert.deepEqual(answer(await signUp(email)), toStranger, 'asking twice tells who is invited');
  const call = caller(await enter(email));
  await call('create_profile', {
    p_display_name: display, p_avatar: 'fox', p_birth_month: '1994-03', p_terms_version: psql('select terms_version from private.settings'),
  });
  return call;
}

const [ada, ben] = [await person('Ada'), await person('Ben')];
const { code } = await ada('create_invitation');
await ben('redeem_invitation', { p_code: code });
await ada('accept_request', { p_id: psql('select id from private.requests') });
const connection = psql('select id from private.connections');
const letter = (kind, body) => ({
  p_id: randomUUID(), p_kind: kind, p_connection_id: connection, p_body: body, p_stationery: 'meadow', p_envelope: 'classic', p_stamp: 'heart',
  p_seal: 'flower',
});
const note = letter('note', 'A small something.');
await ada('send_letter', note);
await ada('send_letter', note); // as after a bad connection
const question = letter('question', 'What made you smile?');
await ada('send_letter', question);
const inbox = await ben('sync_letters');
assert.deepEqual(inbox.letters.map((l) => l.body).sort(), ['A small something.', 'What made you smile?']);
await ben('send_answer', { p_letter_id: question.p_id, p_body: 'You did.', p_stationery: 'cloud' });
await ben('set_letter_state', { p_letter_id: note.p_id, p_patch: { archived: true } });
const back = await ada('sync_letters');
assert.equal(back.letters.find((l) => l.id === question.p_id).answer.body, 'You did.');
assert.equal(back.letters.length, 2);
assert.equal(psql('select environment from private.settings'), 'production', 'age 12 stays closed');

// Ada's mailbox is gone. With the code she kept, an address nobody invited gets her account; with a wrong one it gets nothing, and the answer is the same.
const { code: kept } = await ada('create_recovery_code');
const next = `ada-again-${Date.now()}@example.com`;
const toWrong = await refused(next, { recovery_code: '2'.repeat(24) }, 'a wrong recovery code');
assert.deepEqual(await refused(next, { recovery_code: kept }, 'a code works after seven days'), toWrong);
psql("update private.recovery_codes set works_from = works_from - interval '7 days'");
assert.deepEqual(answer(await askCode(next, { recovery_code: kept })), toWrong, 'the answer tells whether a recovery code is right');
assert.deepEqual(await caller(await enter(next))('finish_recovery', { p_code: kept }), { ok: true });
await sleep(2500); // the account rests for two seconds
await askCode(next);
const again = await session(next, 1);
const returned = await caller(again.access_token)('sync_letters');
assert.deepEqual(returned.letters.map((l) => l.id).sort(), [note.p_id, question.p_id].sort());
await assert.rejects(ada('sync_letters'), 'the lost phone is signed out');

// The phone stays signed in, but nobody signs in with a password, however the request is written. Otherwise its time would tell who has an account.
const fresh = await post('/auth/v1/token?grant_type=refresh_token', { refresh_token: again.refresh_token });
assert.notEqual(fresh.refresh_token, again.refresh_token);
assert.equal((await caller(fresh.access_token)('sync_letters')).letters.length, 2);
psql(`update auth.users set encrypted_password = extensions.crypt('Correct-1234', extensions.gen_salt('bf')) where email = '${next}'`);
const [json, form] = ['application/json', 'application/x-www-form-urlencoded'];
for (const [query, type, body] of [
  ['?grant_type=password', json, JSON.stringify({ email: next, password: 'Correct-1234' })], ['?%67rant_type=password', json, JSON.stringify({ email: next, password: 'Correct-1234' })],
  ['', form, `grant_type=password&email=${encodeURIComponent(next)}&password=Correct-1234`],
]) {
  const { status, text } = await ask(`${base}/auth/v1/token${query}`, { method: 'POST', ca, body, headers: { apikey: key, 'content-type': type } });
  assert.ok(status === 400 && !text.includes('access_token'), `a password gets an answer of its own: ${query} ${type} ${status}`);
  assert.doesNotMatch(text, /invalid_credentials/);
}

pilot('invite', 'third@example.com');
await refused('third@example.com', { age_band: 'child' }, 'adults only');
assert.match(pilot('withdraw', 'third@example.com'), /withdrawn/);
await refused('third@example.com', { age_band: 'adult' }, 'the invitation was taken back');
// Too many at once: the gateway's own limit is still told, so that the app can say "wait".
const many = await Promise.all(Array.from({ length: 40 }, () => send('fourth@example.com', { age_band: 'adult' })));
assert.deepEqual([...new Set(many.map((reply) => reply.status))].sort(), [200, 429]);
// The time tells nothing either: while the sign-in service stands still, the answer comes and the connection ends as always.
await sleep(5000); // the limit
execFileSync('docker', ['pause', `${name}-auth-1`]);
try {
  const started = Date.now();
  const agent = new Agent({ keepAlive: true });
  const times = await new Promise((done, fail) => {
    const call = request(`${base}/auth/v1/otp`, { method: 'POST', ca, agent, timeout: 8000, headers: { apikey: key, 'content-type': 'application/json', connection: 'close' } }, (reply) => {
      const answered = Date.now() - started;
      reply.resume();
      reply.socket.once('close', () => done({ status: reply.statusCode, answered, ended: Date.now() - started }));
    });
    call.on('timeout', () => call.destroy(new Error('the answer or the end of the connection waits for the sign-in service'))).on('error', fail);
    call.end(JSON.stringify({ email: 'fifth@example.com', create_user: false }));
  });
  assert.equal(times.status, 200);
  assert.ok(times.answered < 2000 && times.ended < 2000, `the answer waits for the sign-in service: ${JSON.stringify(times)}`);
} finally {
  execFileSync('docker', ['unpause', `${name}-auth-1`]);
}
// So the app doesn't notice when only that service is down. The status does, and stops the server.
execFileSync('docker', ['stop', `${name}-auth-1`]);
assert.equal((await send('fifth@example.com')).status, 200);
const status = spawnSync(process.execPath, [resolve(root, 'scripts/pilot.mjs'), 'status'], { cwd: root, encoding: 'utf8' });
assert.equal(status.status, 1);
assert.match(status.stderr, /sign-in service does not answer[^]*was stopped again/);
pilot('start');
console.log(`Two people through ${base}: invited adults only, accounts, codes, connection, recovery, a note sent once, question, answer, archive. All as expected.`);
