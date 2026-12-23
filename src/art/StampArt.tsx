import { memo, type ReactNode } from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { StampId } from '../domain/catalog';
import { useTheme } from '../ui/theme';
import { inks as k, rosettePath } from './inks';

/** Width to height of every stamp. */
export const STAMP_RATIO = 72 / 88;

/** 9 by 11 perforations around a 72 by 88 sheet. */
const PERFORATED = (() => {
  const r = 2.3;
  let d = 'M0 0';
  for (let x = 4; x < 72; x += 8) d += `H${x - r}A${r} ${r} 0 0 0 ${x + r} 0`;
  d += 'H72';
  for (let y = 4; y < 88; y += 8) d += `V${y - r}A${r} ${r} 0 0 0 72 ${y + r}`;
  d += 'V88';
  for (let x = 68; x > 0; x -= 8) d += `H${x + r}A${r} ${r} 0 0 0 ${x - r} 88`;
  d += 'H0';
  for (let y = 84; y > 0; y -= 8) d += `V${y + r}A${r} ${r} 0 0 0 0 ${y - r}`;
  return `${d}Z`;
})();

/** Maps a colour; in the locked variant every colour becomes one of three close greys. */
type Ink = (hex: string) => string;

interface Scene {
  ground: string;
  frame: string;
  /** Landscape behind the subject; not shown while locked. */
  back?: ReactNode;
  subject: (c: Ink) => ReactNode;
}

const Star = ({ x, y, r = 1.6, fill = k.butter }: { x: number; y: number; r?: number; fill?: string }) => (
  <Path d={`M${x} ${y - r * 1.7}Q${x + r * 0.28} ${y - r * 0.28} ${x + r * 1.7} ${y}Q${x + r * 0.28} ${y + r * 0.28} ${x} ${y + r * 1.7}Q${x - r * 0.28} ${y + r * 0.28} ${x - r * 1.7} ${y}Q${x - r * 0.28} ${y - r * 0.28} ${x} ${y - r * 1.7}Z`} fill={fill} />
);

const scenes: Record<StampId, Scene> = {
  heart: {
    ground: k.peach, frame: k.rust,
    back: (
      <Path d="M8 20h56M8 32h56M8 44h56M8 56h56M8 68h56M20 8v72M32 8v72M44 8v72M56 8v72" stroke={k.ivory} strokeWidth={1.2} opacity={0.75} />
    ),
    subject: (c) => (
      <>
        <Path d="M36 65C22 55.5 14.5 47.5 14.5 38c0-7 5-11.5 11-11.5 4.5 0 8.3 2.3 10.5 6.5 2.2-4.2 6-6.5 10.5-6.5 6 0 11 4.5 11 11.5C57.5 47.5 50 55.5 36 65Z" fill={c(k.berry)} />
        <Path d="M36 60.5C24.5 52.5 18.5 46 18.5 38.5c0-5 3.2-8 7.3-8 4.5 0 7.7 2.8 10.2 8.5 2.5-5.7 5.7-8.5 10.2-8.5 4.1 0 7.3 3 7.3 8 0 7.5-6 14-17.5 22Z" stroke={c(k.pink)} strokeWidth={1.4} strokeDasharray="2.6 2.4" strokeLinecap="round" fill="none" />
        <Path d="M36 55V43M36 49.5c-4.5 0-6.5-2.3-7-5.8 4.3-.2 6.7 1.7 7 5.8ZM36 47c0-4 2.4-6 6.5-6-.2 3.9-2.3 6-6.5 6Z" fill={c(k.butter)} stroke={c(k.butter)} strokeWidth={1.1} strokeLinejoin="round" />
      </>
    ),
  },
  sprout: {
    ground: k.butter, frame: k.moss,
    back: (
      <>
        <Circle cx={50} cy={23} r={7.5} fill={k.apricot} />
        <Path d="M8 66c9-3 18-4 28-4s19 1 28 4v14H8Z" fill={k.clay} />
        <Path d="M15 71h3M25 75h3M43 72h3M53 76h3M34 77h2" stroke={k.cocoa} strokeWidth={1.5} strokeLinecap="round" />
      </>
    ),
    subject: (c) => (
      <>
        <Path d="M26 64c2-5 6-7 10-7s8 2 10 7Z" fill={c(k.cocoa)} />
        <Path d="M36 60c-.8-9-.6-16 0-23" stroke={c(k.moss)} strokeWidth={2.6} strokeLinecap="round" fill="none" />
        <Path d="M36 45C23 46 15 39 14.5 27 27 26.5 35.5 33 36 45Z" fill={c(k.leaf)} />
        <Path d="M36 39c-.5-11 6.5-18 19-18.5C55 32 48 39 36 39Z" fill={c(k.moss)} />
        <Path d="M20 31c6 3 11 7 14.5 12.5M50.5 25C45 28 40.5 32 37.5 37.5" stroke={c(k.sage)} strokeWidth={1.3} strokeLinecap="round" fill="none" />
      </>
    ),
  },
  moon: {
    ground: k.dusk, frame: k.lilac,
    back: (
      <>
        <Star x={17} y={20} r={2} /><Star x={55} y={18} r={1.6} fill={k.ivory} /><Star x={52} y={57} r={1.5} fill={k.ivory} />
        <Path d="M8 68c6-5 13-6 19-2 5-6 14-7 20-1 6-3 12-2 17 2v13H8Z" fill={k.violet} />
        <Path d="M8 74c8-4 15-4 22 0 8-4 19-4 34 0v6H8Z" fill={k.lilac} />
      </>
    ),
    subject: (c) => (
      <>
        <Circle cx={35} cy={40} r={18.5} fill={c(k.butter)} />
        <Path d="M35 21.5a18.5 18.5 0 1 1-13.6 31C33 55 45 46 43.5 33 43 28 40 24 35 21.5Z" fill={c(k.honey)} opacity={0.55} />
        <Circle cx={28} cy={33} r={3} fill={c(k.honey)} opacity={0.7} /><Circle cx={35.5} cy={44} r={2} fill={c(k.honey)} opacity={0.8} />
        <Path d="M24 42q2.2 2 4.4 0M33.5 38.5q2.2 2 4.4 0M29 47.5q2 1.7 4 .3" stroke={c(k.cocoa)} strokeWidth={1.3} strokeLinecap="round" fill="none" />
      </>
    ),
  },
  crane: {
    ground: k.sky, frame: k.blue,
    back: (
      <>
        <Circle cx={52} cy={23} r={7.5} fill={k.honey} />
        <Path d="M8 28c3-4 8-4 10-1 4-1 6 1 6 4H8Z" fill={k.ivory} />
        <Path d="M8 70c4-4 8-4 12 0 4-4 8-4 12 0 4-4 8-4 12 0 4-4 8-4 12 0 3-3 5.5-3.7 8-2.5V80H8Z" fill={k.blue} />
        <Path d="M8 76c4-3 8-3 12 0 4-3 8-3 12 0 4-3 8-3 12 0 4-3 8-3 12 0 3-2 5.5-2.5 8-1.5V80H8Z" fill={k.ivory} opacity={0.6} />
      </>
    ),
    subject: (c) => (
      <>
        <Path d="M27 50 43.5 19 47 50Z" fill={c('#9C3F2B')} />
        <Path d="M39 57 62 32.5 48 57.5 36 64Z" fill={c(k.rust)} />
        <Path d="M33 57 13.5 32 24 57.5 36 64Z" fill={c(k.rust)} />
        <Path d="M13.5 32 8.8 42.5 18.2 38Z" fill={c('#9C3F2B')} />
        <Path d="M24 57.5 36 46 48 57.5 36 67Z" fill={c(k.apricot)} />
        <Path d="M36 46 48 57.5 36 67Z" fill={c(k.rust)} />
        <Path d="M23.5 56 29.5 16.5 45.5 55 35 60Z" fill={c(k.apricot)} />
        <Path d="M29.5 16.5 45.5 55 35 60Z" fill={c('#F6C7A8')} />
        <Path d="M29.5 16.5 35 60" stroke={c(k.rust)} strokeWidth={0.9} />
        <Path d="M36 38v.1M33.5 47v.1M39.5 47v.1M37 54v.1" stroke={c(k.berry)} strokeWidth={2.4} strokeLinecap="round" />
      </>
    ),
  },
  strawberry: {
    ground: k.sage, frame: k.rose,
    back: (
      <>
        <Path d="M12 78c-1-10 2-18 8-23M60 78c2-9 0-17-5-22" stroke={k.leaf} strokeWidth={1.7} fill="none" strokeLinecap="round" />
        <G transform="translate(18 53)"><Path d={rosettePath(0, 0, 5, 2.2, 5)} fill={k.ivory} /><Circle r={1.9} fill={k.honey} /></G>
        <G transform="translate(56 67)"><Path d={rosettePath(0, 0, 5, 1.9, 4.3, 0.4)} fill={k.ivory} /><Circle r={1.6} fill={k.honey} /></G>
      </>
    ),
    subject: (c) => (
      <>
        <Path d="M36 67C25 62 17.5 48 18.5 37.5 19 32 24 29.5 30 30.5q6 1.2 12 0c6-1 11 1.5 11.5 7C54.5 48 47 62 36 67Z" fill={c('#C74257')} />
        <Path d="M22 38c0 8 3.5 15.5 8.5 21" stroke={c(k.pink)} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.7} />
        <Path d="M28 41v1.8M36 39.5v1.8M44 41v1.8M32 47.5v1.8M40 47.5v1.8M47.5 48v1.6M36 54.5v1.8M43 55v1.6M29.5 54v1.6" stroke={c(k.butter)} strokeWidth={1.7} strokeLinecap="round" />
        <Path d="M36 33.5c-3 2.5-6.5 4-10 3.5 1.5-2 2-3.3 2-4.5-3.5.3-6.5-.5-9-3 5-3 10-3.5 14-1.5 0-3 1-6.5 4.5-9.5l2 1.2c-2 2.8-2.5 5.5-2.3 8.3 4-2 9-1.5 14 1.5-2.5 2.5-5.5 3.3-9 3 0 1.2.5 2.5 2 4.5-3.5.5-5.7-1-8.2-3.5Z" fill={c(k.moss)} />
      </>
    ),
  },
  cat: {
    ground: k.lavender, frame: k.violet,
    back: (
      <>
        <Rect x={16} y={15} width={40} height={35} fill={k.dusk} />
        <Star x={24} y={24} r={1.4} /><Star x={47} y={21} r={1.7} /><Star x={38} y={29} r={1.1} fill={k.ivory} />
        <Path d="M16 15h40v35H16ZM36 15v35" stroke={k.ivory} strokeWidth={2.4} fill="none" />
        <Path d="M8 62h56v18H8Z" fill={k.lilac} /><Path d="M8 62h56" stroke={k.violet} strokeWidth={1.5} />
      </>
    ),
    subject: (c) => (
      <>
        <Ellipse cx={36} cy={67.5} rx={25} ry={6.5} fill={c(k.berry)} />
        <Path d="M12.5 61C12 48 22 39.5 36 39.5S60 48 59.5 61c-.2 5-10 7-23.5 7s-23.3-2-23.5-7Z" fill={c(k.apricot)} />
        <Path d="M58 55c4 7-1 13.5-12 13.5-8 0-16-.5-22-1.5-2.5-.5-2-4 .5-4 11 .8 22 1 29-3Z" fill={c(k.rust)} />
        <Path d="M15.5 47.5l-.5-9.5 6.5 4.5q4.5-1 8.5.2l7-4-.7 10c1.2 9-3.8 14.8-11 14.8S13.5 57 15.5 47.5Z" fill={c('#F4BA97')} />
        <Path d="M19.5 53q2.2 2.2 4.4 0M28.5 53q2.2 2.2 4.4 0M24.7 57.5q1.3 1.3 2.7 0" stroke={c(k.bark)} strokeWidth={1.3} strokeLinecap="round" fill="none" />
        <Path d="M43 42.5c1.5 2.5 1.7 4.5 1.2 7M49.5 45c1.2 2.3 1.3 4 .8 6M55 49.5c.7 1.7.7 3 .4 4.5M25.5 43v4" stroke={c(k.rust)} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      </>
    ),
  },
  teacup: {
    ground: k.blush, frame: k.berry,
    back: (
      <>
        <Path d="M8 63h56v17H8Z" fill={k.ivory} />
        <Path d="M8 63h56v4H8ZM8 71h56v4H8Z" fill={k.pink} opacity={0.7} /><Path d="M14 63h4v17h-4ZM24 63h4v17h-4ZM34 63h4v17h-4ZM44 63h4v17h-4ZM54 63h4v17h-4Z" fill={k.pink} opacity={0.5} />
      </>
    ),
    subject: (c) => (
      <>
        <Path d="M27 31c-3-3.5 3-6 0-10M36 29c-3-3.5 3-6 0-10M45 31c-3-3.5 3-6 0-10" stroke={c(k.rose)} strokeWidth={1.8} strokeLinecap="round" fill="none" />
        <Ellipse cx={35} cy={66} rx={23} ry={4.2} fill={c(k.blue)} />
        <Ellipse cx={35} cy={65} rx={16} ry={2} fill={c(k.sky)} />
        <Path d="M51 42c8-3 12 2 10 7.5-2 5-8 7-13 6" stroke={c(k.blue)} strokeWidth={3} fill="none" strokeLinecap="round" />
        <Path d="M17 38h36c.8 14-5 26-13 27H30c-8-1-13.8-13-13-27Z" fill={c(k.ivory)} />
        <Path d="M17 38h36c0 2.2 0 4-.4 6H17.4c-.4-2-.4-3.8-.4-6Z" fill={c(k.blue)} />
        <Ellipse cx={35} cy={38} rx={18} ry={3.3} fill={c(k.clay)} />
        <Path d="M35 49.5c0 4 .2 7 0 10.5M35 55c-3.5 0-5.2-1.6-5.5-4.6 3.5-.1 5.3 1.4 5.5 4.6ZM35 57c0-3 1.7-4.7 5.2-4.6-.2 3-1.7 4.6-5.2 4.6Z" fill={c(k.leaf)} stroke={c(k.leaf)} strokeWidth={0.9} />
      </>
    ),
  },
  firefly: {
    ground: '#34503F', frame: k.honey,
    back: (
      <>
        <Path d="M8 80V62c4 3 6 9 7 18ZM17 80c0-10-2-18-6-24 6 4 9 13 10 24ZM64 80V58c-5 5-8 12-9 22ZM52 80c0-8 1-14 5-20-5 3-9 11-9 20Z" fill="#5C8460" />
        <Circle cx={18} cy={24} r={1.7} fill={k.butter} /><Circle cx={55} cy={49} r={1.5} fill={k.butter} /><Circle cx={50} cy={18} r={1.2} fill={k.butter} /><Circle cx={16} cy={46} r={1.2} fill={k.butter} />
        <Circle cx={37} cy={52} r={20} fill={k.honey} opacity={0.16} /><Circle cx={37} cy={53} r={14} fill={k.honey} opacity={0.22} />
      </>
    ),
    subject: (c) => (
      <>
        <Path d="M33 24c-2-4-5-6-9-6M39 24c2-4 5-6 9-6" stroke={c(k.butter)} strokeWidth={1.5} strokeLinecap="round" fill="none" />
        <Path d="M31 36C20 30 12 32 11 38c-.7 5 8 10 20 6ZM41 36c11-6 19-4 20 2 .7 5-8 10-20 6Z" fill={c(k.sky)} opacity={0.92} />
        <Path d="M29 45h14c1.5 8-1 18.5-7 18.5S27.5 53 29 45Z" fill={c(k.honey)} />
        <Path d="M28.7 51h14.6M29.8 57h12.4" stroke={c(k.ochre)} strokeWidth={1.5} />
        <Path d="M36 29c5.5 0 8 4 8 9.5V46H28v-7.5c0-5.5 2.5-9.5 8-9.5Z" fill={c(k.bark)} />
        <Circle cx={36} cy={26.5} r={6.5} fill={c(k.bark)} />
        <Path d="M36 32v14" stroke={c(k.clay)} strokeWidth={1.2} />
        <Path d="M32.3 26.8q1.4 1.5 2.8 0M37 26.8q1.4 1.5 2.8 0" stroke={c(k.butter)} strokeWidth={1.2} strokeLinecap="round" fill="none" />
      </>
    ),
  },
  wildflower: {
    ground: '#FBF1DC', frame: k.leaf,
    back: <Path d="M8 80c8-7 17-10 28-10s20 3 28 10Z" fill={k.mint} />,
    subject: (c) => (
      <>
        <Path d="M36 76c-1-13-1-24 0-34M36 70c-7-7-12-15-14-26M36 66c6-6 11-13 13.5-22" stroke={c(k.moss)} strokeWidth={1.8} strokeLinecap="round" fill="none" />
        <Path d="M35 69c-8 1-13-2-16-8 8-1 13 2 16 8ZM37 72c7 0 12-3 14-9-7 0-12 3-14 9Z" fill={c(k.leaf)} />
        <Path d={rosettePath(36, 31, 8, 5, 11.5)} fill={c(k.violet)} /><Circle cx={36} cy={31} r={4.3} fill={c(k.honey)} />
        <Path d={rosettePath(20, 41, 6, 3, 7.4, 0.3)} fill={c(k.rust)} /><Circle cx={20} cy={41} r={2.6} fill={c(k.bark)} />
        <Path d="M49.5 47c-5 0-7.5-4-7-10.5l3.5 2.8 3.5-4.3 3.5 4.3 3.5-2.8C57 43 54.5 47 49.5 47Z" fill={c(k.rose)} />
        <Path d="M27 60c-1-5-1-8 .5-12M44.5 64c2-3 4.5-5 8-6.5" stroke={c(k.leaf)} strokeWidth={1.3} strokeLinecap="round" fill="none" />
        <Circle cx={27.7} cy={46.5} r={2} fill={c(k.blue)} /><Circle cx={53.5} cy={56.5} r={2} fill={c(k.blue)} />
      </>
    ),
  },
  crescent: {
    ground: '#243352', frame: k.honey,
    back: (
      <>
        <Path d="M36 8v0M8 44c8-20 20-32 40-36h16v9C40 20 20 36 8 60Z" fill="#2F4268" />
        <Star x={49} y={28} r={2.5} /><Star x={56} y={42} r={1.5} fill={k.ivory} /><Star x={17} y={19} r={1.5} fill={k.ivory} /><Star x={44} y={42} r={1.2} fill={k.ivory} />
        <Path d="M8 66l12-11 9 8 11-13 12 12 12-6v24H8Z" fill="#3F5680" />
        <Path d="M8 80v-7c10-5 20-5 29-1 9-4 18-4 27 0v8Z" fill="#5F789F" />
      </>
    ),
    subject: (c) => (
      <>
        <Path d="M34 16.5C20 18 12.5 29 14.5 40.5 16.5 52 27 58.5 38 56c4.5-1 8-3.3 10.5-6.5C37 51.5 28 46 26 36.5 24.5 29 27.5 21 34 16.5Z" fill={c(k.butter)} />
        <Path d="M22.5 26.5c-4 5-5 10.5-3 16.5M24 49c3 2.5 6.5 3.8 10 3.8" stroke={c(k.honey)} strokeWidth={1.5} strokeLinecap="round" fill="none" />
        <Path d="M43 48.5v7" stroke={c(k.butter)} strokeWidth={1} />
        <Path d="M43 54.5l1.9 3.9 4.2.6-3 3 .7 4.2-3.8-2-3.8 2 .7-4.2-3-3 4.2-.6Z" fill={c(k.honey)} stroke={c(k.honey)} strokeWidth={1} strokeLinejoin="round" />
      </>
    ),
  },
  planet: {
    ground: '#3B2A45', frame: k.apricot,
    back: (
      <>
        <Star x={18} y={18} r={1.9} /><Star x={53} y={22} r={1.4} fill={k.ivory} /><Star x={16} y={62} r={1.3} fill={k.ivory} /><Star x={56} y={64} r={2} />
        <Circle cx={27} cy={71} r={2.7} fill={k.lilac} /><Path d="M46 14l-5 5" stroke={k.butter} strokeWidth={1.3} strokeLinecap="round" />
        <Circle cx={12.5} cy={36} r={0.9} fill={k.ivory} /><Circle cx={60} cy={48} r={0.9} fill={k.ivory} /><Circle cx={44} cy={73} r={0.9} fill={k.ivory} />
      </>
    ),
    subject: (c) => (
      <G transform="rotate(-20 36 43)">
        <Path d="M13 43c0-4.5 10.3-8 23-8s23 3.5 23 8" stroke={c(k.butter)} strokeWidth={3} fill="none" />
        <Circle cx={36} cy={43} r={16} fill={c(k.apricot)} />
        <Path d="M22 35.5c8 2.5 20 2.5 28 0a16 16 0 0 1 1.7 4.3c-9 2.7-22.4 2.7-31.4 0a16 16 0 0 1 1.7-4.3Z" fill={c(k.rust)} opacity={0.75} />
        <Path d="M22.6 52c8 2 18.8 2 26.8 0a16 16 0 0 1-4.6 4.4c-5.5 1-12.1 1-17.6 0a16 16 0 0 1-4.6-4.4Z" fill={c(k.rust)} opacity={0.6} />
        <Path d="M13 43c0 4.5 10.3 8 23 8s23-3.5 23-8" stroke={c(k.butter)} strokeWidth={3} fill="none" strokeLinecap="round" />
        <Path d="M27 34c1.5-2 3.5-3.3 6-3.8" stroke={c(k.ivory)} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      </G>
    ),
  },
  golden: {
    ground: k.berry, frame: k.honey,
    back: (
      <>
        <G opacity={0.35}>
          {Array.from({ length: 16 }, (_, i) => (
            <Path key={i} d="M36 43 33.9 16.5h4.2Z" fill={k.rose} transform={`rotate(${i * 22.5} 36 43)`} />
          ))}
        </G>
        <Path d="M17 71c5-1 9-3.5 11-8M55 71c-5-1-9-3.5-11-8" stroke={k.honey} strokeWidth={1.4} strokeLinecap="round" fill="none" />
        <Path d="M19 70c-1-3 0-5 3-6 1 3 0 5-3 6ZM25 67c-1.5-2.5-1-4.7 1.7-6.3C28 63 27.5 65.5 25 67ZM53 70c1-3 0-5-3-6-1 3 0 5 3 6ZM47 67c1.5-2.5 1-4.7-1.7-6.3C44 63 44.5 65.5 47 67Z" fill={k.honey} />
        <Star x={18} y={20} r={1.9} /><Star x={54} y={20} r={1.9} /><Star x={36} y={17} r={2.6} />
      </>
    ),
    subject: (c) => (
      <>
        <Rect x={15} y={29} width={42} height={29} rx={2.5} fill={c(k.honey)} />
        <Path d="M15.5 57 33.5 43h5l18 14q-.7 1-2 1h-37q-1.3 0-2-1Z" fill={c('#F3CF80')} />
        <Path d="M15.5 30 34 45.5q2 1.6 4 0L56.5 30q-.7-1-2-1h-37q-1.3 0-2 1Z" fill={c(k.butter)} />
        <Path d="M15.5 30 34 45.5q2 1.6 4 0L56.5 30M15.5 57 31 45M56.5 57 41 45" stroke={c(k.ochre)} strokeWidth={1.2} fill="none" strokeLinecap="round" />
        <Path d={rosettePath(36, 45.5, 6, 3.7, 6.2)} fill={c(k.berry)} />
        <Circle cx={36} cy={45.5} r={1.9} fill={c(k.butter)} />
      </>
    ),
  },
};

/** The subject alone on the 72 by 88 grid, for use inside another `<Svg>`. */
export const StampFigure = ({ id }: { id: StampId }) => <>{scenes[id].subject((h) => h)}</>;

export interface StampArtProps {
  id: StampId;
  /** Width; the height follows (88:72). */
  size?: number;
  /** Shows only the outline of the subject on blank paper. */
  locked?: boolean;
}

/** The shape of a stamp, to lay under one that is lifted off the page. A box shadow would fill the perforations. */
export const StampShadow = ({ size }: { size: number }) => (
  <Svg width={size} height={size / STAMP_RATIO} viewBox="0 0 72 88">
    <Path d={PERFORATED} fill={k.ink} opacity={0.12} />
  </Svg>
);

/** A tiny postage stamp with a perforated edge. */
export const StampArt = memo(function StampArt({ id, size = 56, locked = false }: StampArtProps) {
  const { isDark } = useTheme();
  const s = scenes[id];
  const shape = isDark ? '#6B5863' : '#CDB9AD';
  const shade = (hex: string) => {
    const sum = [1, 3, 5].reduce((t, i) => t + parseInt(hex.slice(i, i + 2), 16), 0);
    return sum > 560 ? (isDark ? '#7A6671' : '#DBCABF') : sum > 330 ? shape : isDark ? '#5B4954' : '#BCA698';
  };
  return (
    <Svg width={size} height={size / STAMP_RATIO} viewBox="0 0 72 88">
      {locked ? (
        <>
          <Path d={PERFORATED} fill={isDark ? '#3A2C35' : '#EFE2D4'} />
          <Rect x={8} y={8} width={56} height={72} fill="none" stroke={shape} strokeWidth={1.3} strokeDasharray="3 3" />
          {s.subject(shade)}
        </>
      ) : (
        <>
          <Path d={PERFORATED} fill={k.paper} />
          <Rect x={8} y={8} width={56} height={72} fill={s.ground} />
          {s.back}
          {s.subject((h) => h)}
          <Rect x={8} y={8} width={56} height={72} fill="none" stroke={s.frame} strokeWidth={1.5} />
          <Path d={PERFORATED} fill="none" stroke={k.bark} strokeOpacity={0.32} strokeWidth={0.7} />
        </>
      )}
    </Svg>
  );
});
