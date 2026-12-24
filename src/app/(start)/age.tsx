import { useRouter } from 'expo-router';
import { useState } from 'react';

import { actions } from '@/data';
import { useTask } from '@/features/settings/useTask';
import { BirthMonth, birthMonthText, NO_BIRTH_MONTH } from '@/features/start/BirthMonth';
import { setStartFlow } from '@/features/start/flow';
import { Button, Header, Screen, Text } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';

/** Asked before anything else, also before the email address. */
export default function Age() {
  const router = useRouter();
  const back = useBack();
  const [value, setValue] = useState(NO_BIRTH_MONTH);
  const [invalid, setInvalid] = useState(false);
  const { run, busy, error } = useTask();
  const birthMonth = birthMonthText(value);

  const next = () =>
    run(async () => {
      const band = birthMonth && (await actions.answerAge(birthMonth));
      if (!band) return setInvalid(true);
      // `replace`: going back must not offer the question again.
      if (band === 'too_young') return router.replace(routes.tooYoung);
      if (band === 'child') return router.replace(routes.askParent);
      setStartFlow({ purpose: 'signUp' });
      router.push(routes.email);
    });

  return (
    <Screen
      header={<Header onBack={back} />}
      footer={<Button label="Continue" loading={busy} disabled={!birthMonth} onPress={() => void next()} />}
    >
      <Text variant="title">When were you born?</Text>
      <Text tone="muted">Only the month and year, to set your age group. Nobody else sees it.</Text>
      <BirthMonth
        value={value} error={invalid ? 'Please check the month and year.' : error} onSubmit={() => void next()}
        onChange={(changed) => {
          setInvalid(false);
          setValue(changed);
        }}
      />
    </Screen>
  );
}
