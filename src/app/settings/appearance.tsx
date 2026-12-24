import { actions, usePreferences } from '@/data';
import type { Preferences } from '@/domain/types';
import { Page, Problem, Rows, Section, WaitingPage } from '@/features/settings/parts';
import { useTask } from '@/features/settings/useTask';
import { SegmentedControl, SwitchRow } from '@/ui/components';

export default function AppearanceScreen() {
  const preferences = usePreferences();
  const { run, error } = useTask();
  if (!preferences) return <WaitingPage title="Appearance" />;
  const set = (patch: Partial<Preferences>) => void run(() => actions.setPreferences(patch));
  return (
    <Page title="Appearance">
      <Problem message={error} />
      <Section title="Theme">
        <SegmentedControl
          label="Theme" value={preferences.theme} onChange={(theme) => set({ theme })}
          options={[
            { value: 'system', label: 'Like phone' },
            { value: 'light', label: 'Light', icon: 'sun' },
            { value: 'dark', label: 'Dark', icon: 'moon' },
          ]}
        />
      </Section>
      <Section title="Little touches">
        <Rows>
          <SwitchRow
            title="Animations" icon="envelopeOpen"
            subtitle="Envelopes that open and seal. Always off if your phone reduces motion."
            value={preferences.animations} onValueChange={(animations) => set({ animations })}
          />
          <SwitchRow
            title="Vibration" icon="vibrate" subtitle="A soft tap when you seal or choose something."
            value={preferences.haptics} onValueChange={(haptics) => set({ haptics })}
          />
          <SwitchRow
            title="Celebrations" icon="sparkle" subtitle="A few petals when you mark a favorite."
            value={preferences.celebrations} onValueChange={(celebrations) => set({ celebrations })}
          />
        </Rows>
      </Section>
    </Page>
  );
}
