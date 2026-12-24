import { actions } from '@/data';

/** Signing out takes the page away at once. The second half of a double tap has to end before that: see `usePresence`. */
const TAP_ENDS_AFTER = 300;

/** For every "Sign out" button. */
export async function signOut(): Promise<void> {
  await new Promise((done) => { setTimeout(done, TAP_ENDS_AFTER); });
  await actions.signOut();
}
