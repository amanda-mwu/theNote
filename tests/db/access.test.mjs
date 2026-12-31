// Who may touch what: roles, tables, functions, sessions and other people's ids.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import {
  addSession, adult, answer, ask, child, connect, denied, fails, grantedConsent, pool, question, rpc, send, setState, signUp, sql, teen, transaction, uuid, value,
} from './helpers.mjs';

const SERVICE_ONLY = ['consent_record', 'mod_act', 'mod_decide_appeal', 'mod_list_appeals', 'mod_list_reports', 'mod_set_legal_hold',
  'mod_view_report', 'purge_expired'];
// The only function a visitor may call, and nobody else may. What it opens and when: tests/db/mailbox-key.test.mjs.
const VISITORS = 'mailbox_look';

let functions;
let ana, ben, eve, ab, note, asked;
before(async () => {
  functions = await sql(`
    select p.proname as name, p.prosecdef as definer, p.proconfig as config,
      'public.' || p.proname || '(' || coalesce((select string_agg('null::' || format_type(t, null), ', ')
        from unnest(p.proargtypes) t), '') || ')' as null_call
    from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`);
  [ana, ben, eve] = await Promise.all([adult('Ana'), adult('Ben'), adult('Eve')]);
  ab = await connect(ana, ben);
  note = await send(ana, ab);
  asked = await question(ana, ab);
});

async function callWithNulls(who, fn) {
  const t = await transaction();
  try {
    await t.as(who);
    return (await t.query(`select ${fn.null_call} as r`))[0].r;
  } finally {
    await t.rollback();
  }
}

test('the public functions are exactly the ones in the contract', () => {
  assert.deepEqual(functions.map((f) => f.name), [
    'accept_guardian', 'accept_request', 'accept_terms', 'apply_age_signal', 'block_user', 'cancel_request', 'child_create_invitation',
    'child_decide_request', 'child_delete', 'child_enroll', 'child_export', 'child_new_pairing_code', 'child_release', 'child_remove_connection', 'child_revoke_consent',
    'child_set_sharing', 'consent_record', 'consent_start', 'consent_status', 'consent_test_approve', 'create_invitation', 'create_mailbox_key',
    'create_profile', 'create_recovery_code', 'decline_request', 'delete_my_account', 'discard_signup', 'dismiss_notice', 'export_my_data', 'finish_recovery', 'list_sessions', 'mailbox_look', 'mod_act',
    'mod_decide_appeal', 'mod_list_appeals', 'mod_list_reports', 'mod_set_legal_hold', 'mod_view_report', 'my_status', 'purge_expired',
    'recovery_code_status', 'redeem_invitation', 'remove_connection', 'remove_recovery_code', 'report', 'request_by_note_id', 'revoke_invitation', 'revoke_other_sessions',
    'revoke_session', 'rotate_note_id', 'send_answer', 'send_letter', 'set_connection_prefs', 'set_letter_state', 'set_note_id_lookup',
    'set_preferences', 'submit_appeal', 'sync_account', 'sync_letters', 'unblock_user', 'update_profile']);
});

test('every table has row-level security and grants no writes; anon and service_role get nothing', async () => {
  const tables = await sql(`
    select c.oid::regclass::text as name, c.relrowsecurity as rls,
      (select string_agg(r || ':' || p, ',') from unnest(array['anon', 'authenticated', 'service_role']) r,
        unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p where has_table_privilege(r, c.oid, p)) as writes,
      (select string_agg(r, ',') from unnest(array['anon', 'service_role']) r
        where has_table_privilege(r, c.oid, 'SELECT') or has_any_column_privilege(r, c.oid, 'SELECT')) as reads
    from pg_class c where c.relkind in ('r', 'p', 'v', 'm') and c.relnamespace in ('private'::regnamespace, 'public'::regnamespace, 'app'::regnamespace)`);
  assert.ok(tables.length >= 24);
  for (const t of tables) assert.deepEqual({ ...t }, { name: t.name, rls: true, writes: null, reads: null });
  assert.equal(await value(`select count(*)::int from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'm', 'S')`), 0);
});

test('every function has a fixed search_path and nothing but mailbox_look is executable by anon, and nothing by PUBLIC', async () => {
  const rows = await sql(`
    select p.oid::regprocedure::text as name, coalesce('search_path=""' = any (p.proconfig), false) as fixed,
      has_function_privilege('anon', p.oid, 'execute') as anon,
      exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) as everyone
    from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace, 'app'::regnamespace)`);
  assert.ok(rows.length > 80);
  for (const r of rows) assert.deepEqual({ ...r }, { name: r.name, fixed: true, anon: r.name === 'mailbox_look(text)', everyone: false });
  assert.deepEqual(rows.filter((r) => r.anon).map((r) => r.name), ['mailbox_look(text)']);
});

test('a function added by a later migration starts without access', async () => {
  const t = await transaction();
  try {
    await t.query('create function public.later() returns int language sql as $$ select 1 $$');
    for (const role of ['anon', 'authenticated', 'service_role']) {
      assert.equal((await t.query(`select has_function_privilege($1, 'public.later()', 'execute') as x`, [role]))[0].x, false);
    }
  } finally { await t.rollback(); }
});

test('internal helpers open to signed-in people are the known few', async () => {
  const rows = await sql(`select proname from pg_proc where pronamespace = 'private'::regnamespace
    and has_function_privilege('authenticated', oid, 'execute') order by 1`);
  assert.deepEqual(rows.map((r) => r.proname), ['account_json', 'caller_id', 'iso', 'letter_json', 'people_view', 'recovery_waiting', 'require_caller', 'require_user']);
});

test('anon can call mailbox_look and nothing else', async () => {
  for (const fn of functions) {
    if (fn.name === VISITORS) assert.deepEqual(await callWithNulls('anon', fn), { mail: null });
    else await denied(callWithNulls('anon', fn));
  }
});

test('signed-in people cannot call service functions, and service_role cannot call theirs', async () => {
  for (const fn of functions) {
    if (SERVICE_ONLY.includes(fn.name) || fn.name === VISITORS) await denied(callWithNulls(ana, fn));
    if (!SERVICE_ONLY.includes(fn.name)) await denied(callWithNulls('service_role', fn));
  }
});

test('only the auth service can run the sign-up hook', async () => {
  const roles = await sql(`select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role', 'supabase_auth_admin')
    and has_function_privilege(rolname, 'app.before_user_created(jsonb)', 'execute')
    and has_schema_privilege(rolname, 'app', 'usage')`);
  assert.deepEqual(roles.map((r) => r.rolname), ['supabase_auth_admin']);
});

test('every function refuses a token whose session is gone, belongs to someone else, or has no user', async () => {
  const revoked = { ...ana, session: uuid() };
  const borrowed = { ...eve, session: ana.session };
  const nobody = { id: undefined, session: ana.session };
  const noSession = { ...ana, session: undefined };
  for (const who of [revoked, borrowed, nobody, noSession]) {
    for (const fn of functions) {
      if (!SERVICE_ONLY.includes(fn.name) && fn.name !== VISITORS) await fails('not_signed_in', callWithNulls(who, fn));
    }
  }
});

test('an expired session and a non-authenticated role claim are refused', async () => {
  const old = await addSession(ana);
  await rpc(old, 'my_status');
  await sql(`update auth.sessions set not_after = now() - interval '1 second' where id = $1`, [old.session]);
  await fails('not_signed_in', rpc(old, 'my_status'));
  const t = await transaction();
  try {
    await t.as(ana);
    await t.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: ana.id, session_id: ana.session, role: 'anon' })]);
    await fails('not_signed_in', t.rpc('my_status'));
  } finally { await t.rollback(); }
});

test('revoking a session ends its access at once, also for letters already readable', async () => {
  const phone = await addSession(ana);
  assert.equal((await rpc(phone, 'sync_letters')).letters.length, 2);
  await rpc(ana, 'revoke_session', { p_session_id: phone.session });
  await fails('not_signed_in', rpc(phone, 'sync_letters'));
  const t = await transaction();
  try {
    await t.as(phone);
    assert.equal((await t.query('select 1 from private.letters')).length, 0);
  } finally { await t.rollback(); }
});

test('someone without a profile, suspended, or without consent is stopped in every function', async () => {
  const [fresh, bad, guardian] = await Promise.all([signUp('fresh'), adult('Bad'), adult('Guardian')]);
  const kid = await child(guardian, 'Kid');
  await sql(`update private.profiles set status = 'suspended' where id = $1`, [bad.id]);
  await rpc(guardian, 'child_revoke_consent', { p_child_id: kid.id });

  const cases = [
    [fresh, 'no_profile', { my_status: 'ok', discard_signup: 'ok', create_profile: 'invalid_input', finish_recovery: 'reauth_required' }],
    [bad, 'suspended', { my_status: 'ok', discard_signup: 'profile_exists', create_profile: 'profile_exists', finish_recovery: 'profile_exists', submit_appeal: 'empty_text',
      export_my_data: 'reauth_required', delete_my_account: 'reauth_required', child_release: 'not_found' }],
    [kid, 'consent_required', { my_status: 'ok', discard_signup: 'profile_exists', create_profile: 'profile_exists', finish_recovery: 'profile_exists',
      report: 'not_found', apply_age_signal: 'invalid_input', accept_guardian: 'not_found',
      delete_my_account: 'reauth_required', child_release: 'not_found', child_delete: 'not_found' }],
  ];
  for (const [who, code, exceptions] of cases) {
    for (const fn of functions.filter((f) => !SERVICE_ONLY.includes(f.name) && f.name !== VISITORS)) {
      const expected = exceptions[fn.name] ?? code;
      if (expected === 'ok') await callWithNulls(who, fn);
      else await fails(expected, callWithNulls(who, fn)).catch((e) => { throw new Error(`${fn.name} as ${code}: ${e.message}`); });
    }
  }
});

test('tables: anon is refused, signed-in people cannot write and see only their own rows', async () => {
  await setState(ben, note.id, { favorite: true });
  const tables = (await sql(`select relname from pg_class where relnamespace = 'private'::regnamespace and relkind = 'r'`)).map((r) => r.relname);
  const readable = { profiles: 'id = $1', preferences: 'user_id = $1',
    invitations: 'inviter_id = $1', notices: 'user_id = $1', reports: 'reporter_id = $1', mailbox: 'owner_id = $1', letters: 'recipient_id = $1 or sender_id = $1',
    answers: 'letter_id is not null', recovery_codes: 'user_id = $1' };
  for (const table of tables) {
    for (const who of ['anon', 'service_role']) {
      const t = await transaction();
      try { await t.as(who); await denied(t.query(`select 1 from private.${table}`)); } finally { await t.rollback(); }
    }
    for (const statement of [`delete from private.${table}`, `insert into private.${table} default values`, `truncate private.${table}`]) {
      const t = await transaction();
      try { await t.as(ana); await denied(t.query(statement)); } finally { await t.rollback(); }
    }
    const t = await transaction();
    try {
      await t.as(eve);
      if (!readable[table]) { await denied(t.query(`select 1 from private.${table}`)); continue; }
      const [{ others }] = await t.query(`select count(*)::int as others from private.${table} where not (${readable[table]}) and $1::uuid is not null`, [eve.id]);
      assert.equal(others, 0, table);
    } finally { await t.rollback(); }
  }
  // Rows of Ana and Ben are really there, and Eve's query for them finds none.
  const t = await transaction();
  try {
    assert.equal((await t.query('select 1 from private.letters where id = $1', [note.id])).length, 1);
    await t.as(eve);
    assert.equal((await t.query('select 1 from private.letters where id = $1', [note.id])).length, 0);
    await t.as(ana);
    assert.equal((await t.query('select 1 from private.letters where id = $1', [note.id])).length, 1);
    assert.deepEqual(await t.query('select owner_id, favorite from private.mailbox where letter_id = $1', [note.id]), [{ owner_id: ana.id, favorite: false }]);
    await denied(t.query('select code_hash from private.invitations'));
  } finally { await t.rollback(); }
});

test('the helper behind names refuses other people', async () => {
  const t = await transaction();
  try {
    await t.as(eve);
    await fails('not_allowed', t.query('select private.people_view($1)', [ana.id]));
  } finally { await t.rollback(); }
});

test('other people’s ids are useless in every function that takes one', async () => {
  const young = await teen('Young');
  const kid = await child(ana, 'Kid');
  const incoming = await ask(young, ben);
  const invitation = await rpc(ana, 'create_invitation');
  const consent = await value('select consent_id from private.enrollments where child_id = $1', [kid.id]);
  const { enrollment_id: waiting } = await rpc(ana, 'child_enroll',
    { p_consent_id: await grantedConsent(ana), p_email: `${uuid()}@example.com`, p_display_name: 'Next' });
  const snapshot = () => sql(`select
    (select jsonb_agg(m order by owner_id, letter_id) from private.mailbox m where owner_id = any($1)) as mailbox,
    (select jsonb_agg(c order by id) from private.connections c where user_a = any($1) or user_b = any($1)) as connections,
    (select jsonb_agg(r order by id) from private.requests r where from_id = any($1) or to_id = any($1)) as requests,
    (select jsonb_agg(i order by id) from private.invitations i where inviter_id = any($1)) as invitations,
    (select jsonb_agg(e order by id) from private.enrollments e where child_id = any($1) or guardian_id = any($1)) as enrollments,
    (select jsonb_agg(s.id order by id) from auth.sessions s where user_id = any($1)) as sessions`, [[ana.id, ben.id, young.id, kid.id]]);
  const earlier = await snapshot();

  const attempts = [
    ['send_letter', { p_id: uuid(), p_kind: 'note', p_connection_id: ab, p_body: 'x', p_stationery: 'meadow', p_envelope: 'classic', p_stamp: 'heart', p_seal: 'flower' }, 'not_connected'],
    ['send_letter', { p_id: note.id, p_kind: 'note', p_connection_id: ab, p_body: 'x', p_stationery: 'meadow', p_envelope: 'classic', p_stamp: 'heart', p_seal: 'flower' }, 'invalid_input'],
    ['send_answer', { p_letter_id: asked.id, p_body: 'x', p_stationery: 'meadow' }, 'not_found'],
    ['set_letter_state', { p_letter_id: note.id, p_patch: { opened: true } }, 'not_found'],
    ['set_letter_state', { p_letter_id: note.id, p_patch: { deleted: true } }, 'not_found'],
    ['remove_connection', { p_id: ab }, 'not_found'],
    ['set_connection_prefs', { p_id: ab, p_patch: { muted: true } }, 'not_found'],
    ['accept_request', { p_id: incoming }, 'not_found'],
    ['decline_request', { p_id: incoming }, 'not_found'],
    ['cancel_request', { p_id: incoming }, 'not_found'],
    ['revoke_invitation', { p_id: invitation.id }, 'not_found'],
    ['revoke_session', { p_session_id: ana.session }, 'not_found'],
    ['accept_guardian', { p_enrollment_id: kid.enrollment }, 'not_allowed'],
    ['block_user', { p_user_id: ana.id }, 'not_found'],
    ['report', { p_user_id: ana.id, p_letter_id: note.id, p_reason: 'spam' }, 'not_found'],
    ['consent_status', { p_consent_id: consent }, 'not_found'],
    ['consent_test_approve', { p_consent_id: consent }, 'not_found'],
    ['child_enroll', { p_consent_id: consent, p_email: 'someone@example.com', p_display_name: 'X' }, 'not_found'],
    ['child_new_pairing_code', { p_enrollment_id: waiting }, 'not_found'],
    ['child_new_pairing_code', { p_enrollment_id: kid.enrollment }, 'not_found'],
    ['child_delete', { p_child_id: waiting }, 'not_found'],
    ['child_set_sharing', { p_child_id: kid.id, p_enabled: false }, 'not_found'],
    ['child_decide_request', { p_request_id: incoming, p_approve: true }, 'not_found'],
    ['child_remove_connection', { p_child_id: kid.id, p_connection_id: ab }, 'not_found'],
    ['child_create_invitation', { p_child_id: kid.id }, 'not_found'],
    ['child_revoke_consent', { p_child_id: kid.id }, 'not_found'],
    ['child_release', { p_child_id: kid.id }, 'not_found'],
    ['child_export', { p_child_id: kid.id }, 'not_found'],
    ['child_delete', { p_child_id: kid.id }, 'not_found'],
  ];
  for (const [name, args, code] of attempts) {
    await fails(code, rpc(eve, name, args)).catch((e) => { throw new Error(`${name}: ${e.message}`); });
  }
  await rpc(eve, 'unblock_user', { p_user_id: ana.id });
  assert.deepEqual(await snapshot(), earlier);
  assert.deepEqual((await rpc(eve, 'sync_letters')).letters, []);
  assert.deepEqual((await rpc(eve, 'sync_account')).connections, []);
});

test('only the recipient can answer, and a note cannot be answered', async () => {
  await fails('not_allowed', answer(ana, asked.id));
  await fails('not_allowed', answer(ben, note.id));
});

test('the pool really runs as the restricted role', async () => {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('set local role authenticated');
    assert.equal((await client.query('select current_user as u, (select rolbypassrls from pg_roles where rolname = current_user) as b')).rows[0].b, false);
  } finally { await client.query('rollback'); client.release(); }
});
