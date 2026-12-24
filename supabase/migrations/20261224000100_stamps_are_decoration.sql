-- Nobody earns anything by writing. Giving days and collected stamps are gone, and so is the preferred stamp: the app gives each letter
-- one of its designs, and the server only checks that it knows it. `letters.stamp` is not touched, so every letter keeps the stamp it has.
-- The six functions are as before, without what named these tables. They come first; nothing refers to the tables after that.

create or replace function private.account_json(p_user uuid) returns jsonb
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
  if v_age.band = 'child' then
    update private.enrollments set child_id = v_uid, pairing_code = null where id = e.id;
    -- From here on the account itself says so; leaving again starts a new 12 months.
    delete from private.age_locked_addresses where email_hash = v_address;
  end if;
  return public.sync_account();
end $$;

create or replace function public.set_preferences(p_patch jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); v jsonb;
begin
  perform private.check_patch(p_patch, '{"theme":"private.theme","stationery":"private.stationery",
    "envelope":"private.envelope","seal":"private.seal",
    "animations":"boolean","haptics":"boolean","celebrations":"boolean"}');
  update private.preferences f set
    theme = coalesce((p_patch ->> 'theme')::private.theme, f.theme),
    stationery = coalesce((p_patch ->> 'stationery')::private.stationery, f.stationery),
    envelope = coalesce((p_patch ->> 'envelope')::private.envelope, f.envelope),
    seal = coalesce((p_patch ->> 'seal')::private.seal, f.seal),
    animations = coalesce((p_patch ->> 'animations')::boolean, f.animations),
    haptics = coalesce((p_patch ->> 'haptics')::boolean, f.haptics),
    celebrations = coalesce((p_patch ->> 'celebrations')::boolean, f.celebrations)
  where f.user_id = v_uid returning to_jsonb(f) - 'user_id' into v;
  return v;
end $$;

-- An id that was used before returns the stored letter with the stamp it got then, whatever comes with the repeat.
create or replace function public.send_letter(p_id uuid, p_kind text, p_connection_id uuid, p_body text,
  p_stationery text, p_envelope text, p_stamp text, p_seal text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_caller();
  v_letter jsonb; v_body text; c private.connections; v_other uuid;
begin
  if p_id is null then raise exception 'invalid_input'; end if;
  v_letter := private.sent_before(v_uid, p_id);
  if v_letter is not null then return jsonb_build_object('letter', v_letter); end if;

  perform private.check_choice(p_kind, 'private.letter_kind');
  perform private.check_choice(p_stationery, 'private.stationery');
  perform private.check_choice(p_envelope, 'private.envelope');
  perform private.check_choice(p_stamp, 'private.stamp');
  perform private.check_choice(p_seal, 'private.seal');
  v_body := private.clean_text(p_body, private.max_length(p_kind));
  perform private.check_content(v_body);

  -- A second attempt with the same id waits here and then finds the first one's letter.
  perform private.rate_lock(v_uid, 'letter');
  v_letter := private.sent_before(v_uid, p_id);
  if v_letter is not null then return jsonb_build_object('letter', v_letter); end if;

  select * into c from private.connections where id = p_connection_id and v_uid in (user_a, user_b);
  if c.id is null then raise exception 'not_connected'; end if;
  perform private.lock_people(c.user_a, c.user_b);
  -- Read again: a removal, block, pause, suspension or account deletion may have finished while waiting.
  perform private.require_caller();
  perform private.rate_hit(v_uid, 'letter');
  perform private.check_can_write(v_uid);
  v_other := case when c.user_a = v_uid then c.user_b else c.user_a end;
  perform private.check_connected(v_uid, v_other);

  insert into private.letters (id, kind, sender_id, recipient_id, body, stationery, envelope, stamp, seal, sent_at)
  values (p_id, p_kind::private.letter_kind, v_uid, v_other, v_body, p_stationery::private.stationery,
    p_envelope::private.envelope, p_stamp::private.stamp, p_seal::private.seal, clock_timestamp())
  on conflict (id) do nothing;
  if not found then raise exception 'invalid_input'; end if;

  with counted as (
    update private.mailbox_counters set last_seq = last_seq + 1 where owner_id in (v_uid, v_other)
    returning owner_id, last_seq)
  insert into private.mailbox (owner_id, letter_id, mine, other_id, seq)
  select owner_id, p_id, owner_id = v_uid, case when owner_id = v_uid then v_other else v_uid end, last_seq from counted;

  return jsonb_build_object('letter', private.my_letter(v_uid, p_id));
end $$;

create or replace function public.export_my_data() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller('suspended');
begin
  perform private.require_recent_code();
  perform private.rate_hit(v_uid, 'export');
  return private.account_facts(v_uid) || jsonb_build_object(
    'exported_at', private.iso(now()),
    'account', private.account_json(v_uid),
    'terms_accepted_at', (select private.iso(terms_accepted_at) from private.profiles where id = v_uid),
    'reports_made', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'created_at', private.iso(created_at), 'reason', reason,
        'details', details) order by created_at), '[]') from private.reports where reporter_id = v_uid),
    'letters', (
      select coalesce(jsonb_agg(private.letter_json(m, l, a) order by l.sent_at), '[]')
      from private.mailbox m join private.letters l on l.id = m.letter_id left join private.answers a on a.letter_id = l.id
      where m.owner_id = v_uid and not m.removed));
end $$;

create or replace function public.child_export(p_child_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_adult(); e private.enrollments := private.my_child(v_uid, p_child_id); v jsonb;
begin
  if e.child_id is null then raise exception 'not_found'; end if;
  perform private.require_recent_code();
  perform private.rate_hit(v_uid, 'export');
  v := private.account_json(e.child_id);
  return private.account_facts(e.child_id) || jsonb_build_object('exported_at', private.iso(now()),
    'profile', v -> 'profile', 'preferences', v -> 'preferences', 'connections', v -> 'connections',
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

-- Without `cascade`: anything else that still needs them stops this file, and then nothing of it happens.
drop table private.unlocked_stamps, private.giving_days, private.stamps;
alter table private.preferences drop column stamp;
