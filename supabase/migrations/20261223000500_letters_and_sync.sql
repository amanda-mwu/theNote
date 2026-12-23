-- Letters, answers, private state and incremental sync.

create function private.letter_json(m private.mailbox, l private.letters, a private.answers) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'kind', l.kind, 'mine', m.mine, 'other_id', m.other_id, 'body', l.body,
    'stationery', l.stationery, 'envelope', l.envelope, 'stamp', l.stamp, 'seal', l.seal, 'sent_at', private.iso(l.sent_at),
    'answer', case when a.letter_id is not null then
      jsonb_build_object('body', a.body, 'stationery', a.stationery, 'answered_at', private.iso(a.answered_at)) end,
    'opened_at', private.iso(m.opened_at), 'favorite', m.favorite, 'archived', m.archived, 'later', m.later)
$$;
grant execute on function private.letter_json(private.mailbox, private.letters, private.answers) to authenticated;

create function private.my_letter(p_user uuid, p_letter uuid) returns jsonb
language sql stable set search_path = '' as $$
  select private.letter_json(m, l, a) from private.mailbox m
  join private.letters l on l.id = m.letter_id left join private.answers a on a.letter_id = l.id
  where m.owner_id = p_user and m.letter_id = p_letter and not m.removed
$$;

-- The stored letter when this id was used before, or null when the id is free.
create function private.sent_before(p_user uuid, p_id uuid) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare m private.mailbox;
begin
  select * into m from private.mailbox where letter_id = p_id order by owner_id = p_user desc limit 1;
  if m.letter_id is null then return null; end if;
  if m.owner_id <> p_user or not m.mine then raise exception 'invalid_input'; end if;
  -- The same reply whether or not the other person still has it.
  if m.removed then raise exception 'not_found'; end if;
  return private.my_letter(p_user, p_id);
end $$;

create function private.check_can_write(p_user uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if exists (select 1 from private.enrollments where child_id = p_user and ended_at is null and not sharing_enabled) then
    raise exception 'sharing_paused';
  end if;
end $$;

-- Whether two people can write to each other now. Both must be locked. A suspended person receives nothing; the
-- writer is told no more than after a removal.
create function private.check_connected(p_user uuid, p_other uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from private.connections
                 where user_a = least(p_user, p_other) and user_b = greatest(p_user, p_other) and ended_at is null)
     or private.blocked_between(p_user, p_other)
     or not exists (select 1 from private.profiles where id = p_other and status = 'active') then
    raise exception 'not_connected';
  end if;
end $$;

create function public.send_letter(p_id uuid, p_kind text, p_connection_id uuid, p_body text,
  p_stationery text, p_envelope text, p_stamp text, p_seal text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_caller();
  v_letter jsonb; v_body text; c private.connections; v_other uuid;
  v_now timestamptz; v_days integer; v_stamp private.stamp;
begin
  if p_id is null then raise exception 'invalid_input'; end if;
  v_letter := private.sent_before(v_uid, p_id);
  if v_letter is not null then return jsonb_build_object('letter', v_letter, 'new_stamp', null); end if;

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
  if v_letter is not null then return jsonb_build_object('letter', v_letter, 'new_stamp', null); end if;

  select * into c from private.connections where id = p_connection_id and v_uid in (user_a, user_b);
  if c.id is null then raise exception 'not_connected'; end if;
  perform private.lock_people(c.user_a, c.user_b);
  -- Read again: a removal, block, pause, suspension or account deletion may have finished while waiting.
  perform private.require_caller();
  perform private.rate_hit(v_uid, 'letter');
  perform private.check_can_write(v_uid);
  v_other := case when c.user_a = v_uid then c.user_b else c.user_a end;
  perform private.check_connected(v_uid, v_other);
  if not exists (select 1 from private.unlocked_stamps where user_id = v_uid and stamp = p_stamp::private.stamp) then
    raise exception 'stamp_locked';
  end if;

  v_now := clock_timestamp();
  insert into private.letters (id, kind, sender_id, recipient_id, body, stationery, envelope, stamp, seal, sent_at)
  values (p_id, p_kind::private.letter_kind, v_uid, v_other, v_body, p_stationery::private.stationery,
    p_envelope::private.envelope, p_stamp::private.stamp, p_seal::private.seal, v_now)
  on conflict (id) do nothing;
  if not found then raise exception 'invalid_input'; end if;

  with counted as (
    update private.mailbox_counters set last_seq = last_seq + 1 where owner_id in (v_uid, v_other)
    returning owner_id, last_seq)
  insert into private.mailbox (owner_id, letter_id, mine, other_id, seq)
  select owner_id, p_id, owner_id = v_uid, case when owner_id = v_uid then v_other else v_uid end, last_seq from counted;

  -- The sender is locked, so two sends cannot both be the one that reaches a threshold.
  insert into private.giving_days (user_id, day) values (v_uid, private.utc_day(v_now)) on conflict do nothing;
  if found then
    select count(*) into v_days from private.giving_days where user_id = v_uid;
    insert into private.unlocked_stamps (user_id, stamp)
    select v_uid, stamp from private.stamps where giving_days = v_days on conflict do nothing returning stamp into v_stamp;
  end if;
  return jsonb_build_object('letter', private.my_letter(v_uid, p_id), 'new_stamp', v_stamp);
end $$;

create function public.send_answer(p_letter_id uuid, p_body text, p_stationery text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); v_body text; l private.letters; v_answer text;
begin
  select x.* into l from private.letters x join private.mailbox m on m.letter_id = x.id
  where x.id = p_letter_id and m.owner_id = v_uid and not m.removed;
  if l.id is null then raise exception 'not_found'; end if;
  if l.recipient_id <> v_uid or l.kind <> 'question' then raise exception 'not_allowed'; end if;
  v_body := private.clean_text(p_body, private.max_length('answer'));

  -- Two devices answering at once wait here; the second one sees the first answer.
  perform private.rate_lock(v_uid, 'answer');
  perform private.lock_people(l.sender_id, v_uid);
  perform private.require_caller(); -- a suspension may have finished while waiting
  if not exists (select 1 from private.mailbox where owner_id = v_uid and letter_id = l.id and not removed) then
    raise exception 'not_found';
  end if;
  select body into v_answer from private.answers where letter_id = l.id;
  if v_answer = v_body then return jsonb_build_object('letter', private.my_letter(v_uid, l.id)); end if;
  if v_answer is not null then raise exception 'already_answered'; end if;

  perform private.check_choice(p_stationery, 'private.stationery');
  perform private.check_content(v_body);
  perform private.check_can_write(v_uid);
  perform private.check_connected(v_uid, l.sender_id);
  perform private.rate_hit(v_uid, 'answer');
  insert into private.answers (letter_id, author_id, body, stationery, answered_at)
  values (l.id, v_uid, v_body, p_stationery::private.stationery, clock_timestamp());
  perform private.touch_mailboxes(array[l.id], false);
  return jsonb_build_object('letter', private.my_letter(v_uid, l.id));
end $$;

create function public.set_letter_state(p_letter_id uuid, p_patch jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := private.require_caller(); m private.mailbox;
begin
  perform private.check_patch(p_patch,
    '{"opened":"true","favorite":"boolean","archived":"boolean","later":"boolean","deleted":"true"}');
  perform private.lock_people(v_uid);
  -- Two people deleting at once must see each other, or nobody would purge the letter.
  if p_patch ? 'deleted' then perform 1 from private.letters where id = p_letter_id for update; end if;
  select * into m from private.mailbox where owner_id = v_uid and letter_id = p_letter_id;
  if m.letter_id is null or (m.removed and not p_patch ? 'deleted') then raise exception 'not_found'; end if;
  if m.removed then return jsonb_build_object('ok', true); end if;

  if p_patch ? 'deleted' then
    perform private.touch_mailboxes(array[p_letter_id], true, v_uid);
    delete from private.letters l where l.id = p_letter_id
      and not exists (select 1 from private.mailbox x where x.letter_id = l.id and not x.removed);
  else
    update private.mailbox set
      opened_at = case when p_patch ? 'opened' then coalesce(opened_at, now()) else opened_at end,
      favorite = coalesce((p_patch ->> 'favorite')::boolean, favorite),
      archived = coalesce((p_patch ->> 'archived')::boolean, archived),
      later = coalesce((p_patch ->> 'later')::boolean, later)
    where owner_id = v_uid and letter_id = p_letter_id;
    perform private.touch_mailboxes(array[p_letter_id], false, v_uid);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Pages through the caller's mailbox by position. The cursor is the last position seen.
create function public.sync_letters(p_cursor text default null, p_limit integer default 200) returns jsonb
language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_uid uuid := private.require_caller();
  v_after bigint := 0;
  v_limit integer := least(greatest(coalesce(p_limit, 200), 1), 500);
begin
  if p_cursor is not null then
    if p_cursor !~ '^[0-9]{1,18}$' then raise exception 'invalid_input'; end if;
    v_after := p_cursor::bigint;
    -- Positions never disappear from a mailbox. One beyond the last comes from before a restore: the phone has to start again.
    if v_after > 0 and not exists (select 1 from private.mailbox where owner_id = v_uid and seq >= v_after) then
      raise exception 'invalid_input';
    end if;
  end if;
  return (
    with found as materialized (
      select m.letter_id, m.seq, m.removed from private.mailbox m
      where m.owner_id = v_uid and m.seq > v_after order by m.seq limit v_limit + 1
    ), page as materialized (select * from found order by seq limit v_limit)
    select jsonb_build_object(
      'letters', (
        select coalesce(jsonb_agg(private.letter_json(m, l, a) order by m.seq), '[]')
        from page p
        join private.mailbox m on m.owner_id = v_uid and m.letter_id = p.letter_id
        join private.letters l on l.id = p.letter_id
        left join private.answers a on a.letter_id = p.letter_id
        where not p.removed),
      'removed', (select coalesce(jsonb_agg(letter_id order by seq), '[]') from page where removed),
      'cursor', coalesce((select max(seq)::text from page), p_cursor),
      'has_more', (select count(*) > v_limit from found)));
end $$;

grant execute on function public.send_letter(uuid, text, uuid, text, text, text, text, text), public.send_answer(uuid, text, text),
  public.set_letter_state(uuid, jsonb), public.sync_letters(text, integer) to authenticated;
