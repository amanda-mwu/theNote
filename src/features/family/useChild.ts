import { useLocalSearchParams } from 'expo-router';

import { useAccount } from '@/data';

/** The child of `/family/[id]`, where `id` is the enrolment. Null when it is not (or no longer) theirs. */
export function useChild() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const account = useAccount();
  const child = account?.children.find((c) => c.enrollment_id === id) ?? null;
  return {
    loading: account === null,
    child,
    /** What the family functions take: the profile, or the enrolment until the child has joined. */
    ref: child ? { id: child.child_id ?? child.enrollment_id, name: child.display_name, joined: child.child_id !== null } : null,
  };
}
