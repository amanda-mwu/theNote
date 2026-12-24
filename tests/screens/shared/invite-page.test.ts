/** The page of the site that an invitation leads to: `site/invite.html` and its script, in a browser without a network. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readInviteCode } from '@/features/people/codes';

interface Page { window: Window & typeof globalThis }
const { JSDOM } = jest.requireActual<{ JSDOM: new (html: string, options: object) => Page }>('jsdom');
const file = (name: string) => readFileSync(join(__dirname, '../../../site', name), 'utf8');
const HTML = file('invite.html');
const CODE = 'G8RN9WPQWH';
const BAD = 'This link isn’t complete.';

interface Visit { computer?: boolean; script?: boolean; clipboard?: ((text: string) => Promise<void>) | undefined }

function open(hash: string, { computer = false, script = true, clipboard }: Visit = {}) {
  const { window } = new JSDOM(HTML, { url: `https://thenote.app/invite.html${hash}`, runScripts: 'outside-only' });
  window.matchMedia = (() => ({ matches: computer })) as never;
  if (clipboard) Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: clipboard } });
  if (script) window.eval(file('invite.js'));
  const { document } = window;
  const at = (id: string) => document.getElementById(id)!;
  /** What can be read, without what is hidden. */
  const words = () => {
    const main = document.querySelector('main')!.cloneNode(true) as HTMLElement;
    main.querySelectorAll('[hidden]').forEach((node) => node.remove());
    return main.textContent!.replace(/\s+/g, ' ');
  };
  return { window, document, at, words };
}
const tick = () => new Promise((done) => setTimeout(done, 20));

it.each([[`#${CODE}`], ['#g8rn9-wpqwh']])('shows the code of %s and leads to the app', (hash) => {
  const { at, words } = open(hash);
  expect(at('code').textContent).toBe('G8RN9-WPQWH');
  expect(at('open').hidden).toBe(false);
  expect(at('open').getAttribute('href')).toBe(`thenote://invite/${CODE}`);
  expect(words()).toContain('Nothing happened? In the app, open People');
  expect(words()).not.toContain(BAD);
  expect(words()).not.toContain('phone app');
});

it('on a computer says that the app is on the phone', () => {
  const { at, words } = open(`#${CODE}`, { computer: true });
  expect(at('open').hidden).toBe(true);
  expect(words()).toContain('G8RN9-WPQWH');
  expect(words()).toContain('Open this link on your phone, or type the code there.');
  expect(words()).not.toContain('Nothing happened?');
});

it.each([
  '', '#', '#G8RN9WPQW', '#G8RN9WPQWHH', '#G8RN9WPQW0', '#G8RN9%20PQWH', '#<img src=x onerror=alert(1)>', '#"><script>alert(1)</script>',
  '#javascript:alert(1)', `#${CODE}/../..`, `#${CODE}%0A`,
])('says that the link with "%s" is not complete, and shows nothing of it', (hash) => {
  const { document, at, words } = open(hash);
  expect(words()).toContain(BAD);
  expect(at('card').hidden).toBe(true);
  expect(at('open').hidden).toBe(true);
  expect(at('open').hasAttribute('href')).toBe(false);
  expect(at('code').textContent).toBe('');
  expect(document.querySelectorAll('img, script:not([src])')).toHaveLength(0);
});

it('says the same without a script', () => {
  const { words } = open(`#${CODE}`, { script: false });
  expect(words()).toContain(BAD);
  expect(words()).not.toMatch(/Your code|Open in The Note|Nothing happened/);
});

it('follows another link opened in the same tab', async () => {
  const { window, at, words } = open(`#${CODE}`);
  window.location.hash = '#ABCDE23456';
  await tick();
  expect(at('open').getAttribute('href')).toBe('thenote://invite/ABCDE23456');
  window.location.hash = '#nothing';
  await tick();
  expect(words()).toContain(BAD);
  expect(at('open').hasAttribute('href')).toBe(false);
});

it('copies the code, or says how to do it by hand', async () => {
  const copied: string[] = [];
  const good = open(`#${CODE}`, { clipboard: async (text) => void copied.push(text) });
  good.at('copy').click();
  await tick();
  expect(copied).toEqual(['G8RN9-WPQWH']);
  expect(good.at('copy').textContent).toBe('Copied.');
  for (const clipboard of [undefined, () => Promise.reject(new Error('no'))]) {
    const { at } = open(`#${CODE}`, { clipboard });
    at('copy').click();
    await tick();
    expect(at('copy').textContent).toBe('Copy code');
    expect(at('said').textContent).toBe('Press and hold the code to copy it.');
  }
});

it('takes exactly the codes that the app takes', () => {
  for (const sign of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const code = CODE.slice(1) + sign;
    expect(`${sign} ${!open(`#${code}`).at('card').hidden}`).toBe(`${sign} ${readInviteCode(code) !== null}`);
  }
});

it('loads nothing from elsewhere, sends nothing and keeps the code out of the preview', () => {
  const { document } = open(`#${CODE}`);
  const loaded = [...document.querySelectorAll('[src], link[href]')].map((n) => n.getAttribute('src') ?? n.getAttribute('href'));
  expect(loaded).toEqual(['style.css', 'invite.js']);
  expect(document.querySelector('meta[http-equiv="Content-Security-Policy"]')!.getAttribute('content')).toBe(
    "default-src 'none'; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'",
  );
  expect(document.querySelector('meta[name=robots]')!.getAttribute('content')).toBe('noindex');
  expect(document.querySelector('meta[name=referrer]')!.getAttribute('content')).toBe('no-referrer');
  expect(HTML).not.toMatch(/ style=| on[a-z]+=/); // the policy would refuse them
  expect(document.title).toBe('An invitation to The Note');
  expect(document.head.innerHTML).not.toContain(CODE);
  expect(file('invite.js')).not.toMatch(/fetch|XMLHttp|sendBeacon|innerHTML|document\.write|Storage|cookie|import/);
});
