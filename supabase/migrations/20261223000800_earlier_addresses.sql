-- The age lock also covers addresses a locked account used before: changing the address and leaving is no way to come back older.

-- Whose earlier address it is, while that account exists: an appeal, a birthday or the guardian's deletion lifts it too.
-- Null once the account is gone; nothing then links the hash to anyone.
alter table private.age_locked_addresses add column user_id uuid references private.profiles (id) on delete set null;
create index age_locked_addresses_user on private.age_locked_addresses (user_id) where user_id is not null;

-- The oldest band that may join with an address of this account; null when leaving locks nothing. Set for a child, and for an
-- adult whom a store age signal lowered to teen.
create function private.age_lock_band(p private.profiles) returns private.age_band
language sql stable set search_path = '' as $$
  select case when private.band_now(p) = 'child' or (private.band_now(p) = 'teen' and p.band_before_signal = 'adult') then private.band_now(p) end
$$;

-- The one order in which everything locks, so that nobody waits in a circle (docs/DATABASE.md):
--   address (advisory) -> sign-in records (auth.users) by id -> people (profiles) by id -> request, invitation, letter, report
--   -> mailbox counters by owner.
-- The auth service sets the order of the first two: a change of address, or removing a user, holds the sign-in record and only then
-- reaches the profile. So nothing may ask for a sign-in record once it holds a profile. Inserting a row that refers to a person counts
-- as holding that profile. Looking a sign-in record up without a lock is always fine.

-- As before, and first the sign-in records of the accounts themselves.
create or replace function private.lock_with_related(p_ids uuid[]) returns void
language plpgsql volatile set search_path = '' as $$
declare v_ids uuid[];
begin
  perform 1 from auth.users where id = any (p_ids) order by id for no key update;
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

-- Runs inside the auth service's change of address, which must neither fail nor answer differently because of this.
-- Only what the account is now counts: somebody who is lowered later, after changing the address, keeps the earlier one free, because
-- closing that would mean keeping the earlier addresses of every adult.
create or replace function private.after_address_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p private.profiles; v_lock private.age_band;
begin
  -- Waits for an appeal, a signal or a birthday that is being settled right now, and then reads what came of it.
  select * into p from private.profiles where id = new.id for no key update;
  v_lock := private.age_lock_band(p);
  update private.reports set subject_email = new.email where subject_id = new.id;
  -- 12 months from the day the address is given up, as when the account is left.
  insert into private.age_locked_addresses as a (email_hash, max_band, user_id)
  select private.email_hash(old.email), v_lock, p.id
  where v_lock is not null and private.email_hash(old.email) <> private.email_hash(new.email)
  on conflict (email_hash) do update set created_at = now(), max_band = least(a.max_band, excluded.max_band),
    -- A stricter lock that another account left there is not this one's to lift.
    user_id = case when a.max_band < excluded.max_band then a.user_id else excluded.user_id end;
  return null;
end $$;

-- The locks on earlier addresses follow the account: gone after an accepted appeal or the birthday, stricter after a lower signal.
create function private.after_band_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v private.age_band := private.age_lock_band(new);
begin
  if v is null then
    delete from private.age_locked_addresses where user_id = new.id;
  else
    update private.age_locked_addresses set max_band = v where user_id = new.id and max_band <> v;
  end if;
  return null;
end $$;
create trigger band_changed after update of age_band, band_before_signal on private.profiles for each row
  when (old.age_band is distinct from new.age_band or old.band_before_signal is distinct from new.band_before_signal)
  execute function private.after_band_changed();

-- As before, and: locks on earlier addresses go when leaving locks nothing.
create or replace function private.delete_account(p_user uuid, p_keep_age_lock boolean default true) returns void
language plpgsql volatile set search_path = '' as $$
declare v_lock private.age_band;
begin
  perform private.lock_with_related(array[p_user]);
  if p_keep_age_lock then select private.age_lock_band(p) into v_lock from private.profiles p where p.id = p_user; end if;
  if v_lock is null then
    delete from private.age_locked_addresses where user_id = p_user;
  else
    insert into private.age_locked_addresses as a (email_hash, max_band)
    select private.email_hash(email), v_lock from auth.users where id = p_user and email is not null
    union select email_hash, v_lock from private.enrollments where child_id = p_user and v_lock = 'child'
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

-- As before, but with the sign-in record, and everybody whom the rest of the call may need, before the first profile: a birthday is
-- settled at the start of whatever the person does that day. Their children too, whom they may be deleting.
create or replace function private.update_band(p_user uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare p private.profiles; v_band private.age_band;
begin
  select * into p from private.profiles where id = p_user;
  if p.id is null or private.band_now(p) = p.age_band then return; end if;

  perform private.lock_with_related(array(select p_user
    union select child_id from private.enrollments where guardian_id = p_user and child_id is not null and ended_at is null));
  select * into p from private.profiles where id = p_user;
  if p.id is null or private.band_now(p) = p.age_band then return; end if;
  v_band := private.band_now(p);

  update private.profiles set
    age_band = v_band,
    band_changes_on = case when v_band = 'teen' then (p.band_changes_on + interval '5 years')::date end,
    -- A Note ID exists from now on, but nobody can use it until its owner switches lookup on.
    note_id = case when v_band = 'adult' then private.new_note_id() end,
    consent_lost_at = null
  where id = p_user;
  update private.enrollments set ended_at = now() where child_id = p_user and ended_at is null;

  perform private.finish_waiting(p_user, private.related_people(array[p_user]));
end $$;

-- As before, but with the sign-in records first.
create or replace function public.report(p_user_id uuid, p_letter_id uuid, p_reason text, p_details text default '') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_user(); v_other uuid;
  v_details text := ''; v_snapshot jsonb; v_id uuid; v_subject uuid; v_email text;
begin
  if p_reason = 'child_safety' then
    -- Its address is kept below. Locked before anything else, also before a birthday of the caller is settled, so that a change of
    -- address is either read here or finds the report. An incoming request stands for whoever sent it, as in known_person.
    perform 1 from auth.users where id in (v_uid, p_user_id, (select from_id from private.requests where id = p_user_id and to_id = v_uid))
    order by id for no key update;
  end if;
  perform private.require_caller('consent_required');
  v_other := private.known_person(v_uid, p_user_id);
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
    -- Someone reported for this must not get away by deleting the account first.
    select id, email into v_subject, v_email from auth.users where id = v_other;
  end if;
  insert into private.reports (reporter_id, reported_id, letter_id, reason, details, snapshot, subject_id, subject_email)
  values (v_uid, v_other, p_letter_id, p_reason::private.report_reason, v_details, v_snapshot, v_subject, v_email)
  returning id into v_id;
  if p_reason in ('child_safety', 'threat', 'self_harm') then
    insert into private.report_alerts (id, reason) values (v_id, p_reason::private.report_reason);
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- As before, but children are deleted before the others are noted, because deleting starts with sign-in records.
create or replace function public.purge_expired() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb := '{}'::jsonb; v_ids uuid[]; v_id uuid; n integer;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('purge_expired', 0)) then return '{"running": true}'::jsonb; end if;

  v_ids := private.children_to_purge();
  if v_ids is not null then
    perform private.lock_with_related(v_ids);
    -- Asked again under the lock: an appeal or a new consent may have come in.
    v_ids := array(select unnest(v_ids) intersect select unnest(private.children_to_purge()));
    foreach v_id in array v_ids loop perform private.delete_account(v_id); end loop;
  end if;
  v := v || jsonb_build_object('child_accounts', coalesce(cardinality(v_ids), 0));

  -- Children without valid consent: note the day it was first seen, for ways of losing consent that did not. Whoever is busy is noted
  -- the next day: waiting for them here, with other people locked, could be a circle.
  update private.profiles set consent_lost_at = now() where id in (
    select p.id from private.profiles p
    where p.age_band = 'child' and p.consent_lost_at is null and private.band_now(p) = 'child'
      and not private.child_has_consent(p.id)
    for no key update skip locked);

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
