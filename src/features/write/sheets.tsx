import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PROMPT_CATEGORIES, PROMPTS, type PromptCategory } from '@/domain/prompts';
import type { LetterKind } from '@/domain/limits';
import type { Connection } from '@/domain/types';
import { usePeople } from '@/features/letters/people';
import { Avatar, Button, Chip, Divider, ListRow, Sheet, Text } from '@/ui/components';

import { NOTE_STARTERS } from './starters';

export interface RecipientSheetProps {
  visible: boolean;
  selected: string | null;
  onSelect: (person: Connection) => void;
  onClose: () => void;
  onAddSomeone: () => void;
}

export function RecipientSheet({ visible, selected, onSelect, onClose, onAddSomeone }: RecipientSheetProps) {
  const people = usePeople();
  const active = people.all.filter((c) => c.active);
  return (
    <Sheet visible={visible} onClose={onClose} title="Who is it for?">
      {active.length === 0 ? (
        <>
          <Text tone="muted">You’re not connected with anyone yet. What you write stays in your drafts until you are.</Text>
          <Button label="Add someone" onPress={onAddSomeone} />
        </>
      ) : (
        <View style={styles.bleed}>
          {active.map((c, i) => (
            <View key={c.id}>
              {i > 0 ? <Divider inset={78} /> : null}
              <ListRow
                title={people.name(c.user_id)} leading={<Avatar id={c.avatar} color={c.color} />}
                value={c.id === selected ? 'Chosen' : undefined} onPress={() => onSelect(c)}
              />
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}

export interface IdeaSheetProps { kind: LetterKind; visible: boolean; onSelect: (text: string) => void; onClose: () => void }

/** Whole questions to ask, or beginnings of a note. Only opened on request. */
export function IdeaSheet({ kind, visible, onSelect, onClose }: IdeaSheetProps) {
  const [category, setCategory] = useState<PromptCategory>('everyday');
  const note = kind === 'note';
  const ideas = note ? NOTE_STARTERS : PROMPTS.filter((p) => p.category === category);
  return (
    <Sheet visible={visible} onClose={onClose} title={note ? 'A few ways to begin' : 'A few ideas'}>
      <Text tone="muted">{note ? 'Pick one and finish it in your own words.' : 'Pick one and change it as you like.'}</Text>
      {note ? null : (
        <View accessibilityRole="radiogroup" accessibilityLabel="Kind of idea" style={styles.chips}>
          {PROMPT_CATEGORIES.map((c) => (
            <Chip key={c.id} label={c.name} role="radio" selected={c.id === category} onPress={() => setCategory(c.id)} />
          ))}
        </View>
      )}
      <View style={styles.bleed}>
        {ideas.map((p, i) => (
          <View key={p.id}>
            {i > 0 ? <Divider /> : null}
            <ListRow
              title={note ? `${p.text} …` : p.text} trailing={<View />} accessibilityLabel={p.text} accessibilityHint={`Adds it to your ${kind}`}
              onPress={() => onSelect(note ? `${p.text} ` : p.text)}
            />
          </View>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
});
