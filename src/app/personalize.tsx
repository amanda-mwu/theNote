import { useRouter } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { actions, useAccount } from '@/data';
import { EnvelopeArt } from '@/art';
import { ENVELOPES, SEALS, STAMPS, STATIONERY } from '@/domain/catalog';
import type { Preferences } from '@/domain/types';
import { Page, Problem, Section, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { EnvelopePicker, LetterPaper, SealPicker, StampPicker, StationeryPicker, Text } from '@/ui/components';
import { routes } from '@/ui/routes';
import { MAX_CONTENT_WIDTH } from '@/ui/theme';
import { useHaptic } from '@/ui/useRun';

const TITLE = 'Personalize';
const nameOf = (list: readonly { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? '';

export default function PersonalizeScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const account = useAccount();
  const haptic = useHaptic();
  const { run, error } = useTask();
  if (!account) return <WaitingPage title={TITLE} />;

  const { stationery, envelope, stamp, seal } = account.preferences;
  const set = (patch: Partial<Preferences>) => {
    haptic('tap');
    void run(() => actions.setPreferences(patch));
  };
  const half = Math.floor((Math.min(width, MAX_CONTENT_WIDTH) - 32 - 12) / 2);

  return (
    <Page title={TITLE}>
      <Text tone="muted">
        Your usual look. Every new letter starts with it, and you can change any letter as you write.
      </Text>
      <View
        accessible accessibilityRole="image"
        accessibilityLabel={`Preview: ${nameOf(STATIONERY, stationery)} paper, ${nameOf(ENVELOPES, envelope)} envelope, ${nameOf(STAMPS, stamp)} stamp, ${nameOf(SEALS, seal)} seal`}
        style={styles.preview}
      >
        <LetterPaper
          stationery={stationery} minHeight={0} greeting="Dear you,"
          body="Just a little something, to open whenever you like." signature={account.profile.display_name}
        />
        <View style={styles.envelopes}>
          <EnvelopeArt side="front" width={half} stationery={stationery} envelope={envelope} stamp={stamp} name="Dear you" />
          <EnvelopeArt side="back" width={half} stationery={stationery} envelope={envelope} seal={seal} />
        </View>
      </View>
      <Problem message={error} />
      <Section title="Paper">
        <StationeryPicker value={stationery} onChange={(id) => set({ stationery: id })} />
      </Section>
      <Section title="Envelope">
        <EnvelopePicker value={envelope} stationery={stationery} onChange={(id) => set({ envelope: id })} />
      </Section>
      <Section title="Stamp" action={{ label: 'Stamp book', onPress: () => router.push(routes.stamps) }}>
        <StampPicker
          onlyUnlocked value={stamp} unlocked={account.stamps.unlocked.map((s) => s.stamp)}
          onChange={(id) => set({ stamp: id })}
        />
      </Section>
      <Section title="Seal">
        <SealPicker value={seal} onChange={(id) => set({ seal: id })} />
      </Section>
    </Page>
  );
}

const styles = StyleSheet.create({
  preview: { gap: 14 },
  envelopes: { flexDirection: 'row', gap: 12 },
});
