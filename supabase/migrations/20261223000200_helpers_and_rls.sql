-- Who is calling, shared rules, locking, and row-level security.
--
-- Lock order, always the same: rate limit or address (advisory) -> people (profiles, by id) -> request, invitation or
-- letter -> mailbox counters (by owner).

-- Caller ---------------------------------------------------------------------------------------

-- The signed-in person, or null when the token has no user or its session has ended.
create function private.caller_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.user_id
  from auth.sessions s
  where s.id = nullif(auth.jwt() ->> 'session_id', '')::uuid
    and s.user_id = auth.uid()
    and auth.jwt() ->> 'role' = 'authenticated'
    and (s.not_after is null or s.not_after > now())
$$;

create function private.utc_day(p_at timestamptz) returns date
language sql immutable strict set search_path = '' as $$ select (p_at at time zone 'UTC')::date $$;

create function private.iso(p_at timestamptz) returns text
language sql immutable strict set search_path = '' as $$
  select to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

create function private.is_development() returns boolean
language sql stable set search_path = '' as $$ select environment = 'development' from private.settings $$;

-- Ages -----------------------------------------------------------------------------------------

-- A birthday counts from the first day of the month after the birth month.
create function private.band_for(p_birth_month text, p_today date, out band private.age_band, out changes_on date)
language plpgsql immutable set search_path = '' as $$
declare v_month date; v_birthday date;
begin
  if p_birth_month is null or p_birth_month !~ '^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$' then
    raise exception 'invalid_input';
  end if;
  v_month := make_date(left(p_birth_month, 4)::int, right(p_birth_month, 2)::int, 1);
  v_birthday := (v_month + interval '1 month')::date;
  if v_month > p_today or v_month + interval '125 years' < date_trunc('month', p_today::timestamp) then raise exception 'invalid_input'; end if;
  if v_birthday + interval '12 years' > p_today then raise exception 'age_ineligible'; end if;
  if v_birthday + interval '13 years' > p_today then
    band := 'child'; changes_on := v_birthday + interval '13 years';
  elsif v_birthday + interval '18 years' > p_today then
    band := 'teen'; changes_on := v_birthday + interval '18 years';
  else
    band := 'adult';
  end if;
end $$;

-- The band that applies today, also for someone who has not opened the app since it changed.
create function private.band_now(p private.profiles) returns private.age_band
language sql stable set search_path = '' as $$
  select (case
    when p.band_changes_on is null or p.band_changes_on > private.utc_day(now()) then p.age_band::text
    when p.age_band = 'child' and p.band_changes_on + interval '5 years' > private.utc_day(now()) then 'teen'
    else 'adult' end)::private.age_band
$$;

-- Text -----------------------------------------------------------------------------------------

-- Characters that show nothing: joiners, marks for direction and style, fillers, tags. Also in src/domain/text.ts.
create function private.invisible() returns text
language sql immutable set search_path = '' as $$
  select E'\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0'
    || E'\ufff0-\ufffb\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0000-\U000e0fff'
$$;

-- Trims what JavaScript's trim() trims, normalises to NFC and counts code points.
create function private.clean_text(p_text text, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare
  c_space constant text := E' \t\n\u000b\f\r\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  v text;
begin
  if char_length(p_text) > 20000 then raise exception 'too_long'; end if;
  v := btrim(normalize(btrim(p_text, c_space), NFC), c_space);
  -- Text made only of invisible characters is empty too.
  if v is null or v ~ ('^[' || c_space || private.invisible() || ']*$') then
    raise exception 'empty_text';
  end if;
  if char_length(v) > p_max then raise exception 'too_long'; end if;
  return v;
end $$;

-- One line, in which nothing is hidden: two names that look the same should be the same. Spaces of every kind and number
-- become one. Control and invisible characters are refused, except where writing needs them: inside emoji, and joiners
-- between letters of the scripts that use them (Arabic, Persian, the scripts of India). Same as cleanName and checkName in src/domain/text.ts.
-- Letters of different alphabets that look alike are not found.
create function private.clean_line(p_text text, p_max integer) returns text
language plpgsql immutable set search_path = '' as $$
declare
  c_joined constant text := E'\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\u0900-\u0dff\u2190-\u2bff\U0001f000-\U0001faff';
  c_symbol constant text := E'\u00a9\u00ae\u203c-\u2bff\u3030\u303d\u3297\u3299\U0001f000-\U0001faff';
  v text := regexp_replace(private.clean_text(p_text, 20000), E'[ \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+', ' ', 'g');
  v_rest text;
begin
  if char_length(v) > p_max then raise exception 'too_long'; end if;
  -- Flags such as Scotland's, keycaps, emoji style, joiners. What is left may hold nothing invisible.
  v_rest := regexp_replace(v, E'\U0001f3f4[\U000e0030-\U000e0039\U000e0061-\U000e007a]{1,6}\U000e007f', E'\U0001f3f4', 'g');
  v_rest := regexp_replace(v_rest, E'([0-9#*])\ufe0f\u20e3', E'\\1\u20e3', 'g');
  v_rest := regexp_replace(v_rest, '(?<=[' || c_joined || E'\ufe0f])[\u200c\u200d](?=[' || c_joined || '])', '', 'g');
  v_rest := regexp_replace(v_rest, '([' || c_symbol || E'])\ufe0f', E'\\1', 'g');
  if v_rest ~ (E'[\u0001-\u001f\u007f-\u009f\u2028\u2029' || private.invisible() || ']') then raise exception 'invalid_input'; end if;
  return v;
end $$;

-- Folds case, accents, full-width letters, common digit swaps and punctuation, so phrases compare as plain words.
create function private.fold_text(p_text text) returns text
language sql immutable strict set search_path = '' as $$
  select btrim(regexp_replace(
    translate(
      regexp_replace(lower(normalize(p_text, NFKD)), E'[\u0300-\u036f\u200b-\u200f\u2060\ufeff''\u2019]', '', 'g'),
      '013457@$', 'oieastas'),
    '[^[:alnum:]]+', ' ', 'g'))
$$;
alter table private.blocked_phrases add check (phrase <> '' and phrase = private.fold_text(phrase));

-- A small net for the most severe phrases. It does not replace reports and human moderation (docs/DATABASE.md).
-- Whole commands and threats only, so that "please don't kill yourself" from a worried friend still arrives.
insert into private.blocked_phrases values
  ('kys'), ('go kill yourself'), ('just kill yourself'), ('you should kill yourself'), ('kill yourself now'),
  ('go hang yourself'), ('you should hang yourself'), ('go die'), ('you should die'), ('slit your wrists'),
  ('drink bleach'), ('i will kill you'), ('im going to kill you'), ('i am going to kill you'), ('i will rape you'),
  ('im going to rape you'), ('i am going to rape you'), ('you deserve to be raped'), ('send nudes'), ('send me nudes'),
  ('send me a nude'), ('send me naked pictures'), ('send me naked photos'), ('send me naked pics');

create function private.check_content(p_text text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if exists (select 1 from private.blocked_phrases
             where position(' ' || phrase || ' ' in ' ' || private.fold_text(p_text) || ' ') > 0) then
    raise exception 'content_blocked';
  end if;
end $$;

-- Refuses a value that is not in the given catalogue.
create function private.check_choice(p_value text, p_type regtype) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_enum where enumtypid = p_type and enumlabel = p_value) then
    raise exception 'invalid_input';
  end if;
end $$;

-- Validates a patch object: only known keys, each of its type. A type with `?` may also be null,
-- `true` accepts nothing but true, any other name is a catalogue.
create function private.check_patch(p_patch jsonb, p_types jsonb) returns void
language plpgsql stable set search_path = '' as $$
declare k text; v jsonb; t text;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'invalid_input'; end if;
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

-- Codes ----------------------------------------------------------------------------------------

create function private.random_code(p_length integer) returns text
language plpgsql volatile set search_path = '' as $$
declare
  c_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  v text := ''; b integer;
begin
  while char_length(v) < p_length loop
    b := get_byte(extensions.gen_random_bytes(1), 0);
    -- 240 is a multiple of 30; higher values are dropped so that every letter is equally likely.
    if b < 240 then v := v || substr(c_alphabet, b % 30 + 1, 1); end if;
  end loop;
  return v;
end $$;

create function private.keyed_hash(p_purpose text, p_text text) returns bytea
language sql stable set search_path = '' as $$
  select extensions.hmac(convert_to(p_purpose || ':' || p_text, 'UTF8'), pepper, 'sha256') from private.settings
$$;

-- Six digits, each code equally likely.
create function private.new_pairing_code() returns text
language plpgsql volatile set search_path = '' as $$
declare b bytea; n integer;
begin
  loop
    b := extensions.gen_random_bytes(3);
    n := get_byte(b, 0) * 65536 + get_byte(b, 1) * 256 + get_byte(b, 2);
    exit when n < 16000000;
  end loop;
  return lpad((n % 1000000)::text, 6, '0');
end $$;

create function private.email_hash(p_email text) returns bytea
language sql stable set search_path = '' as $$ select private.keyed_hash('email', lower(btrim(p_email))) $$;

create function private.new_note_id() returns text
language plpgsql volatile set search_path = '' as $$
declare v text;
begin
  loop
    v := 'NOTE-' || private.random_code(6);
    exit when not exists (select 1 from private.profiles where note_id = v)
      and not exists (select 1 from private.retired_note_ids where note_id = v);
  end loop;
  return v;
end $$;

-- Locks and limits -----------------------------------------------------------------------------

-- Everything that changes what exists between people first locks all of them here, in one order.
create function private.lock_people(variadic p_ids uuid[]) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform 1 from private.profiles where id = any (p_ids) order by id for no key update;
end $$;

-- Held while an address is refused or used for a new profile, so that one always sees the other. Taken before people.
create function private.lock_address(p_hash bytea) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('address:' || encode(p_hash, 'hex'), 0))
$$;

create function private.rate_lock(p_user uuid, p_action text) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('rate:' || p_action || ':' || p_user, 0))
$$;

-- Refuses whoever has used up their attempts, without counting. Before anything is looked up for them.
create function private.rate_check(p_user uuid, p_action text) returns void
language plpgsql volatile set search_path = '' as $$
begin
  if exists (
    select 1 from private.rate_limits l
    where l.action = p_action
      and (select count(*) from private.rate_events e
           where e.user_id = p_user and e.action = p_action and e.at > clock_timestamp() - l.per) >= l.max
  ) then
    raise exception 'rate_limited';
  end if;
end $$;

-- Counts one attempt, or refuses it. An error raised later in the same call takes the count back.
-- Call it after lock_people: the new row holds on to the profile, and an account deletion would wait for it in a circle.
create function private.rate_hit(p_user uuid, p_action text) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform private.rate_lock(p_user, p_action);
  perform private.rate_check(p_user, p_action);
  insert into private.rate_events (user_id, action) values (p_user, p_action);
end $$;

-- Consent and account state --------------------------------------------------------------------

-- Test consent never counts outside development, whatever the row says.
create function private.consent_counts(p_consent uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.consents c
    where c.id = p_consent and c.status = 'granted' and c.ended_at is null and (c.provider <> 'test' or private.is_development()))
$$;

create function private.child_has_consent(p_child uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.enrollments e
    where e.child_id = p_child and e.ended_at is null and private.consent_counts(e.consent_id))
$$;

create function private.blocked_between(p_one uuid, p_two uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from private.blocks where (blocker_id = p_one and blocked_id = p_two)
                                                 or (blocker_id = p_two and blocked_id = p_one))
$$;

-- However a connection ends, both people keep seeing the name and picture the other had at that moment. A later
-- display name would be a way to go on writing, and to go on watching.
create function private.freeze_names() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select display_name, avatar into new.name_a, new.avatar_a from private.profiles where id = new.user_a;
  select display_name, avatar into new.name_b, new.avatar_b from private.profiles where id = new.user_b;
  return new;
end $$;
create trigger freeze_names before update on private.connections for each row
  when (old.ended_at is null and new.ended_at is not null) execute function private.freeze_names();

-- Whether this person sees the connection as a current one. While the other person is suspended it looks ended.
create function private.sees_active(p_user uuid, c private.connections) returns boolean
language sql stable set search_path = '' as $$
  select c.ended_at is null and exists (select 1 from private.profiles o
    where o.id = case when c.user_a = p_user then c.user_b else c.user_a end and o.status = 'active')
$$;

-- Whether this person's app shows the connection. An ended one is shown while they have letters of it. One they
-- cannot see is `not_found`; anything else would tell whether the other person still has letters.
create function private.sees_connection(p_user uuid, c private.connections) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(p_user in (c.user_a, c.user_b) and (private.sees_active(p_user, c) or exists (
    select 1 from private.mailbox m where m.owner_id = p_user and not m.removed
      and m.other_id = case when c.user_a = p_user then c.user_b else c.user_a end)), false)
$$;

create function private.connect(p_one uuid, p_two uuid) returns void
language plpgsql volatile set search_path = '' as $$
begin
  -- Always a new row, without the old nicknames: an old one would only still be there if somebody kept letters.
  delete from private.connections
  where user_a = least(p_one, p_two) and user_b = greatest(p_one, p_two) and ended_at is not null;
  insert into private.connections (user_a, user_b) values (least(p_one, p_two), greatest(p_one, p_two))
  on conflict (user_a, user_b) do nothing;
  -- Every other request between them is settled too, also one that was declined earlier or never arrived.
  update private.requests set connected_at = now()
  where connected_at is null and ((from_id = p_one and target_id = p_two) or (from_id = p_two and target_id = p_one));
end $$;

-- Connects two people once the recipient accepted and the guardian of each child involved approved.
-- Both people must be locked.
create function private.finish_request(p_id uuid) returns boolean
language plpgsql volatile set search_path = '' as $$
declare r private.requests; v_from private.profiles; v_to private.profiles;
begin
  select * into r from private.requests where id = p_id for update;
  select * into v_from from private.profiles where id = r.from_id;
  select * into v_to from private.profiles where id = r.to_id;
  -- While one of them is suspended it goes on waiting; see private.finish_waiting.
  if v_from.status is distinct from 'active' or v_to.status is distinct from 'active' or r.accepted_at is null or r.declined_at is not null
     or r.cancelled_at is not null or r.connected_at is not null or r.expires_at <= now()
     or (private.band_now(v_from) = 'child' and r.from_guardian_at is null)
     or (private.band_now(v_to) = 'child' and r.to_guardian_at is null)
     or private.blocked_between(r.from_id, r.to_id) then
    return false;
  end if;
  perform private.connect(r.from_id, r.to_id);
  return true;
end $$;

-- Acceptances that could not take effect before: a guardian was missing, or somebody was suspended. Everyone in
-- p_locked is locked; requests with anyone else have to wait.
create function private.finish_waiting(p_user uuid, p_locked uuid[]) returns void
language plpgsql volatile set search_path = '' as $$
declare v_request uuid;
begin
  for v_request in select id from private.requests
    where p_user in (from_id, to_id) and from_id = any (p_locked) and to_id = any (p_locked)
      and accepted_at is not null and connected_at is null
  loop
    perform private.finish_request(v_request);
  end loop;
end $$;

-- Moves someone to their next age band when the date has passed.
create function private.update_band(p_user uuid) returns void
language plpgsql volatile set search_path = '' as $$
declare p private.profiles; v_band private.age_band; v_ids uuid[];
begin
  select * into p from private.profiles where id = p_user;
  if p.id is null or private.band_now(p) = p.age_band then return; end if;

  select array_agg(id) into v_ids from (
    select p_user as id
    union select unnest(array[from_id, to_id]) from private.requests
      where p_user in (from_id, to_id) and accepted_at is not null and connected_at is null) x
    where id is not null;
  perform private.lock_people(variadic v_ids);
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

  perform private.finish_waiting(p_user, v_ids);
end $$;

-- Enrolments with valid consent for this person's verified address that nobody has joined yet. They are only
-- offers: the person has to choose one (create_profile, accept_guardian). While an account still belongs to an
-- earlier guardian, only that guardian's offers count; see child_release.
create function private.open_enrollments(p_user uuid) returns setof private.enrollments
language sql stable set search_path = '' as $$
  select e.* from auth.users u
  join private.enrollments e on e.email_hash = private.email_hash(u.email)
  where u.id = p_user and u.email_confirmed_at is not null and e.child_id is null and e.ended_at is null
    and e.guardian_id <> p_user and private.consent_counts(e.consent_id)
    and not exists (select 1 from private.enrollments h
      where h.child_id = p_user and h.ended_at is null and h.guardian_id <> e.guardian_id)
  order by e.created_at, e.id
$$;

create function private.account_state(p_user uuid) returns text
language plpgsql volatile set search_path = '' as $$
declare p private.profiles;
begin
  perform private.update_band(p_user);
  select * into p from private.profiles where id = p_user;
  return case
    when p.id is null and exists (select 1 from private.open_enrollments(p_user)) then 'child_enrolled'
    when p.id is null then 'needs_profile'
    when p.status = 'suspended' then 'suspended'
    when p.age_band = 'child' and not private.child_has_consent(p_user) then 'consent_required'
    else 'active' end;
end $$;

-- Every function starts with require_caller, or with require_user where no profile is needed.
create function private.require_user() returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v uuid := private.caller_id();
begin
  if v is null then raise exception 'not_signed_in'; end if;
  return v;
end $$;

create function private.require_caller(variadic p_also_allow text[] default '{}') returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v uuid := private.require_user(); v_state text := private.account_state(v);
begin
  if v_state = 'active' or v_state = any (p_also_allow) then return v; end if;
  raise exception '%', case when v_state in ('needs_profile', 'child_enrolled') then 'no_profile' else v_state end;
end $$;

create function private.require_adult() returns uuid
language plpgsql volatile set search_path = '' as $$
declare v uuid := private.require_caller();
begin
  if (select age_band from private.profiles where id = v) <> 'adult' then raise exception 'not_allowed'; end if;
  return v;
end $$;

-- The store reviewers' account, the only one that may have a password. Only an administrator can set this.
create function private.is_review(p_app_meta_data jsonb) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(p_app_meta_data -> 'review' = 'true'::jsonb, false) $$;

-- An email code entered within the last ten minutes, as recorded in the signed token. For the review account its
-- password counts as well.
create function private.require_recent_code() returns void
language plpgsql stable set search_path = '' as $$
declare
  v_amr jsonb := auth.jwt() -> 'amr'; v_ok boolean;
  v_review boolean := (select private.is_review(raw_app_meta_data) from auth.users where id = private.caller_id());
begin
  if jsonb_typeof(v_amr) = 'array' then
    select bool_or(case when (a ->> 'method' = 'otp' or (a ->> 'method' = 'password' and v_review))
        and jsonb_typeof(a -> 'timestamp') = 'number'
      then to_timestamp((a ->> 'timestamp')::double precision)
           between now() - interval '10 minutes' and now() + interval '1 minute' end)
    into v_ok from jsonb_array_elements(v_amr) a;
  end if;
  if v_ok is not true then raise exception 'reauth_required'; end if;
end $$;

-- The auth service -----------------------------------------------------------------------------
-- It shares this database and lets anyone set a password, for any address before its owner joins, and signed-in
-- people any phone number. These triggers
-- hold whichever way it, the dashboard or an administrator writes.

create function private.no_password() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_review(new.raw_app_meta_data) then
    new.encrypted_password := '';
  elsif session_user = 'supabase_auth_admin' then
    -- Through the auth service everyone who knows the review password could change it. Only SQL can.
    new.encrypted_password := case when tg_op = 'UPDATE' then old.encrypted_password else '' end;
  end if;
  new.phone := null; new.phone_confirmed_at := null; new.phone_change := '';
  return new;
end $$;
create trigger no_password before insert or update on auth.users for each row execute function private.no_password();

-- Signed-in people can store anything in their user metadata, at sign-up also in the identity. Only what the auth service
-- itself needs stays, and only as the short values it writes. The address and id in the identity are its own.
create function private.known_metadata(p_data jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(case when jsonb_typeof(p_data) = 'object' then p_data else '{}' end)
  where (key = 'age_band' and value in ('"child"', '"teen"', '"adult"'))
     or (key in ('email_verified', 'phone_verified') and jsonb_typeof(value) = 'boolean')
$$;
create function private.no_user_metadata() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.raw_user_meta_data := private.known_metadata(new.raw_user_meta_data);
  return new;
end $$;
create trigger no_user_metadata before insert or update on auth.users for each row execute function private.no_user_metadata();
create function private.no_identity_metadata() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.identity_data := private.known_metadata(new.identity_data)
    || jsonb_strip_nulls(jsonb_build_object('sub', new.user_id, 'email', left(new.identity_data ->> 'email', 320)));
  return new;
end $$;
create trigger no_identity_metadata before insert or update on auth.identities for each row execute function private.no_identity_metadata();

-- The auth service copies a phone number into two more places. Refusing the first undoes the whole request.
create function private.no_phone() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'phone numbers are not used';
end $$;
create trigger no_phone before insert or update on auth.identities
  for each row when (new.provider = 'phone') execute function private.no_phone();

-- Keeps the address of a suspended person refused, however the account is deleted.
create function private.before_user_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.email is not null and exists (select 1 from private.profiles where id = old.id and status = 'suspended') then
    insert into private.refused_addresses (email_hash, user_id) values (private.email_hash(old.email), old.id)
    on conflict (email_hash) do update set created_at = now();
  end if;
  return old;
end $$;
create trigger keep_refused before delete on auth.users for each row execute function private.before_user_deleted();

-- A child_safety report keeps the address of whoever it is about; it follows a change of address, so that suspending
-- after they left refuses the one they used last.
create function private.after_address_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.reports set subject_email = new.email where subject_id = new.id;
  return null;
end $$;
create trigger follow_address after update on auth.users for each row
  when (new.email is not null and new.email is distinct from old.email) execute function private.after_address_changed();

-- However an account ends: its id is noted, for a restore from a backup. And the auth service logs addresses and never
-- removes them.
create function private.after_users_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.deletions (id) select id from gone on conflict do nothing;
  delete from auth.audit_log_entries l using gone g
  where g.id::text in (l.payload ->> 'actor_id', l.payload #>> '{traits,user_id}')
     or lower(g.email) in (lower(l.payload ->> 'actor_username'), lower(l.payload #>> '{traits,user_email}'));
  return null;
end $$;
create trigger forget_users after delete on auth.users
  referencing old table as gone for each statement execute function private.after_users_deleted();

create function private.after_status_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'suspended' then
    insert into private.refused_addresses (email_hash, user_id)
    select private.email_hash(email), new.id from auth.users where id = new.id and email is not null
    on conflict (email_hash) do update set user_id = excluded.user_id, created_at = now();
  else
    delete from private.refused_addresses where user_id = new.id;
  end if;
  return null;
end $$;
create trigger status_changed after update of status on private.profiles
  for each row when (old.status is distinct from new.status) execute function private.after_status_changed();

create function private.after_note_id_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.retired_note_ids (note_id, user_id) values (old.note_id, old.id) on conflict do nothing;
  return null;
end $$;
create trigger note_id_changed after update of note_id on private.profiles for each row
  when (old.note_id is not null and old.note_id is distinct from new.note_id) execute function private.after_note_id_changed();

-- An enrolment that disappears, for whatever reason, ends its consent; the consent record stays.
create function private.after_enrollments_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update private.consents set ended_at = now() where ended_at is null and id in (select consent_id from gone);
  return null;
end $$;
create trigger enrollments_deleted after delete on private.enrollments
  referencing old table as gone for each statement execute function private.after_enrollments_deleted();

-- Mailboxes ------------------------------------------------------------------------------------

-- Gives the affected mailbox rows new positions, and with p_remove turns them into tombstones.
-- Rows that already are tombstones stay untouched: moving them would reveal what the other person did.
create function private.touch_mailboxes(p_letters uuid[], p_remove boolean, p_owner uuid default null) returns void
language plpgsql volatile set search_path = '' as $$
begin
  perform 1 from private.mailbox_counters
  where owner_id in (select owner_id from private.mailbox
                     where letter_id = any (p_letters) and not removed and (p_owner is null or owner_id = p_owner))
  order by owner_id for update;

  with live as (
    select owner_id, letter_id, row_number() over (partition by owner_id order by seq) as n
    from private.mailbox
    where letter_id = any (p_letters) and not removed and (p_owner is null or owner_id = p_owner)
  ), counted as (
    update private.mailbox_counters c set last_seq = c.last_seq + x.n
    from (select owner_id, count(*) as n from live group by owner_id) x
    where c.owner_id = x.owner_id
    returning c.owner_id, c.last_seq - x.n as base
  )
  update private.mailbox m set
    seq = counted.base + live.n,
    removed = p_remove,
    other_id = case when not p_remove then m.other_id end,
    opened_at = case when not p_remove then m.opened_at end,
    favorite = m.favorite and not p_remove,
    archived = m.archived and not p_remove,
    later = m.later and not p_remove
  from live join counted using (owner_id)
  where m.owner_id = live.owner_id and m.letter_id = live.letter_id;
end $$;

-- However a letter or answer disappears (account deletion, moderation, retention), devices hear about it.
create function private.after_letters_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.touch_mailboxes(array(select id from gone), true);
  return null;
end $$;
create trigger letters_deleted after delete on private.letters
  referencing old table as gone for each statement execute function private.after_letters_deleted();

create function private.after_answers_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.touch_mailboxes(
    array(select g.letter_id from gone g join private.letters l on l.id = g.letter_id), false);
  return null;
end $$;
create trigger answers_deleted after delete on private.answers
  referencing old table as gone for each statement execute function private.after_answers_deleted();

-- Row-level security ---------------------------------------------------------------------------
-- On for every table. Tables without a policy below are closed to everyone but their owner.

do $$
declare t regclass;
begin
  for t in select oid from pg_class where relnamespace = 'private'::regnamespace and relkind = 'r' loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated, service_role', t);
  end loop;
end $$;

grant usage on schema private to authenticated;

create policy own on private.profiles for select to authenticated using (id = (select private.caller_id()));
create policy own on private.preferences for select to authenticated using (user_id = (select private.caller_id()));
create policy own on private.giving_days for select to authenticated using (user_id = (select private.caller_id()));
create policy own on private.unlocked_stamps for select to authenticated using (user_id = (select private.caller_id()));
create policy own on private.invitations for select to authenticated using (inviter_id = (select private.caller_id()));
create policy own on private.reports for select to authenticated using (reporter_id = (select private.caller_id()));
create policy own on private.notices for select to authenticated using (user_id = (select private.caller_id()));
create policy own on private.mailbox for select to authenticated using (owner_id = (select private.caller_id()));
create policy in_my_mailbox on private.letters for select to authenticated using (
  exists (select 1 from private.mailbox m
          where m.owner_id = (select private.caller_id()) and m.letter_id = letters.id and not m.removed));
create policy in_my_mailbox on private.answers for select to authenticated using (
  exists (select 1 from private.mailbox m
          where m.owner_id = (select private.caller_id()) and m.letter_id = answers.letter_id and not m.removed));

grant select (id, display_name, avatar, age_band, status, note_id, note_id_lookup, terms_version, created_at) on private.profiles to authenticated;
grant select on private.preferences, private.giving_days, private.unlocked_stamps, private.notices, private.mailbox, private.letters,
  private.answers to authenticated;
grant select (id, inviter_id, created_at, expires_at, used_at, revoked_at) on private.invitations to authenticated;
grant select (id, reporter_id, created_at, status) on private.reports to authenticated;

grant execute on function private.caller_id(), private.require_user(), private.require_caller(text[]), private.iso(timestamptz)
  to authenticated;
