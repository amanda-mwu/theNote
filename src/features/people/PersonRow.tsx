import { StyleSheet, View } from 'react-native';

import { personName } from '@/data';
import { Icon } from '@/art';
import type { Connection } from '@/domain/types';
import { Avatar, ListRow } from '@/ui/components';
import { useTheme } from '@/ui/theme';

import { labelText } from './labels';

export interface PersonRowProps {
  person: Connection;
  blocked?: boolean;
  onPress: () => void;
}

export function PersonRow({ person, blocked = false, onPress }: PersonRowProps) {
  const { colors } = useTheme();
  const name = personName(person);
  const favorite = person.active && person.favorite;
  const state = blocked ? 'Blocked' : !person.active ? 'Not connected anymore' : person.muted ? 'Quiet' : null;
  const subtitle = [labelText(person), state].filter(Boolean).join(' · ') || undefined;
  return (
    <ListRow
      title={name}
      subtitle={subtitle}
      leading={<Avatar id={person.avatar} color={person.color} />}
      trailing={favorite ? (
        <View style={styles.trailing}>
          <Icon name="heartFilled" size={18} color={colors.primary} />
          <Icon name="chevronRight" size={19} color={colors.inkFaint} />
        </View>
      ) : undefined}
      accessibilityLabel={[name, favorite ? 'favorite' : null, subtitle].filter(Boolean).join(', ')}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({ trailing: { flexDirection: 'row', alignItems: 'center', gap: 8 } });
