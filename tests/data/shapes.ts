import type { Api, MyStatus } from '@/data/api';
import type { Account, Child, InvitationWithCode, Letter, RecoveryWaiting, RequestIn } from '@/domain/types';

/**
 * The replies of the server as the app reads them, for a check while it runs. The types tie this file to the
 * app's own: a field that is added, removed or renamed there does not compile here until it is changed too.
 */
type Field<T> = null extends T ? Maybe<T> : undefined extends T ? Maybe<T> : Shape<T>;
type Maybe<T> = { maybe: Shape<NonNullable<T>> };
export type Shape<T> = [T] extends [string] ? 'string'
  : [T] extends [number] ? 'number'
  : [T] extends [boolean] ? 'boolean'
  : [T] extends [(infer U)[]] ? readonly [Shape<U>]
  : { readonly [K in keyof T]-?: Field<T[K]> };
type AnyShape = string | readonly [AnyShape] | { readonly [key: string]: AnyShape };

type Reply<K extends keyof Api> = Awaited<ReturnType<Api[K]>>;

const text = { maybe: 'string' } as const;
const style = { stationery: 'string', envelope: 'string', stamp: 'string', seal: 'string' } as const;
const requestIn: Shape<RequestIn> = {
  id: 'string', display_name: 'string', avatar: 'string', created_at: 'string', other_is_adult: { maybe: 'boolean' },
};
const child: Shape<Child> = {
  enrollment_id: 'string', child_id: text, display_name: 'string', status: 'string', sharing_enabled: 'boolean', pairing_code: text,
  connections: [{ id: 'string', display_name: 'string', avatar: 'string' }], pending: [requestIn],
};
const recoveryWaiting: Shape<RecoveryWaiting> = { id: 'string', made_on: 'string', works_from: 'string' };
const account: Shape<Account> = {
  profile: {
    id: 'string', display_name: 'string', avatar: 'string', age_band: 'string', status: 'string', note_id: text, note_id_lookup: 'boolean',
    terms_version: 'string', created_at: 'string',
  },
  preferences: { theme: 'string', ...style, animations: 'boolean', haptics: 'boolean', celebrations: 'boolean' },
  connections: [{
    id: 'string', user_id: 'string', display_name: 'string', avatar: 'string', active: 'boolean', created_at: 'string', nickname: text,
    label: text, label_custom: text, color: text, favorite: 'boolean', muted: 'boolean', stationery: text,
  }],
  requests_in: [requestIn],
  requests_out: [{ id: 'string', hint: 'string', created_at: 'string', expires_at: 'string' }],
  invitations: [{ id: 'string', created_at: 'string', expires_at: 'string' }],
  blocked: [{ user_id: 'string', display_name: 'string', avatar: 'string', blocked_at: 'string' }],
  stamps: { giving_days: 'number', unlocked: [{ stamp: 'string', unlocked_at: 'string' }] },
  guardian: { maybe: { display_name: 'string', sharing_enabled: 'boolean' } },
  children: [child],
  reports: [{ id: 'string', created_at: 'string', status: 'string' }],
  notices: [{ id: 'string', kind: 'string', created_at: 'string' }],
  recovery_waiting: { maybe: recoveryWaiting },
};
const letter: Shape<Letter> = {
  id: 'string', kind: 'string', mine: 'boolean', other_id: 'string', body: 'string', ...style, sent_at: 'string',
  answer: { maybe: { body: 'string', stationery: 'string', answered_at: 'string' } }, opened_at: text, favorite: 'boolean', archived: 'boolean',
  later: 'boolean',
};
const invitation: Shape<InvitationWithCode> = { id: 'string', code: 'string', expires_at: 'string' };
const status: Shape<Required<MyStatus>> = {
  state: 'string', min_app_version: 'string',
  enrollments: [{ enrollment_id: 'string', guardian_name: 'string', guardian_email_hint: 'string', display_name: 'string' }],
  children: [child],
};

/** Every function whose reply the app reads. The others only have to succeed. */
export const REPLIES = {
  my_status: status,
  create_profile: account satisfies Shape<Reply<'createProfile'>>,
  sync_account: account satisfies Shape<Reply<'syncAccount'>>,
  rotate_note_id: { note_id: 'string' } satisfies Shape<Reply<'rotateNoteId'>>,
  list_sessions: [{
    id: 'string', created_at: 'string', last_used_at: 'string', user_agent: text, current: 'boolean',
  }] satisfies Shape<Reply<'listSessions'>>,
  sync_letters: { letters: [letter], removed: ['string'], cursor: text, has_more: 'boolean' } satisfies Shape<Reply<'syncLetters'>>,
  create_recovery_code: { ...recoveryWaiting, code: 'string' } satisfies Shape<Reply<'createRecoveryCode'>>,
  recovery_code_status: { working: { maybe: { made_on: 'string' } }, waiting: { maybe: recoveryWaiting } } satisfies Shape<Reply<'recoveryCodeStatus'>>,
  send_letter: { letter, new_stamp: text } satisfies Shape<Reply<'sendLetter'>>,
  send_answer: { letter } satisfies Shape<Reply<'sendAnswer'>>,
  create_invitation: invitation satisfies Shape<Reply<'createInvitation'>>,
  // The one reply that `createApi` renames.
  redeem_invitation: { ok: 'boolean', request_id: text, other_is_adult: { maybe: 'boolean' } },
  accept_request: { needs_guardian: 'boolean' } satisfies Shape<Reply<'acceptRequest'>>,
  report: { id: 'string' } satisfies Shape<Reply<'report'>>,
  // `url` is only set by a real consent service.
  consent_start: { consent_id: 'string', mode: 'string', url: text } satisfies Shape<Reply<'consentStart'>>,
  consent_status: { status: 'string' } satisfies Shape<Reply<'consentStatus'>>,
  child_enroll: { enrollment_id: 'string', pairing_code: text } satisfies Shape<Reply<'childEnroll'>>,
  child_new_pairing_code: { pairing_code: 'string' } satisfies Shape<Reply<'childNewPairingCode'>>,
  child_create_invitation: invitation satisfies Shape<Reply<'childCreateInvitation'>>,
} as const;

/** Collects what is wrong with replies, and which optional fields and lists never had anything in them. */
export class ReplyCheck {
  readonly problems = new Set<string>();
  readonly names = new Set<string>();
  /** Shared parts, such as a letter, count wherever they were seen. */
  private readonly filled = new Map<unknown, Set<string>>();

  add(name: string, reply: unknown) {
    if (!(name in REPLIES)) return;
    this.names.add(name);
    this.look(reply, REPLIES[name as keyof typeof REPLIES], name);
  }

  private mark(shape: AnyShape, part: string) {
    this.filled.set(shape, (this.filled.get(shape) ?? new Set()).add(part));
  }

  private look(value: unknown, shape: AnyShape, path: string) {
    if (typeof shape === 'string') {
      if (typeof value !== shape) this.problems.add(`${path} is ${value === null ? 'null' : typeof value}, not ${shape}`);
    } else if (isList(shape)) {
      if (!Array.isArray(value)) return void this.problems.add(`${path} is not a list`);
      if (value.length > 0) this.mark(shape, '[]');
      for (const item of value) this.look(item, shape[0], `${path}[]`);
    } else if (typeof value !== 'object' || value === null) this.problems.add(`${path} is not an object`);
    else {
      for (const [key, field] of Object.entries(shape)) {
        const part = (value as Record<string, unknown>)[key];
        const optional = maybeOf(field);
        if (!optional) this.look(part, field, `${path}.${key}`);
        else if (part !== null && part !== undefined) {
          this.mark(shape, key);
          this.look(part, optional, `${path}.${key}`);
        }
      }
    }
  }

  /** Paths that were empty in every reply, so nothing is known about them. */
  empty(): string[] {
    const found = new Set<string>();
    const walk = (shape: AnyShape, path: string) => {
      if (typeof shape === 'string') return;
      if (isList(shape)) {
        if (!this.filled.get(shape)?.has('[]')) found.add(path);
        return walk(shape[0], `${path}[]`);
      }
      for (const [key, field] of Object.entries(shape)) {
        const optional = maybeOf(field);
        if (optional && !this.filled.get(shape)?.has(key)) found.add(`${path}.${key}`);
        walk(optional ?? field, `${path}.${key}`);
      }
    };
    for (const [name, shape] of Object.entries(REPLIES)) walk(shape, name);
    return [...found];
  }
}

const isList = (shape: AnyShape): shape is readonly [AnyShape] => Array.isArray(shape);
const maybeOf = (field: AnyShape): AnyShape | null =>
  typeof field === 'object' && !isList(field) && 'maybe' in field ? field.maybe! : null;
