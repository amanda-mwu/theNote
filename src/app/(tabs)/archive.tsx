import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { matchRanges, searchTerms, useArchive } from '@/data';
import { FilterSheet } from '@/features/archive/FilterSheet';
import { NO_FILTERS, periodName, SECTIONS, toLetterFilters, type ArchiveSection } from '@/features/archive/filters';
import { isSealed } from '@/features/letters/format';
import { LetterPages } from '@/features/letters/LetterPages';
import { usePeople } from '@/features/letters/people';
import { SyncNotice } from '@/features/letters/status';
import { Chip, EmptyState, Header, IconButton, Screen, Text, TextField } from '@/ui/components';
import { routes } from '@/ui/routes';

/**
 * Every letter there is: read, sent, sealed and put away. "Put away" only takes a letter off Home,
 * so here it is a mark and a filter. The tab stays mounted, which keeps search and position.
 */
export default function Archive() {
  const router = useRouter();
  const people = usePeople();
  const [section, setSection] = useState<ArchiveSection>('all');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [text, setText] = useState('');
  const [filtering, setFiltering] = useState(false);
  const query = useDeferredValue(text);

  // "Letters with this person", from their page.
  const { person } = useLocalSearchParams<{ person?: string }>();
  const [applied, setApplied] = useState<string>();
  if (person !== applied) {
    setApplied(person);
    if (person) {
      setFilters({ ...NO_FILTERS, person });
      setSection('all');
      setText('');
    }
  }
  useEffect(() => {
    if (person) router.setParams({ person: undefined }); // used up, so the same link works again
  }, [person, router]);

  const found = useArchive(query, toLetterFilters(section, filters));
  // A word that is only inside a sealed letter must not give away that it is there.
  const list = useMemo(() => {
    const terms = searchTerms(query);
    if (terms.length === 0) return found;
    const named = (userId: string) => {
      const person = people.byUser.get(userId);
      const names = person ? [person.display_name, person.nickname ?? ''] : [];
      return terms.every((term) => names.some((name) => matchRanges(name, [term]).length > 0));
    };
    return { ...found, items: found.items?.filter((i) => !isSealed(i.letter) || named(i.letter.other_id)) };
  }, [found, query, people]);
  const { items, hasMore, loadMore } = list;
  useEffect(() => {
    if (hasMore && items && items.length < 8) loadMore(); // the page held mostly sealed matches
  }, [hasMore, items, loadMore]);

  const active = [
    filters.person && { label: people.name(filters.person), off: { person: null } },
    filters.direction !== 'any' && { label: filters.direction === 'sent' ? 'Sent' : 'Received', off: { direction: 'any' as const } },
    filters.answered !== 'any' && section !== 'notes'
      && { label: filters.answered === 'yes' ? 'With an answer' : 'Without an answer', off: { answered: 'any' as const } },
    filters.period !== 'any' && { label: periodName(filters.period), off: { period: 'any' as const } },
    filters.putAway && { label: 'Put away', off: { putAway: false } },
  ].filter((f) => f !== false && f !== null && f !== '');
  const narrowed = active.length > 0 || query.trim() !== '';
  const clear = () => {
    setText('');
    setFilters(NO_FILTERS);
  };

  const empty = narrowed ? (
    <EmptyState
      illustration="search" title="Nothing matches"
      message="Try fewer words, or look in everything. Search finds words in letters, answers and names."
      action={{ label: 'Clear search and filters', onPress: () => { clear(); setSection('all'); } }}
    />
  ) : section === 'favorites' ? (
    <EmptyState illustration="archive" title="No favorites yet" message="Tap the heart on a letter you want to find again." />
  ) : (
    <EmptyState
      illustration="archive" title="Your letters will gather here" message="Everything you send and receive is kept, for as long as you like."
      action={{ label: 'Write something', onPress: () => router.push(routes.write()) }}
    />
  );

  return (
    <Screen insideTabs scroll={false} padded={false} header={<Header large title="Archive" subtitle="Every letter you have, also the ones on Home" />}>
      <LetterPages
        insideTabs months={query.trim() === ''} list={list} query={query} empty={empty}
        header={
          <>
            <TextField
              label="Search" icon="search" placeholder="A word or a name" value={text} onChangeText={setText} autoCorrect={false} autoCapitalize="none"
              returnKeyType="search" clearButtonMode="never"
              trailing={
                <>
                  {text ? <IconButton icon="close" label="Clear search" size={20} onPress={() => setText('')} /> : null}
                  <IconButton icon="filter" label="Filters" selected={active.length > 0} onPress={() => setFiltering(true)} />
                </>
              }
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.strip}>
              <View accessibilityRole="radiogroup" accessibilityLabel="Show" style={styles.chips}>
                {SECTIONS.map((s) => <Chip key={s.id} label={s.name} role="radio" selected={section === s.id} onPress={() => setSection(s.id)} />)}
              </View>
            </ScrollView>
            {active.length > 0 ? (
              <View style={styles.filters}>
                <Text variant="label" tone="muted">Only:</Text>
                {active.map((f) => (
                  <Chip key={f.label} label={f.label} removable onPress={() => setFilters({ ...filters, ...f.off })} />
                ))}
              </View>
            ) : null}
            <SyncNotice />
          </>
        }
      />
      <FilterSheet
        visible={filtering} value={filters} onChange={setFilters} onClose={() => setFiltering(false)} withAnswers={section !== 'notes'}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  strip: { marginHorizontal: -16, flexGrow: 0 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 },
});
