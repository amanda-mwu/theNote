-- Account: status, profile, preferences, sessions and the account snapshot.

-- What a person may know about others: names behind connections, requests and family. It decides itself
-- what stays hidden (a declined or blocked request looks pending), because row-level security cannot.
create function private.people_view(p_user uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_caller uuid := private.require_user(); me private.profiles;
begin
  if v_caller <> p_user and not exists (
    select 1 from private.enrollments where child_id = p_user and guardian_id = v_caller and ended_at is null
  ) then raise exception 'not_allowed'; end if;
  select * into me from private.profiles where id = p_user;

  return jsonb_build_object(
    'connections', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'user_id', o.id,
        'display_name', coalesce(case when c.user_a = p_user then c.name_b else c.name_a end, o.display_name),
        'avatar', coalesce(case when c.user_a = p_user then c.avatar_b else c.avatar_a end, o.avatar),
        'active', private.sees_active(p_user, c), 'created_at', private.iso(c.created_at),
        'nickname', s.nickname, 'label', s.label, 'label_custom', s.label_custom, 'color', s.color,
        'favorite', coalesce(s.favorite, false), 'muted', coalesce(s.muted, false), 'stationery', s.stationery
      ) order by c.created_at, c.id), '[]')
      from private.connections c
      join private.profiles o on o.id = case when c.user_a = p_user then c.user_b else c.user_a end
      left join private.connection_prefs s on s.connection_id = c.id and s.owner_id = p_user
      where p_user in (c.user_a, c.user_b) and private.sees_connection(p_user, c)),
    'requests_in', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'display_name', o.display_name, 'avatar', o.avatar, 'created_at', private.iso(r.created_at),
        'other_is_adult', case when me.age_band <> 'adult' then private.band_now(o) = 'adult' end
      ) order by r.created_at, r.id), '[]')
      from private.requests r join private.profiles o on o.id = r.from_id
      -- What a suspended person sent is gone for the other one, until the suspension is lifted.
      where r.to_id = p_user and o.status = 'active' and r.accepted_at is null and r.declined_at is null and r.cancelled_at is null
        and r.connected_at is null and r.expires_at > now()),
    'requests_out', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'hint', r.hint, 'created_at', private.iso(r.created_at), 'expires_at', private.iso(r.expires_at)
      ) order by r.created_at, r.id), '[]')
      from private.requests r
      where r.from_id = p_user and r.cancelled_at is null and r.connected_at is null and r.expires_at > now()),
    'blocked', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', b.blocked_id, 'display_name', b.display_name, 'avatar', b.avatar, 'blocked_at', private.iso(b.created_at)
      ) order by b.created_at, b.blocked_id), '[]')
      from private.blocks b where b.blocker_id = p_user),
    'guardian', (
      select jsonb_build_object('display_name', g.display_name, 'sharing_enabled', e.sharing_enabled)
      from private.enrollments e join private.profiles g on g.id = e.guardian_id
      where e.child_id = p_user and e.ended_at is null),
    'children', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'enrollment_id', e.id, 'child_id', e.child_id, 'display_name', coalesce(k.display_name, e.display_name),
        'status', case when not private.consent_counts(e.consent_id) then 'consent_revoked'
                       when e.child_id is null then 'invited' else 'active' end,
        -- For the guardian to tell the child; null when the child has joined or wrong tries used it up.
        'pairing_code', case when private.consent_counts(e.consent_id) then e.pairing_code end,
        'sharing_enabled', e.sharing_enabled,
        'connections', (
          select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'display_name', o.display_name, 'avatar', o.avatar)
                 order by c.created_at, c.id), '[]')
          from private.connections c
          join private.profiles o on o.id = case when c.user_a = k.id then c.user_b else c.user_a end
          where k.id in (c.user_a, c.user_b) and private.sees_active(k.id, c)),
        'pending', (
          select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'display_name', o.display_name, 'avatar', o.avatar,
                 'created_at', private.iso(r.created_at), 'other_is_adult', private.band_now(o) = 'adult')
                 order by r.created_at, r.id), '[]')
          from private.requests r
          join private.profiles o on o.id = case when r.from_id = k.id then r.target_id else r.from_id end
          -- What the child sent stays here until the guardian decides, whether or not it arrived or was declined.
          where ((r.from_id = k.id and r.from_guardian_at is null and r.from_refused_at is null)
              or (r.to_id = k.id and o.status = 'active' and r.to_guardian_at is null and r.declined_at is null))
            and r.cancelled_at is null and r.connected_at is null and r.expires_at > now())
      ) order by e.created_at, e.id), '[]')
      from private.enrollments e left join private.profiles k on k.id = e.child_id
      where e.guardian_id = p_user and e.ended_at is null
        and (k.id is null or private.band_now(k) = 'child')));
end $$;

-- Runs with the rights of whoever calls it: row-level security applies to a signed-in person.
create function private.account_json(p_user uuid) returns jsonb
language sql volatile set search_path = '' as $$
  select jsonb_build_object(
    'profile', (
      select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'avatar', p.avatar, 'age_band', p.age_band,
        'status', p.status, 'note_id', p.note_id, 'note_id_lookup', p.note_id_lookup,
        'terms_version', p.terms_version, 'created_at', private.iso(p.created_at))
      from private.profiles p where p.id = p_user),
    'preferences', (select to_jsonb(f) - 'user_id' from private.preferences f where f.user_id = p_user),
    'invitations', (
      select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'created_at', private.iso(i.created_at),
        'expires_at', private.iso(i.expires_at)) order by i.created_at, i.id), '[]')
      from private.invitations i
      where i.inviter_id = p_user and i.used_at is null and i.revoked_at is null and i.expires_at > now()),
    'stamps', jsonb_build_object(
      'giving_days', (select count(*) from private.giving_days g where g.user_id = p_user),
      'unlocked', (
        select coalesce(jsonb_agg(jsonb_build_object('stamp', s.stamp, 'unlocked_at', private.iso(s.unlocked_at))
               order by s.stamp), '[]')
        from private.unlocked_stamps s where s.user_id = p_user)),
    'reports', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'created_at', private.iso(r.created_at),
        'status', case r.status when 'closed' then 'closed' else 'open' end) order by r.created_at, r.id), '[]')
      from private.reports r where r.reporter_id = p_user),
    'notices', (
      select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'created_at', private.iso(n.created_at))
             order by n.created_at, n.id), '[]')
      from private.notices n where n.user_id = p_user)
  ) || private.people_view(p_user)
$$;
grant execute on function private.people_view(uuid), private.account_json(uuid) to authenticated;

create function public.sync_account() returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
begin
  return private.account_json(private.require_caller());
end $$;

-- Enough of an address to recognise it: mi•••@example.com.
create function private.email_hint(p_email text) returns text
language sql immutable strict set search_path = '' as $$
  select left(p_email, least(2, strpos(p_email, '@') - 2)) || '•••' || substr(p_email, strpos(p_email, '@'))
$$;

-- `enrollments` are guardians who would like to look after this account. The person agrees to one, or to none.
-- Anyone can choose any name, so part of the guardian's verified address goes with it, and never the pairing code.
-- `children` is what a guardian sees, as in sync_account. A suspended or locked guardian cannot use that one, and needs
-- the ids for child_release.
create function public.my_status() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_user(); v_state text := private.account_state(v_uid); v jsonb := '[]'::jsonb;
begin
  if v_state in ('child_enrolled', 'consent_required') then
    select coalesce(jsonb_agg(jsonb_build_object('enrollment_id', e.id, 'guardian_name', g.display_name,
      'guardian_email_hint', private.email_hint(u.email), 'display_name', e.display_name) order by e.created_at, e.id), '[]')
    into v from private.open_enrollments(v_uid) e join private.profiles g on g.id = e.guardian_id
    join auth.users u on u.id = g.id;
  end if;
  return jsonb_build_object('state', v_state, 'min_app_version', (select min_app_version from private.settings), 'enrollments', v, 'children', private.people_view(v_uid) -> 'children',
    'display_name', case when v_state = 'child_enrolled' then v #>> '{0,display_name}' end);
end $$;

-- Locks the guardian and the enrolment, and returns it if this person may still join it, so that a consent that is
-- being withdrawn right now, or a purge, does not slip through.
create function private.lock_enrollment(p_user uuid, p_enrollment uuid) returns private.enrollments
language plpgsql volatile set search_path = '' as $$
declare e private.enrollments;
begin
  select * into e from private.open_enrollments(p_user) where id = p_enrollment;
  perform private.lock_people(p_user, e.guardian_id);
  perform 1 from private.enrollments where id = e.id for update;
  select * into e from private.open_enrollments(p_user) where id = p_enrollment;
  return e;
end $$;

-- Whether this is the code the guardian told the child. Every miss counts, whatever was entered, and the fifth uses the
-- code up. The enrolment must be locked; the caller returns the failure and does not raise it, or the count is lost.
create function private.pairing_ok(e private.enrollments, p_code text) returns boolean
language plpgsql volatile set search_path = '' as $$
begin
  if e.pairing_code = regexp_replace(left(coalesce(p_code, ''), 100), '\s', '', 'g') then return true; end if;
  update private.enrollments set pairing_tries = pairing_tries + 1,
    pairing_code = case when pairing_tries < 4 then pairing_code end
  where id = e.id and pairing_code is not null;
  return false;
end $$;

create function public.create_profile(p_display_name text, p_avatar text, p_birth_month text, p_terms_version text,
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
  if exists (select 1 from private.refused_addresses where email_hash = v_address) then raise exception 'not_allowed'; end if;
  if p_terms_version is distinct from (select terms_version from private.settings) then raise exception 'invalid_input'; end if;
  v_name := private.clean_line(p_display_name, private.max_length('displayName'));
  perform private.check_content(v_name);
  perform private.check_choice(p_avatar, 'private.avatar');
  v_age := private.band_for(p_birth_month, private.utc_day(now()));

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

-- A locked child account agrees to a guardian: after a store age signal, or when the last one left or withdrew.
create function public.accept_guardian(p_enrollment_id uuid, p_pairing_code text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller('consent_required'); e private.enrollments;
begin
  e := private.lock_enrollment(v_uid, p_enrollment_id);
  if private.account_state(v_uid) <> 'consent_required' then raise exception 'not_allowed'; end if;
  if e.id is null then raise exception 'not_found'; end if;
  if not private.pairing_ok(e, p_pairing_code) then return private.soft_error('wrong_code'); end if;
  -- Theirs from before, if they enrolled a new address of the same child.
  delete from private.enrollments where child_id = v_uid and ended_at is null;
  update private.enrollments set child_id = v_uid, pairing_code = null where id = e.id;
  update private.profiles set consent_lost_at = null, had_guardian = true where id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

create function public.discard_signup() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_user();
begin
  -- Waits for a profile that is being created at this moment, which holds a key lock on this row.
  perform 1 from auth.users where id = v_uid for update;
  if exists (select 1 from private.profiles where id = v_uid) then raise exception 'profile_exists'; end if;
  delete from auth.users where id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

create function public.accept_terms(p_terms_version text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  if p_terms_version is distinct from (select terms_version from private.settings) then raise exception 'invalid_input'; end if;
  update private.profiles set terms_version = p_terms_version, terms_accepted_at = now()
  where id = v_uid and terms_version <> p_terms_version;
  return jsonb_build_object('ok', true);
end $$;

create function public.update_profile(p_display_name text, p_avatar text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); v_name text;
begin
  v_name := private.clean_line(p_display_name, private.max_length('displayName'));
  perform private.check_content(v_name);
  perform private.check_choice(p_avatar, 'private.avatar');
  update private.profiles set display_name = v_name, avatar = p_avatar::private.avatar where id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

create function public.rotate_note_id() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); v text;
begin
  update private.profiles set note_id = private.new_note_id() where id = v_uid returning note_id into v;
  return jsonb_build_object('note_id', v);
end $$;

create function public.set_note_id_lookup(p_enabled boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult();
begin
  if p_enabled is null then raise exception 'invalid_input'; end if;
  update private.profiles set note_id_lookup = p_enabled where id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

create function public.set_preferences(p_patch jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); v jsonb;
begin
  perform private.check_patch(p_patch, '{"theme":"private.theme","stationery":"private.stationery",
    "envelope":"private.envelope","stamp":"private.stamp","seal":"private.seal",
    "animations":"boolean","haptics":"boolean","celebrations":"boolean"}');
  if p_patch ? 'stamp' and not exists (select 1 from private.unlocked_stamps
      where user_id = v_uid and stamp = (p_patch ->> 'stamp')::private.stamp) then
    raise exception 'stamp_locked';
  end if;
  update private.preferences f set
    theme = coalesce((p_patch ->> 'theme')::private.theme, f.theme),
    stationery = coalesce((p_patch ->> 'stationery')::private.stationery, f.stationery),
    envelope = coalesce((p_patch ->> 'envelope')::private.envelope, f.envelope),
    stamp = coalesce((p_patch ->> 'stamp')::private.stamp, f.stamp),
    seal = coalesce((p_patch ->> 'seal')::private.seal, f.seal),
    animations = coalesce((p_patch ->> 'animations')::boolean, f.animations),
    haptics = coalesce((p_patch ->> 'haptics')::boolean, f.haptics),
    celebrations = coalesce((p_patch ->> 'celebrations')::boolean, f.celebrations)
  where f.user_id = v_uid returning to_jsonb(f) - 'user_id' into v;
  return v;
end $$;

-- Acknowledges a notice. The same reply for any id, also one that is already gone.
create function public.dismiss_notice(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  delete from private.notices where id = p_id and user_id = v_uid;
  return jsonb_build_object('ok', true);
end $$;

create function public.list_sessions() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); v_current uuid := (auth.jwt() ->> 'session_id')::uuid;
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'created_at', private.iso(s.created_at),
      'last_used_at', private.iso(coalesce(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at)),
      'user_agent', s.user_agent, 'current', s.id = v_current) order by s.id = v_current desc, s.created_at desc), '[]')
    from auth.sessions s where s.user_id = v_uid and (s.not_after is null or s.not_after > now()));
end $$;

create function public.revoke_session(p_session_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  delete from auth.sessions where id = p_session_id and user_id = v_uid;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.revoke_other_sessions() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  delete from auth.sessions where user_id = v_uid and id <> (auth.jwt() ->> 'session_id')::uuid;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function public.sync_account(), public.my_status(), public.create_profile(text, text, text, text, uuid, text),
  public.accept_guardian(uuid, text), public.discard_signup(), public.accept_terms(text), public.update_profile(text, text), public.rotate_note_id(), public.set_note_id_lookup(boolean),
  public.set_preferences(jsonb), public.dismiss_notice(uuid), public.list_sessions(), public.revoke_session(uuid), public.revoke_other_sessions()
  to authenticated;
