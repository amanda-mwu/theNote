-- Tables, types and constraints. Everything lives in `private`, a schema the API does not expose.
-- The `public` schema holds only the functions listed in docs/CONTRACT.md.

create extension if not exists pgcrypto with schema extensions;

create schema private;
revoke all on schema private from public;

-- New functions are executable by PUBLIC unless this is changed for the creating role as a whole
-- (a per-schema default cannot take a privilege away). Grants are always explicit from here on.
alter default privileges for role postgres revoke execute on functions from public;
-- A plain Supabase server hands every new function in `public` to visitors; the local CLI does not, so tests there never show it.
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;

-- Catalogues. Kept equal to src/domain/catalog.ts by tests/db/parity.test.mjs.
create type private.stationery as enum ('meadow', 'sunset', 'midnight', 'sunday', 'garden', 'cloud');
create type private.envelope as enum ('classic', 'kraft', 'airmail', 'scallop');
create type private.seal as enum ('flower', 'leaf', 'star', 'button', 'heart');
create type private.stamp as enum ('heart', 'sprout', 'moon', 'crane', 'strawberry', 'cat', 'teacup', 'firefly',
  'wildflower', 'crescent', 'planet', 'golden');
create type private.avatar as enum ('fox', 'bunny', 'bear', 'cat', 'frog', 'owl', 'otter', 'hedgehog', 'tulip',
  'mushroom', 'cloud', 'teapot');
create type private.label as enum ('partner', 'friend', 'best_friend', 'parent', 'child', 'sibling', 'family',
  'someone_special', 'custom');
create type private.person_color as enum ('berry', 'blush', 'sage', 'lavender', 'butter', 'peach');
create type private.report_reason as enum ('harassment', 'sexual', 'child_safety', 'self_harm', 'threat', 'spam', 'other');
create type private.age_band as enum ('child', 'teen', 'adult');
create type private.letter_kind as enum ('note', 'question');
create type private.theme as enum ('system', 'light', 'dark');

-- Length limits in Unicode code points. Kept equal to src/domain/limits.ts by the parity test.
create function private.max_length(p_what text) returns integer
language sql immutable strict set search_path = '' as $$
  select case p_what
    when 'note' then 1500 when 'question' then 400 when 'answer' then 1500
    when 'displayName' then 40 when 'nickname' then 40 when 'customLabel' then 24
    when 'reportDetails' then 1000 end
$$;

-- One row. The environment stays `production` unless seed.sql (local development only) changes it.
create table private.settings (
  one boolean primary key default true check (one),
  environment text not null default 'production' check (environment in ('production', 'development')),
  terms_version text not null,
  -- Key for hashing invitation codes and enrolled email addresses; random for every database.
  pepper bytea not null default extensions.gen_random_bytes(32),
  -- Filled in when a parental consent provider is chosen. `{consent_id}` in the address is replaced.
  consent_provider text check (consent_provider <> 'test'),
  consent_url text,
  -- Older apps are asked to update; see my_status.
  min_app_version text not null default '0.0.0' check (min_app_version ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$')
);
insert into private.settings (terms_version) values ('2026-12-1');

create table private.stamps (
  stamp private.stamp primary key,
  giving_days integer not null check (giving_days >= 0)
);
-- One new stamp at most for each new giving day; the starter stamps share zero.
create unique index stamps_threshold on private.stamps (giving_days) where giving_days > 0;
insert into private.stamps values ('heart', 0), ('sprout', 0), ('moon', 0), ('crane', 1), ('strawberry', 3), ('cat', 5),
  ('teacup', 8), ('firefly', 12), ('wildflower', 16), ('crescent', 21), ('planet', 28), ('golden', 36);

create table private.rate_limits (
  action text not null,
  per interval not null,
  max integer not null check (max > 0),
  primary key (action, per)
);
insert into private.rate_limits values
  ('letter', '1 hour', 60), ('letter', '1 day', 200), ('answer', '1 hour', 60), ('note_id_request', '1 day', 10),
  ('redeem', '1 hour', 10), ('invitation', '1 day', 10), ('report', '1 day', 20), ('export', '1 day', 5),
  ('consent', '1 day', 10);

create table private.blocked_phrases (phrase text primary key);

-- People ---------------------------------------------------------------------------------------

create table private.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and private.max_length('displayName')),
  avatar private.avatar not null,
  age_band private.age_band not null,
  band_changes_on date,
  status text not null default 'active' check (status in ('active', 'suspended')),
  note_id text unique check (note_id ~ '^NOTE-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$'),
  note_id_lookup boolean not null default false,
  terms_version text not null,
  terms_accepted_at timestamptz not null default now(),
  -- When a child account was first seen without valid consent; it is deleted 30 days later.
  consent_lost_at timestamptz,
  -- Whether a guardian ever enrolled this account; only without one can an age signal be appealed.
  had_guardian boolean not null default false,
  -- The band before the first store age signal lowered it, so that a successful appeal can restore it.
  band_before_signal private.age_band,
  changes_on_before_signal date,
  -- Set by a successful appeal: later signals no longer count.
  ignores_age_signal boolean not null default false,
  created_at timestamptz not null default now(),
  check ((age_band = 'adult') = (band_changes_on is null)),
  check ((age_band = 'adult') = (note_id is not null)),
  check (age_band = 'adult' or not note_id_lookup)
);

-- Note IDs somebody had before. Requests to one reach nobody, but have to be settled with that person like any other;
-- and nobody else ever gets it. Gone with the account.
create table private.retired_note_ids (
  note_id text primary key,
  user_id uuid not null references private.profiles (id) on delete cascade
);
create index retired_note_ids_user on private.retired_note_ids (user_id);

create table private.preferences (
  user_id uuid primary key references private.profiles (id) on delete cascade,
  theme private.theme not null default 'system',
  stationery private.stationery not null default 'meadow',
  envelope private.envelope not null default 'classic',
  stamp private.stamp not null default 'heart',
  seal private.seal not null default 'flower',
  animations boolean not null default true,
  haptics boolean not null default true,
  celebrations boolean not null default true
);

create table private.giving_days (
  user_id uuid not null references private.profiles (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

create table private.unlocked_stamps (
  user_id uuid not null references private.profiles (id) on delete cascade,
  stamp private.stamp not null references private.stamps (stamp),
  unlocked_at timestamptz not null default now(),
  primary key (user_id, stamp)
);

create table private.rate_events (
  user_id uuid not null references private.profiles (id) on delete cascade,
  action text not null,
  at timestamptz not null default clock_timestamp()
);
create index rate_events_lookup on private.rate_events (user_id, action, at);
create index rate_events_age on private.rate_events (at);

-- One row for each pair, replaced when two people reconnect.
create table private.connections (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references private.profiles (id) on delete cascade,
  user_b uuid not null references private.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  -- How each of them looked when it ended; the other one keeps seeing that. Written by a trigger.
  name_a text, avatar_a private.avatar,
  name_b text, avatar_b private.avatar,
  check (user_a < user_b),
  check ((ended_at is null) = (name_a is null) and (ended_at is null) = (avatar_a is null)
     and (ended_at is null) = (name_b is null) and (ended_at is null) = (avatar_b is null)),
  unique (user_a, user_b)
);
create index connections_b on private.connections (user_b);

create table private.connection_prefs (
  owner_id uuid not null references private.profiles (id) on delete cascade,
  connection_id uuid not null references private.connections (id) on delete cascade,
  nickname text check (char_length(nickname) between 1 and private.max_length('nickname')),
  label private.label,
  label_custom text check (char_length(label_custom) between 1 and private.max_length('customLabel')),
  color private.person_color,
  favorite boolean not null default false,
  muted boolean not null default false,
  stationery private.stationery,
  primary key (owner_id, connection_id),
  check (label_custom is null or label is not distinct from 'custom')
);
create index connection_prefs_connection on private.connection_prefs (connection_id);

create table private.blocks (
  blocker_id uuid not null references private.profiles (id) on delete cascade,
  blocked_id uuid not null references private.profiles (id) on delete cascade,
  -- As the blocker last knew them.
  display_name text not null,
  avatar private.avatar not null,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on private.blocks (blocked_id);

create table private.invitations (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references private.profiles (id) on delete cascade,
  code_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  revoked_at timestamptz
);
create index invitations_inviter on private.invitations (inviter_id);

-- `to_id` is null when nobody will ever see the request (unknown, blocked, not eligible, account deleted).
-- The sender is never told; see private.people_view. `target_id` is whom it was meant for all the same, and never leaves
-- the database: whatever later happens between the two settles the request by it, so that the sender's list changes
-- as if it had arrived. Decide what the target sees by `to_id`, and what the sender's side sees by `target_id`.
create table private.requests (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references private.profiles (id) on delete cascade,
  to_id uuid references private.profiles (id) on delete set null,
  target_id uuid references private.profiles (id) on delete set null,
  via text not null check (via in ('note_id', 'invitation')),
  hint text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  accepted_at timestamptz,
  from_guardian_at timestamptz,
  to_guardian_at timestamptz,
  declined_at timestamptz,
  -- The sender's own guardian said no. Apart from `declined_at`, or that guardian would see the other person's no.
  from_refused_at timestamptz,
  cancelled_at timestamptz,
  connected_at timestamptz,
  check (from_id <> to_id),
  check (from_id <> target_id)
);
create index requests_target on private.requests (target_id);
create index requests_from on private.requests (from_id);
create index requests_to on private.requests (to_id);

-- Letters --------------------------------------------------------------------------------------

-- `recipient_id` has no foreign key: a letter stays with its writer after the recipient's account is gone.
create table private.letters (
  id uuid primary key,
  kind private.letter_kind not null,
  sender_id uuid not null references private.profiles (id) on delete cascade,
  recipient_id uuid not null,
  body text not null,
  stationery private.stationery not null,
  envelope private.envelope not null,
  stamp private.stamp not null,
  seal private.seal not null,
  sent_at timestamptz not null,
  check (sender_id <> recipient_id),
  check (char_length(body) between 1 and private.max_length(case kind when 'note' then 'note' else 'question' end))
);
create index letters_sender on private.letters (sender_id);
create index letters_recipient on private.letters (recipient_id);

create table private.answers (
  letter_id uuid primary key references private.letters (id) on delete cascade,
  author_id uuid not null references private.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and private.max_length('answer')),
  stationery private.stationery not null,
  answered_at timestamptz not null
);
create index answers_author on private.answers (author_id);

-- Position counter for each mailbox. Updating it takes a row lock that lasts until commit, so
-- positions become visible in order and a reader can never pass one that is still being written.
create table private.mailbox_counters (
  owner_id uuid primary key references private.profiles (id) on delete cascade,
  last_seq bigint not null default 0
);

-- One row per person per letter: private state, and later the tombstone that tells their devices to drop it.
create table private.mailbox (
  owner_id uuid not null references private.profiles (id) on delete cascade,
  letter_id uuid not null,
  mine boolean not null,
  other_id uuid,
  seq bigint not null,
  opened_at timestamptz,
  favorite boolean not null default false,
  archived boolean not null default false,
  later boolean not null default false,
  removed boolean not null default false,
  primary key (owner_id, letter_id),
  unique (owner_id, seq),
  check (removed = (other_id is null)),
  check (not removed or (opened_at is null and not favorite and not archived and not later))
);
create index mailbox_letter on private.mailbox (letter_id);
create index mailbox_other on private.mailbox (owner_id, other_id) where not removed;

-- Family ---------------------------------------------------------------------------------------

create table private.consents (
  id uuid primary key default gen_random_uuid(),
  -- Null once the guardian's account is gone; the record itself is kept for three years.
  guardian_id uuid references private.profiles (id) on delete set null,
  -- Which direct notice the guardian was shown.
  notice_version text not null check (char_length(notice_version) between 1 and 50),
  status text not null default 'pending' check (status in ('pending', 'granted', 'declined', 'revoked')),
  provider text,
  provider_ref text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  revoked_at timestamptz,
  -- When the enrolment that used this consent was removed. It cannot be used again.
  ended_at timestamptz,
  check (status <> 'granted' or provider is not null)
);
create index consents_guardian on private.consents (guardian_id);
create unique index consents_provider_ref on private.consents (provider, provider_ref) where provider <> 'test';

create table private.enrollments (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references private.profiles (id) on delete cascade,
  consent_id uuid not null unique references private.consents (id),
  email_hash bytea not null,
  display_name text not null check (char_length(display_name) between 1 and private.max_length('displayName')),
  child_id uuid references private.profiles (id) on delete cascade,
  sharing_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  -- Set when the child turns 13 and the guardian's role ends.
  ended_at timestamptz,
  -- What the guardian tells the child in person, only while the enrolment waits. Readable, because the guardian can
  -- look it up again. The fifth wrong try removes it.
  pairing_code text check (pairing_code ~ '^[0-9]{6}$'),
  pairing_tries integer not null default 0 check (pairing_tries between 0 and 5),
  check (pairing_code is null or (child_id is null and pairing_tries < 5)),
  check (guardian_id <> child_id),
  unique (guardian_id, email_hash)
);
create unique index enrollments_child on private.enrollments (child_id) where ended_at is null;
create index enrollments_child_all on private.enrollments (child_id);
create index enrollments_email on private.enrollments (email_hash);

-- Safety ---------------------------------------------------------------------------------------

create table private.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references private.profiles (id) on delete set null,
  reported_id uuid references private.profiles (id) on delete set null,
  letter_id uuid,
  reason private.report_reason not null,
  details text not null default '' check (char_length(details) <= private.max_length('reportDetails')),
  snapshot jsonb,
  -- Only for child_safety: who it is about, also after they delete their account. Goes with the report.
  subject_id uuid,
  subject_email text,
  check (reason = 'child_safety' or (subject_id is null and subject_email is null)),
  status text not null default 'open' check (status in ('open', 'escalated', 'closed')),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  -- Legal hold: kept by purge, and the people involved stay on record after they delete their accounts.
  held_at timestamptz,
  held_reporter_id uuid,
  held_reported_id uuid,
  held_reporter_email text,
  held_reported_email text,
  check (held_at is not null or (held_reporter_id is null and held_reported_id is null
    and held_reporter_email is null and held_reported_email is null)),
  check ((status = 'closed') = (closed_at is not null))
);
create index reports_reporter on private.reports (reporter_id);
create index reports_reported on private.reports (reported_id);

-- Addresses of suspended people, as keyed hashes: they cannot leave and sign up again. Kept for two years.
create table private.refused_addresses (
  email_hash bytea primary key,
  user_id uuid references private.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index refused_addresses_user on private.refused_addresses (user_id);

-- Addresses of accounts that were in the child band, or that a store age signal had lowered to teen, when their holder or
-- purge deleted them, as keyed hashes: leaving is no way to come back older. Kept for 12 months.
create table private.age_locked_addresses (
  email_hash bytea primary key,
  -- The oldest band that may join with this address; a child also needs a guardian.
  max_band private.age_band not null default 'child' check (max_band <> 'adult'),
  created_at timestamptz not null default now()
);

-- One row for each new report that can't wait: child_safety, threat, self_harm. Without content. The report-alert webhook listens here and not on
-- `reports`, because a webhook sends the whole row.
create table private.report_alerts (
  id uuid primary key references private.reports (id) on delete cascade,
  reason private.report_reason not null,
  created_at timestamptz not null default now()
);

create table private.appeals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references private.profiles (id) on delete cascade,
  -- Against a suspension, or against an account locked by a store age signal.
  kind text not null check (kind in ('suspension', 'age')),
  body text not null check (char_length(body) between 1 and private.max_length('reportDetails')),
  status text not null default 'open' check (status in ('open', 'upheld', 'lifted')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index appeals_one_open on private.appeals (user_id, kind) where status = 'open';
create index appeals_user on private.appeals (user_id);

-- Warnings from a moderator, until the person has acknowledged them.
create table private.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references private.profiles (id) on delete cascade,
  kind text not null default 'warning' check (kind = 'warning'),
  created_at timestamptz not null default now()
);
create index notices_user on private.notices (user_id);

-- Ids of reports and appeals only, never of people, so nothing here links back to a deleted profile.
create table private.audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  moderator text not null,
  action text not null,
  report_id uuid,
  appeal_id uuid,
  note text
);
create index audit_report on private.audit (report_id);

-- Ids of accounts that ended, however they ended, so that restoring a backup does not bring people back (docs/RECOVERY.md).
-- Written by a trigger. Kept for 35 days, longer than any backup.
create table private.deletions (
  id uuid primary key,
  deleted_on date not null default (now() at time zone 'UTC')::date
);
