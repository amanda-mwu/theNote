-- LOCAL DEVELOPMENT ONLY. Run by `supabase db reset`; never against a hosted project (it switches on test consent).
-- Synthetic people under @example.com. Sign in with a code from the local mail catcher, http://127.0.0.1:55324.
--   mina@example.com, theo@example.com    adult partners       ada@example.com, sam@example.com   friends
--   remy@example.com                      teen                 kit@example.com                    child, guardian mina

do $$
begin
  if exists (select 1 from auth.users where email is null or lower(email) not like '%@example.com') then
    raise exception 'Refusing to seed: this database has accounts outside @example.com.';
  end if;
end $$;

update private.settings set environment = 'development';

create temp table seed_people (name text primary key, id uuid not null, session uuid not null default gen_random_uuid());
insert into seed_people (name, id) values
  ('mina', '10000000-0000-4000-8000-000000000001'), ('theo', '10000000-0000-4000-8000-000000000002'),
  ('ada', '10000000-0000-4000-8000-000000000003'), ('sam', '10000000-0000-4000-8000-000000000004'),
  ('remy', '10000000-0000-4000-8000-000000000005'), ('kit', '10000000-0000-4000-8000-000000000006');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, confirmation_token,
  recovery_token, email_change, email_change_token_new, email_change_token_current, phone_change, phone_change_token,
  reauthentication_token, raw_app_meta_data, raw_user_meta_data, last_sign_in_at, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', name || '@example.com', '', now(), '',
  '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now(), now()
from seed_people;
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id, 'email', name || '@example.com', 'email_verified', true),
  'email', now(), now(), now() from seed_people;
insert into auth.sessions (id, user_id, created_at, updated_at) select session, id, now(), now() from seed_people;

-- Acts as one of them: the same claims the API would set.
create function pg_temp.act(p_name text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', id, 'role', 'authenticated', 'session_id', session)::text, false)
  from seed_people where name = p_name
$$;

-- One invites, the other redeems, both agree, and the guardian approves where there is one.
create function pg_temp.meet(p_inviter text, p_guest text) returns uuid language plpgsql as $$
declare
  v_inviter uuid := (select id from seed_people where name = p_inviter);
  v_guest uuid := (select id from seed_people where name = p_guest);
  v_code text; v_request uuid;
begin
  perform pg_temp.act(p_inviter);
  v_code := public.create_invitation() ->> 'code';
  perform pg_temp.act(p_guest);
  perform public.redeem_invitation(v_code, true);
  select id into v_request from private.requests where from_id = v_guest and to_id = v_inviter;
  perform pg_temp.act(p_inviter);
  perform public.accept_request(v_request);
  if p_inviter = 'kit' then
    perform pg_temp.act('mina');
    perform public.child_decide_request(v_request, true);
  end if;
  return (select id from private.connections
    where user_a = least(v_inviter, v_guest) and user_b = greatest(v_inviter, v_guest) and ended_at is null);
end $$;

-- Writes a letter (with a stamp the writer has earned by then) and moves it, and the giving day it earned, some days into the past.
create function pg_temp.write(p_from text, p_connection uuid, p_kind text, p_body text, p_stationery text,
  p_envelope text, p_stamp text, p_seal text, p_days integer)
returns uuid language plpgsql as $$
declare
  v_id uuid := gen_random_uuid(); v_from uuid := (select id from seed_people where name = p_from);
  v_day date := private.utc_day(now()) - p_days;
begin
  perform pg_temp.act(p_from);
  -- Frees today, so that every letter counts for its own day.
  delete from private.giving_days where user_id = v_from and day = private.utc_day(now());
  perform public.send_letter(v_id, p_kind, p_connection, p_body, p_stationery, p_envelope, p_stamp, p_seal);
  update private.letters set sent_at = sent_at - make_interval(days => p_days) where id = v_id;
  delete from private.giving_days where user_id = v_from and day = v_day;
  update private.giving_days set day = v_day where user_id = v_from and day = private.utc_day(now());
  return v_id;
end $$;

do $$
declare
  v_mina_theo uuid; v_mina_ada uuid; v_ada_sam uuid; v_remy_ada uuid; v_kit_mina uuid;
  v_consent uuid; v_enrolled jsonb; v_letter uuid;
begin
  -- Everything below goes through the same functions as the app, so the seed follows the same rules.
  perform pg_temp.act('mina');
  perform public.create_profile('Mina', 'fox', to_char(now() - interval '34 years', 'YYYY-MM'), '2026-12-1');
  perform pg_temp.act('theo');
  perform public.create_profile('Theo', 'bear', to_char(now() - interval '36 years', 'YYYY-MM'), '2026-12-1');
  perform pg_temp.act('ada');
  perform public.create_profile('Ada', 'tulip', to_char(now() - interval '29 years', 'YYYY-MM'), '2026-12-1');
  perform pg_temp.act('sam');
  perform public.create_profile('Sam', 'otter', to_char(now() - interval '30 years', 'YYYY-MM'), '2026-12-1');
  perform pg_temp.act('remy');
  perform public.create_profile('Remy', 'owl', to_char(now() - interval '15 years 6 months', 'YYYY-MM'), '2026-12-1');

  perform pg_temp.act('mina');
  v_consent := (public.consent_start('seed') ->> 'consent_id')::uuid;
  perform public.consent_test_approve(v_consent);
  v_enrolled := public.child_enroll(v_consent, 'kit@example.com', 'Kit');
  perform pg_temp.act('kit');
  perform public.create_profile('Kit', 'bunny', to_char(now() - interval '12 years 6 months', 'YYYY-MM'), '2026-12-1',
    (v_enrolled ->> 'enrollment_id')::uuid, v_enrolled ->> 'pairing_code');

  v_mina_theo := pg_temp.meet('mina', 'theo');
  v_mina_ada := pg_temp.meet('mina', 'ada');
  v_ada_sam := pg_temp.meet('ada', 'sam');
  v_remy_ada := pg_temp.meet('ada', 'remy');
  v_kit_mina := pg_temp.meet('kit', 'mina');
  -- One request that is still waiting: Sam would like to write to Mina.
  perform pg_temp.act('sam');
  perform public.request_by_note_id((select note_id from private.profiles where display_name = 'Mina'));

  perform pg_temp.act('mina');
  perform public.set_connection_prefs(v_mina_theo, '{"label":"partner","color":"berry","favorite":true}');
  perform public.set_connection_prefs(v_mina_ada, '{"label":"best_friend","color":"lavender"}');

  perform pg_temp.write('theo', v_mina_theo, 'note', 'Your tea is in the blue cup. I made it the way you like, a little too strong.', 'sunday', 'kraft', 'moon', 'leaf', 9);
  perform pg_temp.write('mina', v_mina_theo, 'note', 'I found the ticket from our first train ride in your old coat. I am keeping it.', 'sunset', 'airmail', 'heart', 'heart', 8);
  v_letter := pg_temp.write('mina', v_mina_theo, 'question', 'What is a small thing we should do every winter?', 'midnight', 'scallop', 'crane', 'star', 6);
  perform pg_temp.act('theo');
  perform public.send_answer(v_letter, 'Walk to the lake on the first frozen morning, then soup.', 'cloud');
  perform public.set_letter_state(v_letter, '{"opened":true,"favorite":true}');
  update private.answers set answered_at = now() - interval '5 days' where letter_id = v_letter;
  perform pg_temp.write('theo', v_mina_theo, 'question', 'Which song have you been humming all week?', 'garden', 'classic', 'crane', 'flower', 2);
  perform pg_temp.write('ada', v_mina_ada, 'note', 'The plant you gave me has a new leaf. I named it after you.', 'cloud', 'scallop', 'sprout', 'leaf', 4);
  perform pg_temp.write('mina', v_mina_ada, 'question', 'If we had a free afternoon, what would we do?', 'meadow', 'classic', 'sprout', 'button', 3);
  perform pg_temp.write('sam', v_ada_sam, 'note', 'Thank you for listening yesterday. It helped more than I said.', 'cloud', 'airmail', 'moon', 'star', 1);
  perform pg_temp.write('ada', v_remy_ada, 'note', 'Good luck with the recital, Remy. Play it like nobody is counting.', 'midnight', 'airmail', 'crane', 'button', 3);
  perform pg_temp.write('remy', v_remy_ada, 'question', 'What were you like when you were my age?', 'sunset', 'kraft', 'heart', 'heart', 1);
  perform pg_temp.write('mina', v_kit_mina, 'note', 'There is a surprise in your lunch box. No peeking before noon!', 'meadow', 'kraft', 'strawberry', 'star', 2);
  perform pg_temp.write('kit', v_kit_mina, 'note', 'I peeked. Thank you for the strawberries.', 'sunday', 'scallop', 'sprout', 'flower', 1);
end $$;

-- Leave no trace of the setup: people sign in with their own sessions.
select set_config('request.jwt.claims', '', false);
delete from auth.sessions where user_id in (select id from seed_people);
delete from private.rate_events where user_id in (select id from seed_people);
drop table seed_people;
