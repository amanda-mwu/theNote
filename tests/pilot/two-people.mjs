#!/usr/bin/env node
// Plays the pilot through its network address with two made-up people. Needs a trial server of its own:
//   PILOT_NAME=the-note-trial PILOT_PORT=55431 PILOT_MAIL_PORT=55434   first `node scripts/pilot.mjs start`, then this file.
// It refuses the server real people use, and any server where someone is already there.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const name = process.env.PILOT_NAME;
assert.ok(name && name !== 'the-note-pilot', 'Use a trial server with a name of its own.');
const { key } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../.pilot', name, 'server.json'), 'utf8'));
const base = `http://${process.env.PILOT_ADDRESS ?? '127.0.0.1'}:${process.env.PILOT_PORT}`;
const mail = `http://127.0.0.1:${process.env.PILOT_MAIL_PORT}/api/v1`;
const psql = (sql) =>
  execFileSync('docker', ['exec', '-i', `${name}-db-1`, 'psql', '-X', '-At', '-U', 'postgres'], { input: sql, encoding: 'utf8' }).trim();
assert.equal(psql('select count(id) from private.profiles'), '0', 'Someone is already there.');

const post = async (path, body, token) => {
  const reply = await fetch(base + path, {
    method: 'POST', body: JSON.stringify(body),
    headers: { apikey: key, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
  });
  const text = await reply.text();
  const value = text ? JSON.parse(text) : null;
  if (!reply.ok) throw new Error(value?.message ?? value?.msg ?? String(reply.status));
  return value;
};
async function codeFor(email) {
  for (let i = 0; i < 40; i += 1) {
    const { messages } = await (await fetch(`${mail}/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (messages.length > 0) return /\b\d{6}\b/.exec((await (await fetch(`${mail}/message/${messages[0].ID}`)).json()).Text)[0];
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error('No code arrived');
}
async function person(display) {
  const email = `${display.toLowerCase()}-${Date.now()}@example.com`;
  await post('/auth/v1/otp', { email, create_user: true, data: { age_band: 'adult' } });
  const { access_token: token } = await post('/auth/v1/verify', { type: 'email', email, token: await codeFor(email) });
  const call = (fn, args = {}) => post(`/rest/v1/rpc/${fn}`, args, token);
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
await assert.rejects(post('/auth/v1/otp', { email: 'kid@example.com', create_user: true, data: { age_band: 'child' } }), /cannot be created/);
console.log(`Two people through ${base}: accounts, codes, invitation, a note sent once, question, answer, archive. All as expected.`);
