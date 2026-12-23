import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Illustration, type IllustrationId } from '@/art';
import { useAge } from '@/data';
import { usePendingInvite } from '@/features/people/pendingInvite';
import { setStartFlow } from '@/features/start/flow';
import { Banner, Button, Screen, Text } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useTheme } from '@/ui/theme';
import { useHardwareBack } from '@/ui/useHardwareBack';

const PAGES: { art: IllustrationId; title: string; text: string }[] = [
  { art: 'leaveNote', title: 'Some things are worth writing down.', text: 'Leave a little note for someone you care about.' },
  { art: 'ownTime', title: 'Questions can wait.', text: 'Ask something meaningful and give them time to answer.' },
  { art: 'archive', title: 'Keep the little things.', text: 'Save the words and memories you want to revisit.' },
];

export default function Welcome() {
  const router = useRouter();
  const { colors, largeText } = useTheme();
  const { height } = useWindowDimensions();
  const { band } = useAge();
  const invited = usePendingInvite() !== null;
  const [index, setIndex] = useState(0);
  const page = PAGES[index]!;
  const last = index === PAGES.length - 1;

  useHardwareBack(() => {
    if (index === 0) return false;
    setIndex(index - 1);
    return true;
  });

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
            <Button label="Next" onPress={() => setIndex(index + 1)} />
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
      {invited ? <Banner icon="envelope" message="Your invitation is kept. Sign in or create an account to open it." /> : null}
      <View key={index} style={styles.page} accessibilityLiveRegion="polite">
        <Illustration id={page.art} width={Math.min(300, height * (largeText ? 0.26 : 0.36))} />
        <Text variant="display" align="center">{page.title}</Text>
        <Text tone="muted" align="center">{page.text}</Text>
      </View>
      <View accessible accessibilityLabel={`Page ${index + 1} of ${PAGES.length}`} style={styles.dots}>
        {PAGES.map((p, i) => (
          <View
            key={p.art}
            style={[styles.dot, i === index ? styles.here : null, { backgroundColor: i === index ? colors.primary : colors.borderStrong }]}
          />
        ))}
      </View>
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
