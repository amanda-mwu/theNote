import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { actions, draftSlot, useAccount, useDraft, useLetter, useOutbox, usePerson, type LocalLetter } from '@/data';
import type { StationeryId } from '@/domain/catalog';
import { ERROR_TEXT, type ErrorCode } from '@/domain/errors';
import { LIMITS } from '@/domain/limits';
import { checkText, cleanText } from '@/domain/text';
import { ANSWER_ENVELOPE, isSealed, mayHaveArrived } from '@/features/letters/format';
import { KeptWords, type KeptReason } from '@/features/letters/KeptWords';
import { LetterText } from '@/features/letters/LetterText';
import { nameOf } from '@/features/letters/people';
import { Problem, Section } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Sending, type SendingProps } from '@/features/write/Sending';
import { WritingPaper } from '@/features/write/WritingPaper';
import { Button, ConfirmDialog, Header, Screen, Skeleton, StationeryPicker, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';
import { useHardwareBack } from '@/ui/useHardwareBack';

export default function Answer() {
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>();
  const slot = draft ?? draftSlot('answer', id);
  const letter = useLetter(id);
  const { saved } = useDraft(slot);
  const waiting = useOutbox();
  const back = useBack();
  const favorite = useAccount()?.preferences.stationery ?? 'meadow';
  // Kept from here on: the question may disappear while someone is still writing.
  const [question, setQuestion] = useState<LocalLetter>();
  const loaded = letter !== undefined && saved !== undefined && waiting !== undefined;
  // Checked once on entering: while the answer is being sent this screen has to stay.
  const sealed = letter ? isSealed(letter) : false;
  const possible = !sealed && letter?.kind === 'question' && !letter.mine && !letter.answer && !letter.answerStatus;
  if (loaded && possible && !question) setQuestion(letter);
  if (question) {
    return (
      <WriteAnswer
        letter={question} now={letter} firstSlot={slot} initial={{ body: saved?.body ?? '', stationery: saved?.style.stationery }}
      />
    );
  }
  // A link can lead here before the question was opened. Its words wait in the envelope; a draft stays where it is.
  if (loaded && sealed) return <Redirect href={routes.letter(id)} />;
  if (!loaded || possible) return <Screen header={<Header onBack={back} />}><Skeleton height={220} radius={6} /></Screen>;
  if (!saved?.body) return <Redirect href={routes.letter(id)} />;
  return (
    <KeptWords
      draftId={slot} body={saved.body} stationery={saved.style.stationery ?? favorite} personId={letter?.other_id} letterId={letter?.id}
      reason={!letter ? 'gone' : letter.answer ? 'answered' : 'waiting'}
    />
  );
}

interface WriteAnswerProps {
  /** The question as it was on entering. */
  letter: LocalLetter;
  /** The question at this moment; null once it was removed. */
  now: LocalLetter | null | undefined;
  firstSlot: string;
  initial: { body: string; stationery: StationeryId | undefined };
}

function WriteAnswer({ letter, now, firstSlot, initial }: WriteAnswerProps) {
  const back = useBack();
  const toast = useToast();
  const router = useRouter();
  const [slot, setSlot] = useState(firstSlot);
  const { save } = useDraft(slot);
  const name = nameOf(usePerson(letter.other_id));
  const favorite = useAccount()?.preferences.stationery ?? 'meadow';
  const [body, setBody] = useState(initial.body);
  const [picked, setPicked] = useState(initial.stationery);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<ErrorCode>();
  /** While the answer is on its way; without a result until the server answered. */
  const [sending, setSending] = useState<Pick<SendingProps, 'result'>>();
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
    if (sending) {
      if (sending.result) back();
      return true;
    }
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
        setSending({ result: undefined });
        const result = await actions.sendAnswer({ letterId: letter.id, body, stationery, draftId: slot });
        if (result.status === 'attention') {
          // Refused: take it back as a draft at once, so it can be changed right here.
          const taken = await actions.cancelOutboxItem(draftSlot('answer', letter.id)).catch(() => undefined);
          if (taken?.status !== 'already_sent') {
            if (taken?.status === 'draft') {
              setSlot(taken.draftId);
              if (taken.maybeArrived) toast.show({ message: mayHaveArrived(name) });
            }
            setProblem(result.error);
            setSending(undefined);
            return;
          }
        }
        // An earlier try that seemed to fail can have arrived after all.
        setSending({ result: result.status === 'attention' ? { status: 'sent', newStamp: null } : result });
      },
      () => {
        // It never left this screen.
        store(body, picked);
        setSending(undefined);
      },
    );
  };

  // Stays in its place while the page behind it changes: see usePresence.
  const confirm = (
    <ConfirmDialog
      visible={confirming} title={`Send your answer to ${name}?`} confirmLabel={`Send to ${name}`} cancelLabel="Not yet"
      message="A question has one answer, so it can’t be changed afterwards." onConfirm={send} onCancel={() => setConfirming(false)}
    />
  );

  if (sending) {
    return (
      <>
        <Sending
          style={{ ...ANSWER_ENVELOPE, stationery }} what="answer" name={name} result={sending.result} onDone={back}
          onSeeWaiting={() => router.replace(routes.sent)}
        />
        {confirm}
      </>
    );
  }

  // The own answer that just arrived is not a reason to stop.
  const elsewhere = now?.answer && now.answer.body !== cleanText(body);
  const reason: KeptReason | null = busy ? null : now === null ? 'gone' : elsewhere ? 'answered' : null;
  if (reason && body.trim() !== '') {
    return <KeptWords draftId={slot} body={body} stationery={stationery} personId={letter.other_id} letterId={now?.id} reason={reason} />;
  }
  if (reason) return <Redirect href={routes.letter(letter.id)} />;

  return (
    <>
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
        <WritingPaper
          stationery={stationery} minHeight={200} limit={LIMITS.answer} label="Your answer" placeholder="Take all the time you need…"
          value={body} editable={!busy}
          onChangeText={(text) => {
            setProblem(undefined);
            clear();
            setBody(text);
            store(text, picked);
          }}
        />
        <Section title="Paper">
          <StationeryPicker
            value={stationery}
            onChange={(paper) => {
              setPicked(paper);
              store(body, paper);
            }}
          />
        </Section>
      </Screen>
      {confirm}
    </>
  );
}
