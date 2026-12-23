import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { actions, draftSlot, useAccount, useDrafts,useLetter, usePerson, type LocalLetter } from '@/data';
import { isSealed, letterDate } from '@/features/letters/format';
import { LetterMenu } from '@/features/letters/LetterMenu';
import { LetterText } from '@/features/letters/LetterText';
import { nameOf } from '@/features/letters/people';
import { Banner, Button, EmptyState, EnvelopeOpening, FavoriteButton, Header, Screen, Skeleton, Text, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/ui/useBack';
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
  const haptic = useHaptic();
  const { width } = useWindowDimensions();
  const { run } = useRun();
  const name = nameOf(usePerson(letter.other_id));
  const what = letter.kind === 'note' ? 'Note' : 'Question';
  // Decided once: marking it as opened must not cut the animation short.
  const [sealedAtFirst] = useState(isSealed(letter));
  const [visible, setVisible] = useState(!sealedAtFirst);
  const [touched, setTouched] = useState(false);

  // An answer to one's own question counts as seen here. Only this account knows.
  const newAnswer = letter.mine && letter.answer !== null && letter.opened_at === null;
  useEffect(() => {
    if (newAnswer) actions.setLetterState(letter.id, { opened: true }).catch(() => undefined);
  }, [newAnswer, letter.id]);

  const set = (patch: Parameters<typeof actions.setLetterState>[1]) => void run(() => actions.setLetterState(letter.id, patch));
  const content = letter.mine ? <Sent letter={letter} name={name} /> : <Received letter={letter} name={name} />;
  return (
    <Screen
      header={
        <Header
          title={letter.mine ? `For ${name}` : `From ${name}`} subtitle={letterDate(letter.sent_at)} onBack={back}
          actions={
            <>
              {visible ? <FavoriteButton value={letter.favorite} onHaptic={haptic} onChange={(favorite) => set({ favorite })} /> : null}
              <LetterMenu letter={letter} name={name} />
            </>
          }
        />
      }
    >
      {sealedAtFirst ? (
        <>
          <EnvelopeOpening
            stationery={letter.stationery} envelope={letter.envelope} seal={letter.seal} width={Math.min(300, width - 48)}
            label={`${what} from ${name}. Sealed.`} hint="Opens it" onHaptic={haptic} 
            onOpen={() => {
              setTouched(true);
              set({ opened: true });
            }}
            onOpened={() => setVisible(true)}
          >
            {content}
          </EnvelopeOpening>
          {touched ? null : <Text tone="muted" align="center" style={styles.hint}>Tap to open, whenever you like.</Text>}
        </>
      ) : content}
    </Screen>
  );
}

/** One's own letter: the words, and an answer if there is one. Nothing else is known, so nothing else is said. */
function Sent({ letter, name }: { letter: LocalLetter; name: string }) {
  const me = useAccount()?.profile.display_name ?? '';
  const { answer } = letter;
  return (
    <View style={styles.letters}>
      <LetterText
        kind={letter.kind} body={letter.body} stationery={letter.stationery} caption={letter.kind === 'question' ? 'You asked' : `Dear ${name}`}
        signature={me}
      />
      {answer ? (
        <LetterText kind="answer" body={answer.body} stationery={answer.stationery} caption={`${name} answered`} signature={name} />
      ) : null}
    </View>
  );
}

function Received({ letter, name }: { letter: LocalLetter; name: string }) {
  const router = useRouter();
  const toast = useToast();
  const { run } = useRun();
  const person = usePerson(letter.other_id);
  const me = useAccount()?.profile.display_name ?? '';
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
      <LetterText
        kind={letter.kind} body={letter.body} stationery={letter.stationery} caption={letter.kind === 'question' ? `${name} asks` : `Dear ${me}`}
        signature={name}
      />
      {answer ? <LetterText kind="answer" body={answer.body} stationery={answer.stationery} caption="You answered" signature={me} /> : null}
      {answerStatus ? (
        <Banner
          tone={answerStatus === 'attention' ? 'warning' : 'info'} icon={answerStatus === 'attention' ? 'warning' : 'send'}
          message={answerStatus === 'attention' ? 'Your answer couldn’t be sent yet. Your words are safe.' : 'Your answer isn’t sent yet. It goes out by itself.'}
          action={{ label: 'Have a look', onPress: () => router.push(routes.sent) }}
        />
      ) : null}
      {open ? (
        <View style={styles.actions}>
          <Text variant="subheading" align="center">Take all the time you need.</Text>
          {person?.active ? (
            <Button label={started ?'Continue my answer' : 'Answer'} icon="write" onPress={() => router.push(routes.answer(letter.id))} />
          ) : (
            <Text tone="muted" align="center">You’re not connected right now, so an answer can’t be sent.</Text>
          )}
          <Button variant="secondary" icon={later ? 'check' : 'clock'} label={later ? 'Kept for later' : 'Keep for later'}
            accessibilityHint={later ? 'Takes it out of the kept questions' : 'Finds it again under Questions'} onPress={() => void keep()}
          />
        </View>
      ) : person?.active ? (
        <Button variant="quiet" label="Write a note of your own" onPress={() => router.push(routes.write({ to: letter.other_id }))} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  letters: { gap: 18 },
  actions: { gap: 10, paddingTop: 6 },
  hint: { paddingTop: 4 },
});
