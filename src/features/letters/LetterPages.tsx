import { useCallback, type ReactElement, type ReactNode } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { LetterList, SearchHit } from '@/data';
import { EnvelopeListSkeleton, Skeleton } from '@/ui/components';

import { LetterCard } from './LetterCard';
import { usePeople } from './people';
import { useFirstSync, useRefresh } from './status';

const Gap = () => <View style={styles.gap} />;
const keyOf = (hit: SearchHit) => hit.letter.id;

export interface LetterPagesProps {
  list: LetterList;
  /** Scrolls with the list. */
  header?: ReactNode;
  /** Shown when there is certainly nothing. */
  empty: ReactElement;
  query?: string;
  insideTabs?: boolean;
}

/** A list of letters that loads as it is scrolled. Put it in a `Screen` with `scroll={false} padded={false}`. */
export function LetterPages({ list, header, empty, query = '', insideTabs = false }: LetterPagesProps) {
  const { items, hasMore, loadMore } = list;
  const { name } = usePeople();
  const insets = useSafeAreaInsets();
  const firstSync = useFirstSync();
  const refresh = useRefresh();
  const renderItem = useCallback(
    ({ item }: { item: SearchHit }) => <LetterCard hit={item} name={name(item.letter.other_id)} query={query} />,
    [name, query],
  );
  return (
    <FlatList
      data={items ?? []} keyExtractor={keyOf} renderItem={renderItem} ItemSeparatorComponent={Gap}
      ListHeaderComponent={header ? <View style={styles.header}>{header}</View> : undefined}
      ListEmptyComponent={items ? (firstSync ?? empty) : <EnvelopeListSkeleton />}
      ListFooterComponent={hasMore ? <View style={styles.more}><Skeleton height={90} radius={6} /></View> : undefined}
      onEndReached={loadMore} onEndReachedThreshold={0.6} initialNumToRender={8} windowSize={9}
      refreshControl={refresh} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      contentContainerStyle={[styles.content, { paddingBottom: insideTabs ? 40 : insets.bottom + 28 }]}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 4, flexGrow: 1 },
  header: { gap: 14, paddingBottom: 14 },
  gap: { height: 14 },
  more: { paddingTop: 14 },
});
