-- Only for the run of the widget at GitHub: Mina of supabase/seed.sql asks Theo a question, by the same function as the app. Her session
-- lasts as long as this. Nothing of it reaches Theo's phone; the widget has to find out by itself.
begin;
select set_config('request.jwt.claims', jsonb_build_object('sub', id, 'role', 'authenticated', 'session_id', gen_random_uuid())::text, true)
from auth.users where email = 'mina@example.com';
insert into auth.sessions (id, user_id, created_at, updated_at) values ((auth.jwt() ->> 'session_id')::uuid, (auth.jwt() ->> 'sub')::uuid, now(), now());
select public.send_letter(gen_random_uuid(), 'question', c.id, 'Shall we walk home the long way?', 'cloud', 'classic', 'heart', 'flower') is not null
from private.connections c join auth.users t on t.email = 'theo@example.com'
where c.ended_at is null and t.id in (c.user_a, c.user_b) and (auth.jwt() ->> 'sub')::uuid in (c.user_a, c.user_b);
do $$ begin
  if not exists (select 1 from private.letters where body = 'Shall we walk home the long way?') then raise exception 'The question was not sent'; end if;
end $$;
delete from auth.sessions where id = (auth.jwt() ->> 'session_id')::uuid;
commit;
