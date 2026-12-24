import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { actions, config, useAccount, useSession } from '@/data';
import { sameEmail } from '@/domain/text';
import { ListRow } from '@/ui/components';
import { routes } from '@/ui/routes';

import { formatDay } from './code';

export type RecoveryStatus = Awaited<ReturnType<typeof actions.recoveryCodeStatus>>;

/** Not for a child, whose guardian has a say in the address, nor for the account of the store reviewers. The server refuses both. */
export function useMayHaveRecovery(): boolean {
  const account = useAccount();
  const { email } = useSession();
  const reviewer = config.reviewEmail !== '' && email !== null && sameEmail(email, config.reviewEmail);
  return account !== null && account.profile.age_band !== 'child' && !reviewer;
}

function describe({ working, waiting }: RecoveryStatus): string {
  if (waiting) return `Works from ${formatDay(waiting.works_from)}`;
  return working ? `Made on ${formatDay(working.made_on)}` : 'Not made yet';
}

/** Without an answer from the server the row says nothing; the page behind it explains. */
export function RecoveryRow() {
  const router = useRouter();
  const [status, setStatus] = useState<RecoveryStatus>();
  useFocusEffect(
    useCallback(() => {
      let current = true;
      actions.recoveryCodeStatus().then(
        (now) => current && setStatus(now),
        () => current && setStatus(undefined),
      );
      return () => {
        current = false;
      };
    }, []),
  );
  return (
    <ListRow
      title="Recovery code" icon="lock" subtitle={status && describe(status)} accessibilityHint="For when you lose your email address"
      onPress={() => router.push(routes.settingsPage('recovery-code'))}
    />
  );
}
