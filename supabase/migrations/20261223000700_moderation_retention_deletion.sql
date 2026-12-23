-- Export, account deletion, moderation and retention.

create function public.export_my_data() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller('suspended');
begin
  perform private.require_recent_code();
  perform private.rate_hit(v_uid, 'export');
  return private.account_facts(v_uid) || jsonb_build_object(
    'exported_at', private.iso(now()),
    'account', private.account_json(v_uid),
    'terms_accepted_at', (select private.iso(terms_accepted_at) from private.profiles where id = v_uid),
    'giving_days', (select coalesce(jsonb_agg(day order by day), '[]') from private.giving_days where user_id = v_uid),
    'reports_made', (
      select coalesce(jsonb_agg(jsonb_build_object('id', id, 'created_at', private.iso(created_at), 'reason', reason,
        'details', details) order by created_at), '[]') from private.reports where reporter_id = v_uid),
    'letters', (
      select coalesce(jsonb_agg(private.letter_json(m, l, a) order by l.sent_at), '[]')
      from private.mailbox m join private.letters l on l.id = m.letter_id left join private.answers a on a.letter_id = l.id
      where m.owner_id = v_uid and not m.removed));
end $$;

-- Deletion -------------------------------------------------------------------------------------

-- Removes one account and everything it wrote. The delete triggers tell the other mailboxes. A child's address, and the one the
-- guardian enrolled, stay locked for teens and adults, unless the guardian is the one who deletes. The address of an adult whom the
-- store called a teen stays locked for adults.
create function private.delete_account(p_user uuid, p_keep_age_lock boolean default true) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform private.lock_with_related(array[p_user]);
  if p_keep_age_lock then
    insert into private.age_locked_addresses as a (email_hash, max_band)
    select distinct h.email_hash, private.band_now(p) from private.profiles p cross join lateral (
      select private.email_hash(email) as email_hash from auth.users where id = p.id and email is not null
      union select email_hash from private.enrollments where child_id = p.id and private.band_now(p) = 'child') h
    where p.id = p_user and (private.band_now(p) = 'child' or (private.band_now(p) = 'teen' and p.band_before_signal = 'adult'))
    on conflict (email_hash) do update set created_at = now(), max_band = least(a.max_band, excluded.max_band);
  end if;
  perform private.withdraw_consent(null, p_user);
  delete from private.answers where author_id = p_user;
  delete from private.letters where sender_id = p_user;
  -- Letters to this person that their writer had already deleted have no reader left.
  delete from private.letters l where recipient_id = p_user
    and not exists (select 1 from private.mailbox m where m.letter_id = l.id and m.owner_id <> p_user and not m.removed);
  -- Sessions, profile and everything that belongs to it go with the auth user.
  delete from auth.users where id = p_user;
end $$;

-- Everybody can always leave, also a locked child account.
create function public.delete_my_account() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller('suspended', 'consent_required');
begin
  perform private.require_recent_code();
  perform private.delete_account(v_uid);
  return jsonb_build_object('ok', true);
end $$;

-- Moderation (service_role only) ----------------------------------------------------------------

create function private.log_action(p_moderator text, p_action text, p_report uuid default null, p_appeal uuid default null,
  p_note text default null) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if coalesce(btrim(p_moderator), '') = '' then raise exception 'invalid_input'; end if;
  insert into private.audit (moderator, action, report_id, appeal_id, note)
  values (btrim(p_moderator), p_action, p_report, p_appeal, nullif(left(btrim(p_note), 2000), ''));
end $$;

-- A list without content; reading a report goes through mod_view_report, which is logged.
create function public.mod_list_reports(p_status text default 'open') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_status is null or p_status not in ('open', 'escalated', 'closed') then raise exception 'invalid_input'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'created_at', private.iso(created_at), 'reason', reason,
      'status', status, 'has_letter', snapshot is not null, 'held', held_at is not null)
      order by reason <> 'child_safety', reason not in ('threat', 'self_harm'), created_at), '[]')
    from private.reports where status = p_status);
end $$;

create function public.mod_view_report(p_id uuid, p_moderator text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.reports;
begin
  select * into r from private.reports where id = p_id;
  if r.id is null then raise exception 'not_found'; end if;
  perform private.log_action(p_moderator, 'view', r.id);
  return jsonb_build_object('id', r.id, 'created_at', private.iso(r.created_at), 'reason', r.reason, 'details', r.details,
    'status', r.status, 'held_at', private.iso(r.held_at), 'letter', r.snapshot,
    -- They deleted their account, but suspending still refuses their address.
    'left_but_known', r.reported_id is null and coalesce(r.subject_email, r.held_reported_email) is not null,
    'reporter', (select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'age_band', private.band_now(p))
                 from private.profiles p where p.id = r.reporter_id),
    'reported', (select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'age_band', private.band_now(p),
                 'status', p.status, 'reports', (select count(*) from private.reports x where x.reported_id = p.id))
                 from private.profiles p where p.id = r.reported_id),
    'history', (select jsonb_agg(jsonb_build_object('at', private.iso(a.at), 'moderator', a.moderator, 'action', a.action,
                'note', a.note) order by a.id) from private.audit a where a.report_id = r.id));
end $$;

create function public.mod_act(p_report_id uuid, p_moderator text, p_action text, p_note text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  r private.reports; v_email text; v_returned uuid; v_target uuid;
  v_suspend boolean := p_action in ('suspend', 'suspend_and_remove');
  v_remove boolean := p_action in ('remove_letter', 'suspend_and_remove');
begin
  if p_action is null or p_action not in ('dismiss', 'warn', 'remove_letter', 'suspend', 'suspend_and_remove', 'escalate') then
    raise exception 'invalid_input';
  end if;
  select * into r from private.reports where id = p_report_id;
  if r.id is null then raise exception 'not_found'; end if;
  -- People before the report, as everywhere: account deletion locks in that order too.
  if v_suspend then
    v_email := coalesce(r.subject_email, r.held_reported_email);
    if v_email is not null then
      perform private.lock_address(private.email_hash(v_email));
      -- Someone who left may be back already, under the same address.
      select p.id into v_returned from auth.users u join private.profiles p on p.id = u.id where lower(u.email) = lower(v_email);
    end if;
  end if;
  perform private.lock_with_related(array_remove(array[r.reporter_id, r.reported_id, v_returned], null));
  select * into r from private.reports where id = p_report_id for update;
  if r.status = 'closed' then raise exception 'not_allowed'; end if;

  if v_remove then
    if r.letter_id is null then raise exception 'invalid_input'; end if;
    -- What the reported person wrote: their letter, or only their answer to the reporter's question.
    delete from private.letters where id = r.letter_id and sender_id = r.reported_id;
    delete from private.answers where letter_id = r.letter_id and author_id = r.reported_id;
  end if;
  if p_action = 'warn' then
    -- They see that there is a warning, never the note. Someone who has left cannot be warned.
    if r.reported_id is null then raise exception 'not_found'; end if;
    insert into private.notices (user_id) values (r.reported_id);
  elsif v_suspend then
    update private.profiles set status = 'suspended' where id = coalesce(r.reported_id, v_returned) returning id into v_target;
    if v_target is null and v_email is null then raise exception 'not_found'; end if;
    perform private.withdraw_consent(null, v_target);
    if v_email is not null then
      insert into private.refused_addresses as a (email_hash, user_id) values (private.email_hash(v_email), v_target)
      on conflict (email_hash) do update set user_id = coalesce(excluded.user_id, a.user_id), created_at = now();
    end if;
  end if;

  update private.reports set status = case when p_action = 'escalate' then 'escalated' else 'closed' end,
    closed_at = case when p_action <> 'escalate' then now() end where id = r.id;
  perform private.log_action(p_moderator, p_action, r.id, null, p_note);
  return jsonb_build_object('ok', true);
end $$;

-- A held report survives purge and account deletion, together with the ids and addresses of the people in it.
create function public.mod_set_legal_hold(p_report_id uuid, p_moderator text, p_hold boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare r private.reports;
begin
  if p_hold is null then raise exception 'invalid_input'; end if;
  select * into r from private.reports where id = p_report_id for update;
  if r.id is null then raise exception 'not_found'; end if;
  if p_hold and r.held_at is null then
    update private.reports set held_at = now(), held_reporter_id = reporter_id, held_reported_id = coalesce(reported_id, subject_id),
      held_reporter_email = (select email from auth.users where id = reporter_id),
      held_reported_email = coalesce((select email from auth.users where id = reported_id), subject_email) where id = r.id;
  elsif not p_hold and r.held_at is not null then
    -- The law asks for at least one year.
    if r.held_at > now() - interval '1 year' then raise exception 'not_allowed'; end if;
    update private.reports set held_at = null, held_reporter_id = null, held_reported_id = null,
      held_reporter_email = null, held_reported_email = null where id = r.id;
  end if;
  perform private.log_action(p_moderator, case when p_hold then 'hold' else 'release_hold' end, r.id);
  return jsonb_build_object('ok', true);
end $$;

-- An appeal has no separate view, so reading the list is what gets logged.
create function public.mod_list_appeals(p_moderator text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.log_action(p_moderator, 'list_appeals');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'created_at', private.iso(a.created_at), 'kind', a.kind, 'text', a.body,
      'user', jsonb_build_object('id', p.id, 'display_name', p.display_name, 'age_band', private.band_now(p)))
      order by a.created_at), '[]')
    from private.appeals a join private.profiles p on p.id = a.user_id where a.status = 'open');
end $$;

-- p_uphold = true: the suspension, or the age restriction, stands. false: it is lifted.
create function public.mod_decide_appeal(p_id uuid, p_moderator text, p_uphold boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid; a private.appeals; p private.profiles;
begin
  if p_uphold is null then raise exception 'invalid_input'; end if;
  select user_id into v_user from private.appeals where id = p_id;
  perform private.lock_with_related(array_remove(array[v_user], null));
  select * into a from private.appeals where id = p_id and status = 'open' for update;
  if a.id is null then raise exception 'not_found'; end if;

  if not p_uphold and a.kind = 'suspension' then
    update private.profiles set status = 'active' where id = v_user;
    perform private.finish_waiting(v_user, private.related_people(array[v_user]));
  elsif not p_uphold then
    select * into p from private.profiles where id = v_user;
    -- The person may have accepted a guardian since; then it is theirs to manage.
    if private.locked_by_signal(p) is not true then raise exception 'not_allowed'; end if;
    -- The band from before; if a birthday has passed since, the next call moves it on. Lookup stays off, and
    -- connections that ended stay ended.
    update private.profiles set age_band = p.band_before_signal, band_changes_on = p.changes_on_before_signal,
      note_id = case when p.band_before_signal = 'adult' then private.new_note_id() end,
      band_before_signal = null, changes_on_before_signal = null, consent_lost_at = null, ignores_age_signal = true
    where id = v_user;
    -- Also when an earlier account with this address left while it was locked.
    delete from private.age_locked_addresses
    where email_hash = (select private.email_hash(email) from auth.users where id = v_user);
  end if;
  update private.appeals set status = case when p_uphold then 'upheld' else 'lifted' end, decided_at = now() where id = a.id;
  perform private.log_action(p_moderator, (case when p_uphold then 'uphold_' else 'lift_' end) || a.kind, null, a.id);
  return jsonb_build_object('ok', true);
end $$;

-- Retention --------------------------------------------------------------------------------------

-- Child accounts 30 days after consent was lost, or 12 months after their last use. Not while an appeal is open.
create function private.children_to_purge() returns uuid[]
language sql stable set search_path = '' as $$
  select array_agg(p.id) from private.profiles p join auth.users u on u.id = p.id
  where p.age_band = 'child' and private.band_now(p) = 'child'
    and not exists (select 1 from private.appeals a where a.user_id = p.id and a.status = 'open')
    and ((p.consent_lost_at < now() - interval '30 days' and not private.child_has_consent(p.id))
      or greatest(p.created_at, u.last_sign_in_at, (
          select max(coalesce(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at)) from auth.sessions s where s.user_id = p.id)
        ) < now() - interval '12 months')
$$;

-- Run daily. The periods are promised in docs/PRIVACY.md; change both together.
create function public.purge_expired() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb := '{}'::jsonb; v_ids uuid[]; v_id uuid; n integer;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('purge_expired', 0)) then return '{"running": true}'::jsonb; end if;

  -- Children without valid consent: note the day it was first seen, for ways of losing consent that did not.
  update private.profiles p set consent_lost_at = now()
  where p.age_band = 'child' and p.consent_lost_at is null and private.band_now(p) = 'child'
    and not private.child_has_consent(p.id);
  v_ids := private.children_to_purge();
  if v_ids is not null then
    perform private.lock_with_related(v_ids);
    -- Asked again under the lock: an appeal or a new consent may have come in.
    v_ids := array(select unnest(v_ids) intersect select unnest(private.children_to_purge()));
    foreach v_id in array v_ids loop perform private.delete_account(v_id); end loop;
  end if;
  v := v || jsonb_build_object('child_accounts', coalesce(cardinality(v_ids), 0));

  -- Sign-ups that never became a profile. Locked first and checked again, because one may be finishing now.
  select array_agg(id) into v_ids from (
    select u.id from auth.users u
    where greatest(u.created_at, u.last_sign_in_at) < now() - interval '24 hours'
      and not exists (select 1 from private.profiles p where p.id = u.id)
    for update of u skip locked) x;
  delete from auth.users u where u.id = any (v_ids) and not exists (select 1 from private.profiles p where p.id = u.id);
  get diagnostics n = row_count; v := v || jsonb_build_object('signups', n);

  delete from private.enrollments where child_id is null and created_at < now() - interval '30 days';
  get diagnostics n = row_count; v := v || jsonb_build_object('enrollments', n);
  delete from private.consents c where not exists (select 1 from private.enrollments e where e.consent_id = c.id)
    and ((c.status = 'pending' and c.created_at < now() - interval '30 days')
      or (c.status <> 'pending' and greatest(c.decided_at, c.revoked_at, c.ended_at) < now() - interval '3 years'));
  get diagnostics n = row_count; v := v || jsonb_build_object('consents', n);

  delete from private.requests where expires_at < now();
  get diagnostics n = row_count; v := v || jsonb_build_object('requests', n);
  delete from private.invitations where expires_at < now() - interval '30 days';
  get diagnostics n = row_count; v := v || jsonb_build_object('invitations', n);
  delete from private.rate_events where at < now() - interval '7 days';
  get diagnostics n = row_count; v := v || jsonb_build_object('rate_events', n);

  -- Safety net for letters nobody can see any more, for example after an account was removed by hand.
  delete from private.letters l where not exists (select 1 from private.mailbox m where m.letter_id = l.id and not m.removed);
  get diagnostics n = row_count; v := v || jsonb_build_object('letters', n);
  -- Ended connections, with their nicknames, once neither person has letters from the other.
  delete from private.connections c where c.ended_at < now() - interval '30 days' and not exists (
    select 1 from private.mailbox m where not m.removed
      and ((m.owner_id = c.user_a and m.other_id = c.user_b) or (m.owner_id = c.user_b and m.other_id = c.user_a)));
  get diagnostics n = row_count; v := v || jsonb_build_object('connections', n);

  delete from private.audit a where a.at < now() - interval '2 years'
    and not exists (select 1 from private.reports r where r.id = a.report_id and r.held_at is not null);
  get diagnostics n = row_count; v := v || jsonb_build_object('audit', n);
  delete from private.reports where closed_at < now() - interval '180 days' and held_at is null;
  get diagnostics n = row_count; v := v || jsonb_build_object('reports', n);
  delete from private.appeals where decided_at < now() - interval '180 days';
  get diagnostics n = row_count; v := v || jsonb_build_object('appeals', n);
  delete from private.refused_addresses where created_at < now() - interval '2 years';
  get diagnostics n = row_count; v := v || jsonb_build_object('refused_addresses', n);
  delete from private.age_locked_addresses where created_at < now() - interval '12 months';
  get diagnostics n = row_count; v := v || jsonb_build_object('age_locked_addresses', n);
  delete from private.deletions where deleted_on < private.utc_day(now()) - 35;
  get diagnostics n = row_count; v := v || jsonb_build_object('deletions', n);
  delete from auth.audit_log_entries where created_at < now() - interval '30 days';
  get diagnostics n = row_count; v := v || jsonb_build_object('auth_log', n);
  return v;
end $$;

grant execute on function public.export_my_data(), public.delete_my_account() to authenticated;
grant execute on function public.mod_list_reports(text), public.mod_view_report(uuid, text), public.mod_act(uuid, text, text, text),
  public.mod_set_legal_hold(uuid, text, boolean), public.mod_list_appeals(text), public.mod_decide_appeal(uuid, text, boolean),
  public.purge_expired() to service_role;

-- Refuses to install on a server where other rights slipped in: visitors may call nothing, people nothing of the moderators.
do $$
declare v text;
begin
  select string_agg(p.proname, ', ') into v from pg_proc p
  where p.pronamespace = 'public'::regnamespace and (has_function_privilege('anon', p.oid, 'execute')
    or has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute'));
  if v is not null then raise exception 'These functions are open to the wrong people: %', v; end if;
end $$;

notify pgrst, 'reload schema';
