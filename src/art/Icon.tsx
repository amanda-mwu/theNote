import { memo } from 'react';
import { useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { circlePath as o, rosettePath } from './inks';

/**
 * One pen, one weight: 24 px grid, 1.75 line, round ends. `tint` is the softly filled shape
 * that marks the active state, so an active icon differs in shape as well as colour.
 */
interface Glyph { d: string; tint?: string; solid?: string }

const PAGE = 'M6 3.5h8.2L19 8.3V19a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V4.5a1 1 0 0 1 1-1Z';
const ENVELOPE = 'M5 5.5h14A1.5 1.5 0 0 1 20.5 7v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V7A1.5 1.5 0 0 1 5 5.5Z';
const HOUSE = 'M12 3.4 20 10v8.7a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 18.7V10Z';
const HEART = 'M12 20S3.8 15.4 3.8 9.4A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 8.2 2.2C20.2 15.4 12 20 12 20Z';
const BELL = 'M6.4 16.8c1-1 1.2-2.4 1.2-5.2a4.4 4.4 0 0 1 8.8 0c0 2.8.2 4.2 1.2 5.2Z';
const MOON = 'M19.6 14.4A8 8 0 0 1 9.6 4.4a8 8 0 1 0 10 10Z';
const SHIELD = 'M12 3.4 19 6v5.4c0 4.4-2.8 7.4-7 9.2-4.2-1.8-7-4.8-7-9.2V6Z';
const LOCK = 'M6.5 10.8h11a1.3 1.3 0 0 1 1.3 1.3v6.6a1.6 1.6 0 0 1-1.6 1.6H6.8a1.6 1.6 0 0 1-1.6-1.6v-6.6a1.3 1.3 0 0 1 1.3-1.3Z';
const CLOUD = 'M7.4 18.5a4 4 0 0 1-.5-7.97 5.3 5.3 0 0 1 10.2-.6 4.3 4.3 0 0 1-.4 8.57Z';
const PENCIL = 'm4.2 19.8 1-4.3L15.7 5a1.9 1.9 0 0 1 2.7 0l.6.6a1.9 1.9 0 0 1 0 2.7L8.5 18.8Z';
const DISC = o(12, 12, 8.5);

const glyphs = {
  home: { d: `${HOUSE}M4.4 10.4 12 15.6l7.6-5.2`, tint: 'M4 10l8 5.6L20 10v8.7a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 18.7Z' },
  questions: { d: `${PAGE}M9.7 10.3a2.3 2.3 0 1 1 3.5 2c-.8.5-1.2 1-1.2 1.7`, tint: PAGE, solid: o(12, 16.7, 1.05) },
  archive: { d: 'M4.5 4.5h15a1 1 0 0 1 1 1V8a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1ZM5.2 9v9a1.5 1.5 0 0 0 1.5 1.5h10.6a1.5 1.5 0 0 0 1.5-1.5V9M9.7 12.7h4.6', tint: 'M5.2 9h13.6v9a1.5 1.5 0 0 1-1.5 1.5H6.7A1.5 1.5 0 0 1 5.2 18Z' },
  people: { d: `${o(9, 8.2, 3.4)}M3 19.5c.3-3.6 2.6-5.7 6-5.7s5.7 2.1 6 5.7M15.2 5.2a3.2 3.2 0 0 1 .5 6.1M17.3 14.3c2.2.6 3.5 2.4 3.7 5.2`, tint: `${o(9, 8.2, 3.4)}M3 19.5c.3-3.6 2.6-5.7 6-5.7s5.7 2.1 6 5.7Z` },
  write: { d: `M12 20.8 6.7 11l2.5-7.3h5.6L17.3 11ZM12 20.8v-7.6${o(12, 11.6, 1.6)}`, tint: 'M12 20.8 6.7 11l2.5-7.3h5.6L17.3 11Z' },
  settings: { d: `${rosettePath(12, 12, 8, 7.4, 8.9)}${o(12, 12, 2.9)}`, tint: rosettePath(12, 12, 8, 7.4, 8.9) },
  search: { d: `${o(10.7, 10.7, 6.2)}M15.3 15.3l4.7 4.7`, tint: o(10.7, 10.7, 6.2) },
  filter: { d: `M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20${o(15, 7.5, 2.4)}${o(9, 16.5, 2.4)}`, tint: `${o(15, 7.5, 2.4)}${o(9, 16.5, 2.4)}` },
  back: { d: 'M19.5 12h-15M10.5 5.8 4.5 12l6 6.2' },
  close: { d: 'm6 6 12 12M18 6 6 18' },
  check: { d: 'm5 12.8 4.7 4.7L19.3 7' },
  chevronRight: { d: 'm9.3 5.5 6.5 6.5-6.5 6.5' },
  chevronLeft: { d: 'M14.7 5.5 8.2 12l6.5 6.5' },
  chevronDown: { d: 'm5.5 9.3 6.5 6.5 6.5-6.5' },
  chevronUp: { d: 'M5.5 14.7 12 8.2l6.5 6.5' },
  heart: { d: HEART, tint: HEART },
  heartFilled: { d: HEART, solid: HEART },
  trash: { d: 'M4.5 6.8h15M9.3 6.5V4.8a1 1 0 0 1 1-1h3.4a1 1 0 0 1 1 1v1.7M6.3 7l.8 11.8a1.5 1.5 0 0 0 1.5 1.4h6.8a1.5 1.5 0 0 0 1.5-1.4L17.7 7M10.2 11v5.2M13.8 11v5.2' },
  restore: { d: 'M4.5 5.5v4.8h4.8M4.9 10.1A7.8 7.8 0 1 1 4.2 13.8' },
  refresh: { d: 'M19.5 5.5v4.8h-4.8M19.1 10.1a7.8 7.8 0 1 0 .7 3.7' },
  flag: { d: 'M5.8 20.5v-16M5.8 5c3-1.7 5.4-.8 7.2 0 1.9.8 3.4 1 5.5.1v8.6c-2.1.9-3.6.7-5.5-.1-1.8-.8-4.2-1.7-7.2 0', tint: 'M5.8 5c3-1.7 5.4-.8 7.2 0 1.9.8 3.4 1 5.5.1v8.6c-2.1.9-3.6.7-5.5-.1-1.8-.8-4.2-1.7-7.2 0Z' },
  block: { d: `${DISC}M6 6l12 12`, tint: DISC },
  lock: { d: `${LOCK}M8.2 10.6V8a3.8 3.8 0 0 1 7.6 0v2.6M12 14.5v2`, tint: LOCK },
  bell: { d: `${BELL}M10.2 19.6a2 2 0 0 0 3.6 0M12 6.8V4.6`, tint: BELL },
  bellOff: { d: 'M8.3 8.9c-.5.8-.7 1.7-.7 2.7 0 2.8-.2 4.2-1.2 5.2h10M10.6 7.3a4.4 4.4 0 0 1 5.8 4.3c0 1.3 0 2.3.2 3.1M10.2 19.6a2 2 0 0 0 3.6 0M12 6.8V4.6M4.5 4.5l15 15' },
  moon: { d: MOON, tint: MOON },
  sun: { d: `${o(12, 12, 3.9)}M12 3.3v1.9M12 18.8v1.9M3.3 12h1.9M18.8 12h1.9M5.85 5.85l1.35 1.35M16.8 16.8l1.35 1.35M5.85 18.15l1.35-1.35M16.8 7.2l1.35-1.35`, tint: o(12, 12, 3.9) },
  help: { d: `${DISC}M9.6 9.8a2.45 2.45 0 1 1 3.7 2.1c-.9.5-1.3 1.1-1.3 1.9`, tint: DISC, solid: o(12, 16.5, 1.05) },
  info: { d: `${DISC}M12 11.3v5.2`, tint: DISC, solid: o(12, 8, 1.1) },
  warning: { d: 'M12 4.2 20.8 19a.8.8 0 0 1-.7 1.2H3.9a.8.8 0 0 1-.7-1.2ZM12 10v4.6', tint: 'M12 4.2 20.8 19a.8.8 0 0 1-.7 1.2H3.9a.8.8 0 0 1-.7-1.2Z', solid: o(12, 17.2, 1.05) },
  qr: { d: 'M4 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1ZM14 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1ZM4 15a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1ZM14 14h2.5v2.5M20 14v2M14 20h2M19.9 19.9h.1', solid: `${o(7, 7, 1)}${o(17, 7, 1)}${o(7, 17, 1)}` },
  copy: { d: 'M9.5 8.5h9a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8 19v-9a1.5 1.5 0 0 1 1.5-1.5ZM5 15.5A1.5 1.5 0 0 1 4 14V5a1.5 1.5 0 0 1 1.5-1.5h9A1.5 1.5 0 0 1 16 4.7', tint: 'M9.5 8.5h9a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 8 19v-9a1.5 1.5 0 0 1 1.5-1.5Z' },
  share: { d: 'M12 15V3.8M7.8 7.7 12 3.5l4.2 4.2M7 11H6a1.5 1.5 0 0 0-1.5 1.5V19A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-6.5A1.5 1.5 0 0 0 18 11h-1' },
  more: { d: '', solid: `${o(5.5, 12, 1.6)}${o(12, 12, 1.6)}${o(18.5, 12, 1.6)}` },
  plus: { d: 'M12 4.8v14.4M4.8 12h14.4' },
  minus: { d: 'M4.8 12h14.4' },
  edit: { d: `${PENCIL}M13.7 7l3.3 3.3`, tint: PENCIL },
  clock: { d: `${DISC}M12 7.2V12l3.2 2.1`, tint: DISC },
  stampBook: { d: 'M6.5 3.5h11A1.5 1.5 0 0 1 19 5v14a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5ZM8 3.7v16.6M11 8h5v6h-5ZM3.5 8H6M3.5 16H6', tint: 'M11 8h5v6h-5Z' },
  download: { d: 'M12 3.8V15M7.8 11 12 15.2l4.2-4.2M4.5 16.5V19A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5v-2.5' },
  signOut: { d: 'M13.5 3.8H6.5A1.5 1.5 0 0 0 5 5.3v13.4a1.5 1.5 0 0 0 1.5 1.5h7M10.5 12h10M17 8.3l3.7 3.7-3.7 3.7' },
  device: { d: 'M8 3.2h8a1.7 1.7 0 0 1 1.7 1.7v14.2a1.7 1.7 0 0 1-1.7 1.7H8a1.7 1.7 0 0 1-1.7-1.7V4.9A1.7 1.7 0 0 1 8 3.2ZM10.8 17.9h2.4', tint: 'M6.3 6h11.4v9.5H6.3Z' },
  shield: { d: `${SHIELD}M8.9 11.9l2.2 2.3 4-4.3`, tint: SHIELD },
  family: { d: `${o(7.6, 7.2, 2.9)}${o(16.7, 8.2, 2.5)}${o(12.3, 14.6, 1.9)}M2.8 18.8c.1-3.7 1.8-6 4.8-6 .9 0 1.7.2 2.4.6M21.2 18.8c0-3.3-1.5-5.5-4.3-5.5-.7 0-1.3.1-1.8.3M8.6 20.6c.4-1.9 1.7-2.9 3.7-2.9s3.3 1 3.7 2.9`, tint: `${o(7.6, 7.2, 2.9)}${o(16.7, 8.2, 2.5)}${o(12.3, 14.6, 1.9)}` },
  offline: { d: 'M9 6.7a5.3 5.3 0 0 1 8.1 3.2 4.3 4.3 0 0 1 2.3 7M16.5 18.5H7.4a4 4 0 0 1-.5-7.97c.1-.5.3-1 .5-1.4M4 4l16 16' },
  cloud: { d: CLOUD, tint: CLOUD },
  send: { d: 'M20.5 3.7 3.7 10.5l6.4 3.2 3.4 6.5ZM20.3 3.9l-10.2 9.8', tint: 'M20.5 3.7 10.1 13.7l3.4 6.5Z' },
  envelope: { d: `${ENVELOPE}M4 6.3 12 13l8-6.7`, tint: ENVELOPE },
  envelopeOpen: { d: 'M3.5 9.7 12 3.6l8.5 6.1v9.1a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5ZM3.9 10l8.1 5.6 8.1-5.6', tint: 'M3.5 9.7 12 15.6l8.5-5.9v9.1a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z' },
  note: { d: `${PAGE}M14 3.7v3.6a1.2 1.2 0 0 0 1.2 1.2h3.6M8.5 12.5h7M8.5 16h4.5`, tint: PAGE },
  personAdd: { d: `${o(9.5, 8, 3.5)}M3 19.7c.3-3.8 2.7-6 6.5-6 1.5 0 2.8.4 3.9 1.1M17.5 14v6.5M14.3 17.2h6.5`, tint: o(9.5, 8, 3.5) },
  link: { d: 'M10 13.8a3.9 3.9 0 0 0 5.8.3l2.7-2.7a3.9 3.9 0 0 0-5.5-5.5L11.7 7.2M14 10.2a3.9 3.9 0 0 0-5.8-.3l-2.7 2.7a3.9 3.9 0 0 0 5.5 5.5l1.3-1.3' },
  palette: { d: 'M12 3.5a8.5 8.5 0 1 0 .5 17c1.5-.1 2-1.3 1.5-2.5-.6-1.5.2-2.9 1.9-2.9h2c1.6 0 2.6-1.2 2.6-3.1 0-4.7-3.8-8.5-8.5-8.5Z', tint: 'M12 3.5a8.5 8.5 0 1 0 .5 17c1.5-.1 2-1.3 1.5-2.5-.6-1.5.2-2.9 1.9-2.9h2c1.6 0 2.6-1.2 2.6-3.1 0-4.7-3.8-8.5-8.5-8.5Z', solid: `${o(8, 10.5, 1.15)}${o(12, 7.6, 1.15)}${o(16, 10.3, 1.15)}` },
  vibrate: { d: 'M9.3 4.5h5.4a1.3 1.3 0 0 1 1.3 1.3v12.4a1.3 1.3 0 0 1-1.3 1.3H9.3A1.3 1.3 0 0 1 8 18.2V5.8a1.3 1.3 0 0 1 1.3-1.3ZM5 8.5v7M2.5 10.3v3.4M19 8.5v7M21.5 10.3v3.4' },
  sparkle: { d: 'M11 4.5c.7 4 2.3 5.7 6.3 6.5-4 .8-5.6 2.5-6.3 6.5-.7-4-2.3-5.7-6.3-6.5 4-.8 5.6-2.5 6.3-6.5ZM18.5 15.5v4M16.5 17.5h4', tint: 'M11 4.5c.7 4 2.3 5.7 6.3 6.5-4 .8-5.6 2.5-6.3 6.5-.7-4-2.3-5.7-6.3-6.5 4-.8 5.6-2.5 6.3-6.5Z' },
} satisfies Record<string, Glyph>;

export type IconName = keyof typeof glyphs;
export const iconNames = Object.keys(glyphs) as IconName[];

export interface IconProps {
  name: IconName;
  color: string;
  /** Default 24. Grows with the system text size, up to 1.4 times. */
  size?: number;
  /** Soft fill for the active state. Omit for a plain outline. */
  tint?: string | undefined;
  strokeWidth?: number;
}

/** Decorative by design: the control that contains it carries the accessible name. */
export const Icon = memo(function Icon({ name, color, size = 24, tint, strokeWidth = 1.75 }: IconProps) {
  const g: Glyph = glyphs[name];
  const box = Math.round(size * Math.min(Math.max(useWindowDimensions().fontScale, 1), 1.4));
  return (
    <Svg width={box} height={box} viewBox="0 0 24 24" fill="none">
      {tint && g.tint ? <Path d={g.tint} fill={tint} /> : null}
      {g.d ? <Path d={g.d} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {g.solid ? <Path d={g.solid} fill={color} /> : null}
    </Svg>
  );
});
