-- The iPhone's mailbox on the home screen looks by itself while the app is closed. It never gets the session: whoever holds that can do
-- everything. It gets a key that can ask one question, and the answer is one of eleven pictures.

-- One row for each session at most, and gone with it, whoever ends it. There is no "last used": a look leaves no trace. No index on
-- `user_id`: the rows go with the session, before the profile is reached, and there are only as many as phones with a mailbox.
create table private.mailbox_keys (
  session_id uuid primary key references auth.sessions (id) on delete cascade,
  user_id uuid not null references private.profiles (id) on delete cascade,
  key_hash bytea not null unique
);
alter table private.mailbox_keys enable row level security;
revoke all on private.mailbox_keys from public, anon, authenticated, service_role;

create function private.is_mailbox_key(p_key text) returns boolean
language sql immutable set search_path = '' as $$
  -- The size first: a pattern would read all of a long text.
  select case when octet_length(p_key) = 64 then p_key ~ '^[0-9a-f]{64}$' else false end
$$;

-- A new key for this session instead of the one it had, shown only here. `p_old` is the key the phone still holds, perhaps of an earlier
-- session: it ends too when it is the caller's own. Somebody else's stays, and nobody is told. Not for a child.
-- Locks: the session first, holding nothing else, as whoever ends a session does. Then one call at a time for each person, because two
-- phones that each name the other's key would wait in a circle.
create function public.create_mailbox_key(p_old text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_caller(); v_session uuid := (auth.jwt() ->> 'session_id')::uuid;
  v_key text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if (select private.band_now(p) from private.profiles p where p.id = v_uid) = 'child' then raise exception 'not_allowed'; end if;
  perform 1 from auth.sessions where id = v_session for key share;
  if private.caller_id() is null then raise exception 'not_signed_in'; end if; -- ended while this waited
  perform private.rate_lock(v_uid, 'mailbox_key');

  if private.is_mailbox_key(p_old) then
    delete from private.mailbox_keys where key_hash = private.keyed_hash('mailbox', p_old) and user_id = v_uid;
  end if;
  insert into private.mailbox_keys (session_id, user_id, key_hash) values (v_session, v_uid, private.keyed_hash('mailbox', v_key))
  on conflict (session_id) do update set key_hash = excluded.key_hash;
  return jsonb_build_object('key', v_key);
end $$;

-- The only function a visitor may call. Which picture the mailbox has, by the rule of the app (`hushedPeople` and `findUnopened` in
-- src/data/letters.ts, `mailOf` in src/domain/mailbox.ts; tests/db/mailbox-key.test.mjs compares them), or null: always the same null,
-- whatever the reason. It writes nothing, so it may not use `require_caller`, which settles birthdays.
create function public.mailbox_look(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid; v_quiet uuid[]; v_notes integer; v_questions integer; v_answers integer;
begin
  if private.is_mailbox_key(p_key) then
    select p.id into v_user
    from private.mailbox_keys k
    join auth.sessions s on s.id = k.session_id and s.user_id = k.user_id
    join private.profiles p on p.id = k.user_id
    where k.key_hash = private.keyed_hash('mailbox', p_key) and (s.not_after is null or s.not_after > now())
      and p.status = 'active' and private.band_now(p) <> 'child';
  end if;
  if v_user is null then return '{"mail": null}'::jsonb; end if;

  v_quiet := array(
    select blocked_id from private.blocks where blocker_id = v_user
    union all
    select case when c.user_a = v_user then c.user_b else c.user_a end
    from private.connection_prefs f join private.connections c on c.id = f.connection_id
    where f.owner_id = v_user and f.muted);

  -- All that waits for this person first, by the index on their own rows. With `limit 2` on each kind the database guesses that it will find
  -- two soon, and reads the mailboxes of everybody when there are none. Answers count also when the question was put away.
  with waiting as materialized (
    select m.letter_id, m.mine from private.mailbox m
    where m.owner_id = v_user and not m.removed and m.opened_at is null and (m.mine or not m.archived) and m.other_id <> all (v_quiet))
  select (select count(*) from waiting w join private.letters l on l.id = w.letter_id where not w.mine and l.kind = 'note'),
    (select count(*) from waiting w join private.letters l on l.id = w.letter_id where not w.mine and l.kind = 'question'),
    (select count(*) from waiting w join private.answers a on a.letter_id = w.letter_id where w.mine)
  into v_notes, v_questions, v_answers;

  return jsonb_build_object('mail', case
    when v_notes > 0 and v_questions > 0 and v_answers > 0 then 'everything'
    when v_notes > 0 and v_questions > 0 then 'note_question'
    when v_notes > 0 and v_answers > 0 then 'note_answer'
    when v_questions > 0 and v_answers > 0 then 'question_answer'
    when v_notes > 0 then case when v_notes > 1 then 'notes' else 'note' end
    when v_questions > 0 then case when v_questions > 1 then 'questions' else 'question' end
    when v_answers > 0 then case when v_answers > 1 then 'answers' else 'answer' end
    else 'empty' end);
end $$;

revoke all on function private.is_mailbox_key(text), public.create_mailbox_key(text), public.mailbox_look(text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_mailbox_key(text) to authenticated;
grant execute on function public.mailbox_look(text) to anon;

-- Refuses to install where other rights slipped in: visitors may call `mailbox_look` and nothing else of ours, people nothing of the
-- moderators, and nobody reads the keys.
do $$
declare v text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into v from pg_proc p
  where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace, 'app'::regnamespace) and (
    has_function_privilege('anon', p.oid, 'execute') <> (p.oid = 'public.mailbox_look(text)'::regprocedure)
    or (p.oid = 'public.mailbox_look(text)'::regprocedure and (has_function_privilege('authenticated', p.oid, 'execute')
      or has_function_privilege('service_role', p.oid, 'execute')))
    or p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
      and has_function_privilege('service_role', p.oid, 'execute'));
  if v is not null then raise exception 'These functions are open to the wrong people: %', v; end if;
  if exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) r where has_any_column_privilege(r, 'private.mailbox_keys', 'select, insert, update, references')
      or has_table_privilege(r, 'private.mailbox_keys', 'delete, truncate, trigger')) then
    raise exception 'The keys of the mailbox are open to the wrong people';
  end if;
end $$;

notify pgrst, 'reload schema';
