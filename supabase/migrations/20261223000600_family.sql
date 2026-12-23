-- Family: guardian consent, enrolment and controls, and everything that depends on age.

-- Everyone whose data changes together with these accounts: their children, guardians, correspondents and requests.
create function private.related_people(p_ids uuid[]) returns uuid[]
language sql stable set search_path = '' as $$
  with roots as (
    select unnest(p_ids) as id
    union select child_id from private.enrollments where guardian_id = any (p_ids) and ended_at is null)
  select coalesce(array_agg(distinct x.id), '{}') from (
    select id from roots
    union all select guardian_id from private.enrollments where child_id in (select id from roots)
    union all select user_b from private.connections where user_a in (select id from roots)
    union all select user_a from private.connections where user_b in (select id from roots)
    union all select other_id from private.mailbox where owner_id in (select id from roots) and not removed
    union all select from_id from private.requests where to_id in (select id from roots)
    union all select to_id from private.requests where from_id in (select id from roots)
  ) x where x.id is not null
$$;

-- Locks these accounts and everyone related to them, all in id order. When someone new appeared while
-- waiting, the inner block rolls back, which releases its locks, and it starts again.
create function private.lock_with_related(p_ids uuid[]) returns void
language plpgsql volatile set search_path = '' as $$
declare v_ids uuid[];
begin
  loop
    begin
      v_ids := private.related_people(p_ids);
      perform private.lock_people(variadic v_ids);
      if private.related_people(p_ids) <@ v_ids then return; end if;
      raise exception using errcode = 'NTRTY';
    exception when sqlstate 'NTRTY' then null;
    end;
  end loop;
end $$;

-- Takes a child account out of circulation: no connections, open requests or invitations.
create function private.cut_child(p_child uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  update private.connections set ended_at = now() where p_child in (user_a, user_b) and ended_at is null;
  update private.requests set declined_at = now()
  where p_child in (from_id, to_id) and declined_at is null and connected_at is null;
  update private.requests set from_refused_at = now()
  where from_id = p_child and from_refused_at is null and connected_at is null;
  update private.invitations set revoked_at = now() where inviter_id = p_child and used_at is null and revoked_at is null;
  update private.profiles set consent_lost_at = coalesce(consent_lost_at, now()) where id = p_child;
end $$;

-- Withdraws consent for one enrolment, or for all children of a guardian. Everyone related must be locked.
create function private.withdraw_consent(p_enrollment uuid, p_guardian uuid default null) returns void
language plpgsql volatile set search_path = '' as $$
declare e private.enrollments;
begin
  for e in select * from private.enrollments
    where (id = p_enrollment or guardian_id = p_guardian) and ended_at is null
  loop
    update private.consents set status = 'revoked', revoked_at = now() where id = e.consent_id and status = 'granted';
    if e.child_id is not null then perform private.cut_child(e.child_id); end if;
  end loop;
end $$;

-- The caller's child, by profile id, or by enrolment id while the child has not joined yet.
create function private.my_child(p_guardian uuid, p_child uuid) returns private.enrollments
language plpgsql volatile set search_path = '' as $$
declare e private.enrollments;
begin
  for i in 1..2 loop
    select * into e from private.enrollments
    where guardian_id = p_guardian and (child_id = p_child or id = p_child) and ended_at is null;
    if e.id is null then raise exception 'not_found'; end if;
    -- A child who has turned 13 is no longer theirs to manage.
    if i = 1 then perform private.update_band(e.child_id); end if;
  end loop;
  return e;
end $$;

-- Consent --------------------------------------------------------------------------------------

create function public.consent_start(p_notice_version text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); s private.settings; v_id uuid; v_mode text;
begin
  perform private.rate_hit(v_uid, 'consent');
  select * into s from private.settings;
  insert into private.consents (guardian_id, notice_version)
  values (v_uid, private.clean_line(p_notice_version, 50)) returning id into v_id;
  v_mode := case when s.environment = 'development' then 'test'
    when s.consent_provider is not null and s.consent_url is not null then 'live' else 'unavailable' end;
  return jsonb_build_object('consent_id', v_id, 'mode', v_mode,
    'url', case when v_mode = 'live' then replace(s.consent_url, '{consent_id}', v_id::text) end);
end $$;

create function public.consent_test_approve(p_consent_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult();
begin
  if private.is_development() is not true then raise exception 'not_allowed'; end if;
  update private.consents set status = 'granted', provider = 'test', decided_at = now()
  where id = p_consent_id and guardian_id = v_uid and status = 'pending';
  if not found and not exists (select 1 from private.consents
      where id = p_consent_id and guardian_id = v_uid and status = 'granted') then
    raise exception 'not_found';
  end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.consent_status(p_consent_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); v text;
begin
  select status into v from private.consents where id = p_consent_id and guardian_id = v_uid;
  if v is null then raise exception 'not_found'; end if;
  return jsonb_build_object('status', v);
end $$;

-- Called by the consent webhook. A later "no" for a consent that was granted withdraws it.
create function public.consent_record(p_consent_id uuid, p_provider text, p_provider_ref text, p_granted boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare c private.consents; v_enrollment private.enrollments;
begin
  if coalesce(lower(btrim(p_provider)), '') in ('', 'test') or coalesce(btrim(p_provider_ref), '') = '' or p_granted is null
     or p_provider <> (select coalesce(consent_provider, p_provider) from private.settings) then
    raise exception 'invalid_input';
  end if;
  select * into c from private.consents where id = p_consent_id;
  if c.id is null then raise exception 'not_found'; end if;
  select * into v_enrollment from private.enrollments where consent_id = c.id;
  perform private.lock_with_related(array_remove(array[c.guardian_id, v_enrollment.child_id], null));
  select * into c from private.consents where id = p_consent_id for update;

  if c.status = 'pending' then
    if exists (select 1 from private.consents where provider = p_provider and provider_ref = p_provider_ref) then
      raise exception 'invalid_input';
    end if;
    update private.consents set status = case when p_granted then 'granted' else 'declined' end,
      provider = p_provider, provider_ref = p_provider_ref, decided_at = now() where id = c.id;
  elsif c.status = 'granted' and not p_granted then
    select * into v_enrollment from private.enrollments where consent_id = c.id;
    perform private.withdraw_consent(v_enrollment.id);
    update private.consents set status = 'revoked', revoked_at = now() where id = c.id and status = 'granted';
  end if;
  return (select jsonb_build_object('status', status) from private.consents where id = c.id);
end $$;

-- Children -------------------------------------------------------------------------------------

create function public.child_enroll(p_consent_id uuid, p_email text, p_display_name text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_adult();
  v_email text := lower(btrim(coalesce(p_email, ''))); v_hash bytea; v_name text;
  c private.consents; v_by_email private.enrollments; v_by_consent private.enrollments; v_id uuid;
begin
  if char_length(v_email) > 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'invalid_input'; end if;
  v_name := private.clean_line(p_display_name, private.max_length('displayName'));
  perform private.check_content(v_name);
  if v_email = (select lower(email) from auth.users where id = v_uid) then raise exception 'not_allowed'; end if;
  v_hash := private.email_hash(v_email);

  select child_id into v_id from private.enrollments where guardian_id = v_uid and email_hash = v_hash;
  perform private.lock_people(v_uid, v_id);
  perform private.require_adult(); -- a suspension or the store's age signal may have come in while waiting
  select * into c from private.consents where id = p_consent_id and guardian_id = v_uid for update;
  if c.id is null then raise exception 'not_found'; end if;
  if not private.consent_counts(c.id) then raise exception 'consent_required'; end if;

  select * into v_by_email from private.enrollments where guardian_id = v_uid and email_hash = v_hash;
  select * into v_by_consent from private.enrollments where consent_id = c.id;
  if v_by_email.ended_at is not null then raise exception 'not_allowed'; end if;

  if v_by_email.id is not null then
    if v_by_consent.id is not null and v_by_consent.id <> v_by_email.id then raise exception 'invalid_input'; end if;
    -- The same child again, for example after consent was withdrawn: the new consent takes over.
    -- Its 30 days go on: otherwise one guardian could hold up an address for ever.
    update private.enrollments set consent_id = c.id, display_name = v_name,
      -- The same code as before; a new one only when wrong tries used it up.
      pairing_tries = case when pairing_code is null then 0 else pairing_tries end,
      pairing_code = case when child_id is null then coalesce(pairing_code, private.new_pairing_code()) end
    where id = v_by_email.id returning id into v_id;
    if v_by_email.consent_id <> c.id then
      update private.consents set ended_at = now() where id = v_by_email.consent_id and ended_at is null;
    end if;
    update private.profiles set consent_lost_at = null where id = v_by_email.child_id;
  elsif v_by_consent.id is not null then
    -- One consent covers one child. A mistyped address can be corrected until the child has joined.
    if v_by_consent.child_id is not null then raise exception 'invalid_input'; end if;
    update private.enrollments set email_hash = v_hash, display_name = v_name,
      pairing_code = private.new_pairing_code(), pairing_tries = 0
    where id = v_by_consent.id returning id into v_id;
  else
    insert into private.enrollments (guardian_id, consent_id, email_hash, display_name, pairing_code)
    values (v_uid, c.id, v_hash, v_name, private.new_pairing_code()) returning id into v_id;
  end if;
  -- Null when the child has joined before.
  return (select jsonb_build_object('enrollment_id', id, 'pairing_code', pairing_code) from private.enrollments where id = v_id);
end $$;

-- Another code for a child who has not joined yet, with five new tries.
create function public.child_new_pairing_code(p_enrollment_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); v_code text;
begin
  perform private.lock_people(v_uid);
  update private.enrollments set pairing_code = private.new_pairing_code(), pairing_tries = 0
  where id = p_enrollment_id and guardian_id = v_uid and child_id is null and ended_at is null
  returning pairing_code into v_code;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('pairing_code', v_code);
end $$;

create function public.child_set_sharing(p_child_id uuid, p_enabled boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); e private.enrollments := private.my_child(v_uid, p_child_id);
begin
  if p_enabled is null then raise exception 'invalid_input'; end if;
  perform private.lock_people(e.child_id);
  update private.enrollments set sharing_enabled = p_enabled where id = e.id;
  return jsonb_build_object('ok', true);
end $$;

create function public.child_decide_request(p_request_id uuid, p_approve boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); r private.requests; v_from boolean; v_to boolean; v_id uuid;
begin
  if p_approve is null then raise exception 'invalid_input'; end if;
  if not exists (select 1 from private.requests q join private.enrollments e on e.child_id in (q.from_id, q.to_id)
                 where q.id = p_request_id and e.guardian_id = v_uid and e.ended_at is null) then
    raise exception 'not_found';
  end if;
  select * into r from private.requests where id = p_request_id;
  perform private.lock_people(r.from_id, r.target_id);
  select * into r from private.requests where id = p_request_id and cancelled_at is null and connected_at is null
    and expires_at > now() for update;
  if r.id is null then raise exception 'not_found'; end if;
  -- Read after locking, so that a withdrawn consent or a 13th birthday counts.
  select bool_or(e.child_id = r.from_id), bool_or(e.child_id = r.to_id) into v_from, v_to
  from private.enrollments e join private.profiles k on k.id = e.child_id
  where e.guardian_id = v_uid and e.ended_at is null and e.child_id in (r.from_id, r.to_id)
    and private.band_now(k) = 'child' and private.consent_counts(e.consent_id);
  -- For what the child sent, the other person's "no" changes nothing here: this guardian must not learn of it.
  v_from := coalesce(v_from, false) and r.from_refused_at is null;
  v_to := coalesce(v_to, false) and r.declined_at is null
    and exists (select 1 from private.profiles where id = r.from_id and status = 'active');
  if not v_from and not v_to then raise exception 'not_found'; end if;

  -- The child may have asked the same person more than once; only one of those arrived. One decision covers them all.
  for v_id in select id from private.requests where id = r.id
    or (v_from and from_id = r.from_id and target_id = r.target_id and cancelled_at is null and connected_at is null)
    order by id for update
  loop
    if p_approve then
      update private.requests set from_guardian_at = case when v_from then coalesce(from_guardian_at, now()) else from_guardian_at end,
        to_guardian_at = case when v_to and id = r.id then coalesce(to_guardian_at, now()) else to_guardian_at end where id = v_id;
      perform private.finish_request(v_id);
    else
      update private.requests set declined_at = coalesce(declined_at, now()),
        from_refused_at = case when v_from then coalesce(from_refused_at, now()) else from_refused_at end where id = v_id;
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

create function public.child_remove_connection(p_child_id uuid, p_connection_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); e private.enrollments := private.my_child(v_uid, p_child_id);
begin
  -- Only what the guardian sees, which is never an ended one: whether the child kept its letters stays private.
  if not exists (select 1 from private.connections
                 where id = p_connection_id and e.child_id in (user_a, user_b) and private.sees_active(e.child_id, connections)) then
    raise exception 'not_found';
  end if;
  perform private.end_connection(p_connection_id);
  return jsonb_build_object('ok', true);
end $$;

create function public.child_create_invitation(p_child_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); e private.enrollments := private.my_child(v_uid, p_child_id);
begin
  if e.child_id is null then raise exception 'not_found'; end if;
  perform private.lock_people(v_uid, e.child_id);
  perform private.require_adult();
  perform private.rate_hit(v_uid, 'invitation');
  if not private.child_has_consent(e.child_id) then raise exception 'consent_required'; end if;
  return private.new_invitation(e.child_id);
end $$;

create function public.child_revoke_consent(p_child_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); e private.enrollments := private.my_child(v_uid, p_child_id);
begin
  perform private.lock_with_related(array_remove(array[v_uid, e.child_id], null));
  perform private.withdraw_consent(e.id);
  return jsonb_build_object('ok', true);
end $$;

-- After consent was withdrawn: gives the account free, so that the child can accept another guardian. Whoever comes
-- next can export what the child wrote, so only this guardian decides it, also one who was suspended or turned out to be
-- a minor; their consent has ended by that. Purge still deletes the account in time.
create function public.child_release(p_child_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller('suspended', 'consent_required'); e private.enrollments := private.my_child(v_uid, p_child_id);
begin
  if e.child_id is null then raise exception 'not_found'; end if;
  perform private.lock_people(v_uid, e.child_id);
  if private.child_has_consent(e.child_id) then raise exception 'not_allowed'; end if;
  delete from private.enrollments where id = e.id;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- What the auth service and moderation hold about someone, for exports.
create function private.account_facts(p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'email', (select email from auth.users where id = p_user),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('created_at', private.iso(s.created_at),
        'last_used_at', private.iso(coalesce(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at)),
        'user_agent', s.user_agent, 'ip', host(s.ip)) order by s.created_at), '[]')
      from auth.sessions s where s.user_id = p_user),
    'appeals', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'created_at', private.iso(a.created_at),
        'kind', a.kind, 'text', a.body, 'status', a.status, 'decided_at', private.iso(a.decided_at)) order by a.created_at), '[]')
      from private.appeals a where a.user_id = p_user))
$$;

-- What the service holds about the child, and what the child wrote. Letters by other people stay out.
create function public.child_export(p_child_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); e private.enrollments := private.my_child(v_uid, p_child_id); v jsonb;
begin
  if e.child_id is null then raise exception 'not_found'; end if;
  perform private.require_recent_code();
  perform private.rate_hit(v_uid, 'export');
  v := private.account_json(e.child_id);
  return private.account_facts(e.child_id) || jsonb_build_object('exported_at', private.iso(now()),
    'profile', v -> 'profile', 'preferences', v -> 'preferences', 'connections', v -> 'connections', 'stamps', v -> 'stamps',
    'letters', (
      select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'to_id', l.recipient_id, 'body', l.body,
        'stationery', l.stationery, 'envelope', l.envelope, 'stamp', l.stamp, 'seal', l.seal,
        'sent_at', private.iso(l.sent_at)) order by l.sent_at), '[]')
      from private.letters l where l.sender_id = e.child_id),
    'answers', (
      select coalesce(jsonb_agg(jsonb_build_object('letter_id', a.letter_id, 'to_id', l.sender_id, 'body', a.body,
        'stationery', a.stationery, 'answered_at', private.iso(a.answered_at)) order by a.answered_at), '[]')
      from private.answers a join private.letters l on l.id = a.letter_id where a.author_id = e.child_id));
end $$;

-- Also for a guardian who turned out to be a minor.
create function public.child_delete(p_child_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller('consent_required'); e private.enrollments := private.my_child(v_uid, p_child_id);
begin
  perform private.require_recent_code();
  if e.child_id is not null then
    perform private.delete_account(e.child_id, false);
  else
    -- The child may be joining right now; that waits for this lock and then finds nothing.
    perform private.lock_people(v_uid);
    delete from private.enrollments where id = e.id and child_id is null;
    if not found then raise exception 'not_found'; end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Store age signal -----------------------------------------------------------------------------

-- The app store says this person is at most p_max_age. That can only take access away.
create function public.apply_age_signal(p_max_age integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller('consent_required'); v_band private.age_band; p private.profiles;
begin
  if p_max_age is null or p_max_age not between 0 and 150 then raise exception 'invalid_input'; end if;
  v_band := (case when p_max_age < 13 then 'child' when p_max_age < 18 then 'teen' else 'adult' end)::private.age_band;

  perform private.lock_with_related(array[v_uid]);
  select * into p from private.profiles where id = v_uid;
  if v_band < p.age_band and not p.ignores_age_signal then
    -- The real birthday is unknown: assume the stated age was reached today.
    update private.profiles set age_band = v_band, note_id = null, note_id_lookup = false,
      band_before_signal = coalesce(band_before_signal, age_band),
      changes_on_before_signal = case when band_before_signal is null then band_changes_on else changes_on_before_signal end,
      band_changes_on = private.utc_day(now()) + make_interval(years => (case v_band when 'child' then 13 else 18 end) - p_max_age)
    where id = v_uid;
    -- Only an adult can be a guardian.
    perform private.withdraw_consent(null, v_uid);
    -- Strangers cannot reach a minor through a Note ID, in either direction. The senders see no difference.
    update private.requests set declined_at = now()
    where to_id = v_uid and via = 'note_id' and declined_at is null and connected_at is null;
    update private.requests set to_id = null where from_id = v_uid and via = 'note_id' and connected_at is null;
    if v_band = 'child' then perform private.cut_child(v_uid); end if;
  end if;
  return jsonb_build_object('state', private.account_state(v_uid));
end $$;

-- Sign-up hook ---------------------------------------------------------------------------------

-- Runs inside the auth service before an account is created. Nothing is stored about someone who is refused,
-- and every refusal reads the same.
create schema app;
revoke all on schema app from public;
create function app.before_user_created(event jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_band text := event #>> '{user,user_metadata,age_band}'; v_email text := event #>> '{user,email}';
begin
  if v_band in ('teen', 'adult') or (v_band = 'child' and exists (
    select 1 from private.enrollments where email_hash = private.email_hash(v_email)
      and child_id is null and ended_at is null and private.consent_counts(consent_id)))
  then
    return '{}'::jsonb;
  end if;
  return '{"error": {"http_code": 403, "message": "This account cannot be created."}}'::jsonb;
end $$;
grant usage on schema app to supabase_auth_admin;
grant execute on function app.before_user_created(jsonb) to supabase_auth_admin;

grant execute on function public.consent_start(text), public.consent_test_approve(uuid), public.consent_status(uuid),
  public.child_enroll(uuid, text, text), public.child_new_pairing_code(uuid), public.child_set_sharing(uuid, boolean), public.child_decide_request(uuid, boolean),
  public.child_remove_connection(uuid, uuid), public.child_create_invitation(uuid), public.child_revoke_consent(uuid),
  public.child_release(uuid), public.child_export(uuid), public.child_delete(uuid), public.apply_age_signal(integer) to authenticated;
grant execute on function public.consent_record(uuid, text, text, boolean) to service_role;
