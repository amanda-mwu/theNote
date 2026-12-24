// Looks into the app's folder in the simulator, as somebody with a copy of the phone's files could.
//   node tools/ios/storage.mjs FOLDER
// There must be exactly one letter database, it must not open as plain SQLite nor look like text, and no file may hold words of a letter,
// an answer, a draft or a token. No reply of the server and no cookie may be kept either, whatever is in it. First it proves on files of its own that it would notice.
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';

/** Words of every letter in .maestro/ios/journeys, the reminder of an address, and how a token begins. */
const SECRET = ['on the stove', 'top shelf', 'made you smile', 'raincoat', 'nobody answered', 'eyJhbGci'];
const ADDRESS = '@example.com';

const files = (folder) => readdirSync(folder, { withFileTypes: true, recursive: true })
  .filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
/** In the two ways iOS writes text. */
const holds = (data, words) => data.includes(Buffer.from(words, 'utf8')) || data.includes(Buffer.from(words, 'utf16le'));
/** Bits per byte: 8 is pure noise, a plain database or text stays below 7. */
function noise(data) {
  const counts = new Array(256).fill(0);
  for (const byte of data) counts[byte] += 1;
  return counts.reduce((sum, n) => (n ? sum - (n / data.length) * Math.log2(n / data.length) : sum), 0);
}

export function inspect(folder) {
  const problems = [];
  const notes = [];
  const all = files(folder);
  const databases = all.filter((file) => /^note-.*\.db$/.test(basename(file)));
  if (databases.length !== 1) problems.push(`${databases.length} letter databases instead of one`);
  for (const file of databases) {
    const data = readFileSync(file);
    const bits = noise(data);
    notes.push(`${relative(folder, file).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, '…')}: ${data.length} bytes, ${bits.toFixed(3)} bits per byte, begins ${data.subarray(0, 8).toString('hex')}`);
    // Until the file is closed, most of it can still lie in the side file.
    const side = all.includes(`${file}-wal`) ? readFileSync(`${file}-wal`) : Buffer.alloc(0);
    if (side.length > 0) notes.push(`its side file: ${side.length} bytes, ${noise(side).toFixed(3)} bits per byte`);
    if (data.length + side.length < 40_000) problems.push('the database is nearly empty, so this proves nothing');
    if (side.length > 0 && noise(side) < 7.8) problems.push('the side file is too regular to be encrypted');
    if (data.subarray(0, 15).toString('latin1') === 'SQLite format 3') problems.push('the database begins like a plain SQLite file');
    if (bits < 7.8) problems.push(`the database is too regular to be encrypted (${bits.toFixed(2)} bits per byte)`);
    const opened = spawnSync('sqlite3', ['-readonly', file, 'select count(*) from sqlite_master'], { encoding: 'utf8' });
    if (opened.error) problems.push('sqlite3 is not here, so opening the file was not tried');
    else if (opened.status === 0) problems.push('sqlite3 opens the database without a key');
    else notes.push(`sqlite3 says: ${opened.stderr.trim().split('\n')[0]}`);
  }
  for (const file of all) {
    const data = readFileSync(file);
    const name = relative(folder, file);
    if (basename(file) === 'Cache.db') {
      const kept = spawnSync('sqlite3', ['-readonly', file, 'select count(*) from cfurl_cache_response'], { encoding: 'utf8' });
      if (kept.status !== 0 || kept.stdout.trim() !== '0') problems.push(`replies of the server are kept in ${name}: ${(kept.stdout || kept.stderr || '').trim().split('\n')[0]}`);
    }
    if (name.includes('fsCachedData')) problems.push(`a reply of the server is kept as ${name}`);
    if (/cookies/i.test(basename(file)) && data.length > 0) problems.push(`cookies are kept in ${name}`);
    for (const words of SECRET) if (holds(data, words)) problems.push(`"${words}" is readable in ${name}`);
    if (holds(data, ADDRESS)) problems.push(`the email address is readable in ${name}`);
  }
  notes.push(...all.map((file) => `  ${relative(folder, file).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '…')}`));
  notes.push(`${all.length} files searched, ${Math.round(all.reduce((sum, file) => sum + statSync(file).size, 0) / 1024)} KB`);
  return { problems, notes };
}

/** A plain database, words in its side file and a token in a cache have to be found; otherwise the rest means nothing. */
function selfTest() {
  const folder = mkdtempSync(join(tmpdir(), 'storage-'));
  try {
    const sql = "create table letters (body text); insert into letters values ('Soup is on the stove for you'); create table filler as select randomblob(20000) x;";
    if (spawnSync('sqlite3', [join(folder, 'note-plain.db'), sql]).status !== 0) throw new Error('sqlite3 does not work here');
    writeFileSync(join(folder, 'note-plain.db-wal'), Buffer.from('A dog in a raincoat', 'utf16le'));
    writeFileSync(join(folder, 'tokens.txt'), 'token eyJhbGciOiJI for ada@example.com');
    const row = 'create table cfurl_cache_response (request_key text); insert into cfurl_cache_response values (1);';
    if (spawnSync('sqlite3', [join(folder, 'Cache.db'), row]).status !== 0) throw new Error('sqlite3 does not work here');
    writeFileSync(join(folder, 'Cookies.binarycookies'), 'cook');
    mkdirSync(join(folder, 'fsCachedData'));
    writeFileSync(join(folder, 'fsCachedData', 'A'), 'x');
    const found = inspect(folder).problems.join('\n');
    for (const expected of ['begins like a plain', 'opens the database', '"on the stove" is readable', '"raincoat" is readable in note-plain.db-wal', '"eyJhbGci"', 'email address', 'kept in Cache.db: 1', 'kept as fsCachedData', 'cookies are kept']) {
      if (!found.includes(expected)) throw new Error(`The check is blind: it did not notice "${expected}"`);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

selfTest();
const { problems, notes } = inspect(process.argv[2]);
console.log(notes.join('\n'));
if (problems.length > 0) {
  console.log(`NOT PROTECTED:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('The letters on this phone cannot be read without its key.');
