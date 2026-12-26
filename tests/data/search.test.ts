import { findLetters, getLetter, putLetter, type LetterFilters, type Page, type PageCursor, type SearchHit } from '@/data/letters';
import { fold, matchRanges, searchTerms } from '@/data/search';
import type { Letter } from '@/domain/types';

import { BEN, CAM, makeLetter, openDb } from './helpers';

const OPENED = '2026-12-09T00:00:00Z';
const marked = (text: string, query: string) => matchRanges(text, searchTerms(query)).map(([a, b]) => text.slice(a, b));

async function box(...letters: Partial<Letter>[]) {
  const { db } = await openDb();
  // Opened, unless a test says otherwise: of a sealed letter only the name counts.
  for (const letter of letters) await putLetter(db, makeLetter({ opened_at: letter.mine ? null : OPENED, ...letter }));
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

  it('finds a sealed letter by the name only, and by its words as soon as it is opened', async () => {
    const { db, find } = await box({ id: 's', body: 'Benoît hid marmalade', opened_at: null }, { body: 'open marmalade' }, { body: 'my marmalade', mine: true });
    expect((await find('marmalade')).sort()).toEqual(['my marmalade', 'open marmalade']);
    expect(await find('chou hid')).toEqual([]);
    const { items } = await findLetters(db, {}, { query: 'benoit', people: [{ userId: BEN, names: ['Benoît'] }] });
    expect(items.find((i) => i.letter.id === 's')?.ranges.body).toEqual([]);
    // Opened just now, without a connection.
    await db.run(`INSERT INTO outbox (id, kind, target, payload, status, live, created_at) VALUES ('state:s', 'state', 's', ?, 'waiting', 0, 0)`,
      [JSON.stringify({ opened_at: '2026-12-04T00:00:00.000Z' })]);
    expect(await find('hid marmalade')).toEqual(['Benoît hid marmalade']);
  });

  it('says that an answer is there, but nothing of its words, until it was looked at', async () => {
    const answer = { body: 'By the lake', stationery: 'meadow', answered_at: '2026-12-02T00:00:00Z' } as const;
    const asked = { id: 'q', kind: 'question', mine: true, body: 'Where to, by train?', answer } as const;
    const { db, find } = await box(asked, { ...asked, id: 'known', body: 'Seen', opened_at: '2026-12-03T00:00:00Z' }, { body: 'the lake', mine: true });
    expect(await find('lake')).toEqual(expect.not.arrayContaining(['Where to, by train?']));
    expect((await find('lake')).sort()).toEqual(['Seen', 'the lake']);
    expect(await find('train lake')).toEqual([]);
    expect(await find('by where')).toEqual(['Where to, by train?']); // "by" is in the question as well
    expect(await find('benoit where')).toEqual(['Where to, by train?']);
    const { items } = await findLetters(db, { answered: true, opened: false }, { query: 'by' });
    expect(items).toMatchObject([{ letter: { answer: { body: '', answered_at: '2026-12-02T00:00:00.000Z' } }, ranges: { answer: [] } }]);
    expect(await getLetter(db, 'q')).toMatchObject({ answer: { body: 'By the lake' } }); // its own page has it
    // Looked at just now, without a connection.
    await db.run(`INSERT INTO outbox (id, kind, target, payload, status, live, created_at) VALUES ('state:q', 'state', 'q', ?, 'waiting', 0, 0)`,
      [JSON.stringify({ opened_at: '2026-12-04T00:00:00.000Z' })]);
    expect(await find('train lake')).toEqual(['Where to, by train?']);
  });

  it('puts sealed letters first, page by page, and leaves one that was opened meanwhile in its place', async () => {
    const seen = { opened_at: '2026-12-09T00:00:00Z' };
    const day = (n: number) => `2026-12-0${n}T10:00:00Z`;
    const { db } = await box(
      { id: 'a', body: 'open 8', sent_at: day(8), ...seen }, { id: 'b', body: 'sealed 3', sent_at: day(3), opened_at: null },
      { id: 'c', body: 'open 5', sent_at: day(5), ...seen }, { id: 'd', body: 'sealed 6', sent_at: day(6), opened_at: null },
      { id: 'e', body: 'sealed 3 too', sent_at: day(3), opened_at: null }, { id: 'f', body: 'open 2', sent_at: day(2), ...seen },
    );
    const read = async (sealedFirst?: string[]) => {
      const [ids, tops]: [string[], boolean[]] = [[], []];
      let after = null;
      do {
        const page: Awaited<ReturnType<typeof findLetters>> = await findLetters(db, {}, { after, limit: 1, sealedFirst });
        ids.push(...page.items.map((i) => i.letter.id));
        tops.push(...page.items.map((i) => i.top));
        after = page.next;
      } while (after && ids.length < 20);
      return [ids.join(''), tops.filter(Boolean).length];
    };
    expect(await read([])).toEqual(['debacf', 3]);
    expect(await read()).toEqual(['adcebf', 0]);
    await db.run(`UPDATE letters SET opened_at = '2026-12-10T00:00:00.000Z' WHERE id = 'e'`);
    expect(await read(['e'])).toEqual(['debacf', 3]);
    expect(await read([])).toEqual(['dbacef', 2]);
  });

  it('puts unseen answers first, the newest answer before the others, page by page, and leaves one that was looked at meanwhile in its place', async () => {
    const at = (n: number, second = 0) => `2026-12-${String(n).padStart(2, '0')}T10:00:0${second}.${second}00Z`;
    const asked = (id: string, sent: number, answered: string, patch: Partial<Letter> = {}): Partial<Letter> =>
      ({ id, kind: 'question', mine: true, sent_at: at(sent), opened_at: null, answer: { body: 'x', stationery: 'meadow', answered_at: answered }, ...patch });
    const { db } = await box(
      asked('a', 1, at(20)), asked('b', 9, at(10)), asked('c', 5, at(15, 1)), asked('d', 6, at(15, 1)), // c and d were answered at the same moment
      asked('e', 8, at(21), { other_id: CAM }), asked('f', 7, at(22), { opened_at: OPENED }), asked('g', 2, at(3), { mine: false, opened_at: OPENED }),
    );
    const read = async (sealedFirst: string[], limit: number) => {
      const ids: string[] = [];
      let after: PageCursor | null = null;
      do {
        const page: Page<SearchHit> = await findLetters(db, { answered: true, current: true }, { after, limit, sealedFirst, answersExcept: [CAM] });
        ids.push(...page.items.map((i) => i.letter.id));
        after = page.next;
      } while (after && ids.length < 20);
      return ids.join('');
    };
    for (const limit of [1, 2, 3, 30]) expect(await read([], limit)).toBe('adcbefg');
    await db.run(`UPDATE letters SET opened_at = '2026-12-25T00:00:00.000Z' WHERE id = 'a'`);
    for (const limit of [1, 3, 30]) expect([await read(['a'], limit), await read([], limit)]).toEqual(['adcbefg', 'dcbefga']);
  });

  it('finds nothing for a query of invisible characters', async () => {
    const { find } = await box({ body: 'x' });
    expect(await find('\u200B')).toEqual([]);
    expect(await find('  ')).toHaveLength(1);
  });

  it('filters', async () => {
    const { find } = await box(
      { body: 'a', mine: true, favorite: true, sent_at: '2026-01-01T00:00:00Z' },
      { body: 'b', kind: 'question', archived: true, opened_at: null, sent_at: '2026-02-01T00:00:00Z' },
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

  it('divides one kind among people page by page, and leaves nobody out', async () => {
    const DAN = 'user-dan';
    const people = [BEN, CAM, DAN];
    // Long runs of one person and of one kind, so that some pages would hold nothing of what is asked for.
    const letters = Array.from({ length: 180 }, (_, i) => makeLetter({
      other_id: people[Math.floor(i / 40) % 3]!, kind: Math.floor(i / 25) % 2 ? 'question' : 'note', opened_at: i % 2 ? OPENED : null,
      sent_at: new Date(Date.UTC(2026, 10, 1) + Math.floor(i / 3) * 60_000).toISOString(),
    }));
    const { db } = await box(...letters);
    for (const sealedFirst of [undefined, []]) {
      const pages = async (filters: LetterFilters) => {
        const ids: string[] = [];
        let after: PageCursor | null = null;
        do {
          const page: Page<SearchHit> = await findLetters(db, filters, { limit: 7, after, ...(sealedFirst ? { sealedFirst } : {}) });
          if (page.next) expect(page.items).toHaveLength(7); // a full page as long as there is more
          ids.push(...page.items.map((i) => i.letter.id));
          after = page.next;
        } while (after);
        return ids;
      };
      const quiet = [CAM, 'nobody'];
      for (const kind of ['note', 'question'] as const) {
        const want = (rule: (id: string) => boolean) => letters.filter((l) => l.kind === kind && rule(l.other_id)).map((l) => l.id).sort();
        const [loud, hushed, none, everyone] = [
          await pages({ kind, exceptPeople: quiet }), await pages({ kind, onlyPeople: quiet }), await pages({ kind, onlyPeople: [] }), await pages({ kind, exceptPeople: [] }),
        ];
        expect([...loud].sort()).toEqual(want((id) => id !== CAM));
        expect([...hushed].sort()).toEqual(want((id) => id === CAM));
        expect(none).toEqual([]);
        expect([...loud, ...hushed].sort()).toEqual([...everyone].sort());
      }
    }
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
      id: `letter-${i}`, opened_at: OPENED, body: Array.from({ length: 90 }, () => words[next() % words.length]).join(' ') + (i === 3 ? ' needle' : ''),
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
