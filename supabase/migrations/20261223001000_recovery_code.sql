-- FROZEN 2026-12-23: tested, do not edit. A code a person keeps on paper, for the day their mailbox is gone. With it and a mailbox they can
-- read, the account moves to that address.
-- The code alone opens nothing, and nobody hears before they have proved a new address whether a code is right.

-- One row for each person who ever made a code. A new code works only after 7 days, and until then the one before it goes on working: somebody
-- with a stolen phone and one mailed code could otherwise take the account for good, and the owner sees it on every phone.
-- `works_from` in the past means that this code is the working one and the other has ended; nothing has to run at that moment.
-- `moved_at` closes a gap described at private.no_password.
create table private.recovery_codes (
  user_id uuid primary key references private.profiles (id) on delete cascade,
  working_hash bytea unique,
  working_made_on date,
  waiting_hash bytea unique,
  waiting_id uuid, -- random: which waiting code a phone has already shown
  waiting_made_on date,
  works_from timestamptz,
  moved_at timestamptz,
  check ((working_hash is null) = (working_made_on is null)),
  check (num_nulls(waiting_hash, waiting_id, waiting_made_on, works_from) in (0, 4))
);
alter table private.recovery_codes enable row level security;
revoke all on private.recovery_codes from public, anon, authenticated, service_role;
create policy own on private.recovery_codes for select to authenticated using (user_id = (select private.caller_id()));
grant select (user_id, waiting_id, waiting_made_on, works_from) on private.recovery_codes to authenticated; -- for sync_account

-- `recovery_code`: making one. `recovery`: new addresses that one right code may bring in. Wrong codes count against nobody, so that
-- strangers cannot lock a person out; 24 letters of 30 (117 random bits) cannot be guessed.
insert into private.rate_limits (action, per, max) values ('recovery_code', '1 day', 10), ('recovery', '1 day', 10);

create function private.recovery_hash(p_code text) returns bytea
language sql stable set search_path = '' as $$
  select private.keyed_hash('recovery', regexp_replace(upper(left(coalesce(p_code, ''), 100)), '[^0-9A-Z]', '', 'g'))
$$;

-- Whose working code this is.
create function private.recovery_owner(p_hash bytea) returns uuid
language sql stable set search_path = '' as $$
  select user_id from private.recovery_codes where waiting_hash = p_hash and works_from <= now()
  union all select user_id from private.recovery_codes where working_hash = p_hash and (works_from is null or works_from > now())
$$;

-- Locks the caller. A recovery may have ended this session while this waited; nothing it asks for may come after that.
create function private.lock_for_recovery_code(p_user uuid) returns private.profiles
language plpgsql volatile set search_path = '' as $$
declare p private.profiles;
begin
  perform private.lock_people(p_user);
  if private.caller_id() is null then raise exception 'not_signed_in'; end if;
  select * into p from private.profiles where id = p_user;
  if p.status <> 'active' then raise exception 'suspended'; end if;
  return p;
end $$;

-- Replaces a code that still waits, and starts the 7 days again; never the working one. Not for a child, whose guardian has a say in the
-- address, nor for the store reviewers' account, whose password several people know.
create function public.create_recovery_code() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_caller(); v_code text := private.random_code(24);
  v_id uuid := gen_random_uuid(); v_from timestamptz := now() + interval '7 days';
  p private.profiles := private.lock_for_recovery_code(v_uid);
begin
  if private.band_now(p) = 'child' or (select private.is_review(raw_app_meta_data) from auth.users where id = v_uid) then
    raise exception 'not_allowed';
  end if;
  perform private.require_recent_code();
  perform private.rate_hit(v_uid, 'recovery_code');
  update private.recovery_codes set working_hash = waiting_hash, working_made_on = waiting_made_on,
    waiting_hash = null, waiting_id = null, waiting_made_on = null, works_from = null where user_id = v_uid and works_from <= now();
  insert into private.recovery_codes (user_id, waiting_hash, waiting_id, waiting_made_on, works_from)
  values (v_uid, private.recovery_hash(v_code), v_id, private.utc_day(now()), v_from)
  on conflict (user_id) do update set waiting_hash = excluded.waiting_hash, waiting_id = excluded.waiting_id,
    waiting_made_on = excluded.waiting_made_on, works_from = excluded.works_from;
  return jsonb_build_object('code', v_code, 'id', v_id, 'made_on', private.utc_day(now()), 'works_from', private.iso(v_from));
end $$;

-- Ends every code at once. The safe direction, so an open session is enough.
create function public.remove_recovery_code() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  perform private.lock_for_recovery_code(v_uid);
  update private.recovery_codes set working_hash = null, working_made_on = null,
    waiting_hash = null, waiting_id = null, waiting_made_on = null, works_from = null where user_id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

-- The caller's newest code, also after it began to work, until it is used, removed or replaced: somebody who opens the app only after
-- those 7 days must still hear of a code a thief made. Reads only what row security shows, so it needs no rights of its own.
create function private.recovery_waiting() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('id', waiting_id, 'made_on', waiting_made_on, 'works_from', private.iso(works_from))
  from private.recovery_codes where user_id = private.caller_id() and waiting_id is not null
$$;
grant execute on function private.recovery_waiting() to authenticated;

create function public.recovery_code_status() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); c private.recovery_codes; v_made date;
begin
  select * into c from private.recovery_codes where user_id = v_uid;
  v_made := case when c.works_from <= now() then c.waiting_made_on else c.working_made_on end;
  return jsonb_build_object('working', case when v_made is not null then jsonb_build_object('made_on', v_made) end,
    'waiting', case when c.works_from > now() then private.recovery_waiting() end);
end $$;

-- As before, and: the newest recovery code, so that every phone of this person shows it. Nobody else is told.
create or replace function public.sync_account() returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  return private.account_json(v_uid) || jsonb_build_object('recovery_waiting', private.recovery_waiting());
end $$;

-- Whether this code may bring in one more new address. Counted, because each is a mail to somebody.
create function private.admit_recovery(p_code text) returns boolean
language plpgsql volatile set search_path = '' as $$
declare v_user uuid := private.recovery_owner(private.recovery_hash(p_code));
begin
  if v_user is null then return false; end if;
  perform private.rate_hit(v_user, 'recovery');
  return true;
exception when raise_exception or foreign_key_violation then return false; -- used up for today, or the account has just gone
end $$;

-- As before, and: a right recovery code lets a new address in, whoever may register. What it lets in is a sign-up like any other: it
-- becomes an account only by the rules of create_profile, and goes after 24 hours. Every refusal still reads the same.
create or replace function app.before_user_created(event jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_band text := event #>> '{user,user_metadata,age_band}'; v_hash bytea := private.email_hash(event #>> '{user,email}');
begin
  if event #> '{user,user_metadata}' ? 'recovery_code' then
    if private.admit_recovery(event #>> '{user,user_metadata,recovery_code}') then return '{}'::jsonb; end if;
  elsif private.may_register(v_hash) and (v_band = 'adult' or (not (select adults_only from private.settings) and (v_band = 'teen'
    or (v_band = 'child' and exists (select 1 from private.enrollments where email_hash = v_hash
      and child_id is null and ended_at is null and private.consent_counts(consent_id))))))
  then
    return '{}'::jsonb;
  end if;
  return '{"error": {"http_code": 403, "message": "This account cannot be created."}}'::jsonb;
end $$;

-- As before, and: whatever the auth service began before an account moved, it does not finish. It reads a person, sends a mail and only
-- then writes, so a code for the old mailbox, or a change of address, could otherwise still land on the moved account. now() is when its
-- transaction began; the two seconds are for what it read just before that.
create or replace function private.no_password() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and session_user = 'supabase_auth_admin' and exists (
    select 1 from private.recovery_codes where user_id = new.id and moved_at > now() - interval '2 seconds'
  ) then
    raise exception 'this account has just moved to another address';
  end if;
  if not private.is_review(new.raw_app_meta_data) then
    new.encrypted_password := '';
  elsif session_user = 'supabase_auth_admin' then
    -- Through the auth service everyone who knows the review password could change it. Only SQL can.
    new.encrypted_password := case when tg_op = 'UPDATE' then old.encrypted_password else '' end;
  end if;
  new.phone := null; new.phone_confirmed_at := null; new.phone_change := '';
  return new;
end $$;

-- As above, however long the auth service took between reading a person and beginning to write: a code it makes must be for an address the
-- account has, or is changing to. It writes the code in the same transaction as the rest, so refusing it undoes a late change of address too.
create function private.no_stale_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from auth.users where id = new.user_id and lower(new.relates_to) in (lower(email), lower(email_change))) then
    raise exception 'this code is for an earlier address';
  end if;
  return new;
end $$;
create trigger no_stale_code before insert or update on auth.one_time_tokens for each row execute function private.no_stale_code();

-- Called by whoever signed up with the new address, so they can read its mailbox, with the code, so the account is theirs. A code sent to
-- a mistyped address is therefore worth nothing to its owner. Moves the address, not the letters: the account stays the same row.
-- Every refusal ends the temporary sign-up, which makes each guess cost a new proven address, and leaves nothing behind.
create function public.finish_recovery(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_new uuid := private.require_user(); v_code bytea := private.recovery_hash(p_code); v_user uuid; p private.profiles;
  v_email text; v_address bytea; v_problem text;
begin
  -- Before the code is looked at: whoever has an account learns nothing about codes here.
  if exists (select 1 from private.profiles where id = v_new) then raise exception 'profile_exists'; end if;
  perform private.require_recent_code();
  select email, private.email_hash(email) into v_email, v_address from auth.users where id = v_new;
  v_user := private.recovery_owner(v_code);

  perform private.lock_address(v_address);
  perform 1 from auth.users where id in (v_new, v_user) order by id for update;
  perform private.lock_people(v_user);
  -- Everything again, because this may have waited: for the same recovery, a profile, a new code, a suspension, a deletion.
  if private.caller_id() is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from private.profiles where id = v_new) then raise exception 'profile_exists'; end if;
  if not exists (select 1 from auth.users where id = v_new and email = v_email and email_confirmed_at is not null) then
    raise exception 'not_allowed';
  end if;
  select * into p from private.profiles
  where id = v_user and id = private.recovery_owner(v_code);
  v_problem := case
    when p.id is null then 'invalid_code'
    when p.status <> 'active' then 'suspended'
    when private.band_now(p) = 'child' or (select private.is_review(raw_app_meta_data) from auth.users where id = p.id)
      or exists (select 1 from private.refused_addresses where email_hash = v_address)
      or exists (select 1 from private.age_locked_addresses where email_hash = v_address)
      or exists (select 1 from private.open_enrollments(v_new)) then 'not_allowed' end;
  delete from auth.users where id = v_new;
  if v_problem is not null then return private.soft_error(v_problem); end if;

  -- What the auth service itself writes when an address changes, and an end to everything it had begun for the old one.
  update auth.users set email = v_email, email_confirmed_at = now(), updated_at = now(),
    confirmation_token = '', recovery_token = '', recovery_sent_at = null, reauthentication_token = '', reauthentication_sent_at = null,
    email_change = '', email_change_token_new = '', email_change_token_current = '', email_change_confirm_status = 0, email_change_sent_at = null
  where id = p.id;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', v_email, 'email_verified', true), updated_at = now()
  where user_id = p.id;
  delete from auth.one_time_tokens where user_id = p.id;
  delete from auth.flow_state where user_id = p.id;
  delete from auth.sessions where user_id = p.id; -- with their refresh tokens
  delete from auth.refresh_tokens where user_id = p.id::text; -- old ones may have no session
  delete from private.invited_addresses where email_hash = v_address; -- used up: it would make a second account later
  update private.recovery_codes set working_hash = null, working_made_on = null,
    waiting_hash = null, waiting_id = null, waiting_made_on = null, works_from = null, moved_at = clock_timestamp() where user_id = p.id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function private.recovery_hash(text), private.recovery_owner(bytea), private.lock_for_recovery_code(uuid), private.admit_recovery(text),
  private.no_stale_code() from public, anon, authenticated, service_role;
grant execute on function public.create_recovery_code(), public.remove_recovery_code(), public.recovery_code_status(), public.finish_recovery(text) to authenticated;

notify pgrst, 'reload schema';
