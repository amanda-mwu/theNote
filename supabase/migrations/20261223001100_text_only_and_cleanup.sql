-- FROZEN 2026-12-23: tested, do not edit. Words only, and a daily clean-up that neither waits in a circle nor leaves used sign-in tokens behind.

-- As before, and: no control characters (tab and line breaks stay), no placeholder of an embedded object, and no common data URL
-- (`data:image/png;base64,…`). Text that only mentions "data:" stays. Same as in src/domain/text.ts, which takes the control characters
-- out instead; the pattern spells out both cases and all spaces, because the two languages differ in what they mean by them. The size
-- comes first, because normalize() takes a second for 20,000 accents. The longest text allowed is 1,500 characters, and taking one apart
-- gives four at most. Rows from before are not touched.
create or replace function private.clean_text(p_text text, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare
  c_space constant text := E' \t\n\u000b\f\r\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  v text;
begin
  if octet_length(p_text) > 24000 or char_length(p_text) > 6000 then raise exception 'too_long'; end if;
  v := btrim(normalize(btrim(p_text, c_space), NFC), c_space);
  -- Text made only of invisible characters is empty too.
  if v is null or v ~ ('^[' || c_space || private.invisible() || ']*$') then
    raise exception 'empty_text';
  end if;
  if char_length(v) > p_max then raise exception 'too_long'; end if;
  if v ~ E'[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffc\ufffe\uffff]'
     or v ~ ('(?<![A-Za-z0-9_])[dD][aA][tT][aA]:'
       || '([iI][mM][aA][gG][eE]|[aA][uU][dD][iI][oO]|[vV][iI][dD][eE][oO]|[fF][oO][nN][tT]|'
       || '[mM][oO][dD][eE][lL]|[aA][pP][pP][lL][iI][cC][aA][tT][iI][oO][nN]|[tT][eE][xX][tT])'
       || '/[A-Za-z0-9.+-]+(;[A-Za-z0-9=._-]+)*,[' || c_space || ']*[^' || c_space || ']{16}') then
    raise exception 'invalid_input';
  end if;
  return v;
end $$;

-- As before, and: a size.
create or replace function private.check_patch(p_patch jsonb, p_types jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare k text; v jsonb; t text;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'invalid_input'; end if;
  if octet_length(p_patch::text) > 8192 then raise exception 'too_long'; end if;
  for k, v in select * from jsonb_each(p_patch) loop
    t := p_types ->> k;
    if t is null then raise exception 'invalid_input'; end if;
    if jsonb_typeof(v) = 'null' then
      if t not like '%?' then raise exception 'invalid_input'; end if;
      continue;
    end if;
    t := rtrim(t, '?');
    if t in ('boolean', 'true') then
      if jsonb_typeof(v) <> 'boolean' or (t = 'true' and v <> 'true'::jsonb) then raise exception 'invalid_input'; end if;
    elsif jsonb_typeof(v) <> 'string' then
      raise exception 'invalid_input';
    elsif t <> 'text' then
      perform private.check_choice(v #>> '{}', t::regtype);
    end if;
  end loop;
end $$;

-- As before, and: a size for what the provider sends.
create or replace function public.consent_record(p_consent_id uuid, p_provider text, p_provider_ref text, p_granted boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare c private.consents; v_enrollment private.enrollments;
begin
  if coalesce(lower(btrim(p_provider)), '') in ('', 'test') or coalesce(btrim(p_provider_ref), '') = '' or p_granted is null
     or octet_length(p_provider) > 100 or octet_length(p_provider_ref) > 500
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

-- Removes what is over, and says how much. Who is busy keeps theirs until the next day, because waiting while holding other rows can be a
-- circle: busy rows are skipped, and when something that hangs on them is busy, the whole table is left. The condition is asked again once
-- the rows are locked. In `p_over` the row is `t`, and $1 is `p_ids`.
create function private.purge_rows(p_table text, p_over text, p_ids uuid[] default null) returns integer
language plpgsql volatile set search_path = '' set lock_timeout = '10ms' as $$
declare v_rows tid[]; n integer;
begin
  execute format('select array_agg(x.at) from (select t.ctid as at from %s t where %s for update of t skip locked) x', p_table, p_over)
    into v_rows using p_ids;
  execute format('delete from %s t where t.ctid = any ($2) and (%s)', p_table, p_over) using p_ids, v_rows;
  get diagnostics n = row_count;
  return n;
exception when lock_not_available then return 0;
end $$;

-- The same for an account. Its deletion takes many locks, also of other people's mailboxes; it gives up long before the database would
-- look for a circle (a second).
create function private.purge_account(p_user uuid) returns integer
language plpgsql volatile set search_path = '' set lock_timeout = '200ms' as $$
begin
  perform private.delete_account(p_user);
  return 1;
exception when lock_not_available then return 0;
end $$;

-- As before, except where the comments say so. After the first lock on the children nothing here waits.
create or replace function public.purge_expired() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb := '{}'::jsonb; v_ids uuid[]; v_id uuid; n integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('purge_expired', 0)) then return '{"running": true}'::jsonb; end if;

  v_ids := private.children_to_purge();
  if v_ids is not null then
    perform private.lock_with_related(v_ids);
    -- Asked again under the lock: an appeal or a new consent may have come in.
    v_ids := array(select unnest(v_ids) intersect select unnest(private.children_to_purge()));
    foreach v_id in array v_ids loop n := n + private.purge_account(v_id); end loop;
  end if;
  v := v || jsonb_build_object('child_accounts', n);

  -- Children without valid consent: note the day it was first seen, for ways of losing consent that did not. Whoever is busy is noted
  -- the next day: waiting for them here, with other people locked, could be a circle.
  update private.profiles set consent_lost_at = now() where id in (
    select p.id from private.profiles p
    where p.age_band = 'child' and p.consent_lost_at is null and private.band_now(p) = 'child'
      and not private.child_has_consent(p.id)
    for no key update skip locked);

  -- Sign-ups that never became a profile.
  v := v || jsonb_build_object('signups', private.purge_rows('auth.users',
    $q$ greatest(t.created_at, t.last_sign_in_at) < now() - interval '24 hours'
      and not exists (select 1 from private.profiles p where p.id = t.id) $q$));

  -- Whoever uses an enrolment has locked its guardian, so its guardian must be free too.
  select array_agg(id) into v_ids from (
    select g.id from private.profiles g where exists (
      select 1 from private.enrollments e where e.guardian_id = g.id and e.child_id is null and e.created_at < now() - interval '30 days')
    for no key update of g skip locked) x;
  v := v || jsonb_build_object('enrollments', private.purge_rows('private.enrollments',
    $q$ t.guardian_id = any ($1) and t.child_id is null and t.created_at < now() - interval '30 days' $q$, v_ids));
  v := v || jsonb_build_object('consents', private.purge_rows('private.consents',
    $q$ not exists (select 1 from private.enrollments e where e.consent_id = t.id)
      and ((t.status = 'pending' and t.created_at < now() - interval '30 days')
        or (t.status <> 'pending' and greatest(t.decided_at, t.revoked_at, t.ended_at) < now() - interval '3 years')) $q$));

  v := v || jsonb_build_object('requests', private.purge_rows('private.requests',
    $q$ t.expires_at < now() $q$));
  v := v || jsonb_build_object('invitations', private.purge_rows('private.invitations',
    $q$ t.expires_at < now() - interval '30 days' $q$));
  v := v || jsonb_build_object('rate_events', private.purge_rows('private.rate_events',
    $q$ t.at < now() - interval '7 days' $q$));

  -- Safety net for letters nobody can see any more, for example after an account was removed by hand.
  v := v || jsonb_build_object('letters', private.purge_rows('private.letters',
    $q$ not exists (select 1 from private.mailbox m where m.letter_id = t.id and not m.removed) $q$));
  -- Ended connections, with their nicknames, once neither person has letters from the other.
  v := v || jsonb_build_object('connections', private.purge_rows('private.connections',
    $q$ t.ended_at < now() - interval '30 days' and not exists (
      select 1 from private.mailbox m where not m.removed
        and ((m.owner_id = t.user_a and m.other_id = t.user_b) or (m.owner_id = t.user_b and m.other_id = t.user_a))) $q$));

  v := v || jsonb_build_object('audit', private.purge_rows('private.audit',
    $q$ t.at < now() - interval '2 years'
      and not exists (select 1 from private.reports r where r.id = t.report_id and r.held_at is not null) $q$));
  v := v || jsonb_build_object('reports', private.purge_rows('private.reports',
    $q$ t.closed_at < now() - interval '180 days' and t.held_at is null $q$));
  v := v || jsonb_build_object('appeals', private.purge_rows('private.appeals',
    $q$ t.decided_at < now() - interval '180 days' $q$));
  v := v || jsonb_build_object('refused_addresses', private.purge_rows('private.refused_addresses',
    $q$ t.created_at < now() - interval '2 years' $q$));
  v := v || jsonb_build_object('age_locked_addresses', private.purge_rows('private.age_locked_addresses',
    $q$ t.created_at < now() - interval '12 months' $q$));
  v := v || jsonb_build_object('deletions', private.purge_rows('private.deletions',
    $q$ t.deleted_on < private.utc_day(now()) - 35 $q$));
  v := v || jsonb_build_object('auth_log', private.purge_rows('auth.audit_log_entries',
    $q$ t.created_at < now() - interval '30 days' $q$));

  -- The auth service writes a new row about once an hour of use and never removes the used ones. A used one that comes back is how it
  -- notices a stolen token and ends that session, so they stay for 90 days. The one before the current stays for good: a phone that never
  -- got the reply to its last refresh comes back with it.
  v := v || jsonb_build_object('refresh_tokens', private.purge_rows('auth.refresh_tokens',
    $q$ t.revoked and t.updated_at < now() - interval '90 days'
      and not exists (select 1 from auth.refresh_tokens c where c.parent = t.token and c.session_id = t.session_id and not c.revoked) $q$));
  v := v || jsonb_build_object('sign_in_attempts', private.purge_rows('auth.flow_state',
    $q$ t.created_at < now() - interval '24 hours' $q$));
  return v;
end $$;
