import { AppError, isTemporary, type ErrorCode } from '@/domain/errors';
import { cleanText } from '@/domain/text';
import type { ConnectionPrefs, Letter, LetterStatePatch, Preferences } from '@/domain/types';

import type { Api, SendAnswerArgs, SendLetterArgs } from './api';
import type { Db, Sql } from './db';
import { removeDraft, restoreDraft } from './drafts';
import { getLetter, putLetter, removeLetter } from './letters';
import type { Mutex } from './mutex';
import { errorCode, isAccountError } from './serverErrors';
import { readSetting, writeSetting } from './settings';
import { toIso } from './time';

export type OutboxStatus = 'waiting' | 'sending' | 'attention';
type PatchKind = 'state' | 'connection' | 'preferences';

/** Same keys as the server's patch, except that `opened` keeps the time it happened here. */
interface StatePatch {
  opened_at?: string;
  favorite?: boolean;
  archived?: boolean;
  later?: boolean;
  deleted?: true;
}

interface ItemBase {
  id: string;
  status: OutboxStatus;
  /** Why it is still here: the last failure, if any. */
  error: ErrorCode | null;
  createdAt: string;
}
export type OutboxItem =
  | (ItemBase & { kind: 'letter'; letter: SendLetterArgs; /** User id; stays the same when the connection changes. */ personId: string | null })
  | (ItemBase & { kind: 'answer'; answer: SendAnswerArgs })
  | (ItemBase & { kind: 'connection'; connectionId: string; patch: Partial<ConnectionPrefs> })
  | (ItemBase & { kind: 'preferences'; patch: Partial<Preferences> });

export type SendResult =
  /** The server has it. */
  | { status: 'sent'; letter: Letter }
  /** Kept here and sent as soon as possible. `itemId` is its id in the outbox. */
  | { status: 'waiting'; itemId: string }
  /** Kept here with its text; the person has to decide. */
  | { status: 'attention'; itemId: string; error: ErrorCode };

export type CancelResult =
  /** `maybeArrived`: an earlier try ended without an answer, so the other person may have it all the same. */
  | { status: 'draft'; draftId: string; maybeArrived: boolean } | { status: 'already_sent' } | { status: 'discarded' };

interface Row {
  id: string; kind: 'letter' | 'answer' | PatchKind; target: string; payload: string; status: OutboxStatus;
  live: number; rev: number; attempts: number; next_at: number; maybe_sent: number; error: ErrorCode | null;
  created_at: number;
  /** User id of the person a letter is for. */
  person: string | null;
}

export interface OutboxDeps {
  db: Db;
  api: Api;
  /** Shared with sync, so no server reply can overtake another. */
  lane: Mutex;
  now: () => number;
  random: () => number;
  uuid: () => string;
  changed: (...topics: ('outbox' | 'letters' | 'drafts' | 'account')[]) => void;
}

/** After this many unexplained failures in a row the person is asked to look. */
export const MAX_UNKNOWN_FAILURES = 10;

export function retryDelay(code: ErrorCode, attempts: number, random: number): number {
  const [base, cap] = code === 'rate_limited' ? [60_000, 3_600_000] : [5_000, 900_000];
  return Math.round(Math.min(cap, base * 2 ** Math.min(attempts - 1, 20)) * (0.8 + 0.4 * random));
}
const longestDelay = (code: ErrorCode) => retryDelay(code, 100, 1);

/** Letters to one person leave in the order they were written; one that needs attention holds up nothing. */
const EARLIER = `SELECT e.id FROM outbox e WHERE o.kind = 'letter' AND e.kind = 'letter' AND e.seq < o.seq
  AND e.status IN ('waiting', 'sending') AND coalesce(e.person, e.target) = coalesce(o.person, o.target)`;

type Attempt = SendResult | { status: 'done' } | { status: 'blocked' } | { status: 'gone' } | { status: 'stopped'; error: ErrorCode };

const getRow = (sql: Sql, id: string) => sql.first<Row>('SELECT * FROM outbox WHERE id = ?', [id]);

/**
 * Everything waiting for the server. A row is written before anything is sent and removed in the
 * same transaction that stores the server's reply, so a letter is sent once however often the app
 * is killed: the repeated id makes the server answer with the letter it already has.
 */
export class Outbox {
  constructor(private readonly deps: OutboxDeps) {}

  /** Call once after opening the database, before anything is sent. */
  async recover(): Promise<void> {
    await this.deps.db.tx(async (sql) => {
      // Letters that need a live check are never sent without the person asking again.
      await sql.run(`UPDATE outbox SET status = 'attention', error = coalesce(error, 'offline') WHERE live = 1`);
      await sql.run(`UPDATE outbox SET status = 'waiting', next_at = 0 WHERE status = 'sending'`);
    });
  }

  async list(): Promise<OutboxItem[]> {
    const rows = await this.deps.db.all<Row>(`SELECT * FROM outbox WHERE kind <> 'state' ORDER BY seq`);
    return rows.map((row): OutboxItem => {
      const base = { id: row.id, status: row.status, error: row.error, createdAt: toIso(row.created_at) };
      const payload: unknown = JSON.parse(row.payload);
      if (row.kind === 'letter') return { ...base, kind: 'letter', letter: payload as SendLetterArgs, personId: row.person };
      if (row.kind === 'answer') return { ...base, kind: 'answer', answer: payload as SendAnswerArgs };
      if (row.kind === 'connection') {
        return { ...base, kind: 'connection', connectionId: row.target, patch: payload as Partial<ConnectionPrefs> };
      }
      return { ...base, kind: 'preferences', patch: payload as Partial<Preferences> };
    });
  }

  /** Whether something waits after which the server would say something else about what is unopened. */
  async changesUnopened(): Promise<boolean> {
    const rows = await this.deps.db.all<{ payload: string }>(
      `SELECT payload FROM outbox WHERE kind IN ('state', 'connection') AND status <> 'attention'`,
    );
    return rows.some(({ payload }) => ['opened_at', 'archived', 'deleted', 'muted'].some((key) => key in (JSON.parse(payload) as object)));
  }

  /** `live` items (child accounts) are tried once, now, and never sent in the background. */
  async addLetter(letter: SendLetterArgs, options: { person: string; draftId?: string; live: boolean }): Promise<string> {
    await this.deps.db.tx(async (sql) => {
      await this.insert(sql, letter.id, 'letter', letter.connectionId, letter, options.live, options.person);
      if (options.draftId) await removeDraft(sql, options.draftId);
    });
    this.deps.changed('outbox', 'drafts');
    return letter.id;
  }

  async addAnswer(answer: SendAnswerArgs, options: { draftId?: string; live: boolean }): Promise<string> {
    const id = `answer:${answer.letterId}`;
    await this.deps.db.tx(async (sql) => {
      const existing = await getRow(sql, id);
      if (existing && existing.status !== 'attention') throw new AppError('already_answered');
      if (existing) {
        await sql.run(
          `UPDATE outbox SET payload = ?, status = 'waiting', live = ?, rev = rev + 1, attempts = 0, next_at = 0,
             error = NULL WHERE id = ?`,
          [JSON.stringify(answer), options.live ? 1 : 0, id],
        );
      } else await this.insert(sql, id, 'answer', answer.letterId, answer, options.live);
      if (options.draftId) await removeDraft(sql, options.draftId);
    });
    this.deps.changed('outbox', 'drafts', 'letters');
    return id;
  }

  private insert(sql: Sql, id: string, kind: Row['kind'], target: string, payload: unknown, live: boolean, person: string | null = null) {
    return sql.run(
      `INSERT INTO outbox (id, kind, target, payload, status, live, created_at, person) VALUES (?, ?, ?, ?, 'waiting', ?, ?, ?)`,
      [id, kind, target, JSON.stringify(payload), live ? 1 : 0, this.deps.now(), person],
    );
  }

  setLetterState(letterId: string, patch: LetterStatePatch) {
    const { opened, ...rest } = patch;
    return this.addPatch('state', letterId, opened ? { ...rest, opened_at: toIso(this.deps.now()) } : rest);
  }
  setConnectionPrefs(connectionId: string, patch: Partial<ConnectionPrefs>) {
    return this.addPatch('connection', connectionId, patch);
  }
  setPreferences(patch: Partial<Preferences>) {
    return this.addPatch('preferences', 'me', patch);
  }

  /** One row per letter, person or account: later changes fold into the one not yet sent. */
  private async addPatch(kind: PatchKind, target: string, patch: object): Promise<string> {
    const id = `${kind}:${target}`;
    await this.deps.db.tx(async (sql) => {
      const row = await getRow(sql, id);
      if (!row) return void (await this.insert(sql, id, kind, target, patch, false));
      if (row.status === 'attention') {
        await sql.run(
          `UPDATE outbox SET payload = ?, status = 'waiting', rev = rev + 1, attempts = 0, next_at = 0, error = NULL
           WHERE id = ?`,
          [JSON.stringify(patch), id],
        );
        return;
      }
      const old = JSON.parse(row.payload) as StatePatch;
      const merged = { ...old, ...patch, ...(old.opened_at ? { opened_at: old.opened_at } : {}) };
      await sql.run('UPDATE outbox SET payload = ?, rev = rev + 1 WHERE id = ?', [JSON.stringify(merged), id]);
    });
    this.deps.changed('outbox', kind === 'state' ? 'letters' : 'account');
    return id;
  }

  /** Sends everything that is due, oldest first. Returns the error that stopped it, if any. */
  async flush(): Promise<ErrorCode | null> {
    // No pause is longer than this, so a later date was set by a clock that ran ahead.
    await this.deps.db.run(
      `UPDATE outbox SET next_at = 0 WHERE status = 'waiting' AND next_at > ? + CASE error WHEN 'rate_limited' THEN ? ELSE ? END`,
      [this.deps.now(), longestDelay('rate_limited'), longestDelay('unknown')],
    );
    const due = await this.deps.db.all<{ id: string }>(
      `SELECT id FROM outbox WHERE status = 'waiting' AND live = 0 AND next_at <= ? ORDER BY seq`,
      [this.deps.now()],
    );
    for (const { id } of due) {
      const result = await this.attempt(id);
      if (result.status === 'stopped') return result.error;
    }
    return null;
  }

  /** Makes items that only waited for a connection due again (reconnected, or back in the app). */
  async wake(): Promise<void> {
    await this.deps.db.run(`UPDATE outbox SET next_at = 0 WHERE status = 'waiting' AND error = 'offline'`);
  }

  async nextDueAt(): Promise<number | null> {
    const row = await this.deps.db.first<{ at: number | null }>(
      `SELECT min(next_at) AS at FROM outbox o WHERE status = 'waiting' AND live = 0 AND NOT EXISTS (${EARLIER})`,
    );
    return row?.at ?? null;
  }

  /** Sends one item now and says what became of it. */
  async sendNow(id: string): Promise<SendResult> {
    const result = await this.attempt(id);
    if (result.status === 'gone') {
      // A sync that ran at the same time was faster.
      const row = await getRow(this.deps.db, id);
      const letter = row ? null : await getLetter(this.deps.db, id.replace(/^answer:/, ''));
      if (letter) return { status: 'sent', letter };
      if (row?.status === 'attention') return { status: 'attention', itemId: id, error: row.error ?? 'unknown' };
    }
    return result.status === 'sent' || result.status === 'attention' ? result : { status: 'waiting', itemId: id };
  }

  private attempt(id: string): Promise<Attempt> {
    const { db, lane, changed } = this.deps;
    return lane.run(async () => {
      const row = await db.tx(async (sql) => {
        const found = await getRow(sql, id);
        if (found?.status !== 'waiting') return null;
        if (await sql.first(`SELECT 1 FROM outbox o WHERE id = ? AND EXISTS (${EARLIER})`, [id])) return 'blocked';
        await sql.run(`UPDATE outbox SET status = 'sending', maybe_sent = 1 WHERE id = ?`, [id]);
        return found;
      });
      if (!row) return { status: 'gone' };
      if (row === 'blocked') {
        // A child's letter is never sent in the background, so it cannot wait for its turn.
        const waits = await db.run(`UPDATE outbox SET status = 'attention', error = 'unknown' WHERE id = ? AND live = 1`, [id]);
        if (waits.changes === 0) return { status: 'blocked' };
        changed('outbox');
        return { status: 'attention', itemId: id, error: 'unknown' };
      }
      changed('outbox', 'letters');
      let result: Attempt;
      try {
        result = await this.perform(row);
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        result = await this.failed(row, error.code);
      }
      changed('outbox', 'letters', 'account');
      return result;
    });
  }

  private async perform(row: Row): Promise<Attempt> {
    const { api, db } = this.deps;
    const payload: unknown = JSON.parse(row.payload);
    if (row.kind === 'letter' || row.kind === 'answer') {
      const reply =
        row.kind === 'letter'
          ? await call(() => api.sendLetter(payload as SendLetterArgs))
          : await call(() => api.sendAnswer(payload as SendAnswerArgs));
      if (!reply.letter?.id) throw new AppError('unknown');
      await db.tx(async (sql) => {
        await putLetter(sql, reply.letter);
        await sql.run('DELETE FROM outbox WHERE id = ?', [row.id]);
      });
      return { status: 'sent', letter: reply.letter };
    }
    if (row.kind === 'state') {
      const { opened_at, ...rest } = payload as StatePatch;
      await call(() => api.setLetterState(row.target, opened_at ? { ...rest, opened: true } : rest));
    } else if (row.kind === 'connection') {
      await call(() => api.setConnectionPrefs(row.target, payload as Partial<ConnectionPrefs>));
    } else await call(() => api.setPreferences(payload as Partial<Preferences>));
    await db.tx(async (sql) => {
      await this.accept(sql, row);
      // Changed again while it was on its way: keep the newer values and send them next.
      await sql.run('DELETE FROM outbox WHERE id = ? AND rev = ?', [row.id, row.rev]);
      await sql.run(
        `UPDATE outbox SET status = 'waiting', next_at = 0, attempts = 0, error = NULL WHERE id = ? AND status = 'sending'`,
        [row.id],
      );
    });
    return { status: 'done' };
  }

  /** Writes an acknowledged change into the server's side of the local data. */
  private async accept(sql: Sql, row: Row) {
    if (row.kind === 'state') {
      const patch = JSON.parse(row.payload) as StatePatch;
      if (patch.deleted) return removeLetter(sql, row.target);
      const bit = (value?: boolean) => (value === undefined ? null : value ? 1 : 0);
      await sql.run(
        `UPDATE letters SET opened_at = coalesce(opened_at, ?), favorite = coalesce(?, favorite),
           archived = coalesce(?, archived), later = coalesce(?, later) WHERE id = ?`,
        [patch.opened_at ?? null, bit(patch.favorite), bit(patch.archived), bit(patch.later), row.target],
      );
      return;
    }
    const account = await readSetting(sql, 'account');
    if (!account) return;
    if (row.kind === 'preferences') Object.assign(account.preferences, JSON.parse(row.payload));
    else {
      const connection = account.connections.find((c) => c.id === row.target);
      if (connection) Object.assign(connection, JSON.parse(row.payload));
    }
    await writeSetting(sql, 'account', account);
  }

  private async failed(row: Row, code: ErrorCode): Promise<Attempt> {
    const { db, now, random } = this.deps;
    const attempts = row.error === code ? row.attempts + 1 : 1;
    // Without an answer the server may still have accepted it. A refusal now does not undo an
    // earlier uncertain attempt.
    const maybeSent = code === 'offline' || code === 'unknown' ? 1 : row.maybe_sent;
    const save = (status: OutboxStatus, nextAt: number) =>
      db.run('UPDATE outbox SET status = ?, error = ?, attempts = ?, next_at = ?, maybe_sent = ? WHERE id = ?', [
        status, code, attempts, nextAt, maybeSent, row.id,
      ]);

    if (row.live) {
      await save('attention', 0);
      return { status: 'attention', itemId: row.id, error: code };
    }
    if (isAccountError(code)) {
      await save('waiting', 0);
      return { status: 'stopped', error: code };
    }
    if (isTemporary(code) && !(code === 'unknown' && attempts >= MAX_UNKNOWN_FAILURES)) {
      await save('waiting', now() + retryDelay(code, attempts, random()));
      return code === 'offline' ? { status: 'stopped', error: code } : { status: 'waiting', itemId: row.id };
    }
    if (row.kind === 'state') {
      // Nothing the person can do about a refused bookmark: show the server's value again.
      await db.tx(async (sql) => {
        if ((JSON.parse(row.payload) as StatePatch).deleted && code === 'not_found') await removeLetter(sql, row.target);
        else await sql.run('DELETE FROM outbox WHERE id = ?', [row.id]);
      });
      return { status: 'done' };
    }
    await save('attention', 0);
    return { status: 'attention', itemId: row.id, error: code };
  }

  /** The person asked for it: earlier letters to the same person go first, without their pause. */
  async retry(id: string): Promise<SendResult> {
    const earlier = await this.deps.db.tx(async (sql) => {
      const row = await getRow(sql, id);
      if (row?.status === 'attention' && row.error === 'invalid_input') await cleanBody(sql, row);
      if (row?.kind === 'letter' && row.status !== 'sending') await this.followReconnection(sql, row);
      await sql.run(`UPDATE outbox SET status = 'waiting', next_at = 0, attempts = 0 WHERE id = ? AND status <> 'sending'`, [id]);
      return sql.all<{ id: string }>(`SELECT e.id FROM outbox o JOIN outbox e ON e.id IN (${EARLIER}) WHERE o.id = ? ORDER BY e.seq`, [id]);
    });
    for (const letter of earlier) await this.attempt(letter.id);
    return this.sendNow(id);
  }

  /** Only for letters the person sends again themselves. */
  private async followReconnection(sql: Sql, row: Row) {
    const connectionId = await currentConnection(sql, row);
    const letter: SendLetterArgs = { ...(JSON.parse(row.payload) as SendLetterArgs), connectionId };
    await sql.run('UPDATE outbox SET target = ?, payload = ? WHERE id = ?', [connectionId, JSON.stringify(letter), row.id]);
  }

  /**
   * Takes an item back. If an earlier attempt may have reached the server, `checkServer` has to
   * bring in the latest letters first; it throws when it cannot, and the item stays.
   */
  async cancel(id: string, checkServer: () => Promise<void>): Promise<CancelResult> {
    const { db, lane, now, uuid, changed } = this.deps;
    // Wait for a running attempt, then hold the item so that it is not sent meanwhile.
    const held = await lane.run(() =>
      db.tx(async (sql) => {
        const row = await getRow(sql, id);
        if (row) await sql.run(`UPDATE outbox SET status = 'attention' WHERE id = ?`, [id]);
        return row;
      }),
    );
    if (!held) return { status: 'already_sent' };
    if (held.maybe_sent && (held.kind === 'letter' || held.kind === 'answer')) {
      try {
        await checkServer();
      } catch (error) {
        await db.run('UPDATE outbox SET status = ? WHERE id = ?', [held.status, id]);
        changed('outbox', 'letters');
        throw error;
      }
    }
    const result = await db.tx(async (sql): Promise<CancelResult> => {
      const row = await getRow(sql, id);
      if (!row) return { status: 'already_sent' };
      const maybeArrived = row.maybe_sent === 1;
      await sql.run('DELETE FROM outbox WHERE id = ?', [id]);
      if (row.kind === 'letter') {
        const { kind, body, stationery, envelope, seal } = JSON.parse(row.payload) as SendLetterArgs;
        const connectionId = await currentConnection(sql, row);
        const draftId = await restoreDraft(sql, { kind, connectionId, letterId: null, body, style: { stationery, envelope, seal } }, now(), uuid);
        return { status: 'draft', draftId, maybeArrived };
      }
      if (row.kind === 'answer') {
        const { letterId, body, stationery } = JSON.parse(row.payload) as SendAnswerArgs;
        const draft = { kind: 'answer', connectionId: null, letterId, body, style: { stationery } } as const;
        return { status: 'draft', draftId: await restoreDraft(sql, draft, now(), uuid), maybeArrived };
      }
      return { status: 'discarded' };
    });
    changed('outbox', 'letters', 'drafts', 'account');
    return result;
  }
}

/** An earlier version of the app may have kept a text with characters the server refuses. */
async function cleanBody(sql: Sql, row: Row) {
  if (row.kind !== 'letter' && row.kind !== 'answer') return;
  const payload = JSON.parse(row.payload) as SendLetterArgs | SendAnswerArgs;
  row.payload = JSON.stringify({ ...payload, body: cleanText(payload.body) });
  await sql.run('UPDATE outbox SET payload = ? WHERE id = ?', [row.payload, row.id]);
}

/** The letter's connection, or the new one if the two people connected again since. */
async function currentConnection(sql: Sql, row: Row): Promise<string> {
  const connections = (await readSetting(sql, 'account'))?.connections.filter((c) => c.active) ?? [];
  const own = connections.find((c) => c.id === row.target) ?? connections.find((c) => c.user_id === row.person);
  return own?.id ?? row.target;
}

/** Anything that is not one of our errors came from the transport and may be tried again. */
async function call<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (error) {
    throw new AppError(errorCode(error));
  }
}

/**
 * Letters that arrived from the server settle the outbox rows that were about to send them.
 * Runs inside the transaction that stores the page.
 */
export async function settleOutbox(sql: Sql, letters: Letter[]): Promise<void> {
  for (const letter of letters) {
    if (letter.mine) await sql.run(`DELETE FROM outbox WHERE id = ? AND kind = 'letter'`, [letter.id]);
    else if (letter.answer) {
      const id = `answer:${letter.id}`;
      const row = await getRow(sql, id);
      if (!row) continue;
      const same = (JSON.parse(row.payload) as SendAnswerArgs).body === letter.answer.body;
      if (same) await sql.run('DELETE FROM outbox WHERE id = ?', [id]);
      else await sql.run(`UPDATE outbox SET status = 'attention', error = 'already_answered' WHERE id = ?`, [id]);
    }
  }
}
