import { findLetters, putLetter, type LetterFilters } from '@/data/letters';
import { fold, matchRanges, searchTerms } from '@/data/search';
import type { Letter } from '@/domain/types';

import { BEN, CAM, makeLetter, openDb } from './helpers';

const marked = (text: string, query: string) => matchRanges(text, searchTerms(query)).map(([a, b]) => text.slice(a, b));

async function box(...letters: Partial<Letter>[]) {
  const { db } = await openDb();
  for (const letter of letters) await putLetter(db, makeLetter(letter));
  const people = [
    { userId: BEN, names: ['Benoît', 'Mon petit chou'] },
    { userId: CAM, names: ['캠'] },
  ];
  return {
    db,
    find: async (query: string, filters: LetterFilters = {}) =>
      (await findLetters(db, filters, { query, people })).items.map((i) => i.letter.body),
  };
}

describe('matching', () => {
  it.each([
    ['CAFÉ au lait', 'cafe', ['CAFÉ']],
    ['cafe\u0301 au lait', 'café', ['cafe\u0301']],
    ['Straße', 'STRASSE', ['Straße']],
    ['İstanbul ve ılık', 'istanbul ilik', ['İstanbul', 'ılık']],
    ['Ὀδυσσεύς', 'οδυσσευσ', ['Ὀδυσσεύς']],
    ['Ｈｅｌｌｏ', 'hello', ['Ｈｅｌｌｏ']],
    ['今日は良い天気ですね', '天気', ['天気']],
    ['ガラスの靴', 'ｶﾞﾗｽ', ['ガラス']],
    ['か\u3099っこう', 'がっこう', ['か\u3099っこう']],
    ['안녕하세요', '하세', ['하세']],
    ['안녕'.normalize('NFD'), '안녕', ['안녕'.normalize('NFD')]],
    ['مُحَمَّد', 'محمد', ['مُحَمَّد']],
    ['I ❤️ you', '❤', ['❤️']],
    ['hi 👋🏽!', '👋', ['👋🏽']],
    ['us 👩‍👩‍👧 here', '👩', ['👩‍👩‍👧']],
    ['aaa', 'a aa', ['aaa']],
    ['a.b*c', '.b*', ['.b*']],
  ])('%s contains %s', (text, query, expected) => {
    expect(marked(text, query)).toEqual(expected);
    for (const term of searchTerms(query)) expect(fold(text)).toContain(term);
  });

  it('keeps different syllables and sounds apart', () => {
    expect(marked('한글', '하')).toEqual([]);
    expect(marked('かき', 'が')).toEqual([]);
  });

  it('gives the same text for composed and decomposed input', () => {
    for (const text of ['Đà Nẵng', 'Übergrößenträger', '값', 'ガ', 'é́x', '👩🏽‍🚀 ok']) {
      expect(fold(text.normalize('NFD'))).toBe(fold(text.normalize('NFC')));
      expect(fold(fold(text))).toBe(fold(text));
    }
  });
});

describe('archive', () => {
  it('takes %, _, quotes and backslashes literally', async () => {
    const { find } = await box({ body: '100% sure' }, { body: '100 percent' }, { body: `it's "quoted" \\ snake_case` });
    expect(await find('100%')).toEqual(['100% sure']);
    expect(await find('%')).toEqual(['100% sure']);
    expect(await find('_')).toEqual([`it's "quoted" \\ snake_case`]);
    expect(await find(`it's`)).toHaveLength(1);
    expect(await find('"quoted"')).toHaveLength(1);
    expect(await find('\\')).toHaveLength(1);
    expect(await find(`'; DROP TABLE letters; --`)).toEqual([]);
    expect(await find('')).toHaveLength(3);
  });

  it('looks in body, answer, name and nickname, and needs every word somewhere', async () => {
    const { find } = await box(
      { body: 'What do you miss?', kind: 'question', answer: { body: 'The sea', stationery: 'meadow', answered_at: '2026-12-02T00:00:00Z' } },
      { body: 'Bonjour', other_id: CAM },
    );
    expect(await find('sea')).toHaveLength(1);
    expect(await find('benoit')).toEqual(['What do you miss?']);
    expect(await find('chou miss')).toEqual(['What do you miss?']);
    expect(await find('chou bonjour')).toEqual([]);
    expect(await find('캠')).toEqual(['Bonjour']);
  });

  it('finds nothing for a query of invisible characters', async () => {
    const { find } = await box({ body: 'x' });
    expect(await find('\u200B')).toEqual([]);
    expect(await find('  ')).toHaveLength(1);
  });

  it('filters', async () => {
    const { find } = await box(
      { body: 'a', mine: true, favorite: true, sent_at: '2026-01-01T00:00:00Z' },
      { body: 'b', kind: 'question', archived: true, sent_at: '2026-02-01T00:00:00Z' },
      { body: 'c', kind: 'question', other_id: CAM, opened_at: '2026-03-02T00:00:00Z', sent_at: '2026-03-01T00:00:00Z',
        answer: { body: 'yes', stationery: 'meadow', answered_at: '2026-03-02T00:00:00Z' } },
    );
    const cases: [LetterFilters, string[]][] = [
      [{ personId: CAM }, ['c']],
      [{ kind: 'question' }, ['c', 'b']],
      [{ direction: 'sent' }, ['a']],
      [{ direction: 'received' }, ['c', 'b']],
      [{ favorite: true }, ['a']],
      [{ answered: true }, ['c']],
      [{ answered: false }, ['b']],
      [{ archived: false }, ['c', 'a']],
      [{ opened: true }, ['c']],
      [{ from: '2026-02-01T00:00:00Z', before: '2026-03-01T00:00:00Z' }, ['b']],
      [{ kind: 'question', archived: false }, ['c']],
    ];
    for (const [filters, expected] of cases) expect([filters, await find('', filters)]).toEqual([filters, expected]);
  });

  it('pages without gaps or repeats, also for letters sent at the same moment', async () => {
    const letters = Array.from({ length: 25 }, (_, i) => ({ body: `n${i}`, sent_at: `2026-12-0${1 + (i % 3)}T10:00:00Z` }));
    const { db } = await box(...letters);
    const seen: string[] = [];
    let after = null;
    do {
      const page = await findLetters(db, {}, { after, limit: 4 });
      seen.push(...page.items.map((i) => i.letter.body));
      after = page.next;
    } while (after);
    expect(seen).toHaveLength(25);
    expect(new Set(seen).size).toBe(25);
  });
});

it('searches 10,000 letters (Node on this computer, not a phone)', async () => {
  const { db, raw } = await openDb();
  const words = ['river', 'kitchen', 'Café', '天気', '안녕', 'remember', 'window', 'garden', 'Sunday', 'quiet'];
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647);
  const letters = Array.from({ length: 10_000 }, (_, i) =>
    makeLetter({
      id: `letter-${i}`, body: Array.from({ length: 90 }, () => words[next() % words.length]).join(' ') + (i === 3 ? ' needle' : ''),
      sent_at: new Date(1_700_000_000_000 + i * 60_000).toISOString(),
    }),
  );
  const time = async (task: () => Promise<unknown>) => {
    const start = performance.now();
    await task();
    return Math.round(performance.now() - start);
  };
  const store = await time(async () => {
    for (let i = 0; i < letters.length; i += 200) {
      await db.tx(async (sql) => {
        for (const letter of letters.slice(i, i + 200)) await putLetter(sql, letter);
      });
    }
  });
  const oldest = await time(async () => expect((await findLetters(db, {}, { query: 'needle' })).items).toHaveLength(1));
  const none = await time(async () => expect((await findLetters(db, {}, { query: 'zzz' })).items).toHaveLength(0));
  const common = await time(async () => expect((await findLetters(db, {}, { query: 'cafe 天気' })).items).toHaveLength(30));
  const size = raw.prepare('SELECT sum(length(body)) AS n FROM letters').get() as { n: number };
  process.stdout.write(
    `\n10,000 letters, ${Math.round(size.n / 1e6)} M characters: store ${store} ms, one match ${oldest} ms, no match ${none} ms, common words ${common} ms\n`,
  );
  expect(Math.max(oldest, none, common)).toBeLessThan(1_500);
}, 60_000);
