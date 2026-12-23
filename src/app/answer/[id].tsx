import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { actions, draftSlot, useAccount, useDraft, useLetter, useOutbox, usePerson, type LocalLetter } from '@/data';
import type { StationeryId } from '@/domain/catalog';
import { ERROR_TEXT, type ErrorCode } from '@/domain/errors';
import { LIMITS } from '@/domain/limits';
import { checkText } from '@/domain/text';
import { LetterText } from '@/features/letters/LetterText';
import { nameOf } from '@/features/letters/people';
import { Problem, Section } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import {
  Button, CharacterCount, ConfirmDialog, Header, LetterInput, LetterPaper, Screen, Skeleton, StationeryPicker, useToast,
} from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';
import { useBack } from '@/ui/useBack';
import { useHardwareBack } from '@/ui/useHardwareBack';
import { useHaptic } from '@/ui/useRun';

export default function Answer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const letter = useLetter(id);
  const { saved } = useDraft(draftSlot('answer', id));
  const waiting = useOutbox();
  const back = useBack();
  const [ready, setReady] = useState(false);
  const loaded = letter !== undefined && saved !== undefined && waiting !== undefined;
  // Checked once on entering: while the answer is being sent this screen has to stay.
  const possible = letter?.kind === 'question' && !letter.mine && !letter.answer && !letter.answerStatus;
  if (loaded && possible && !ready) setReady(true);
  if (loaded && !possible && !ready) return <Redirect href={routes.letter(id)} />;
  if (!ready || !letter) return <Screen header={<Header onBack={back} />}><Skeleton height={220} radius={6} /></Screen>;
  return <WriteAnswer letter={letter} initial={{ body: saved?.body ?? '', stationery: saved?.style.stationery }} />;
}

interface WriteAnswerProps { letter: LocalLetter; initial: { body: string; stationery: StationeryId | undefined } }

function WriteAnswer({ letter, initial }: WriteAnswerProps) {
  const back = useBack();
  const toast = useToast();
  const haptic = useHaptic();
  const theme = useTheme();
  const slot = draftSlot('answer', letter.id);
  const { save } = useDraft(slot);
  const name = nameOf(usePerson(letter.other_id));
  const favorite = useAccount()?.preferences.stationery ?? 'meadow';
  const [body, setBody] = useState(initial.body);
  const [picked, setPicked] = useState(initial.stationery);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<ErrorCode>();
  const { run, busy, error, clear } = useTask();
  const stationery = picked ?? favorite;

  const store = (text: string, paper: StationeryId | undefined) =>
    save({ kind: 'answer', connectionId: null, letterId: letter.id, body: text, style: paper ? { stationery: paper } : {} });
  const leave = () => {
    if (busy) return;
    if (body.trim() !== '') toast.show({ message: 'Saved. You can continue whenever you like.' });
    back();
  };
  useHardwareBack(() => {
    leave();
    return true;
  });

  const review = () => {
    const found = checkText(body, LIMITS.answer);
    if (found) setProblem(found);
    else setConfirming(true);
  };
  const send = () => {
    setConfirming(false);
    void run(
      async () => {
        const result = await actions.sendAnswer({ letterId: letter.id, body, stationery, draftId: slot });
        if (result.status === 'attention') {
          // Refused: take it back as a draft at once, so it can be changed right here.
          await actions.cancelOutboxItem(slot).catch(() => undefined);
          setProblem(result.error);
          return;
        }
        if (result.status === 'sent') haptic('success');
        toast.show(
          result.status === 'sent'
            ? { message: `Tucked away for ${name}.`, tone: 'success' }
            : { message: 'Saved, not sent yet. It goes out by itself when we can reach our server.' },
        );
        back();
      },
      () => store(body, picked), // it never left this screen
    );
  };

  return (
    <Screen
      header={<Header title={`For ${name}`} onClose={leave} />}
      footer={
        <>
          <Problem message={problem ? ERROR_TEXT[problem] : error} />
          <Button label="Send my answer" icon="send" loading={busy} onPress={review} />
        </>
      }
    >
      <LetterText kind="question" body={letter.body} stationery={letter.stationery} caption={`${name} asks`} />
      <LetterPaper stationery={stationery} minHeight={200}>
        <LetterInput
          stationery={stationery} label="Your answer" placeholder="Take all the time you need…" value={body} editable={!busy}
          onChangeText={(text) => {
            setProblem(undefined);
            clear();
            setBody(text);
            store(text, picked);
          }}
        />
        <CharacterCount value={body} limit={LIMITS.answer} color={theme.stationery(stationery).inkMuted} />
      </LetterPaper>
      <Section title="Paper">
        <StationeryPicker
          value={stationery}
          onChange={(paper) => {
            setPicked(paper);
            store(body, paper);
          }}
        />
      </Section>
      <ConfirmDialog
        visible={confirming} title={`Send your answer to ${name}?`} confirmLabel={`Send to ${name}`} cancelLabel="Not yet"
        message="A question has one answer, so it can’t be changed afterwards." onConfirm={send} onCancel={() => setConfirming(false)}
      />
    </Screen>
  );
}
