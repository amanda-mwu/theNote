// Puts something unopened into Theo's mailbox, for looking at the widget: node .maestro/extra/mailbox.mjs note_answer
// Everything goes through the functions of the app. Local server only (tests/db/helpers.mjs checks it).
import { randomUUID } from 'node:crypto';
import { pool, sql, transaction } from '../../tests/db/helpers.mjs';

const wanted = process.argv[2] ?? 'empty';
const KINDS = {
  empty: [], note: ['note'], notes: ['note', 'note'], question: ['question'], questions: ['question', 'question'], answer: ['answer'], answers: ['answer', 'answer'],
  note_question: ['note', 'question'], note_answer: ['note', 'answer'], question_answer: ['question', 'answer'], everything: ['note', 'question', 'answer'],
};
if (!KINDS[wanted]) throw new Error(`One of: ${Object.keys(KINDS).join(', ')}`);
const person = async (name) => {
  const [{ id }] = await sql('select id from auth.users where email = $1', [`${name}@example.com`]);
  return { id, session: randomUUID() };
};
const [theo, mina] = [await person('theo'), await person('mina')];
const people = [theo.id, mina.id];
const [{ id: connection }] = await sql(
  'select id from private.connections where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid) and ended_at is null', people);
for (const { id, session } of [theo, mina]) await sql('insert into auth.sessions (id, user_id, created_at, updated_at) values ($1, $2, now(), now())', [session, id]);
const as = async (who, name, args) => {
  const t = await transaction();
  try {
    await t.as(who);
    const reply = await t.rpc(name, args);
    await t.commit();
    return reply;
  } finally { await t.rollback(); }
};
const style = { p_stationery: 'meadow', p_envelope: 'classic', p_stamp: 'sprout', p_seal: 'flower' };
const send = async (who, kind, body) => {
  const p_id = randomUUID();
  await as(who, 'send_letter', { p_id, p_kind: kind, p_connection_id: connection, p_body: body, ...style });
  return p_id;
};
try {
  await sql('delete from private.rate_events where user_id = any($1)', [people]);
  for (const { letter_id } of await sql('select letter_id from private.mailbox where owner_id = $1 and opened_at is null and not removed', [theo.id])) {
    await as(theo, 'set_letter_state', { p_letter_id: letter_id, p_patch: { opened: true } });
  }
  for (const kind of KINDS[wanted]) {
    if (kind !== 'answer') await send(mina, kind, kind === 'note' ? 'The kettle is on.' : 'Which song today?');
    else await as(mina, 'send_answer', { p_letter_id: await send(theo, 'question', 'Tea or cocoa?'), p_body: 'Cocoa, always.', p_stationery: 'meadow' });
  }
  console.log(`Theo: ${wanted}`);
} finally {
  await sql('delete from auth.sessions where id = any($1)', [[theo.session, mina.session]]);
}
await pool.end();
process.exit(0);
