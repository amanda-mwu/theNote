/**
 * Everything a person can choose from. Ids are stored in the database, so never
 * rename one.
 */
export const STATIONERY = [
  { id: 'meadow', name: 'Meadow' },
  { id: 'sunset', name: 'Sunset' },
  { id: 'midnight', name: 'Midnight' },
  { id: 'sunday', name: 'Sunday Morning' },
  { id: 'garden', name: 'Little Garden' },
  { id: 'cloud', name: 'Cloud Nine' },
] as const;

export const ENVELOPES = [
  { id: 'classic', name: 'Classic' },
  { id: 'kraft', name: 'Kraft' },
  { id: 'airmail', name: 'Airmail' },
  { id: 'scallop', name: 'Scalloped' },
] as const;

export const SEALS = [
  { id: 'flower', name: 'Flower' },
  { id: 'leaf', name: 'Leaf' },
  { id: 'star', name: 'Star' },
  { id: 'button', name: 'Button' },
  { id: 'heart', name: 'Heart' },
] as const;

/** `givingDays` is the number of distinct UTC days with a sent note or question. */
export const STAMPS = [
  { id: 'heart', name: 'Little Heart', givingDays: 0 },
  { id: 'sprout', name: 'Sprout', givingDays: 0 },
  { id: 'moon', name: 'Moon', givingDays: 0 },
  { id: 'crane', name: 'Paper Crane', givingDays: 1 },
  { id: 'strawberry', name: 'Strawberry', givingDays: 3 },
  { id: 'cat', name: 'Sleepy Cat', givingDays: 5 },
  { id: 'teacup', name: 'Teacup', givingDays: 8 },
  { id: 'firefly', name: 'Firefly', givingDays: 12 },
  { id: 'wildflower', name: 'Wildflower', givingDays: 16 },
  { id: 'crescent', name: 'Crescent Moon', givingDays: 21 },
  { id: 'planet', name: 'Tiny Planet', givingDays: 28 },
  { id: 'golden', name: 'Golden Envelope', givingDays: 36 },
] as const;

export const AVATARS = [
  'fox', 'bunny', 'bear', 'cat', 'frog', 'owl',
  'otter', 'hedgehog', 'tulip', 'mushroom', 'cloud', 'teapot',
] as const;

export const LABELS = [
  { id: 'partner', name: 'Partner' },
  { id: 'friend', name: 'Friend' },
  { id: 'best_friend', name: 'Best friend' },
  { id: 'parent', name: 'Parent' },
  { id: 'child', name: 'Child' },
  { id: 'sibling', name: 'Sibling' },
  { id: 'family', name: 'Family' },
  { id: 'someone_special', name: 'Someone special' },
  { id: 'custom', name: 'Custom' },
] as const;

export const PERSON_COLORS = ['berry', 'blush', 'sage', 'lavender', 'butter', 'peach'] as const;

export const REPORT_REASONS = [
  { id: 'harassment', name: 'Bullying or harassment' },
  { id: 'sexual', name: 'Sexual content' },
  { id: 'child_safety', name: 'A child may be at risk' },
  { id: 'self_harm', name: 'Self-harm or suicide' },
  { id: 'threat', name: 'Threats or violence' },
  { id: 'spam', name: 'Spam or scam' },
  { id: 'other', name: 'Something else' },
] as const;

export type StationeryId = (typeof STATIONERY)[number]['id'];
export type EnvelopeId = (typeof ENVELOPES)[number]['id'];
export type SealId = (typeof SEALS)[number]['id'];
export type StampId = (typeof STAMPS)[number]['id'];
export type AvatarId = (typeof AVATARS)[number];
export type LabelId = (typeof LABELS)[number]['id'];
export type PersonColor = (typeof PERSON_COLORS)[number];
export type ReportReason = (typeof REPORT_REASONS)[number]['id'];

/** Letters of Note IDs and invitation codes: no 0/O, 1/I/L or U. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const NOTE_ID_PATTERN = new RegExp(`^NOTE-[${CODE_ALPHABET}]{6}$`);
export const INVITE_CODE_LENGTH = 10;
/** 117 random bits. Six groups of four are easier to copy. */
export const RECOVERY_CODE_LENGTH = 24;
