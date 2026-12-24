import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, FlatList, ScrollView, StyleSheet, View } from 'react-native';

import { useAccount, useArchive, useDrafts, useMailbox, type SearchHit } from '@/data';
import { HomeNotices } from '@/features/letters/HomeNotices';
import { AnswerCard, LetterCard } from '@/features/letters/LetterCard';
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

const STEP = 20;

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return 'Good morning';
  return hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Home() {
  const router = useRouter();
  const account = useAccount();
  const { colors } = useTheme();
  const people = usePeople();
  const [person, setPerson] = useState<string>();
  const { items, hasMore, loadMore, regroup } = useMailbox(person ? { personId: person } : {});
  // A letter keeps its place while it is read. Coming here anew puts the opened ones together.
  const reading = useRef(false);
  const onOpen = useCallback(() => {
    reading.current = true;
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (!reading.current) regroup();
      reading.current = false;
      let away = false;
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active' && away) regroup();
        away = state === 'background' || (away && state !== 'active');
      });
      return () => listener.remove();
    }, [regroup]),
  );
  // Also for questions that were put away: an answer is news either way.
  const answers = useArchive('', { direction: 'sent', answered: true, opened: false }).items ?? [];
  const drafts = useDrafts();
  const firstSync = useFirstSync();
  const refresh = useRefresh();

  const [quietOpen, setQuietOpen] = useState(false);
  const isQuiet = useCallback((userId: string) => people.byUser.get(userId)?.muted === true, [people]);
  const hasQuiet = !person && people.all.some((c) => c.muted);
  const [loud, quiet] = useMemo(() => {
    if (!items || person) return [items ?? [], []];
    return [items.filter((i) => !isQuiet(i.letter.other_id)), items.filter((i) => isQuiet(i.letter.other_id))];
  }, [items, person, isQuiet]);

  // A page may hold only letters of quiet people, so what counts is how many are visible.
  const [want, setWant] = useState({ loud: STEP, quiet: 5 });
  useEffect(() => {
    if (hasMore && (loud.length < want.loud || (quietOpen && quiet.length < want.quiet))) loadMore();
  }, [hasMore, loadMore, loud, quiet, quietOpen, want]);

  const rows = useMemo<Row[]>(() => {
    const letters = (hits: SearchHit[]) => hits.map((hit): Row => ({ type: 'letter', key: hit.letter.id, hit }));
    // A heading where the opened ones begin, only if there are both kinds.
    const first = loud.findIndex((hit) => !hit.top);
    const main = letters(loud);
    if (first > 0) main.splice(first, 0, { type: 'opened', key: 'opened' });
    if (!hasQuiet || !quietOpen) return main;
    const some = quiet.slice(0, want.quiet);
    return [
      ...letters(some),
      ...(some.length === 0 && !hasMore ? [{ type: 'noQuiet', key: 'noQuiet' } as const] : []),
      ...(quiet.length > want.quiet || (hasMore && some.length > 0) ? [{ type: 'moreQuiet', key: 'moreQuiet' } as const] : []),
      { type: 'quietEnd', key: 'quietEnd' },
      ...main,
    ];
  }, [hasQuiet, quietOpen, loud, quiet, want.quiet, hasMore]);

  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      if (item.type === 'letter') return <LetterCard envelope hit={item.hit} name={people.name(item.hit.letter.other_id)} onOpen={onOpen} />;
      if (item.type === 'moreQuiet') {
        return <Button variant="quiet" label="Show more" onPress={() => setWant((w) => ({ ...w, quiet: w.quiet + 10 }))} />;
      }
      if (item.type === 'opened') return <Text variant="overline" tone="muted" accessibilityRole="header" style={styles.opened}>Already opened</Text>;
      if (item.type === 'noQuiet') return <ListRow title="Nothing here right now." />;
      return <Button variant="quiet" icon="chevronUp" label="Close quiet people" onPress={() => setQuietOpen(false)} />;
    },
    [people, onOpen],
  );

  if (!account) return null;
  const connected = people.all.some((c) => c.active);
  const freshAnswers = answers.filter((a) => !isQuiet(a.letter.other_id) && (!person || a.letter.other_id === person));

  const empty = !items ? (
    <EnvelopeListSkeleton />
  ) : firstSync ?? (person ? (
    <EmptyState
      illustration="mailbox" title={`Nothing from ${people.name(person)} here`} message="Letters you put away are in the Archive."
      secondaryAction={{ label: 'Show everyone', onPress: () => setPerson(undefined) }}
    />
  ) : (
    <EmptyState
      illustration="mailbox" title="A little space for someone to surprise you."
      message={connected ? 'Letters you receive rest here until you feel like opening them.' : 'Add someone you know, and you can leave each other notes.'}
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
          actions={
            <>
              <IconButton icon="stampBook" label="Stamp book" onPress={() => router.push(routes.stamps)} />
              <IconButton icon="settings" label="Settings" onPress={() => router.push(routes.settings)} />
            </>
          }
        />
      }
    >
      <FlatList
        keyboardShouldPersistTaps="handled"
        data={rows} keyExtractor={(row) => row.key} renderItem={renderItem} ItemSeparatorComponent={Gap}
        refreshControl={refresh} contentContainerStyle={styles.content} initialNumToRender={6} windowSize={9}
        onEndReached={() => setWant((w) => ({ ...w, loud: loud.length + STEP }))} onEndReachedThreshold={0.6}
        ListFooterComponent={hasMore && loud.length > 0 ? <View style={styles.more}><Skeleton height={122} radius={10} /></View> : undefined}
        ListEmptyComponent={empty}
        ListHeaderComponent={
          <View style={styles.header}>
            <HomeNotices />
            {/* One line, so the letters themselves start as high as possible. Answers come after it, next to the other envelopes. */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.strip} contentContainerStyle={styles.stripRow}>
              <Chip icon="send" label="Sent" onPress={() => router.push(routes.sent)} />
              <Chip icon="edit" label={drafts?.length ? `Drafts (${drafts.length})` : 'Drafts'} onPress={() => router.push(routes.drafts)} />
              {people.all.length > 1 ? (
                <>
                  <View style={[styles.between, { backgroundColor: colors.borderStrong }]} />
                  <View style={styles.people} accessibilityRole="radiogroup" accessibilityLabel="Letters from">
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
            {freshAnswers.slice(0, 3).map(({ letter }) => <AnswerCard key={letter.id} letter={letter} name={people.name(letter.other_id)} onOpen={onOpen} />)}
            {hasQuiet ? (
              <ListRow
                icon="bellOff" title="Quiet people" subtitle={quietOpen ? undefined : 'Letters from people you keep quiet'}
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
