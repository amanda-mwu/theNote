#!/usr/bin/env node
// Times the archive with many made-up letters: node scripts/measure-archive.mjs [sizes, for example 1000,10000]
// Runs the app's own sync, storage and queries (src/data) on Node's SQLite, in a file in the temporary folder.
// This is the computer, not a phone, and the file is not encrypted. The sizes run one after another, because
// they would slow each other down.
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { cpus, tmpdir, totalmem, version } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

// The app's TypeScript, loaded directly: `@/` is src, and imports have no file extension.
const source = new URL('../src/', import.meta.url).href;
registerHooks({
  resolve(name, context, next) {
    if (name.startsWith('@/')) return next(`${source}${name.slice(2)}.ts`, context);
    if (name.startsWith('.') && context.parentURL?.startsWith(source)) return next(`${name}.ts`, context);
    return next(name, context);
  },
  load(url, context, next) {
    if (!url.startsWith(source)) return next(url, context);
    const compilerOptions = { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 };
    const text = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), { compilerOptions }).outputText;
    return { format: 'module', source: text, shortCircuit: true };
  },
});
const { Db } = await import('@/data/db');
const { migrate } = await import('@/data/migrations');
const { AccountScope } = await import('@/data/scope');
const { fold } = await import('@/data/search');

const sizes = (process.argv[2] ?? '1000,10000,50000').split(',').map(Number);
if (!sizes.every((n) => Number.isInteger(n) && n > 0)) throw new Error('Give sizes like 1000,10000');

const PAGE = 30; // src/state/hooks.ts
const PEOPLE = ['Zoë', 'Benedikt', '하늘', 'Grandma'];
const WORDS = `the and you I was to a of it that we for in my so but when with this had her him there about after again
  always because before café close coffee evening every garden happy home kitchen laugh letter light little long love
  market miss morning mother music night park people quiet rain remember river saw school sea sister sleep smile soft
  song station still street summer Sunday sun table tea thank think today together tomorrow train tree walk warm water
  week window winter wish work world write year Straße niño 天気 안녕 😊`.split(/\s+/);

/** The same letters every time. Half are short, some use most of the 1,500 characters. */
function makeLetters(count) {
  let seed = 7;
  const next = (below) => (seed = (seed * 48271) % 2147483647) % below;
  const text = (most) => {
    const words = next(2) ? 5 + next(25) : 30 + next(220);
    let body = WORDS[next(WORDS.length)];
    for (let i = 1; i < words; i++) {
      const word = WORDS[next(WORDS.length)];
      if (body.length + word.length + 1 > most) break;
      body += ` ${word}`;
    }
    return body;
  };
  return Array.from({ length: count }, (_, i) => {
    const kind = next(4) ? 'note' : 'question';
    const answer = kind === 'question' && next(2);
    return {
      id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`, kind, mine: next(2) === 1, other_id: `person-${next(4)}`,
      // The oldest letter has the rare word, so finding it means reading everything.
      body: i === 0 ? 'xylophone' : text(kind === 'note' ? 1500 : 400),
      stationery: 'meadow', envelope: 'classic', stamp: 'heart', seal: 'flower', sent_at: new Date(1.7e12 + i * 60_000).toISOString(),
      answer: answer ? { body: text(1500), stationery: 'cloud', answered_at: '2026-01-01T00:00:00Z' } : null,
      opened_at: '2026-01-01T00:00:00Z', favorite: next(10) === 0, archived: next(3) > 0, later: false,
    };
  });
}

function open(path) {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA temp_store = MEMORY; PRAGMA secure_delete = ON;'); // as in platform/files.ts
  return new Db({
    exec: async (sql) => raw.exec(sql),
    run: async (sql, params) => ({ changes: Number(raw.prepare(sql).run(...params).changes) }),
    all: async (sql, params) => raw.prepare(sql).all(...params),
    close: async () => raw.close(),
  });
}

async function time(task) {
  const start = performance.now();
  const result = await task();
  return [performance.now() - start, result];
}
/** Median of nine; the first run, with nothing in memory yet, is among them. */
async function typical(task) {
  const times = [];
  for (let i = 0; i < 9; i++) times.push((await time(task))[0]);
  return times.sort((a, b) => a - b)[4];
}
const expect = (what, actual, wanted) => {
  if (actual !== wanted) throw new Error(`${what}: ${actual} instead of ${wanted}`);
};

async function measure(count, folder) {
  const letters = makeLetters(count);
  const path = join(folder, `${count}.db`);
  const connections = PEOPLE.map((display_name, i) => ({ id: `c${i}`, user_id: `person-${i}`, display_name, nickname: null, active: true }));
  const api = {
    syncAccount: async () => ({ profile: {}, preferences: {}, connections }),
    syncLetters: async (cursor, limit) => {
      const from = Number(cursor ?? 0);
      const page = letters.slice(from, from + limit);
      return { letters: page, removed: [], cursor: String(from + page.length), has_more: from + page.length < count };
    },
  };
  const deps = { now: Date.now, random: Math.random, uuid: () => '', online: () => true, setTimer: () => () => undefined };
  let status;
  const events = { changed: () => undefined, accountError: () => undefined, status: (s) => (status = s) };
  const start = async () => {
    const db = open(path);
    await migrate(db);
    const scope = new AccountScope('me', db, api, deps, events);
    await scope.start();
    return scope;
  };

  const first = await start();
  const [store] = await time(() => first.sync());
  expect('sync', status.error, null);
  await first.close(); // also writes the journal back into the file
  const bytes = statSync(path).size;

  const [opening, scope] = await time(start);
  const results = { 'store everything (first sync)': store, 'open the database again': opening };
  const list = async (name, filters, options, wanted) => {
    expect(name, (await scope.find(filters, options)).items.length, wanted);
    results[name] = await typical(() => scope.find(filters, options));
  };
  await list('first page', {}, {}, PAGE);
  await list('first page of the mailbox (received, not archived)', { direction: 'received', archived: false }, {}, PAGE);
  await list('1,000 letters at once (after scrolling that far)', {}, { limit: 1000 }, Math.min(1000, count));

  const pages = [];
  let after = null;
  let seen = 0;
  do {
    const [ms, page] = await time(() => scope.find({}, { after, limit: PAGE }));
    pages.push(ms);
    seen += page.items.length;
    after = page.next;
  } while (after);
  expect('letters while scrolling', seen, count);
  const last = pages.slice(-20).sort((a, b) => a - b)[Math.min(10, pages.length - 1)];
  results['a page at the very end'] = last;
  results['scroll through everything'] = pages.reduce((a, b) => a + b, 0);

  await list('search: common word', {}, { query: 'garden' }, PAGE);
  await list('search: two common words', {}, { query: 'garden cafe' }, PAGE);
  await list('search: rare word, only in the oldest letter', {}, { query: 'Xylophon' }, 1);
  await list('search: no result', {}, { query: 'zzz' }, 0);
  await list('search: name of a person', {}, { query: 'zoe' }, PAGE);

  // The app has no such step: its search text changes only by downloading again, which is the first line.
  [results['make the search text again in place']] = await time(async () => {
    for (let from = ''; ; ) {
      const rows = await scope.db.all('SELECT id, body, answer_body FROM letters WHERE id > ? ORDER BY id LIMIT 200', [from]);
      if (rows.length === 0) break;
      await scope.db.tx(async (sql) => {
        for (const row of rows) {
          const text = row.answer_body === null ? row.body : `${row.body}\n${row.answer_body}`;
          await sql.run('UPDATE letters SET search_text = ? WHERE id = ?', [fold(text), row.id]);
        }
      });
      from = rows.at(-1).id;
    }
  });
  await scope.close();
  const characters = letters.reduce((n, l) => n + l.body.length + (l.answer?.body.length ?? 0), 0) / count;
  return { results, bytes, characters };
}

const began = performance.now();
const folder = mkdtempSync(join(tmpdir(), 'the-note-measure-'));
try {
  const runs = [];
  for (const size of sizes) runs.push(await measure(size, folder));
  const number = (n) => n.toLocaleString('en-US');
  const ms = (n) => (n < 10 ? n.toFixed(1) : number(Math.round(n)));
  const row = (cells) => console.log(`| ${cells.join(' | ')} |`);
  console.log(`${new Date().toISOString().slice(0, 10)}, ${cpus()[0].model.trim()}, ${Math.round(totalmem() / 2 ** 30)} GB, ${version()}`);
  console.log(`Node ${process.versions.node}, SQLite ${process.versions.sqlite}, not encrypted. This computer, not a phone.\n`);
  row(['Milliseconds', ...sizes.map((n) => `${number(n)} letters`)]);
  row(['---', ...sizes.map(() => '---:')]);
  for (const name of Object.keys(runs[0].results)) row([name, ...runs.map((r) => ms(r.results[name]))]);
  row(['database size, MB', ...runs.map((r) => (r.bytes / 1e6).toFixed(1))]);
  row(['bytes per letter', ...runs.map((r, i) => number(Math.round(r.bytes / sizes[i])))]);
  row(['characters per letter, with its answer', ...runs.map((r) => number(Math.round(r.characters)))]);
  console.log(`\nTook ${Math.round((performance.now() - began) / 1000)} s.`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
