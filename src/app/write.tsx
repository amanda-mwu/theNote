import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions, useAccount, useArchive, useDraft, useDrafts, type SendResult } from '@/data';
import { ERROR_TEXT } from '@/domain/errors';
import type { LetterKind } from '@/domain/limits';
import { PROMPTS } from '@/domain/prompts';
import { checkText, cleanText, letterLimit } from '@/domain/text';
import type { Account } from '@/domain/types';
import { letterOpening, mayHaveArrived } from '@/features/letters/format';
import { nameOf } from '@/features/letters/people';
import { LetterText } from '@/features/letters/LetterText';
import { Problem, Section } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { SafetyPoints } from '@/features/start/SafetyPoints';
import { newDraftId, addPrompt, resolveStyle, unlockedStamps, useCompose, type LetterDraft } from '@/features/write/compose';
import { EnvelopeChoices } from '@/features/write/EnvelopeChoices';
import { Sending } from '@/features/write/Sending';
import { IdeaSheet, RecipientSheet } from '@/features/write/sheets';
import { KindSwitch, WritingPaper } from '@/features/write/WritingPaper';
import {
  Avatar, Banner, Button, Card, Chip, ConfirmDialog, FadeIn, Header, ListRow, Screen, Sheet, Skeleton, StationeryPicker, useToast,
} from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';
import { useBack } from '@/features/start/useBack';
import { useHardwareBack } from '@/ui/useHardwareBack';

type Params = { to?: string; kind?: string; prompt?: string; draft?: string };

export default function Write() {
  const params = useLocalSearchParams<Params>();
  const account = useAccount();
  if (!account) return null;
  if (params.draft) return <SavedDraft key={params.draft} id={params.draft} account={account} />;
  const prompt = PROMPTS.find((p) => p.id === params.prompt)?.text;
  const kind: LetterKind = params.kind === 'question' || prompt ? 'question' : 'note';
  const person = account.connections.find((c) => c.user_id === params.to && c.active);
  return (
    <Compose
      key={`${params.to}|${params.kind}|${params.prompt}`} account={account} fresh
      initial={{ kind, connectionId: person?.id ?? null, body: prompt ?? '', style: {} }}
    />
  );
}

function SavedDraft({ id, account }: { id: string; account: Account }) {
  const { saved } = useDraft(id);
  // Taken once: from here on the screen holds the text and the draft follows it.
  const [first, setFirst] = useState<LetterDraft | null>();
  if (first === undefined && saved !== undefined) {
    setFirst(saved && saved.kind !== 'answer' ? { kind: saved.kind, connectionId: saved.connectionId, body: saved.body, style: saved.style } : null);
  }
  if (first === undefined) return <Screen header={<Header title="Write" />}><Skeleton height={220} radius={6} /></Screen>;
  if (first === null) return <Compose account={account} fresh initial={{ kind: 'note', connectionId: null, body: '', style: {} }} />;
  return <Compose account={account} draftId={id} initial={first} />;
}

interface ComposeProps { account: Account; initial: LetterDraft; draftId?: string; fresh?: boolean }

function Compose({ account, initial, draftId, fresh = false }: ComposeProps) {
  const router = useRouter();
  const back = useBack();
  const toast = useToast();
  const [firstId] = useState(() => draftId ?? newDraftId(initial.kind));
  const { id, draft, person, change, setKind, keep } = useCompose(firstId, initial);
  const { motion } = useTheme();
  const { kind, body } = draft;
  const style = resolveStyle(draft.style, account, person);
  const limit = letterLimit(kind);

  const [step, setStep] = useState<'write' | 'envelope' | 'sending'>('write');
  const [sheet, setSheet] = useState<'person' | 'ideas' | 'preview' | 'confirm' | null>(null);
  const [result, setResult] = useState<SendResult>();
  const [missing, setMissing] = useState<string>();
  const { run, busy, error, clear } = useTask();

  const minor = account.profile.age_band !== 'adult';
  const firstLetter = useArchive('', { direction: 'sent' }).items?.length === 0;
  const paused = account.guardian?.sharing_enabled === false;
  const name = person ? nameOf(person) : '';
  const earlier = useDrafts()?.find((d) => d.kind === kind && d.id !== id && (!person || d.connectionId === person.id));

  const leave = () => {
    if (body.trim() !== '') toast.show({ message: 'Saved in your drafts.' });
    back();
  };
  useHardwareBack(() => {
    if (step === 'envelope') setStep('write');
    else if (step === 'write') leave();
    else if (result) back();
    return true;
  });

  const write = (text: string) => {
    setMissing(undefined);
    clear();
    change({ body: text });
  };
  const toEnvelope = () => {
    const problem = checkText(body, limit);
    if (problem) return setMissing(ERROR_TEXT[problem]);
    if (!person) return setSheet('person');
    if (!person.active) return setMissing(ERROR_TEXT.not_connected);
    setMissing(undefined);
    setStep('envelope');
  };

  const send = () => {
    if (!person) return;
    setSheet(null);
    void run(
      async () => {
        setStep('sending');
        setResult(await actions.sendLetter({ kind, connectionId: person.id, body, style, draftId: id }));
      },
      () => {
        // It never left this screen: everything is still here and saved again.
        keep();
        setStep('envelope');
      },
    );
  };

  const takeBack = () =>
    run(async () => {
      if (!result || result.status === 'sent') return;
      const taken = await actions.cancelOutboxItem(result.itemId);
      if (taken.status === 'draft') {
        if (taken.maybeArrived) toast.show({ message: mayHaveArrived(name) });
        router.replace(routes.write({ draft: taken.draftId }));
      } else {
        toast.show({ message: 'It had already been sent.' });
        router.replace(routes.sent);
      }
    }, (code) => {
      toast.show({ message: ERROR_TEXT[code], tone: 'error' });
      return true;
    });

  // Stays in its place while the envelope behind it makes way for the sending page: see usePresence.
  const confirm = (
    <ConfirmDialog
      visible={sheet === 'confirm'} title={`Send this ${kind} to ${name}?`} confirmLabel={`Send to ${name}`} cancelLabel="Not yet"
      message="Once it’s sent, it can’t be edited or unsent." onConfirm={send} onCancel={() => setSheet(null)}
    >
      {minor && firstLetter ? <SafetyPoints /> : null}
    </ConfirmDialog>
  );

  if (step === 'sending') {
    return (
      <>
        <Sending
          style={style} name={name} result={result} changing={busy} onDone={back} onChange={() => void takeBack()}
          onAnother={() => router.replace(routes.write({ draft: newDraftId('note') }))}
          onSeeWaiting={() => router.replace(routes.sent)}
        />
        {confirm}
      </>
    );
  }

  if (step === 'envelope') {
    return (
      <>
        <FadeIn key="envelope" duration={motion.quick} style={styles.step}>
          <Screen
            header={<Header title={`For ${name}`} onBack={() => setStep('write')} />}
            footer={
              <>
                <Problem message={paused ? ERROR_TEXT.sharing_paused : error} />
                <Button label="Seal and send" icon="send" loading={busy} disabled={paused} onPress={() => setSheet('confirm')} />
              </>
            }
          >
            <EnvelopeChoices style={style} name={name} stamps={unlockedStamps(account)} onChange={(patch) => change({ style: { ...draft.style, ...patch } })} />
            <Button variant="secondary" icon="envelopeOpen" label="Read it once more" onPress={() => setSheet('preview')} />
            <Sheet visible={sheet === 'preview'} onClose={() => setSheet(null)} title={`What ${name} will see`}>
              <LetterText
                kind={kind} body={cleanText(body)} stationery={style.stationery} signature={account.profile.display_name}
                caption={letterOpening(kind, account.profile.display_name, person?.display_name ?? name)}
              />
            </Sheet>
          </Screen>
        </FadeIn>
        {confirm}
      </>
    );
  }

  return (
    <Screen
      key="write" header={<Header title="Write" onClose={leave} />}
      footer={
        <>
          <Problem message={missing} />
          <Button label="Choose an envelope" icon="envelope" onPress={toEnvelope} />
        </>
      }
    >
      {paused ? <Banner tone="info" icon="family" message={ERROR_TEXT.sharing_paused} /> : null}
      <Card padded={false}>
        <ListRow
          title={person ? `For ${name}` : 'Who is it for?'} value={person ? 'Change' : 'Choose'}
          subtitle={person && !person.active ? 'Not connected right now' : undefined} icon="personAdd"
          leading={person ? <Avatar id={person.avatar} color={person.color} size={40} /> : undefined} onPress={() => setSheet('person')}
        />
      </Card>
      <KindSwitch value={kind} onChange={setKind} />
      {fresh && earlier && body.trim() === '' ? (
        <Banner
          icon="edit" message={person ? `You started a ${kind} for ${name} before.` : `You started a ${kind} before.`}
          action={{ label: 'Continue that one', onPress: () => router.replace(routes.write({ draft: earlier.id })) }}
        />
      ) : null}
      <View style={styles.idea}><Chip label="Need an idea?" icon="sparkle" onPress={() => setSheet('ideas')} /></View>
      <WritingPaper
        stationery={style.stationery} minHeight={240} limit={limit} label={kind === 'note' ? 'Your note' : 'Your question'}
        variant={kind === 'note' ? 'letter' : 'question'} value={body} onChangeText={write}
        placeholder={kind === 'note' ? 'Something small is enough…' : 'What would you love to know?'}
      />
      <Section title="Paper">
        <StationeryPicker value={style.stationery} onChange={(stationery) => change({ style: { ...draft.style, stationery } })} />
      </Section>
      <RecipientSheet
        visible={sheet === 'person'} selected={draft.connectionId} onClose={() => setSheet(null)}
        onSelect={(chosen) => {
          change({ connectionId: chosen.id });
          setMissing(undefined);
          setSheet(null);
        }}
        onAddSomeone={() => {
          setSheet(null);
          router.push(routes.addPerson);
        }}
      />
      <IdeaSheet
        kind={kind} visible={sheet === 'ideas'} onClose={() => setSheet(null)}
        onSelect={(idea) => {
          const kept = body.trim() !== '';
          write(addPrompt(body, idea));
          setSheet(null);
          if (kept) toast.show({ message: 'Added below what you wrote.' });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ step: { flex: 1 }, idea: { flexDirection: 'row' } });
