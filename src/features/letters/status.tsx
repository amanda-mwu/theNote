import { useCallback, useState } from 'react';
import { RefreshControl } from 'react-native';

import { actions, useSyncStatus } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { Banner, EnvelopeListSkeleton, ErrorState, OfflineBanner } from '@/ui/components';
import { useTheme } from '@/ui/theme';

/** Why this list may be out of date, in one calm line. */
export function SyncNotice() {
  const { online, error, lastSyncedAt } = useSyncStatus();
  if (lastSyncedAt === null) return null; // `FirstSync` says it
  if (!online || error === 'offline') return <OfflineBanner />;
  if (!error) return null;
  return (
    <Banner
      tone="warning" message="We couldn’t check for new letters just now. Everything here is from your last visit."
      action={{ label: 'Try again', onPress: () => void actions.sync() }}
    />
  );
}

/** What to show in place of "nothing here" until this device has the letters once. Null after that. */
export function useFirstSync(): React.ReactElement | null {
  const { online, error, lastSyncedAt, syncing } = useSyncStatus();
  if (lastSyncedAt !== null) return null;
  const offline = !online || error === 'offline';
  if (!offline && (!error || syncing)) return <EnvelopeListSkeleton />;
  return (
    <ErrorState
      offline={offline} title={offline ? 'No connection just now' : 'Your letters aren’t here yet'}
      message={offline ? 'Your letters will arrive when you’re connected again.' : ERROR_TEXT[error ?? 'unknown']}
      retrying={syncing} onRetry={() => void actions.sync()}
    />
  );
}

/** Pull to refresh. Only a pull shows the spinner, not every sync in the background. */
export function useRefresh() {
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useCallback(() => {
    setRefreshing(true);
    void actions.sync().finally(() => setRefreshing(false));
  }, []);
  return <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />;
}
