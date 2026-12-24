import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useArchive, useDrafts, useOutbox, useQuestions, type QuestionTab } from '@/data';
import { AnswerCard } from '@/features/letters/LetterCard';
import { LetterPages } from '@/features/letters/LetterPages';
import { usePeople } from '@/features/letters/people';
import { SyncNotice } from '@/features/letters/status';
import { isUnsent, unsentKind } from '@/features/letters/UnsentItem';
import { Chip, EmptyState, Header, Screen, SegmentedControl } from '@/ui/components';
import { routes } from '@/ui/routes';

const TABS = [
  { value: 'toAnswer', label: 'For you' },
  { value: 'asked', label: 'Asked' },
  { value: 'answered', label: 'Answered' },
] as const satisfies readonly { value: QuestionTab; label: string }[];

const LATER = { kind: 'question', direction: 'received', answered: false, archived: false, later: true } as const;
/** Also for questions that were put away: an answer is news either way. */
const NEW_ANSWERS = { direction: 'sent', answered: true, opened: false } as const;

/** Everything asked and answered, in both directions. Questions that were put away are in the Archive; an answer to one still arrives here. */
export default function Questions() {
  const router = useRouter();
  const [tab, setTab] = useState<QuestionTab>('toAnswer');
  const [onlyLater, setOnlyLater] = useState(false);
  const all = useQuestions(tab);
  const kept = useArchive('', LATER);
  const questionDrafts = useDrafts()?.filter((d) => d.kind !== 'note').length ?? 0;
  const people = usePeople();
  const quiet = people.all.filter((c) => c.muted).map((c) => c.user_id).sort();
  const answers = useArchive('', { ...NEW_ANSWERS, exceptPeople: quiet }).items ?? [];
  const unsent = (useOutbox() ?? []).filter(isUnsent).filter((item) => unsentKind(item) === 'question');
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
              {questionDrafts > 0 ? <Chip label={`Drafts (${questionDrafts})`} icon="edit" onPress={() => router.push(routes.drafts('question'))} /> : null}
              {unsent.length > 0 ? (
                <Chip
                  label="Not sent yet" icon={unsent.some((item) => item.status === 'attention') ? 'warning' : 'send'}
                  onPress={() => router.push(routes.sent('question'))}
                />
              ) : null}
              {tab === 'asked' ? <Chip label="Ask a question" icon="plus" onPress={ask.onPress} /> : null}
            </View>
            {answers.slice(0, 3).map(({ letter }) => <AnswerCard key={letter.id} letter={letter} name={people.name(letter.other_id)} />)}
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
