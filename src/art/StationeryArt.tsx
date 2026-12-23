import { memo, type ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { StationeryId } from '../domain/catalog';
import { useTheme, type StationeryTheme } from '../ui/theme';
import { rosettePath } from './inks';

type Inks = StationeryTheme['art'];

const Flower = ({ x, y, r, petals, heart, turn = 0, n = 5 }: {
  x: number; y: number; r: number; petals: string; heart: string; turn?: number; n?: number;
}) => (
  <>
    <Path d={rosettePath(x, y, n, r * 0.42, r, turn)} fill={petals} />
    <Circle cx={x} cy={y} r={r * 0.34} fill={heart} />
  </>
);

const star = (x: number, y: number, r: number) =>
  `M${x} ${y - r}Q${x + r * 0.16} ${y - r * 0.16} ${x + r} ${y}Q${x + r * 0.16} ${y + r * 0.16} ${x} ${y + r}Q${x - r * 0.16} ${y + r * 0.16} ${x - r} ${y}Q${x - r * 0.16} ${y - r * 0.16} ${x} ${y - r}Z`;

interface Drawing {
  /** Height of the head drawing on a 360-wide sheet. */
  headHeight: number;
  head: (c: Inks) => ReactNode;
  footHeight: number;
  foot: (c: Inks) => ReactNode;
}

const drawings: Record<StationeryId, Drawing> = {
  meadow: {
    headHeight: 44,
    head: (c) => (
      <G transform="translate(306 24)">
        <Path d="M0 0C-7-12-19-13-21-6c-1.5 6 9 9 21 6ZM0 0C7-12 19-13 21-6 22.5 0 12 3 0 0Z" fill={c.d} />
        <Path d="M0 0c-6 6-13 8-14.5 3.5C-15.5 0-8-2 0 0ZM0 0c6 6 13 8 14.5 3.5C15.5 0 8-2 0 0Z" fill={c.e} />
        <Path d="M0-5V7M0-5c-1-4-3-6-5.5-6.5M0-5c1-4 3-6 5.5-6.5" stroke={c.c} strokeWidth={1.8} strokeLinecap="round" fill="none" />
        <Path d="M-30 14c-9 5-20 5-29-1-7-5-16-4-21 1" stroke={c.b} strokeWidth={1.5} strokeDasharray="0.1 5" strokeLinecap="round" fill="none" />
      </G>
    ),
    footHeight: 104,
    foot: (c) => (
      <>
        <Path d="M0 70c50-22 108-24 170-8s132 12 190-10v52H0Z" fill={c.a} />
        <Path d="M0 88c70-16 130-14 190-4s120 6 170-8v28H0Z" fill={c.b} />
        <G stroke={c.c} strokeWidth={2} strokeLinecap="round" fill="none">
          <Path d="M34 104c0-24-2-42-8-60M52 104c-1-18 2-32 9-46M72 104c-1-12-4-22-9-30M318 104c1-26 4-44 11-62M298 104c0-18-3-32-10-44M338 104c0-14 3-25 9-34M20 104c-1-12-5-22-11-30" />
          <Path d="M262 104c1-13 0-22-4-32M112 104c0-10 2-18 6-25" />
        </G>
        <Path d="M31 78c-9-1-14-6-16-14 9 0 14 5 16 14ZM53 82c1-9 6-13 14-14 0 9-5 13-14 14ZM321 76c1-9 6-14 15-15-1 9-6 14-15 15ZM297 80c-8-1-13-6-14-13 8 0 13 5 14 13Z" fill={c.c} />
        <Flower x={25} y={38} r={10} petals={c.e} heart={c.d} />
        <Flower x={62} y={54} r={7.5} petals={c.d} heart={c.e} n={6} />
        <Flower x={330} y={36} r={11} petals={c.d} heart={c.e} n={7} />
        <Flower x={287} y={56} r={7.5} petals={c.e} heart={c.d} turn={0.4} />
        <Path d="M345 72c-3-8 0-14 4-18 3 6 2 13-4 18ZM8 75c-5-6-5-12-2-17 5 4 6 11 2 17Z" fill={c.b} />
        <Circle cx={118} cy={77} r={3.2} fill={c.d} /><Circle cx={257} cy={70} r={3.2} fill={c.e} /><Circle cx={62} cy={73} r={2.7} fill={c.e} />
      </>
    ),
  },
  sunset: {
    headHeight: 40,
    head: (c) => (
      <G stroke={c.e} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.85}>
        <Path d="M284 24q6-7 11 0 5-7 11 0M314 14q4.5-5 8.5 0 4-5 8.5 0M322 31q3.5-4 6.5 0 3-4 6.5 0" />
      </G>
    ),
    footHeight: 108,
    foot: (c) => (
      <>
        <Path d="M0 58h360v50H0Z" fill={c.a} />
        <Circle cx={250} cy={62} r={36} fill={c.d} />
        <Path d="M0 74c40-3 60-18 96-18 40 0 54 20 96 21 60 1 90-10 168-5v36H0Z" fill={c.b} />
        <Path d="M206 58h88M200 66h100M206 50h22M272 50h24" stroke={c.a} strokeWidth={2.5} strokeLinecap="round" />
        <Path d="M0 92c60-14 110-10 168-2 70 9 124-6 192-10v28H0Z" fill={c.c} />
        <Path d="M0 108c50-9 120-9 180-4 66 5 120-4 180-10v14Z" fill={c.e} />
        <G stroke={c.e} strokeWidth={2} strokeLinecap="round" fill={c.e}>
          <Path d="M46 92V62M46 78l-8-8M46 74l8-8" fill="none" />
          <Path d="M46 64c-12 0-16-9-11-17 2-8 10-13 16-9 9 0 12 9 9 14 1 8-6 12-14 12Z" stroke="none" />
          <Path d="M74 90V74" fill="none" /><Path d="M74 77c-7 0-9-6-6-10 1-5 6-8 10-5 5 0 7 6 5 9 0 4-4 6-9 6Z" stroke="none" />
        </G>
      </>
    ),
  },
  midnight: {
    headHeight: 66,
    head: (c) => (
      <>
        <Path d="M318 12a21 21 0 1 0 16 36 23 23 0 0 1-16-36Z" fill={c.d} />
        <Path d={`${star(264, 22, 5)}${star(240, 44, 3)}${star(346, 14, 3.5)}`} fill={c.e} />
        <Path d="M36 40 62 22 90 34 118 18" stroke={c.c} strokeWidth={1.3} strokeDasharray="3 4" fill="none" />
        <Path d={`${star(36, 40, 4.5)}${star(62, 22, 5.5)}${star(90, 34, 4)}${star(118, 18, 5)}`} fill={c.d} />
        <Circle cx={170} cy={36} r={1.5} fill={c.c} /><Circle cx={204} cy={16} r={1.5} fill={c.c} /><Circle cx={14} cy={16} r={1.5} fill={c.c} /><Circle cx={286} cy={52} r={1.5} fill={c.c} />
      </>
    ),
    footHeight: 96,
    foot: (c) => (
      <>
        <Path d="M0 66 44 34l34 24 46-38 52 44 40-24 46 30 38-20 60 28v52H0Z" fill={c.a} />
        <Path d="M124 20l-15 12.5 9 3 7-5 8 7 8-3.5ZM44 34l-9 6.5 8 1.5 4-3 6 1Z" fill={c.c} opacity={0.8} />
        <Path d="M0 82c50-16 96-14 150-4s130 6 210-10v28H0Z" fill={c.b} />
        <Path d="M282 84v-14l12-10 12 10v14Z" fill={c.a} /><Path d="M278 71l16-13 16 13" stroke={c.c} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Rect x={290} y={71} width={8} height={8} rx={1} fill={c.d} />
        <Path d="M322 86l7-22 7 22ZM336 86l5-16 5 16ZM256 88l5-16 5 16Z" fill={c.a} />
      </>
    ),
  },
  sunday: {
    headHeight: 34,
    head: (c) => (
      <>
        <Rect x={0} y={0} width={360} height={20} fill={c.a} />
        <Rect x={0} y={0} width={360} height={10} fill={c.b} opacity={0.6} />
        {Array.from({ length: 18 }, (_, i) => <Rect key={i} x={i * 20} y={0} width={10} height={20} fill={c.b} opacity={0.6} />)}
      </>
    ),
    footHeight: 104,
    foot: (c) => (
      <>
        <Path d="M0 82h360v22H0Z" fill={c.a} /><Path d="M0 82h360" stroke={c.b} strokeWidth={2} />
        <G transform="translate(278 0)">
          <Path d="M16 24c-4-5 4-8 0-14M30 22c-4-5 4-8 0-14" stroke={c.c} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.75} />
          <Ellipse cx={23} cy={86} rx={40} ry={7} fill={c.d} />
          <Path d="M46 44c14-5 20 3 16 12-3 8-13 11-21 9" stroke={c.d} strokeWidth={5} fill="none" strokeLinecap="round" />
          <Path d="M-4 38h54c1 24-7 42-18 46H14C3 80-5 62-4 38Z" fill={c.d} />
          <Ellipse cx={23} cy={38} rx={27} ry={5} fill={c.e} />
          <Path d="M4 50c1 10 4 18 9 24" stroke={c.a} strokeWidth={2.4} strokeLinecap="round" fill="none" opacity={0.7} />
        </G>
        <G transform="translate(34 56)">
          <Path d="M2 32C-8 26-6 10 8 4c10-7 32-8 44 0 14 6 17 20 8 28-4-7-12-9-20-9H22c-8 0-16 2-20 9Z" fill={c.c} />
          <Path d="M14 5c-3 6-3 12 0 18M27 1c-2 7-2 14 0 22M41 1.5c2 7 2 14 0 21.5M53 7c3 5 3 10 1 16" stroke={c.e} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.75} />
        </G>
        <G transform="translate(132 58)">
          <Path d="M3 8h26c3 3 3 5 3 8v8c0 3-1 4.5-4 4.5H4c-3 0-4-1.5-4-4.5v-8c0-3 0-5 3-8Z" fill="#C74257" />
          <Path d="M1-2h30l1.5 10h-33Z" fill={c.d} /><Path d="M5-2 4.5 8M12-2v10M20-2v10M27-2l.5 10" stroke={c.a} strokeWidth={2.2} opacity={0.75} />
          <Rect x={6} y={13} width={20} height={10} rx={2} fill={c.a} /><Path d="M11 18h10" stroke={c.e} strokeWidth={1.7} strokeLinecap="round" />
          <Path d="M4 13v9" stroke={c.a} strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />
        </G>
      </>
    ),
  },
  garden: {
    headHeight: 76,
    head: (c) => (
      <>
        <G stroke={c.c} strokeWidth={2.2} strokeLinecap="round" fill="none">
          <Path d="M360 8C318 6 300 24 268 20c-30-4-44 10-74 6M352 6c-8 20 2 34-6 68" />
        </G>
        <Path d="M300 16c-2-10 3-14 12-16 2 9-2 15-12 16ZM286 21c3 9 0 14-8 18-5-8-2-15 8-18ZM240 20c-1-8 3-12 11-13 1 8-3 13-11 13ZM224 23c2 8-1 12-8 15-4-7-1-13 8-15ZM349 40c-9-1-13-6-14-14 9 0 14 5 14 14ZM349 54c1-8 5-11 11-12v10c-2 2-6 3-11 2Z" fill={c.c} />
        <Flower x={326} y={17} r={13} petals={c.b} heart={c.d} n={6} />
        <Flower x={344} y={68} r={8} petals={c.e} heart={c.d} />
        <Flower x={262} y={24} r={8} petals={c.e} heart={c.d} turn={0.3} />
        <Circle cx={196} cy={26} r={4} fill={c.b} /><Circle cx={204} cy={20} r={2.5} fill={c.e} />
      </>
    ),
    footHeight: 78,
    foot: (c) => (
      <>
        <G stroke={c.c} strokeWidth={2.2} strokeLinecap="round" fill="none">
          <Path d="M0 66c44 6 66-14 104-8 26 4 40-6 62-4M8 70C16 50 6 36 12 8" />
        </G>
        <Path d="M66 60c2 9 9 12 17 10-1-8-8-12-17-10ZM52 64c-3-9 1-14 9-17 4 8 0 14-9 17ZM112 58c1-8 6-12 13-12 0 8-5 12-13 12ZM128 58c4 7 9 8 15 5-3-6-8-8-15-5ZM11 34c8-1 12-6 12-13-8 1-12 6-12 13ZM12 46C5 46 1 42 0 36c7 0 11 3 12 10Z" fill={c.c} />
        <Flower x={26} y={62} r={14} petals={c.e} heart={c.d} n={6} />
        <Flower x={92} y={58} r={8.5} petals={c.b} heart={c.d} turn={0.5} />
        <Circle cx={13} cy={8} r={4.5} fill={c.b} /><Circle cx={168} cy={54} r={3.5} fill={c.e} /><Circle cx={158} cy={47} r={2.5} fill={c.b} />
        <G transform="translate(300 58) rotate(-12)">
          <Ellipse cx={0} cy={0} rx={9} ry={7} fill={c.e} /><Path d="M8-3a5 5 0 0 1 0 6Z" fill={c.c} stroke={c.c} strokeWidth={3} strokeLinejoin="round" />
          <Path d="M-9 0H7" stroke={c.a} strokeWidth={1.3} /><Circle cx={-3} cy={-3.3} r={1.4} fill={c.a} /><Circle cx={-3} cy={3.3} r={1.4} fill={c.a} /><Circle cx={3} cy={-3} r={1.2} fill={c.a} />
          <Path d="M-16 6c-10 6-22 6-32 2" stroke={c.b} strokeWidth={1.5} strokeDasharray="0.1 5" strokeLinecap="round" fill="none" />
        </G>
      </>
    ),
  },
  cloud: {
    headHeight: 60,
    head: (c) => (
      <>
        <Path d="M262 50c-9 0-14-5-13-11 1-5 5-8 11-8 3-9 10-13 18-12 7 .5 12 5 14 11 9-1 15 3 15 10 0 6-5 10-12 10Z" fill={c.b} />
        <Path d="M306 34c-6 0-10-4-9-8.5.7-4 4-6 8-6 2-7 8-10 14-9 5 .7 9 4 10.5 8.5 7-.5 11 3 11 7.5s-4 7.5-9 7.5Z" fill={c.a} />
        <Path d={`${star(236, 20, 4)}${star(340, 48, 3.5)}`} fill={c.c} />
      </>
    ),
    footHeight: 104,
    foot: (c) => (
      <>
        <Path d="M0 104V74c10-14 30-16 42-4 10-20 42-22 54 0 12-12 34-10 42 4 12-8 26-6 34 4 14-14 38-12 48 2 10-16 36-20 50-2 12-20 44-22 56 0 10-8 24-8 34 0v26Z" fill={c.a} />
        <Path d="M0 104V90c12-9 26-8 36 2 12-14 38-14 48 0 14-9 32-7 42 2 16-12 42-10 52 2 14-12 36-12 48 0 12-14 40-14 52 0 14-10 32-8 40 2 12-9 28-9 42-2v8Z" fill={c.b} />
        <Path d="M86 58C116 28 150 62 178 40c14-11 28-16 44-14" stroke={c.c} strokeWidth={1.7} strokeDasharray="0.1 6" strokeLinecap="round" fill="none" />
        <Path d="M228 27 268 6 250 42l-7-12Z" fill={c.d} stroke={c.c} strokeWidth={1.6} strokeLinejoin="round" />
        <Path d="M268 6 243 30l-1 14 8-2" fill={c.e} stroke={c.c} strokeWidth={1.6} strokeLinejoin="round" />
      </>
    ),
  },
};

export interface StationeryEdgeProps {
  id: StationeryId;
  edge: 'head' | 'foot';
  /** Leave out to fill the parent's width. */
  width?: number;
}

/** Drawing along the top or bottom of a sheet. Keeps its proportions; the height follows the width. */
export const StationeryEdge = memo(function StationeryEdge({ id, edge, width }: StationeryEdgeProps) {
  const c = useTheme().stationery(id).art;
  const d = drawings[id];
  const h = edge === 'head' ? d.headHeight : d.footHeight;
  const box = `0 0 360 ${h}`;
  const art = edge === 'head' ? d.head(c) : d.foot(c);
  if (width !== undefined) return <Svg width={width} height={(width * h) / 360} viewBox={box}>{art}</Svg>;
  return (
    <View style={{ width: '100%', aspectRatio: 360 / h }}>
      <Svg width="100%" height="100%" viewBox={box}>{art}</Svg>
    </View>
  );
});

export const stationeryEdgeHeight = (id: StationeryId, edge: 'head' | 'foot', width: number): number =>
  (width * (edge === 'head' ? drawings[id].headHeight : drawings[id].footHeight)) / 360;

export interface StationerySwatchProps { id: StationeryId; width: number; height?: number }

/** A small sheet of the paper, for pickers and envelopes. */
export const StationerySwatch = memo(function StationerySwatch({ id, width, height = width * 1.32 }: StationerySwatchProps) {
  const s = useTheme().stationery(id);
  return (
    <View style={{ width, height, borderRadius: Math.max(3, width * 0.045), overflow: 'hidden', backgroundColor: s.paper, justifyContent: 'space-between' }}>
      <StationeryEdge id={id} edge="head" width={width} />
      <Svg style={{ position: 'absolute', left: width * 0.14, top: height * 0.34 }} width={width * 0.72} height={height * 0.24} viewBox="0 0 72 32" preserveAspectRatio="none">
        <Path d="M1 4H64M1 16H71M1 28H42" stroke={s.ink} strokeOpacity={0.42} strokeWidth={2.4} strokeLinecap="round" />
      </Svg>
      <StationeryEdge id={id} edge="foot" width={width} />
    </View>
  );
});
