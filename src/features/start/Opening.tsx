import { View } from 'react-native';

import { BrandMark } from '@/art';
import { actions, useSession } from '@/data';
import { signOut } from './signOut';
import { ERROR_TEXT } from '@/domain/errors';
import { Button, ErrorState, Screen } from '@/ui/components';
import { useRun } from '@/ui/useRun';

/** While the account opens, and when that could not finish. */
export function Opening() {
  const { error, userId } = useSession();
  const { run, busy } = useRun();
  if (!error) {
    return (
      <Screen centered>
        <View accessible accessibilityRole="progressbar" accessibilityLabel="Opening The Note" style={{ alignItems: 'center' }}>
          <BrandMark size={96} />
        </View>
      </Screen>
    );
  }
  const offline = error === 'offline';
  return (
    <Screen centered>
      <ErrorState
        title={offline ? 'No connection just now' : 'We couldn’t open your letters'}
        message={offline ? 'The Note needs a connection the first time it opens on this device.' : ERROR_TEXT[error]}
        offline={offline} retrying={busy} onRetry={() => void run(actions.refreshSession)}
      />
      {userId ? <Button variant="quiet" label="Sign out" disabled={busy} onPress={() => void run(signOut)} /> : null}
    </Screen>
  );
}
