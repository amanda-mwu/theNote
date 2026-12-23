-- People: requests, invitations, connections, blocks, reports and appeals.

-- Adds one neutral row to "requests out", whoever is or is not at the other end.
create function public.request_by_note_id(p_note_id text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); v_hint text; v_target uuid; v_to uuid;
begin
  v_hint := upper(regexp_replace(left(coalesce(p_note_id, ''), 100), '\s', '', 'g'));
  if v_hint !~ '^NOTE-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$'
     or v_hint = (select note_id from private.profiles where id = v_uid) then
    raise exception 'invalid_input';
  end if;
  perform private.rate_check(v_uid, 'note_id_request');
  select coalesce((select id from private.profiles where note_id = v_hint),
    (select user_id from private.retired_note_ids where note_id = v_hint and user_id <> v_uid)) into v_target;
  perform private.lock_people(v_uid, v_target);
  perform private.require_adult(); -- the store's age signal may have come in while waiting
  perform private.rate_hit(v_uid, 'note_id_request');
  select id into v_target from private.profiles where id = v_target; -- null when deleted meanwhile
  if exists (select 1 from private.requests where from_id = v_uid and hint = v_hint
             and cancelled_at is null and connected_at is null and expires_at > now()) then
    return jsonb_build_object('ok', true);
  end if;

  select p.id into v_to from private.profiles p
  where p.id = v_target and p.note_id = v_hint and p.note_id_lookup and p.status = 'active'
    and not private.blocked_between(v_uid, p.id)
    and not exists (select 1 from private.connections c
      where c.user_a = least(v_uid, p.id) and c.user_b = greatest(v_uid, p.id) and c.ended_at is null)
    -- One request at a time. A "no" holds until that request would have expired, also when the sender cancels
    -- it and asks again.
    and not exists (select 1 from private.requests r
      where r.from_id = v_uid and r.to_id = p.id and r.connected_at is null and r.expires_at > now()
        and (r.declined_at is not null or r.cancelled_at is null));
  insert into private.requests (from_id, to_id, target_id, via, hint) values (v_uid, v_to, v_target, 'note_id', v_hint);
  return jsonb_build_object('ok', true);
end $$;

create function private.new_invitation(p_inviter uuid) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare v_code text := private.random_code(10); i private.invitations;
begin
  insert into private.invitations (inviter_id, code_hash) values (p_inviter, private.keyed_hash('invitation', v_code))
  returning * into i;
  return jsonb_build_object('id', i.id, 'code', v_code, 'expires_at', private.iso(i.expires_at));
end $$;

create function public.create_invitation() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  perform private.rate_hit(v_uid, 'invitation');
  return private.new_invitation(v_uid);
end $$;

create function public.revoke_invitation(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  update private.invitations set revoked_at = coalesce(revoked_at, now()) where id = p_id and inviter_id = v_uid;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- A wrong code must stay counted, so it cannot be raised: that would roll the count back. Instead the
-- response gets status 400 and the body of an ordinary error, which clients cannot tell apart from one.
create function private.soft_error(p_code text) returns jsonb
language plpgsql volatile set search_path = '' as $$
begin
  perform set_config('response.status', '400', true);
  return jsonb_build_object('code', 'P0001', 'message', p_code, 'details', null, 'hint', null);
end $$;

create function public.redeem_invitation(p_code text, p_adult_confirmed boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); v_code text; i private.invitations; v_to uuid; v_adult boolean; v_id uuid;
begin
  perform private.rate_check(v_uid, 'redeem');
  v_code := upper(regexp_replace(left(coalesce(p_code, ''), 100), '[-\s]', '', 'g'));
  select * into i from private.invitations where code_hash = private.keyed_hash('invitation', v_code);
  perform private.lock_people(v_uid, i.inviter_id);
  perform private.require_caller();
  perform private.rate_hit(v_uid, 'redeem');
  if i.id is null or i.inviter_id = v_uid then return private.soft_error('invalid_code'); end if;
  if not exists (select 1 from private.invitations
                 where id = i.id and used_at is null and revoked_at is null and expires_at > now()) then
    return private.soft_error('invalid_code');
  end if;
  -- A minor hears that the code belongs to an adult before anything exists that the adult could accept.
  if (select age_band from private.profiles where id = v_uid) <> 'adult' then
    select private.band_now(p) = 'adult' into v_adult from private.profiles p where p.id = i.inviter_id;
    if v_adult and p_adult_confirmed is not true then
      return jsonb_build_object('ok', false, 'request_id', null, 'other_is_adult', true);
    end if;
  end if;
  update private.invitations set used_at = now() where id = i.id and used_at is null and revoked_at is null;
  if not found then return private.soft_error('invalid_code'); end if;

  -- Already connected: the code is used up and there is nothing to wait for. When the other person is suspended,
  -- it goes on as after an ended connection, but the request leads nowhere.
  if exists (select 1 from private.connections c where c.user_a = least(v_uid, i.inviter_id)
             and c.user_b = greatest(v_uid, i.inviter_id) and private.sees_active(v_uid, c)) then
    return jsonb_build_object('ok', true, 'request_id', null, 'other_is_adult', v_adult);
  end if;
  if not private.blocked_between(v_uid, i.inviter_id) and not exists (
    select 1 from private.connections c where c.user_a = least(v_uid, i.inviter_id)
      and c.user_b = greatest(v_uid, i.inviter_id) and c.ended_at is null) and not exists (
    select 1 from private.requests r where r.from_id = v_uid and r.to_id = i.inviter_id and r.declined_at is null
      and r.cancelled_at is null and r.connected_at is null and r.expires_at > now()) then
    v_to := i.inviter_id;
  end if;
  insert into private.requests (from_id, to_id, target_id, via, hint) values (v_uid, v_to, i.inviter_id, 'invitation', 'Invitation')
  returning id into v_id;
  return jsonb_build_object('ok', true, 'request_id', v_id, 'other_is_adult', v_adult);
end $$;

-- Locks both people and returns the request while it can still be decided.
create function private.open_request(p_id uuid) returns private.requests
language plpgsql volatile set search_path = '' as $$
declare r private.requests;
begin
  select * into r from private.requests where id = p_id;
  perform private.lock_people(r.from_id, r.to_id);
  select * into r from private.requests where id = p_id for update;
  if r.id is null or r.declined_at is not null or r.cancelled_at is not null or r.connected_at is not null
     or r.expires_at <= now() then
    return null;
  end if;
  return r;
end $$;

create function public.accept_request(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); r private.requests := private.open_request(p_id);
begin
  -- A request of someone who is suspended meanwhile is as good as cancelled.
  if r.to_id is distinct from v_uid or not exists (select 1 from private.profiles where id = r.from_id and status = 'active') then
    -- A second tap, or a second device: already done.
    if exists (select 1 from private.requests q join private.connections c
               on c.user_a = least(q.from_id, q.to_id) and c.user_b = greatest(q.from_id, q.to_id)
               where q.id = p_id and q.to_id = v_uid and q.accepted_at is not null and private.sees_active(v_uid, c)) then
      return jsonb_build_object('ok', true, 'needs_guardian', false);
    end if;
    raise exception 'not_found';
  end if;
  update private.requests set accepted_at = coalesce(accepted_at, now()) where id = p_id;
  perform private.finish_request(p_id);
  -- Only a child hears about its own guardian; the other person never learns who is 12.
  return jsonb_build_object('ok', true, 'needs_guardian', r.to_guardian_at is null
    and (select age_band = 'child' from private.profiles where id = v_uid));
end $$;

create function public.decline_request(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  if not exists (select 1 from private.requests where id = p_id and to_id = v_uid) then raise exception 'not_found'; end if;
  perform private.open_request(p_id);
  update private.requests set declined_at = coalesce(declined_at, now()) where id = p_id and connected_at is null;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.cancel_request(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  if not exists (select 1 from private.requests where id = p_id and from_id = v_uid) then raise exception 'not_found'; end if;
  perform private.open_request(p_id);
  update private.requests set cancelled_at = coalesce(cancelled_at, now()) where id = p_id and connected_at is null;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Connections ----------------------------------------------------------------------------------

create function private.end_connection(p_id uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare c private.connections;
begin
  select * into c from private.connections where id = p_id;
  perform private.lock_people(c.user_a, c.user_b);
  update private.connections set ended_at = now() where id = p_id and ended_at is null;
end $$;

create function public.remove_connection(p_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  if not exists (select 1 from private.connections c where c.id = p_id and private.sees_connection(v_uid, c)) then
    raise exception 'not_found';
  end if;
  perform private.end_connection(p_id);
  return jsonb_build_object('ok', true);
end $$;

create function public.set_connection_prefs(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_caller(); s private.connection_prefs; v_text text;
begin
  perform private.check_patch(p_patch, '{"nickname":"text?","label":"private.label?","label_custom":"text?",
    "color":"private.person_color?","favorite":"boolean","muted":"boolean","stationery":"private.stationery?"}');
  perform private.lock_people(v_uid);
  -- Held until the end, because reconnecting replaces the row.
  perform 1 from private.connections c where c.id = p_id and private.sees_connection(v_uid, c) for key share;
  if not found then raise exception 'not_found'; end if;
  insert into private.connection_prefs (owner_id, connection_id) values (v_uid, p_id) on conflict do nothing;
  select * into s from private.connection_prefs where owner_id = v_uid and connection_id = p_id for update;

  -- An empty nickname or custom label clears it.
  if p_patch ? 'nickname' then
    v_text := nullif(p_patch ->> 'nickname', '');
    s.nickname := case when v_text is not null then private.clean_line(v_text, private.max_length('nickname')) end;
  end if;
  if p_patch ? 'label' then s.label := (p_patch ->> 'label')::private.label; end if;
  if p_patch ? 'label_custom' then
    v_text := nullif(p_patch ->> 'label_custom', '');
    s.label_custom := case when v_text is not null then private.clean_line(v_text, private.max_length('customLabel')) end;
  end if;
  if s.label is distinct from 'custom' then s.label_custom := null; end if;
  if p_patch ? 'color' then s.color := (p_patch ->> 'color')::private.person_color; end if;
  if p_patch ? 'stationery' then s.stationery := (p_patch ->> 'stationery')::private.stationery; end if;
  s.favorite := coalesce((p_patch ->> 'favorite')::boolean, s.favorite);
  s.muted := coalesce((p_patch ->> 'muted')::boolean, s.muted);

  update private.connection_prefs set nickname = s.nickname, label = s.label, label_custom = s.label_custom,
    color = s.color, favorite = s.favorite, muted = s.muted, stationery = s.stationery
  where owner_id = v_uid and connection_id = p_id;
  return to_jsonb(s) - 'owner_id' - 'connection_id';
end $$;

-- Blocking and reporting -----------------------------------------------------------------------

-- Someone the caller can see: through a connection, a letter, a block or a request. An incoming request shows
-- no user id, so its own id is accepted as well; otherwise a stranger could not be blocked or reported.
create function private.known_person(p_user uuid, p_id uuid) returns uuid
language plpgsql stable set search_path = '' as $$
declare v uuid;
begin
  select from_id into v from private.requests where id = p_id and to_id = p_user;
  if v is not null then return v; end if;
  if p_id = p_user then raise exception 'invalid_input'; end if;
  if exists (select 1 from private.connections c where c.user_a = least(p_user, p_id) and c.user_b = greatest(p_user, p_id)
             and private.sees_active(p_user, c))
     or exists (select 1 from private.mailbox where owner_id = p_user and other_id = p_id and not removed)
     or exists (select 1 from private.blocks where blocker_id = p_user and blocked_id = p_id) then
    select id into v from private.profiles where id = p_id;
  end if;
  if v is null then raise exception 'not_found'; end if;
  return v;
end $$;

create function public.block_user(p_user_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); v_other uuid := private.known_person(v_uid, p_user_id);
begin
  perform private.lock_people(v_uid, v_other);
  if not exists (select 1 from private.profiles where id = v_other) then raise exception 'not_found'; end if;
  update private.connections set ended_at = now()
  where user_a = least(v_uid, v_other) and user_b = greatest(v_uid, v_other) and ended_at is null;
  -- The name the caller knows: from the request they are looking at, or as it was when the connection ended.
  insert into private.blocks (blocker_id, blocked_id, display_name, avatar)
  select v_uid, v_other, coalesce(case when c.user_a = v_other then c.name_a else c.name_b end, p.display_name),
    coalesce(case when c.user_a = v_other then c.avatar_a else c.avatar_b end, p.avatar)
  from private.profiles p left join private.connections c
    on c.user_a = least(v_uid, v_other) and c.user_b = greatest(v_uid, v_other) and p_user_id = v_other
  where p.id = v_other
  on conflict do nothing;
  -- Their request keeps looking pending to them; the caller's own request simply goes away, also one that never arrived.
  update private.requests set declined_at = now()
  where from_id = v_other and to_id = v_uid and declined_at is null and connected_at is null;
  update private.requests set cancelled_at = now()
  where from_id = v_uid and target_id = v_other and cancelled_at is null and connected_at is null;
  return jsonb_build_object('ok', true);
end $$;

create function public.unblock_user(p_user_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller();
begin
  perform private.lock_people(v_uid, p_user_id);
  delete from private.blocks where blocker_id = v_uid and blocked_id = p_user_id;
  return jsonb_build_object('ok', true);
end $$;

create function public.report(p_user_id uuid, p_letter_id uuid, p_reason text, p_details text default '') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_caller('consent_required');
  v_other uuid := private.known_person(v_uid, p_user_id);
  v_details text := ''; v_snapshot jsonb; v_id uuid; v_subject uuid; v_email text;
begin
  perform private.check_choice(p_reason, 'private.report_reason');
  if btrim(coalesce(p_details, ''), E' \t\r\n') <> '' then
    v_details := private.clean_text(p_details, private.max_length('reportDetails'));
  end if;
  if p_letter_id is not null then
    select jsonb_build_object('kind', l.kind, 'body', l.body, 'sent_at', private.iso(l.sent_at),
      'written_by', case when l.sender_id = v_uid then 'reporter' else 'reported' end,
      'answer', case when a.letter_id is not null then jsonb_build_object('body', a.body,
        'answered_at', private.iso(a.answered_at),
        'written_by', case when a.author_id = v_uid then 'reporter' else 'reported' end) end)
    into v_snapshot
    from private.mailbox m join private.letters l on l.id = m.letter_id left join private.answers a on a.letter_id = l.id
    where m.owner_id = v_uid and m.letter_id = p_letter_id and m.other_id = v_other;
    if v_snapshot is null then raise exception 'not_found'; end if;
  end if;
  perform private.lock_people(v_uid, v_other);
  -- Either account may have been deleted while this waited.
  if (select count(*) from private.profiles where id in (v_uid, v_other)) < 2 then raise exception 'not_found'; end if;
  perform private.rate_hit(v_uid, 'report');
  if p_reason = 'child_safety' then
    -- Someone reported for this must not get away by deleting the account first. Locked, so that a change of address
    -- is either read here or finds the report.
    select id, email into v_subject, v_email from auth.users where id = v_other for share;
  end if;
  insert into private.reports (reporter_id, reported_id, letter_id, reason, details, snapshot, subject_id, subject_email)
  values (v_uid, v_other, p_letter_id, p_reason::private.report_reason, v_details, v_snapshot, v_subject, v_email)
  returning id into v_id;
  if p_reason in ('child_safety', 'threat', 'self_harm') then
    insert into private.report_alerts (id, reason) values (v_id, p_reason::private.report_reason);
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- Locked by a store age signal and nothing else.
create function private.locked_by_signal(p private.profiles) returns boolean
language sql stable set search_path = '' as $$
  select p.age_band = 'child' and p.band_before_signal is not null and not p.had_guardian
$$;

-- Against a suspension, or against a store age signal that locked the account. One open appeal for each;
-- sending another replaces its text.
create function public.submit_appeal(p_text text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller('suspended', 'consent_required'); p private.profiles; v_kind text; v_id uuid;
begin
  perform private.lock_people(v_uid);
  select * into p from private.profiles where id = v_uid;
  if p.status = 'suspended' then
    v_kind := 'suspension';
  elsif private.locked_by_signal(p) then
    v_kind := 'age';
  elsif p.age_band = 'child' and not private.child_has_consent(v_uid) then
    raise exception 'consent_required';
  else
    raise exception 'not_allowed';
  end if;
  insert into private.appeals as a (user_id, kind, body)
  values (v_uid, v_kind, private.clean_text(p_text, private.max_length('reportDetails')))
  on conflict (user_id, kind) where status = 'open' do update set body = excluded.body returning a.id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

grant execute on function public.request_by_note_id(text), public.create_invitation(), public.revoke_invitation(uuid),
  public.redeem_invitation(text, boolean), public.accept_request(uuid), public.decline_request(uuid), public.cancel_request(uuid),
  public.remove_connection(uuid), public.set_connection_prefs(uuid, jsonb), public.block_user(uuid),
  public.unblock_user(uuid), public.report(uuid, uuid, text, text), public.submit_appeal(text) to authenticated;
