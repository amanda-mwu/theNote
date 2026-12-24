import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { AppState, FlatList, ScrollView, StyleSheet, View } from 'react-native';

import { useAccount, useDrafts, useNotes, type SearchHit } from '@/data';
import { LetterCard } from '@/features/letters/LetterCard';
import { Notices } from '@/features/letters/Notices';
import { usePeople } from '@/features/letters/people';
import { useFirstSync, useRefresh } from '@/features/letters/status';
import {
  Button, Chip, EmptyState, EnvelopeListSkeleton, Header, IconButton, ListRow, Screen, Skeleton, Text,
} from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';

type Row =
  | { type: 'letter'; key: string; hit: SearchHit }
  | { type: 'moreQuiet' | 'noQuiet' | 'quietEnd' | 'opened'; key: string };

const QUIET_STEP = 5;

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return 'Good morning';
  return hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** Received notes. Questions and answers have their own page. */
export default function Notes() {
  const router = useRouter();
  const account = useAccount();
  const { colors } = useTheme();
  const people = usePeople();
  const [person, setPerson] = useState<string>();
  const [quietOpen, setQuietOpen] = useState(false);
  const [quietShown, setQuietShown] = useState(QUIET_STEP);
  const quietIds = person ? [] : people.all.filter((c) => c.muted).map((c) => c.user_id).sort();
  const hasQuiet = quietIds.length > 0;
  const { items, hasMore, loadMore, regroup } = useNotes(person ? { personId: person } : { exceptPeople: quietIds });
  const quiet = useNotes({ onlyPeople: quietOpen ? quietIds : [] });
  const regroupQuiet = quiet.regroup;
  // A letter keeps its place while it is read. Coming here anew puts the opened ones together.
  const reading = useRef(false);
  const onOpen = useCallback(() => {
    reading.current = true;
  }, []);
  useFocusEffect(
    useCallback(() => {
      const again = () => {
        regroup();
        regroupQuiet();
      };
      if (!reading.current) again();
      reading.current = false;
      let away = false;
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active' && away) again();
        away = state === 'background' || (away && state !== 'active');
      });
      return () => listener.remove();
    }, [regroup, regroupQuiet]),
  );
  const drafts = useDrafts()?.filter((d) => d.kind === 'note').length ?? 0;
  const firstSync = useFirstSync();
  const refresh = useRefresh();

  const rows = useMemo<Row[]>(() => {
    const notes = (hits: SearchHit[]) => hits.map((hit): Row => ({ type: 'letter', key: hit.letter.id, hit }));
    // A heading where the opened ones begin, only if there are both kinds.
    const first = items?.findIndex((hit) => !hit.top) ?? 0;
    const main = notes(items ?? []);
    if (first > 0) main.splice(first, 0, { type: 'opened', key: 'opened' });
    if (!hasQuiet || !quietOpen) return main;
    const found = quiet.items ?? [];
    return [
      ...notes(found.slice(0, quietShown)),
      ...(quiet.items?.length === 0 ? [{ type: 'noQuiet', key: 'noQuiet' } as const] : []),
      ...(found.length > quietShown || quiet.hasMore ? [{ type: 'moreQuiet', key: 'moreQuiet' } as const] : []),
      { type: 'quietEnd', key: 'quietEnd' },
      ...main,
    ];
  }, [items, hasQuiet, quietOpen, quiet.items, quiet.hasMore, quietShown]);

  const { loadMore: loadMoreQuiet } = quiet;
  const moreQuiet = useCallback(() => {
    setQuietShown((n) => n + 2 * QUIET_STEP);
    loadMoreQuiet();
  }, [loadMoreQuiet]);

  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      if (item.type === 'letter') return <LetterCard envelope hit={item.hit} name={people.name(item.hit.letter.other_id)} onOpen={onOpen} />;
      if (item.type === 'moreQuiet') {
        return <Button variant="quiet" label="Show more" onPress={moreQuiet} />;
      }
      if (item.type === 'opened') return <Text variant="overline" tone="muted" accessibilityRole="header" style={styles.opened}>Already opened</Text>;
      if (item.type === 'noQuiet') return <ListRow title="Nothing here right now." />;
      return <Button variant="quiet" icon="chevronUp" label="Close quiet people" onPress={() => setQuietOpen(false)} />;
    },
    [people, onOpen, moreQuiet],
  );

  if (!account) return null;
  const connected = people.all.some((c) => c.active);

  const empty = !items ? (
    <EnvelopeListSkeleton />
  ) : firstSync ?? (person ? (
    <EmptyState
      illustration="mailbox" title={`Nothing from ${people.name(person)} here`} message="Notes you put away are in the Archive. What they ask you is under Questions."
      secondaryAction={{ label: 'Show everyone', onPress: () => setPerson(undefined) }}
    />
  ) : (
    <EmptyState
      illustration="mailbox" title="A little space for someone to surprise you."
      message={connected ? 'Notes you receive rest here until you feel like opening them.' : 'Add someone you know, and you can leave each other notes.'}
      action={connected ? { label: 'Write a note', onPress: () => router.push(routes.write()) } : { label: 'Add someone', onPress: () => router.push(routes.addPerson) }}
      secondaryAction={{ label: 'Open a first letter', onPress: () => router.push(routes.firstLetter) }}
    />
  ));

  return (
    <Screen
      insideTabs scroll={false} padded={false}
      header={
        <Header
          large title={`${greeting(new Date().getHours())}, ${account.profile.display_name}`}
          actions={<IconButton icon="settings" label="Settings" onPress={() => router.push(routes.settings)} />}
        />
      }
    >
      <FlatList
        keyboardShouldPersistTaps="handled"
        data={rows} keyExtractor={(row) => row.key} renderItem={renderItem} ItemSeparatorComponent={Gap}
        refreshControl={refresh} contentContainerStyle={styles.content} initialNumToRender={6} windowSize={9}
        onEndReached={loadMore} onEndReachedThreshold={0.6}
        ListFooterComponent={hasMore ? <View style={styles.more}><Skeleton height={122} radius={10} /></View> : undefined}
        ListEmptyComponent={empty}
        ListHeaderComponent={
          <View style={styles.header}>
            <Notices />
            {/* One line, so the notes themselves start as high as possible. */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.strip} contentContainerStyle={styles.stripRow}>
              <Chip icon="send" label="Sent" onPress={() => router.push(routes.sent('note'))} />
              <Chip icon="edit" label={drafts > 0 ? `Drafts (${drafts})` : 'Drafts'} onPress={() => router.push(routes.drafts('note'))} />
              {people.all.length > 1 ? (
                <>
                  <View style={[styles.between, { backgroundColor: colors.borderStrong }]} />
                  <View style={styles.people} accessibilityRole="radiogroup" accessibilityLabel="Notes from">
                    <Chip label="Everyone" role="radio" selected={!person} onPress={() => setPerson(undefined)} />
                    {people.all.map((c) => (
                      <Chip
                        key={c.user_id} label={people.name(c.user_id)} role="radio" selected={person === c.user_id}
                        onPress={() => setPerson(c.user_id)}
                      />
                    ))}
                  </View>
                </>
              ) : null}
            </ScrollView>
            {hasQuiet ? (
              <ListRow
                icon="bellOff" title="Quiet people" subtitle={quietOpen ? undefined : 'Notes from people you keep quiet'}
                value={quietOpen ? 'Open' : 'Closed'} trailing={<View />} onPress={() => setQuietOpen(!quietOpen)}
              />
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

const Gap = () => <View style={styles.gap} />;

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingBottom: 40, flexGrow: 1 },
  header: { gap: 12, paddingBottom: 14 },
  strip: { marginHorizontal: -16, flexGrow: 0 },
  stripRow: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  people: { flexDirection: 'row', gap: 8 },
  between: { width: 1, height: 24, marginHorizontal: 4 },
  gap: { height: 14 },
  opened: { paddingTop: 8 },
  more: { paddingTop: 14 },
});
