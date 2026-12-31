import type { StoreApi } from 'zustand/vanilla';

import { hushedPeople } from '@/data/letters';
import type { AccountScope } from '@/data/scope';
import { readSetting } from '@/data/settings';
import { isMailboxColor, MAILBOX_COLOR_DEFAULT, mailboxRecord } from '@/domain/mailbox';
import type { Account } from '@/domain/types';

import type { LookState } from '../../modules/mailbox-widget';

import type { AppState } from './runtime';

/** The widgets of the home screen. Implemented in `data/platform/mailbox`. Both work at once and never wait for a drawing. */
export interface MailboxPort {
  /**
   * Replaces the whole record. `mayCheck`, Android: whether the app may be woken to look for new letters while it is closed. `mayAsk`, iPhone:
   * whether the widget may ask the server itself.
   */
  show(record: string, mayCheck: boolean, mayAsk: boolean): void;
  /** Nobody is signed in: a closed mailbox that says nothing about before. */
  clear(): void;
  /**
   * Only on the iPhone, where the app cannot be woken: the widget asks the server itself, with a key that can do nothing else. What it heard
   * counts until the next `show`. `allow` stores the key of a sign-in, and `clear` deletes it or throws.
   */
  looks?: { state(): Promise<LookState>; allow(key: string, session: string): void };
}

interface Shown { record: string; mayCheck: boolean; userId: string | null }

/**
 * Waking the app renews the session, and that counts as using the account. The account of a child ends after a year without use
 * (docs/PRIVACY.md), so for children, and where the age is not known, the mailbox only changes when the app is used.
 */
const mayCheck = ({ profile }: Account) => profile.age_band === 'teen' || profile.age_band === 'adult';

/**
 * Keeps the mailbox on the home screen like the dots in the app: it asks the same question of the same database whenever letters, people, the
 * theme or the color of the mailbox changed. Nothing about an account may stay there once it is closed, so that goes first and at once.
 */
export class MailboxKeeper {
  private latest = 0;
  private drawing: Promise<void> = Promise.resolve();
  /** What the widgets show; undefined until this start of the app has said it. */
  private shown: Shown | null | undefined;
  /** iPhone: a sync was completed, and the widget was not told since. */
  private synced = false;
  /** iPhone: the sign-in a key is being fetched for. */
  private fetching: string | null = null;

  /** `signIn`: the id of the sign-in on this phone. */
  constructor(private readonly store: StoreApi<AppState>, private readonly port: MailboxPort, private readonly signIn: () => Promise<string | null>) {
    store.subscribe((now, before) => {
      const same = now.scope === before.scope && now.account === before.account && now.session.state === before.session.state
        && now.session.userId === before.session.userId && now.revisions.letters === before.revisions.letters
        && now.revisions.settings === before.revisions.settings;
      const synced = !!port.looks && now.scope !== null && now.scope === before.scope && before.sync.syncing && !now.sync.syncing && !now.sync.error;
      this.synced ||= synced;
      if (!same || synced) this.look();
    });
  }

  /** The same person with another session: the key of the widget belongs to the one before. */
  signedInAgain() {
    if (this.port.looks) this.look();
  }

  /** Resolves when everything known so far is shown. */
  async settled(): Promise<void> {
    let seen: Promise<void> | undefined;
    while (seen !== this.drawing) await (seen = this.drawing);
  }

  /** Every time, also when nothing should be there: an earlier start of the app may have been cut off. */
  clear() {
    this.latest++;
    this.synced = false;
    this.shown = null;
    try {
      this.port.clear();
    } catch {
      this.shown = undefined;
    }
  }

  private look() {
    const { session: { state, userId }, scope } = this.store.getState();
    const turn = ++this.latest;
    if (state === 'ready' && scope) {
      // One after the other, and only the newest asks the database: a first download changes the letters hundreds of times.
      this.drawing = this.drawing.then(() => (turn === this.latest ? this.draw(turn) : undefined)).catch(() => undefined); // Closed meanwhile. The next change draws again.
    } else if (state !== 'loading' || (this.shown && this.shown.userId !== userId)) {
      // While the app starts, what the widgets show still belongs to whoever is signed in: signing out clears it before anything else.
      this.clear();
    }
  }

  private async draw(turn: number) {
    const { scope, account, session } = this.store.getState();
    if (!scope || !account) return;
    const [unopened, color] = [await scope.unopened(hushedPeople(account)), await readSetting(scope.db, 'mailboxColor')];
    const record = mailboxRecord(unopened, isMailboxColor(color) ? color : MAILBOX_COLOR_DEFAULT, account.preferences.theme);
    const next = { record, mayCheck: mayCheck(account), userId: session.userId };
    if (this.port.looks) return this.drawWithLooks(turn, scope, next, this.port.looks);
    if (turn !== this.latest) return;
    if (this.shown?.record === record && this.shown.mayCheck === next.mayCheck) return;
    try {
      this.port.show(record, next.mayCheck, false);
      this.shown = next;
    } catch {
      // A widget must never keep the app from working. What it shows now is unknown, so the next change tells it again, whatever it is.
      this.shown = undefined;
    }
  }

  /**
   * iPhone. The record is written when it says something else than the one that lies there, and after every completed sync, because then the app
   * knows more than the widget. Not otherwise: opening the app without a connection must not close a mailbox that the widget has opened since.
   */
  private async drawWithLooks(turn: number, scope: AccountScope, next: Shown, looks: NonNullable<MailboxPort['looks']>) {
    const [there, signIn] = [await looks.state(), await this.signIn()];
    const mayAsk = next.mayCheck && !(await scope.outbox.changesUnopened());
    if (turn !== this.latest) return;
    const { synced } = this;
    // The key of another sign-in, or of somebody who may not have one any more.
    const foreign = there.session !== null && (!next.mayCheck || there.session !== signIn);
    try {
      // If it cannot be deleted, no record is written beside it.
      if (foreign) this.port.clear();
      if (foreign || synced || there.record !== next.record || there.ask !== mayAsk) this.port.show(next.record, next.mayCheck, mayAsk);
      this.shown = next;
      this.synced = false;
    } catch {
      this.shown = undefined;
      return;
    }
    if (signIn && next.mayCheck && there.onHomeScreen && (foreign || (synced && there.session === null))) void this.fetchKey(scope, signIn, there.key);
  }

  private async fetchKey(scope: AccountScope, signIn: string, old: string | null) {
    // Never two at once: the server knows only the last key, and the answers may come in another order.
    if (this.fetching === signIn) return;
    this.fetching = signIn;
    try {
      const { key } = await scope.api.createMailboxKey(old);
      const now = await this.signIn();
      const { account } = this.store.getState();
      // Signed out (then there is no account from the first moment on), somebody else, or signed in again: the key is dropped. It ends with its session.
      if (now === signIn && account && mayCheck(account)) this.port.looks?.allow(key, signIn);
    } catch {
      // The next completed sync tries again.
    } finally {
      if (this.fetching === signIn) this.fetching = null;
    }
  }
}
