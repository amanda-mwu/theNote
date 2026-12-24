import { actions, useSession, type SessionState } from '@/data';
import { signOut } from './signOut';
import { Banner, Button, EmptyState, Screen } from '@/ui/components';
import { useRun } from '@/ui/useRun';

export const UPDATE_TITLE = 'Time for a newer version';
export const UPDATE_TEXT = 'This version of The Note is too old to send or receive. Please get the newest one from where you installed it.';

/** An appeal, deleting the account and releasing a child never wait for an update, and an open account stays readable. */
const STAYS_OPEN: ReadonlySet<SessionState> = new Set<SessionState>(['ready', 'suspended', 'consentRequired']);
/** Whether `UpdateNeeded` takes the place of every screen. The others say it with `UpdateNotice`. */
export const updateBlocks = (state: SessionState) => !STAYS_OPEN.has(state);

/** For screens that stay open: nothing while this version is new enough. `still` says what works meanwhile. */
export function UpdateNotice({ still }: { still: string }) {
  const { updateNeeded } = useSession();
  const { run } = useRun();
  if (!updateNeeded) return null;
  return (
    <Banner
      tone="warning" title={UPDATE_TITLE} message={`${UPDATE_TEXT} ${still}`}
      action={{ label: 'Check again', onPress: () => void run(actions.refreshSession) }}
    />
  );
}

/** Before there is an account, nothing works with an old version. */
export function UpdateNeeded() {
  const { run, busy } = useRun();
  return (
    <Screen centered>
      <EmptyState
        illustration="ownTime" title={UPDATE_TITLE} message={`${UPDATE_TEXT} Your account and letters stay as they are.`}
        action={{ label: 'Check again', loading: busy, onPress: () => void run(actions.refreshSession) }}
      />
      <Button variant="quiet" label="Sign out" disabled={busy} onPress={() => void run(signOut)} />
    </Screen>
  );
}
