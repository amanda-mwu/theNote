import type { StoreApi } from 'zustand/vanilla';

import { hushedPeople } from '@/data/letters';
import { readSetting } from '@/data/settings';
import { isMailboxColor, MAILBOX_COLOR_DEFAULT, mailboxRecord } from '@/domain/mailbox';
import type { Account } from '@/domain/types';

import type { AppState } from './runtime';

/** The widgets of the home screen. Implemented in `data/platform/mailbox`. Both work at once and never wait for a drawing. */
export interface MailboxPort {
  /** Replaces the whole record. `mayCheck`: whether the app may be woken to look for new letters while it is closed. */
  show(record: string, mayCheck: boolean): void;
  /** Nobody is signed in: a closed mailbox that says nothing about before. */
  clear(): void;
}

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
  private shown: { record: string; mayCheck: boolean; userId: string | null } | null | undefined;

  constructor(private readonly store: StoreApi<AppState>, private readonly port: MailboxPort) {
    store.subscribe((now, before) => {
      const same = now.scope === before.scope && now.account === before.account && now.session.state === before.session.state
        && now.session.userId === before.session.userId && now.revisions.letters === before.revisions.letters
        && now.revisions.settings === before.revisions.settings;
      if (!same) this.look();
    });
  }

  /** Resolves when everything known so far is shown. */
  async settled(): Promise<void> {
    let seen: Promise<void> | undefined;
    while (seen !== this.drawing) await (seen = this.drawing);
  }

  /** Every time, also when nothing should be there: an earlier start of the app may have been cut off. */
  clear() {
    this.latest++;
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
    if (turn !== this.latest) return;
    const record = mailboxRecord(unopened, isMailboxColor(color) ? color : MAILBOX_COLOR_DEFAULT, account.preferences.theme);
    const next = { record, mayCheck: mayCheck(account), userId: session.userId };
    if (this.shown?.record === record && this.shown.mayCheck === next.mayCheck) return;
    try {
      this.port.show(record, next.mayCheck);
      this.shown = next;
    } catch {
      // A widget must never keep the app from working. What it shows now is unknown, so the next change tells it again, whatever it is.
      this.shown = undefined;
    }
  }
}
