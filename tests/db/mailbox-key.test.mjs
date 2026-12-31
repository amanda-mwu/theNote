// The key with which the iPhone's mailbox on the home screen looks while the app is closed: what it opens, when it ends, and that its
// answer is the picture the app would draw. The app's own rule is loaded from src/, not repeated here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { before, describe, test } from 'node:test';
import ts from 'typescript';
import {
  account, addSession, adult, answer, child, connect, denied, fails, localApi, purge, question, race, rpc, send, setState, signUp, sql, sync,
  teen, transaction, uuid, value, withCode,
} from './helpers.mjs';

const NOTHING = { mail: null };
const src = new URL('../../src/', import.meta.url).href;
registerHooks({
  resolve: (name, context, next) => {
    if (name.startsWith('@/')) return next(`${src}${name.slice(2)}.ts`, context);
    if (/^\.\.?\//.test(name) && context.parentURL?.startsWith(src)) return next(`${name}.ts`, context);
    return next(name, context);
  },
  load: (url, context, next) => (url.startsWith(src)
    ? { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), 'utf8'),
      { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText }
    : next(url, context)),
});
const [{ findUnopened, hushedPeople, putLetter }, { migrate }, { Db }, { mailOf }] =
  await Promise.all(['data/letters', 'data/migrations', 'data/db', 'domain/mailbox'].map((name) => import(`${src}${name}.ts`)));

const newKey = async (who, old) => (await rpc(who, 'create_mailbox_key', old === undefined ? {} : { p_old: old })).key;
const look = (key) => rpc('anon', 'mailbox_look', { p_key: key });
const keysOf = (user) => value('select count(*)::int from private.mailbox_keys where user_id = $1', [user.id]);

/** What the app itself would draw, from what the two sync functions gave it. */
async function appSays(accountReply, letters) {
  const raw = new DatabaseSync(':memory:');
  const db = new Db({
    exec: async (text) => raw.exec(text),
    run: async (text, params) => ({ changes: Number(raw.prepare(text).run(...params).changes) }),
    all: async (text, params) => raw.prepare(text).all(...params),
    close: async () => raw.close(),
  });
  try {
    await migrate(db);
    for (const letter of letters) await putLetter(db, letter);
    return mailOf(await findUnopened(db, hushedPeople(accountReply)));
  } finally { raw.close(); }
}
const appSaysNow = async (user) => appSays(await account(user), (await sync(user)).letters);

describe('the key of the mailbox', { concurrency: 4 }, () => {
  let ana, ben, ab;
  before(async () => {
    [ana, ben] = await Promise.all([adult('Ana'), adult('Ben')]);
    ab = await connect(ana, ben);
    await send(ben, ab);
  });

  test('a live session gets a key, once, and only a hash stays; the key says which picture and nothing else', async () => {
    const phone = await addSession(ana);
    const reply = await rpc(phone, 'create_mailbox_key');
    assert.deepEqual(Object.keys(reply), ['key']);
    assert.match(reply.key, /^[0-9a-f]{64}$/);
    assert.deepEqual(await look(reply.key), { mail: 'note' });
    const [row] = await sql('select * from private.mailbox_keys where session_id = $1', [phone.session]);
    assert.deepEqual(Object.keys(row), ['session_id', 'user_id', 'key_hash']);
    assert.ok(!JSON.stringify(row).includes(reply.key) && row.key_hash.toString('hex') !== reply.key);
    assert.notEqual(row.key_hash.toString('hex'), createHash('sha256').update(reply.key).digest('hex'), 'keyed with the pepper');

    // The next one replaces it.
    const next = await newKey(phone);
    assert.deepEqual([await look(reply.key), await look(next)], [NOTHING, { mail: 'note' }]);
    assert.equal(await value('select count(*)::int from private.mailbox_keys where session_id = $1', [phone.session]), 1);
  });

  test('a teen may, a child may not, nor anybody without an account in order', async () => {
    const [young, guardian, fresh, bad] = await Promise.all([teen('Young'), adult('Guardian'), signUp('fresh'), adult('Bad')]);
    assert.deepEqual(await look(await newKey(young)), { mail: 'empty' });
    const kid = await child(guardian, 'Kid');
    await fails('not_allowed', rpc(kid, 'create_mailbox_key'));
    await fails('no_profile', rpc(fresh, 'create_mailbox_key'));
    await sql(`update private.profiles set status = 'suspended' where id = $1`, [bad.id]);
    await fails('suspended', rpc(bad, 'create_mailbox_key'));
    await denied(rpc('anon', 'create_mailbox_key'));
    for (const who of [kid, bad]) assert.equal(await keysOf(who), 0);
  });

  test('it ends at once with its session, however that ends', async () => {
    const works = async (key) => assert.deepEqual(await look(key), { mail: 'empty' });
    const gone = async (session, key, why) => {
      assert.deepEqual(await look(key), NOTHING, why);
      assert.equal(await value('select count(*)::int from private.mailbox_keys where session_id = $1', [session]), 0, why);
    };
    const eve = await adult('Eve');
    const [one, two, three, late] = await Promise.all([1, 2, 3, 4].map(() => addSession(eve)));
    const [k1, k2, k3, k4, mine] = await Promise.all([one, two, three, late, eve].map((s) => newKey(s)));
    for (const key of [k1, k2, k3, k4, mine]) await works(key);

    await rpc(eve, 'revoke_session', { p_session_id: one.session });
    await gone(one.session, k1, 'revoke_session');
    await works(k2);

    // Its end is a time: nobody has to delete anything for it to count.
    await sql(`update auth.sessions set not_after = now() + interval '1 hour' where id = $1`, [late.session]);
    await works(k4);
    await sql(`update auth.sessions set not_after = now() - interval '1 second' where id = $1`, [late.session]);
    assert.deepEqual(await look(k4), NOTHING, 'not_after');

    await rpc(eve, 'revoke_other_sessions');
    await gone(two.session, k2, 'revoke_other_sessions');
    await gone(three.session, k3, 'revoke_other_sessions');
    await works(mine);

    await rpc(withCode(eve), 'delete_my_account');
    await gone(eve.session, mine, 'account deleted');
  });

  test('a recovery of the account ends it', async () => {
    const [noor, sign] = await Promise.all([adult('Noor'), signUp('newaddress')]);
    const key = await newKey(noor);
    const { code } = await rpc(withCode(noor), 'create_recovery_code');
    await sql(`update private.recovery_codes set works_from = now() - interval '1 second' where user_id = $1`, [noor.id]);
    assert.deepEqual(await look(key), { mail: 'empty' });
    assert.deepEqual(await rpc(withCode(sign), 'finish_recovery', { p_code: code }), { ok: true });
    assert.deepEqual(await look(key), NOTHING);
    assert.equal(await keysOf(noor), 0);
  });

  test('not while suspended, and not for a child, also when the account became one after the key was made', async () => {
    const who = await adult('Sus');
    const key = await newKey(who);
    await sql(`update private.profiles set status = 'suspended' where id = $1`, [who.id]);
    assert.deepEqual(await look(key), NOTHING);
    await sql(`update private.profiles set status = 'active' where id = $1`, [who.id]);
    assert.deepEqual(await look(key), { mail: 'empty' });

    const band = (name, changes) => sql(`update private.profiles set age_band = $2::private.age_band, note_id = null, note_id_lookup = false,
      band_changes_on = (now() at time zone 'UTC')::date + $3::int where id = $1`, [who.id, name, changes]);
    await band('child', 1);
    assert.deepEqual(await look(key), NOTHING, 'a child until tomorrow');
    // From the day of the 13th birthday on the person is a teen everywhere, whatever is stored; the look does not store it.
    await band('child', 0);
    assert.deepEqual(await look(key), { mail: 'empty' });
    assert.equal(await value('select age_band from private.profiles where id = $1', [who.id]), 'child');
    await band('teen', 100);
    assert.deepEqual(await look(key), { mail: 'empty' });
  });

  test('a key and a session that belong to two people open nothing', async () => {
    const [one, two] = await Promise.all([adult('One'), adult('Two')]);
    const key = await newKey(one);
    await sql('update private.mailbox_keys set user_id = $2 where user_id = $1', [one.id, two.id]);
    assert.deepEqual(await look(key), NOTHING);
  });

  test('p_old: the caller’s own key of an earlier session ends, somebody else’s stays, nonsense is ignored', async () => {
    const [one, two] = await Promise.all([adult('One'), adult('Two')]);
    const earlier = await addSession(one);
    const [old, theirs] = [await newKey(earlier), await newKey(two)];
    const first = await newKey(one, theirs);
    assert.deepEqual([await look(theirs), await look(old), await look(first)], [{ mail: 'empty' }, { mail: 'empty' }, { mail: 'empty' }]);
    const second = await newKey(one, old);
    assert.deepEqual([await look(old), await look(first), await look(second)], [NOTHING, NOTHING, { mail: 'empty' }]);
    // Its own current one, as when the reply to the last call was lost, and things that are no key.
    for (const p of [second, null, '', 'x', 'f'.repeat(64), 'a'.repeat(200_000)]) assert.match(await newKey(one, p), /^[0-9a-f]{64}$/);
    assert.equal(await keysOf(one), 1);
    assert.deepEqual(await look(theirs), { mail: 'empty' });
  });

  test('two calls at once leave one key', async () => {
    const who = await adult('Twice');
    const r = await race(who, (t) => t.rpc('create_mailbox_key'), who, (t) => t.rpc('create_mailbox_key'));
    assert.equal(r.error, undefined);
    assert.deepEqual([await look(r.first.key), await look(r.second.key), await keysOf(who)], [NOTHING, { mail: 'empty' }, 1]);

    // Two phones that each name the other's key, many times: nobody waits in a circle, and one key at most is left for each.
    const other = await addSession(who);
    let [a, b] = [await newKey(who), await newKey(other)];
    for (let i = 0; i < 25; i += 1) [a, b] = await Promise.all([newKey(who, b), newKey(other, a)]);
    assert.ok(await keysOf(who) <= 2);
  });

  test('a session that ends while its key is being made leaves no key; one that waits for the key takes it along', async () => {
    const who = await adult('Ends');
    const phone = await addSession(who);
    const lost = await race(who, (t) => t.rpc('revoke_session', { p_session_id: phone.session }), phone, (t) => t.rpc('create_mailbox_key'));
    assert.equal(lost.error.message, 'not_signed_in');
    assert.equal(await keysOf(who), 0);
    const tablet = await addSession(who);
    const won = await race(tablet, (t) => t.rpc('create_mailbox_key'), who, (t) => t.rpc('revoke_other_sessions'));
    assert.equal(won.error, undefined);
    assert.deepEqual([await look(won.first.key), await keysOf(who)], [NOTHING, 0]);
    // The same with the whole account.
    const last = await race(who, (t) => t.rpc('create_mailbox_key'), withCode(who), (t) => t.rpc('delete_my_account'));
    assert.equal(last.error, undefined);
    assert.deepEqual([await look(last.first.key), await keysOf(who)], [NOTHING, 0]);
  });

  test('when making a key fails half-way, the one before goes on working', async () => {
    const who = await adult('Half');
    const key = await newKey(who);
    const t = await transaction();
    try {
      await t.as(who);
      await t.rpc('create_mailbox_key', { p_old: key });
    } finally { await t.rollback(); }
    assert.deepEqual(await look(key), { mail: 'empty' });
  });

  test('every refusal is the same answer, byte for byte, and none is an error', async () => {
    const good = await newKey(ana);
    const dead = await newKey(await addSession(ana));
    await sql(`delete from auth.sessions where user_id = $1 and id <> $2`, [ana.id, ana.session]);
    const bad = [dead, null, '', ' ', good.toUpperCase(), ` ${good}`, `${good}\n`, good.slice(1), `${good}0`, `g${good.slice(1)}`, '0'.repeat(64), 'é'.repeat(32),
      '0'.repeat(200_000), 'f'.repeat(63) + '\n', "' or true --", '%', uuid(), good.split('').reverse().join('')];
    const t = await transaction();
    try {
      await t.as('anon');
      for (const p of bad) {
        assert.equal((await t.query('select public.mailbox_look($1)::text as r', [p]))[0].r, '{"mail": null}', String(p).slice(0, 70));
      }
      assert.equal((await t.query('select public.mailbox_look($1)::text as r', [good]))[0].r, '{"mail": "note"}');
    } finally { await t.rollback(); }
  });

  test('a look writes nothing, in no table, and takes no lock that others see', async () => {
    const key = await newKey(ben);
    const t = await transaction();
    try {
      // One view of the data from here on: what other tests write meanwhile is not seen, what this transaction writes is.
      await t.query('set transaction isolation level repeatable read');
      const tables = (await t.query(`select c.oid::regclass::text as name from pg_class c
        where c.relkind = 'r' and c.relnamespace in ('private'::regnamespace, 'public'::regnamespace, 'auth'::regnamespace)
          and has_table_privilege(c.oid, 'select') order by 1`)).map((r) => r.name);
      for (const name of ['auth.sessions', 'auth.users', 'auth.refresh_tokens', 'private.mailbox_keys', 'private.mailbox', 'private.profiles']) assert.ok(tables.includes(name), name);
      const snapshot = async () => (await t.query(tables.map((n) =>
        `select '${n}' as name, count(*) as n, md5(coalesce(string_agg(md5(concat(x.ctid, x.xmin, x::text)), '' order by x.ctid), '')) as rows from ${n} x`).join(' union all ') + ' order by 1'));
      const earlier = await snapshot();
      await t.as('anon');
      assert.deepEqual(await t.rpc('mailbox_look', { p_key: key }), { mail: 'empty' });
      assert.deepEqual(await t.rpc('mailbox_look', { p_key: 'f'.repeat(64) }), NOTHING);
      await t.admin();
      assert.deepEqual(await snapshot(), earlier);
      // The database numbers a transaction as soon as it writes or locks a row.
      assert.equal((await t.query('select pg_current_xact_id_if_assigned() as x'))[0].x, null);
    } finally { await t.rollback(); }
    assert.equal(await value(`select provolatile from pg_proc where oid = 'public.mailbox_look(text)'::regprocedure`), 's');
  });

  test('a letter sent and read through the functions changes the picture, and the writer cannot tell that anybody looked', async () => {
    const [lea, max] = await Promise.all([adult('Lea'), adult('Max')]);
    const lm = await connect(lea, max);
    const key = await newKey(lea);
    const steps = [];
    const see = async (what) => {
      const { mail } = await look(key);
      assert.equal(mail, await appSaysNow(lea), what);
      steps.push(mail);
    };
    await see('nothing yet');
    const [n1, n2] = [await send(max, lm), await send(max, lm)]; await see('two notes');
    const views = async () => JSON.stringify([await account(max), await sync(max), await rpc(max, 'list_sessions')]);
    const earlier = await views();
    for (let i = 0; i < 5; i += 1) await look(key);
    assert.equal(await views(), earlier);

    await setState(lea, n1.id, { opened: true }); await see('one read');
    const q = await question(max, lm); await see('a question too');
    await setState(lea, n2.id, { archived: true }); await see('the note put away');
    await setState(lea, q.id, { deleted: true }); await see('the question deleted');
    const mine = await question(lea, lm); await see('asked something');
    await answer(max, mine.id); await see('an answer');
    await setState(lea, mine.id, { archived: true }); await see('put away, not looked at');
    await rpc(lea, 'set_connection_prefs', { p_id: lm, p_patch: { muted: true } }); await see('kept quiet');
    await rpc(lea, 'set_connection_prefs', { p_id: lm, p_patch: { muted: false } }); await see('and not');
    await rpc(lea, 'block_user', { p_user_id: max.id }); await see('blocked');
    await rpc(lea, 'unblock_user', { p_user_id: max.id }); await see('unblocked, not connected');
    await setState(lea, mine.id, { opened: true }); await see('looked at');
    assert.deepEqual(steps, ['empty', 'notes', 'note', 'note_question', 'question', 'empty', 'empty', 'answer', 'answer', 'empty', 'answer', 'empty', 'answer', 'empty']);
  });

  test('the clean-up leaves keys of live sessions alone', async () => {
    const key = await newKey(await addSession(ben));
    await purge();
    assert.deepEqual(await look(key), { mail: 'empty' });
  });
});

describe('over HTTP', () => {
  let url, key, who, good;
  before(async () => {
    ({ url, key } = await localApi());
    who = await adult('Http');
    good = await newKey(who);
  });
  const post = async (name, body, headers = {}) => {
    const r = await fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: r.status, text: await r.text() };
  };

  test('with the public key alone: 200 and one word; every refusal the same 200', async () => {
    assert.deepEqual(await post('mailbox_look', { p_key: good }), { status: 200, text: '{"mail": "empty"}' });
    for (const p of ['0'.repeat(64), null, 'x', '0'.repeat(200_000), 7, { a: 1 }, [good]]) {
      assert.deepEqual(await post('mailbox_look', { p_key: p }), { status: 200, text: '{"mail": null}' }, JSON.stringify(p).slice(0, 80));
    }
  });

  test('the key is no session and no public key, and as an argument it reaches nothing else', async () => {
    const functions = await sql(`select p.proname as name, p.proargnames as names, array(select format_type(t, null) from unnest(p.proargtypes) t) as types
      from pg_proc p where p.pronamespace = 'public'::regnamespace`);
    assert.ok(functions.length > 50);
    const results = await Promise.all(functions.map(async (f) => {
      const types = { uuid: uuid(), boolean: true, integer: 1, jsonb: {}, text: good };
      const args = Object.fromEntries(f.types.map((type, i) => [f.names[i], types[type]]));
      assert.ok(Object.values(args).every((v) => v !== undefined), f.name);
      return { name: f.name, bearer: (await post(f.name, args, { authorization: `Bearer ${good}` })).status,
        apikey: (await post(f.name, args, { apikey: good })).status, argument: await post(f.name, args) };
    }));
    for (const r of results) {
      assert.deepEqual([r.name, r.bearer], [r.name, 401]);
      if (r.name === 'mailbox_look') { assert.deepEqual(r.argument, { status: 200, text: '{"mail": "empty"}' }); continue; }
      // The local gateway takes any public key for a visitor's; a hosted one refuses it before. Either way: 401.
      assert.deepEqual([r.name, r.apikey, r.argument.status, JSON.parse(r.argument.text).code], [r.name, 401, 401, '42501']);
    }
    for (const path of ['auth/v1/user', 'rest/v1/mailbox_keys', 'rest/v1/letters']) {
      const r = await fetch(`${url}/${path}`, { headers: { apikey: key, authorization: `Bearer ${good}` } });
      assert.ok([401, 403, 404].includes(r.status), `${path} ${r.status}`);
    }
  });
});

test('the picture is the one the app draws, over many made-up mailboxes', async (t) => {
  const EACH = 150;
  const seen = {}; const hushed = { muted: 0, blocked: 0, ended: 0, archived: 0, removed: 0, suspended: 0, changedByQuiet: 0 };
  // The same mailboxes in every run (mulberry32).
  const randoms = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32; };

  await Promise.all([1, 2, 3, 4].map(async (seed) => {
    const random = randoms(seed);
    const chance = (p) => random() < p;
    const [owner, ...friends] = await Promise.all(['Owner', 'F1', 'F2', 'F3', 'F4'].map((n) => adult(n)));
    const connections = [];
    for (const f of friends) connections.push(await connect(owner, f));
    const key = await newKey(owner);

    for (let i = 0; i < EACH; i += 1) {
      const kinds = ['note', 'question', 'answer'].filter(() => chance(0.55));
      const letters = Array.from({ length: Math.floor(random() * 6) }, () => {
        const what = kinds.length && chance(0.8) ? kinds[Math.floor(random() * kinds.length)] : ['sent note', 'asked', 'note', 'question', 'answer'][Math.floor(random() * 5)];
        const removed = chance(0.1);
        return { id: uuid(), friend: friends[Math.floor(random() * friends.length)].id, mine: ['sent note', 'asked', 'answer'].includes(what),
          kind: what.includes('note') ? 'note' : 'question', answered: what === 'answer' || (what === 'question' && chance(0.3)),
          removed, opened: !removed && chance(0.25), archived: !removed && chance(0.2) };
      });
      const people = friends.map((f, n) => ({ id: f.id, connection: connections[n], muted: chance(0.2), blocked: chance(0.12), ended: chance(0.15), suspended: chance(0.1), blocks_me: chance(0.1) }));

      const tx = await transaction();
      try {
        await tx.query(`with l as (select * from jsonb_to_recordset($2::jsonb) as x (id uuid, friend uuid, mine boolean, kind text, answered boolean, removed boolean, opened boolean, archived boolean)),
          a as (insert into private.letters select id, kind::private.letter_kind, case when mine then $1 else friend end, case when mine then friend else $1 end,
            'Words', 'meadow', 'classic', 'heart', 'flower', now() from l returning id)
          insert into private.mailbox (owner_id, letter_id, mine, other_id, seq, opened_at, archived, removed)
          select $1, id, mine, case when not removed then friend end, row_number() over (), case when opened then now() end, archived, removed from l`, [owner.id, JSON.stringify(letters)]);
        await tx.query(`insert into private.answers select id, case when mine then friend else $1 end, 'Yes', 'cloud', now()
          from jsonb_to_recordset($2::jsonb) as x (id uuid, friend uuid, mine boolean, answered boolean) where answered`, [owner.id, JSON.stringify(letters)]);
        await tx.query(`with p as (select * from jsonb_to_recordset($2::jsonb) as x (id uuid, connection uuid, muted boolean, blocked boolean, ended boolean, suspended boolean, blocks_me boolean)),
          b as (insert into private.blocks (blocker_id, blocked_id, display_name, avatar) select $1::uuid, id, 'X', 'fox'::private.avatar from p where blocked
            union all select id, $1, 'X', 'fox' from p where blocks_me),
          m as (insert into private.connection_prefs (owner_id, connection_id, muted) select $1, connection, muted from p
            union all select id, connection, true from p where not muted), -- the other one's own setting is nobody's business
          e as (update private.connections c set ended_at = now() from p where p.connection = c.id and (p.ended or p.blocked or p.blocks_me))
          update private.profiles q set status = 'suspended' from p where p.id = q.id and p.suspended`, [owner.id, JSON.stringify(people)]);
        await tx.as(owner);
        const [mine, page] = [await tx.rpc('sync_account'), await tx.rpc('sync_letters')];
        assert.equal(page.letters.length, letters.filter((l) => !l.removed).length);
        await tx.admin();
        await tx.as('anon');
        const { mail } = await tx.rpc('mailbox_look', { p_key: key });
        const expected = await appSays(mine, page.letters);
        assert.equal(mail, expected, `seed ${seed}, mailbox ${i}: ${JSON.stringify({ letters, people })}`);
        seen[expected] = (seen[expected] ?? 0) + 1;
        const about = (l) => people.find((p) => p.id === l.friend);
        for (const k of ['muted', 'blocked', 'ended', 'suspended']) if (letters.some((l) => about(l)[k])) hushed[k] += 1;
        for (const k of ['archived', 'removed']) if (letters.some((l) => l[k])) hushed[k] += 1;
        if (await appSays({ connections: [], blocked: [] }, page.letters) !== expected) hushed.changedByQuiet += 1;
      } finally { await tx.rollback(); }
    }
  }));

  t.diagnostic(`${JSON.stringify(seen)} ${JSON.stringify(hushed)}`);
  const all = readFileSync(new URL('../../src/domain/mailbox.ts', import.meta.url), 'utf8').match(/export type Mail =([^;]+);/)[1].match(/\w+/g);
  assert.equal(all.length, 11);
  for (const mail of all) assert.ok(seen[mail] >= 5, `${mail}: ${seen[mail] ?? 0}`);
  assert.deepEqual(Object.keys(seen).sort(), [...all].sort());
  for (const [what, n] of Object.entries(hushed)) assert.ok(n >= 20, `${what}: ${n}`);
});
