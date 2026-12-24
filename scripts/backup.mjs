#!/usr/bin/env node
// Backups of a server that runs in Docker on this computer. Hosted projects, and how the files must be protected: docs/RECOVERY.md.
// A backup holds people's letters, addresses, sign-ins and the server's hashing key. None of it is ever printed, or written unencrypted.
// The database is reached only through `docker exec`: no port, no password.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable, Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { KEY_ADVICE, copyAway, load, placeOf, reason, record } from './backup-care.mjs';
import { Damaged, KEY_FILE, SEALED, decrypt, encrypt, findKey, homeOf, keyName, newKey, readKey, writeKey } from './backup-crypto.mjs';

const usage = `Usage: node scripts/backup.mjs <command> [--container <name>] [--out <folder>]
  create [--keep <number>]           new encrypted folder with the data and a manifest. --keep then removes this server's older ones
  check <folder>                     is it complete and undamaged? Needs no server
  ids                                small list of account ids, and of those that were deleted
  after-restore <folder> [ids file, or a later backup] [--container <name> --run]
                                     prints the SQL to run once after restoring that backup; --run runs it there
  restore <folder> --container <name> [--accept-newer]
                                     loads it into a server that has our migrations and no accounts; refuses any other. --accept-newer: also into one
                                     with migrations from after the backup. Only if those add no rows to existing tables, fill no columns and
                                     change no existing rows. Ends with code 2 when it finds something they lost
  The key is looked for in .pilot; elsewhere: --key <file>. The key itself, and what runs every day: node scripts/auto-backup.mjs`;

export const FOLDER = resolve(import.meta.dirname, '../backups');
export const CONTAINER = 'supabase_db_the-note';
export const KEEP_DAYS = 7; // promised in docs/PRIVACY.md
const NOTED_DAYS = 35; // how long private.deletions remembers
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// Database -------------------------------------------------------------------------------------

/** Runs docker, sends `input` (text or stream), returns what it prints or, with `to`, writes it to that stream. */
export async function docker(args, { input, to, env, quiet = true } = {}) {
  const p = spawn('docker', args, { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  const code = new Promise((done, fail) => p.on('error', (e) => fail(e.code === 'ENOENT' ? new Error('Docker is not installed on this computer, or this terminal cannot find it.') : e)).on('close', done));
  let out = ''; let err = '';
  p.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
  const work = [];
  // The program may stop reading early; its exit code decides.
  if (typeof input === 'string') { p.stdin.on('error', () => undefined); p.stdin.end(input); }
  else if (input) work.push(pipeline(input, p.stdin).catch((e) => { if (!['EPIPE', 'EOF', 'ECONNRESET', 'ERR_STREAM_PREMATURE_CLOSE'].includes(e.code)) throw e; }));
  if (to) work.push(pipeline(p.stdout, to)); else p.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
  await Promise.all([code, ...work]);
  // Database errors can quote a row, so only their first line is shown, and only when it cannot.
  if (await code) throw new Error(`docker ${args[0]} failed${quiet ? '' : `: ${err.split('\n').find((l) => /error|refus/i.test(l)) ?? ''}`}`);
  return out;
}

const literal = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v)
  : Array.isArray(v) ? `array[${v.map(literal).join(',')}]` : `'${String(v).replaceAll("'", "''")}'`);
/** Fills in $1, $2 … as quoted literals. */
const fill = (text, params = []) => text.replace(/\$(\d+)/g, (m, n) => (n <= params.length ? literal(params[n - 1]) : m));

/** One database session. `run` executes, `rows` reads. Errors carry the SQLSTATE in `code`. */
export async function connect(container = CONTAINER, user = 'postgres') {
  const p = spawn('docker', ['exec', '-i', '-e', 'PGCLIENTENCODING=UTF8', '-e', 'PGOPTIONS=-c timezone=UTC -c datestyle=ISO -c extra_float_digits=1 -c search_path=',
    container, 'psql', '-U', user, '-d', 'postgres', '-XqAt'], { stdio: ['pipe', 'pipe', 'ignore'] });
  const mark = `done-${process.pid}-${Math.random().toString(36).slice(2)}`;
  const waiting = [];
  let lines = [];
  let dead = null;
  p.stdin.on('error', () => undefined);
  p.on('error', (e) => { dead = e; });
  p.on('close', () => { dead ??= new Error(`No database connection to ${container}`); waiting.splice(0).forEach((w) => w.fail(dead)); });
  createInterface({ input: p.stdout.setEncoding('utf8'), crlfDelay: Infinity }).on('line', (line) => {
    if (!line.startsWith(mark)) { lines.push(line); return; }
    const [, state, ...message] = line.split(' ');
    const got = lines;
    lines = [];
    const w = waiting.shift();
    if (state === '00000') w.done(got); else w.fail(Object.assign(new Error(message.join(' ')), { code: state }));
  });
  const run = (text, params) => new Promise((done, fail) => {
    if (dead) { fail(dead); return; }
    waiting.push({ done, fail });
    // psql forgets the message after the next command, so both are read at once.
    p.stdin.write(`${fill(text, params)}\n;\n\\if :ERROR\n\\echo ${mark} :LAST_ERROR_SQLSTATE :LAST_ERROR_MESSAGE\n\\else\n\\echo ${mark} 00000\n\\endif\n`);
  });
  const rows = async (text, params) =>
    JSON.parse((await run(`select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (${text}\n) q`, params)).join('\n'));
  const session = { run, rows, one: async (text, params) => (await rows(text, params))[0], end: () => new Promise((done) => {
    if (dead) done(); else { p.on('close', done); p.stdin.end(); }
  }) };
  await session.run('select 1');
  return session;
}

// Docker's images ------------------------------------------------------------------------------

/** The images a server runs with, or null when its container is gone. A stopped one still knows them. */
export async function imagesOf(container) {
  const image = async (name) => (await docker(['inspect', name, '--format', '{{.Config.Image}}']).catch(() => '')).trim() || null;
  const auth = container.replace('supabase_db_', 'supabase_auth_').replace('-db-', '-auth-');
  const db = await image(container);
  return db && { db, auth: auth === container ? null : await image(auth) };
}

/** What a backup needs to run in. Backups say so themselves; for those from before they did, the server or else the pilot's present version. */
export async function imagesFor(manifest, container) {
  const known = [manifest.images, container && await imagesOf(container)];
  const pilot = await readFile(resolve(import.meta.dirname, '../tools/pilot/compose.yaml'), 'utf8');
  const find = (kind, name) => known.map((k) => k?.[kind]).find(Boolean) ?? pilot.match(new RegExp(`image: (\\S+/${name}:\\S+)`))[1];
  return { db: find('db', 'postgres'), auth: find('auth', 'gotrue') };
}

/** Says in plain words what is missing before anything is started. */
export async function needDocker(images = []) {
  // `version` asks the running part too.
  await docker(['version']).catch((e) => { throw /not installed/.test(e.message) ? e : new Error('Docker is installed but not running. Start Docker Desktop, wait until it is ready, then try again.'); });
  for (const image of images) {
    if (await docker(['image', 'inspect', image]).then(() => true, () => false)) continue;
    console.error(`Downloading ${image} …`);
    await docker(['pull', '--quiet', image]).catch(() => {
      throw new Error(`The image ${image} is not on this computer and could not be downloaded. Check the internet connection, then try again.`);
    });
  }
}

async function needRunning(container) {
  await needDocker();
  const state = await docker(['inspect', container, '--format', '{{.State.Running}}']).catch(() => { throw new Error(`There is no container named ${container}.`); });
  if (state.trim() !== 'true') throw new Error(`The container ${container} is stopped. Start it, then try again.`);
}

// What is in a database ------------------------------------------------------------------------

/**
 * Rows and a content hash for every table. Independent of row and column order. The auth service looks after its own version table.
 * With the catalogue of a backup, only the columns that the backup knows.
 */
async function tableSums(db, known) {
  const tables = await db.rows(`select format('%I.%I', nspname, relname) as name from pg_class c join pg_namespace n on n.oid = relnamespace
    where relkind = 'r' and nspname in ('private', 'auth') and (nspname, relname) <> ('auth', 'schema_migrations') order by 1`);
  const sums = {};
  const added = !known ? [] : (await db.rows(`select format('%I.%I', nspname, relname) as "table", attname as "column", concat('column ', nspname, '.', relname, '.', attname) as entry
    from pg_attribute join pg_class c on c.oid = attrelid join pg_namespace n on n.oid = relnamespace
    where relkind = 'r' and nspname in ('private', 'auth') and attnum > 0 and not attisdropped`)).filter((c) => !(c.entry in known));
  for (const { name } of tables) {
    const without = literal(added.filter((c) => c.table === name).map((c) => c.column));
    sums[name] = await db.one(`select count(*) as rows, encode(sha256(convert_to(coalesce(string_agg(h, '' order by h), ''), 'UTF8')), 'hex') as hash
      from (select encode(sha256(convert_to((to_jsonb(t) - ${without}::text[])::text, 'UTF8')), 'hex') collate "C" as h from ${name} t) x`);
  }
  return sums;
}

/** Everything that is not data: `kind name` → hash of its definition, owner and rights. */
export async function catalogue(db) {
  const acl = (list) => `(select string_agg(concat_ws(':', case grantee when 0 then 'everyone' else grantee::regrole::text end, privilege_type, is_grantable), ','
    order by grantee::regrole::text collate "C", privilege_type) from aclexplode(${list}))`;
  const found = await db.rows(`with s as (select oid, nspname, nspacl, nspowner from pg_namespace where nspname in ('private', 'app', 'public', 'auth')),
    r as (select c.*, nspname from pg_class c join s on s.oid = relnamespace)
    select 'schema' as kind, nspname::text as name, concat_ws('|', nspowner::regrole, ${acl('nspacl')}) as what from s
    union all select 'function', p.oid::regprocedure::text, concat_ws('|', case prokind when 'a' then 'aggregate' else pg_get_functiondef(p.oid) end,
      proowner::regrole, ${acl("coalesce(proacl, acldefault('f', proowner))")}) from pg_proc p join s on s.oid = pronamespace
    union all select 'table', nspname || '.' || relname, concat_ws('|', relkind, relowner::regrole, relrowsecurity, relforcerowsecurity, ${acl('relacl')})
      from r where relkind in ('r', 'v', 'S')
    union all select 'column', nspname || '.' || relname || '.' || attname, concat_ws('|', format_type(atttypid, atttypmod), attnotnull, attidentity,
      attgenerated, pg_get_expr(adbin, adrelid), ${acl('attacl')})
      from r join pg_attribute on attrelid = r.oid and attnum > 0 and not attisdropped left join pg_attrdef on adrelid = r.oid and adnum = attnum where relkind in ('r', 'v')
    union all select 'constraint', nspname || '.' || relname || '.' || conname, concat_ws('|', pg_get_constraintdef(k.oid), convalidated) from pg_constraint k join r on r.oid = conrelid
    union all select 'index', nspname || '.' || relname, concat_ws('|', pg_get_indexdef(r.oid), indisvalid) from r join pg_index on indexrelid = r.oid
    union all select 'trigger', nspname || '.' || relname || '.' || tgname, concat_ws('|', pg_get_triggerdef(t.oid), tgenabled) from pg_trigger t join r on r.oid = tgrelid where not tgisinternal
    union all select 'policy', nspname || '.' || relname || '.' || polname, concat_ws('|', polcmd, polpermissive, polroles::regrole[], pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid))
      from pg_policy join r on r.oid = polrelid
    union all select 'type', nspname || '.' || typname, (select string_agg(enumlabel, ',' order by enumsortorder) from pg_enum where enumtypid = t.oid) from pg_type t join s on s.oid = typnamespace where typtype = 'e'
    union all select 'default rights', concat_ws(' ', defaclrole::regrole, coalesce(nspname, 'everywhere'), defaclobjtype), ${acl('defaclacl')} from pg_default_acl left join s on s.oid = defaclnamespace
      where defaclnamespace = 0 or nspname is not null
    union all select 'extension', extname, concat_ws('|', extnamespace::regnamespace, extversion) from pg_extension where extname in ('pgcrypto', 'uuid-ossp')
    union all select 'role', rolname, concat_ws('|', rolsuper, rolbypassrls, rolcanlogin, (select string_agg(roleid::regrole::text, ',' order by roleid::regrole::text) from pg_auth_members where member = o.oid
        and roleid::regrole::text in ('anon', 'authenticated', 'service_role')))
      from pg_roles o where rolname in ('anon', 'authenticated', 'service_role', 'authenticator', 'postgres', 'supabase_auth_admin')
    -- Next numbers matter too: a counter that starts again collides with restored rows.
    union all select 'sequence position', schemaname || '.' || sequencename, last_value::text from pg_sequences where schemaname in ('private', 'auth')`);
  return Object.fromEntries(found.map(({ kind, name, what }) => [`${kind} ${name}`, sha256(what ?? '').slice(0, 16)]).sort());
}

/** Runs `work` as this person, with the claims the API would set, and takes back whatever it changed. Needs an open transaction. */
export async function asPerson(db, claims, work, role = 'authenticated') {
  await db.run('savepoint person');
  try {
    await db.run(`set local role ${role}`);
    await db.run(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role, ...claims })]);
    return await work();
  } finally {
    await db.run('rollback to savepoint person');
  }
}

/** Every letter, state and tombstone that a phone starting from nothing receives. The hash also covers the account. */
export async function phoneOf(db, claims) {
  return asPerson(db, claims, async () => {
    const letters = []; const removed = [];
    let cursor = null;
    for (let more = true; more;) {
      const { r } = await db.one('select public.sync_letters($1) as r', [cursor]);
      letters.push(...r.letters);
      removed.push(...r.removed);
      ({ cursor, has_more: more } = r);
    }
    const { account } = await db.one('select public.sync_account() as account');
    return { letters, removed, cursor, account, hash: sha256(JSON.stringify([letters, removed, cursor, account])) };
  }).catch((e) => {
    if (e.code !== 'P0001') throw e;
    return { refused: e.message, hash: e.message }; // suspended, locked or without a profile: has to stay that way
  });
}

/** One live session for each person. */
export const sessions = (db) => db.rows(`select distinct on (user_id) user_id as sub, id as session_id from auth.sessions
  where not_after is null or not_after > now() order by user_id, id`);

/** Tells two databases apart without giving the hashing key away. */
const keyId = async (db) => (await db.one(`select encode(sha256('key id'::bytea || pepper), 'hex') as id from private.settings`))?.id ?? null;
/** Versions of the applied migrations, from the Supabase command line's list or the pilot server's. Null when there is neither. */
async function migrationsOf(db) {
  for (const [table, column] of [['supabase_migrations.schema_migrations', 'version'], ['pilot.migrations', `split_part(name, '_', 1)`]]) {
    if ((await db.one('select to_regclass($1) is not null as yes', [table])).yes) return (await db.rows(`select ${column} as v from ${table} order by 1`)).map((r) => r.v);
  }
  return null;
}
/** Who has an account, whose ended in the last weeks, and who moved to another address with a recovery code, and when. No addresses. */
const accounts = async (db) => ({
  users: (await db.rows('select id from auth.users order by id')).map((r) => r.id),
  deleted: (await db.rows('select id from private.deletions order by id')).map((r) => r.id),
  moved: !(await db.one(`select to_regclass('private.recovery_codes') is not null as yes`)).yes ? []
    : await db.rows('select user_id as id, moved_at as at from private.recovery_codes where moved_at is not null order by 1'),
});

/** What differs between a database and the manifest of a backup: rows in `data`, definitions and rights in `rules`. */
async function compare(db, manifest, newer) {
  const [tables, objects] = [await tableSums(db, newer && manifest.catalogue), await catalogue(db)];
  const [data, rules] = [[], []];
  for (const name of new Set([...Object.keys(manifest.tables), ...Object.keys(tables)])) {
    const [a, b] = [manifest.tables[name], tables[name]];
    if (!a && newer) continue; // the catalogue names it
    if (!a || !b) data.push(`table ${name}: ${a ? 'missing' : 'not in the backup'}`);
    else if (a.rows !== b.rows) data.push(`table ${name}: ${b.rows} rows instead of ${a.rows}`);
    else if (a.hash !== b.hash) data.push(`table ${name}: contents differ`);
  }
  for (const name of new Set([...Object.keys(manifest.catalogue), ...Object.keys(objects)])) {
    const [a, b] = [manifest.catalogue[name], objects[name]];
    if (a !== b) rules.push(`${name}: ${!b ? 'missing' : !a ? 'not in the backup' : 'differs'}`);
  }
  return { data, rules, tables };
}
export async function differences(db, manifest) {
  const { data, rules } = await compare(db, manifest);
  return [...data, ...rules];
}

/**
 * What a server's newer migrations did that loading this backup undoes, as far as it can be seen. `rows`: tables from before the backup that hold
 * other rows than it. `columns`: added to tables that the backup fills. `links`: tables they made and filled that refer to one the backup replaces.
 */
async function atRisk(db, manifest, tables) {
  const old = Object.keys(manifest.tables).filter((name) => name.startsWith('private.'));
  return {
    // The hashing key makes the settings of every server different.
    rows: old.filter((name) => name !== 'private.settings' && tables[name]?.rows && tables[name].hash !== manifest.tables[name].hash),
    columns: (await db.rows(`select format('private.%I', relname) as "table", relname || '.' || attname as "column" from pg_attribute join pg_class c on c.oid = attrelid
      where relnamespace = 'private'::regnamespace and relkind = 'r' and attnum > 0 and not attisdropped and attgenerated = '' order by 1, attnum`))
      .filter((c) => manifest.tables[c.table]?.rows && !(`column private.${c.column}` in manifest.catalogue)).map((c) => `private.${c.column}`),
    links: (await db.rows(`select distinct conrelid::regclass::text as "from", confrelid::regclass::text as "to" from pg_constraint where contype = 'f' order by 1, 2`))
      .filter((l) => !(l.from in manifest.tables) && tables[l.from]?.rows && l.to in manifest.tables),
  };
}

/** Hashes of the rows in the backup's tables, without the hashing key and without columns that the backup does not know. */
async function rowHashes(db, manifest, names) {
  const found = {};
  for (const name of names) {
    const start = `column ${name}.`;
    const known = Object.keys(manifest.catalogue).filter((k) => k.startsWith(start)).map((k) => k.slice(start.length)).filter((k) => k !== 'pepper');
    found[name] = (await db.rows(`select encode(sha256(convert_to((select jsonb_object_agg(key, value) from jsonb_each(to_jsonb(t))
      where key = any (${literal(known)}::text[]))::text, 'UTF8')), 'hex') as h from ${name} t`)).map((r) => r.h);
  }
  return found;
}

/** Null when the server's migrations are the backup's, or nobody knows. Otherwise what to do, for someone who has just lost a server. */
export function otherRules(manifest, have, changes = [], { rows = [], columns = [], links = [], dropped = [] } = {}) {
  if (!manifest.migrations || !have) return null;
  const [missing, newer] = [manifest.migrations.filter((v) => !have.includes(v)), have.filter((v) => !manifest.migrations.includes(v))];
  if (missing.length) {
    return `Nothing was loaded; the backup is fine. This server is too old for it: it lacks these files from supabase/migrations:
  ${missing.join('\n  ')}
Start the empty server with the version of this project that the backup was made with (${manifest.made_at}), or a later one. Then repeat this command.`;
  }
  if (!newer.length) return null;
  const names = changes.map((c) => c.split(':')[0]);
  const second = dropped.length
    ? `2. --accept-newer cannot be used here: these files removed ${dropped.join(', ')}, and the backup still has data for that.`
    : links.length
    ? `2. --accept-newer cannot be used here: these files filled ${links.map((l) => `${l.from}, which refers to ${l.to}`).join('; ')}, and the backup replaces that.`
    : `2. Only if you know that these files add no rows to existing tables, fill no columns and change no existing rows: repeat this command with --accept-newer.
   What they did to existing data is not done to the backup's.${rows.length ? `
   Rather not here: ${rows.join(', ')} already hold${rows.length > 1 ? '' : 's'} other rows than in the backup, and would lose them.` : ''}${columns.length ? `
   Look in the files whether they fill these new columns: ${columns.join(', ')}.` : ''}`;
  return `Nothing was loaded; the backup is fine. This server is newer than the backup. It also has these files from supabase/migrations:
  ${newer.join('\n  ')}
${links.length || dropped.length ? 'Take the first way' : 'Choose one'}:
1. The safe way. Move these files somewhere else, start an empty server without them, and repeat this command. Then put the files back and apply them
   as usual; the pilot does that by itself at the next start.
${second}
They changed: ${names.slice(0, 12).join(', ') || 'nothing that can be seen'}${names.length > 12 ? ` and ${names.length - 12} more` : ''}.`;
}

/** What to tell someone who used --accept-newer; empty when nothing was found. */
export function lostText({ rows, columns }) {
  if (!rows.length && !columns.length) return '';
  return `
WARNING: the newer files are not complete on this server any more.
${rows.length ? `- Rows they had added or changed are gone; the backup's took their place: ${rows.join(', ')}
` : ''}${columns.length ? `- New columns that hold only their default, or nothing, in the restored rows: ${columns.join(', ')}
` : ''}If the files put something there, let nobody in: erase this server and take the safe way (docs/RECOVERY.md, Restoring, step 4).
Otherwise run the SQL of \`after-restore\` before anyone uses it.`;
}

// Backup ---------------------------------------------------------------------------------------

const PLAIN = ['data.dump', 'manifest.json']; // from before they were encrypted
const FILES = [...PLAIN, ...SEALED];
const stamp = (time = Date.now()) => new Date(time).toISOString().replace(/[:.]/g, '-');

async function prepare(out) {
  if (existsSync(out)) return;
  await mkdir(out, { recursive: true, mode: 0o700 });
  // A new folder keeps itself out of Git, wherever it is.
  await writeFile(join(out, '.gitignore'), '*\n');
}

/**
 * Makes and checks an encrypted backup; returns its folder, or null when the server does not have our tables yet. Leaves nothing behind when it
 * fails. With `keep`, only that many of this server's backups stay, the new one included; with `days`, or the owner's shorter setting, none
 * that is older. Nothing is removed before the new one is checked, and when removing or the copy elsewhere fails the new one stays: `warn` is
 * called with a sentence for people. Success and failure are noted in .pilot. (`make` and `copy` are only for tests.)
 */
export async function backup({ container = CONTAINER, out = FOLDER, keep, days, warn = console.warn, make = makeBackup, copy } = {}) {
  if (days !== undefined && !(days > 0)) throw new Error('days has to be a number above 0');
  if (keep !== undefined && !(Number.isInteger(keep) && keep > 0)) throw new Error('keep has to be a whole number above 0');
  let settings = {};
  try { settings = load(container, 'settings'); } catch (e) { warn(`The settings for the backups cannot be used (${reason(e)}), so nothing is copied to another place.`); }
  if (settings.days > 0) days = Math.min(days ?? Infinity, settings.days);
  const name = stamp();
  // Until it is complete and checked it does not look like a backup.
  const [path, draft] = [join(resolve(out), name), join(resolve(out), `partial-${name}`)];
  let made; let key;
  try {
    await prepare(out);
    key = await ownKey(container, out, warn);
    made = await make(container, draft, key);
    if (!made) return null;
    await rename(draft, path);
  } catch (e) {
    await rm(draft, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
    record(container, { failure: { at: new Date().toISOString(), reason: reason(e) } }, warn);
    throw e;
  }
  record(container, { success: { at: new Date().toISOString(), backup: name }, failure: undefined }, warn);
  let ahead = {};
  try { ahead = load(container, 'record').ahead ?? {}; } catch { /* `record` has said so */ }
  const known = Object.keys(ahead).length;
  const rules = { keep, days, warn, ahead };
  if (keep || days) await removeOlder(path, made.key_id, rules);
  const plain = await plainOnes(out).catch(() => []);
  if (plain.length) warn(`${plain.length} older backup(s) are not encrypted. Encrypt them: node scripts/auto-backup.mjs encrypt   Or delete them: the same with --remove`);
  if (settings.offsite) {
    const target = placeOf(container, settings.offsite);
    try {
      const damaged = await copyAway({ container, out, folder: settings.offsite, names: await sealedOnes(out, made.key_id), copy });
      record(container, { copy: { at: new Date().toISOString(), backup: name }, copy_problem: undefined, damaged }, warn);
      if (damaged.length) warn(`${damaged.join(', ')} here is damaged and was not copied to the other place.`);
    } catch (e) {
      record(container, { copy_problem: { at: new Date().toISOString(), reason: reason(e) } }, warn);
      warn(`The backup is made, but not copied to the other place: ${reason(e)}`);
    }
    // Also without a new copy, or a full disk would stay full and deleted letters stay on it. But only beside one that was opened just now.
    if ((keep || days) && existsSync(target)) {
      const { good, bad } = await lastGood(target, made.key_id, key);
      if (bad.length) warn(`${bad.join(', ')} in the other place cannot be opened with this key: damaged, or made with an earlier key.`);
      if (good) await removeOlder(join(target, good), made.key_id, rules);
      else if (bad.length) {
        const problem = 'No copy there can be opened with this key, so nothing was removed. The next good copy puts that right.';
        record(container, { copy_problem: { at: new Date().toISOString(), reason: problem } }, warn);
        warn(problem);
      }
    }
  }
  if (keep || days) {
    if (Object.keys(ahead).length > known) warn('Some backups carry a date in the future: the clock was or is wrong. They go like others, counted from today. For a restore, do not take them for the newest.');
    record(container, { ahead }, warn);
  }
  return path;
}

/** The newest backup in a folder that passes the whole check with this key, and those before it in the search that did not. */
async function lastGood(out, server, key) {
  const names = (await sealedOnes(out, server).catch(() => [])).reverse();
  const bad = [];
  // A date in the future says nothing about which is the newest.
  for (const name of [...names.filter((n) => madeAt(n) <= Date.now()), ...names.filter((n) => madeAt(n) > Date.now())]) {
    if ((await checkBackup(join(out, name), null, key).catch(() => ['unreadable'])).length === 0) return { good: name, bad };
    bad.push(name);
  }
  return { good: null, bad };
}

/** This server's key; made at the first backup. When it is gone, that has to be noticed, not covered by a new one. */
async function ownKey(container, out, warn) {
  const home = homeOf(container);
  const key = readKey(join(home, KEY_FILE));
  if (key) return key;
  if ((await backupsIn(out)).some((name) => isSealed(join(out, name)))) {
    throw new Error(`The key for the backups is gone, but there are backups that need it. Nothing was changed.
Put your copy back: node scripts/auto-backup.mjs key restore <file>
Only if there is no copy: node scripts/auto-backup.mjs key new   The older backups can then never be opened again.`);
  }
  const made = writeKey(home, newKey());
  warn(KEY_ADVICE);
  return made;
}

/** The backups in a folder, oldest first; without half-made ones. */
const backupsIn = async (out) => (await readdir(out).catch((e) => { if (e.code === 'ENOENT') return []; throw e; })).filter((n) => NAME.test(n)).sort();
const plainOnes = async (out) => (await backupsIn(out)).filter((n) => PLAIN.every((f) => existsSync(join(out, n, f))));
export async function sealedOnes(out, server) {
  const found = [];
  for (const name of await backupsIn(out)) {
    const about = await readFile(join(out, name, 'about.json'), 'utf8').then(JSON.parse).catch(() => null);
    if (about && (!server || about.server === server) && existsSync(join(out, name, 'manifest.enc'))) found.push(name);
  }
  return found;
}

/** Fills the new folder and returns its manifest, or null when there is nothing to save. */
async function makeBackup(container, path, key) {
  let db;
  try {
    await needRunning(container);
    db = await connect(container);
    if (!(await db.one(`select to_regclass('private.settings') is not null as yes`)).yes) return null;
    // The dump and the manifest read the same instant, while people go on writing.
    await db.run('begin isolation level repeatable read');
    const { snapshot } = await db.one('select pg_export_snapshot() as snapshot');
    const manifest = {
      made_at: new Date().toISOString(),
      server: (await db.one(`select current_setting('server_version') as v`)).v,
      migrations: await migrationsOf(db),
      images: await imagesOf(container),
      auth_version: (await db.one('select max(version) as v from auth.schema_migrations')).v,
      key_id: await keyId(db),
      ...await accounts(db),
      tables: await tableSums(db),
      catalogue: await catalogue(db),
      phones: {},
    };
    for (const s of await sessions(db)) manifest.phones[s.sub] = (await phoneOf(db, s)).hash;

    await writeBackup(path, key, manifest, (to) => docker(['exec', container, 'pg_dump', '-U', 'postgres', '-d', 'postgres', '--format=custom', `--snapshot=${snapshot}`,
      ...['private', 'app', 'public', 'auth'].map((s) => `--schema=${s}`), '--exclude-table-data=auth.schema_migrations'], { to }));
    const problems = await checkBackup(path, container, key);
    if (problems.length) throw new Error(problems.join('\n'));
    return manifest;
  } finally {
    await db?.end();
  }
}

// The files ------------------------------------------------------------------------------------

/** What a file is, so that none can take another's place: all of about.json, with its random number, and the file's name. */
const label = (about, file) => `${file}\n${about}`;

/**
 * Writes a new folder: about.json, readable by anyone, says when, which server and which key; everything else is encrypted on its way to the
 * disk. `dump` gets a stream to write to. Adds size and hash of the data to the manifest, which comes last.
 */
export async function writeBackup(path, key, manifest, dump) {
  await mkdir(path, { mode: 0o700 });
  const about = JSON.stringify({ format: 1, made_at: manifest.made_at, server: manifest.key_id, key: keyName(key), id: randomBytes(16).toString('hex') });
  const store = (file) => createWriteStream(join(path, file), { flags: 'wx', mode: 0o600, flush: true });
  await pipeline(Readable.from([Buffer.from(about)]), store('about.json'));
  const hash = createHash('sha256');
  manifest.bytes = 0;
  const count = new Transform({ transform(chunk, _, done) { hash.update(chunk); manifest.bytes += chunk.length; done(null, chunk); } });
  const [stored, dumped] = await Promise.allSettled([
    pipeline(count, encrypt(key, label(about, 'data.enc')), store('data.enc')),
    dump(count).catch((e) => { count.destroy(e); throw e; }),
  ]);
  // A full disk also stops the dump; the disk is what people need to know.
  const failed = [stored, dumped].filter((r) => r.status === 'rejected').map((r) => r.reason);
  if (failed.length) throw failed.find((e) => e.syscall) ?? failed.at(-1);
  manifest.sha256 = hash.digest('hex');
  await pipeline(Readable.from([Buffer.from(JSON.stringify(manifest))]), encrypt(key, label(about, 'manifest.enc')), store('manifest.enc'));
}

const isSealed = (path) => existsSync(join(path, 'about.json'));
/** The decrypted content of one file, as a stream that never touches the disk. `key`: a key, the file it is in, or nothing to look for it. */
async function open(path, file, key) {
  const about = await readFile(join(path, 'about.json'), 'utf8');
  let name;
  try { ({ key: name } = JSON.parse(about)); } catch { throw new Damaged(); }
  if (!Buffer.isBuffer(key)) key = findKey(name, key);
  else if (keyName(key) !== name) throw new Error('This is the wrong key: the backup was made with another one.');
  const plain = decrypt(key, label(about, file));
  // Whoever reads `plain` gets the error too.
  pipeline(createReadStream(join(path, file)), plain).catch(() => undefined);
  return plain;
}
export const openData = async (path, key) => (isSealed(path) ? open(path, 'data.enc', key) : createReadStream(join(path, 'data.dump')));

/** Encrypts the older plain backups of a folder, or only removes them. A plain one goes when an encrypted one was checked, not before. */
export async function encryptOld({ container, out, remove = false, warn = console.warn }) {
  const names = await plainOnes(out);
  if (!names.length) return [];
  const key = await ownKey(container, out, warn);
  const done = [];
  for (const name of names) {
    const old = join(out, name);
    const manifest = await readManifest(old);
    if (remove) {
      let good = false;
      for (const other of (await sealedOnes(out, manifest.key_id)).reverse()) {
        good = (await checkBackup(join(out, other), null, key).catch(() => ['no'])).length === 0;
        if (good) break;
      }
      if (!good) throw new Error(`${done.length ? 'Nothing more' : 'Nothing'} was removed: there is no good encrypted backup of the same server yet. Make one first, or encrypt these.`);
    } else {
      const problem = await wrongData(old, manifest);
      if (problem) { warn(`${name} is damaged and stays as it is: ${problem}.`); continue; }
      let time = madeAt(name) + 1;
      while (existsSync(join(out, stamp(time)))) time += 1;
      const draft = join(out, `partial-${stamp(time)}`);
      try {
        await writeBackup(draft, key, manifest, (to) => pipeline(createReadStream(join(old, 'data.dump')), to));
        const problems = await checkBackup(draft, null, key);
        if (problems.length) throw new Error(problems.join('\n'));
        await rename(draft, join(out, stamp(time)));
      } catch (e) {
        await rm(draft, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
        throw e;
      }
    }
    await discard(out, name);
    done.push(name);
  }
  return done;
}

const NAME = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/;
const madeAt = (name) => Date.parse(name.replace(/T(\d\d)-(\d\d)-(\d\d)-/, 'T$1:$2:$3.'));

/**
 * Removes older backups of the same server, and half-made ones: `partial-…` after a day, and those from before they were called that: our
 * name, the data, no readable manifest, older than `days`. Anything else stays, and so does anything added to a folder. Never fails: what
 * cannot be removed is reported to `warn`, and the next backup tries again.
 * A date in the future says nothing about the age, so that counts from the day it was first seen, noted in `ahead` by name.
 */
async function removeOlder(made, id, { keep = Infinity, days = Infinity, warn, ahead }) {
  const out = dirname(made);
  const attempt = (name, work) => work().catch((e) => warn(`Could not remove the old backup ${name} (${e.code ?? e.message}). Is it open in another program? The next backup tries again.`));
  await attempt(out, async () => {
    const names = (await readdir(out)).sort();
    const now = Date.now();
    const age = (name, time) => {
      if (time <= now) { delete ahead[name]; return now - time; }
      if (!(ahead[name] <= now)) ahead[name] = now;
      return now - ahead[name];
    };
    const tooOld = (name, time) => age(name, time) > days * 86_400_000;
    const own = []; const old = [];
    for (const name of names.filter((n) => NAME.test(n) && n !== basename(made))) {
      // What is not encrypted is enough to tell whose it is, also when the key has changed since.
      const [file, last] = isSealed(join(out, name)) ? ['about.json', 'manifest.enc'] : ['manifest.json', 'manifest.json'];
      const manifest = await readFile(join(out, name, file), 'utf8').then(JSON.parse).then((m) => (existsSync(join(out, name, last)) ? m : 'none'))
        .catch((e) => (e.code === 'ENOENT' || e instanceof SyntaxError ? 'none' : null));
      if (manifest === 'none') {
        const files = await readdir(join(out, name)).catch(() => []);
        if (tooOld(name, madeAt(name)) && files.some((f) => f.startsWith('data.')) && files.every((f) => FILES.includes(f))) old.push(name);
      } else if (manifest?.made_at && ((manifest.format && manifest.server === id) || (manifest.sha256 && manifest.tables && manifest.key_id === id))) own.push({ name, time: Date.parse(manifest.made_at) });
    }
    old.push(...own.filter(({ name, time }, i) => tooOld(name, time) || own.length - i >= keep).map(({ name }) => name));
    // Under its new name a folder no longer looks like a backup, however far the rest gets.
    for (const name of old) await attempt(name, () => discard(out, name));
    for (const name of names.filter((n) => /^(deleted|partial)-/.test(n) && NAME.test(n.slice(8)))) {
      // One that is younger may still be in the making.
      if (name.startsWith('deleted') || age(name, madeAt(name.slice(8))) > 86_400_000) await attempt(name, () => empty(join(out, name)));
    }
  });
}
async function discard(out, name) {
  await rename(join(out, name), join(out, `deleted-${name}`));
  await empty(join(out, `deleted-${name}`));
}
/** Removes our files, and the folder unless something was added to it. */
async function empty(path) {
  for (const file of FILES) await rm(join(path, file), { force: true });
  await rmdir(path).catch((e) => { if (e.code !== 'ENOTEMPTY') throw e; });
}

/** What is wrong with the data, compared with the manifest, or null. Reads and decrypts all of it. */
async function wrongData(path, manifest, key) {
  const hash = createHash('sha256');
  let bytes = 0;
  try {
    await pipeline(await openData(path, key), new Writable({ write(chunk, _, done) { hash.update(chunk); bytes += chunk.length; done(); } }));
  } catch (e) {
    if (e instanceof Damaged) return e.message;
    throw e;
  }
  return bytes === manifest.bytes && hash.digest('hex') === manifest.sha256 ? null : 'data.dump is not the file that was written';
}

/** `key`: as for `open`. Backups from before the encryption need none. */
export async function readManifest(path, key) {
  if (!isSealed(path)) return JSON.parse(await readFile(join(path, 'manifest.json'), 'utf8'));
  const parts = [];
  for await (const part of await open(path, 'manifest.enc', key)) parts.push(part);
  return JSON.parse(Buffer.concat(parts));
}

/**
 * Problems with a backup folder; none when it is complete and undamaged. An encrypted one proves that by itself: it is what was written, and
 * the database's own tool read that then. With `container`, and always for a plain one, that tool reads it again; without a container in one
 * just for this, because the server it came from may be gone.
 */
export async function checkBackup(path, container, key) {
  let manifest;
  try { manifest = await readManifest(path, key); } catch (e) {
    if (e instanceof Damaged) return [e.message];
    throw e;
  }
  const wrong = await wrongData(path, manifest, key);
  if (wrong) return [wrong];
  const problems = [];
  if (!container && isSealed(path)) return problems;
  let tool = ['exec', '-i', container, 'pg_restore'];
  if (!container) {
    const { db: image } = await imagesFor(manifest);
    await needDocker([image]);
    tool = ['run', '--rm', '--interactive', '--network', 'none', '--entrypoint', 'pg_restore', image];
  }
  const contents = await docker([...tool, '--list'], { input: await openData(path, key) }).catch(() => null);
  if (contents === null) return ['data.dump cannot be read by the database tools'];
  const data = new Set([...contents.matchAll(/ TABLE DATA (\S+) (\S+) /g)].map((m) => `${m[1]}.${m[2]}`));
  for (const table of Object.keys(manifest.tables)) if (!data.has(table)) problems.push(`no data for ${table}`);
  if (manifest.tables['private.settings']?.rows !== 1 || !manifest.key_id) problems.push('the hashing key is missing');
  return problems;
}

// Restore --------------------------------------------------------------------------------------

/**
 * Loads the data into a server that has our migrations and no accounts, in one transaction: all of it or nothing.
 * What the migrations put there (settings with a new hashing key, limits) is replaced by the backup's.
 * A server with migrations from after the backup is refused, unless `newer`; tables that they made and filled then stay as they are, and
 * what else they did and is gone is returned: `rows` (table and how many) and `columns`. New columns of private.settings, such as who may
 * register, keep what this server has: their defaults may be the open ones.
 */
export async function restore({ container, path, newer = false, key }) {
  if (!container) throw new Error('Name the container to restore into.');
  await needRunning(container);
  const problems = await checkBackup(path, container, key);
  if (problems.length) throw new Error(problems.join('\n'));
  const db = await connect(container);
  let tables; let risk; let own; let manifest; let switches = '';
  try {
    const ready = await db.one(`select to_regclass('private.profiles') is not null as private, to_regclass('auth.users') is not null as auth`);
    if (!ready.private || !ready.auth) throw new Error('Start the auth service and apply the migrations first.');
    if ((await db.one('select exists (select 1 from private.profiles) or exists (select 1 from auth.users) as yes')).yes) {
      throw new Error('Refused: this server already has accounts.');
    }
    manifest = await readManifest(path, key);
    const have = await migrationsOf(db);
    const now = await compare(db, manifest, true);
    risk = await atRisk(db, manifest, now.tables);
    // Loading would stop at the first table or column that is no longer there.
    risk.dropped = now.rules.filter((r) => /^column private\..*: missing$/.test(r)).map((r) => r.slice('column '.length, -': missing'.length));
    switches = risk.columns.filter((c) => c.startsWith('private.settings.')).map((c) => `"${c.split('.')[2]}"`).join(', ');
    risk.columns = risk.columns.filter((c) => !c.startsWith('private.settings.'));
    const advice = otherRules(manifest, have, now.rules, risk);
    if (advice && (!newer || risk.links.length || risk.dropped.length || !manifest.migrations.every((v) => have.includes(v)))) throw new Error(advice);
    tables = (await db.rows(`select format('private.%I', tablename) as name from pg_tables where schemaname = 'private'`)).map((t) => t.name);
    if (advice) {
      const kept = [];
      for (const name of tables) if (!(name in manifest.tables) && (await db.one(`select exists (select 1 from ${name}) as yes`)).yes) kept.push(name);
      tables = tables.filter((name) => !kept.includes(name));
      own = await rowHashes(db, manifest, tables.filter((name) => name in manifest.tables && now.tables[name].rows));
    }
  } finally { await db.end(); }

  // Checked once more inside, with sign-ups shut out. Triggers stay silent, or they would write tombstones and logs of their own.
  const before = `begin; set local session_replication_role = replica;
lock table auth.users, private.profiles in share row exclusive mode;
do $$ begin if exists (select 1 from auth.users) or exists (select 1 from private.profiles) then raise exception 'has accounts'; end if; end $$;
${switches && `create temp table kept on commit drop as select ${switches} from private.settings;`}
truncate ${tables.join(', ')};
delete from auth.audit_log_entries;
`;
  const after = `${switches && `update private.settings set (${switches}) = (select ${switches} from pg_temp.kept);`}
commit;
`;
  await docker(['exec', '-i', '-e', 'BEFORE', '-e', 'AFTER', container, 'sh', '-c',
    `{ printf '%s' "$BEFORE"; pg_restore --data-only --schema=private --schema=auth --file=- && printf '%s' "$AFTER"; } |
      psql -U postgres -d postgres -Xq -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -o /dev/null`],
  { input: await openData(path, key), env: { BEFORE: before, AFTER: after }, quiet: false });

  if (!own) return { rows: [], columns: [] };
  const copy = await connect(container);
  try {
    const loaded = await rowHashes(copy, manifest, Object.keys(own));
    const gone = Object.entries(own).map(([name, hashes]) => [name, hashes.filter((h) => !loaded[name].includes(h)).length]).filter(([, n]) => n);
    return { rows: gone.map(([name, n]) => `${name} (${n})`), columns: risk.columns };
  } finally { await copy.end(); }
}

/** Compares a restored server with the backup and says so. Fails when any data differs, or, unless the server is newer, anything at all. */
export async function confirmRestored({ container, path, newer = false, key }) {
  const manifest = await readManifest(path, key);
  const db = await connect(container);
  try {
    const expected = newer && otherRules(manifest, await migrationsOf(db)) !== null;
    const { data, rules } = await compare(db, manifest, expected);
    const wrong = expected ? data : [...data, ...rules];
    if (wrong.length) throw new Error(`Loaded, but not the same as the backup:\n${wrong.join('\n')}`);
    return expected ? `Restored. All data of the backup is here and the same. The newer migrations changed this, as they should:\n  ${rules.join('\n  ')}\n` : 'Restored, and the same as the backup. ';
  } finally { await db.end(); }
}

/**
 * Who was in the backup and deleted their account before the id list was made. `lost`: whose account is missing without having been
 * deleted, so the restore brings it back rightly. `moved`: who has moved to another address with a recovery code since; the backup has the old one.
 */
export function leftSince(manifest, ids) {
  if (!ids.key_id || ids.key_id !== manifest.key_id) throw new Error('The id list belongs to another database.');
  if (!(ids.made_at > manifest.made_at)) throw new Error('The id list is older than the backup, so it cannot tell who left since.');
  if (!Array.isArray(ids.deleted) || !Array.isArray(ids.users)) throw new Error('This is no id list.');
  if (Date.parse(ids.made_at) - Date.parse(manifest.made_at) > NOTED_DAYS * 86_400_000) {
    throw new Error(`The backup is more than ${NOTED_DAYS} days older than the id list. The server does not remember deletions that long.`);
  }
  const [deleted, still] = [new Set(ids.deleted), new Set(ids.users)];
  const before = new Map((manifest.moved ?? []).map((m) => [m.id, m.at]));
  const moved = new Set((ids.moved ?? []).filter((m) => before.get(m.id) !== m.at).map((m) => m.id));
  return { left: manifest.users.filter((id) => deleted.has(id)), lost: manifest.users.filter((id) => !deleted.has(id) && !still.has(id)),
    moved: manifest.users.filter((id) => moved.has(id) && !deleted.has(id)) };
}

/** Only for a database that was just restored. */
export function afterRestoreSql(manifest, { left = [], moved = [] } = {}) {
  const at = new Date(manifest.made_at).toISOString();
  if (![...left, ...moved].every((id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))) throw new Error('Not an account id');
  return `begin;
-- People who left after the backup (${left.length}). The app's own function: what they wrote goes from both mailboxes.
${left.map((id) => `select private.delete_account('${id}');`).join('\n')}
-- People who moved to another address with their recovery code after the backup (${moved.length}). Nobody may sign in with the old address,
-- whose mailbox they had lost. The code from the backup works again: with it they come back, to an address of their choice.
${moved.map((id) => `update auth.users set email = 'moved-${id}@the-note.invalid', email_change = '' where id = '${id}';
update auth.identities set identity_data = identity_data || '{"email": "moved-${id}@the-note.invalid"}' where user_id = '${id}';`).join('\n')}
-- A recovery code that was still waiting then waits its 7 days again, shown on every phone: its owner may have ended it since.
do $$ begin
  if to_regclass('private.recovery_codes') is not null then
    update private.recovery_codes set works_from = now() + interval '7 days' where works_from > '${at}';
  end if;
end $$;
-- Everybody signs in again. A sign-in ended since the backup, for example on a stolen phone, must not come back, and phones have
-- to download from the start. First note when each person was last here: the clean-up deletes child accounts unused for a year.
update auth.users u set last_sign_in_at = x.at from (
  select user_id, max(greatest(refreshed_at at time zone 'UTC', updated_at, created_at)) as at from auth.sessions group by user_id) x
where x.user_id = u.id and x.at > coalesce(u.last_sign_in_at, '-infinity');
delete from auth.sessions;
delete from auth.one_time_tokens;
delete from auth.flow_state;
commit;
-- What fell due since the backup.
select public.purge_expired();
`;
}

export async function saveIds({ container = CONTAINER, out = FOLDER } = {}) {
  await prepare(out);
  await needRunning(container);
  const db = await connect(container);
  try {
    const file = join(resolve(out), `ids-${stamp()}.json`);
    await writeFile(file, JSON.stringify({ made_at: new Date().toISOString(), key_id: await keyId(db), ...await accounts(db) }), { mode: 0o600 });
    return file;
  } finally { await db.end(); }
}

// Command line ---------------------------------------------------------------------------------

/** An id list, or the lists in a later backup. */
async function readIds(file, key) {
  return (await stat(file)).isDirectory() ? readManifest(file, key) : JSON.parse(await readFile(file, 'utf8'));
}

async function main() {
  const { values, positionals: [command, path, file] } = parseArgs({
    allowPositionals: true, options: { container: { type: 'string' }, out: { type: 'string' }, keep: { type: 'string' }, 'accept-newer': { type: 'boolean' },
      key: { type: 'string' }, run: { type: 'boolean' } } });
  const { container = CONTAINER, out = FOLDER, key } = values;
  if (command === 'create') {
    const made = await backup({ container, out, keep: values.keep === undefined ? undefined : Number(values.keep) });
    if (!made) throw new Error('This server does not have our tables.');
    const { bytes, tables, users } = await readManifest(made);
    console.log(`${made}\n${Object.keys(tables).length} tables, ${users.length} accounts, ${Math.round(bytes / 1024)} KB. Prove it: node scripts/restore-check.mjs "${made}"`);
    for (const name of await readdir(out)) {
      if (/^(ids-|deleted-)?\d{4}-\d\d-\d\dT/.test(name) && (await stat(join(out, name))).mtimeMs < Date.now() - KEEP_DAYS * 86_400_000) {
        console.warn(`Older than ${KEEP_DAYS} days, delete it: ${name}`);
      }
    }
  } else if (command === 'check' && path) {
    const problems = await checkBackup(resolve(path), values.container, key);
    if (problems.length) throw new Error(problems.join('\n'));
    console.log(`Complete and undamaged. It shows the server as it was on ${(await readManifest(resolve(path), key)).made_at}.`);
  } else if (command === 'ids') {
    console.log(await saveIds({ container, out }));
  } else if (command === 'after-restore' && path && (values.container || !values.run)) {
    const manifest = await readManifest(resolve(path), key);
    let found = { left: [], moved: [] };
    if (file) {
      const ids = await readIds(resolve(file), key);
      found = leftSince(manifest, ids);
      console.error(`Of ${manifest.users.length} accounts in the backup, ${found.left.length} had been deleted by ${ids.made_at} and will be deleted again.
${found.lost.length} were missing without a deletion; the restore brings those back. If accounts were deleted by mistake, take them out of the SQL.
${ids.moved ? `${found.moved.length} had moved to another address with a recovery code. The old address stays closed; they use the code again that they had at the time of the backup.` : 'The list is an old one: it does not say who moved to another address with a recovery code.'}`);
    } else {
      console.error(`No id list, so nobody is deleted again: whoever left after ${manifest.made_at} is back. The SQL only signs everybody out.
Whoever changed or recovered their address after that is back at the old one.`);
    }
    const invited = manifest.tables?.['private.invited_addresses']?.rows;
    if (invited) console.error(`${invited} unused invitation(s) are back, also any that was withdrawn after ${manifest.made_at}: withdraw it again.`);
    const sql = afterRestoreSql(manifest, found);
    if (values.run) {
      await needRunning(container);
      await docker(['exec', '-i', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-Xq', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate', '-o', '/dev/null'], { input: sql, quiet: false });
      console.log('Done. Everybody signs in again.');
    } else process.stdout.write(sql);
  } else if (command === 'restore' && path && values.container) {
    const target = { container, path: resolve(path), newer: values['accept-newer'], key };
    const lost = lostText(await restore(target));
    const text = await confirmRestored(target);
    if (lost) {
      console.error(text + lost);
      process.exitCode = 2;
    } else console.log(`${text}Now run \`after-restore\` before anyone uses it.`);
  } else {
    console.error(usage);
    process.exitCode = 2;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main().catch((e) => { console.error(`Failed: ${reason(e)}`); process.exitCode = 1; });
}
