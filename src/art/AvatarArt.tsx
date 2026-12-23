import { memo, type ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { AvatarId } from '../domain/catalog';
import { inks as k } from './inks';

/** Draws its children and their mirror image on a 96-wide sheet. */
const Twin = ({ children }: { children: ReactNode }) => (
  <>
    <G>{children}</G>
    <G transform="translate(96 0) scale(-1 1)">{children}</G>
  </>
);

const Eyes = ({ x = 37, y = 50, r = 2.8 }: { x?: number; y?: number; r?: number }) => (
  <Twin>
    <Ellipse cx={x} cy={y} rx={r * 0.9} ry={r} fill={k.ink} />
    <Circle cx={x + 0.8} cy={y - 1} r={r * 0.3} fill={k.ivory} />
  </Twin>
);

const Mouth = ({ y, w = 5, color = k.ink }: { y: number; w?: number; color?: string }) => (
  <Path
    d={`M${48 - w} ${y}Q${48 - w / 2} ${y + 3.4} 48 ${y}Q${48 + w / 2} ${y + 3.4} ${48 + w} ${y}`}
    stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" fill="none"
  />
);

const Cheeks = ({ x, y, color = k.pink, o = 0.85 }: { x: number; y: number; color?: string; o?: number }) => (
  <Twin><Ellipse cx={x} cy={y} rx={4.2} ry={2.7} fill={color} opacity={o} /></Twin>
);

/** Shoulders in a knitted jumper with a collar. */
const Jumper = ({ color, collar, top = 72 }: { color: string; collar: string; top?: number }) => (
  <>
    <Path d={`M14 100C14 ${top + 12} 28 ${top + 2} 48 ${top + 2}S82 ${top + 12} 82 100Z`} fill={color} />
    <Path d={`M33 ${top + 1}Q48 ${top + 12} 63 ${top + 1}L65 ${top + 7}Q48 ${top + 19} 31 ${top + 7}Z`} fill={collar} />
  </>
);

const fox = (
  <>
    <Path d="M14 100C14 84 28 74 48 74s34 10 34 26Z" fill={k.rust} />
    <Twin>
      <Path d="M19 46C17 34 18 22 21 13c.7-2 3-2.3 4.5-.8C32 18 39 24 44 31Z" fill={k.rust} />
      <Path d="M24 35c-.8-6-.5-11 .8-15.5C29 23 33 27 36 31Z" fill={k.bark} />
    </Twin>
    <Path d="M48 26c17 0 31 9 31 23 0 9-10 14-18 21-5 4.5-8 8-13 8s-8-3.5-13-8c-8-7-18-12-18-21 0-14 14-23 31-23Z" fill={k.rust} />
    <Path d="M17 49.5C17 58 27 63.2 35 70c5 4.5 8 8 13 8s8-3.5 13-8c8-6.8 18-12 18-20.5-9-1-17 1.5-22 7.5-3 3.6-6 5-9 5s-6-1.4-9-5c-5-6-13-8.5-22-7.5Z" fill={k.ivory} />
    <Path d="M42.5 64.5Q48 61 53.5 64.5 52.5 70 48 71 43.5 70 42.5 64.5Z" fill={k.ink} />
    <Eyes x={35.5} y={49} r={3} />
    <Path d="M26 78Q48 93 70 78l3 9Q48 103 23 87Z" fill={k.berry} />
    <Path d="M30 85.5l1 4M39 89.5l.6 4.2M48 91v4.4M57 89.5l-.6 4.2M66 85.5l-1 4" stroke={k.pink} strokeWidth={1.6} strokeLinecap="round" />
  </>
);

const bunny = (
  <>
    <Jumper color={k.violet} collar={k.lilac} top={74} />
    <Path d="M39 36C29 30 25 14 30 5c2.5-4.5 8-3.5 10 1 3.5 8 5 19 5 28Z" fill="#FFF3E6" />
    <Path d="M39 30c-5-6-7-15-5-20.5 1-2.3 3-1.5 3.8.5 2 6 3 12 3.2 19Z" fill={k.pink} />
    <Path d="M56 35c1-12 5-21 13-25 4.5-2.2 10 .8 9 5.5-.8 3.8-4.5 4.8-7 7.5-3.5 4-5 9-7 13Z" fill="#FFF3E6" />
    <Path d="M60 32c1.5-8 4.5-14 10-17 2.5-1.3 4.5.3 3 2.3-4.5 3.5-7 9-8.5 15Z" fill={k.pink} />
    <Path d="M48 31c16 0 27 11 27 25S64 80 48 80 21 70 21 56s11-25 27-25Z" fill="#FFF3E6" />
    <Eyes x={36.5} y={54} r={3} />
    <Cheeks x={30} y={62.5} />
    <Path d="M45 60.5h6Q51 64 48 64.7 45 64 45 60.5Z" fill={k.rose} />
    <Mouth y={67} w={4.5} />
    <G transform="translate(27 37)">
      <Path d="M-1 8C3 5 8 3 14 3" stroke={k.moss} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      <Path d="M8 4c0-3 2-5 5-5 .3 3-1.5 5-5 5Z" fill={k.leaf} />
      <Circle cx={-2} cy={1} r={3} fill={k.honey} /><Circle cx={-5.5} cy={5} r={3} fill={k.honey} />
      <Circle cx={-3} cy={9} r={3} fill={k.honey} /><Circle cx={2} cy={7.5} r={3} fill={k.honey} />
      <Circle cx={2} cy={3} r={3} fill={k.honey} /><Circle cx={-1.5} cy={5} r={2.3} fill={k.rust} />
    </G>
  </>
);

const bear = (
  <>
    <Jumper color={k.moss} collar={k.leaf} top={73} />
    <Twin>
      <Circle cx={25} cy={31} r={11} fill={k.clay} />
      <Circle cx={25.5} cy={32} r={5.8} fill={k.cocoa} opacity={0.65} />
    </Twin>
    <Path d="M48 23c18 0 31 12 31 28S66 78 48 78 17 67 17 51s13-28 31-28Z" fill={k.clay} />
    <Ellipse cx={48} cy={61.5} rx={15.5} ry={12.5} fill={k.cream} />
    <Path d="M42 55.5Q48 52.5 54 55.5 53.5 60.5 48 61.5 42.5 60.5 42 55.5Z" fill={k.ink} />
    <Path d="M48 61v3.5" stroke={k.ink} strokeWidth={1.7} />
    <Mouth y={64.5} />
    <Eyes x={33.5} y={48} r={3} />
    <Cheeks x={26} y={57.5} color={k.rust} o={0.4} />
    <Path d="M46 25c-2-3-1-6 1.5-7.5M50 25c0-2.5 1-4.5 3-5.5" stroke={k.cocoa} strokeWidth={1.8} strokeLinecap="round" fill="none" />
  </>
);

const cat = (
  <>
    <Path d="M16 100c0-16 13-26 32-26s32 10 32 26Z" fill={k.plum} />
    <Path d="M38 100c0-8 3-14 10-14s10 6 10 14Z" fill={k.ivory} />
    <Twin>
      <Path d="M19.5 48C17.5 36 18 24 20.5 15c.6-2.2 3-2.6 4.6-1L42 29Z" fill={k.plum} />
      <Path d="M24.5 36c-.8-5.5-.5-10 .4-14L35 31Z" fill={k.pink} />
    </Twin>
    <Path d="M48 27c18 0 30 10.5 30 26 0 15-12 25-30 25S18 68 18 53c0-15.5 12-26 30-26Z" fill={k.plum} />
    <Path d="M48 38c2.5 9 6 14 12.5 17.5 5 3 4.5 10-.5 15C57 75 53 78 48 78s-9-3-12-7.5c-5-5-5.5-12-.5-15C42 52 45.5 47 48 38Z" fill={k.ivory} />
    <Twin>
      <Ellipse cx={34} cy={51} rx={4.3} ry={4.6} fill={k.honey} />
      <Ellipse cx={34.6} cy={51} rx={2.2} ry={3.9} fill={k.ink} />
      <Circle cx={35.3} cy={49.4} r={0.9} fill={k.ivory} />
      <Path d="M27 62.5l-12-2M27.5 66l-11 2" stroke={k.mist} strokeWidth={1.3} strokeLinecap="round" />
    </Twin>
    <Path d="M45 60.5h6Q51 64 48 65 45 64 45 60.5Z" fill={k.rose} />
    <Mouth y={67} />
    <Path d="M27 76.5Q48 89 69 76.5l1.5 5.5Q48 95.5 25.5 82Z" fill={k.rust} />
    <Circle cx={48} cy={90} r={4.5} fill={k.honey} /><Path d="M45 90.5h6" stroke={k.ochre} strokeWidth={1.4} />
  </>
);

const frog = (
  <>
    <Path d="M14 100c0-16 14-25 34-25s34 9 34 25Z" fill={k.leaf} />
    <Path d="M32 100c0-9 6-15 16-15s16 6 16 15Z" fill={k.butter} />
    <Twin>
      <Circle cx={30} cy={37} r={12.5} fill={k.leaf} />
      <Circle cx={30} cy={37} r={8.3} fill={k.ivory} />
      <Circle cx={31.5} cy={38} r={5} fill={k.ink} />
      <Circle cx={33} cy={36} r={1.5} fill={k.ivory} />
    </Twin>
    <Path d="M48 38c21 0 34 9 34 21.5C82 73 67 81 48 81S14 73 14 59.5C14 47 27 38 48 38Z" fill={k.leaf} />
    <Path d="M27 61.5c5 7 12.5 10 21 10s16-3 21-10" stroke={k.ink} strokeWidth={2} strokeLinecap="round" fill="none" />
    <Cheeks x={22.5} y={64} color={k.apricot} o={0.9} />
    <Path d="M45.5 53.5v.1M50.5 53.5v.1" stroke={k.moss} strokeWidth={2} strokeLinecap="round" />
    <Path d="M48 38C40 34 37 27 38.5 18c4 .8 7 3 9.5 6.5C50.5 21 53.5 18.8 57.5 18 59 27 56 34 48 38Z" fill={k.pink} />
    <Path d="M48 38c-4.5-5-5.5-12-.0-20.5C53.5 26 52.5 33 48 38Z" fill={k.blush} />
  </>
);

const owl = (
  <>
    <Path d="M48 21c21 0 31 16 31 38 0 16-3 28-8 41H25c-5-13-8-25-8-41 0-22 10-38 31-38Z" fill={k.cocoa} />
    <Twin><Path d="M19 43C16 32 16 22 18.5 13 25 19 34 22 44 23Z" fill={k.cocoa} /></Twin>
    <Path d="M48 60c12 0 19 10 19 22 0 7-1 12-3 18H32c-2-6-3-11-3-18 0-12 7-22 19-22Z" fill={k.cream} />
    <Path d="M37 80q3 4 6 0M45 80q3 4 6 0M53 80q3 4 6 0M41 87.5q3 4 6 0M49 87.5q3 4 6 0" stroke={k.clay} strokeWidth={1.7} strokeLinecap="round" fill="none" />
    <Path d="M48 34C40 28 24 31 23 47c-.8 12 10 19 19 16 3-1 5-3 6-5 1 2 3 4 6 5 9 3 19.8-4 19-16-1-16-17-19-25-13Z" fill={k.cream} />
    <Twin>
      <Circle cx={36} cy={48} r={9.5} fill={k.ivory} stroke={k.ink} strokeWidth={2.1} />
      <Circle cx={36.8} cy={48.5} r={4} fill={k.ink} />
      <Circle cx={38.2} cy={46.9} r={1.3} fill={k.ivory} />
      <Path d="M26.5 47l-7-2" stroke={k.ink} strokeWidth={2.1} strokeLinecap="round" />
    </Twin>
    <Path d="M45.5 47.5q2.5-2 5 0" stroke={k.ink} strokeWidth={2.1} fill="none" />
    <Path d="M44 55.5h8L48 64.5Z" fill={k.honey} stroke={k.honey} strokeWidth={1.5} strokeLinejoin="round" />
  </>
);

const otter = (
  <>
    <Path d="M20 100c0-18 10-28 28-28s28 10 28 28Z" fill="#96694D" />
    <Twin><Circle cx={24.5} cy={38} r={6.5} fill="#96694D" /><Circle cx={25} cy={38.5} r={3.2} fill={k.bark} opacity={0.6} /></Twin>
    <Path d="M48 23c17 0 27 12 27 27S65 76 48 76 21 65 21 50s10-27 27-27Z" fill="#96694D" />
    <Path d="M48 48c5 0 7 3 12 4.5 7 2 9 8 5 14C61 72 55 76 48 76s-13-4-17-9.5c-4-6-2-12 5-14C41 51 43 48 48 48Z" fill={k.cream} />
    <Path d="M41.5 52.5Q48 48 54.5 52.5 54 59 48 60 42 59 41.5 52.5Z" fill={k.ink} />
    <Path d="M48 60v3" stroke={k.ink} strokeWidth={1.7} />
    <Mouth y={63} />
    <Eyes x={34} y={45.5} r={3} />
    <Twin><Path d="M31 60l-10.5-2M31 63.5l-10 1.5" stroke={k.bark} strokeWidth={1.2} strokeLinecap="round" /></Twin>
    <Rect x={29} y={76} width={38} height={25} rx={2.5} fill={k.ivory} />
    <Path d="M29.5 77.5 46 89.5q2 1.4 4 0L66.5 77.5" stroke={k.mist} strokeWidth={1.8} fill="none" />
    <Circle cx={48} cy={89.5} r={4} fill={k.berry} />
    <Twin><Path d="M22 90c0-5 4-7.5 8-6.5 3 .8 4 4 2 6.5-2.5 3-10 4-10 0Z" fill="#7F563E" /></Twin>
  </>
);

const hedgehog = (
  <>
    <Path d="M48 14l5 6 7-4 3 7 8-1 0 8 8 2-2 8 7 4-4 7 5 6-6 5 3 8-7 3 1 8-8 1-1 8-8-1-4 7-7-4-7 4-4-7-8 1-1-8-8-1 1-8-7-3 3-8-6-5 5-6-4-7 7-4-2-8 8-2 0-8 8 1 3-7 7 4Z" fill={k.bark} stroke={k.bark} strokeWidth={3} strokeLinejoin="round" />
    <Path d="M34 28l1.5 5M44 24l1 5M55 24.5l-1.5 5M64 30l-2 4.5M26 38l3.5 3M71 40l-4 2.5" stroke={k.clay} strokeWidth={2} strokeLinecap="round" />
    <Path d="M48 42c-4-6-12-6-17-1-6 6-6 14-6 20 0 13 10 22 23 22s23-9 23-22c0-6 0-14-6-20-5-5-13-5-17 1Z" fill={k.cream} />
    <Eyes x={37} y={57} r={3.1} />
    <Cheeks x={31} y={65.5} color={k.apricot} />
    <Ellipse cx={48} cy={65} rx={4.3} ry={3.4} fill={k.ink} />
    <Mouth y={70.5} w={4.5} />
    <G transform="translate(61 20) rotate(18)">
      <Path d="M0 8C-1 1 4-4 12-5c1 7-3 13-12 13Z" fill={k.leaf} /><Path d="M1 7 9-2" stroke={k.moss} strokeWidth={1.3} />
      <Circle cx={-3} cy={8} r={3.8} fill={k.berry} /><Circle cx={2} cy={12} r={3.8} fill={k.rose} />
    </G>
  </>
);

const tulip = (
  <>
    <Path d="M48 48c-1 16-1 34 0 52" stroke={k.moss} strokeWidth={3.6} fill="none" />
    <Path d="M47 98C30 92 20 76 19 58c13 4 25 18 28 40Z" fill={k.leaf} />
    <Path d="M49 98c4-20 14-31 28-35-1 16-11 29-28 35Z" fill={k.moss} />
    <Path d="M22 62c9 9 18 20 24 34" stroke={k.mint} strokeWidth={1.5} fill="none" strokeLinecap="round" />
    <Path d="M48 58C32 58 25 46 28 21c.2-1.8 2-2.3 3.3-1.2L48 34l16.7-14.2C66 18.7 67.8 19.2 68 21c3 25-4 37-20 37Z" fill={k.rose} />
    <Path d="M48 58C35 52 33 32 46 14.5c1-1.3 3-1.3 4 0C63 32 61 52 48 58Z" fill={k.apricot} />
    <Path d="M48 24c-4 9-4.5 19-1.5 27M53 32c1 6 .5 11-1.5 16" stroke={k.rust} strokeWidth={1.5} strokeLinecap="round" fill="none" opacity={0.75} />
    <Path d="M31 27c0 9 1.5 16 5.5 21" stroke={k.blush} strokeWidth={1.7} strokeLinecap="round" fill="none" opacity={0.8} />
  </>
);

const mushroom = (
  <>
    <Path d="M0 100V88c14-7 30-9 48-9s34 2 48 9v12Z" fill={k.leaf} />
    <Path d="M39 50h18c-1 12 1 22 5 31 2 5-28 5-26 0 3.5-9 4.5-19 3-31Z" fill={k.ivory} />
    <Path d="M52 56c0 10 1 17 4 25" stroke={k.mist} strokeWidth={2} fill="none" strokeLinecap="round" />
    <Path d="M36 56q12 6.5 24 0l1 4q-13 9-26 0Z" fill={k.cream} />
    <Path d="M48 14c21 0 34 15 35 33 .2 4-3 6-7 6.5-18 2.5-38 2.5-56 0-4-.5-7.2-2.5-7-6.5 1-18 14-33 35-33Z" fill={k.berry} />
    <Path d="M20 53.5c18 2.5 38 2.5 56 0-6-4-16-6-28-6s-22 2-28 6Z" fill={k.pink} />
    <Circle cx={36} cy={27} r={5.5} fill={k.ivory} /><Circle cx={57} cy={24} r={3.8} fill={k.ivory} />
    <Circle cx={67} cy={38} r={5} fill={k.ivory} /><Circle cx={48} cy={39} r={3.5} fill={k.ivory} /><Circle cx={25} cy={41} r={3.6} fill={k.ivory} />
    <G transform="translate(73 84)">
      <Path d="M-3.5-13h7c0 5 0 9 1.5 14h-10c1.5-5 1.5-9 1.5-14Z" fill={k.ivory} />
      <Path d="M0-25c8 0 12 6 12 12h-24c0-6 4-12 12-12Z" fill={k.honey} />
    </G>
    <Path d="M14 92l-2-9M20 90l1-8M27 91l3-6" stroke={k.moss} strokeWidth={2} strokeLinecap="round" />
  </>
);

const cloud = (
  <>
    <Circle cx={64} cy={33} r={15.5} fill={k.honey} />
    <Path d="M64 9.5v-4M81 16.5l3-3M88 33.5h4M81 50l3 3M47 16.5l-3-3" stroke={k.honey} strokeWidth={2.6} strokeLinecap="round" />
    <Path d="M27 70C15 70 9 62 10 53.5 11 45 18 41 25 41c3-11 12-17 22-16 9 1 15.5 7 17.5 15C76 39 84 46 84 55c0 9-7 15-17 15Z" fill={k.ivory} />
    <Path d="M27 70C15 70 9 62 10 53.5c7 8 17 10.5 28 9.5 9-.8 14 1.5 21 1 10-.7 19-3 25-9 0 9-7 15-17 15Z" fill={k.lilac} opacity={0.55} />
    <Path d="M30 78l-2.5 6M46 80l-2.5 6M62 78l-2.5 6M38 88l-2 4.5M54 88l-2 4.5" stroke={k.blue} strokeWidth={2.8} strokeLinecap="round" />
  </>
);

const teapot = (
  <>
    <Path d="M0 100V82h96v18Z" fill={k.cream} />
    <Path d="M0 82h96" stroke={k.clay} strokeWidth={1.5} opacity={0.5} />
    <Path d="M67 46c14-6 20 2 18 11-2 10-11 15-20 14" stroke={k.blue} strokeWidth={5.5} fill="none" strokeLinecap="round" />
    <Path d="M27 62C17 61 16 50 9 45c3-3 7-3 10-1 5 3 6 8 11 8Z" fill={k.blue} />
    <Path d="M46 36c18 0 26 10 26 24 0 12-7 21-16 23H36c-9-2-16-11-16-23 0-14 8-24 26-24Z" fill={k.blue} />
    <Path d="M31 38c3-6 8-8.5 15-8.5S58 32 61 38c-9 3-21 3-30 0Z" fill="#658A99" />
    <Circle cx={46} cy={27} r={3.8} fill={k.honey} />
    <Path d="M35 83h22l2 4H33Z" fill="#658A99" />
    <G transform="translate(46 60)">
      <Path d="M-13 10C-6 8-1 3 0-3M0 3c5 0 9 2 12 6" stroke={k.ivory} strokeWidth={1.8} fill="none" strokeLinecap="round" />
      <Path d="M-9 8.5c-1-4 1-6.5 5-7 .5 4-1 6.5-5 7ZM7 5.5c0-3.5 2-5.5 5.5-5.5.2 3.5-1.5 5.5-5.5 5.5Z" fill={k.ivory} />
      <Circle cx={0} cy={-8.5} r={3.3} fill={k.ivory} /><Circle cx={4.5} cy={-5} r={3.3} fill={k.ivory} />
      <Circle cx={2.8} cy={0} r={3.3} fill={k.ivory} /><Circle cx={-2.8} cy={0} r={3.3} fill={k.ivory} />
      <Circle cx={-4.5} cy={-5} r={3.3} fill={k.ivory} /><Circle cx={0} cy={-3.8} r={2.4} fill={k.honey} />
    </G>
    <Path d="M10 37c-3-4 3-6 0-10s2-6 0-9" stroke={k.mist} strokeWidth={2.3} strokeLinecap="round" fill="none" />
  </>
);

const scenes: Record<AvatarId, { ground: string; name: string; art: ReactNode }> = {
  fox: { ground: k.butter, name: 'Fox', art: fox },
  bunny: { ground: k.mint, name: 'Bunny', art: bunny },
  bear: { ground: k.peach, name: 'Bear', art: bear },
  cat: { ground: k.lavender, name: 'Cat', art: cat },
  frog: { ground: k.sky, name: 'Frog', art: frog },
  owl: { ground: k.blush, name: 'Owl', art: owl },
  otter: { ground: k.sky, name: 'Otter', art: otter },
  hedgehog: { ground: k.butter, name: 'Hedgehog', art: hedgehog },
  tulip: { ground: k.butter, name: 'Tulip', art: tulip },
  mushroom: { ground: k.sage, name: 'Mushroom', art: mushroom },
  cloud: { ground: k.sky, name: 'Cloud', art: cloud },
  teapot: { ground: k.peach, name: 'Teapot', art: teapot },
};

export const avatarName = (id: AvatarId): string => scenes[id].name;

/** The character alone on a 96 by 96 grid, for use inside another `<Svg>`. */
export const AvatarFigure = ({ id }: { id: AvatarId }) => <>{scenes[id].art}</>;

export interface AvatarArtProps {
  id: AvatarId;
  size?: number;
  /** Backdrop; defaults to the character's own colour. */
  ground?: string | undefined;
}

export const AvatarArt = memo(function AvatarArt({ id, size = 48, ground }: AvatarArtProps) {
  const s = scenes[id];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: ground ?? s.ground }}>
      <Svg width={size} height={size} viewBox="0 0 96 96">{s.art}</Svg>
    </View>
  );
});
