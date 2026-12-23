import { memo } from 'react';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { inks as k, rosettePath } from './inks';

/** Shared with scripts/build-assets.mjs: keep the two in step. 100 by 100 grid. */
export const BRAND = {
  body: 'M17 25H83a7 7 0 0 1 7 7V72a7 7 0 0 1-7 7H17a7 7 0 0 1-7-7V32a7 7 0 0 1 7-7Z',
  /** The long diagonal fold: one flap crosses the envelope from corner to corner. */
  under: 'M10.3 70 48 45 90 74.5A7 7 0 0 1 83 79H17A7 7 0 0 1 10.3 70Z',
  flap: 'M17 25H83A7 7 0 0 1 89.2 28.8L65.5 57.5Q61.5 62 56 59L11.2 28A7 7 0 0 1 17 25Z',
} as const;

export interface BrandMarkProps {
  size?: number;
  /** One colour for everything, for monochrome use. */
  mono?: string | undefined;
}

export const BrandMark = memo(function BrandMark({ size = 72, mono }: BrandMarkProps) {
  if (mono) {
    return (
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d={BRAND.body} fill="none" stroke={mono} strokeWidth={5} />
        <Path d="M12 28 56 59Q61.5 62 65.5 57.5L88 29" fill="none" stroke={mono} strokeWidth={5} strokeLinejoin="round" />
        <Path d={rosettePath(61, 58, 6, 6.5, 12)} fill={mono} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <G transform="rotate(-5 50 50)">
        <Path d={BRAND.body} fill={k.bark} opacity={0.12} transform="translate(0 2.5)" />
        <Path d={BRAND.body} fill={k.apricot} />
        <Path d={BRAND.under} fill={k.peach} />
        <Path d={BRAND.flap} fill={k.rust} opacity={0.35} transform="translate(0 2.2)" />
        <Path d={BRAND.flap} fill="#FBE3D1" />
        <Path d={rosettePath(61, 58, 6, 6.5, 12.5)} fill={k.berry} />
        <Circle cx={61} cy={58} r={4.3} fill={k.honey} />
      </G>
    </Svg>
  );
});
