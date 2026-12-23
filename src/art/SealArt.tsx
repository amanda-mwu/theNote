import { memo, type ReactNode } from 'react';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import type { SealId } from '../domain/catalog';
import { useTheme } from '../ui/theme';
import { rosettePath } from './inks';

interface Wax { base: string; deep: string; light: string; blob: string; turn: number; mark: (w: Wax) => ReactNode }

/** Two hand-poured edges, turned differently for each seal. */
const BLOB_A = 'M32 3.5c6 0 8.5 2.5 13 4.5s9 4 11.5 9 .8 8.5 2.5 13.5-.5 10-3.5 14-3.5 8-8.5 11-9 2-14.5 4-10-.5-14.5-2.5S10 53.5 7.5 48 6.5 39 4.5 33.5 5 23.5 8.5 19s4-7 9-10.5S26 3.5 32 3.5Z';
const BLOB_B = 'M31 4c5-1 9.5 1 14 3.5S54.5 11 57 16.5s2.5 9 3 14.5-3 9-5 14-6 8.5-11.5 10.5S35 60 29.5 60 20 57 15.5 54.5 7.5 49 6 43.5 4 34.5 4.5 29s3.5-9 6.5-13S25.5 5 31 4Z';

const wax: Record<Exclude<SealId, 'button'>, Wax> = {
  flower: {
    base: '#A33E5E', deep: '#7B2A46', light: '#C76480', blob: BLOB_A, turn: 0,
    mark: (w) => (
      <>
        <Path d={rosettePath(32, 32, 6, 7, 13.5)} fill={w.light} stroke={w.deep} strokeWidth={1.4} />
        <Path d="M32 27.5v-5M36 29.7l4.3-2.5M36 34.3l4.3 2.5M32 36.5v5M28 34.3l-4.3 2.5M28 29.7l-4.3-2.5" stroke={w.deep} strokeWidth={1.3} strokeLinecap="round" />
        <Circle cx={32} cy={32} r={4.2} fill="#F3D07F" stroke={w.deep} strokeWidth={1.2} />
      </>
    ),
  },
  leaf: {
    base: '#55805A', deep: '#365B3D', light: '#83AB82', blob: BLOB_B, turn: 0,
    mark: (w) => (
      <>
        <Path d="M20.5 45.5C16 29 27 17.5 46 18c1 19-10 30-25.5 27.5Z" fill={w.light} stroke={w.deep} strokeWidth={1.4} strokeLinejoin="round" />
        <Path d="M17.5 48.5 40 24.5M26 39.5l-1.2-8M31.5 33.7l-.6-7.2M27.5 38l8 .8M33 32.2l7.3.3" stroke={w.deep} strokeWidth={1.5} strokeLinecap="round" fill="none" />
      </>
    ),
  },
  star: {
    base: '#D09A3A', deep: '#94651A', light: '#EFC877', blob: BLOB_A, turn: 130,
    mark: (w) => (
      <>
        <Path d="M32 17.5l4.6 9.2 10.2 1.5-7.4 7.2 1.7 10.1L32 40.7l-9.1 4.8 1.7-10.1-7.4-7.2 10.2-1.5Z" fill={w.light} stroke={w.deep} strokeWidth={1.5} strokeLinejoin="round" />
        <Path d="M32 24v8.5l-7.5-2.5M32 32.5l7.5-2.5M32 32.5l-4.7 6.4M32 32.5l4.7 6.4" stroke={w.deep} strokeWidth={1.1} strokeLinecap="round" fill="none" opacity={0.7} />
      </>
    ),
  },
  heart: {
    base: '#C8663F', deep: '#933F20', light: '#E79A74', blob: BLOB_B, turn: 200,
    mark: (w) => (
      <>
        <Path d="M32 46.5C22.5 40 17.5 34.5 17.5 28c0-4.8 3.3-7.8 7.4-7.8 3 0 5.6 1.5 7.1 4.4 1.5-2.9 4.1-4.4 7.1-4.4 4.1 0 7.4 3 7.4 7.8 0 6.5-5 12-14.5 18.5Z" fill={w.light} stroke={w.deep} strokeWidth={1.5} strokeLinejoin="round" />
        <Path d="M22 28c0-2 1-3.3 2.8-3.6" stroke="#FBD9C4" strokeWidth={1.7} strokeLinecap="round" fill="none" />
      </>
    ),
  },
};

const Button = () => (
  <>
    <Circle cx={32} cy={33.5} r={26} fill="#5B4A72" opacity={0.35} />
    <Circle cx={32} cy={32} r={26} fill="#9C8CC9" />
    <Circle cx={32} cy={31} r={24} fill="#B7A9DE" />
    <Circle cx={32} cy={32} r={17.5} fill="#9C8CC9" />
    <Circle cx={32} cy={32.8} r={16.5} fill="#AC9DD6" />
    <Path d="M14.5 21.5a21 21 0 0 1 11-9" stroke="#E0D8F4" strokeWidth={2.2} strokeLinecap="round" fill="none" />
    <G fill="#5B4A72">
      <Circle cx={26.3} cy={26.8} r={3} /><Circle cx={37.7} cy={26.8} r={3} /><Circle cx={26.3} cy={38.2} r={3} /><Circle cx={37.7} cy={38.2} r={3} />
    </G>
    <Path d="M26.3 26.8 37.7 38.2M37.7 26.8 26.3 38.2" stroke="#F8E9B5" strokeWidth={2.8} strokeLinecap="round" />
  </>
);

export interface SealArtProps { id: SealId; size?: number }

/** Wax seals, and one sewn-on button. */
export const SealArt = memo(function SealArt({ id, size = 48 }: SealArtProps) {
  const { isDark } = useTheme();
  if (id === 'button') {
    return <Svg width={size} height={size} viewBox="0 0 64 64"><Button /></Svg>;
  }
  const w = wax[id];
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <G transform={`rotate(${w.turn} 32 32)`}>
        <Path d={w.blob} fill={w.deep} transform="translate(0 1.4)" />
        {/* A lit edge: without it the wax sinks into a dark envelope. */}
        <Path d={w.blob} fill={w.base} stroke={isDark ? w.light : undefined} strokeWidth={isDark ? 1.6 : 0} />
      </G>
      <Ellipse cx={32} cy={32} rx={20.5} ry={20.5} fill={w.deep} opacity={0.38} />
      <Ellipse cx={32} cy={32.7} rx={19.8} ry={19.8} fill={w.base} />
      <Path d="M11.5 24.5c2-6 6-10.5 11.5-13" stroke={w.light} strokeWidth={2.4} strokeLinecap="round" fill="none" />
      {w.mark(w)}
    </Svg>
  );
});
