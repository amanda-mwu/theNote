// Makes a local account with many letters for many-letters.yaml, and prints its address.
// node .maestro/extra/many.mjs [number, 10000 without it]         node .maestro/extra/many.mjs remove <address>
import { randomUUID } from 'node:crypto';
import { adult, connect, sql, value } from '../../tests/db/helpers.mjs';

const COUNT = Number(process.argv[2] ?? 10_000) || 0;
if (process.argv[2] === 'remove') {
  const id = await value('select id from auth.users where email = $1', [process.argv[3]]);
  await sql('delete from auth.users where id = $1 or id in (select other_id from private.mailbox where owner_id = $1)', [id]);
} else {
  const [a, b] = [await adult('Many'), await adult('Letters')];
  await connect(a, b);
  const words = ['window', 'garden', 'Sunday', 'kettle', 'river', 'postcard', 'mountain', 'biscuit', 'umbrella', 'lantern'];
  await sql(`with ids as materialized (select gen_random_uuid() as id, i from generate_series(1, ${COUNT}) i),
    made as (insert into private.letters select id, 'note', case when i % 2 = 0 then $1::uuid else $2::uuid end,
      case when i % 2 = 0 then $2::uuid else $1::uuid end,
      case when i = ${COUNT * 0.4} then 'We saw a zeppelin over the bay.' else 'Letter ' || i || '. ' || repeat('I thought of the ' || ($3::text[])[1 + i % 10] || ' today. ', 6) end,
      'meadow', 'classic', 'heart', 'flower', now() - make_interval(hours => ${COUNT} - i) from ids)
    insert into private.mailbox (owner_id, letter_id, mine, other_id, seq, opened_at)
    select o.me, id, (i % 2 = 0) = (o.me = $1::uuid), o.other, i, now()
    from ids, (values ($1::uuid, $2::uuid), ($2::uuid, $1::uuid)) o (me, other)`, [a.id, b.id, words]);
  await sql(`update private.mailbox_counters set last_seq = ${COUNT} where owner_id = any($1)`, [[a.id, b.id]]);
  const email = `many-${randomUUID().slice(0, 8)}@example.com`;
  // What Auth itself fills in at sign-up and needs before it sends a code.
  await sql(`update auth.users set email = $2, encrypted_password = '', confirmation_token = '', recovery_token = '', email_change = '',
    email_change_token_new = '', email_change_token_current = '', reauthentication_token = '',
    raw_app_meta_data = '{"provider":"email","providers":["email"]}', raw_user_meta_data = '{}' where id = $1`, [a.id, email]);
  await sql(`insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values ($1::text, $1::uuid, jsonb_build_object('sub', $1::text, 'email', $2::text, 'email_verified', true), 'email', now(), now())`, [a.id, email]);
  console.log(email);
}
process.exit(0);
