// Makes the short report of an iPhone or Android run: text and at most ten small pictures, all of made-up people. Anybody may read it.
//   node tools/ios/report.mjs RESULTS TARGET     RESULTS as a journeys.sh leaves them; TARGET gets report.txt and *.jpg
// Tokens, keys and codes are taken out of the text, and a screen that shows a code is not among the pictures. Needs `sips` (every Mac) or
// ImageMagick's `convert`.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { lines } from './tree.mjs';

const [results, target] = process.argv.slice(2);
const env = process.env;
mkdirSync(target, { recursive: true });
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const find = (folder, test) => (existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }) : [])
  .filter((entry) => entry.isFile() && test(entry.name)).map((entry) => join(entry.parentPath, entry.name)).sort();

/** Codes from an email, of an invitation or for a child, as typed, shown or read out. */
const CODES = /(?<![0-9A-Za-z.])\d{8}(?![0-9A-Za-z.])|\bCode:?( [0-9A-Z]){6,}|\b[0-9A-Z]{5}-[0-9A-Z]{5}\b|(?<=invite\/)[0-9A-Z]{10}|\b[0-9A-Z]{10}\b/g;
const own = read(env.NOTE_BACKEND ? join(env.NOTE_BACKEND, 'secrets') : '').split('\n').filter((line) => line.length > 15);
const clean = (text) => own.reduce((out, secret) => out.replaceAll(secret, '[removed]'), text)
  .replace(/\beyJ[\w-]+(\.[\w-]+){0,2}/g, '[token]').replace(/\b(sb_\w+?_|gh[a-z]_|github_pat_)[\w-]+/g, '[key]')
  .replace(/\b[0-9a-f]{40,}\b/gi, '[long number]').replace(CODES, '[code]').replace(/(input text "?)[0-9A-Z-]{5,}/gi, '$1[code]')
  .replace(/(postgres(?:ql)?:\/\/)\S+/g, '$1[removed]').replace(/\u001b\[[0-9;]*m/g, '');

const out = [];
const add = (title, text) => { if (text.trim()) out.push(`== ${title}`, text.trimEnd(), ''); };
add('Run', `commit ${env.GITHUB_SHA?.slice(0, 10) ?? 'local'}, run ${env.GITHUB_RUN_ID ?? '-'}, ${new Date().toISOString()}`);
const steps = read(join(results, 'steps.tsv'));
add('Steps (seconds)', steps || 'The run ended before the journeys began.');
add('Versions', read(join(results, 'versions.txt')));

const tests = find(results, (name) => name.endsWith('.xml')).flatMap((file) => [...read(file).matchAll(/<testcase ([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)]
  .map(([, about, , inside = '']) => {
    const of = (key) => new RegExp(`\\b${key}="([^"]*)"`).exec(about)?.[1] ?? '?';
    const problem = /<failure[^>]*>([\s\S]*?)<\/failure>/.exec(inside)?.[1];
    return `${problem ? 'FAILED' : 'passed'}  ${of('name')}  ${of('time')}${problem ? `\n        ${problem.trim()}` : ''}`;
  }));
add('Journeys', tests.join('\n'));
for (const file of find(join(results, 'logs'), (name) => /^crash-.*\.txt$/.test(name))) add(`The app crashed in ${basename(file, '.txt').slice('crash-'.length)}`, read(file));
// On a Mac only the name of the file with the crash, which holds the time. The Mac is new, so it is of this run.
if (env.APP && /\tFAILED\t/.test(steps)) {
  const app = `${basename(env.APP, '.app')}-`;
  add('Crash reports of the app on this Mac', find(join(env.HOME ?? '', 'Library/Logs/DiagnosticReports'), (name) => name.startsWith(app) && /^[\w-]+\.(ips|crash)$/.test(name)).slice(-5).map((file) => basename(file)).join('\n'));
}

// What Maestro kept of the step that failed: its message and the words on the screen.
const failures = find(results, (name) => name === 'commands.json').flatMap((file) => {
  const broken = JSON.parse(read(file)).filter((c) => c.metadata?.status === 'FAILED');
  return broken.slice(0, 2).map(({ metadata: { error, sequenceNumber, artifacts = [] } }) => {
    const seen = artifacts.find((a) => a.type === 'SCREEN_HIERARCHY');
    const words = seen ? lines(read(join(file, '..', seen.path))).slice(0, 40).join('\n    ') : '';
    return `${basename(join(file, '..'))}, step ${sequenceNumber + 1}: ${error?.message}\n    ${words}`;
  });
});
add('What was on the screen when it failed', failures.join('\n'));
for (const [name, result] of steps.split('\n').map((line) => line.split('\t'))) {
  if (result === 'FAILED' && !name.startsWith('storage')) add(`Last lines of ${name}`, read(join(results, 'logs', `${name}.log`)).trim().split('\n').slice(-25).join('\n'));
}
for (const file of find(join(results, 'logs'), (name) => name.startsWith('storage'))) add(basename(file, '.log'), read(file));
for (const file of find(results, (name) => name === 'build-errors.txt' || name === 'backend.txt')) add(basename(file, '.txt'), read(file).split('\n').slice(-25).join('\n'));
for (const file of find(join(results, 'screens'), (name) => name.endsWith('.txt'))) add(`Names on the screen "${basename(file, '.txt')}", in order`, read(file));

const text = clean(out.join('\n')).slice(0, 60_000);
for (const secret of own) if (text.includes(secret)) throw new Error('A secret is still in the report.');
writeFileSync(join(target, 'report.txt'), `${text}\n`);

// Of a failure first, then what the journeys photographed.
const hidden = /invitation|link|code|other-side/;
const showsCode = (file) => read(file.replace(/screenshots([\\/])/, 'screen-hierarchy$1').replace(/png$/, 'json')).search(CODES) >= 0;
const failed = find(results, (name) => /^step-.*\.png$/.test(name)).filter((file) => !showsCode(file)).slice(0, 5);
const shots = find(results, (name) => /^\d+-.*\.png$/.test(name) && !hidden.test(name));
const room = Math.min(10 - failed.length, shots.length);
// Spread over all journeys.
const pictures = [...failed, ...Array.from({ length: room }, (_, i) => shots[Math.floor((i * shots.length) / room)])];
pictures.forEach((file, i) => {
  const name = clean(basename(file, '.png')).replace(/\d{5,}/g, '').replace(/[^\w-]+/g, '').slice(0, 40);
  const to = join(target, `${String(i + 1).padStart(2, '0')}-${name}.jpg`);
  const { status } = process.platform === 'darwin'
    ? spawnSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '55', '-Z', '900', file, '--out', to])
    : spawnSync('convert', [file, '-strip', '-resize', '900x900', '-quality', '55', to]);
  if (status !== 0) console.log(`No picture of ${name}.`);
});
console.log(text);
