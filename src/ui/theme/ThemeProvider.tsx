import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, useColorScheme, useWindowDimensions } from 'react-native';
import type { EnvelopeId, PersonColor, StationeryId } from '../../domain/catalog';
import { darkColors, lightColors, type ThemeColors } from './colors';
import { personThemes, type PersonTheme } from './people';
import {
  envelopeColors, stationeryThemes, type ColorScheme, type EnvelopeColors, type StationeryTheme,
} from './stationery';
import { darkShadows, lightShadows, motion, radii, spacing, type Shadows } from './tokens';
import { fonts, typography } from './typography';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface Theme {
  scheme: ColorScheme;
  isDark: boolean;
  colors: ThemeColors;
  shadows: Shadows;
  spacing: typeof spacing;
  radii: typeof radii;
  motion: typeof motion;
  fonts: typeof fonts;
  typography: typeof typography;
  /** True when animations must be replaced by a fade or nothing. */
  reducedMotion: boolean;
  /** The system text size, 1 = default. Use it to restack layouts; `Text` applies it to the letters. */
  fontScale: number;
  /** True from 140% text: side-by-side layouts should stack. */
  largeText: boolean;
  stationery: (id: StationeryId) => StationeryTheme;
  envelope: (stationery: StationeryId, envelope: EnvelopeId) => EnvelopeColors;
  person: (color: PersonColor) => PersonTheme;
}

const ThemeContext = createContext<Theme | null>(null);

function useSystemReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (live) setReduced(v); }, () => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { live = false; sub.remove(); };
  }, []);
  return reduced;
}

export interface ThemeProviderProps {
  children: ReactNode;
  mode?: ThemeMode;
  /** `true` turns motion off whatever the system says. Undefined or false follows the system setting. */
  reducedMotion?: boolean | undefined;
}

export function ThemeProvider({ children, mode = 'system', reducedMotion }: ThemeProviderProps) {
  const system = useColorScheme();
  const systemReduced = useSystemReducedMotion();
  const { fontScale } = useWindowDimensions();
  const scheme: ColorScheme = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;
  const reduced = reducedMotion === true || systemReduced;

  const theme = useMemo<Theme>(() => ({
    scheme,
    isDark: scheme === 'dark',
    colors: scheme === 'dark' ? darkColors : lightColors,
    shadows: scheme === 'dark' ? darkShadows : lightShadows,
    spacing, radii, motion, fonts, typography,
    reducedMotion: reduced,
    fontScale,
    largeText: fontScale >= 1.4,
    stationery: (id) => stationeryThemes[scheme][id],
    envelope: (s, e) => envelopeColors(scheme, s, e),
    person: (c) => personThemes[scheme][c],
  }), [scheme, reduced, fontScale]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside ThemeProvider');
  return theme;
}
