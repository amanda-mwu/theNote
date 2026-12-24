#!/usr/bin/env node
// How full the server is, how fast it grows, and what to do about it. For the owner. Totals only: no letters, no names, no addresses.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CONTAINER as DEVELOPMENT, connect, docker } from './backup.mjs';

const usage = `Usage: node scripts/usage.mjs [options]
  Reads the pilot server when it is running, otherwise the development server. A hosted database: put its address into the environment
  variable USAGE_DATABASE_URL, with ?sslmode=verify-full&sslrootcert=<certificate file from the provider>.
  --container <name>     another container
  --limit-mb <number>    what the plan allows, 500 without it
  --traffic-gb <number>  this month's traffic from the provider's page; the database cannot know it
  --traffic-limit-gb <n> what the plan allows, 5 without it
  --history <file>       where the earlier sizes are kept, backups/usage-history.json without it (never in Git)
  --no-save              do not remember this size`;

const PILOT = 'the-note-pilot-db-1';
const DAY = 86_400_000;
const STEPS = [
  [50, 'Review growth.'],
  [70, 'Investigate optimization: what takes the room, and does the daily clean-up run?'],
  [80, 'Prepare an upgrade recommendation.'],
  [90, 'The owner has to decide now: upgrade, or stop new accounts.'],
];
/** Below this many people, a number of active ones would point at somebody. */
const CROWD = 5;

export const QUERY = `select
  (select sum(pg_database_size(oid)) from pg_database)::float8 as bytes,
  pg_database_size(current_database())::float8 as own,
  (select encode(sha256('key id'::bytea || pepper), 'hex') from private.settings) as key,
  (select count(*) from private.letters)::int as letters,
  (select count(*) from private.answers)::int as answers,
  (select count(*) from private.profiles)::int as people,
  (select count(*) from private.profiles p join auth.users u on u.id = p.id where greatest(u.last_sign_in_at,
    (select max(greatest(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at)) from auth.sessions s where s.user_id = p.id)) > now() - interval '30 days')::int as active,
  (select json_agg(json_build_object('name', name, 'bytes', bytes)) from (
    select n.nspname || '.' || c.relname as name, pg_total_relation_size(c.oid)::float8 as bytes from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname in ('private', 'auth') order by 2 desc limit 5) x) as largest`;

/** Bytes a day since the oldest size of the last 90 days. Null until there is a week to look at. */
export function growth(history, now) {
  const recent = history.filter((h) => now.at - h.at <= 90 * DAY && h.at <= now.at).sort((a, b) => a.at - b.at);
  const days = recent.length ? (now.at - recent[0].at) / DAY : 0;
  return days >= 7 ? (now.bytes - recent[0].bytes) / days : null;
}

export function advice(share) {
  return STEPS.findLast(([step]) => share >= step)?.[1] ?? null;
}

const mb = (bytes) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;
const date = (at) => new Date(at).toLocaleDateString('sv'); // 2026-12-23, by this computer's clock

/** The report as lines of text. `now` and the entries of `history` are {at, bytes, …}. */
export function report(now, history, { limitMb = 500, trafficGb = null, trafficLimitGb = 5 } = {}) {
  const limit = limitMb * 1024 ** 2;
  const share = (100 * now.bytes) / limit;
  const perDay = growth(history, now);
  const lines = [
    `Database     ${mb(now.bytes)} of ${limitMb} MB: ${share.toFixed(1)} %. ${mb(now.own)} of it is The Note's, the rest is Postgres itself.`,
    `Letters      ${now.letters}, answers ${now.answers}`,
    `People       ${now.people} registered${now.people < CROWD ? '. How many were active is not shown for so few people.' : `, ${now.active} active in the last 30 days`}`,
    `Largest      ${now.largest.map((t) => `${t.name} ${mb(t.bytes)}`).join(', ')}`,
    trafficGb === null ? "Traffic      the database cannot know it: see the provider's page, then use --traffic-gb"
      : `Traffic      ${trafficGb} of ${trafficLimitGb} GB: ${((100 * trafficGb) / trafficLimitGb).toFixed(1)} %`,
    '',
  ];
  const todo = [];
  if (perDay === null) lines.push('Growth       known after a week: run this now and then');
  else {
    lines.push(`Growth       ${mb(perDay * 30)} in 30 days`);
    for (const [step, what] of STEPS) {
      const at = now.at + (((step / 100) * limit - now.bytes) / perDay) * DAY;
      const left = (at - now.at) / DAY;
      lines.push(`  ${step} %       ${share >= step ? 'reached' : perDay <= 0 ? 'not in sight, it is not growing' : left > 3650 ? 'in more than ten years' : date(at)}`);
      // Early enough to act: the next step within two months counts as well.
      if (share < step && perDay > 0 && left <= 60) todo.push(`By ${date(at)} it will be ${step} % full. ${what}`);
    }
  }
  const full = advice(share);
  if (full) todo.unshift(`The database is ${share.toFixed(0)} % full. ${full}`);
  const busy = trafficGb === null ? null : advice((100 * trafficGb) / trafficLimitGb);
  if (busy) todo.push(`Traffic is at ${((100 * trafficGb) / trafficLimitGb).toFixed(0)} %. ${busy}`);
  return [...lines, '', ...(todo.length ? todo.map((t) => `TO DO  ${t}`) : ['Nothing to do.'])];
}

const isLocal = (host) => ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host);
/** The address holds a password, so it is never part of a message. */
export function hostedAddress(text) {
  let url;
  try { url = new URL(text); } catch { throw new Error('USAGE_DATABASE_URL is not a database address.'); }
  if (!/^postgres(ql)?:$/.test(url.protocol)) throw new Error('USAGE_DATABASE_URL is not a database address.');
  if (!isLocal(url.hostname) && url.searchParams.get('sslmode') !== 'verify-full') {
    throw new Error('Refused: the address in USAGE_DATABASE_URL needs ?sslmode=verify-full&sslrootcert=<certificate file>, or the password could go to somebody else.');
  }
  return url.href;
}

async function readHosted(address) {
  const { default: pg } = await import('pg');
  const db = new pg.Client({ connectionString: hostedAddress(address), connectionTimeoutMillis: 15_000 });
  try {
    await db.connect();
    await db.query('set default_transaction_read_only = on');
    return (await db.query(QUERY)).rows[0];
  } catch (error) {
    throw new Error(`The database did not answer (${error.code ?? 'no code'}).`);
  } finally { await db.end().catch(() => undefined); }
}

async function readContainer(name) {
  const db = await connect(name);
  try { return await db.one(QUERY); } finally { await db.end(); }
}

/** One entry a day and server, for two years. */
export function remember(history, now) {
  const kept = history.filter((h) => !(h.key === now.key && date(h.at) === date(now.at)) && now.at - h.at < 730 * DAY);
  return [...kept, { key: now.key, at: now.at, bytes: now.bytes, letters: now.letters, people: now.people }];
}

async function main() {
  const { values } = parseArgs({ options: { container: { type: 'string' }, 'limit-mb': { type: 'string' }, 'traffic-gb': { type: 'string' },
    'traffic-limit-gb': { type: 'string' }, history: { type: 'string' }, 'no-save': { type: 'boolean' }, help: { type: 'boolean' } } });
  if (values.help) return console.log(usage);
  const number = (name, otherwise, least) => {
    if (values[name] === undefined) return otherwise;
    const n = Number(values[name]);
    if (!Number.isFinite(n) || n < least) throw new Error(`--${name} needs a number.`);
    return n;
  };
  const options = { limitMb: number('limit-mb', 500, 1), trafficGb: number('traffic-gb', null, 0), trafficLimitGb: number('traffic-limit-gb', 5, 0.001) };

  const hosted = !values.container && process.env.USAGE_DATABASE_URL;
  let where = 'the hosted database';
  if (!hosted) {
    const up = (await docker(['ps', '--format', '{{.Names}}'])).split(/\r?\n/);
    where = values.container ?? [PILOT, DEVELOPMENT].find((name) => up.includes(name));
    if (!where || !up.includes(where)) throw new Error('No server is running here. Start it first, or see --help for a hosted database.');
  }
  const row = await (hosted ? readHosted(hosted) : readContainer(where));
  const now = { ...row, at: Date.now() };

  const file = resolve(values.history ?? resolve(import.meta.dirname, '../backups/usage-history.json'));
  let history = [];
  try { history = JSON.parse(readFileSync(file, 'utf8')); } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`The earlier sizes cannot be read: ${file}. Move the file away to start over.`);
  }
  const home = !hosted && !values['limit-mb'] ? ['A server at home has no limit but its disk. The percentages are those of Supabase Free, in case you move there.'] : [];
  console.log([`The Note, ${where}, ${date(now.at)}`, ...home, '', ...report(now, history.filter((h) => h.key === now.key), options)].join('\n'));
  if (!values['no-save']) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.new`, JSON.stringify(remember(history, now)));
    renameSync(`${file}.new`, file);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
