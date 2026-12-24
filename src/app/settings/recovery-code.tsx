import { useEffect, useState } from 'react';

import { actions, errorCode } from '@/data';
import { ERROR_TEXT, type ErrorCode } from '@/domain/errors';
import { RECOVERY_WAIT_DAYS } from '@/domain/limits';
import { formatDay, inAWeek } from '@/features/recovery/code';
import { useMayHaveRecovery, type RecoveryStatus } from '@/features/recovery/RecoveryRow';
import { ShownOnce } from '@/features/recovery/ShownOnce';
import { FreshCode } from '@/features/settings/FreshCode';
import { Page, Points, Problem, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Banner, Button, ConfirmDialog, ErrorState, Text, useToast } from '@/ui/components';

const TITLE = 'Recovery code';

/** The code lives only in the memory of this page. */
export default function RecoveryCodeScreen() {
  const allowed = useMayHaveRecovery();
  const [status, setStatus] = useState<RecoveryStatus>();
  const [failure, setFailure] = useState<ErrorCode>();
  const [attempt, setAttempt] = useState(0);
  const [made, setMade] = useState<{ code: string; works_from: string }>();

  useEffect(() => {
    if (!allowed) return;
    let current = true;
    actions.recoveryCodeStatus().then(
      (now) => current && setStatus(now),
      (problem: unknown) => current && setFailure(errorCode(problem)),
    );
    return () => {
      current = false;
    };
  }, [allowed, attempt]);

  // Before everything else: whatever happens to the account meanwhile, a code that is shown stays.
  if (made) return <ShownOnce code={made.code} worksFrom={formatDay(made.works_from)} />;
  if (!allowed) return <Page title={TITLE}><Text>{ERROR_TEXT.not_allowed}</Text></Page>;
  if (failure) {
    const retry = () => {
      setFailure(undefined);
      setAttempt((n) => n + 1);
    };
    return <Page title={TITLE}><ErrorState message={ERROR_TEXT[failure]} offline={failure === 'offline'} onRetry={retry} /></Page>;
  }
  if (!status) return <WaitingPage title={TITLE} />;
  return <Make status={status} onMade={setMade} onRemoved={() => setStatus({ working: null, waiting: null })} />;
}

interface MakeProps {
  status: RecoveryStatus;
  onMade: (made: { code: string; works_from: string }) => void;
  onRemoved: () => void;
}

function Make({ status: { working, waiting }, onMade, onRemoved }: MakeProps) {
  const toast = useToast();
  const [asking, setAsking] = useState<'replace' | 'remove'>();
  const [replacing, setReplacing] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const { run, busy, error, clear } = useTask();
  const exists = Boolean(working ?? waiting);

  const make = async () => {
    try {
      onMade(await actions.createRecoveryCode());
    } catch (problem) {
      const code = errorCode(problem);
      setUncertain(code === 'offline' || code === 'unknown');
      throw problem;
    }
  };
  const remove = () =>
    run(async () => {
      await actions.removeRecoveryCode();
      setAsking(undefined);
      setReplacing(false);
      setUncertain(false);
      onRemoved();
      toast.show({ message: 'Removed.', tone: 'success' });
    });
  const ask = (what: 'replace' | 'remove') => () => {
    clear();
    setAsking(what);
  };

  const oldOne = working
    ? ` Until then your old one still does.${waiting ? ' The one that’s still waiting is gone.' : ''}`
    : ' The one that’s still waiting is gone.';
  return (
    <Page title={TITLE}>
      <Text>If you ever lose your email address, this code gets you back into your account.</Text>
      <Points
        items={[
          { icon: 'info', text: 'You’ll see it once. We can’t show or send it again.' },
          { icon: 'warning', text: 'Whoever has this code and any mailbox can take over your account and read your letters.' },
          { icon: 'lock', text: 'Keep it on paper or in a password manager, not in the mailbox you sign in with.' },
          { icon: 'clock', text: `A new code starts to work after ${RECOVERY_WAIT_DAYS} days. If someone else made it, you have time to notice.` },
        ]}
      />
      {uncertain ? (
        <Banner tone="warning" news message="We can’t tell whether a code was made. Only one that you see here will help you, so please try again." />
      ) : null}
      {exists && !replacing ? (
        <>
          {working ? <Text tone="muted">You made a code on {formatDay(working.made_on)}. {waiting ? 'It works until the new one does.' : 'It works now.'}</Text> : null}
          {/* Without the day it was made: that is a day in London, which next to a local one can look a day off. */}
          {waiting ? <Text tone="muted">A new code is waiting. It works from {formatDay(waiting.works_from)}.</Text> : null}
          <Button label="Make a new code" onPress={ask('replace')} />
        </>
      ) : <FreshCode confirmLabel="Make my recovery code" onConfirmed={make} />}
      {exists ? <Button variant="quiet" label="Remove my recovery code" onPress={ask('remove')} /> : null}
      <ConfirmDialog
        visible={asking === 'replace'} title="Make a new code?" message={`It works from ${inAWeek()}.${oldOne}`}
        confirmLabel="Make a new code" cancelLabel="Keep the old one" onCancel={() => setAsking(undefined)}
        onConfirm={() => {
          setAsking(undefined);
          setReplacing(true);
        }}
      />
      <ConfirmDialog
        visible={asking === 'remove'} title="Remove it?" message="Without a code, nobody can help you back in if you lose your email address."
        tone="danger" confirmLabel="Remove" cancelLabel="Keep it" loading={busy} onConfirm={() => void remove()} onCancel={() => setAsking(undefined)}
      >
        <Problem message={error} />
      </ConfirmDialog>
    </Page>
  );
}
