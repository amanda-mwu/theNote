import { create } from 'zustand';

/** An invitation opened before signing in. Kept in memory only: a code is as good as a key. */
const usePending = create<{ code: string | null }>(() => ({ code: null }));

export const usePendingInvite = () => usePending((s) => s.code);
export const setPendingInvite = (code: string | null) => usePending.setState({ code });
