#!/usr/bin/env node
// Builds docs/gallery/index.html from the pictures that .maestro/extra/gallery-*.yaml took: node scripts/gallery.mjs [folder]
// Every screen is expected twice, as light-<name>.png and dark-<name>.png. A missing one is an error, not a gap in the page.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'docs/gallery');
const WIDTH = 480;

const SECTIONS = [
  ['Starting', [
    ['welcome', 'Welcome'], ['age', 'Birth month'], ['too-young', 'Under 12'], ['email', 'Email'], ['code', 'Code from the email'],
    ['profile', 'Name and picture'], ['first-steps', 'First steps'],
  ]],
  ['A first letter, just for practice', [
    ['practice-sealed', 'It waits, sealed'], ['practice-open', 'Opened'], ['notes-empty', 'Notes before anyone is there'],
  ]],
  ['Finding each other', [
    ['add-person', 'Add someone'], ['invitation', 'An invitation'], ['invite-received', 'Opening an invitation'],
    ['request', 'A request to connect'], ['people', 'People'], ['person', 'One person'], ['just-for-you', 'What only you see'],
  ]],
  ['Leaving a note', [
    ['notes', 'Notes'], ['write', 'Writing'], ['envelope', 'Paper, envelope and seal'], ['confirm', 'Before it goes'],
    ['sent', 'Tucked away'], ['sent-list', 'Sent, without any receipt'], ['drafts', 'Drafts'],
  ]],
  ['Opening a note', [['letter-sealed', 'Sealed'], ['letter-open', 'Opened'], ['letter-menu', 'What you can do with it']]],
  ['A question and its answer', [
    ['questions', 'Questions'], ['question', 'A question'], ['answer', 'Answering'], ['answer-sent', 'The answer is on its way'],
    ['answer-sealed', 'An answer arrives'], ['answer-open', 'Question and answer together'],
  ]],
  ['Keeping', [
    ['archive-empty', 'The Archive, before anything is put away'], ['archive', 'Letters you put away'], ['archive-all', 'All correspondence'],
    ['archive-search', 'Search'], ['personalize', 'Personalize'],
  ]],
  ['Without a connection', [['offline', 'Sealed, not sent yet'], ['offline-list', 'It goes out by itself later']]],
  ['Parent and child', [
    ['permission', 'What a child sees first'], ['family', 'Family'], ['family-start', 'Before a parent gives permission'],
    ['child', 'What a parent can do'], ['child-export', 'A copy for the parent'], ['child-delete', 'Deleting a child’s account'],
  ]],
  ['Settings and safety', [
    ['settings', 'Settings'], ['account', 'Account'], ['change-email', 'Change the email address'], ['devices', 'Devices'],
    ['appearance', 'Appearance'], ['notifications', 'Notifications'], ['accessibility', 'Accessibility'], ['privacy', 'Privacy'],
    ['blocked', 'Blocked people'], ['report', 'Report'], ['reports', 'Reports'], ['export', 'Download your letters'],
    ['delete', 'Delete the account'], ['help', 'Help'],
  ]],
  ['If the mailbox is ever lost', [
    ['recovery', 'About the recovery code'], ['recovery-shown', 'Shown once'], ['recover', 'Using it'], ['recover-code', 'The new mailbox'],
  ]],
  ['Rarely seen', [
    ['practice-write', 'Writing for practice'], ['refused', 'A letter that can’t be sent'], ['refused-list', 'Its words are kept'],
    ['terms', 'New terms'], ['paused', 'A paused account'], ['permission-gone', 'A child without permission'],
  ]],
];

/** The newest copy of every picture below `folder`. */
function collect(folder) {
  const found = new Map();
  if (!existsSync(folder)) return found;
  for (const file of readdirSync(folder, { recursive: true })) {
    if (!/(^|[\\/])(light|dark)-[a-z-]+\.png$/.test(file)) continue;
    const path = join(folder, file);
    const time = statSync(path).mtimeMs;
    const name = basename(file, '.png');
    if (!(found.get(name)?.time > time)) found.set(name, { path, time });
  }
  return found;
}

const folder = resolve(process.argv[2] ?? join(homedir(), '.maestro/tests'));
const pictures = collect(folder);
const wanted = SECTIONS.flatMap(([, screens]) => screens.flatMap(([id]) => [`light-${id}`, `dark-${id}`]));
const missing = wanted.filter((name) => !pictures.has(name));
if (missing.length > 0) {
  console.error(`${missing.length} of ${wanted.length} pictures are missing in ${folder}:\n  ${missing.join('\n  ')}`);
  process.exit(1);
}

const jimp = createRequire(import.meta.url)('jimp-compact'); // comes with Expo
mkdirSync(out, { recursive: true });
for (const file of readdirSync(out)) if (/^(light|dark)-[a-z-]+\.jpg$/.test(file)) rmSync(join(out, file));
let bytes = 0;
for (const name of wanted) {
  const image = await jimp.read(pictures.get(name).path);
  const target = join(out, `${name}.jpg`);
  await image.resize(WIDTH, jimp.AUTO).quality(82).writeAsync(target);
  bytes += statSync(target).size;
}

const text = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, '-');
const picture = (theme, id, title) =>
  `<a href="${theme}-${id}.jpg"><img src="${theme}-${id}.jpg" alt="${text(title)}, ${theme}" width="${WIDTH}" loading="lazy"></a>`;
writeFileSync(join(out, 'index.html'), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Note, screen by screen</title>
<style>
  :root { color-scheme: light dark; --page: #faf5ec; --ink: #3b2f2a; --quiet: #75655c; --line: #e2d6c5 }
  @media (prefers-color-scheme: dark) { :root { --page: #1f1b1a; --ink: #f3eadf; --quiet: #b9a99c; --line: #423a36 } }
  * { box-sizing: border-box }
  body { margin: 0 auto; max-width: 1200px; padding: 32px 20px; background: var(--page); color: var(--ink); font: 17px/1.5 Georgia, serif }
  h1, h2 { font-weight: 500; line-height: 1.2 } h2 { margin: 56px 0 16px; border-top: 1px solid var(--line); padding-top: 24px }
  nav { display: flex; flex-wrap: wrap; gap: 4px 18px } nav a { color: inherit; padding: 6px 0 }
  .screens { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 28px }
  figure { margin: 0 } .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px }
  img { display: block; width: 100%; height: auto; border: 1px solid var(--line); border-radius: 14px }
  figcaption, p { color: var(--quiet) } figcaption { margin-top: 8px }
</style>
<h1>The Note, screen by screen</h1>
<p>Taken on a virtual Android phone, light and dark. The recovery code belongs to nobody. All people and letters are made up. Select a picture to see it larger. <a href="widget.html">The mailbox on the home screen</a></p>
<nav aria-label="Sections">${SECTIONS.map(([title]) => `<a href="#${slug(title)}">${text(title)}</a>`).join('')}</nav>
${SECTIONS.map(([title, screens]) => `<h2 id="${slug(title)}">${text(title)}</h2>
<div class="screens">
${screens.map(([id, name]) => `<figure><div class="pair">${picture('light', id, name)}${picture('dark', id, name)}</div><figcaption>${text(name)}</figcaption></figure>`).join('\n')}
</div>`).join('\n')}
</html>
`);
console.log(`docs/gallery/index.html: ${wanted.length / 2} screens, light and dark, ${(bytes / 1e6).toFixed(1)} MB`);
