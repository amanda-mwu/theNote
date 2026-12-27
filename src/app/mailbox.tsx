import { useLocalSearchParams, useNavigation, useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import { actions } from '@/data';
import { Screen } from '@/ui/components';
import { routes } from '@/ui/routes';
import { somethingTyped } from '@/ui/typed';

/**
 * Where the mailbox on the home screen leads (docs/WIDGET.md). Any app can open this address, so it only ever turns to a page: it opens no
 * letter and changes nothing. Somebody who is writing finds their page as they left it, and nobody loses what stands in a field.
 */
export default function Mailbox() {
  const { go } = useLocalSearchParams<{ go?: string | string[] }>();
  const router = useRouter();
  const navigation = useNavigation();
  const gone = useRef(false);
  useEffect(() => {
    if (gone.current) return;
    gone.current = true;
    // This page may not be in the list yet.
    const behind = navigation.getState()?.routes.filter((page) => page.name !== 'mailbox').at(-1)?.name;
    // Off this page first: one that does not let itself be closed then stays in sight, and not an empty one above it.
    const leave = () => void (behind && router.back());
    const turnTo = (page: Href) => {
      leave();
      if (!somethingTyped()) router.dismissTo(page);
    };
    if (go === 'write') {
      if (!behind) router.replace(routes.write());
      else {
        leave();
        if (behind !== 'write') router.push(routes.write());
      }
    } else if (go === 'notes') turnTo(routes.notes);
    else if (go === 'questions') turnTo(routes.questions);
    else {
      // Unless the person went on by themselves meanwhile.
      const then = (page: Href) => void (navigation.isFocused() && turnTo(page));
      void actions.mailboxGo().then((place) => then(place === 'notes' ? routes.notes : routes.questionsPage(place)), () => then(routes.notes));
    }
  }, [go, navigation, router]);
  return <Screen>{null}</Screen>;
}
