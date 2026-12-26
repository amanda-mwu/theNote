import { useCallback, type ReactElement, type ReactNode } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { LetterList, SearchHit } from '@/data';
import { EnvelopeListSkeleton, Skeleton, Text } from '@/ui/components';

import { isAnswerSealed, monthName, monthOf } from './format';
import { AnswerCard, LetterCard } from './LetterCard';
import { usePeople } from './people';
import { useFirstSync, useRefresh } from './status';

const Gap = () => <View style={styles.gap} />;
const keyOf = (hit: SearchHit) => hit.letter.id;
const sentIn = (hit: SearchHit) => monthOf(new Date(hit.letter.sent_at));

export interface LetterPagesProps {
  list: LetterList;
  /** Scrolls with the list. */
  header?: ReactNode;
  /** Shown when there is certainly nothing. */
  empty: ReactElement;
  query?: string;
  /** Names the month above its first letter. */
  months?: boolean;
  insideTabs?: boolean;
  /** An answer that was not looked at is an envelope with the question on it, instead of the question with a line about the answer. */
  answersSealed?: boolean;
  /** Just before the page of a letter opens. */
  onOpen?: () => void;
}

/** A list of letters that loads as it is scrolled. Put it in a `Screen` with `scroll={false} padded={false}`. */
export function LetterPages({ list, header, empty, query = '', months = false, insideTabs = false, answersSealed = false, onOpen }: LetterPagesProps) {
  const { items, hasMore, loadMore } = list;
  const { name } = usePeople();
  const insets = useSafeAreaInsets();
  const firstSync = useFirstSync();
  const refresh = useRefresh();
  const renderItem = useCallback(
    ({ item, index }: { item: SearchHit; index: number }) => {
      const shared = { name: name(item.letter.other_id), ...(onOpen ? { onOpen } : {}) };
      const card = answersSealed && isAnswerSealed(item.letter)
        ? <AnswerCard letter={item.letter} {...shared} />
        : <LetterCard hit={item} query={query} {...shared} />;
      const before = index > 0 ? items?.[index - 1] : undefined;
      if (!months || (before && sentIn(before) === sentIn(item))) return card;
      return (
        <View>
          <Text variant="handSmall" tone="muted" accessibilityRole="header" style={styles.month}>{monthName(sentIn(item))}</Text>
          {card}
        </View>
      );
    },
    [name, query, months, items, answersSealed, onOpen],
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
  month: { marginTop: 6, marginBottom: 8 },
  more: { paddingTop: 14 },
});
