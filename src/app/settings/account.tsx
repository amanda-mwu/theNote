import { useRouter } from 'expo-router';
import { useState } from 'react';

import { actions, useAccount, useSession } from '@/data';
import { LIMITS } from '@/domain/limits';
import { cleanText, textLength } from '@/domain/text';
import type { Account } from '@/domain/types';
import { NoteIdSection } from '@/features/settings/NoteIdSection';
import { Page, Problem, Rows, Section, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { AvatarPicker, Button, Card, ListRow, Text, TextField, useToast } from '@/ui/components';
import { routes } from '@/ui/routes';

export default function AccountScreen() {
  const account = useAccount();
  return account ? <AccountForm account={account} /> : <WaitingPage title="Account" />;
}

function AccountForm({ account }: { account: Account }) {
  const router = useRouter();
  const toast = useToast();
  const { email } = useSession();
  const { profile, guardian } = account;
  const [name, setName] = useState(profile.display_name);
  const [avatar, setAvatar] = useState(profile.avatar);
  const { run, busy, error } = useTask();

  const length = textLength(name);
  const problem =
    length === 0
      ? 'Please enter a name.'
      : length > LIMITS.displayName
        ? `Please keep it to ${LIMITS.displayName} characters.`
        : undefined;
  const changed = cleanText(name) !== profile.display_name || avatar !== profile.avatar;
  const save = () =>
    run(async () => {
      await actions.updateProfile(cleanText(name), avatar);
      setName(cleanText(name));
      toast.show({ message: 'Saved.', tone: 'success' });
    });

  return (
    <Page
      title="Account"
      footer={
        changed ? (
          <>
            <Problem message={error} />
            <Button label="Save changes" loading={busy} disabled={problem !== undefined} onPress={save} />
          </>
        ) : undefined
      }
    >
      <Section title="How people see you" subtitle="Only people you’re connected with, or ask to connect with, see this.">
        <TextField
          label="Name" value={name} onChangeText={setName} limit={LIMITS.displayName} error={problem}
          autoCapitalize="words" autoComplete="name" returnKeyType="done"
        />
        <AvatarPicker value={avatar} onChange={setAvatar} />
      </Section>

      <NoteIdSection profile={profile} />

      <Section title="Signing in">
        <Rows>
          <ListRow title="Email" subtitle={email ?? undefined} icon="envelope" />
          <ListRow
            title="Devices" subtitle="See where you’re signed in" icon="device"
            onPress={() => router.push(routes.settingsPage('devices'))}
          />
        </Rows>
        <Card variant="sunken">
          <Text variant="subheading" accessibilityRole="header">If you lose your phone</Text>
          <Text>
            There’s no password to remember. On another phone, enter your email and the code we send you, and your letters
            are back. Then sign out the lost phone under Devices. Drafts exist only on the phone you wrote them on. Keep
            your email account safe: whoever can read it can sign in here.
          </Text>
        </Card>
      </Section>

      {guardian ? (
        <Section title="Your parent or guardian">
          <Card variant="sunken">
            <Text>
              {guardian.display_name} set up this account with you. They say yes to new people and can pause sending. They
              can’t open your mailbox, but they can ask for a copy of what you wrote.
              {guardian.sharing_enabled ? '' : ' Sending is paused right now.'}
            </Text>
          </Card>
        </Section>
      ) : null}
    </Page>
  );
}
