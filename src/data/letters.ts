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
  kind?: LetterKind;
  direction?: 'sent' | 'received';
  opened?: boolean;
  later?: boolean;
  favorite?: boolean;
  /** Questions only: whether there is an answer. */
  answered?: boolean;
  archived?: boolean;
  /** ISO times; `from` is included, `before` is not. */
  from?: string;
  before?: string;
}

/** Position after the last item of a page. */
export interface PageCursor { ms: number; id: string }
export interface Page<T> { items: T[]; next: PageCursor | null }

export interface SearchHit {
  letter: LocalLetter;
  ranges: { body: Range[]; answer: Range[] };
}

export interface PersonNames { userId: string; names: string[] }

function where(filters: LetterFilters): { sql: string[]; params: SqlValue[] } {
  const sql: string[] = [];
  const params: SqlValue[] = [];
  const add = (condition: string, ...values: SqlValue[]) => {
    sql.push(condition);
    params.push(...values);
  };
  if (filters.personId !== undefined) add('other_id = ?', filters.personId);
  if (filters.kind) add('kind = ?', filters.kind);
  if (filters.direction) add('mine = ?', bit(filters.direction === 'sent'));
  if (filters.opened !== undefined) add(filters.opened ? 'opened_at IS NOT NULL' : 'opened_at IS NULL');
  if (filters.later !== undefined) add('later = ?', bit(filters.later));
  if (filters.favorite !== undefined) add('favorite = ?', bit(filters.favorite));
  if (filters.archived !== undefined) add('archived = ?', bit(filters.archived));
  if (filters.answered !== undefined) {
    add(`kind = 'question' AND answer_body IS ${filters.answered ? 'NOT NULL' : 'NULL'}`);
  }
  if (filters.from) add('sent_ms >= ?', toMs(filters.from));
  if (filters.before) add('sent_ms < ?', toMs(filters.before));
  return { sql, params };
}

/**
 * Newest first. Each word of `query` must appear in the text, the answer or the person's names.
 * `instr` compares literally, so %, _ and quotes mean themselves.
 */
export async function findLetters(
  sql: Sql,
  filters: LetterFilters,
  options: { query?: string; people?: PersonNames[]; after?: PageCursor | null; limit?: number } = {},
): Promise<Page<SearchHit>> {
  const { query = '', people = [], after = null, limit = 30 } = options;
  const terms = searchTerms(query);
  if (query.trim() !== '' && terms.length === 0) return { items: [], next: null };
  const conditions = where(filters);
  const folded = terms.length > 0 ? people.map((p) => ({ id: p.userId, names: p.names.map(fold) })) : [];
  for (const term of terms) {
    const ids = folded.filter((p) => p.names.some((name) => name.includes(term))).map((p) => p.id);
    // The ids travel as one JSON value: the number of bound values stays small for any address book.
    conditions.sql.push(
      ids.length > 0
        ? '(instr(search_text, ?) > 0 OR other_id IN (SELECT value FROM json_each(?)))'
        : 'instr(search_text, ?) > 0',
    );
    conditions.params.push(term);
    if (ids.length > 0) conditions.params.push(JSON.stringify(ids));
  }
  if (after) {
    conditions.sql.push('(sent_ms < ? OR (sent_ms = ? AND id < ?))');
    conditions.params.push(after.ms, after.ms, after.id);
  }
  const rows = await sql.all<Row>(
    `SELECT ${COLUMNS} FROM letters_now ${conditions.sql.length ? `WHERE ${conditions.sql.join(' AND ')}` : ''}
     ORDER BY sent_ms DESC, id DESC LIMIT ?`,
    [...conditions.params, limit + 1],
  );
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map((row) => {
      const letter = toLetter(row);
      return {
        letter,
        ranges: { body: matchRanges(letter.body, terms), answer: matchRanges(letter.answer?.body ?? '', terms) },
      };
    }),
    next: rows.length > limit && last ? { ms: last.sent_ms, id: last.id } : null,
  };
}

/** Received letters waiting to be opened and questions you could answer. For the person only. */
export async function countLetters(sql: Sql): Promise<{ unopened: number; toAnswer: number }> {
  const row = await sql.first<{ unopened: number | null; to_answer: number | null }>(
    `SELECT sum(opened_at IS NULL) AS unopened, sum(kind = 'question' AND answer_body IS NULL) AS to_answer
     FROM letters_now WHERE mine = 0 AND archived = 0`,
  );
  return { unopened: row?.unopened ?? 0, toAnswer: row?.to_answer ?? 0 };
}
