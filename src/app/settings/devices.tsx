import { useEffect, useState } from 'react';

import { actions, errorCode } from '@/data';
import { ERROR_TEXT, type ErrorCode } from '@/domain/errors';
import type { SessionInfo } from '@/domain/types';
import { deviceName } from '@/features/settings/deviceName';
import { formatDateTime } from '@/features/settings/format';
import { Page, Problem, Rows, Section, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { Button, ConfirmDialog, ErrorState, ListRow, Text, useToast } from '@/ui/components';

const TITLE = 'Devices';

export default function DevicesScreen() {
  const toast = useToast();
  const [sessions, setSessions] = useState<SessionInfo[]>();
  const [failure, setFailure] = useState<ErrorCode>();
  const [attempt, setAttempt] = useState(0);
  // The subject stays while the dialog fades out, so its words do not change.
  const [subject, setSubject] = useState<SessionInfo | 'others'>('others');
  const [asking, setAsking] = useState(false);
  const { run, busy, error, clear } = useTask();

  useEffect(() => {
    let current = true;
    actions.listSessions().then(
      (list) => current && setSessions(list),
      (problem: unknown) => current && setFailure(errorCode(problem)),
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  if (failure) {
    const retry = () => {
      setFailure(undefined);
      setAttempt((n) => n + 1);
    };
    return (
      <Page title={TITLE}>
        <ErrorState message={ERROR_TEXT[failure]} offline={failure === 'offline'} onRetry={retry} />
      </Page>
    );
  }
  if (!sessions) return <WaitingPage title={TITLE} />;

  const others = sessions.filter((s) => !s.current);
  const mine = sessions.find((s) => s.current);
  const ask = (what: SessionInfo | 'others') => {
    clear();
    setSubject(what);
    setAsking(true);
  };
  const one = subject === 'others' ? null : deviceName(subject.user_agent);

  return (
    <Page title={TITLE}>
      {mine ? (
        <Section title="This device">
          <Rows>
            <ListRow icon="device" title={deviceName(mine.user_agent)} subtitle={`Signed in ${formatDateTime(mine.created_at)}`} />
          </Rows>
        </Section>
      ) : null}
      <Section title="Other devices" subtitle={others.length > 0 ? 'Don’t recognize one? Tap it to sign it out.' : undefined}>
        {others.length > 0 ? (
          <>
            <Rows>
              {others.map((session) => (
                <ListRow
                  key={session.id} icon="device" title={deviceName(session.user_agent)}
                  subtitle={`Last connected ${formatDateTime(session.last_used_at)}`}
                  accessibilityHint="Opens the option to sign it out" onPress={() => ask(session)}
                />
              ))}
            </Rows>
            <Button label="Sign out all other devices" icon="signOut" variant="secondary" onPress={() => ask('others')} />
          </>
        ) : (
          <Text tone="muted">You’re not signed in anywhere else.</Text>
        )}
      </Section>
      <ConfirmDialog
        visible={asking}
        title={one ? 'Sign out this device?' : 'Sign out all other devices?'}
        message={`${one ? `${one}: d` : 'D'}rafts and unsent letters there are lost, and your letters are removed from it when it next connects. Signing in again takes a code from your email.`}
        confirmLabel={one ? 'Sign it out' : 'Sign them all out'} tone="danger" loading={busy}
        onCancel={() => setAsking(false)}
        onConfirm={() =>
          run(async () => {
            if (subject === 'others') await actions.revokeOtherSessions();
            else await actions.revokeSession(subject.id);
            setSessions((list) => list?.filter((s) => s.current || (subject !== 'others' && s.id !== subject.id)));
            setAsking(false);
            toast.show({ message: 'Signed out.', tone: 'success' });
          })
        }
      >
        <Problem message={error} />
      </ConfirmDialog>
    </Page>
  );
}
