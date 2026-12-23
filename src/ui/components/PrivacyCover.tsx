import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { BrandMark } from '../../art';
import { useTheme } from '../theme';

/**
 * Plain paper over everything while the app is not in front, so the picture in the app switcher holds no
 * words. Every native modal is a window of its own and needs one too.
 * iOS says `inactive` before it takes that picture. Android only says `background`, and may be quicker than we are.
 */
export function PrivacyCover() {
  const { colors } = useTheme();
  const [away, setAway] = useState(false);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => setAway(state === 'inactive' || state === 'background'));
    return () => listener.remove();
  }, []);
  if (!away) return null;
  return (
    <View testID="privacy-cover" style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: colors.background }]}>
      <BrandMark size={96} />
    </View>
  );
}

const styles = StyleSheet.create({ cover: { alignItems: 'center', justifyContent: 'center' } });
