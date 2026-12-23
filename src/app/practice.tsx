import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { errorCode, practiceAnswer, practiceLetter, useAccount } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import { LIMITS, type LetterKind } from '@/domain/limits';
import { cleanText, letterLimit } from '@/domain/text';
import type { Letter, LetterStyle } from '@/domain/types';
import { LetterText } from '@/features/letters/LetterText';
import { Problem, Section } from '@/features/settings/parts';
import { resolveStyle, unlockedStamps } from '@/features/write/compose';
import { EnvelopeChoices } from '@/features/write/EnvelopeChoices';
import {
  Banner, Button, CharacterCount, EnvelopeOpening, EnvelopeSealing, Header, LetterInput, LetterPaper, Screen, SegmentedControl,
  StationeryPicker, Text,
} from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';
import { useBack } from '@/ui/useBack';
import { useHardwareBack } from '@/ui/useHardwareBack';
import { useHaptic } from '@/ui/useRun';

type Step = 'write' | 'envelope' | 'sealing' | 'receive';

/** Writing and opening a letter without sending anything: it lives and ends on this screen. */
export default function Practice() {
  const router = useRouter();
  const back = useBack();
  const theme = useTheme();
  const haptic = useHaptic();
  const { width } = useWindowDimensions();
  const account = useAccount();
  const [step, setStep] = useState<Step>('write');
  const [kind, setKind] = useState<LetterKind>('note');
  const [body, setBody] = useState('');
  const [picked, setPicked] = useState<Partial<LetterStyle>>({});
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
  const style = resolveStyle(picked, account, null);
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
    setBody('');
    setAnswer('');
    setOpened(false);
    setLetter(undefined);
  };
  const reminder = <Banner icon="sparkle" message="Practice. Nothing here is sent or saved." />;

  if (step === 'sealing') {
    return (
      <Screen centered>
        {reminder}
        <EnvelopeSealing {...style} name="Practice" width={Math.min(280, width - 60)} onHaptic={haptic} onDone={() => setStep('receive')} />
      </Screen>
    );
  }

  if (step === 'receive' && letter) {
    return (
      <Screen
        header={<Header title="How it feels to open one" onClose={back} />}
        footer={opened ? <><Button label={account.connections.some((c) => c.active) ? 'Write a real one' : 'Add someone'} onPress={() => router.replace(account.connections.some((c) => c.active) ? routes.write({ kind }) : routes.addPerson)} /><Button variant="quiet" label="Practice again" onPress={again} /></> : undefined}
      >
        {reminder}
        <EnvelopeOpening
          {...style} width={Math.min(300, width - 48)} label="Practice letter from you. Sealed." hint="Opens it" onHaptic={haptic}
          onOpened={() => setOpened(true)}
        >
          <LetterText
            kind={letter.kind} body={letter.body} stationery={letter.stationery} signature={me}
            caption={letter.kind === 'question' ? `${me} asks` : 'Dear you'}
          />
        </EnvelopeOpening>
        {opened ? null : <Text tone="muted" align="center">Tap to open, whenever you like.</Text>}
        {opened && letter.answer ? (
          <LetterText kind="answer" body={letter.answer.body} stationery={letter.answer.stationery} caption="You answered" signature={me} />
        ) : null}
        {opened && letter.kind === 'question' && !letter.answer ? (
          <>
            <Text variant="subheading" align="center">Take all the time you need.</Text>
            <LetterPaper stationery={style.stationery} minHeight={140}>
              <LetterInput stationery={style.stationery} label="Practice answer" placeholder="Try an answer, or don’t." value={answer} onChangeText={setAnswer} />
              <CharacterCount value={answer} limit={LIMITS.answer} color={theme.stationery(style.stationery).inkMuted} />
            </LetterPaper>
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
        header={<Header title="Practice envelope" onBack={() => setStep('write')} />}
        footer={<Button label="Seal it" onPress={() => setStep('sealing')} />}
      >
        {reminder}
        <EnvelopeChoices style={style} name="Practice" stamps={unlockedStamps(account)} onChange={(patch) => setPicked({ ...picked, ...patch })} />
      </Screen>
    );
  }

  return (
    <Screen
      header={<Header title="Practice" onClose={back} />}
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
      <SegmentedControl
        label="Note or question" value={kind} onChange={setKind}
        options={[{ value: 'note', label: 'Note', icon: 'note' }, { value: 'question', label: 'Question', icon: 'questions' }]}
      />
      <LetterPaper stationery={style.stationery} minHeight={220}>
        <LetterInput
          stationery={style.stationery} label={kind === 'note' ? 'Practice note' : 'Practice question'} variant={kind === 'note' ? 'letter' : 'question'}
          placeholder="Write a few words to yourself…" value={body}
          onChangeText={(text) => {
            setProblem(undefined);
            setBody(text);
          }}
        />
        <CharacterCount value={body} limit={letterLimit(kind)} color={theme.stationery(style.stationery).inkMuted} />
      </LetterPaper>
      <Section title="Paper">
        <StationeryPicker value={style.stationery} onChange={(stationery) => setPicked({ ...picked, stationery })} />
      </Section>
    </Screen>
  );
}
