import type {
  AvatarId, EnvelopeId, LabelId, PersonColor, ReportReason, SealId, StampId, StationeryId,
} from './catalog';
import type { LetterKind } from './limits';

/** Shapes returned by the server. See docs/CONTRACT.md. */
export type AgeBand = 'child' | 'teen' | 'adult';
export type AccountState = 'needs_profile' | 'child_enrolled' | 'active' | 'consent_required' | 'suspended';

export interface Profile {
  id: string;
  display_name: string;
  avatar: AvatarId;
  age_band: AgeBand;
  status: string;
  note_id: string | null;
  note_id_lookup: boolean;
  terms_version: string;
  created_at: string;
}

export interface Preferences {
  theme: 'system' | 'light' | 'dark';
  stationery: StationeryId;
  envelope: EnvelopeId;
  seal: SealId;
  animations: boolean;
  haptics: boolean;
  celebrations: boolean;
}

export interface ConnectionPrefs {
  nickname: string | null;
  label: LabelId | null;
  label_custom: string | null;
  color: PersonColor | null;
  favorite: boolean;
  muted: boolean;
  stationery: StationeryId | null;
}

export interface Connection extends ConnectionPrefs {
  id: string;
  user_id: string;
  display_name: string;
  avatar: AvatarId;
  active: boolean;
  created_at: string;
}

export interface RequestIn {
  id: string;
  display_name: string;
  avatar: AvatarId;
  created_at: string;
  other_is_adult: boolean | null;
}
export interface RequestOut { id: string; hint: string; created_at: string; expires_at: string }
export interface Invitation { id: string; created_at: string; expires_at: string }
export interface InvitationWithCode { id: string; code: string; expires_at: string }
export interface BlockedPerson { user_id: string; display_name: string; avatar: AvatarId; blocked_at: string }

export interface Child {
  enrollment_id: string;
  child_id: string | null;
  display_name: string;
  status: 'invited' | 'active' | 'consent_revoked';
  sharing_enabled: boolean;
  /** Six digits the guardian tells the child in person. Null once the child has joined, or after five wrong tries. */
  pairing_code?: string | null;
  connections: { id: string; display_name: string; avatar: AvatarId }[];
  pending: RequestIn[];
}

/** A new recovery code; it works from `works_from` on. `id` is random and new for each code. */
export interface RecoveryWaiting { id: string; made_on: string; works_from: string }

export interface Account {
  profile: Profile;
  preferences: Preferences;
  connections: Connection[];
  requests_in: RequestIn[];
  requests_out: RequestOut[];
  invitations: Invitation[];
  blocked: BlockedPerson[];
  guardian: { display_name: string; sharing_enabled: boolean } | null;
  children: Child[];
  reports: { id: string; created_at: string; status: string }[];
  notices: { id: string; kind: 'warning'; created_at: string }[];
  /** The newest code, until it is used, removed or replaced: `works_from` may be in the past. Missing in what an older version stored, and from an older server. */
  recovery_waiting?: RecoveryWaiting | null;
}

/** What a person picks for a letter. */
export interface ChosenStyle {
  stationery: StationeryId;
  envelope: EnvelopeId;
  seal: SealId;
}
/** The stamp comes by itself: `stampFor` in `src/domain/stamps.ts`. */
export interface LetterStyle extends ChosenStyle {
  stamp: StampId;
}

export interface Letter extends LetterStyle {
  id: string;
  kind: LetterKind;
  mine: boolean;
  other_id: string;
  body: string;
  sent_at: string;
  answer: { body: string; stationery: StationeryId; answered_at: string } | null;
  opened_at: string | null;
  favorite: boolean;
  archived: boolean;
  later: boolean;
}

export interface LetterStatePatch {
  opened?: true;
  favorite?: boolean;
  archived?: boolean;
  later?: boolean;
  deleted?: true;
}

export interface LetterPage { letters: Letter[]; removed: string[]; cursor: string | null; has_more: boolean }
export interface SessionInfo { id: string; created_at: string; last_used_at: string; user_agent: string | null; current: boolean }
export interface ReportInput { userId: string; letterId: string | null; reason: ReportReason; details: string }
