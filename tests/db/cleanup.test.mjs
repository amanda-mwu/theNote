// The daily clean-up meets people who are busy: it leaves their rows for the next day instead of waiting for them, which could be a circle.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adult, born, child, connect, createProfile, purge, signUp, sql, transaction, uuid, value } from './helpers.mjs';

/** Runs the clean-up while somebody holds rows. Other test files keep theirs off until it is over. */
async function during(hold, more = async () => undefined) {
  const [busy, cleaning] = [await transaction(), await transaction()];
  try {
    await cleaning.query(`select pg_advisory_xact_lock(hashtextextended('purge_expired', 0))`);
    await hold(busy);
    await cleaning.query(`set local statement_timeout = '8s'`);
    await cleaning.as('service_role');
    const cleaned = cleaning.rpc('purge_expired').then(async (r) => { await cleaning.commit(); return r; }, (e) => { throw new Error(`the clean-up: ${e.code} ${e.message}`); });
    // Whatever `more` finds, the clean-up is over before the test is.
    const [first, second] = await Promise.allSettled([cleaned, more(busy)]);
    if (first.status === 'rejected') throw first.reason;
    if (second.status === 'rejected') throw second.reason;
    return first.value;
  } finally { await busy.rollback(); await cleaning.rollback(); }
}

test('nothing in it deletes by a way that waits', async () => {
  const body = await value(`select prosrc from pg_proc where oid = 'public.purge_expired()'::regprocedure`);
  assert.ok(body.includes('private.purge_rows'));
  assert.doesNotMatch(body, /delete from/);
});

test('rows somebody is using stay until the next day, in every table, and nobody waits', async () => {
  const [a, b, late] = [await adult('Ana'), await adult('Ben'), await signUp('late')];
  const [x, y] = [a.id, b.id].sort();
  const id = uuid();
  const insert = async (table, columns, values, params, key = 'id') => [table, key, (await sql(`insert into ${table} (${columns}) values (${values}) returning ${key} as key`, params))[0].key];
  await sql(`update auth.users set created_at = now() - interval '25 hours', last_sign_in_at = now() - interval '25 hours' where id = $1`, [late.id]);
  const consent = await insert('private.consents', 'guardian_id, notice_version, created_at', `$1, 'x', now() - interval '31 days'`, [a.id]);
  const waiting = await insert('private.consents', 'guardian_id, notice_version', `$1, 'x'`, [a.id]);
  const letter = await insert('private.letters', 'id, kind, sender_id, recipient_id, body, stationery, envelope, stamp, seal, sent_at',
    `$3, 'question', $1, $2, 'x', 'meadow', 'classic', 'heart', 'flower', now()`, [a.id, b.id, id]);
  const connection = await insert('private.connections', 'user_a, user_b, ended_at, name_a, avatar_a, name_b, avatar_b',
    `$1, $2, now() - interval '31 days', 'A', 'fox', 'B', 'fox'`, [x, y]);
  const old = [
    ['auth.users', 'id', late.id], consent, letter, connection,
    await insert('private.answers', 'letter_id, author_id, body, stationery, answered_at', `$1, $2, 'x', 'cloud', now()`, [id, b.id], 'letter_id'),
    await insert('private.enrollments', 'guardian_id, consent_id, email_hash, display_name, created_at', `$1, $2, $3, 'x', now() - interval '31 days'`, [a.id, waiting[2], Buffer.from(id)]),
    await insert('private.requests', 'from_id, to_id, target_id, via, hint, expires_at', `$1, $2, $2, 'note_id', 'x', now() - interval '1 minute'`, [a.id, b.id]),
    await insert('private.invitations', 'inviter_id, code_hash, expires_at', `$1, $2, now() - interval '31 days'`, [a.id, Buffer.from(id)]),
    await insert('private.rate_events', 'user_id, action, at', `$1, $2, now() - interval '8 days'`, [a.id, id], 'action'),
    await insert('private.audit', 'moderator, action, at', `'test', 'x', now() - interval '3 years'`, []),
    await insert('private.reports', 'reason, status, closed_at', `'spam', 'closed', now() - interval '181 days'`, []),
    await insert('private.appeals', 'user_id, kind, body, status, decided_at', `$1, 'age', 'x', 'upheld', now() - interval '181 days'`, [a.id]),
    await insert('private.refused_addresses', 'email_hash, created_at', `$1, now() - interval '3 years'`, [Buffer.from(id)], 'email_hash'),
    await insert('private.age_locked_addresses', 'email_hash, created_at', `$1, now() - interval '13 months'`, [Buffer.from(id)], 'email_hash'),
    await insert('private.deletions', 'id, deleted_on', `$1, current_date - 40`, [id]),
    await insert('auth.audit_log_entries', 'id, payload, created_at', `$1, '{}', now() - interval '31 days'`, [id]),
    await insert('auth.refresh_tokens', 'token, user_id, revoked, session_id, created_at, updated_at', `$1, $2, true, $3, now() - interval '91 days', now() - interval '91 days'`, [id.slice(0, 12), a.id, a.session]),
    await insert('auth.flow_state', 'id, code_challenge_method, code_challenge, auth_code, provider_type, authentication_method, created_at', `$1, 's256', 'x', 'x', 'email', 'otp', now() - interval '25 hours'`, [id]),
  ];
  const left = async () => {
    const found = [];
    for (const [table, key, k] of old) if ((await sql(`select 1 from ${table} where ${key} = $1`, [k])).length) found.push(table);
    return found;
  };
  const all = old.map(([table]) => table);
  // Somebody uses each of them.
  await during(async (busy) => { for (const [table, key, k] of old) assert.equal((await busy.query(`select 1 from ${table} where ${key} = $1 for update`, [k])).length, 1, table); });
  assert.deepEqual(await left(), all);
  // Somebody uses only what hangs on them: the person who signs out, the answer, the nickname; and the guardian of the enrolment.
  await sql('insert into private.connection_prefs (owner_id, connection_id) values ($1, $2)', [a.id, connection[2]]);
  await during(async (busy) => {
    await busy.query('delete from auth.sessions where user_id = $1', [late.id]);
    await busy.query('select 1 from private.answers where letter_id = $1 for update', [id]);
    await busy.query('select 1 from private.connection_prefs where connection_id = $1 for update', [connection[2]]);
    await busy.query('select 1 from private.profiles where id = $1 for no key update', [a.id]);
  });
  assert.deepEqual(await left(), ['auth.users', 'private.letters', 'private.connections', 'private.answers', 'private.enrollments']);
  await purge();
  assert.deepEqual(await left(), []);
});

test('somebody signs out or leaves while the clean-up removes their old sign-in tokens: no circle', async () => {
  const a = await adult('Ana');
  const tokens = (await sql(`insert into auth.refresh_tokens (token, user_id, revoked, session_id, created_at, updated_at)
    select $3 || g, $1, true, $2, now() - interval '100 days', now() - interval '100 days' from generate_series(1, 6) g returning id`, [a.id, a.session, uuid().slice(0, 12)])).map((r) => r.id);
  const remove = (t, i) => t.query('delete from auth.refresh_tokens where id = $1', [tokens[i]]);
  // The one in the middle first, then, with the clean-up running, the first. The clean-up used to take the first and wait for the middle.
  await during((busy) => remove(busy, 3), async (busy) => { await new Promise((r) => setTimeout(r, 300)); await remove(busy, 0); await busy.commit(); });
  assert.deepEqual(await sql('select id from auth.refresh_tokens where id = any($1)', [tokens]), []);
});

test('the account of a child who has long been away waits a day too, when it is busy', async () => {
  const kid = await child(await adult('Guardian'));
  await sql(`update private.profiles set created_at = now() - interval '13 months' where id = $1`, [kid.id]);
  await sql(`update auth.users set last_sign_in_at = now() - interval '13 months' where id = $1`, [kid.id]);
  await sql(`update auth.sessions set created_at = now() - interval '13 months', updated_at = now() - interval '13 months' where user_id = $1`, [kid.id]);
  const there = () => value('select count(*)::int from private.profiles where id = $1', [kid.id]);
  await during((busy) => busy.query('select 1 from auth.sessions where user_id = $1 for update', [kid.id]));
  assert.equal(await there(), 1);
  await purge();
  assert.equal(await there(), 0);
});

test('somebody finishes signing up after the clean-up has looked and before it locks: the account stays', async () => {
  const late = await signUp('late');
  const over = `t.id = '${late.id}' and pg_sleep(0.7) is not null and not exists (select 1 from private.profiles p where p.id = t.id)`;
  const removing = value(`select private.purge_rows('auth.users', $1)`, [over]);
  await new Promise((r) => setTimeout(r, 200));
  await createProfile(late, 'Late', born(30));
  assert.equal(await removing, 0);
  assert.equal(await value('select count(*)::int from private.profiles where id = $1', [late.id]), 1);
});

test('a connection somebody still uses is not touched', async () => {
  const [a, b] = [await adult('Ana'), await adult('Ben')];
  const id = await connect(a, b);
  await purge();
  assert.equal(await value('select count(*)::int from private.connections where id = $1', [id]), 1);
});
