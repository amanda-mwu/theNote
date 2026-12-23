export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radii = {
  /** Paper is nearly square-cornered. */
  paper: 6,
  sm: 10,
  /** Controls. */
  md: 14,
  lg: 20,
  sheet: 26,
  pill: 999,
} as const;

/** Smallest touch target, in both directions. */
export const TOUCH = 48;

/** Reading width on tablets. */
export const MAX_CONTENT_WIDTH = 600;

/** Milliseconds. */
export const motion = { quick: 200, base: 280, gentle: 380, slow: 550 } as const;

export interface Shadows {
  none: string;
  /** Paper lying on the desk. */
  paper: string;
  /** Envelope, raised card. */
  raised: string;
  /** Sheet, dialog, toast. */
  floating: string;
}

export const lightShadows: Shadows = {
  none: 'none',
  paper: '0px 1px 2px rgba(88, 58, 46, 0.10)',
  raised: '0px 1px 2px rgba(88, 58, 46, 0.10), 0px 6px 16px rgba(88, 58, 46, 0.09)',
  floating: '0px 2px 6px rgba(48, 36, 45, 0.12), 0px 16px 40px rgba(48, 36, 45, 0.20)',
};

export const darkShadows: Shadows = {
  none: 'none',
  paper: '0px 1px 2px rgba(0, 0, 0, 0.30)',
  raised: '0px 1px 2px rgba(0, 0, 0, 0.30), 0px 6px 16px rgba(0, 0, 0, 0.26)',
  floating: '0px 2px 6px rgba(0, 0, 0, 0.36), 0px 16px 40px rgba(0, 0, 0, 0.48)',
};
