import type { PersonColor } from '../../domain/catalog';
import type { ColorScheme } from './stationery';

export interface PersonTheme {
  /** Backdrop behind the avatar, chips, swatches. */
  soft: string;
  /** Text on `soft`. */
  onSoft: string;
  /** Ring or mark, at least 3:1 on the page. */
  strong: string;
}

export const personThemes: Record<ColorScheme, Record<PersonColor, PersonTheme>> = {
  light: {
    berry: { soft: '#E6B3C2', onSoft: '#571B2E', strong: '#913552' },
    blush: { soft: '#F6DCE2', onSoft: '#7A2843', strong: '#BD5F78' },
    sage: { soft: '#DDEBDD', onSoft: '#2C5136', strong: '#54805C' },
    lavender: { soft: '#EAE3F8', onSoft: '#4B3C7C', strong: '#7B68B3' },
    butter: { soft: '#F8E9B5', onSoft: '#664808', strong: '#9A7118' },
    peach: { soft: '#F8D5BF', onSoft: '#7B3417', strong: '#BC6238' },
  },
  dark: {
    berry: { soft: '#7A3049', onSoft: '#FFE3EA', strong: '#E88BA5' },
    blush: { soft: '#5F3643', onSoft: '#FBDCE3', strong: '#EFB2C0' },
    sage: { soft: '#3A5041', onSoft: '#DDF0DF', strong: '#9BC4A1' },
    lavender: { soft: '#493D66', onSoft: '#ECE4FC', strong: '#BBA9EA' },
    butter: { soft: '#5A4920', onSoft: '#FBEBB9', strong: '#E3C163' },
    peach: { soft: '#664030', onSoft: '#FFE2D2', strong: '#EFA67F' },
  },
};
