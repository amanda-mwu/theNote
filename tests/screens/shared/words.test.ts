/** Words people must not meet any more, neither on a screen nor in what a screen reader says. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = join(__dirname, '..', '..', '..', 'src');
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
/** Comments may tell what a thing used to be. */
const code = (file: string) => readFileSync(join(src, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');

const GONE: [string, RegExp][] = [
  ['the first tab is called Notes', /\bHome\b(?! [Ss]creen)/],
  ['nothing is collected', /stamp ?book|giving[ _]days?|\bcollect(?:ion|ed|ible)?\b[^\n]*stamp/i],
  ['nothing is earned', /\bunlock(?:s|ed)?\b[^\n]*stamp|stamp[^\n]*\bunlock|new[ _]?stamp(?!s)|stamp_locked/i],
  ['nobody picks a stamp', /StampPicker|(?:pick|choose|change)[^\n.]{0,40} stamp/i],
];

it.each(GONE)('%s', (_, words) => {
  // The step that cleans an old database has to name what it removes.
  const found = files.filter((f) => f !== join('data', 'migrations.ts')).flatMap((file) =>
    code(file).split('\n').filter((line) => words.test(line)).map((line) => `${file}: ${line.trim()}`));
  expect(found).toEqual([]);
});

it.each(GONE.slice(1))('on the web pages, too: %s', (_, words) => {
  const site = join(src, '..', 'site');
  const pages = readdirSync(site).filter((f) => f.endsWith('.html'));
  expect(pages.length).toBeGreaterThan(5);
  const found = pages.flatMap((file) => readFileSync(join(site, file), 'utf8').split('\n').filter((line) => words.test(line)).map((line) => `${file}: ${line.trim()}`));
  expect(found).toEqual([]);
});

it('finds them where they are', () => {
  const samples = [`label="Home"`, `title="Stamp book"`, `error: 'stamp_locked'`, `Pick the paper, the envelope, the stamp and the seal.`];
  expect(samples.map((line, i) => GONE[i]![1].test(line))).toEqual([true, true, true, true]);
  expect(files.length).toBeGreaterThan(100);
});
