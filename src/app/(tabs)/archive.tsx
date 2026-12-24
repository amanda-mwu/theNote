import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDeferredValue, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useArchive } from '@/data';
import { FilterSheet } from '@/features/archive/FilterSheet';
import { NO_FILTERS, periodName, SECTIONS, toLetterFilters, type ArchiveScope, type ArchiveSection } from '@/features/archive/filters';
import { LetterPages } from '@/features/letters/LetterPages';
import { usePeople } from '@/features/letters/people';
import { SyncNotice } from '@/features/letters/status';
import { Chip, EmptyState, Header, IconButton, Screen, SegmentedControl, TextField } from '@/ui/components';
import { routes } from '@/ui/routes';

const SCOPES = [
  { value: 'putAway', label: 'Put away' },
  { value: 'all', label: 'All correspondence' },
] as const satisfies readonly { value: ArchiveScope; label: string }[];

/**
 * What was put away, or all correspondence: read, sent, sealed and put away. Nothing sealed is found by its words, see `findLetters`.
 * The tab stays mounted, which keeps search and position.
 */
export default function Archive() {
  const router = useRouter();
  const people = usePeople();
  const [scope, setScope] = useState<ArchiveScope>('putAway');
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
      setScope('all');
      setSection('all');
      setText('');
    }
  }
  useEffect(() => {
    if (person) router.setParams({ person: undefined }); // used up, so the same link works again
  }, [person, router]);

  const list = useArchive(query, toLetterFilters(scope, section, filters));

  const active = [
    filters.person && { label: people.name(filters.person), off: { person: null } },
    filters.direction !== 'any' && { label: filters.direction === 'sent' ? 'Sent' : 'Received', off: { direction: 'any' as const } },
    filters.answered !== 'any' && section !== 'notes'
      && { label: filters.answered === 'yes' ? 'With an answer' : 'Without an answer', off: { answered: 'any' as const } },
    filters.period !== 'any' && { label: periodName(filters.period), off: { period: 'any' as const } },
  ].filter((f) => f !== false && f !== null && f !== '');
  const narrowed = active.length > 0 || section !== 'all' || query.trim() !== '';
  const clear = () => {
    setText('');
    setFilters(NO_FILTERS);
    setSection('all');
  };

  const everywhere = { label: 'Look in all correspondence', onPress: () => setScope('all') };
  const reset = { label: 'Clear search and filters', onPress: clear };
  const empty = scope === 'putAway' ? (
    narrowed ? (
      <EmptyState
        illustration="search" title="Nothing you put away matches" message="It may be among your other letters."
        action={everywhere} secondaryAction={reset}
      />
    ) : (
      <EmptyState
        illustration="archive" title="Nothing put away yet" message="Choose “Put away” on a letter and it rests here, for as long as you like."
        action={everywhere}
      />
    )
  ) : narrowed ? (
    <EmptyState
      illustration="search" title="Nothing matches"
      message="Try fewer words or filters. Search finds words in letters, answers and names."
      action={reset}
    />
  ) : (
    <EmptyState
      illustration="archive" title="Your letters will gather here" message="Everything you send and receive is kept, for as long as you like."
      action={{ label: 'Write something', onPress: () => router.push(routes.write()) }}
    />
  );

  return (
    <Screen insideTabs scroll={false} padded={false} header={<Header large title="Archive" subtitle={scope === 'all' ? 'Every letter you received and sent' : 'Letters you put away'} />}>
      <LetterPages
        insideTabs months={query.trim() === ''} list={list} query={query} empty={empty}
        header={
          <>
            <SegmentedControl label="Which letters" byWords options={SCOPES} value={scope} onChange={setScope} />
            <TextField
              label="Search" icon="search" placeholder="A word or a name" value={text} onChangeText={setText} autoCorrect={false} autoCapitalize="none"
              returnKeyType="search" clearButtonMode="never"
              trailing={text ? <IconButton icon="close" label="Clear search" size={20} onPress={() => setText('')} /> : undefined}
            />
            {/* All of them wrap: at large text a strip would hide the last ones beyond the edge. */}
            <View accessibilityRole="radiogroup" accessibilityLabel="Show" style={styles.chips}>
              {SECTIONS.map((s) => <Chip key={s.id} label={s.name} role="radio" selected={section === s.id} onPress={() => setSection(s.id)} />)}
            </View>
            <View style={styles.chips}>
              <Chip icon="filter" label={active.length > 0 ? `Filters (${active.length})` : 'Filters'} onPress={() => setFiltering(true)} />
              {active.map((f) => (
                <Chip key={f.label} label={f.label} removable onPress={() => setFilters({ ...filters, ...f.off })} />
              ))}
            </View>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
});
