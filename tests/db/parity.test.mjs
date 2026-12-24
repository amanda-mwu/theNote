// src/domain is the source of truth for limits, catalogues, codes and errors; the database must agree with it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
import { fails, sql, transaction, value } from './helpers.mjs';

const read = (name) => readFileSync(new URL(`../../src/domain/${name}.ts`, import.meta.url), 'utf8');
/** Loads a file of src/domain; `parts` replaces its relative imports. */
async function load(name, parts = {}) {
  let { outputText } = ts.transpileModule(read(name), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  for (const [from, url] of Object.entries(parts)) outputText = outputText.replaceAll(`'./${from}'`, `'${url}'`);
  const url = `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`;
  return { url, ...(await import(url)) };
}
const [catalog, errors, limits] = await Promise.all(['catalog', 'errors', 'limits'].map((n) => load(n)));
const [age, text] = await Promise.all(['age', 'text'].map((n) => load(n, { limits: limits.url })));
const labels = async (type) =>
  (await sql('select enumlabel as l from pg_enum where enumtypid = $1::regtype order by enumsortorder', [`private.${type}`])).map((r) => r.l);

test('catalogues', async () => {
  const pairs = { stationery: catalog.STATIONERY, envelope: catalog.ENVELOPES, seal: catalog.SEALS, stamp: catalog.STAMPS, avatar: catalog.AVATARS,
    label: catalog.LABELS, person_color: catalog.PERSON_COLORS, report_reason: catalog.REPORT_REASONS };
  for (const [type, list] of Object.entries(pairs)) {
    assert.ok(list.length > 3);
    assert.deepEqual(await labels(type), list.map((x) => x.id ?? x), type);
  }
  assert.deepEqual(await sql('select stamp::text as id, giving_days as "givingDays" from private.stamps order by giving_days, stamp'),
    catalog.STAMPS.map(({ id, givingDays }) => ({ id, givingDays })));
});

test('themes, letter kinds, age bands and account states', async () => {
  const union = (file, pattern) => [...read(file).match(pattern)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(await labels('theme'), union('types', /theme: ([^;]+);/));
  assert.deepEqual(await labels('age_band'), union('types', /type AgeBand = ([^;]+);/));
  assert.deepEqual(await labels('letter_kind'), union('limits', /type LetterKind = ([^;]+);/));
  const body = await value(`select prosrc from pg_proc where oid = 'private.account_state(uuid)'::regprocedure`);
  for (const state of union('types', /type AccountState = ([^;]+);/)) assert.ok(body.includes(`'${state}'`), state);
});

test('limits, terms version and minimum age', async () => {
  const { minimumAge, countVisibleAt, ...lengths } = limits.LIMITS;
  assert.ok(countVisibleAt);
  for (const [name, max] of Object.entries(lengths)) assert.equal(await value('select private.max_length($1)', [name]), max, name);
  assert.equal(await value('select terms_version from private.settings'), limits.TERMS_VERSION);
  const band = (birth) => value('select band from private.band_for($1, $2)', [birth, '2026-06-01']);
  assert.equal(await band(`${2026 - minimumAge}-05`), 'child');
  await fails('age_ineligible', band(`${2026 - minimumAge}-06`));
});

test('without the seed a database is in production', async () => {
  assert.equal(await value(`select column_default from information_schema.columns
    where table_schema = 'private' and table_name = 'settings' and column_name = 'environment'`), `'production'::text`);
});

test('codes use the same alphabet and shape', async () => {
  const codes = (await sql('select private.random_code($1) as c from generate_series(1, 2000)', [catalog.INVITE_CODE_LENGTH])).map((r) => r.c);
  assert.deepEqual([...new Set(codes.join(''))].sort().join(''), [...catalog.CODE_ALPHABET].sort().join(''));
  assert.ok(codes.every((c) => c.length === catalog.INVITE_CODE_LENGTH));
  assert.equal(new Set(codes).size, codes.length);
  assert.match(await value('select private.new_note_id()'), catalog.NOTE_ID_PATTERN);
  const check = await value(
    `select string_agg(pg_get_constraintdef(oid), ' ') from pg_constraint where conrelid = 'private.profiles'::regclass and contype = 'c'`);
  assert.ok(check.includes(catalog.NOTE_ID_PATTERN.source));
});

test('every error the functions raise is known to the app, and every known one is used', async () => {
  const bodies = await value(
    `select string_agg(prosrc, ' ') from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace)`);
  const raised = new Set([...bodies.matchAll(/(?:raise exception |soft_error\()'([a-z_]+)'/g)].map((m) => m[1]));
  // Raised through a variable in private.require_caller.
  for (const code of ['no_profile', 'suspended', 'consent_required']) raised.add(code);
  assert.deepEqual([...raised].sort(), [...errors.SERVER_ERRORS].sort());
});

test('the app and the database agree on ages, month by month', async () => {
  const today = new Date('2026-12-23T12:00:00Z');
  const years = [1900, 1901, 1902, ...Array.from({ length: 29 }, (_, i) => 1999 + i)];
  for (const year of years) {
    for (let m = 1; m <= 12; m += 1) {
      const month = `${year}-${String(m).padStart(2, '0')}`;
      const server = await value('select band from private.band_for($1, $2)', [month, '2026-12-23'])
        .catch((e) => ({ age_ineligible: 'too_young', invalid_input: null })[e.message]);
      assert.equal(server, age.ageBand(month, today), month);
    }
  }
});

test('the app and the database clean and count text alike', async () => {
  const samples = ['', ' ', 'a', ' a b ', '\ta\n', '\u00a0x\u3000', '\ufeffx\u2028', 'e\u0301', '\u{1F469}\u200d\u{1F680}', '\u1100\u1161',
    '\u000bx\u000c', 'a\tb\r\nc', '\u180ex', '\u2000\u200ax\u2009', 'abcde ', 'abcdef', '\u200b', '\u3164 ', '\u2800', '\u200d\ufe0f', 'a\u200b', 'e\u0301'.repeat(5), '\u{1F98A}'.repeat(5), '\u{1F98A}'.repeat(6)];
  for (const s of samples) {
    const local = text.checkText(s, 5) ?? text.cleanText(s);
    const server = await value('select private.clean_text($1, 5)', [s]).catch((e) => e.message);
    assert.equal(server, local, JSON.stringify(s));
  }
  // The database refuses these; the app takes them out before sending.
  for (const s of ['a\u0000b', 'a\u0007b', 'a\u001bb', 'a\u007fb', '\u0085x', 'a\u000bb', 'a\ufffcb', '\ud83dab', 'ab\udd8a', '\ud83d\u0000\udd8aab', 'a\u{1F98A}b']) {
    const local = text.cleanText(s);
    assert.ok(local.isWellFormed() && !local.includes('\u0000'));
    if (s.isWellFormed() && !s.includes('\u0000') && /[^\u{1f98a}ab]/u.test(s)) await fails('invalid_input', value('select private.clean_text($1, 5)', [s]));
    assert.equal(await value('select private.clean_text($1, 5)', [local]), local, JSON.stringify(s));
  }
});

test('the app and the database give the same verdict on thousands of random texts', async () => {
  // Bits that spaces, letter case, joining and counting could be understood differently for. The same texts in every run.
  const bits = ['data:', 'DATA:', 'image/', 'Text/', 'a/', 'b', ';', 'x=1', ',', ' ', '\n', '\u00a0', '\ufeff', '\u3000', '\u2007', '\u2028', '\u200b', '\u180e', '\u0085', '\ufffc', '0123456789',
    'abcdef', '\u212a', '\u017f', 'é', 'e\u0301', '今日', 'ไทย', '\u{1F98A}', '\u{1F98A}'.repeat(8), '\u200d', '\ufe0f', 'A', '_', '+', '%', '"', '\u0130', '\u0131'];
  let seed = 20261223;
  const pick = (list) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return list[(seed >>> 8) % list.length]; };
  const texts = Array.from({ length: 12_000 }, (_, i) => (i % 2
    ? `${pick(['', 'x', '_', '日', 'é', '!'])}${pick(['data', 'Data', 'dat\u0430'])}:${pick(['image', 'IMAGE', 'text', 'te\u212at', 'a', 'video'])}/${pick(['b', 'x+y', '\u017f'])}${pick([',', ';a=b,', ';;,', ', '])}` : '')
    + Array.from({ length: 1 + (i % 9) }, () => pick(bits)).join(''));
  const t = await transaction();
  try {
    await t.query(`create function pg_temp.said(p text, f text, m integer) returns text language plpgsql as $$ begin
      return 'ok ' || case f when 'text' then private.clean_text(p, m) else private.clean_line(p, m) end; exception when raise_exception then return sqlerrm; end $$`);
    for (const [kind, clean, check, max] of [['text', text.cleanText, text.checkText, 40], ['name', text.cleanName, text.checkName, 30]]) {
      const sent = texts.map(clean);
      const server = await t.query('select pg_temp.said(x, $2, $3) as r from unnest($1::text[]) with ordinality u(x, n) order by n', [sent, kind, max]);
      const seen = {};
      const different = texts.filter((x, i) => {
        const app = check(x, max);
        seen[app] = (seen[app] ?? 0) + 1;
        // A name that is too long and a data URL as well: both refuse it, the server for the other reason.
        if (kind === 'name' && app === 'too_long' && server[i].r === 'invalid_input') return false;
        return server[i].r !== (app === null ? `ok ${sent[i]}` : app === 'text_only' ? 'invalid_input' : app);
      });
      assert.deepEqual(different.slice(0, 5).map((x) => JSON.stringify(x)), [], `${kind}: ${different.length} different`);
      // Every verdict came up, or this would prove little.
      for (const v of [null, 'empty_text', 'too_long', kind === 'text' ? 'text_only' : 'invalid_input']) assert.ok(seen[v] >= 20, `${kind} ${v}: ${seen[v]}`);
    }
  } finally { await t.rollback(); }
});

test('the app and the database agree on names, and neither takes one that hides something', async () => {
  const [family, england, heart] = ['\u{1F469}\u200d\u{1F467}', '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}', '\u2764\ufe0f'];
  const good = { Ann: 'Ann', '  Ann   Lee ': 'Ann Lee', 'Ann\u00a0\u2009Lee': 'Ann Lee', "O'Neil-\u00d8": "O'Neil-\u00d8", '\u30a2\u3000\u30f3': '\u30a2 \u30f3' };
  // Persian, Sinhala and Malayalam need the joiners; so do many emoji.
  for (const name of [`Ann ${family}`, england, heart, `${heart}\u200d\u{1F525}`, '1\ufe0f\u20e3', '\u{1F44D}\u{1F3FD}', '\u0645\u06cc\u200c\u0646\u0627',
    '\u0dc1\u0dca\u200d\u0dbb\u0dd3', 'e\u0301'.normalize()]) good[name] = name;
  const empty = ['', ' ', '\u3164', '\u2800', '\u200b', '\u00ad', '\u2800 \u3164\u200d', '\uffa0', '\ufe0f', '\u{E0041}'];
  const hidden = ['Ann\u200f', '\u061cAnn', 'A\u200bnn', 'Ann\u{E0041}', 'Ann\u3164', 'A\u00adnn', 'A\u200dnn', 'A\u200cnn', 'Ann\ufe0f', 'Ann1\ufe0f', 'An\u2060n', '\u202eAnn',
    'Ann\u115f', 'Ann \u2800', 'A\nnn', 'A\tnn', 'A\u000bnn', `Ann${england.slice(2)}`, `${heart}\ufe0f`, '\u{1F469}\u200d', '\u{1F469}\u200d\u200d\u{1F467}', '\u3042\ufe0f'];
  const long = [`a${'  '.repeat(10)}b`, 'a'.repeat(20), 'a'.repeat(21), '\u{1F98A}'.repeat(21)];
  const expected = new Map([...Object.entries(good), ...empty.map((n) => [n, 'empty_text']), ...hidden.map((n) => [n, 'invalid_input']),
    [long[0], 'a b'], [long[1], long[1]], [long[2], 'too_long'], [long[3], 'too_long']]);
  const [app, server] = [new Map(), new Map()];
  for (const name of expected.keys()) {
    app.set(name, text.checkName(name, 20) ?? text.cleanName(name));
    server.set(name, await value('select private.clean_line($1, 20)', [name]).catch((e) => e.message));
  }
  const show = (m) => [...m].map(([k, v]) => `${JSON.stringify(k)} ${[...k].map((c) => c.codePointAt(0).toString(16))}: ${v}`);
  assert.deepEqual(show(app), show(expected));
  assert.deepEqual(show(server), show(expected));
});
