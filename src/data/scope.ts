import type { LetterKind } from '@/domain/limits';
import { LIMITS } from '@/domain/limits';
import { AppError, type ErrorCode } from '@/domain/errors';
import { checkText, cleanText, letterLimit } from '@/domain/text';
import type { StationeryId } from '@/domain/catalog';
import type { Account, Connection, LetterStyle } from '@/domain/types';

import type { Api } from './api';
import { ClosedError, type Db, type Sql } from './db';
import { Autosave, getDraft, listDrafts, putDraft, removeDraft, type Draft, type DraftContent } from './drafts';
import {
  countLetters, findLetters, getLetter, putLetter, removeLetter, type LetterFilters, type PageCursor,
} from './letters';
import { Mutex } from './mutex';
import { Outbox, settleOutbox, type CancelResult, type SendResult } from './outbox';
import { errorCode, isAccountError } from './serverErrors';
import { readSetting, writeSetting } from './settings';

export type Topic = 'letters' | 'account' | 'drafts' | 'outbox' | 'settings';

export interface SyncStatus {
  syncing: boolean;
  /** ISO time of the last complete sync on this device. */
  lastSyncedAt: string | null;
  error: ErrorCode | null;
}

export interface ScopeDeps {
  now: () => number;
  random: () => number;
  uuid: () => string;
  /** False only when the device certainly has no connection. */
  online: () => boolean;
  setTimer: (task: () => void, ms: number) => () => void;
}

export interface ScopeEvents {
  changed: (topics: Topic[]) => void;
  status: (status: SyncStatus) => void;
  /** The server says something about the whole account; the session has to look into it. */
  accountError: (code: ErrorCode) => void;
}

export interface SendLetterInput {
  kind: LetterKind;
  connectionId: string;
  body: string;
  style: LetterStyle;
  /** Removed in the same step that queues the letter. */
  draftId?: string;
}
export interface SendAnswerInput { letterId: string; body: string; stationery: StationeryId; draftId?: string }

const PAGE = 200;

/** Overlays unsent changes on the last snapshot from the server. */
async function currentAccount(sql: Sql): Promise<Account | null> {
  const account = await readSetting(sql, 'account');
  if (!account) return null;
  const rows = await sql.all<{ kind: string; target: string; payload: string }>(
    `SELECT kind, target, payload FROM outbox WHERE kind IN ('connection', 'preferences') AND status <> 'attention'`,
  );
  for (const row of rows) {
    if (row.kind === 'preferences') Object.assign(account.preferences, JSON.parse(row.payload));
    else Object.assign(account.connections.find((c) => c.id === row.target) ?? {}, JSON.parse(row.payload));
  }
  return account;
}

/**
 * One signed-in account: its database, its outbox and its sync. Nothing here outlives `close`:
 * replies that arrive later find the database closed and are dropped.
 */
export class AccountScope {
  readonly outbox: Outbox;
  readonly autosave: Autosave;
  private readonly lane = new Mutex();
  private running: Promise<void> | null = null;
  private next: Promise<void> | null = null;
  private stopTimer: (() => void) | null = null;
  private readonly sending = new Map<string, Promise<SendResult>>();
  private status: SyncStatus = { syncing: false, lastSyncedAt: null, error: null };
  closed = false;

  constructor(
    readonly userId: string,
    readonly db: Db,
    readonly api: Api,
    private readonly deps: ScopeDeps,
    private readonly events: ScopeEvents,
  ) {
    this.outbox = new Outbox({ db, api, lane: this.lane, ...deps, changed: (...topics) => this.changed(...topics) });
    this.autosave = new Autosave(async (id, content) => {
      await putDraft(db, id, content, deps.now()).catch(ignoreClosed);
      this.changed('drafts');
    });
  }

  /** Call once before use. */
  async start(): Promise<void> {
    await this.outbox.recover();
    this.publish({ lastSyncedAt: await readSetting(this.db, 'lastSyncedAt') });
  }

  async close(): Promise<void> {
    this.closed = true;
    this.stopTimer?.();
    this.autosave.drop();
    await this.db.close();
  }

  changed(...topics: Topic[]) {
    if (!this.closed) this.events.changed(topics);
  }

  private publish(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch };
    if (!this.closed) this.events.status(this.status);
  }

  // ---- Reading ----

  account = () => currentAccount(this.db);
  letter = (id: string) => getLetter(this.db, id);
  counts = () => countLetters(this.db);
  drafts = () => listDrafts(this.db);

  async find(filters: LetterFilters, options: { query?: string; after?: PageCursor | null; limit?: number } = {}) {
    const account = options.query?.trim() ? await this.account() : null;
    const people = account?.connections.map((c) => ({
      userId: c.user_id,
      names: c.nickname ? [c.display_name, c.nickname] : [c.display_name],
    }));
    return findLetters(this.db, filters, { ...options, people });
  }

  /** Includes text typed a moment ago that is not saved yet. */
  async draft(id: string): Promise<DraftContent | Draft | null> {
    return this.autosave.peek(id) ?? getDraft(this.db, id);
  }

  async deleteDraft(id: string): Promise<void> {
    this.autosave.drop(id);
    await removeDraft(this.db, id);
    this.changed('drafts');
  }

  /** Moves the text to another draft in one step, so it is never without one. */
  async moveDraft(from: string, to: string, content: DraftContent): Promise<void> {
    this.autosave.drop(from);
    this.autosave.drop(to);
    try {
      await this.db.tx(async (sql) => {
        await putDraft(sql, to, content, this.deps.now());
        if (from !== to) await removeDraft(sql, from);
      });
    } catch (error) {
      if (!this.closed && !this.autosave.peek(to)) this.autosave.put(to, content);
      throw error;
    }
    this.changed('drafts');
  }

  newStamp = () => readSetting(this.db, 'newStamp');
  async dismissNewStamp(): Promise<void> {
    await writeSetting(this.db, 'newStamp', null);
    this.changed('settings');
  }

  // ---- Sending ----

  /** A child's letters need the server's permission at that moment. Unknown age counts as a child. */
  private async needsLiveCheck(account: Account | null) {
    const live = account?.profile.age_band !== 'teen' && account?.profile.age_band !== 'adult';
    if (live && !this.deps.online()) throw new AppError('offline');
    return live;
  }

  sendLetter(input: SendLetterInput): Promise<SendResult> {
    return this.once(`${input.draftId}|${input.connectionId}|${input.kind}|${input.body}`, async () => {
      const problem = checkText(input.body, letterLimit(input.kind));
      if (problem) throw new AppError(problem);
      const account = await this.account();
      const connection = account?.connections.find((c: Connection) => c.id === input.connectionId);
      if (!connection?.active) throw new AppError('not_connected');
      const live = await this.needsLiveCheck(account);
      if (input.draftId) this.autosave.drop(input.draftId);
      const { stationery, envelope, stamp, seal } = input.style;
      const id = await this.outbox.addLetter(
        {
          id: this.deps.uuid(), kind: input.kind, connectionId: input.connectionId, body: cleanText(input.body),
          stationery, envelope, stamp, seal,
        },
        { person: connection.user_id, draftId: input.draftId, live },
      );
      return this.deliver(id);
    });
  }

  sendAnswer(input: SendAnswerInput): Promise<SendResult> {
    return this.once(`answer|${input.letterId}`, async () => {
      const problem = checkText(input.body, LIMITS.answer);
      if (problem) throw new AppError(problem);
      const [account, letter] = [await this.account(), await this.letter(input.letterId)];
      if (!letter || letter.kind !== 'question' || letter.mine) throw new AppError('not_found');
      if (letter.answer) throw new AppError('already_answered');
      const live = await this.needsLiveCheck(account);
      if (input.draftId) this.autosave.drop(input.draftId);
      const id = await this.outbox.addAnswer(
        { letterId: input.letterId, body: cleanText(input.body), stationery: input.stationery },
        { draftId: input.draftId, live },
      );
      return this.deliver(id);
    });
  }

  /** Two taps on "send" are one letter. */
  private once(key: string, task: () => Promise<SendResult>): Promise<SendResult> {
    const running = this.sending.get(key);
    if (running) return running;
    const promise = task().finally(() => this.sending.delete(key));
    this.sending.set(key, promise);
    return promise;
  }

  private async deliver(id: string): Promise<SendResult> {
    if (!this.deps.online()) return { status: 'waiting', itemId: id };
    const result = await this.outbox.sendNow(id);
    if (result.status === 'attention' && isAccountError(result.error)) this.events.accountError(result.error);
    void this.sync({ fresh: true });
    return result;
  }

  async retry(id: string): Promise<SendResult> {
    if (!this.deps.online()) throw new AppError('offline');
    const result = await this.outbox.retry(id);
    void this.sync({ fresh: true });
    return result;
  }

  async cancel(id: string): Promise<CancelResult> {
    // Text typed a moment ago has to be in its draft before the other one is put next to it.
    await this.autosave.flush();
    return this.outbox.cancel(id, () => this.pullLetters());
  }

  /** Applies a small change here at once and sends it when possible. */
  async patch(add: (outbox: Outbox) => Promise<unknown>): Promise<void> {
    await add(this.outbox);
    void this.sync({ fresh: true });
  }

  // ---- Sync ----

  /**
   * One run at a time. Without `fresh`, callers join the current run; with it, they get a run that
   * starts after now. Never rejects; the outcome is in the status.
   */
  sync({ fresh = false } = {}): Promise<void> {
    if (this.closed) return Promise.resolve();
    if (!this.running) {
      this.running = this.runSync().finally(() => {
        this.running = null;
      });
      return this.running;
    }
    if (!fresh) return this.running;
    this.next ??= this.running.then(() => {
      this.next = null;
      return this.sync();
    });
    return this.next;
  }

  /** The app came back or the connection returned: retry what only waited for that. */
  async resume(): Promise<void> {
    await this.outbox.wake().catch(ignoreClosed);
    await this.sync({ fresh: true });
  }

  private async runSync(): Promise<void> {
    this.stopTimer?.();
    this.stopTimer = null;
    if (!this.deps.online()) return this.publish({ error: 'offline' });
    this.publish({ syncing: true });
    try {
      const stopped = await this.outbox.flush();
      if (stopped) throw new AppError(stopped);
      await this.pullAccount();
      await this.pullLetters();
      const lastSyncedAt = new Date(this.deps.now()).toISOString();
      await writeSetting(this.db, 'lastSyncedAt', lastSyncedAt);
      this.publish({ syncing: false, error: null, lastSyncedAt });
    } catch (error) {
      if (this.closed || error instanceof ClosedError) return;
      const code = errorCode(error);
      this.publish({ syncing: false, error: code });
      if (isAccountError(code)) this.events.accountError(code);
    } finally {
      await this.scheduleRetry().catch(ignoreClosed);
    }
  }

  private async scheduleRetry() {
    const dueAt = await this.outbox.nextDueAt();
    if (dueAt === null || this.closed) return;
    this.stopTimer?.();
    this.stopTimer = this.deps.setTimer(() => void this.sync(), Math.max(1_000, dueAt - this.deps.now()));
  }

  /** Reads the account snapshot after any change in flight, so an older one never wins. */
  pullAccount(): Promise<void> {
    return this.lane.run(async () => {
      const account = await this.api.syncAccount();
      await writeSetting(this.db, 'account', account);
      this.changed('account');
    });
  }

  private async pullLetters(): Promise<void> {
    let restarted = false;
    for (let more = true; more; ) {
      // Each page has the lane to itself; sending gets its turn between pages.
      more = await this.lane.run(async () => {
        const cursor = await readSetting(this.db, 'cursor');
        let page;
        try {
          page = await this.api.syncLetters(cursor, PAGE);
        } catch (error) {
          if (cursor === null || restarted || errorCode(error) !== 'invalid_input') throw error;
          // The server no longer knows this cursor: start again from an empty mailbox.
          restarted = true;
          await this.db.tx(async (sql) => {
            await sql.run('DELETE FROM letters');
            await writeSetting(sql, 'cursor', null);
          });
          return true;
        }
        if (page.has_more && page.cursor === cursor) throw new AppError('unknown');
        await this.db.tx(async (sql) => {
          for (const letter of page.letters) await putLetter(sql, letter);
          await settleOutbox(sql, page.letters);
          for (const id of page.removed) await removeLetter(sql, id);
          await writeSetting(sql, 'cursor', page.cursor ?? cursor);
        });
        if (page.letters.length + page.removed.length > 0) this.changed('letters', 'outbox');
        return page.has_more;
      });
    }
  }
}

export function ignoreClosed(error: unknown) {
  if (!(error instanceof ClosedError)) throw error;
}
