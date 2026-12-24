// Words only: what the server refuses on its own, whatever the app sends, and what must always get through.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { adult, answer, connect, fails, letterArgs, question, rpc, send, sync, uuid, value } from './helpers.mjs';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ';
let a, b, ab;
before(async () => { [a, b] = await Promise.all([adult('Ana'), adult('Ben')]); ab = await connect(a, b); });

/** Every place where somebody's text comes in. */
const places = {
  note: (text) => rpc(a, 'send_letter', letterArgs(ab, { p_body: text })),
  question: (text) => rpc(a, 'send_letter', letterArgs(ab, { p_kind: 'question', p_body: text })),
  answer: async (text) => answer(b, (await question(a, ab)).id, text),
  report: (text) => rpc(a, 'report', { p_user_id: b.id, p_letter_id: null, p_reason: 'spam', p_details: text }),
  name: (text) => rpc(a, 'update_profile', { p_display_name: text, p_avatar: 'fox' }),
  nickname: (text) => rpc(a, 'set_connection_prefs', { p_id: ab, p_patch: { nickname: text } }),
  label: (text) => rpc(a, 'set_connection_prefs', { p_id: ab, p_patch: { label: 'custom', label_custom: text } }),
};

test('control characters and place holders of embedded objects are refused everywhere', async () => {
  for (const [place, write] of Object.entries(places)) {
    for (const code of [0x01, 0x07, 0x08, 0x0b, 0x1b, 0x7f, 0x85, 0x9f, 0xfffc]) {
      await fails('invalid_input', write(`a${String.fromCharCode(code)}b`)).catch((e) => { throw new Error(`${place} U+${code.toString(16)}: ${e.message}`); });
    }
    // NUL never reaches a function: the database refuses the whole call.
    await assert.rejects(write('a\u0000b'), (e) => /^22/.test(e.code), place);
  }
});

test('common data URLs are refused', async () => {
  for (const text of [PNG, `Look! ${PNG} Nice?`, PNG.toUpperCase(), PNG.replace(',', ',\n'), 'data:image/svg+xml,%3Csvg%20onload%3Dalert(1)%3E',
    'data:audio/ogg;codecs=opus;base64,T2dnUwACAAAAAAAAAAA', 'data:application/pdf;base64,JVBERi0xLjQKJcOkw7zDtsO']) {
    for (const place of ['note', 'question', 'answer', 'report']) await fails('invalid_input', places[place](text));
  }
  await fails('invalid_input', places.name('data:text/a,0123456789abcdef'));
  await fails('invalid_input', places.nickname(PNG));
});

test('ordinary words in any script arrive unchanged', async () => {
  const texts = ['Grüße, José!\n\n\tSchön, dass du da bist.\r\nAnna', 'Привет, как дела?', 'שלום עליכם', 'می\u200cخواهم', 'नमस्ते दुनिया', '今日はいい天気ですね。', '안녕하세요', 'สวัสดีครับ',
    '👩\u200d👩\u200d👧 ❤\ufe0f 👍🏽 1\ufe0f\u20e3', '\u200fمرحبا (abc)\u200e', '<b>x</b> & "y" \\ %s ${z}', 'I lost my data: all of it, really everything.',
    'Metadata:title/author, internationalization matters', 'See the data:format/layout, https://example.org/page', 'data:a/b, สวัสดีครับวันนี้อากาศดีมากเลยนะครับ',
    'data:image/png;base64, is what the browser shows', 'data:text/plain,hello', 'https://example.org/a/very/long/address?with=parameters,and-commas-in-it'];
  for (const text of texts) {
    assert.equal((await send(a, ab, { p_body: text })).body, text.normalize('NFC'));
    assert.equal((await answer(b, (await question(a, ab)).id, text)).letter.body, 'What made you smile?');
  }
  const arrived = (await sync(b)).letters;
  for (const text of texts) {
    assert.ok(arrived.some((l) => l.body === text.normalize('NFC')), text);
    assert.ok(arrived.some((l) => l.answer?.body === text.normalize('NFC')), text);
  }
});

test('every text has a limit in characters and with it in bytes; the longest ones fit, also taken apart', async () => {
  const full = '\u{1F98A}'.repeat(1500);
  const { id } = await send(a, ab, { p_body: full });
  assert.equal(await value('select octet_length(body) from private.letters where id = $1', [id]), 6000);
  await fails('too_long', places.note(`${full}x`));
  await fails('too_long', places.question('ん'.repeat(401)));
  // No character comes apart into more than four, and none into more bytes than this one of two four-byte halves.
  for (const [whole, parts] of [['\u1f82', 4], ['\u{1109a}', 2]]) {
    assert.equal([...whole.normalize('NFD')].length, parts);
    const note = await send(a, ab, { p_body: whole.normalize('NFD').repeat(1500) });
    assert.equal(note.body, whole.repeat(1500));
  }
  // Joining accents is slow work, so what cannot be a text any more is refused before.
  await fails('too_long', places.note(`x${' '.repeat(6000)}`));
  await fails('too_long', places.name(`x${' '.repeat(6000)}`));
  await fails('too_long', places.report(`a${'\u0301\u0327'.repeat(9999)}`));
});

test('patches have a size, and only known keys with short values', async () => {
  const { id } = await send(a, ab);
  const patches = {
    set_letter_state: (p_patch) => ({ p_letter_id: id, p_patch }),
    set_connection_prefs: (p_patch) => ({ p_id: ab, p_patch }),
    set_preferences: (p_patch) => ({ p_patch }),
  };
  for (const [name, args] of Object.entries(patches)) {
    await fails('too_long', rpc(a, name, args({ picture: 'x'.repeat(9000) })));
    await fails('invalid_input', rpc(a, name, args({ picture: 'x' })));
    await fails('invalid_input', rpc(a, name, args({ favorite: { nested: true }, theme: ['dark'] })));
  }
  await fails('too_long', rpc(a, 'set_connection_prefs', { p_id: ab, p_patch: { nickname: 'x'.repeat(9000) } }));
});

test('what the consent provider sends has a size too', async () => {
  const { consent_id: p_consent_id } = await rpc(a, 'consent_start', { p_notice_version: 'test-1' });
  const record = (p_provider, p_provider_ref) => rpc('service_role', 'consent_record', { p_consent_id, p_provider, p_provider_ref, p_granted: false });
  await fails('invalid_input', record('acme', 'x'.repeat(501)));
  await fails('invalid_input', record('x'.repeat(101), uuid()));
  assert.deepEqual(await record('acme', uuid()), { status: 'declined' });
});
