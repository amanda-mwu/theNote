import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { errorCode, practiceAnswer, practiceLetter, useAccount } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { LIMITS, type LetterKind } from '@/domain/limits';
import { cleanText, letterLimit } from '@/domain/text';
import { stampFor } from '@/domain/stamps';
import type { ChosenStyle, Letter } from '@/domain/types';
import { letterOpening } from '@/features/letters/format';
import { LetterText } from '@/features/letters/LetterText';
import { Problem, Section } from '@/features/settings/parts';
import { newDraftId, resolveStyle } from '@/features/write/compose';
import { EnvelopeChoices } from '@/features/write/EnvelopeChoices';
import { KindSwitch, WritingPaper } from '@/features/write/WritingPaper';
import { Banner, Button, EnvelopeOpening, EnvelopeSealing, Header, Screen, StationeryPicker, Text } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';
import { useHardwareBack } from '@/ui/useHardwareBack';
import { useHaptic } from '@/ui/useRun';

type Step = 'first' | 'write' | 'envelope' | 'sealing' | 'receive';

/** The first letter anyone can open. It comes from us and says so. */
const FIRST: Omit<ChosenStyle, 'stationery'> = { envelope: 'airmail', seal: 'flower' };
const FIRST_WORDS =
  'This is how a note arrives. Nobody knows when you open it, and nobody is waiting. Keep it, answer it, or simply enjoy it.';

/** Opening and writing a letter without sending anything: it lives and ends on this screen. `start=receive` opens one first. */
export default function Practice() {
  const router = useRouter();
  const back = useBack();
  const haptic = useHaptic();
  const { width } = useWindowDimensions();
  const account = useAccount();
  const { start } = useLocalSearchParams<{ start?: string }>();
  const [step, setStep] = useState<Step>(start === 'receive' ? 'first' : 'write');
  const [kind, setKind] = useState<LetterKind>('note');
  const [body, setBody] = useState('');
  const [id, setId] = useState(() => newDraftId('note'));
  const [picked, setPicked] = useState<Partial<ChosenStyle>>({});
  const [letter, setLetter] = useState<Letter>();
  const [opened, setOpened] = useState(false);
  const [answer, setAnswer] = useState('');
  const [problem, setProblem] = useState<string>();

  const previous = () => {
    if (step === 'envelope') setStep('write');
    else back();
  };
  useHardwareBack(() => {
    previous();
    return true;
  });
  if (!account) return null;
  const me = account.profile.display_name;
  const style = resolveStyle(picked, account.preferences, null, id);
  const attempt = (task: () => void) => {
    try {
      setProblem(undefined);
      task();
    } catch (error) {
      setProblem(ERROR_TEXT[errorCode(error)]);
    }
  };
  const again = () => {
    setStep('write');
    setId(newDraftId('note'));
    setBody('');
    setAnswer('');
    setOpened(false);
    setLetter(undefined);
  };
  const reminder = <Banner icon="sparkle" message="Just for you. Nothing here is sent or saved." />;

  if (step === 'sealing') {
    return (
      <Screen centered>
        {reminder}
        <EnvelopeSealing {...style} name="Practice" width={Math.min(280, width - 60)} onHaptic={haptic} onDone={() => setStep('receive')} />
      </Screen>
    );
  }

  const connected = account.connections.some((c) => c.active);
  const real = (
    <Button label={connected ? 'Write a real one' : 'Add someone'} onPress={() => router.replace(connected ? routes.write({ kind }) : routes.addPerson)} />
  );

  if (step === 'first') {
    const { stationery } = account.preferences;
    return (
      <Screen
        key="first" header={<Header title="A first letter" onClose={back} />}
        footer={opened ? <>{real}<Button variant="quiet" label="Write a practice letter" onPress={again} /></> : undefined}
      >
        {reminder}
        <EnvelopeOpening
          {...FIRST} stationery={stationery} stamp={stampFor('first', stationery)} name={me} width={Math.min(300, width - 48)} label="Note from The Note. Sealed." hint="Opens it"
          prompt="Tap to open, whenever you like." onHaptic={haptic} onOpened={() => setOpened(true)}
        >
          <LetterText kind="note" body={FIRST_WORDS} stationery={stationery} caption={letterOpening('note', 'The Note', me)} signature="The Note" />
        </EnvelopeOpening>
      </Screen>
    );
  }

  if (step === 'receive' && letter) {
    return (
      <Screen
        key="receive" header={<Header title="How it feels to open one" onClose={back} />}
        footer={opened ? <>{real}<Button variant="quiet" label="Practice again" onPress={again} /></> : undefined}
      >
        {reminder}
        <EnvelopeOpening
          {...style} name={me} width={Math.min(300, width - 48)} label="Practice letter from you. Sealed." hint="Opens it" prompt="Tap to open, whenever you like." onHaptic={haptic}
          onOpened={() => setOpened(true)}
        >
          <LetterText
            kind={letter.kind} body={letter.body} stationery={letter.stationery} signature={me}
            caption={letterOpening(letter.kind, me, 'you')}
          />
        </EnvelopeOpening>
        {opened && letter.answer ? (
          <LetterText kind="answer" body={letter.answer.body} stationery={letter.answer.stationery} caption="You answered" signature={me} />
        ) : null}
        {opened && letter.kind === 'question' && !letter.answer ? (
          <>
            <Text variant="subheading" align="center">Take all the time you need.</Text>
            <WritingPaper
              stationery={style.stationery} minHeight={140} limit={LIMITS.answer} label="Practice answer" placeholder="Try an answer, or don’t."
              value={answer} onChangeText={setAnswer}
            />
            <Problem message={problem} />
            <Button variant="secondary" label="Add the answer" onPress={() => attempt(() => setLetter(practiceAnswer(letter, answer)))} />
          </>
        ) : null}
      </Screen>
    );
  }

  if (step === 'envelope') {
    return (
      <Screen
        key="envelope" header={<Header title="Practice envelope" onBack={() => setStep('write')} />}
        footer={<Button label="Seal it" onPress={() => setStep('sealing')} />}
      >
        {reminder}
        <EnvelopeChoices style={style} name="Practice" onChange={(patch) => setPicked({ ...picked, ...patch })} />
      </Screen>
    );
  }

  return (
    <Screen
      key="write" header={<Header title="Practice" onClose={back} />}
      footer={
        <>
          <Problem message={problem} />
          <Button
            label="Choose an envelope" icon="envelope"
            onPress={() => attempt(() => {
              setLetter(practiceLetter(kind, cleanText(body), style));
              setStep('envelope');
            })}
          />
        </>
      }
    >
      {reminder}
      <KindSwitch value={kind} onChange={setKind} />
      <WritingPaper
        stationery={style.stationery} minHeight={220} limit={letterLimit(kind)} label={kind === 'note' ? 'Practice note' : 'Practice question'}
        variant={kind === 'note' ? 'letter' : 'question'} placeholder="Write a few words to yourself…" value={body}
        onChangeText={(text) => {
          setProblem(undefined);
          setBody(text);
        }}
      />
      <Section title="Paper">
        <StationeryPicker value={style.stationery} onChange={(stationery) => setPicked({ ...picked, stationery })} />
      </Section>
    </Screen>
  );
}
