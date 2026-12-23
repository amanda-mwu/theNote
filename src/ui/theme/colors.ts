import { palette } from './palette';

export interface ThemeColors {
  /** Page. */
  background: string;
  /** Raised paper: cards, sheets, fields. */
  surface: string;
  /** Inset areas: segmented control track, skeletons, code blocks. */
  surfaceSunken: string;
  /** Pressed state of a row or quiet button. */
  surfacePressed: string;
  ink: string;
  inkMuted: string;
  inkFaint: string;
  /** Decorative hairlines. */
  border: string;
  /** Outlines of controls, at least 3:1 on background and surface. */
  borderStrong: string;
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  primarySoft: string;
  onPrimarySoft: string;
  danger: string;
  dangerPressed: string;
  onDanger: string;
  dangerSoft: string;
  onDangerSoft: string;
  successSoft: string;
  onSuccessSoft: string;
  warningSoft: string;
  onWarningSoft: string;
  infoSoft: string;
  onInfoSoft: string;
  focus: string;
  scrim: string;
  /** Behind and around illustrations. */
  artGround: string;
  artGroundAlt: string;
  /** Line work drawn straight onto the page in illustrations. */
  artLine: string;
  /** Letterpress line inside a filled button. */
  pressLine: string;
}

export const lightColors: ThemeColors = {
  background: palette.ivory,
  surface: '#FFFDFA',
  surfaceSunken: '#F6ECE0',
  surfacePressed: '#F2E6D9',
  ink: palette.ink,
  inkMuted: '#64525F',
  inkFaint: '#75626F',
  border: '#EADCCB',
  borderStrong: '#937F89',
  primary: palette.berry,
  primaryPressed: '#762842',
  onPrimary: palette.ivory,
  primarySoft: palette.blush,
  onPrimarySoft: '#7A2843',
  danger: '#A2301F',
  dangerPressed: '#842416',
  onDanger: '#FFF9F1',
  dangerSoft: '#FBE0D6',
  onDangerSoft: '#852616',
  successSoft: palette.sage,
  onSuccessSoft: '#2C5136',
  warningSoft: palette.butter,
  onWarningSoft: '#664808',
  infoSoft: palette.lavender,
  onInfoSoft: '#4B3C7C',
  focus: '#5A488F',
  scrim: 'rgba(48, 36, 45, 0.48)',
  artGround: '#F8E7D6',
  artGroundAlt: palette.sage,
  artLine: '#6E5866',
  pressLine: 'rgba(255, 249, 241, 0.34)',
};

/** Evening light on the same desk: plum-brown shadows, cream ink. */
export const darkColors: ThemeColors = {
  background: '#231A20',
  surface: '#30242C',
  surfaceSunken: '#1B1318',
  surfacePressed: '#3C2E37',
  ink: '#F9EEE3',
  inkMuted: '#D3C1C7',
  inkFaint: '#B5A1AA',
  border: '#4A3A44',
  borderStrong: '#957F8B',
  primary: '#EFA9BA',
  primaryPressed: '#DE8FA3',
  onPrimary: '#411322',
  primarySoft: '#582B3A',
  onPrimarySoft: '#FBDCE3',
  danger: '#F4A48F',
  dangerPressed: '#E58B74',
  onDanger: '#45130A',
  dangerSoft: '#5A2A20',
  onDangerSoft: '#FFDCD0',
  successSoft: '#33463A',
  onSuccessSoft: '#D9EEDB',
  warningSoft: '#51421D',
  onWarningSoft: '#FAE9B4',
  infoSoft: '#413659',
  onInfoSoft: '#E8DFFB',
  focus: '#CDBDF5',
  scrim: 'rgba(14, 8, 12, 0.66)',
  artGround: '#3B2C33',
  artGroundAlt: '#35433A',
  artLine: '#C9B3BD',
  pressLine: 'rgba(65, 19, 34, 0.26)',
};
