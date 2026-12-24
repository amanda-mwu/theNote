import { AppState } from 'react-native';

import { actions } from '@/data';

/** Signing out takes the page away at once. The second half of a double tap has to end before that: see `usePresence`. */
const TAP_ENDS_AFTER = 300;

/** Ends early when somebody leaves the app: clocks stand still in the background, and a borrowed phone must not stay signed in. */
const endOfTap = () => new Promise<void>((done) => {
  const end = () => {
    clearTimeout(clock);
    system.remove();
    done();
  };
  const clock = setTimeout(end, TAP_ENDS_AFTER);
  const system = AppState.addEventListener('change', (state) => { if (state !== 'active') end(); });
});

/** For every "Sign out" button. */
export async function signOut(): Promise<void> {
  await endOfTap();
  await actions.signOut();
}
