import { useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { BrandMark } from '../../art';
import { useTheme } from '../theme';

/**
 * iPhone: plain paper over everything while the app is not in front, so the picture in the app switcher holds no words. A second layer under
 * the window that plugins/private-recents.js puts above the app. Every native modal is a window of its own and needs one too.
 * Android hears of it here too late, and too late again when the app is back; there the plugin does it alone.
 */
export function PrivacyCover() {
  const { colors } = useTheme();
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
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
