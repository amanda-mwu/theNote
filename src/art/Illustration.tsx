import { memo, type ReactNode } from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { useTheme, type ThemeColors } from '../ui/theme';
import { AvatarFigure } from './AvatarArt';
import { inks as k, rosettePath } from './inks';
import { StampFigure } from './StampArt';

/** One set: an arch of light, a wooden ledge at y = 158, and things resting on it. 240 by 180. */
export const ILLUSTRATION_RATIO = 240 / 180;

const Arch = ({ fill, x = 38, w = 164, top = 14 }: { fill: string; x?: number; w?: number; top?: number }) => (
  <Path d={`M${x} 160V${top + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0V160Z`} fill={fill} />
);
const Ledge = () => (
  <>
    <Rect x={14} y={157} width={212} height={7} rx={3.5} fill={k.clay} />
    <Path d="M30 161.5h42M96 160.5h30M160 161.5h38" stroke={k.cocoa} strokeWidth={1.2} strokeLinecap="round" opacity={0.45} />
  </>
);
const Flower = ({ x, y, r = 6, petals = k.rose, heart = k.honey, n = 6 }: { x: number; y: number; r?: number; petals?: string; heart?: string; n?: number }) => (
  <><Path d={rosettePath(x, y, n, r * 0.45, r)} fill={petals} /><Circle cx={x} cy={y} r={r * 0.34} fill={heart} /></>
);
const Leaf = ({ x, y, r, s = 1, fill = k.leaf }: { x: number; y: number; r: number; s?: number; fill?: string }) => (
  <Path d="M0 0C-7-3-9-11-4-19 4-13 6-6 0 0Z" fill={fill} transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`} />
);
/** A sealed envelope, 60 by 40, from its top left corner. */
const Mail = ({ x, y, r = 0, s = 1, body = k.ivory, flap = k.paper, seal = k.berry, line = k.mist }: {
  x: number; y: number; r?: number; s?: number; body?: string; flap?: string; seal?: string; line?: string;
}) => (
  <G transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
    <Rect width={60} height={40} rx={3} fill={body} />
    <Path d="M1 38.5 26 20h8l25 18.5" stroke={line} strokeWidth={1.5} fill="none" />
    <Path d="M2 0h56q2 0 2 2L33 23q-3 2-6 0L0 2Q0 0 2 0Z" fill={flap} stroke={line} strokeWidth={1.5} strokeLinejoin="round" />
    <Circle cx={30} cy={22.5} r={5} fill={seal} /><Circle cx={30} cy={22.5} r={1.8} fill={k.butter} />
  </G>
);
const Jar = ({ x, y, color = k.blue }: { x: number; y: number; color?: string }) => (
  <G transform={`translate(${x} ${y})`}>
    <Path d="M11-20C9-32 12-40 9-50M13-20c1-10 6-17 11-23M11-22C7-31 2-36-2-38" stroke={k.moss} strokeWidth={1.9} strokeLinecap="round" fill="none" />
    <Leaf x={13} y={-29} r={52} s={0.6} /><Leaf x={10} y={-34} r={-50} s={0.55} />
    <Flower x={9} y={-52} r={8} petals={k.rust} /><Flower x={25} y={-45} r={6.5} petals={k.violet} /><Flower x={-3} y={-40} r={5.5} petals={k.honey} heart={k.rust} />
    <Path d="M2-23h18c-1 4 3 5 3 11v8c0 3-1.5 4-4 4H3c-2.5 0-4-1-4-4v-8c0-6 4-7 3-11Z" fill={color} />
    <Path d="M3-13v7" stroke={k.ivory} strokeWidth={1.8} strokeLinecap="round" opacity={0.7} />
  </G>
);

type Draw = (c: ThemeColors) => ReactNode;

const drawings = {
  /** Nothing in the mailbox yet. */
  mailbox: (c) => (
    <>
      <Arch fill={c.artGround} />
      <Path d="M52 52c0-6 5-9 10-8 3-7 13-8 17-1 7-1 11 3 11 9Z" fill={k.ivory} opacity={0.92} />
      <Path d="M112 158v-46h14v46Z" fill={k.cocoa} />
      <Path d="M74 116V84c0-14 10-24 23-24h52c14 0 23 10 23 24v32Z" fill={k.berry} />
      <Path d="M74 116V84c0-14 10-24 23-24s23 10 23 24v32Z" fill="#6E2540" />
      <Path d="M80 111V85c0-10 7-18 17-18s17 8 17 18v26Z" fill={k.ink} opacity={0.45} />
      <Path d="M74 116h46l-7 17c-1 3-3 4-6 4H79c-4 0-6-3-5-6Z" fill={k.rose} />
      <Path d="M88 128h16" stroke={k.blush} strokeWidth={3} strokeLinecap="round" />
      <Path d="M144 92h20" stroke={k.honey} strokeWidth={4} strokeLinecap="round" /><Path d="M164 86h9v12h-9Z" fill={k.honey} /><Circle cx={144} cy={92} r={3.5} fill={k.ochre} />
      <G transform="translate(131 34)">
        <Path d="M4 15C4 6 11 1 18 2c6 1 9 6 9 10l13 6-11 2c-3 5-8 7-13 7C8 27 4 22 4 15Z" fill={k.blue} />
        <Path d="M14 15c5-2 11 0 14 5-4 4-11 4-14-5Z" fill="#5F8896" /><Path d="M4 12-3 14l7 3Z" fill={k.honey} /><Circle cx={11} cy={10} r={1.8} fill={k.ink} />
        <Path d="M13 27v-1M18 27v-1" stroke={k.ochre} strokeWidth={1.8} />
      </G>
      <Path d="M58 158c0-11-2-18-7-25M64 158c0-8 2-14 6-19M184 158c0-14 2-24 8-32M178 158c0-8-2-13-6-18" stroke={k.leaf} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <Flower x={50} y={130} r={8} petals={k.honey} heart={k.rust} /><Flower x={193} y={123} r={9} petals={k.apricot} heart={k.berry} />
      <Leaf x={186} y={145} r={60} s={0.7} /><Leaf x={57} y={148} r={-60} s={0.6} />
      <Ledge />
    </>
  ),
  /** No open questions. */
  questions: (c) => (
    <>
      <Arch fill={c.artGroundAlt} />
      <G transform="rotate(-5 116 96)">
        <Path d="M76 32h62l22 22v98H76a4 4 0 0 1-4-4V36a4 4 0 0 1 4-4Z" fill={k.paper} />
        <Path d="M138 32l22 22h-18a4 4 0 0 1-4-4Z" fill={k.lilac} />
        <Path d="M98 78c0-12 8-19 19-19s18 7 18 16c0 13-17 14-18 29" stroke={k.violet} strokeWidth={8} strokeLinecap="round" fill="none" />
        <Flower x={117} y={123} r={10} petals={k.rose} />
        <Path d="M86 141h26" stroke={k.mist} strokeWidth={2.5} strokeLinecap="round" />
      </G>
      <G transform="translate(178 152) rotate(-62)">
        <Path d="M0-5h56v10H0Z" fill={k.honey} /><Path d="M0-1.7h56v3.4H0Z" fill={k.ochre} opacity={0.5} /><Path d="M56-5l13 5-13 5Z" fill={k.cream} /><Path d="M64.5-1.7 69 0l-4.5 1.7Z" fill={k.ink} />
        <Path d="M-8-5h8V5h-8a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3Z" fill={k.rose} />
      </G>
      <Ledge />
    </>
  ),
  /** Nothing kept yet. */
  archive: (c) => (
    <>
      <Arch fill={c.artGround} />
      <Path d="M150 158 172 96l40 15-17 47Z" fill={k.violet} /><Path d="M157 158l20-55 28 10-16 45Z" fill={k.lilac} />
      <Path d="M58 104h96v54H58Z" fill={k.violet} />
      <Path d="M58 104l10-14h76l10 14Z" fill="#5B4A86" />
      <Path d="M98 104h16v54H98Z" fill={k.butter} />
      <Path d="M58 104h96v7H58Z" fill={k.lilac} opacity={0.6} />
      <Path d="M106 118c-9-8-19-8-20-1-1 6 11 7 20 1ZM106 118c9-8 19-8 20-1 1 6-11 7-20 1ZM106 118l-9 16M106 118l9 16" fill={k.honey} stroke={k.ochre} strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round" />
      <G transform="translate(98 92) rotate(-14)">
        <Path d="M0 6C1-12-1-26 2-44" stroke={k.moss} strokeWidth={2} fill="none" strokeLinecap="round" />
        <Leaf x={1} y={-12} r={-40} s={0.8} /><Leaf x={1} y={-20} r={46} s={0.8} /><Flower x={2} y={-48} r={10} petals={k.apricot} heart={k.rust} />
      </G>
      <Path d="M36 140c-7-2-10-7-9-13 7 1 10 6 9 13ZM36 158c-1-7 0-12 4-17M39 146c1-6 5-9 11-9-1 6-5 9-11 9Z" fill={k.leaf} stroke={k.leaf} strokeWidth={1.6} strokeLinecap="round" />
      <Ledge />
    </>
  ),
  /** No people yet: a tin-can telephone waiting for the other end. */
  people: (c) => (
    <>
      <Arch fill={c.artGroundAlt} />
      <Path d="M79 128c20 34 44-46 74-22 9 7 4 20-4 15-9-6 6-20 22-3" stroke={k.cocoa} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <G>
        <Path d="M44 108h38v46c0 3-8 5-19 5s-19-2-19-5Z" fill={k.blue} /><Path d="M44 118h38v26H44Z" fill={k.ivory} />
        <Ellipse cx={63} cy={108} rx={19} ry={5.5} fill="#5F8896" /><Ellipse cx={63} cy={108} rx={15} ry={3.6} fill={k.ink} opacity={0.45} />
        <Flower x={63} y={131} r={9} petals={k.rust} />
      </G>
      <G transform="rotate(8 180 130)">
        <Path d="M160 108h38v46c0 3-8 5-19 5s-19-2-19-5Z" fill={k.rose} /><Path d="M160 118h38v26h-38Z" fill={k.ivory} />
        <Ellipse cx={179} cy={108} rx={19} ry={5.5} fill={k.berry} /><Ellipse cx={179} cy={108} rx={15} ry={3.6} fill={k.ink} opacity={0.45} />
        <Leaf x={179} y={139} r={-24} s={0.9} /><Leaf x={179} y={139} r={42} s={0.8} fill={k.moss} />
      </G>
      <Path d="M96 60c0-9 7-15 15-15s14 5 14 13-6 13-14 13c-2 0-4 0-6-1l-7 4 1-7c-2-2-3-4-3-7ZM138 76c0-6 5-10 11-10s10 4 10 9-4 9-10 9l-4-.5-5 2.5.6-4.6C139 80 138 78 138 76Z" fill={k.ivory} opacity={0.92} />
      <Path d="M105 58v.1M111 58v.1M117 58v.1M145 75v.1M149 75v.1M153 75v.1" stroke={k.plum} strokeWidth={3} strokeLinecap="round" />
      <Ledge />
    </>
  ),
  /** Nothing matched the search. */
  search: (c) => (
    <>
      <Arch fill={c.artGround} />
      <G transform="translate(66 50) scale(1.12)"><AvatarFigure id="owl" /></G>
      <Mail x={30} y={129} r={-7} s={0.8} body={k.sage} flap={k.mint} line={k.leaf} seal={k.rust} />
      <G transform="translate(150 118) rotate(-38)">
        <Path d="M-4.5 26h9v34a4.5 4.5 0 0 1-9 0Z" fill={k.berry} />
        <Circle r={24} fill={k.sky} opacity={0.55} /><Circle r={24} fill="none" stroke={k.honey} strokeWidth={5.5} />
        <Path d="M-14-6c2-5 6-8 11-9" stroke={k.ivory} strokeWidth={3} strokeLinecap="round" fill="none" />
      </G>
      <Ledge />
    </>
  ),
  /** No connection: the paper plane rests until the air is back. */
  offline: (c) => (
    <>
      <Arch fill={c.artGround} x={14} w={212} top={2} />
      <Circle cx={160} cy={54} r={15} fill={k.honey} />
      <Path d="M52 136c-16 0-25-9-24-20 1-10 10-16 20-15 4-15 18-24 33-21 9-15 34-19 48-4 8 8 11 16 11 24 11-8 30-6 37 6 16-3 31 5 31 17 0 9-8 13-18 13Z" fill={k.ivory} />
      <Path d="M52 136c-16 0-25-9-24-20 12 8 26 9 42 6 14 7 32 6 46-1 18 8 38 7 52-1 14 6 28 5 40-1 2 11-6 17-18 17Z" fill={k.lilac} opacity={0.6} />
      <G transform="translate(76 52) rotate(6)">
        <Path d="M0 32 78 4 34 52Z" fill={k.paper} stroke={k.mist} strokeWidth={1.3} strokeLinejoin="round" /><Path d="M78 4 26 40l8 24Z" fill={k.apricot} /><Path d="M78 4 34 52v12Z" fill={k.rust} />
      </G>
      <Path d="M86 124q4 4 8 0M106 124q4 4 8 0" stroke={k.plum} strokeWidth={2} strokeLinecap="round" fill="none" />
      <Ledge />
    </>
  ),
  /** Something went wrong: a tipped ink bottle. */
  error: (c) => (
    <>
      <Arch fill={c.artGroundAlt} />
      <G transform="rotate(4 120 100)"><Rect x={74} y={42} width={78} height={108} rx={4} fill={k.paper} /><Path d="M88 62h48M88 76h50M88 90h30" stroke={k.mist} strokeWidth={3} strokeLinecap="round" /></G>
      <Ledge />
      <Path d="M76 158c1-6 9-8 17-7 6-5 17-5 23-1 8-3 18-2 26 3v5Z" fill={k.dusk} />
      <Path d="M92 157h12v13a6 6 0 0 1-12 0ZM112 157h7v6a3.5 3.5 0 0 1-7 0Z" fill={k.dusk} />
      <Circle cx={90} cy={138} r={4} fill={k.dusk} /><Circle cx={101} cy={128} r={2.4} fill={k.dusk} /><Circle cx={82} cy={126} r={1.7} fill={k.dusk} />
      <G transform="translate(140 158) rotate(-90)">
        <Path d="M4 14C4 9 8 8 12 8h20c4 0 8 1 8 6v32c0 4-3 6-6 6H10c-3 0-6-2-6-6Z" fill={k.blue} /><Path d="M4 28h36v18c0 4-3 6-6 6H10c-3 0-6-2-6-6Z" fill={k.dusk} />
        <Rect x={13} y={-3} width={18} height={12} rx={2} fill={k.sky} /><Path d="M13 0h18" stroke={k.blue} strokeWidth={2} /><Rect x={10} y={22} width={24} height={17} rx={2} fill={k.butter} /><Flower x={22} y={30.5} r={5} petals={k.berry} />
      </G>
      <G transform="translate(48 150) rotate(-12)"><Rect x={0} y={-8} width={17} height={13} rx={2.5} fill={k.berry} /><Path d="M4-8v13M8.5-8v13M13-8v13" stroke={k.rose} strokeWidth={1.5} /></G>
    </>
  ),
  /** Practise with a pretend letter. */
  practice: (c) => (
    <>
      <Arch fill={c.artGround} />
      <G transform="rotate(-7 100 100)">
        <Rect x={58} y={46} width={90} height={110} rx={4} fill={k.paper} /><Path d="M58 50a4 4 0 0 1 4-4h82a4 4 0 0 1 4 4v8H58Z" fill={k.mint} />
        <Path d="M72 78c5-9 12-9 11 0s-8 8-6 0 12-9 13 0-7 8-6 0 12-9 14 0-7 8-6 0 12-9 13 0" stroke={k.berry} strokeWidth={2.5} strokeLinecap="round" fill="none" />
        <Path d="M72 98h58M72 112h40" stroke={k.mist} strokeWidth={2.8} strokeLinecap="round" />
        <Path d="M116 132c-4-5-11-3-11 2 0 4 5 7 11 11 6-4 11-7 11-11 0-5-7-7-11-2Z" fill="none" stroke={k.rust} strokeWidth={2.3} strokeDasharray="4 3.5" strokeLinecap="round" />
      </G>
      <G transform="translate(126 88) rotate(-52)">
        <Path d="M0 0 13-6 20 0 13 6Z" fill={k.honey} /><Path d="M0 0h12" stroke={k.cocoa} strokeWidth={1.2} />
        <Path d="M19-6h8V6h-8Z" fill={k.ochre} /><Path d="M27-6.5h46c7 0 12 3 15 6.5-3 3.5-8 6.5-15 6.5H27Z" fill={k.moss} /><Path d="M33-2.5h34" stroke={k.mint} strokeWidth={1.9} strokeLinecap="round" />
      </G>
      <Jar x={186} y={158} />
      <Ledge />
    </>
  ),
  /** Ask a parent or guardian. */
  guardian: (c) => (
    <>
      <Arch fill={c.artGroundAlt} x={26} w={188} top={8} />
      <G transform="translate(32 41) scale(1.2)"><AvatarFigure id="bear" /></G>
      <G transform="translate(122 77) scale(0.84)"><AvatarFigure id="bunny" /></G>
      <Mail x={104} y={132} r={-4} s={0.72} body={k.butter} flap="#FCF1CB" line={k.ochre} />
      <Ledge />
    </>
  ),
  /** Cover of the stamp book. */
  stampBook: (c) => (
    <>
      <Arch fill={c.artGround} />
      <G transform="translate(150 34) rotate(14) scale(0.62)"><Path d="M0 0h72v88H0Z" fill={k.paper} /><Path d="M8 8h56v72H8Z" fill={k.sage} /><StampFigure id="strawberry" /></G>
      <G transform="translate(36 52) rotate(-15) scale(0.6)"><Path d="M0 0h72v88H0Z" fill={k.paper} /><Path d="M8 8h56v72H8Z" fill="#3B2A45" /><StampFigure id="planet" /></G>
      <Path d="M70 44h92a7 7 0 0 1 7 7v100a7 7 0 0 1-7 7H70Z" fill="#6E2540" />
      <Path d="M76 150h89v5H76Z" fill={k.cream} />
      <Path d="M70 40h92a7 7 0 0 1 7 7v96a7 7 0 0 1-7 7H70a4 4 0 0 1-4-4V44a4 4 0 0 1 4-4Z" fill={k.berry} />
      <Path d="M66 44a4 4 0 0 1 4-4h11v110H70a4 4 0 0 1-4-4Z" fill="#7A2A46" />
      <Rect x={89} y={48} width={72} height={94} rx={4} fill="none" stroke={k.honey} strokeWidth={1.5} strokeDasharray="4 3.5" strokeLinecap="round" />
      <Rect x={101} y={64} width={48} height={58} rx={3} fill={k.cream} /><Rect x={105} y={68} width={40} height={50} rx={2} fill="none" stroke={k.clay} strokeWidth={1.2} />
      <Path d="M125 110V92M125 104c-5 0-8-2-9-6 5 0 8 2 9 6ZM125 107c0-4 3-7 8-7 0 4-3 7-8 7Z" stroke={k.moss} strokeWidth={1.7} fill={k.leaf} strokeLinecap="round" strokeLinejoin="round" /><Flower x={125} y={85} r={11} petals={k.rust} />
      <Path d="M146 150v24l-5-5-5 5v-24Z" fill={k.honey} />
      <Rect x={14} y={157} width={118} height={7} rx={3.5} fill={k.clay} /><Rect x={150} y={157} width={76} height={7} rx={3.5} fill={k.clay} />
    </>
  ),
  /** Onboarding 1: leave a note. */
  leaveNote: (c) => (
    <>
      <Arch fill={c.artGround} x={22} w={196} top={2} />
      <Path d="M44 60c0-5 4-8 9-7 3-6 11-7 14-1 6-1 9 3 9 8Z" fill={k.ivory} opacity={0.92} />
      <G transform="translate(28 50) scale(1.12)"><AvatarFigure id="fox" /></G>
      <Path d="M146 158V74c0-17 12-28 30-28s30 11 30 28v84Z" fill={k.moss} />
      <Path d="M140 74c0-20 15-32 36-32s36 12 36 32c0 3-2 5-5 5h-62c-3 0-5-2-5-5Z" fill={k.leaf} />
      <Rect x={155} y={88} width={42} height={8} rx={4} fill={k.ink} opacity={0.75} />
      <Rect x={157} y={112} width={38} height={27} rx={3} fill={k.cream} /><Flower x={176} y={125.5} r={8} petals={k.berry} />
      <Path d="M146 146h60v12h-60Z" fill="#35543B" />
      <G transform="translate(120 78) rotate(8)">
        <Path d="M0 0h46v30H3a3 3 0 0 1-3-3Z" fill={k.ivory} /><Path d="M46 0v30l-4-3V3Z" fill={k.ink} opacity={0.12} />
        <Path d="M10 16h15M10 22h9" stroke={k.mist} strokeWidth={2} strokeLinecap="round" /><Path d="M32 5h9v11h-9Z" fill={k.apricot} />
      </G>
      <Path d="M121 120c-3-7-1-14 5-15 5 0 8 4 6 9-1 5-5 8-11 6Z" fill={k.bark} />
      <Path d="M121 119c-9 6-16 18-18 39h20c0-15 3-27 8-33Z" fill={k.rust} />
      <Ledge />
    </>
  ),
  /** Onboarding 2: opened in their own time. */
  ownTime: (c) => (
    <>
      <Arch fill={c.artGroundAlt} x={22} w={196} top={2} />
      <Path d="M66 104V66a34 34 0 0 1 68 0v38Z" fill={k.dusk} />
      <Path d="M112 48a15 15 0 1 0 10 22 16 16 0 0 1-10-22Z" fill={k.butter} />
      <Path d="M84 60l1.2 3 3 1.2-3 1.2L84 68.5l-1.2-3.1-3-1.2 3-1.2ZM82 86l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9Z" fill={k.ivory} />
      <Path d="M66 104V66a34 34 0 0 1 68 0v38ZM100 32v72M66 72h68" stroke={k.ivory} strokeWidth={4.5} fill="none" />
      <Path d="M60 105h80" stroke={k.ivory} strokeWidth={6} strokeLinecap="round" />
      <G transform="translate(28 68) scale(1.2)"><StampFigure id="cat" /></G>
      <Mail x={122} y={113} r={0} s={1.08} body={k.butter} flap="#FCF1CB" line={k.ochre} />
      <Jar x={193} y={158} color={k.rose} />
      <Ledge />
    </>
  ),
  /** Onboarding 3: only your people. */
  yourPeople: (c) => (
    <>
      <Path d="M10 160a110 110 0 0 1 220 0Z" fill={c.artGroundAlt} />
      <Path d="M60 158V58h120v100Z" fill={k.cream} />
      <Path d="M50 60 112 14q8-5 16 0l62 46q2 6-4 6H54q-6 0-4-6Z" fill={k.rust} />
      <Path d="M150 20h16v22l-16-11Z" fill={k.cocoa} />
      <Path d={rosettePath(120, 42, 6, 6, 11)} fill={k.butter} /><Circle cx={120} cy={42} r={4} fill={k.berry} />
      {([['owl', 70, 72, k.blush], ['bear', 130, 72, k.sage], ['otter', 70, 115, k.butter]] as const).map(([id, x, y, ground]) => (
        <G key={id}>
          <Rect x={x} y={y} width={40} height={35} rx={3} fill={ground} />
          <G transform={`translate(${x + 2.5} ${y + 1}) scale(0.36)`}><AvatarFigure id={id} /></G>
          <Rect x={x} y={y} width={40} height={35} rx={3} fill="none" stroke={k.ivory} strokeWidth={3} />
          <Rect x={x - 3} y={y + 33} width={46} height={5} rx={2} fill={k.clay} />
        </G>
      ))}
      <Path d="M134 158v-26a16 16 0 0 1 32 0v26Z" fill={k.moss} /><Path d="M139 158v-25a11 11 0 0 1 22 0v25Z" fill={k.leaf} />
      <Rect x={143} y={138} width={14} height={4} rx={2} fill={k.ink} opacity={0.6} /><Circle cx={157} cy={148} r={1.8} fill={k.honey} />
      <Path d="M8 88c16 12 34 8 50-6M182 82c16 14 34 18 50 6" stroke={c.artLine} strokeWidth={1.6} fill="none" />
      <Mail x={18} y={95} r={5} s={0.42} body={k.lavender} flap={k.lilac} line={k.violet} />
      <Mail x={198} y={93} r={-4} s={0.42} body={k.peach} flap="#FBE3D1" line={k.rust} />
      <Path d="M196 158c0-10 2-17 6-23M204 158c0-7 2-11 5-14M40 158c0-9-2-16-6-21" stroke={k.leaf} strokeWidth={2.2} strokeLinecap="round" fill="none" />
      <Flower x={203} y={132} r={7} petals={k.rose} /><Flower x={33} y={134} r={7} petals={k.honey} heart={k.rust} /><Flower x={210} y={143} r={5} petals={k.violet} />
      <Ledge />
    </>
  ),
} satisfies Record<string, Draw>;

export type IllustrationId = keyof typeof drawings;
export const illustrationIds = Object.keys(drawings) as IllustrationId[];

export interface IllustrationProps { id: IllustrationId; width?: number }

/** Decorative: always pair it with a heading that says the same thing. */
export const Illustration = memo(function Illustration({ id, width = 220 }: IllustrationProps) {
  const { colors } = useTheme();
  const draw: Draw = drawings[id];
  return <Svg width={width} height={width / ILLUSTRATION_RATIO} viewBox="0 0 240 180">{draw(colors)}</Svg>;
});
