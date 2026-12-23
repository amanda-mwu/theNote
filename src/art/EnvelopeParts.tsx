import { memo, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import type { EnvelopeId, SealId, StampId, StationeryId } from '../domain/catalog';
import { useTheme, type EnvelopeColors } from '../ui/theme';
import { rosettePath } from './inks';
import { SealArt } from './SealArt';
import { StampArt } from './StampArt';

/**
 * An envelope as loose layers that share one 300 by 200 grid, so each can be moved on its own.
 * Back to front: EnvelopeBack, EnvelopeFlapOpen, (letter), EnvelopeFront, EnvelopeFlapClosed, seal.
 * EnvelopeFace is the other side: address and stamp.
 */
export const ENVELOPE_RATIO = 300 / 200;
/** Height of the open flap, and depth of the closed one, as a share of the envelope's height. */
export const FLAP_RATIO = 124 / 200;
/** Where the seal sits, as a share of the envelope's height. */
export const SEAL_Y = 112 / 200;
export const SEAL_SCALE = 0.19;

export interface EnvelopePartProps {
  width: number;
  stationery: StationeryId;
  envelope: EnvelopeId;
}

const BODY = 'M9 0H291a9 9 0 0 1 9 9V191a9 9 0 0 1-9 9H9a9 9 0 0 1-9-9V9a9 9 0 0 1 9-9Z';
const FLAP = 'M9 0H291Q300 0 300 8.5L166 114.5Q150 127 134 114.5L0 8.5Q0 0 9 0Z';

/** The V of the flap built from half-round scallops. */
const SCALLOPED = (() => {
  const n = 6;
  const f = (v: number) => Math.round(v * 10) / 10;
  const step = { x: 128 / n, y: 98 / n };
  let d = 'M9 0H291Q300 0 300 9';
  for (let i = 1; i <= n; i++) d += `A13.8 13.8 0 0 1 ${f(300 - step.x * i)} ${f(9 + step.y * i)}`;
  d += 'A23 23 0 0 1 128 107';
  for (let i = n - 1; i >= 0; i--) d += `A13.8 13.8 0 0 1 ${f(step.x * i)} ${f(9 + step.y * i)}`;
  return `${d}Q0 0 9 0Z`;
})();

/** Slanted airmail stripes along one straight edge. */
function stripes(from: number, to: number, place: (a: number, b: number) => string): [string, string] {
  const out: [string, string] = ['', ''];
  let i = 0;
  for (let p = from; p + 13 <= to; p += 20, i++) out[i % 2 === 0 ? 0 : 1] += place(p, p + 12);
  return out;
}
const TOP = stripes(9, 296, (a, b) => `M${a + 5} 0H${b + 5}L${b} 8.5H${a}Z`);
const BOTTOM = stripes(6, 293, (a, b) => `M${a + 5} 191.5H${b + 5}L${b} 200H${a}Z`);
const LEFT = stripes(12, 190, (a, b) => `M0 ${a + 5}V${b + 5}L8.5 ${b}V${a}Z`);
const RIGHT = stripes(12, 190, (a, b) => `M291.5 ${a + 5}V${b + 5}L300 ${b}V${a}Z`);

const Stripes = ({ c, sides }: { c: EnvelopeColors; sides: [string, string][] }) => (
  <>
    <Path d={sides.map((s) => s[0]).join('')} fill={c.stripeA} />
    <Path d={sides.map((s) => s[1]).join('')} fill={c.stripeB} />
  </>
);

/** Fibres in recycled paper. */
const Flecks = ({ c }: { c: EnvelopeColors }) => (
  <Path
    d="M22 60l5 2M40 150l4-3M75 178l6 1M112 186l3-3M188 180l5 2M232 166l4-4M262 128l5 2M282 70l3 4M246 188l5-1M20 108l3 4M60 122l4 1M238 112l3-3M150 162l5 1M98 152l3 3M205 146l4-1M30 184l4 2M274 158l4 2"
    stroke={c.line} strokeWidth={1.3} strokeLinecap="round" opacity={0.65}
  />
);

const Sheet = ({ width, height, box, children, style }: {
  width: number; height: number; box: string; children: ReactNode; style?: StyleProp<ViewStyle>;
}) => (
  <View style={[{ width, height, borderRadius: width * 0.03, overflow: 'hidden' }, style]}>
    <Svg width={width} height={height} viewBox={box}>{children}</Svg>
  </View>
);

/** Little sprigs printed on the lining. */
const Lining = ({ c }: { c: EnvelopeColors }) => (
  <G fill={c.liningMark}>
    {Array.from({ length: 5 }, (_, row) => Array.from({ length: 9 }, (__, col) => {
      const x = 14 + col * 34 + (row % 2) * 17;
      const y = 14 + row * 25;
      return row % 2 === 0
        ? <Path key={`${row}-${col}`} d={rosettePath(x, y, 5, 2.4, 5)} />
        : <Circle key={`${row}-${col}`} cx={x} cy={y} r={1.9} />;
    }))}
  </G>
);

export const EnvelopeBack = memo(function EnvelopeBack({ width, stationery, envelope }: EnvelopePartProps) {
  const c = useTheme().envelope(stationery, envelope);
  return (
    <Sheet width={width} height={width / ENVELOPE_RATIO} box="0 0 300 200">
      <Path d={BODY} fill={c.fold} />
      <Rect x={9} y={7} width={282} height={186} rx={5} fill={c.lining} />
      <Lining c={c} />
      <Path d="M0 0H300V11Q150 20 0 11Z" fill={c.ink} opacity={0.1} />
    </Sheet>
  );
});

export const EnvelopeFront = memo(function EnvelopeFront({ width, stationery, envelope }: EnvelopePartProps) {
  const c = useTheme().envelope(stationery, envelope);
  return (
    <Sheet width={width} height={width / ENVELOPE_RATIO} box="0 0 300 200">
      <Path d="M0 8 134 114.5Q150 127 166 114.5L300 8V200H0Z" fill={c.fold} />
      <Path d="M0 8 134 114.5Q150 127 166 114.5L300 8" stroke={c.line} strokeWidth={1.4} fill="none" />
      <Path d="M0 193 134 96Q150 84.5 166 96L300 193V200H0Z" fill={c.ink} opacity={0.08} transform="translate(0 -2.5)" />
      <Path d="M0 193 134 96Q150 84.5 166 96L300 193V200H0Z" fill={c.base} />
      {envelope === 'kraft' ? <Flecks c={c} /> : null}
      {envelope === 'airmail' ? <Stripes c={c} sides={[LEFT, RIGHT, BOTTOM]} /> : null}
      <Path d="M0 193 134 96Q150 84.5 166 96L300 193" stroke={c.line} strokeWidth={1.4} fill="none" />
      <Path d="M0 5V191a9 9 0 0 0 9 9H291a9 9 0 0 0 9-9V5" stroke={c.line} strokeWidth={2} fill="none" />
    </Sheet>
  );
});

const flapPath = (envelope: EnvelopeId) => (envelope === 'scallop' ? SCALLOPED : FLAP);

export const EnvelopeFlapClosed = memo(function EnvelopeFlapClosed({ width, stationery, envelope }: EnvelopePartProps) {
  const c = useTheme().envelope(stationery, envelope);
  const d = flapPath(envelope);
  return (
    <Sheet width={width} height={(width / ENVELOPE_RATIO) * (132 / 200)} box="0 0 300 132">
      <Path d={d} fill={c.ink} opacity={0.1} transform="translate(0 3)" />
      <Path d={d} fill={c.flap} stroke={c.line} strokeWidth={1.5} />
      {envelope === 'airmail' ? <Stripes c={c} sides={[TOP]} /> : null}
      {envelope === 'kraft' ? (
        <>
          <Path d="M20 16 137 108.5Q150 118 163 108.5L280 16" stroke={c.ink} strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="6 4.5" strokeLinecap="round" fill="none" />
          <Path d="M70 20l5 2M120 40l4-3M180 24l5 1M212 40l4-2M150 70l4 2M104 62l3 2" stroke={c.line} strokeWidth={1.3} strokeLinecap="round" opacity={0.65} />
        </>
      ) : null}
      {envelope === 'scallop' ? (
        <Path d="M22 14 138 102.5Q150 111 162 102.5L278 14" stroke={c.line} strokeWidth={1.7} strokeDasharray="0.1 6" strokeLinecap="round" fill="none" />
      ) : null}
    </Sheet>
  );
});

/** The flap folded back. Place its bottom edge on the top edge of the envelope. */
export const EnvelopeFlapOpen = memo(function EnvelopeFlapOpen({ width, stationery, envelope }: EnvelopePartProps) {
  const c = useTheme().envelope(stationery, envelope);
  const h = 124;
  return (
    <Svg width={width} height={(width / ENVELOPE_RATIO) * FLAP_RATIO} viewBox={`0 0 300 ${h}`}>
      <G transform={`translate(0 ${h}) scale(1 -1)`}>
        <Path d={flapPath(envelope).replace(/^M9 0/, 'M0 0').replace('H291Q300 0 300', 'H300V').replace(/Q0 0 9 0Z$/, 'Z')} fill={c.fold} stroke={c.line} strokeWidth={1.5} />
        <Path d="M20 0H280L163 98.5Q150 108 137 98.5Z" fill={c.lining} />
        <G fill={c.liningMark}>
          {[[52, 12], [100, 12], [150, 12], [200, 12], [248, 12], [100, 50], [150, 50], [200, 50], [150, 84]].map(([x = 0, y = 0]) => (
            <Path key={`${x}-${y}`} d={rosettePath(x, y, 5, 2.4, 5)} />
          ))}
          {[[76, 31], [125, 31], [175, 31], [224, 31], [125, 68], [175, 68]].map(([x, y]) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={1.9} />)}
        </G>
      </G>
    </Svg>
  );
});

export interface EnvelopeFaceProps extends EnvelopePartProps {
  stamp?: StampId | undefined;
  /** Handwritten name in the middle. Decorative: put the name in the parent's label too. */
  name?: string | undefined;
}

/** The address side. */
export const EnvelopeFace = memo(function EnvelopeFace({ width, stationery, envelope, stamp, name }: EnvelopeFaceProps) {
  const t = useTheme();
  const c = t.envelope(stationery, envelope);
  const height = width / ENVELOPE_RATIO;
  return (
    <View style={{ width, height }}>
      <Sheet width={width} height={height} box="0 0 300 200">
        <Path d={BODY} fill={c.base} />
        <Path d={BODY} fill="none" stroke={c.line} strokeWidth={2} />
        {envelope === 'kraft' ? <Flecks c={c} /> : null}
        {envelope === 'airmail' ? <Stripes c={c} sides={[TOP, LEFT, RIGHT, BOTTOM]} /> : null}
        {envelope === 'scallop' ? <Rect x={9} y={9} width={282} height={182} rx={6} fill="none" stroke={c.line} strokeWidth={1.8} strokeDasharray="0.1 6" strokeLinecap="round" /> : null}
        <Path d="M42 140H172M42 160H132" stroke={c.line} strokeWidth={1.8} strokeLinecap="round" />
        <Postmark color={c.ink} />
      </Sheet>
      {stamp ? (
        <View style={{ position: 'absolute', top: height * 0.1, right: width * 0.07, transform: [{ rotate: '3deg' }] }}>
          <StampArt id={stamp} size={width * 0.19} />
        </View>
      ) : null}
      {name ? (
        <Text
          numberOfLines={1} adjustsFontSizeToFit allowFontScaling={false}
          style={[styles.name, { left: width * 0.14, width: width * 0.62, top: height * 0.45, height: height * 0.24, lineHeight: height * 0.24, fontSize: height * 0.17, color: c.ink, fontFamily: t.fonts.hand }]}
        >
          {name}
        </Text>
      ) : null}
    </View>
  );
});

/** Cancellation mark: a ring and three waves. */
const Postmark = ({ color }: { color: string }) => (
  <G stroke={color} strokeWidth={1.6} fill="none" opacity={0.42} strokeLinecap="round">
    <Circle cx={182} cy={46} r={18} /><Circle cx={182} cy={46} r={12.5} strokeDasharray="2 3.2" />
    <Path d="M176 46h12M182 40v12" />
    <Path d="M206 36q7-5 14 0t14 0 14 0M206 46q7-5 14 0t14 0 14 0M206 56q7-5 14 0t14 0 14 0" />
  </G>
);

export interface EnvelopeArtProps extends EnvelopePartProps {
  seal?: SealId | undefined;
  stamp?: StampId | undefined;
  /** `back` shows flap and seal, `front` shows address and stamp, `open` shows the lining. */
  side?: 'back' | 'front' | 'open';
  name?: string | undefined;
}

/** All layers put together, not animated. With `side="open"` the drawing is taller by `FLAP_RATIO`. */
export const EnvelopeArt = memo(function EnvelopeArt({ side = 'back', seal, stamp, name, ...part }: EnvelopeArtProps) {
  const h = part.width / ENVELOPE_RATIO;
  const sealSize = part.width * SEAL_SCALE;
  if (side === 'front') return <EnvelopeFace {...part} stamp={stamp} name={name} />;
  if (side === 'open') {
    return (
      <View style={{ width: part.width, height: h * (1 + FLAP_RATIO) }}>
        <EnvelopeFlapOpen {...part} />
        <View><EnvelopeBack {...part} /><View style={StyleSheet.absoluteFill}><EnvelopeFront {...part} /></View></View>
      </View>
    );
  }
  return (
    <View style={{ width: part.width, height: h }}>
      <EnvelopeFront {...part} />
      <View style={styles.top}><EnvelopeFlapClosed {...part} /></View>
      {seal ? (
        <View style={{ position: 'absolute', left: (part.width - sealSize) / 2, top: h * SEAL_Y - sealSize / 2 }}>
          <SealArt id={seal} size={sealSize} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0 },
  name: { position: 'absolute' },
});
