import type { Href } from 'expo-router';

import type { LetterKind } from '@/domain/limits';

function to(path: string, query: object = {}): Href {
  const parts = Object.entries(query).flatMap(([key, value]) =>
    value ? [`${key}=${encodeURIComponent(String(value))}`] : [],
  );
  return (parts.length > 0 ? `${path}?${parts.join('&')}` : path) as Href;
}
const id = encodeURIComponent;

export type SettingsPage =
  | 'account' | 'devices' | 'appearance' | 'notifications' | 'accessibility' | 'privacy' | 'blocked' | 'export' | 'delete'
  | 'reports' | 'email' | 'recovery-code';

/** Every address in the app. People are always named by user id (`Connection.user_id`, `letter.other_id`). */
export const routes = {
  notes: to('/'),
  questions: to('/questions'),
  /** Opens one of the pages under Questions. Without it the page that was open stays. */
  questionsPage: (show: 'toAnswer' | 'answered') => to('/questions', { show }),
  /** Without `person` the archive keeps whatever was searched last. */
  archive: (options: { person?: string } = {}) => to('/archive', options),
  people: to('/people'),

  /** `prompt` is the id of a writing idea. `draft` opens a saved draft and wins over the rest. */
  write: (options: { to?: string; kind?: LetterKind | undefined; prompt?: string; draft?: string } = {}) => to('/write', options),
  letter: (letterId: string) => to(`/letter/${id(letterId)}`),
  /** `draft` is only needed for a draft beside the usual one, which every question has. */
  answer: (letterId: string, draft?: string) =>
    to(`/answer/${id(letterId)}`, { draft: draft === `answer:${letterId}` ? undefined : draft }),
  /** Without `kind` both pages show everything. `question` includes answers. */
  drafts: (kind?: LetterKind) => to('/drafts', { kind }),
  sent: (kind?: LetterKind) => to('/sent', { kind }),
  practice: to('/practice'),
  /** A letter from us, to open before anyone else has written. */
  firstLetter: to('/practice', { start: 'receive' }),

  person: (userId: string) => to(`/person/${id(userId)}`),
  /** Nickname, label, color, paper: what only this account sees. */
  justForYou: (userId: string) => to(`/just-for-you/${id(userId)}`),
  addPerson: to('/add-person'),
  invite: (code: string) => to(`/invite/${id(code)}`),
  report: (options: { person: string; letter?: string } | { request: string }) => to('/report', options),
  personalize: to('/personalize'),
  help: to('/help'),

  settings: to('/settings'),
  settingsPage: (page: SettingsPage) => to(`/settings/${page}`),

  family: to('/family'),
  familyStart: to('/family/start'),
  child: (enrollmentId: string) => to(`/family/${id(enrollmentId)}`),
  childExport: (enrollmentId: string) => to(`/family/${id(enrollmentId)}/export`),
  childDelete: (enrollmentId: string) => to(`/family/${id(enrollmentId)}/delete`),

  age: to('/age'),
  tooYoung: to('/too-young'),
  askParent: to('/ask-parent'),
  email: to('/email'),
  code: to('/code'),
  recover: to('/recover'),
  welcome: to('/welcome'),
  profile: to('/profile'),
  permission: to('/permission'),
  paused: to('/paused'),
  terms: to('/terms'),
  firstSteps: to('/first-steps'),
} as const;
