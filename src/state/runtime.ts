import { createStore, type StoreApi } from 'zustand/vanilla';

import { AgeGate } from '@/data/ageGate';
import { readAgeSignal, type AgeSignalPort } from '@/data/ageSignal';
import { createApi, type Api, type Enrollment, type MyStatus } from '@/data/api';
import type { AuthPort, AuthUser } from '@/data/auth';
import { ClosedError } from '@/data/db';
import { Mutex } from '@/data/mutex';
import { REMINDER_DEFAULT, type ReminderPort } from '@/data/reminders';
import { AccountScope, ignoreClosed, type ScopeDeps, type SyncStatus, type Topic } from '@/data/scope';
import type { KeyValue } from '@/data/secureStore';
import { errorCode } from '@/data/serverErrors';
import { readSetting, writeSetting, type ReminderSetting } from '@/data/settings';
import type { Vault } from '@/data/vault';
import { isOlder } from '@/data/version';
import { AppError, type ErrorCode } from '@/domain/errors';
import { TERMS_VERSION } from '@/domain/limits';
import type { Account, AgeBand, Child } from '@/domain/types';

import { MailboxKeeper, type MailboxPort } from './mailbox';

export type SessionState =
  | 'loading' | 'signedOut' | 'needsProfile' | 'childEnrolled' | 'consentRequired' | 'suspended' | 'ready';

export interface SessionView {
  state: SessionState;
  userId: string | null;
  email: string | null;
  /** Guardians to choose from, while `childEnrolled` or `consentRequired`; otherwise empty. */
  enrollments: Enrollment[];
  /** Children of a guardian who is `suspended` or `consentRequired` and may still release them; otherwise empty. */
  children: Child[];
  /** Set while `loading` cannot finish, for example without a connection on a new device. */
  error: ErrorCode | null;
  /**
   * This version is too old for the server. It can come with any state but `signedOut`. While `ready`, letters on this
   * device stay readable and new ones wait here. Of everything else only `WHILE_TOO_OLD` still works.
   */
  updateNeeded: boolean;
}

export interface AppState {
  session: SessionView;
  /** Non-null exactly while the session is `ready`. */
  scope: AccountScope | null;
  account: Account | null;
  /** The terms changed since this person agreed to them. */
  needsTerms: boolean;
  sync: SyncStatus;
  online: boolean;
  /** Counts changes per topic; the hooks read again when a number moves. */
  revisions: Record<Topic, number>;
  /** Answer to the age question. `birthMonth` is only remembered until the app closes. */
  age: { band: AgeBand | 'too_young' | null; birthMonth: string | null };
}

export interface RuntimeDeps extends Omit<ScopeDeps, 'online'> {
  auth: AuthPort;
  vault: Vault;
  /** Secure storage that outlives accounts: the age answer and the age-signal pause. */
  deviceStore: KeyValue;
  reminders: ReminderPort;
  mailbox: MailboxPort;
  /** Version of this app, `1.2.3`. */
  version: string;
  ageSignal: AgeSignalPort;
  /** True on the first launch after installing. */
  isFirstLaunch: () => Promise<boolean>;
  markLaunched: () => Promise<void>;
}

const SIGNED_OUT: SessionView = {
  state: 'signedOut', userId: null, email: null, enrollments: [], children: [], error: null, updateNeeded: false,
};
const IDLE: SyncStatus = { syncing: false, lastSyncedAt: null, error: null };
const NO_CHANGES: Record<Topic, number> = { letters: 0, account: 0, drafts: 0, outbox: 0, settings: 0 };
const HIDDEN = { scope: null, account: null, needsTerms: false, sync: IDLE };

const shown = (account: Account | null) => ({
  account,
  needsTerms: account !== null && account.profile.terms_version !== TERMS_VERSION,
});

/** What must never wait for an update: safety, one's own data, and agreeing to the terms that lead there. */
const WHILE_TOO_OLD = new Set([
  'block_user', 'unblock_user', 'report', 'remove_connection', 'decline_request', 'cancel_request', 'revoke_invitation',
  'set_note_id_lookup', 'rotate_note_id', 'list_sessions', 'revoke_session', 'revoke_other_sessions', 'export_my_data',
  'delete_my_account', 'discard_signup', 'submit_appeal', 'accept_terms', 'child_set_sharing', 'child_remove_connection',
  'child_revoke_consent', 'child_release', 'child_export', 'child_delete',
]);
/** How often an app that is never closed asks what it may still do. */
const ASK_AGAIN_MS = 3_600_000;

/**
 * Decides which account is open. Changes of account run one after another in `lane`; `epoch` moves
 * whenever the account changes, so an answer that belongs to an earlier account is ignored.
 */
export class Runtime {
  readonly store: StoreApi<AppState>;
  readonly ageGate: AgeGate;
  private readonly lane = new Mutex();
  private epoch = 0;
  private user: AuthUser | null = null;
  /** Open but perhaps not shown yet; `store.scope` is what screens see. */
  private open: AccountScope | null = null;
  private stopAuth: (() => void) | null = null;
  private signalChecked: string | null = null;
  /** When the server last answered `my_status`. */
  private askedAt = 0;
  private readonly mailbox: MailboxKeeper;
  /** False while the app was only woken for `checkMail` and has no screen. */
  private watched = false;
  private active = false;
  private checking: Promise<void> | null = null;

  constructor(private readonly deps: RuntimeDeps) {
    this.ageGate = new AgeGate(deps.deviceStore, deps.now);
    this.store = createStore<AppState>(() => ({
      ...HIDDEN,
      session: { ...SIGNED_OUT, state: 'loading' },
      online: true,
      revisions: NO_CHANGES,
      age: { band: null, birthMonth: null },
    }));
    this.mailbox = new MailboxKeeper(this.store, deps.mailbox, () => deps.auth.session());
  }

  /** Call once at launch, or again after `loading` ended in an error. */
  async start(): Promise<void> {
    // Android may keep the app after it was woken for the mailbox. What came since then is fetched as after any return to the app.
    const kept = this.watched ? null : this.open;
    this.watched = this.active = true;
    await this.begin();
    if (kept && kept === this.open) void kept.resume().catch(ignoreClosed);
  }

  private begin(): Promise<void> {
    this.stopAuth ??= this.deps.auth.subscribe((user) => {
      if (user) void this.signedIn(user);
      else if (this.user) void this.leave();
    });
    return this.inLane(async () => {
      const band = await this.ageGate.locked();
      if (band) this.store.setState({ age: { band, birthMonth: null } });
      if (await this.deps.isFirstLaunch()) {
        await this.deps.auth.signOut();
        await this.deps.vault.wipeAllExcept(null);
        await this.deps.markLaunched();
      }
      const user = await this.deps.auth.current();
      if (user) await this.enter(user);
      else await this.clear();
    });
  }

  stop() {
    this.watched = this.active = false;
    this.stopAuth?.();
    this.stopAuth = null;
  }

  /**
   * An unexpected failure (secure storage unavailable, a database that cannot be opened) is shown
   * while loading. It never counts as being signed out, because that deletes local data.
   */
  private inLane(task: () => Promise<void>): Promise<void> {
    return this.lane.run(async () => {
      try {
        await task();
      } catch (error) {
        if (error instanceof ClosedError) return;
        if (this.store.getState().session.state === 'loading') this.show({ error: errorCode(error) });
      }
    });
  }

  private show(patch: Partial<SessionView>) {
    this.store.setState((s) => ({ session: { ...s.session, enrollments: [], children: [], error: null, ...patch } }));
  }

  // ---- Entering and leaving an account ----

  /** Resolves when the next screen is known. Also called for signing in again as the same person. */
  signedIn(user: AuthUser): Promise<void> {
    return this.inLane(() => this.enter(user));
  }

  private async enter(user: AuthUser) {
    if (this.user?.id === user.id) {
      this.user = user;
      this.store.setState((s) => ({ session: { ...s.session, email: user.email } }));
      this.mailbox.signedInAgain();
    } else {
      await this.closeScope();
      this.epoch++;
      this.user = user;
      this.store.setState({
        ...HIDDEN,
        session: { ...SIGNED_OUT, state: 'loading', userId: user.id, email: user.email },
      });
      await this.deps.vault.wipeAllExcept(user.id);
    }
    const epoch = this.epoch;
    const loading = this.store.getState().session.state === 'loading';
    const stored = loading && !this.open && (await this.deps.vault.has(user.id));
    // Without data of this person here, the mailbox on the home screen can only show somebody else's.
    if (loading && !this.open && !stored) this.mailbox.clear();
    // With data on the device the app opens at once, also without a connection.
    if (stored) {
      const scope = await this.openScope(user);
      const state = await readSetting(scope.db, 'state');
      const minVersion = await readSetting(scope.db, 'minVersion');
      if (epoch !== this.epoch) return;
      this.checkVersion(minVersion);
      if (state === 'suspended') {
        await this.closeScope();
        this.show({ state: 'suspended' });
      } else if (state === 'active' && (await scope.account())) {
        await this.reveal(scope, epoch);
        void this.inLane(() => this.checkStatus());
        return;
      }
    }
    await this.checkStatus();
  }

  private async openScope(user: AuthUser): Promise<AccountScope> {
    const db = await this.deps.vault.open(user.id);
    const scope: AccountScope = new AccountScope(
      user.id,
      db,
      createApi(this.deps.auth.rpcFor(user.id)),
      {
        ...this.deps,
        online: () => {
          const { online, session } = this.store.getState();
          return online && !session.updateNeeded;
        },
      },
      {
        changed: (topics) => void this.changed(scope, topics),
        status: (sync) => {
          if (this.store.getState().scope === scope) this.store.setState({ sync });
        },
        accountError: () =>
          void this.inLane(async () => {
            if (this.open === scope) await this.checkStatus();
          }),
      },
    );
    this.open = scope;
    await scope.start();
    return scope;
  }

  private async changed(scope: AccountScope, topics: Topic[]) {
    const isShown = () => this.store.getState().scope === scope;
    if (topics.includes('account')) {
      const account = await scope.account().catch(() => null);
      if (account && isShown()) this.store.setState(shown(account));
    }
    if (!isShown()) return;
    this.store.setState((s) => {
      const revisions = { ...s.revisions };
      for (const topic of topics) revisions[topic]++;
      return { revisions };
    });
  }

  private async reveal(scope: AccountScope, epoch: number) {
    if (this.store.getState().scope === scope) return this.show({ state: 'ready' });
    const account = await scope.account();
    const lastSyncedAt = await readSetting(scope.db, 'lastSyncedAt');
    if (epoch !== this.epoch) return; // signed out meanwhile
    this.store.setState((s) => ({
      ...shown(account),
      scope,
      sync: { ...IDLE, lastSyncedAt },
      session: { ...s.session, state: 'ready', enrollments: [], children: [], error: null },
    }));
    void scope.sync();
  }

  /** Hides the account from every screen first, then closes its database. */
  private async closeScope() {
    const scope = this.open;
    this.open = null;
    this.store.setState(HIDDEN);
    await scope?.close();
  }

  /** Every step runs even if another fails. A wipe that fails is repeated at the next launch. */
  private async clear() {
    const user = this.user;
    this.epoch++;
    this.user = null;
    this.signalChecked = null;
    this.store.setState((s) => ({
      session: SIGNED_OUT,
      age: { band: s.age.band === 'too_young' || s.age.band === 'child' ? s.age.band : null, birthMonth: null },
    }));
    const steps = [
      // The session goes first, so that a sign-out cut off from here on is finished at the next launch.
      async () => void (await Promise.allSettled([this.deps.auth.signOut(), this.closeScope()])),
      // By name first: this works even when the list of accounts cannot be read.
      async () => void (user && (await this.deps.vault.wipe(user.id))),
      () => this.deps.vault.wipeAllExcept(null),
      () => this.deps.reminders.cancel(),
    ];
    for (const step of steps) await step().catch(() => undefined);
  }

  /** Signs out of this device and deletes everything stored for the account. */
  leave(): Promise<void> {
    // At once, not after a slow request that happens to be running. A second wipe, in turn, removes
    // anything that request still opened. It must not sign out: the next person may be signing in.
    const now = this.clear();
    return this.inLane(async () => {
      await now;
      if (this.user) return;
      await this.closeScope();
      await this.deps.vault.wipeAllExcept(null);
    });
  }

  // ---- Status ----

  /** Asks the server what this account may do. Runs inside `lane`. */
  private async checkStatus(): Promise<void> {
    const user = this.user;
    if (!user) return;
    const epoch = this.epoch;
    let status: MyStatus;
    try {
      status = await this.askStatus(user);
    } catch (error) {
      if (epoch !== this.epoch) return;
      const code = errorCode(error);
      if (code === 'not_signed_in') return this.clear();
      if (this.store.getState().session.state === 'loading') this.show({ error: code });
      return;
    }
    if (epoch !== this.epoch) return;
    this.askedAt = this.deps.now();
    this.checkVersion(status.min_app_version);
    const { reminders, vault } = this.deps;
    switch (status.state) {
      case 'active':
        return this.activate(user, epoch, status.min_app_version);
      case 'needs_profile':
      case 'child_enrolled':
        await this.closeScope();
        if (epoch !== this.epoch) return;
        this.show({
          state: status.state === 'needs_profile' ? 'needsProfile' : 'childEnrolled',
          enrollments: status.enrollments ?? [],
        });
        return vault.wipe(user.id); // left over when the profile was deleted elsewhere
      case 'consent_required':
        await this.closeScope();
        if (epoch !== this.epoch) return;
        this.show({ state: 'consentRequired', enrollments: status.enrollments ?? [], children: status.children ?? [] });
        await reminders.cancel().catch(() => undefined);
        return vault.wipe(user.id);
      case 'suspended':
        if (this.open) await writeSetting(this.open.db, 'state', 'suspended');
        await this.closeScope();
        if (epoch !== this.epoch) return;
        this.show({ state: 'suspended', children: status.children ?? [] });
        return reminders.cancel().catch(() => undefined);
      default:
        this.show({ error: 'unknown' });
    }
  }

  /** A refused token gets one chance to be renewed before the session counts as ended. */
  private async askStatus(user: AuthUser): Promise<MyStatus> {
    const api = createApi(this.deps.auth.rpcFor(user.id));
    try {
      return await api.myStatus();
    } catch (error) {
      if (errorCode(error) !== 'not_signed_in' || !(await this.deps.auth.refresh())) throw error;
      return api.myStatus();
    }
  }

  private checkVersion(minimum: string | null | undefined) {
    const before = this.store.getState().session.updateNeeded;
    const updateNeeded = isOlder(this.deps.version, minimum);
    if (updateNeeded === before) return;
    this.store.setState((s) => ({ session: { ...s.session, updateNeeded } }));
    if (!updateNeeded) void this.store.getState().scope?.sync({ fresh: true });
  }

  private async activate(user: AuthUser, epoch: number, minVersion: string | undefined) {
    const scope = this.open ?? (await this.openScope(user));
    const wasPaused = (await readSetting(scope.db, 'state')) !== 'active';
    await writeSetting(scope.db, 'state', 'active');
    // So that the next launch knows it before anything is sent.
    await writeSetting(scope.db, 'minVersion', minVersion ?? null);
    if (!(await scope.account())) {
      try {
        await scope.pullAccount();
      } catch (error) {
        if (epoch === this.epoch) this.show({ state: 'loading', error: errorCode(error) });
        return;
      }
    }
    if (epoch !== this.epoch) return;
    await this.reveal(scope, epoch);
    if (wasPaused) await this.restoreReminder(scope);
    // The store may ask the person something, so somebody has to be there.
    if (this.watched && this.active && this.signalChecked !== user.id) {
      this.signalChecked = user.id;
      void this.checkAgeSignal(user, epoch); // may wait for the person, so not inside the lane
    }
  }

  /** The store may know that someone is younger than they said. It can only lower the band. */
  private async checkAgeSignal(user: AuthUser, epoch: number) {
    const maxAge = await readAgeSignal(this.deps.ageSignal, this.deps.deviceStore, this.deps.now());
    if (maxAge === null || epoch !== this.epoch) return;
    try {
      await createApi(this.deps.auth.rpcFor(user.id)).applyAgeSignal(maxAge);
    } catch {
      this.signalChecked = null; // tried again with the next status check
      return;
    }
    if (epoch !== this.epoch) return;
    await this.refresh();
    await this.open?.sync({ fresh: true });
  }

  /** Checks the account again, for example with a "try again" button or after a parent agreed. */
  refresh(): Promise<void> {
    return this.user ? this.inLane(() => this.checkStatus()) : this.start();
  }

  // ---- Surroundings ----

  setOnline(online: boolean) {
    if (this.store.getState().online === online) return;
    this.store.setState({ online });
    if (online) void this.wake();
  }

  /** Foreground or background. Text typed a moment ago is saved before the app may be stopped. */
  setActive(active: boolean) {
    this.active = active;
    this.deps.auth.setActive(active);
    if (active) void this.wake();
    else void this.open?.autosave.flush().catch(ignoreClosed);
  }

  private async wake() {
    const { scope, session, online } = this.store.getState();
    if (session.state === 'signedOut') return;
    // Also when the clock was set back.
    const due = Math.abs(this.deps.now() - this.askedAt) >= ASK_AGAIN_MS;
    if (!scope || session.updateNeeded || (due && online)) await (this.user ? this.refresh() : this.begin()); // Not `start`: perhaps nobody is there.
    await this.store.getState().scope?.resume();
  }

  /**
   * One ordinary sync while nobody looks, so that the mailbox on the home screen can change by itself. Android calls it a few times a day while
   * there is a widget (`src/entry.ts`), also when the app was closed. Without a connection nothing changes.
   */
  checkMail(): Promise<void> {
    return (this.checking ??= this.check().finally(() => {
      this.checking = null;
    }));
  }

  private async check(): Promise<void> {
    if (this.stopAuth) await this.wake();
    else {
      // A screen that is gone may have left an old word about the connection. Android starts this only with one.
      this.store.setState({ online: true });
      await this.begin();
      await this.store.getState().scope?.sync();
      await this.inLane(async () => undefined); // What the server says about the account comes in meanwhile.
    }
    await this.mailbox.settled();
    // Nobody looks: nothing has to keep the session fresh until the next time.
    if (!this.active) this.deps.auth.setActive(false);
  }

  // ---- For actions ----

  /** The open account, or an error that sends the person to the right screen. */
  scope(): AccountScope {
    const { scope } = this.store.getState();
    if (!scope) throw new AppError('not_signed_in');
    return scope;
  }

  /** Calls the server for whoever is signed in and drops the answer if that changed meanwhile. */
  async call<T>(task: (api: Api) => Promise<T>): Promise<T> {
    const user = this.user;
    if (!user) throw new AppError('not_signed_in');
    if (!this.store.getState().online) throw new AppError('offline');
    const epoch = this.epoch;
    const rpc = this.deps.auth.rpcFor(user.id);
    const api = createApi(async (name, args) => {
      const refusal = name === 'child_decide_request' && args?.p_approve === false;
      if (this.store.getState().session.updateNeeded && !WHILE_TOO_OLD.has(name) && !refusal) throw new AppError('update_needed');
      return rpc(name, args);
    });
    const result = await task(api);
    if (epoch !== this.epoch) throw new AppError('not_signed_in');
    return result;
  }

  get auth() {
    return this.deps.auth;
  }

  // ---- Reminder ----

  async reminder(): Promise<ReminderSetting & { permission: 'granted' | 'denied' | 'undetermined' }> {
    const setting = (await readSetting(this.scope().db, 'reminder')) ?? REMINDER_DEFAULT;
    return { ...setting, permission: await this.deps.reminders.permission() };
  }

  /** Asks for permission only when the reminder is being switched on. */
  async setReminder(next: ReminderSetting): Promise<'saved' | 'denied'> {
    const scope = this.scope();
    const { reminders } = this.deps;
    if (!next.enabled) await reminders.cancel();
    else {
      let permission = await reminders.permission();
      if (permission === 'undetermined') permission = await reminders.request();
      if (permission !== 'granted') return 'denied';
      // The person may have signed out while the system asked.
      if (this.store.getState().scope !== scope) throw new AppError('not_signed_in');
      await reminders.schedule(next.hour, next.minute);
    }
    await writeSetting(scope.db, 'reminder', next);
    scope.changed('settings');
    return 'saved';
  }

  /** Puts the reminder back after a pause of the account. */
  private async restoreReminder(scope: AccountScope) {
    try {
      const setting = await readSetting(scope.db, 'reminder');
      if (setting?.enabled && (await this.deps.reminders.permission()) === 'granted') {
        await this.deps.reminders.schedule(setting.hour, setting.minute);
      }
    } catch {
      // A missing reminder must never keep the account from opening.
    }
  }
}
