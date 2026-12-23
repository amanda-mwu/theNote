import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useArchive, useDrafts, useQuestions, type QuestionTab } from '@/data';
import { LetterPages } from '@/features/letters/LetterPages';
import { SyncNotice } from '@/features/letters/status';
import { Chip, EmptyState, Header, Screen, SegmentedControl } from '@/ui/components';
import { routes } from '@/ui/routes';

const TABS = [
  { value: 'toAnswer', label: 'For you' },
  { value: 'asked', label: 'Asked' },
  { value: 'answered', label: 'Answered' },
] as const satisfies readonly { value: QuestionTab; label: string }[];

const LATER = { kind: 'question', direction: 'received', answered: false, archived: false, later: true } as const;

export default function Questions() {
  const router = useRouter();
  const [tab, setTab] = useState<QuestionTab>('toAnswer');
  const [onlyLater, setOnlyLater] = useState(false);
  const all = useQuestions(tab);
  const kept = useArchive('', LATER);
  const questionDrafts = useDrafts()?.filter((d) => d.kind !== 'note').length ?? 0;
  const later = tab === 'toAnswer' && onlyLater;
  const ask = { label: 'Ask a question', onPress: () => router.push(routes.write({ kind: 'question' })) };

  const empty = later ? (
    <EmptyState
      illustration="ownTime" title="Nothing set aside" message="Choose “Keep for later” on a question and it will be here."
      secondaryAction={{ label: 'Show all questions', onPress: () => setOnlyLater(false) }}
    />
  ) : tab === 'toAnswer' ? (
    <EmptyState illustration="questions" title="No questions right now" message="When someone asks you something, it rests here for as long as you like." />
  ) : tab === 'asked' ? (
    <EmptyState illustration="questions" title="Is there something you’d love to know?" message="Questions you ask are kept here." action={ask} />
  ) : (
    <EmptyState illustration="questions" title="Answers will gather here" message="Each one stays together with its question." />
  );

  return (
    <Screen insideTabs scroll={false} padded={false} header={<Header large title="Questions" />}>
      <View style={styles.controls}>
        <SegmentedControl label="Which questions" options={TABS} value={tab} onChange={setTab} />
      </View>
      <LetterPages
        key={tab} insideTabs list={later ? kept : all} empty={empty}
        header={
          <>
            <SyncNotice />
            <View style={styles.chips}>
              {tab === 'toAnswer' ? <Chip label="Kept for later" icon="clock" selected={onlyLater} onPress={() => setOnlyLater(!onlyLater)} /> : null}
              {questionDrafts > 0 ? <Chip label={`Drafts (${questionDrafts})`} icon="edit" onPress={() => router.push(routes.questionDrafts)} /> : null}
              {tab === 'asked' ? <Chip label="Ask a question" icon="plus" onPress={ask.onPress} /> : null}
            </View>
          </>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  controls: { paddingHorizontal: 16, paddingBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
