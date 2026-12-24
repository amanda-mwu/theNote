// Puts seeded people into rare situations for gallery-4-rare.yaml. Run `supabase db reset` afterwards. Local server only (tests/db/helpers.mjs checks it).
import { pool } from '../../tests/db/helpers.mjs';

const person = (name) => `(select id from auth.users where email = '${name}@example.com')`;
await pool.query(`
  update private.profiles set terms_version = '2026-01-1' where id = ${person('sam')};
  update private.profiles set status = 'suspended' where id = ${person('remy')};
  select private.withdraw_consent(null, ${person('mina')});
  insert into private.blocked_phrases values ('purple umbrella') on conflict do nothing`);
console.log('Sam has to agree to new terms, Remy is paused, Kit has no permission, and “purple umbrella” is refused.');
process.exit(0);
