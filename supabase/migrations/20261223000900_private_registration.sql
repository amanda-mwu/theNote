-- FROZEN 2026-12-23: tested, do not edit. A server for invited people only, and for adults only. Both are off unless the owner of the database switches them on:
--   update private.settings set registration = 'invited', adults_only = true;
--   select private.invite_address('someone@example.org');
-- Accounts that exist are never affected.

alter table private.settings
  add column registration text not null default 'open' check (registration in ('open', 'invited')),
  add column adults_only boolean not null default false;

-- Who may still open an account, as keyed hashes. An invitation is good for one account: create_profile removes it. So a change of
-- address needs no rule of its own: whoever moves an account to another address leaves no second invitation behind.
create table private.invited_addresses (
  email_hash bytea primary key,
  created_at timestamptz not null default now()
);
alter table private.invited_addresses enable row level security;
revoke all on private.invited_addresses from public, anon, authenticated, service_role;

create function private.may_register(p_hash bytea) returns boolean
language sql stable set search_path = '' as $$
  select (select registration from private.settings) = 'open' or exists (select 1 from private.invited_addresses where email_hash = p_hash)
$$;

-- The next three are for the owner of the database only; no role of the API may call them.
-- Returns `invited`, `already_invited`, or `has_account`, which stores nothing.
create function private.invite_address(p_email text) returns text
language plpgsql volatile set search_path = '' as $$
declare v_email text := lower(btrim(coalesce(p_email, ''))); v_hash bytea := private.email_hash(v_email);
begin
  if char_length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'invalid_input'; end if;
  perform private.lock_address(v_hash);
  if exists (select 1 from auth.users u join private.profiles p on p.id = u.id where lower(u.email) = v_email) then return 'has_account'; end if;
  insert into private.invited_addresses (email_hash) values (v_hash) on conflict do nothing;
  return case when found then 'invited' else 'already_invited' end;
end $$;

-- False when there was no unused invitation. An account that was made with it stays.
create function private.withdraw_address(p_email text) returns boolean
language plpgsql volatile set search_path = '' as $$
declare v_hash bytea := private.email_hash(coalesce(p_email, ''));
begin
  perform private.lock_address(v_hash);
  delete from private.invited_addresses where email_hash = v_hash;
  return found;
end $$;

-- Invitations nobody has used yet.
create function private.invited_count() returns integer
language sql stable set search_path = '' as $$ select count(*)::integer from private.invited_addresses $$;

revoke all on function private.may_register(bytea), private.invite_address(text), private.withdraw_address(text), private.invited_count()
  from public, anon, authenticated, service_role;

-- As before, and: only invited addresses and only adults, where the owner says so. Every refusal still reads the same.
create or replace function app.before_user_created(event jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_band text := event #>> '{user,user_metadata,age_band}'; v_hash bytea := private.email_hash(event #>> '{user,email}');
begin
  if private.may_register(v_hash) and (v_band = 'adult' or (not (select adults_only from private.settings) and (v_band = 'teen'
    or (v_band = 'child' and exists (select 1 from private.enrollments where email_hash = v_hash
      and child_id is null and ended_at is null and private.consent_counts(consent_id))))))
  then
    return '{}'::jsonb;
  end if;
  return '{"error": {"http_code": 403, "message": "This account cannot be created."}}'::jsonb;
end $$;

-- As before, and the same two rules once more: at sign-up the age group is only what the app said, the address may have changed
-- since, and somebody may have signed up before a rule was switched on.
create or replace function public.create_profile(p_display_name text, p_avatar text, p_birth_month text, p_terms_version text,
  p_enrollment_id uuid default null, p_pairing_code text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user();
  v_name text; v_age record; e private.enrollments;
  v_max private.age_band;
  v_address bytea := (select private.email_hash(email) from auth.users where id = v_uid);
begin
  if exists (select 1 from private.profiles where id = v_uid) then raise exception 'profile_exists'; end if;
  -- Told only here, after the emailed code: at sign-up anyone could test addresses for it.
  perform private.lock_address(v_address);
  if exists (select 1 from private.refused_addresses where email_hash = v_address) or private.may_register(v_address) is not true then
    raise exception 'not_allowed';
  end if;
  if p_terms_version is distinct from (select terms_version from private.settings) then raise exception 'invalid_input'; end if;
  v_name := private.clean_line(p_display_name, private.max_length('displayName'));
  perform private.check_content(v_name);
  perform private.check_choice(p_avatar, 'private.avatar');
  v_age := private.band_for(p_birth_month, private.utc_day(now()));
  if v_age.band <> 'adult' and (select adults_only from private.settings) then raise exception 'not_allowed'; end if;

  if v_age.band = 'child' then
    e := private.lock_enrollment(v_uid, p_enrollment_id);
    if e.id is null then raise exception 'guardian_required'; end if;
    if not private.pairing_ok(e, p_pairing_code) then return private.soft_error('wrong_code'); end if;
  else
    select max_band into v_max from private.age_locked_addresses where email_hash = v_address;
    if v_max = 'child' or exists (select 1 from private.open_enrollments(v_uid)) then
      -- A guardian says a child uses this address, or it belonged to a child's account until lately. Support sorts out mistakes.
      raise exception 'guardian_required';
    elsif v_age.band > v_max then
      -- The store called the last account with this address a teen's.
      raise exception 'not_allowed';
    end if;
  end if;

  insert into private.profiles (id, display_name, avatar, age_band, band_changes_on, note_id, note_id_lookup, terms_version,
    had_guardian)
  values (v_uid, v_name, p_avatar::private.avatar, v_age.band, v_age.changes_on,
    case when v_age.band = 'adult' then private.new_note_id() end, v_age.band = 'adult', p_terms_version,
    v_age.band = 'child')
  on conflict (id) do nothing;
  if not found then raise exception 'profile_exists'; end if;
  delete from private.invited_addresses where email_hash = v_address; -- used up

  insert into private.preferences (user_id) values (v_uid);
  insert into private.mailbox_counters (owner_id) values (v_uid);
  insert into private.unlocked_stamps (user_id, stamp) select v_uid, stamp from private.stamps where giving_days = 0;
  if v_age.band = 'child' then
    update private.enrollments set child_id = v_uid, pairing_code = null where id = e.id;
    -- From here on the account itself says so; leaving again starts a new 12 months.
    delete from private.age_locked_addresses where email_hash = v_address;
  end if;
  return public.sync_account();
end $$;

notify pgrst, 'reload schema';
