// The second person of the iPhone journeys: Ben, who writes and answers through the front door like an app would. Made up.
//   node tools/ios/people.mjs check     asks the new server what a phone needs and that the rest is closed
//   node tools/ios/people.mjs rehearse  plays the journeys' server side without a phone; leaves Ben and Ada behind
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const env = process.env;
const KEY = env.PUBLIC_KEY ?? 'sb_publishable_simulator_only';
const base = `http://127.0.0.1:${env.DOOR_PORT ?? 55321}`;
const mail = `http://127.0.0.1:${env.MAIL_PORT ?? 55324}/api/v1`;
const TERMS = '2026-12-1';
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function post(path, body, token) {
  const reply = await fetch(base + path, {
    method: 'POST', body: JSON.stringify(body),
    headers: { apikey: KEY, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
  });
  const text = await reply.text();
  if (!reply.ok) throw new Error(`${path}: ${reply.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
async function codeFor(email) {
  for (let i = 0; i < 40; i += 1) {
    const { messages } = await (await fetch(`${mail}/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
    if (messages.length > 0) return /\b\d{8}\b/.exec((await (await fetch(`${mail}/message/${messages[0].ID}`)).json()).Text)[0];
    await sleep(250);
  }
  throw new Error('No code arrived');
}
async function person(name) {
  const email = `${name.toLowerCase()}@example.com`;
  await post('/auth/v1/otp', { email, create_user: true, data: { age_band: 'adult' } });
  const { access_token: token } = await post('/auth/v1/verify', { type: 'email', email, token: await codeFor(email) });
  const call = (fn, args = {}) => post(`/rest/v1/rpc/${fn}`, args, token);
  await call('create_profile', { p_display_name: name, p_avatar: 'bear', p_birth_month: '1994-03', p_terms_version: TERMS });
  return call;
}

let me;
/** Everything there is for Ben, also in pages of 200. */
async function letters() {
  const all = new Map();
  for (let cursor = null, more = true; more;) {
    const page = await me('sync_letters', { p_cursor: cursor });
    for (const letter of page.letters) all.set(letter.id, letter);
    ({ cursor, has_more: more } = page);
  }
  return [...all.values()];
}

/** What a journey can ask of Ben; see door.mjs. */
export const ben = {
  /** Ben makes his account and an invitation; the app's person types its code. */
  async invite() {
    me ??= await person('Ben');
    return (await me('create_invitation')).code;
  },
  async accept() {
    const { requests_in: [request] } = await me('sync_account');
    if (!request) throw new Error('Nobody asked Ben');
    await me('accept_request', { p_id: request.id });
    return request.display_name;
  },
  async send({ kind, body }) {
    const { connections: [ada] } = await me('sync_account');
    await me('send_letter', {
      p_id: randomUUID(), p_kind: kind, p_connection_id: ada.id, p_body: body, p_stationery: 'cloud', p_envelope: 'classic', p_stamp: 'heart',
      p_seal: 'flower',
    });
  },
  /** Exactly one letter with these words must have arrived, or arrive within some seconds. */
  async received({ body }) {
    for (let i = 0; i < 40; i += 1) {
      const count = (await letters()).filter((letter) => !letter.mine && letter.body === body).length;
      if (count > 0) return assert.equal(count, 1, `It arrived ${count} times`);
      await sleep(250);
    }
    throw new Error('It has not arrived');
  },
  /** Ben's question has this answer. */
  async answered({ question, body }) {
    const letter = (await letters()).find((l) => l.mine && l.body === question);
    assert.equal(letter?.answer?.body, body);
  },
};

async function check() {
  const headers = { apikey: KEY, 'content-type': 'application/json' };
  const status = async (path, options) => (await fetch(base + path, options)).status;
  assert.equal(await status('/auth/v1/otp', { method: 'POST', body: '{}' }), 401, 'without the public key');
  for (const path of ['/auth/v1/admin/users', '/auth/v1/settings', '/rest/v1/', '/rest/v1/profiles', '/templates/code.html']) {
    assert.equal(await status(path, { headers }), 404, path);
  }
  const refused = await fetch(`${base}/rest/v1/rpc/my_status`, { method: 'POST', headers, body: '{}' });
  assert.ok([401, 403].includes(refused.status), `my_status without an account: ${refused.status}`);
  assert.match(await refused.text(), /permission denied/);
  // The one thing a visitor may ask, with nothing but the public key in the head: the widget does so. A key nobody knows gets the closed mailbox.
  assert.deepEqual(await post('/rest/v1/rpc/mailbox_look', { p_key: '0'.repeat(64) }), { mail: null });
  assert.ok([401, 403].includes(await status('/rest/v1/rpc/create_mailbox_key', { method: 'POST', headers, body: '{}' })), 'a key without an account');
  await assert.rejects(post('/auth/v1/otp', { email: 'kid@example.com', create_user: true, data: { age_band: 'child' } }), /cannot be created/);
}

/** The app's part played by Ada, so that a mistake in the server shows before it costs time on a Mac. */
async function rehearse() {
  const control = async (name, args = {}) => {
    const { ok, value, error } = await (await fetch(`http://127.0.0.1:${env.CONTROL_PORT ?? 55330}/${name}?${new URLSearchParams(args)}`)).json();
    if (!ok) throw new Error(error);
    return value;
  };
  const code = await control('invite');
  const ada = await person('Ada');
  await ada('redeem_invitation', { p_code: code });
  assert.equal(await control('accept'), 'Ada');
  const connection = (await ada('sync_account')).connections[0].id;
  const letter = {
    p_id: randomUUID(), p_kind: 'note', p_connection_id: connection, p_body: 'Soup is ready', p_stationery: 'meadow', p_envelope: 'classic',
    p_stamp: 'heart', p_seal: 'flower',
  };
  await assert.rejects(control('answered', { question: 'x', body: 'y' }));
  await ada('send_letter', letter);
  await control('received', { body: 'Soup is ready' });
  await control('send', { kind: 'question', body: 'What made you smile' });
  await control('close');
  await assert.rejects(fetch(`${base}/rest/v1/rpc/my_status`), 'the door is still open');
  await control('open');
  const question = (await ada('sync_letters')).letters.find((l) => l.kind === 'question');
  await ada('send_answer', { p_letter_id: question.id, p_body: 'You did', p_stationery: 'cloud' });
  await control('answered', { question: 'What made you smile', body: 'You did' });
  // As the widget does it, and with a connection that breaks.
  const { key } = await ada('create_mailbox_key');
  const look = () => post('/rest/v1/rpc/mailbox_look', { p_key: key });
  await control('send', { kind: 'note', body: 'The kettle is on' });
  const { mail: seen } = await look();
  assert.match(seen, /^note/);
  await control('cut');
  await assert.rejects(look(), 'the connection does not break');
  await control('open');
  assert.deepEqual(await look(), { mail: seen });
  console.log('rehearsed: accounts, codes, invitation, note, question, answer, closed and opened door, the look of the widget');
}

if (process.argv[2] === 'check') await check();
if (process.argv[2] === 'rehearse') await rehearse();
