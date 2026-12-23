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
import { AppError, type ErrorCode } from '@/domain/errors';
import { TERMS_VERSION } from '@/domain/limits';
import type { Account, AgeBand, Child } from '@/domain/types';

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
  ageSignal: AgeSignalPort;
  /** True on the first launch after installing. */
  isFirstLaunch: () => Promise<boolean>;
  markLaunched: () => Promise<void>;
}

const SIGNED_OUT: SessionView = { state: 'signedOut', userId: null, email: null, enrollments: [], children: [], error: null };
const IDLE: SyncStatus = { syncing: false, lastSyncedAt: null, error: null };
const NO_CHANGES: Record<Topic, number> = { letters: 0, account: 0, drafts: 0, outbox: 0, settings: 0 };
const HIDDEN = { scope: null, account: null, needsTerms: false, sync: IDLE };

const shown = (account: Account | null) => ({
  account,
  needsTerms: account !== null && account.profile.terms_version !== TERMS_VERSION,
});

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

  constructor(private readonly deps: RuntimeDeps) {
    this.ageGate = new AgeGate(deps.deviceStore, deps.now);
    this.store = createStore<AppState>(() => ({
      ...HIDDEN,
      session: { ...SIGNED_OUT, state: 'loading' },
      online: true,
      revisions: NO_CHANGES,
      age: { band: null, birthMonth: null },
    }));
  }

  /** Call once at launch, or again after `loading` ended in an error. */
  start(): Promise<void> {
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
    // With data on the device the app opens at once, also without a connection.
    if (this.store.getState().session.state === 'loading' && !this.open && (await this.deps.vault.has(user.id))) {
      const scope = await this.openScope(user);
      const state = await readSetting(scope.db, 'state');
      if (epoch !== this.epoch) return;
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
      { ...this.deps, online: () => this.store.getState().online },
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
      () => this.closeScope(),
      // By name first: this works even when the list of accounts cannot be read.
      async () => void (user && (await this.deps.vault.wipe(user.id))),
      () => this.deps.vault.wipeAllExcept(null),
      () => this.deps.reminders.cancel(),
      () => this.deps.auth.signOut(),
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
    const { reminders, vault } = this.deps;
    switch (status.state) {
      case 'active':
        return this.activate(user, epoch);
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

  private async activate(user: AuthUser, epoch: number) {
    const scope = this.open ?? (await this.openScope(user));
    const wasPaused = (await readSetting(scope.db, 'state')) !== 'active';
    await writeSetting(scope.db, 'state', 'active');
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
    if (this.signalChecked !== user.id) {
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
    this.deps.auth.setActive(active);
    if (active) void this.wake();
    else void this.open?.autosave.flush().catch(ignoreClosed);
  }

  private async wake() {
    const { scope, session } = this.store.getState();
    if (scope) await scope.resume();
    else if (session.state !== 'signedOut') await this.refresh();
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
    const result = await task(createApi(this.deps.auth.rpcFor(user.id)));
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
