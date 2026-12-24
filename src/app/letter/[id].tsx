import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { actions, draftSlot, errorCode, useAccount, useDrafts, useLetter, usePerson, usePreferences, type LocalLetter } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { ANSWER_ENVELOPE, isAnswerSealed, isSealed, letterDate, letterOpening, putAwayHint } from '@/features/letters/format';
import { LetterMenu } from '@/features/letters/LetterMenu';
import { LetterText } from '@/features/letters/LetterText';
import { nameOf } from '@/features/letters/people';
import { Banner, Button, EmptyState, EnvelopeOpening, FavoriteButton, Header, PutAway, Screen, Skeleton, Text, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';
import { useHardwareBack } from '@/ui/useHardwareBack';
import { useTheme } from '@/ui/theme';
import { useHaptic, useRun } from '@/ui/useRun';

export default function LetterScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const letter = useLetter(id);
  const back = useBack();
  if (letter === undefined) return <Screen header={<Header onBack={back} />}><Skeleton height={260} radius={6} /></Screen>;
  if (letter === null) {
    return (
      <Screen header={<Header onBack={back} />} centered>
        <EmptyState
          illustration="mailbox" title="This letter isn’t here any more" message="It was removed from your mailbox."
          action={{ label: 'Go back', onPress: back }}
        />
      </Screen>
    );
  }
  return <Letter key={letter.id} letter={letter} />;
}

function Letter({ letter }: { letter: LocalLetter }) {
  const back = useBack();
  const toast = useToast();
  const haptic = useHaptic();
  const { width } = useWindowDimensions();
  const { run } = useRun();
  const me = useAccount()?.profile.display_name ?? '';
  const celebrate = usePreferences()?.celebrations;
  const name = nameOf(usePerson(letter.other_id));
  const what = letter.kind === 'note' ? 'Note' : 'Question';
  // Decided once: marking it as opened must not cut the animation short.
  const [sealedAtFirst] = useState(isSealed(letter));
  const [visible, setVisible] = useState(!sealedAtFirst);
  const [away, setAway] = useState(false);
  useHardwareBack(() => away); // it leaves by itself; a second step back would go too far

  const set = (patch: Parameters<typeof actions.setLetterState>[1]) => void run(() => actions.setLetterState(letter.id, patch));
  const saved = useRef<Promise<unknown>>(undefined);
  const putAway = () => {
    if (away) return;
    haptic('soft');
    setAway(true);
    saved.current = actions.setLetterState(letter.id, { archived: true });
    saved.current.catch(() => undefined); // `gone` says it
  };
  const gone = () => {
    back();
    saved.current?.then(
      () => toast.show({
        message: 'Put away. You’ll find it in the Archive.',
        action: { label: 'Undo', onPress: () => set({ archived: false }) },
      }),
      (error: unknown) => toast.show({ message: ERROR_TEXT[errorCode(error)], tone: 'error' }),
    );
  };
  const words = (
    <LetterText
      kind={letter.kind} body={letter.body} stationery={letter.stationery} caption={letterOpening(letter.kind, name, me)}
      signature={name}
    />
  );
  // While the page leaves, nothing on it changes any more.
  const after = <AfterWords letter={away ? { ...letter, archived: false } : letter} me={me} onPutAway={putAway} />;
  return (
    <PutAway away={away} onDone={gone}>
      <Screen
        header={
          <Header
            title={letter.mine ? `For ${name}` : `From ${name}`} subtitle={letterDate(letter.sent_at)} onBack={back}
            actions={
              <>
                {visible ? <FavoriteButton value={letter.favorite} celebrate={celebrate} onHaptic={haptic} onChange={(favorite) => set({ favorite })} /> : null}
                <LetterMenu letter={letter} name={name} onPutAway={putAway} />
              </>
            }
          />
        }
      >
        {letter.mine ? <Sent letter={letter} name={name} me={me} /> : sealedAtFirst ? (
          <EnvelopeOpening
            stationery={letter.stationery} envelope={letter.envelope} seal={letter.seal} stamp={letter.stamp} name={me} width={Math.min(300, width - 48)}
            label={`${what} from ${name}. Sealed.`} hint="Opens it" prompt={`A ${letter.kind}. Tap to open, whenever you like.`} onHaptic={haptic}
            onOpen={() => set({ opened: true })} onOpened={() => setVisible(true)} after={after}
          >
            {words}
          </EnvelopeOpening>
        ) : <View style={styles.letters}>{words}{after}</View>}
      </Screen>
    </PutAway>
  );
}

/** One's own letter: the words, and an answer if there is one. Nothing else is known, so nothing else is said. */
function Sent({ letter, name, me }: { letter: LocalLetter; name: string; me: string }) {
  const haptic = useHaptic();
  const { run } = useRun();
  const { width } = useWindowDimensions();
  const { answer } = letter;
  // Stays after the first tap: being marked as opened must not cut the animation short.
  const [opening, setOpening] = useState(false);
  const words = answer ? <LetterText kind="answer" body={answer.body} stationery={answer.stationery} caption={`${name} answered`} signature={name} /> : null;
  return (
    <View style={styles.letters}>
      <LetterText
        kind={letter.kind} body={letter.body} stationery={letter.stationery} caption={letter.kind === 'question' ? 'You asked' : `Dear ${name}`}
        signature={me}
      />
      {answer && (opening || isAnswerSealed(letter)) ? (
        <EnvelopeOpening
          {...ANSWER_ENVELOPE} stationery={answer.stationery} width={Math.min(260, width - 48)} label={`Answer from ${name}. Sealed.`} hint="Opens it"
          prompt="An answer. Tap to open, whenever you like." onHaptic={haptic}
          onOpen={() => {
            setOpening(true);
            void run(() => actions.setLetterState(letter.id, { opened: true }));
          }}
        >
          {words}
        </EnvelopeOpening>
      ) : words}
    </View>
  );
}

interface AfterWordsProps { letter: LocalLetter; me: string; onPutAway: () => void }

/** Below a received letter: the own answer, and what one could do. */
function AfterWords({ letter, me, onPutAway }: AfterWordsProps) {
  const router = useRouter();
  const toast = useToast();
  const { run } = useRun();
  const { largeText } = useTheme();
  const person = usePerson(letter.other_id);
  const started = useDrafts()?.some((d) => d.id === draftSlot('answer', letter.id));
  const { answer, answerStatus, later } = letter;
  const open = letter.kind === 'question' && !answer && !answerStatus;
  const keep = () =>
    run(async () => {
      await actions.setLetterState(letter.id, { later: !later });
      toast.show({ message: later ? 'Not set aside any more.' : 'Kept for later. You’ll find it in Questions.' });
    });
  return (
    <View style={styles.letters}>
      {answer ? <LetterText kind="answer" body={answer.body} stationery={answer.stationery} caption="You answered" signature={me} /> : null}
      {answerStatus ? (
        <Banner
          tone={answerStatus === 'attention' ? 'warning' : 'info'} icon={answerStatus === 'attention' ? 'warning' : 'send'}
          message={answerStatus === 'attention' ? 'Your answer couldn’t be sent yet. Your words are safe.' : 'Your answer isn’t sent yet. It goes out by itself.'}
          action={{ label: 'Have a look', onPress: () => router.push(routes.sent('question')) }}
        />
      ) : null}
      {open ? (
        <View style={styles.actions}>
          <Text variant="subheading" align="center">Take all the time you need.</Text>
          {person?.active ? (
            <Button label={started ? 'Continue my answer' : 'Answer'} icon="write" onPress={() => router.push(routes.answer(letter.id))} />
          ) : (
            <Text tone="muted" align="center">You’re not connected right now, so an answer can’t be sent.</Text>
          )}
          <Button variant="secondary" icon={later ? 'check' : 'clock'} label={later ? 'Kept for later' : 'Keep for later'}
            accessibilityHint={later ? 'Takes it out of the kept questions' : 'Finds it again under Questions'} onPress={() => void keep()}
          />
        </View>
      ) : (
        <View style={[styles.next, largeText ? styles.stacked : null]}>
          {person?.active ? (
            <Button variant="quiet" size="inline" style={styles.centered} label="Write a note of your own" onPress={() => router.push(routes.write({ to: letter.other_id }))} />
          ) : null}
          {letter.archived ? null : (
            <Button variant="quiet" size="inline" style={styles.centered} icon="archive" label="Put away" accessibilityHint={putAwayHint(letter)} onPress={onPutAway} />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  letters: { gap: 18 },
  actions: { gap: 10, paddingTop: 6 },
  next: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 4 },
  stacked: { flexDirection: 'column', flexWrap: 'nowrap' },
  centered: { alignSelf: 'center' },
});
