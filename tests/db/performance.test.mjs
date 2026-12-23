// 10,000 letters in one mailbox: paging, a small change, export and account deletion. The limits are generous, so
// that they catch a missing index or a quadratic step and not a busy machine.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { adult, connect, rpc, setState, sql, sync, transaction, value, withCode } from './helpers.mjs';

const COUNT = 10_000;
let a, b;
before(async () => {
  [a, b] = await Promise.all([adult('Many'), adult('Letters')]);
  await connect(a, b);
  await sql(`with ids as materialized (select gen_random_uuid() as id, i from generate_series(1, ${COUNT}) i),
    made as (insert into private.letters select id, (case when i % 4 = 0 then 'question' else 'note' end)::private.letter_kind,
      case when i % 2 = 0 then $1::uuid else $2::uuid end, case when i % 2 = 0 then $2::uuid else $1::uuid end,
      repeat('A few warm words. ', 12), 'meadow', 'classic', 'heart', 'flower', now() - make_interval(mins => ${COUNT} - i) from ids)
    insert into private.mailbox (owner_id, letter_id, mine, other_id, seq)
    select o.me, id, (i % 2 = 0) = (o.me = $1::uuid), o.other, i
    from ids, (values ($1::uuid, $2::uuid), ($2::uuid, $1::uuid)) o (me, other)`, [a.id, b.id]);
  await sql(`insert into private.answers select id, recipient_id, 'An answer', 'cloud', now() from private.letters
    where kind = 'question' and sender_id = $1`, [a.id]);
  await sql(`update private.mailbox_counters set last_seq = ${COUNT} where owner_id = any($1)`, [[a.id, b.id]]);
  for (const table of ['mailbox', 'letters', 'answers', 'mailbox_counters']) await sql(`analyze private.${table}`);
});

const timed = async (fn) => { const t = performance.now(); const r = await fn(); return [performance.now() - t, r]; };
const mean = (list) => list.reduce((x, y) => x + y, 0) / list.length;

test('paging through 10,000 letters', async (t) => {
  const times = []; const seen = new Set(); let cursor = null; let more = true;
  while (more) {
    const [ms, page] = await timed(() => sync(a, cursor));
    times.push(ms);
    for (const l of page.letters) seen.add(l.id);
    ({ cursor, has_more: more } = page);
  }
  assert.equal(seen.size, COUNT);
  assert.equal(times.length, COUNT / 200);
  const sorted = [...times].sort((x, y) => x - y);
  t.diagnostic(`50 pages in ${(mean(times) * 50).toFixed(0)} ms, median ${sorted[25].toFixed(1)} ms, slowest ${sorted[49].toFixed(1)} ms`);
  assert.ok(sorted[25] < 150, `median page took ${sorted[25]} ms`);
  assert.ok(mean(times.slice(-10)) < 4 * mean(times.slice(1, 11)) + 20, 'late pages cost about the same as early ones');

  const [ms, page] = await timed(() => sync(a, cursor));
  assert.deepEqual([page.letters, page.cursor], [[], cursor]);
  assert.ok(ms < 100, `an empty check took ${ms} ms`);
});

test('paging and tombstones are served by their indexes', async () => {
  const t = await transaction();
  try {
    const plan = async (query, params) => JSON.stringify(await t.query(`explain (format json) ${query}`, params));
    const touched = await plan('select 1 from private.mailbox where letter_id = any($1) and not removed', [[a.id]]);
    assert.match(touched, /mailbox_letter/);
    await t.as(a);
    const paged = await plan('select letter_id, seq from private.mailbox where owner_id = $1 and seq > $2 order by seq limit 201', [a.id, 5000]);
    assert.match(paged, /mailbox_owner_id_seq_key/);
    assert.doesNotMatch(paged, /"Sort"|Seq Scan/);
  } finally { await t.rollback(); }
});

test('one change, export and deletion stay within the request timeout', async (t) => {
  const { cursor, letters } = await sync(b, String(COUNT - 1));
  const [change] = await timed(() => setState(b, letters[0].id, { opened: true }));
  assert.equal((await sync(b, cursor)).letters.length, 1);
  const [exported, data] = await timed(() => rpc(withCode(b), 'export_my_data'));
  assert.equal(data.letters.length, COUNT);
  const [deleted] = await timed(() => rpc(withCode(b), 'delete_my_account'));
  assert.equal(await value('select count(*)::int from private.letters where sender_id = $1', [b.id]), 0);
  assert.equal(await value('select count(*)::int from private.mailbox where owner_id = $1 and removed', [a.id]), COUNT / 2);
  t.diagnostic(`state change ${change.toFixed(0)} ms, export ${exported.toFixed(0)} ms, account deletion ${deleted.toFixed(0)} ms`);
  assert.ok(change < 250 && exported < 5000 && deleted < 5000);
});
