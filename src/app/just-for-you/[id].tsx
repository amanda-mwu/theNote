import { useLocalSearchParams } from 'expo-router';

import { personName, usePerson } from '@/data';
import { PrivateDetails } from '@/features/people/PrivateDetails';
import { Page, WaitingPage } from '@/features/settings/parts';

/** `id` is the other person's user id. */
export default function JustForYouScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const person = usePerson(id);
  if (!person) return <WaitingPage title="" />;
  return <Page title={personName(person)}><PrivateDetails person={person} /></Page>;
}
