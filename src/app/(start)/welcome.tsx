import { useRouter } from 'expo-router';
import { useState } from 'react';
import { PanResponder, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Illustration, type IllustrationId } from '@/art';
import { useAge } from '@/data';
import { usePendingInvite } from '@/features/people/pendingInvite';
import { setStartFlow } from '@/features/start/flow';
import { Button, FadeIn, Screen, Text, useAnnounceChange } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';
import { useHardwareBack } from '@/ui/useHardwareBack';

interface WelcomePage { art: IllustrationId; title: string; text: string }
const PAGES: WelcomePage[] = [
  { art: 'leaveNote', title: 'Some things are worth writing down.', text: 'Leave a little note for someone you care about.' },
  { art: 'ownTime', title: 'Questions can wait.', text: 'Ask something meaningful and give them time to answer.' },
  { art: 'archive', title: 'Keep the little things.', text: 'Save the words and memories you want to revisit.' },
];
/** Whoever holds an invitation has heard about The Note already. */
const INVITED: WelcomePage = {
  art: 'yourPeople', title: 'Someone invited you.', text: 'Make an account or sign in, and your invitation opens right after.',
};
/** How far a finger has to go to turn the page. */
const SWIPE = 48;

export default function Welcome() {
  const router = useRouter();
  const { colors, largeText, motion } = useTheme();
  const { height } = useWindowDimensions();
  const { band } = useAge();
  const invited = usePendingInvite() !== null;
  const [index, setIndex] = useState(0);
  const page = invited ? INVITED : PAGES[index]!;
  useAnnounceChange(`${page.title} ${page.text}`);
  const last = invited || index === PAGES.length - 1;

  const turn = (by: 1 | -1) => setIndex((now) => Math.min(PAGES.length - 1, Math.max(0, now + by)));
  useHardwareBack(() => {
    if (invited || index === 0) return false;
    turn(-1);
    return true;
  });
  // Sideways only, so scrolling up and down is left alone. "Next" does the same for everyone else.
  const [swipe] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, { dx, dy }) => Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5,
      onPanResponderRelease: (_event, { dx }) => {
        if (Math.abs(dx) >= SWIPE) turn(dx < 0 ? 1 : -1);
      },
    }),
  );

  // An earlier answer under 13 still counts, so the question is not asked again.
  const create = () => router.push(band === 'too_young' ? routes.tooYoung : band === 'child' ? routes.askParent : routes.age);
  const signIn = () => {
    setStartFlow({ purpose: 'signIn' });
    router.push(routes.email);
  };

  return (
    <Screen
      centered
      footer={
        <>
          {last ? (
            <Button label="Create an account" onPress={create} />
          ) : (
            <Button label="Next" onPress={() => turn(1)} />
          )}
          <View style={styles.links}>
            {last ? null : (
              <Button
                variant="quiet" size="inline" label="Skip" accessibilityLabel="Skip the introduction"
                onPress={() => setIndex(PAGES.length - 1)}
              />
            )}
            <Button variant="quiet" size="inline" label="I have an account" onPress={signIn} />
          </View>
        </>
      }
    >
      <View accessibilityLiveRegion="polite" testID="welcome-page" {...(invited ? null : swipe.panHandlers)}>
        <FadeIn key={page.title} duration={motion.base} style={styles.page}>
          <Illustration id={page.art} width={Math.min(300, height * (largeText ? 0.26 : 0.36))} />
          {page === PAGES[0] ? <Text variant="subheading" tone="primary" align="center">Leave a little something.</Text> : null}
          <Text variant="display" align="center">{page.title}</Text>
          <Text tone="muted" align="center">{page.text}</Text>
        </FadeIn>
      </View>
      {invited ? null : (
        <View accessible accessibilityLabel={`Page ${index + 1} of ${PAGES.length}`} style={styles.dots}>
          {PAGES.map((p, i) => (
            <View
              key={p.art}
              style={[styles.dot, i === index ? styles.here : null, { backgroundColor: i === index ? colors.primary : colors.borderStrong }]}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', gap: 14 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingVertical: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  here: { width: 24 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
});
