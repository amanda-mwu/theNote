import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions, personName, useAccount, useLetter } from '@/data';
import { REPORT_REASONS, type ReportReason } from '@/domain/catalog';
import { ERROR_TEXT } from '@/domain/errors';
import { LIMITS } from '@/domain/limits';
import { checkText, cleanText } from '@/domain/text';
import { UrgentHelp } from '@/features/help/UrgentHelp';
import { isBlocked } from '@/features/people/labels';
import { Page, Points, Problem, Rows, Section, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Banner, Button, Chip, EmptyState, SwitchRow, Text, TextArea, useAnnounce } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';

const TITLE = 'Report';
const THANKS = 'Thank you for telling us';

/** `?person=USER_ID`, `?person=USER_ID&letter=LETTER_ID` or `?request=REQUEST_ID`. */
export default function ReportScreen() {
  const params = useLocalSearchParams<{ person?: string; letter?: string; request?: string }>();
  const router = useRouter();
  const back = useBack();
  const account = useAccount();
  const letter = useLetter(params.letter ?? '');
  const { run, busy, error } = useTask();
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(false);
  const [step, setStep] = useState<'write' | 'blocking' | 'done'>('write');
  // The request disappears from the account once it is blocked, so the name is kept.
  const [sentName, setSentName] = useState<string>();

  useAnnounce(step === 'done' ? THANKS : undefined);

  if (!account) return <WaitingPage title={TITLE} />;
  const target = params.request ?? params.person ?? letter?.other_id;
  const connection = account.connections.find((c) => c.user_id === target);
  const other = connection ?? account.requests_in.find((r) => r.id === target) ?? account.blocked.find((b) => b.user_id === target);
  const name = sentName ?? (connection ? personName(connection) : (other?.display_name ?? 'this person'));

  if (!target) {
    return (
      <Page title={TITLE}>
        <EmptyState
          illustration="yourPeople" title="Choose who this is about"
          message="Open the letter or the person’s page and choose Report there."
          action={{ label: 'See your people', onPress: () => router.replace(routes.people) }}
        />
      </Page>
    );
  }

  if (step === 'done') {
    return (
      <Page title={TITLE} footer={<Button label="Done" onPress={back} />}>
        <View accessibilityLiveRegion="polite" style={styles.group}>
          <Text variant="title">{THANKS}</Text>
          <Points
            items={[
              { icon: 'clock', text: 'Our safety team looks at the most serious reports first.' },
              { icon: 'shield', text: `We may warn ${name}, remove a letter or suspend the account. If no rule was broken, we may do nothing.` },
              { icon: 'lock', text: `We don’t tell ${name} who reported them.` },
            ]}
          />
        </View>
        <UrgentHelp kind={urgentKind(reason)} />
        <Button label="See your reports" variant="quiet" onPress={() => router.replace(routes.settingsPage('reports'))} />
      </Page>
    );
  }

  const checked = checkText(details, LIMITS.reportDetails);
  const problem = checked === 'empty_text' ? null : checked; // these words are optional
  const alreadyBlocked = isBlocked(account, target);
  const send = () =>
    run(async () => {
      if (step === 'write') {
        if (!reason) return;
        setSentName(name);
        await actions.report({ userId: target, letterId: params.letter ?? null, reason, details: checked === 'empty_text' ? '' : cleanText(details) });
      }
      if (block && !alreadyBlocked) {
        setStep('blocking'); // the report itself is in; only the block is repeated after a failure
        await actions.blockUser(target);
      }
      setStep('done');
    });

  if (step === 'blocking') {
    return (
      <Page title={TITLE}>
        <Banner tone="success" message="Your report was sent." />
        <Text>{error ? `${name} isn’t blocked yet.` : `Blocking ${name}…`}</Text>
        <Problem message={error} />
        <Button label={`Block ${name}`} variant="danger" loading={busy} onPress={send} />
        <Button label="Leave it" variant="quiet" disabled={busy} onPress={() => setStep('done')} />
      </Page>
    );
  }

  return (
    <Page
      title={TITLE}
      footer={
        <>
          <Problem message={error} />
          <Button label="Send report" icon="flag" loading={busy} disabled={!reason || problem !== null} onPress={send} />
        </>
      }
    >
      <View style={styles.group}>
        <Text variant="title">{params.letter ? 'Report this letter' : `Report ${name}`}</Text>
        <Text tone="muted">
          {params.letter
            ? 'We’ll get a copy of this letter, and its answer if there is one. No other letters are included.'
            : 'We won’t get any of your letters. To include one, open it and choose Report there.'}
          {` ${name} isn’t told.`}
        </Text>
      </View>
      <UrgentHelp kind={urgentKind(reason)} />
      <Section title="What’s wrong?">
        <View accessibilityRole="radiogroup" accessibilityLabel="Reason" style={styles.reasons}>
          {REPORT_REASONS.map((r) => (
            <Chip key={r.id} role="radio" label={r.name} selected={reason === r.id} onPress={() => setReason(r.id)} />
          ))}
        </View>
      </Section>
      <TextArea
        label="Anything we should know? (optional)"
        helper="What happened, in your own words. Please don’t include passwords or codes."
        error={problem === 'too_long' ? `Please keep it to ${LIMITS.reportDetails} characters.` : problem ? ERROR_TEXT[problem] : undefined}
        value={details} onChangeText={setDetails} limit={LIMITS.reportDetails}
      />
      {alreadyBlocked ? null : (
        <Rows>
          <SwitchRow
            title={`Block ${name} too`} icon="block" value={block} onValueChange={setBlock}
            subtitle="They can’t write to you anymore. We don’t tell them. Letters you have stay until you delete them."
          />
        </Rows>
      )}
    </Page>
  );
}

const urgentKind = (reason: ReportReason | undefined) =>
  reason === 'self_harm' || reason === 'child_safety' ? reason : 'general';

const styles = StyleSheet.create({
  group: { gap: 10 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
