// scripts/usage.mjs: the numbers of the running database, and what the report makes of made-up ones.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { growth, hostedAddress, QUERY, remember, report } from '../../scripts/usage.mjs';
import { adult, sql, transaction } from './helpers.mjs';

const DAY = 86_400_000;
const MB = 1024 ** 2;
const at = Date.parse('2026-12-23T12:00:00Z');
const now = (mb, more = {}) => ({ key: 'k', at, bytes: mb * MB, own: 12 * MB, letters: 10, answers: 3, people: 20, active: 12, largest: [{ name: 'private.letters', bytes: MB }], ...more });
const text = (...args) => report(...args).join('\n');

test('reads totals from the real database, and nothing that names anybody', async () => {
  const who = await adult('Usage');
  const t = await transaction();
  try {
    await t.query('set transaction read only');
    const [row] = await t.query(QUERY);
    assert.ok(row.bytes > row.own && row.own > 5 * MB && row.people >= 1 && row.active >= 1);
    assert.equal(row.largest.length, 5);
    const shown = text({ ...row, at }, []);
    assert.ok(!shown.includes(who.id) && !shown.includes('@') && !shown.includes(row.key));
  } finally { await t.rollback(); }
  // Not seen for a month: registered, but not active.
  const [before] = await sql(QUERY);
  await sql(`update auth.users set last_sign_in_at = now() - interval '31 days' where id = $1`, [who.id]);
  await sql(`update auth.sessions set created_at = now() - interval '31 days', updated_at = now() - interval '31 days' where user_id = $1`, [who.id]);
  const mine = await sql(`select count(*)::int as n from (${QUERY.replace('select count(*) from private.profiles p join', `select count(*) from (select * from private.profiles where id = '${who.id}') p join`)}) x where active = 0`);
  assert.equal(mine[0].n, 1);
  assert.ok(before.active >= 1);
});

test('advice at each step, and before a step is reached', () => {
  assert.match(text(now(249), []), /Nothing to do/);
  for (const [mb, words] of [[250, 'Review growth'], [350, 'Investigate'], [400, 'upgrade recommendation'], [450, 'decide now']]) assert.match(text(now(mb), []), new RegExp(`TO DO .*${words}`));
  // 1 MB a day at 200 MB: 50 % is 50 days away, 70 % is not yet worth a word.
  const soon = text(now(200), [{ at: at - 30 * DAY, bytes: 170 * MB }]);
  assert.match(soon, /TO DO {2}By 2027-02-11 it will be 50 % full/);
  assert.match(soon, /70 % {7}2027-05-22/);
  assert.equal(soon.match(/TO DO/g).length, 1);
  assert.match(text(now(20), [], { limitMb: 30 }), /66\.7 %/);
});

test('growth needs a week, takes the last 90 days, and may be nothing', () => {
  assert.equal(growth([], now(100)), null);
  assert.equal(growth([{ at: at - 6 * DAY, bytes: 0 }], now(100)), null);
  assert.equal(growth([{ at: at - 200 * DAY, bytes: 0 }, { at: at - 10 * DAY, bytes: 90 * MB }], now(100)), MB);
  assert.match(text(now(100), [{ at: at - 10 * DAY, bytes: 100 * MB }]), /it is not growing/);
  assert.match(text(now(20), [{ at: at - 80 * DAY, bytes: 19.9 * MB }]), /in more than ten years/);
});

test('few people: nobody is told how many were active', () => {
  const shown = text(now(20, { people: 2, active: 1 }), []);
  assert.match(shown, /2 registered\. How many were active is not shown/);
  assert.doesNotMatch(shown, /1 active/);
});

test('traffic comes from the provider, or is left open', () => {
  assert.match(text(now(20), []), /see the provider's page/);
  assert.match(text(now(20), [], { trafficGb: 4.1 }), /TO DO {2}Traffic is at 82 %\. Prepare an upgrade/);
});

test('one size a day is remembered for each server', () => {
  const history = remember(remember([{ key: 'other', at, bytes: 1 }, { key: 'k', at: at - 800 * DAY, bytes: 1 }], now(1)), { ...now(2), at: at + 1000 });
  assert.deepEqual(history.map((h) => [h.key, h.bytes]), [['other', 1], ['k', 2 * MB]]);
});

test('a hosted address must prove who answers, and is never repeated in an error', () => {
  const secret = 'postgresql://postgres:hunter2@db.example.org:5432/postgres';
  for (const bad of [secret, `${secret}?sslmode=require`, `${secret}?sslmode=no-verify`, 'hunter2']) {
    assert.throws(() => hostedAddress(bad), (e) => !e.message.includes('hunter2'));
  }
  assert.ok(hostedAddress(`${secret}?sslmode=verify-full&sslrootcert=x.crt`));
  assert.ok(hostedAddress('postgresql://postgres:postgres@127.0.0.1:55322/postgres'));
});
