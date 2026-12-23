import type { EnvelopeId, StationeryId } from '../../domain/catalog';

export type ColorScheme = 'light' | 'dark';
export type StationeryDecorationId = 'grasses' | 'horizon' | 'nightSky' | 'breakfast' | 'vine' | 'clouds';

export interface EnvelopeColors {
  /** Body of the envelope. */
  base: string;
  /** Flap, slightly lighter so the fold reads. */
  flap: string;
  /** Lower and side folds. */
  fold: string;
  /** Patterned paper inside. */
  lining: string;
  liningMark: string;
  /** Crease lines and edges. */
  line: string;
  /** Text written on the envelope; at least 4.5:1 on base, flap and fold. */
  ink: string;
  /** Airmail border. */
  stripeA: string;
  stripeB: string;
}

export interface StationeryTheme {
  paper: string;
  /** Crease and edge of the sheet. */
  paperEdge: string;
  ink: string;
  /** Secondary text, still at least 4.5:1 on paper. */
  inkMuted: string;
  /** Links and small marks on the paper, at least 4.5:1. */
  accent: string;
  decoration: StationeryDecorationId;
  /** Colours of the drawing at the head and foot of the sheet. */
  art: { a: string; b: string; c: string; d: string; e: string };
  envelope: EnvelopeColors;
}

const light: Record<StationeryId, StationeryTheme> = {
  meadow: {
    paper: '#F1F6EA', paperEdge: '#D3E0C9', ink: '#2B3A2D', inkMuted: '#4C5F4D', accent: '#3F6A45', decoration: 'grasses',
    art: { a: '#D5E5CC', b: '#A9C7A0', c: '#6E9A6C', d: '#E9B95C', e: '#D98C93' },
    envelope: { base: '#CFE1CB', flap: '#DAE9D6', fold: '#C3D8BF', lining: '#F6EFD2', liningMark: '#E2BF66', line: '#94B391', ink: '#26382A', stripeA: '#4C7A52', stripeB: '#D98C93' },
  },
  sunset: {
    paper: '#FEF0E4', paperEdge: '#F1D3BC', ink: '#43281F', inkMuted: '#73503F', accent: '#A0452B', decoration: 'horizon',
    art: { a: '#FBDDC5', b: '#F5BE9B', c: '#E08C6B', d: '#F6CC74', e: '#8E4C4E' },
    envelope: { base: '#F6CDB2', flap: '#FADAC4', fold: '#F0C0A2', lining: '#FBE7B4', liningMark: '#E79A72', line: '#D69A79', ink: '#47261B', stripeA: '#C2583A', stripeB: '#E5AE4B' },
  },
  midnight: {
    paper: '#2D2C4E', paperEdge: '#45446C', ink: '#F6EFDF', inkMuted: '#CFC9DC', accent: '#F0D48C', decoration: 'nightSky',
    art: { a: '#383762', b: '#4B4A7A', c: '#8C89BC', d: '#F2D58A', e: '#F8F0DC' },
    envelope: { base: '#454573', flap: '#50507F', fold: '#3C3C67', lining: '#F0DDA6', liningMark: '#6A689E', line: '#7D7BAB', ink: '#FBF4E4', stripeA: '#E6C87A', stripeB: '#A5A2D2' },
  },
  sunday: {
    paper: '#FFF9E8', paperEdge: '#EEDFB4', ink: '#3C2F1F', inkMuted: '#675438', accent: '#825510', decoration: 'breakfast',
    art: { a: '#F8E9B5', b: '#EFCF7C', c: '#C98F4B', d: '#8AA9B8', e: '#7A4A2C' },
    envelope: { base: '#F6E3A6', flap: '#FAEDC2', fold: '#EFD992', lining: '#DDE9EE', liningMark: '#9FBAC6', line: '#D1B262', ink: '#3E2F16', stripeA: '#C08A2C', stripeB: '#7FA0B0' },
  },
  garden: {
    paper: '#FCF0F1', paperEdge: '#EFCFD6', ink: '#41242F', inkMuted: '#704A58', accent: '#913552', decoration: 'vine',
    art: { a: '#F6DCE2', b: '#E7A9B7', c: '#7E9C78', d: '#EFC777', e: '#A9466A' },
    envelope: { base: '#F2CDD6', flap: '#F7DCE2', fold: '#EBBFCA', lining: '#E4EEDD', liningMark: '#94B08D', line: '#D296A6', ink: '#471E2D', stripeA: '#A9466A', stripeB: '#7E9C78' },
  },
  cloud: {
    paper: '#F2EEFB', paperEdge: '#D8CFEE', ink: '#30294A', inkMuted: '#574E78', accent: '#56468A', decoration: 'clouds',
    art: { a: '#E3DAF5', b: '#CDBFEA', c: '#A08FCB', d: '#FFFDFA', e: '#E3A48F' },
    envelope: { base: '#D9CFF0', flap: '#E4DCF6', fold: '#CDC1E9', lining: '#FBE4D8', liningMark: '#E3A48F', line: '#A999D0', ink: '#2F2650', stripeA: '#7C69B4', stripeB: '#E3A48F' },
  },
};

const dark: Record<StationeryId, StationeryTheme> = {
  meadow: {
    paper: '#2C3A2F', paperEdge: '#42543F', ink: '#EEF4E4', inkMuted: '#C0D0BB', accent: '#B4D6A6', decoration: 'grasses',
    art: { a: '#374A39', b: '#4B6749', c: '#7FA579', d: '#E9C06E', e: '#DE9BA0' },
    envelope: { base: '#4A624B', flap: '#546E54', fold: '#405641', lining: '#D9CFA6', liningMark: '#A98A3E', line: '#7C9A79', ink: '#F4F8EA', stripeA: '#A6CB9A', stripeB: '#DE9BA0' },
  },
  sunset: {
    paper: '#43291F', paperEdge: '#64402F', ink: '#FDEBDD', inkMuted: '#E2C1AC', accent: '#F7B48F', decoration: 'horizon',
    art: { a: '#523327', b: '#6F4332', c: '#B96C4F', d: '#F0C371', e: '#E8A184' },
    envelope: { base: '#7A4735', flap: '#85503C', fold: '#6B3D2D', lining: '#E3C98C', liningMark: '#B5694A', line: '#B37A60', ink: '#FFF1E4', stripeA: '#F0A27E', stripeB: '#EBC46F' },
  },
  midnight: {
    paper: '#232240', paperEdge: '#3C3B62', ink: '#F4ECDB', inkMuted: '#C4BED6', accent: '#F0D48C', decoration: 'nightSky',
    art: { a: '#2D2C52', b: '#3F3E6B', c: '#807DB2', d: '#F0D48C', e: '#F6EDD8' },
    envelope: { base: '#3E3D6B', flap: '#494879', fold: '#35345E', lining: '#DAC58C', liningMark: '#5E5C92', line: '#7674A6', ink: '#FBF4E4', stripeA: '#E6C87A', stripeB: '#A5A2D2' },
  },
  sunday: {
    paper: '#3B3020', paperEdge: '#5A4A2E', ink: '#FBF0D6', inkMuted: '#DBC9A0', accent: '#F1CE7C', decoration: 'breakfast',
    art: { a: '#4D3E27', b: '#8A6A2E', c: '#CC9552', d: '#8FADBB', e: '#E3BE8F' },
    envelope: { base: '#6A5429', flap: '#755E31', fold: '#5D4922', lining: '#BFD0D8', liningMark: '#6D8C9B', line: '#A58A4C', ink: '#FFF5DC', stripeA: '#EBC46F', stripeB: '#9DBAC7' },
  },
  garden: {
    paper: '#40252F', paperEdge: '#613C49', ink: '#FCE9ED', inkMuted: '#E0BCC7', accent: '#F4AFC0', decoration: 'vine',
    art: { a: '#4F2E3A', b: '#B7687F', c: '#8FAE87', d: '#EBC46F', e: '#E58FA8' },
    envelope: { base: '#79455A', flap: '#834D63', fold: '#6B3B4E', lining: '#C9D8C0', liningMark: '#6F8E69', line: '#B27C90', ink: '#FFF0F3', stripeA: '#F0A3B7', stripeB: '#A3C09A' },
  },
  cloud: {
    paper: '#322B49', paperEdge: '#4D4469', ink: '#F0EAFC', inkMuted: '#CBC0E2', accent: '#CFBFF5', decoration: 'clouds',
    art: { a: '#3E3659', b: '#574B7B', c: '#A392D0', d: '#E9E1FA', e: '#E8AD99' },
    envelope: { base: '#5D5088', flap: '#685A94', fold: '#524679', lining: '#E6C6B6', liningMark: '#B5745F', line: '#988AC4', ink: '#F8F3FF', stripeA: '#CBB9F5', stripeB: '#E8AD99' },
  },
};

export const stationeryThemes: Record<ColorScheme, Record<StationeryId, StationeryTheme>> = { light, dark };

type Shell = Pick<EnvelopeColors, 'base' | 'flap' | 'fold' | 'line' | 'ink'>;

const kraft: Record<ColorScheme, Shell> = {
  light: { base: '#DDBF97', flap: '#E4CAA6', fold: '#D3B288', line: '#AD8759', ink: '#3A2717' },
  dark: { base: '#6B5038', flap: '#765A41', fold: '#5E4530', line: '#A58460', ink: '#FCEFDD' },
};
const airmail: Record<ColorScheme, Shell> = {
  light: { base: '#FFFBF4', flap: '#FFFEFB', fold: '#F6EFE4', line: '#D4C4B4', ink: '#30242D' },
  dark: { base: '#4A3C46', flap: '#54454F', fold: '#40333C', line: '#83707C', ink: '#FBF1E8' },
};

/** Colours of an envelope style once it is tinted by a stationery. */
export function envelopeColors(scheme: ColorScheme, stationery: StationeryId, envelope: EnvelopeId): EnvelopeColors {
  const own = stationeryThemes[scheme][stationery].envelope;
  if (envelope === 'kraft') return { ...own, ...kraft[scheme] };
  if (envelope === 'airmail') return { ...own, ...airmail[scheme] };
  return own;
}
