import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { actions } from '@/data';
import { LABELS, type LabelId } from '@/domain/catalog';
import { LIMITS } from '@/domain/limits';
import { cleanText, textLength } from '@/domain/text';
import type { Connection, ConnectionPrefs } from '@/domain/types';
import {
  Button, Chip, ListRow, PersonColorPicker, Sheet, StationeryPicker, SwitchRow, Text, TextField,
} from '@/ui/components';

import { Problem, Rows, Section } from '../settings/parts';
import { useTask } from '../settings/useTask';
import { labelText } from './labels';

/** What only this account sees about someone. Works offline. */
export function PrivateDetails({ person }: { person: Connection }) {
  const { run, error } = useTask();
  const [open, setOpen] = useState<'none' | 'nickname' | 'label'>('none');
  const change = (patch: Partial<ConnectionPrefs>) => void run(() => actions.setConnectionPrefs(person.id, patch));
  const close = () => setOpen('none');
  const label = labelText(person);

  return (
    <>
      <Section
        title="Just for you"
        subtitle={`Nickname, label, color and the rest are private. ${person.display_name} never sees them.`}
      >
        <Problem message={error} />
        <Rows>
          <ListRow title="Nickname" icon="edit" value={person.nickname ?? 'None'} onPress={() => setOpen('nickname')} />
          <ListRow title="Label" icon="heart" value={label ?? 'None'} onPress={() => setOpen('label')} />
          {person.active ? (
            <SwitchRow
              title="Favorite" subtitle="Stays at the top of your people." value={person.favorite}
              onValueChange={(favorite) => change({ favorite })}
            />
          ) : null}
          {person.active ? (
            <SwitchRow
              title="Quiet" subtitle="Their letters wait in a separate Quiet section on Home. We don’t tell them."
              value={person.muted} onValueChange={(muted) => change({ muted })}
            />
          ) : null}
        </Rows>
      </Section>

      <Section title="Color">
        <PersonColorPicker value={person.color} onChange={(color) => change({ color })} />
        {person.color ? <Button label="No color" variant="quiet" size="inline" onPress={() => change({ color: null })} /> : null}
      </Section>

      {person.active ? (
        <Section title="Paper for your letters to them" subtitle="Chosen for you when you start writing. You can still change it.">
          <View style={styles.chips}>
            <Chip role="radio" label="My usual paper" selected={person.stationery === null} onPress={() => change({ stationery: null })} />
          </View>
          <OptionalStationery value={person.stationery} onChange={(stationery) => change({ stationery })} />
        </Section>
      ) : null}

      <Sheet visible={open === 'nickname'} onClose={close} title="Nickname">
        <NicknameForm key={String(open)} person={person} onDone={close} />
      </Sheet>
      <Sheet visible={open === 'label'} onClose={close} title="Label">
        <LabelForm key={String(open)} person={person} onDone={close} />
      </Sheet>
    </>
  );
}

/** The picker shows nothing as chosen while the usual paper is used. */
const OptionalStationery = ({ value, onChange }: {
  value: Connection['stationery'];
  onChange: (id: NonNullable<Connection['stationery']>) => void;
}) => <StationeryPicker value={value as NonNullable<Connection['stationery']>} onChange={onChange} />;

function NicknameForm({ person, onDone }: { person: Connection; onDone: () => void }) {
  const [text, setText] = useState(person.nickname ?? '');
  const { run, busy, error } = useTask();
  const tooLong = textLength(text) > LIMITS.nickname;
  const save = () =>
    run(async () => {
      await actions.setConnectionPrefs(person.id, { nickname: cleanText(text) || null });
      onDone();
    });
  return (
    <>
      <TextField
        label={`Your name for ${person.display_name}`}
        helper="Leave it empty to use the name they chose. Only you see this."
        error={tooLong ? `Please keep it to ${LIMITS.nickname} characters.` : undefined}
        value={text} onChangeText={setText} limit={LIMITS.nickname} autoCapitalize="words" returnKeyType="done"
        onSubmitEditing={tooLong ? undefined : save}
      />
      <Problem message={error} />
      <Button label="Save nickname" loading={busy} disabled={tooLong} onPress={save} />
    </>
  );
}

function LabelForm({ person, onDone }: { person: Connection; onDone: () => void }) {
  const [label, setLabel] = useState<LabelId | null>(person.label);
  const [custom, setCustom] = useState(person.label_custom ?? '');
  const { run, busy, error } = useTask();
  const tooLong = textLength(custom) > LIMITS.customLabel;
  const invalid = label === 'custom' && (tooLong || textLength(custom) === 0);
  const save = () =>
    run(async () => {
      await actions.setConnectionPrefs(person.id, {
        label, label_custom: label === 'custom' ? cleanText(custom) : null,
      });
      onDone();
    });
  return (
    <>
      <Text tone="muted">Who is {person.display_name} to you? Only you see this.</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Label" style={styles.chips}>
        <Chip role="radio" label="None" selected={label === null} onPress={() => setLabel(null)} />
        {LABELS.map((l) => (
          <Chip key={l.id} role="radio" label={l.name} selected={label === l.id} onPress={() => setLabel(l.id)} />
        ))}
      </View>
      {label === 'custom' ? (
        <TextField
          label="Your own label" value={custom} onChangeText={setCustom} limit={LIMITS.customLabel}
          error={tooLong ? `Please keep it to ${LIMITS.customLabel} characters.` : undefined}
        />
      ) : null}
      <Problem message={error} />
      <Button label="Save label" loading={busy} disabled={invalid} onPress={save} />
    </>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } });
