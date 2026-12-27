import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useArchive, useDrafts, useOutbox, useQuestions, useUnopened, type QuestionTab } from '@/data';
import { LetterPages } from '@/features/letters/LetterPages';
import { usePeople } from '@/features/letters/people';
import { SyncNotice } from '@/features/letters/status';
import { isUnsent, unsentKind } from '@/features/letters/UnsentItem';
import { useRegroup } from '@/features/letters/useRegroup';
import { Chip, EmptyState, Header, Screen, SegmentedControl } from '@/ui/components';
import { routes } from '@/ui/routes';

const TABS = [
  { value: 'toAnswer', label: 'For you' },
  { value: 'asked', label: 'Asked' },
  { value: 'answered', label: 'Answered' },
] as const satisfies readonly { value: QuestionTab; label: string }[];

/** Also those that were put away: setting a question aside promises that it can be found here. */
const LATER = { kind: 'question', direction: 'received', answered: false, later: true } as const;
/**
 * Everything asked and answered, in both directions, each exchange once. Questions that were put away are in the Archive; one whose answer
 * was not looked at is under "Answered" until then. Those answers come first there and are sealed envelopes. A dot beside "For you" or
 * "Answered" says that something there is unopened; not for people who are quiet or blocked, whose answers are in their place among the others.
 */
export default function Questions() {
  const router = useRouter();
  const [tab, setTab] = useState<QuestionTab>('toAnswer');
  const [onlyLater, setOnlyLater] = useState(false);
  const people = usePeople();
  const all = useQuestions(tab, people.hushed);
  const { regroup } = all;
  const onOpen = useRegroup(regroup);
  const unopened = useUnopened(people.hushed);
  const kept = useArchive('', LATER);
  const questionDrafts = useDrafts()?.filter((d) => d.kind !== 'note').length ?? 0;
  const unsent = (useOutbox() ?? []).filter(isUnsent).filter((item) => unsentKind(item) === 'question');
  const later = tab === 'toAnswer' && onlyLater;
  const dots: Partial<Record<QuestionTab, string>> = {
    ...(unopened.questions ? { toAnswer: 'unopened question inside' } : {}), ...(unopened.answers ? { answered: 'unopened answer inside' } : {}),
  };
  const options = TABS.map((o) => ({ ...o, dot: dots[o.value] }));
  const choose = (next: QuestionTab) => {
    regroup();
    setTab(next);
  };
  // From the mailbox on the home screen. Forgotten at once, so that the same tap works again.
  const { show } = useLocalSearchParams<{ show?: string }>();
  useEffect(() => {
    const wanted = TABS.find((o) => o.value === show);
    if (!wanted) return;
    regroup();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- an address was opened
    setTab(wanted.value);
    router.setParams({ show: undefined });
  }, [show, regroup, router]);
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
        <SegmentedControl label="Which questions" options={options} value={tab} onChange={choose} />
      </View>
      <LetterPages
        key={tab} insideTabs list={later ? kept : all} empty={empty} answersSealed={tab === 'answered'} onOpen={onOpen}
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
