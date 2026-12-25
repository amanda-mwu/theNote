import type { EnvelopeId, SealId, StampId, StationeryId } from '@/domain/catalog';
import type { LetterKind } from '@/domain/limits';
import type { Letter } from '@/domain/types';

import type { Sql, SqlValue } from './db';
import type { OutboxStatus } from './outbox';
import { fold, matchRanges, searchTerms, type Range } from './search';
import { cleanIso, toIso, toMs } from './time';

/** A letter with unsent changes applied. `answerStatus` is set while your answer is in the outbox. */
export interface LocalLetter extends Letter {
  answerStatus: OutboxStatus | null;
}

interface Row {
  id: string; kind: string; mine: number; other_id: string; body: string; stationery: string;
  envelope: string; stamp: string; seal: string; sent_ms: number; answer_body: string | null;
  answer_stationery: string | null; answered_at: string | null; opened_at: string | null;
  favorite: number; archived: number; later: number; answer_status: string | null;
}

const COLUMNS = `id, kind, mine, other_id, body, stationery, envelope, stamp, seal, sent_ms, answer_body,
  answer_stationery, answered_at, opened_at, favorite, archived, later, answer_status`;

const toLetter = (row: Row): LocalLetter => ({
  id: row.id,
  kind: row.kind as LetterKind,
  mine: row.mine === 1,
  other_id: row.other_id,
  body: row.body,
  stationery: row.stationery as StationeryId,
  envelope: row.envelope as EnvelopeId,
  stamp: row.stamp as StampId,
  seal: row.seal as SealId,
  sent_at: toIso(row.sent_ms),
  answer:
    row.answer_body === null
      ? null
      : { body: row.answer_body, stationery: row.answer_stationery as StationeryId, answered_at: row.answered_at! },
  opened_at: row.opened_at,
  favorite: row.favorite === 1,
  archived: row.archived === 1,
  later: row.later === 1,
  answerStatus: row.answer_status as OutboxStatus | null,
});

const bit = (value: boolean) => (value ? 1 : 0);

/** Stores the server's version of a letter, unless it was removed before. */
export async function putLetter(sql: Sql, letter: Letter): Promise<void> {
  await sql.run(
    `INSERT INTO letters (id, kind, mine, other_id, body, stationery, envelope, stamp, seal, sent_ms, answer_body,
       answer_stationery, answered_at, opened_at, favorite, archived, later, search_text)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM removed WHERE id = ?)
     ON CONFLICT (id) DO UPDATE SET answer_body = excluded.answer_body, answer_stationery = excluded.answer_stationery,
       answered_at = excluded.answered_at, opened_at = excluded.opened_at, favorite = excluded.favorite,
       archived = excluded.archived, later = excluded.later, search_text = excluded.search_text`,
    [
      letter.id, letter.kind, bit(letter.mine), letter.other_id, letter.body, letter.stationery, letter.envelope,
      letter.stamp, letter.seal, toMs(letter.sent_at), letter.answer?.body ?? null, letter.answer?.stationery ?? null,
      letter.answer ? cleanIso(letter.answer.answered_at) : null, letter.opened_at ? cleanIso(letter.opened_at) : null,
      bit(letter.favorite), bit(letter.archived), bit(letter.later),
      fold(letter.answer ? `${letter.body}\n${letter.answer.body}` : letter.body), letter.id,
    ],
  );
}

export async function removeLetter(sql: Sql, id: string): Promise<void> {
  await sql.run('DELETE FROM letters WHERE id = ?', [id]);
  await sql.run('INSERT OR IGNORE INTO removed (id) VALUES (?)', [id]);
  // Also the letter itself: it was sent, the reply got lost, and it was deleted on another device.
  await sql.run('DELETE FROM outbox WHERE id IN (?, ?)', [id, `state:${id}`]);
}

export async function getLetter(sql: Sql, id: string): Promise<LocalLetter | null> {
  const row = await sql.first<Row>(`SELECT ${COLUMNS} FROM letters_now WHERE id = ?`, [id]);
  return row && toLetter(row);
}

/** Leave a field out to include everything. */
export interface LetterFilters {
  /** `Connection.user_id` of the other person. */
  personId?: string;
  /** Only letters with these people; none for an empty list. */
  onlyPeople?: string[];
  /** Leaves out letters with these people. */
  exceptPeople?: string[];
  kind?: LetterKind;
  direction?: 'sent' | 'received';
  opened?: boolean;
  later?: boolean;
  favorite?: boolean;
  /** Questions only: whether there is an answer. */
  answered?: boolean;
  archived?: boolean;
  /** Leaves out what was put away, except a question whose answer was not looked at yet. */
  current?: true;
  /** ISO times; `from` is included, `before` is not. */
  from?: string;
  before?: string;
}

/** Position after the last item of a page. */
export interface PageCursor { ms: number; id: string; top: boolean }
export interface Page<T> { items: T[]; next: PageCursor | null }

export interface SearchHit {
  letter: LocalLetter;
  ranges: { body: Range[]; answer: Range[] };
  /** In the group that `sealedFirst` puts before the others. */
  top: boolean;
}

/** An answer to one's own question that was not looked at yet. Lists only say that it is there: its text is empty. */
const UNSEEN_ANSWER = 'mine = 1 AND answer_body IS NOT NULL AND opened_at IS NULL';

const withoutUnseen = (letter: LocalLetter): LocalLetter => {
  if (letter.mine && letter.answer && letter.opened_at === null) letter.answer.body = '';
  return letter;
};

/** The newest answers that were not looked at yet, by the time they were given. Also for questions that were put away. */
export async function newAnswers(sql: Sql, exceptPeople: string[], limit: number): Promise<LocalLetter[]> {
  const rows = await sql.all<Row>(
    `SELECT ${COLUMNS} FROM letters_now WHERE ${UNSEEN_ANSWER} AND other_id NOT IN (${ANY_OF}) ORDER BY answered_at DESC, id DESC LIMIT ?`,
    [JSON.stringify(exceptPeople), limit],
  );
  return rows.map((row) => withoutUnseen(toLetter(row)));
}

export interface PersonNames { userId: string; names: string[] }

/** Ids travel as one JSON value: the number of bound values stays small however many there are. */
const ANY_OF = 'SELECT value FROM json_each(?)';

function where(filters: LetterFilters): { sql: string[]; params: SqlValue[] } {
  const sql: string[] = [];
  const params: SqlValue[] = [];
  const add = (condition: string, ...values: SqlValue[]) => {
    sql.push(condition);
    params.push(...values);
  };
  if (filters.personId !== undefined) add('other_id = ?', filters.personId);
  if (filters.onlyPeople) add(`other_id IN (${ANY_OF})`, JSON.stringify(filters.onlyPeople));
  if (filters.exceptPeople) add(`other_id NOT IN (${ANY_OF})`, JSON.stringify(filters.exceptPeople));
  if (filters.kind) add('kind = ?', filters.kind);
  if (filters.direction) add('mine = ?', bit(filters.direction === 'sent'));
  if (filters.opened !== undefined) add(filters.opened ? 'opened_at IS NOT NULL' : 'opened_at IS NULL');
  if (filters.later !== undefined) add('later = ?', bit(filters.later));
  if (filters.favorite !== undefined) add('favorite = ?', bit(filters.favorite));
  if (filters.archived !== undefined) add('archived = ?', bit(filters.archived));
  if (filters.current) add(`(archived = 0 OR (${UNSEEN_ANSWER}))`);
  if (filters.answered !== undefined) {
    add(`kind = 'question' AND answer_body IS ${filters.answered ? 'NOT NULL' : 'NULL'}`);
  }
  if (filters.from) add('sent_ms >= ?', toMs(filters.from));
  if (filters.before) add('sent_ms < ?', toMs(filters.before));
  return { sql, params };
}

export interface FindOptions {
  query?: string;
  people?: PersonNames[];
  after?: PageCursor | null;
  limit?: number;
  /** Sealed letters before the others. The ids are letters that were opened meanwhile and keep their place. */
  sealedFirst?: string[];
}

/**
 * Newest first. Each word of `query` must appear in the text, the answer or the person's names; of letters and answers
 * that were not opened yet, the text does not count.
 * `instr` compares literally, so %, _ and quotes mean themselves.
 */
export async function findLetters(
  sql: Sql,
  filters: LetterFilters,
  options: FindOptions = {},
): Promise<Page<SearchHit>> {
  const { query = '', people = [], after = null, limit = 30, sealedFirst } = options;
  const terms = searchTerms(query);
  if (query.trim() !== '' && terms.length === 0) return { items: [], next: null };
  const conditions = where(filters);
  const unseen = terms.length > 0
    ? (await sql.all<{ id: string; body: string }>(`SELECT id, body FROM letters_now WHERE ${UNSEEN_ANSWER}`))
      .map(({ id, body }) => ({ id, body: fold(body) }))
    : [];
  const folded = terms.length > 0 ? people.map((p) => ({ id: p.userId, names: p.names.map(fold) })) : [];
  for (const term of terms) {
    const ids = folded.filter((p) => p.names.some((name) => name.includes(term))).map((p) => p.id);
    // A sealed letter is found by the name only: a match would tell what is inside.
    let match = '((mine = 1 OR opened_at IS NOT NULL) AND instr(search_text, ?) > 0)';
    if (unseen.length > 0) {
      // `search_text` includes the answer; for these only the question counts.
      match = `CASE WHEN id IN (${ANY_OF}) THEN id IN (${ANY_OF}) ELSE ${match} END`;
      const found = unseen.filter((l) => l.body.includes(term));
      conditions.params.push(...[unseen, found].map((list) => JSON.stringify(list.map((l) => l.id))));
    }
    conditions.params.push(term);
    if (ids.length > 0) {
      match = `(${match} OR other_id IN (${ANY_OF}))`;
      conditions.params.push(JSON.stringify(ids));
    }
    conditions.sql.push(match);
  }
  // Only the notes are grouped; everything else keeps the order of the index.
  const top = sealedFirst ? `((mine = 0 AND opened_at IS NULL) OR id IN (${ANY_OF}))` : '0';
  if (after) {
    const inGroup = '(sent_ms < ? OR (sent_ms = ? AND id < ?))';
    conditions.sql.push(sealedFirst ? `(top < ? OR (top = ? AND ${inGroup}))` : inGroup);
    if (sealedFirst) conditions.params.push(bit(after.top), bit(after.top));
    conditions.params.push(after.ms, after.ms, after.id);
  }
  const rows = await sql.all<Row & { top: number }>(
    `SELECT ${COLUMNS}, ${top} AS top FROM letters_now ${conditions.sql.length ? `WHERE ${conditions.sql.join(' AND ')}` : ''}
     ORDER BY ${sealedFirst ? 'top DESC, ' : ''}sent_ms DESC, id DESC LIMIT ?`,
    [...(sealedFirst ? [JSON.stringify(sealedFirst)] : []), ...conditions.params, limit + 1],
  );
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map((row) => {
      const letter = withoutUnseen(toLetter(row));
      return {
        letter,
        top: row.top === 1,
        ranges: { body: letter.mine || letter.opened_at !== null ? matchRanges(letter.body, terms) : [], answer: matchRanges(letter.answer?.body ?? '', terms) },
      };
    }),
    next: rows.length > limit && last ? { ms: last.sent_ms, id: last.id, top: last.top === 1 } : null,
  };
}
