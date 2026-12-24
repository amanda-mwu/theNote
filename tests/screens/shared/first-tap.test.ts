import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Up to Android 10 a scroll area without this setting uses the first tap to put away the keyboard, even one that is
 * already gone, for as long as a text field has the focus. The button under the finger never hears of it.
 */
const SCROLLING = /<(?:Animated\.)?(?:ScrollView|FlatList|SectionList)[\s>]/g;
const src = join(__dirname, '..', '..', '..', 'src');
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx'));

/** The attributes of a tag. Not what stands in braces: a list can hold another one there, which says nothing about the list itself. */
function tagAt(text: string, start: number) {
  let depth = 0;
  let own = '';
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') depth--;
    else if (depth === 0) own += text[i];
    if (text[i] === '>' && depth === 0) break;
  }
  return own;
}

test('every scroll area leaves the first tap to the button under it', () => {
  const tags = files.flatMap((file) => {
    const text = readFileSync(join(src, file), 'utf8');
    return [...text.matchAll(SCROLLING)].map((m) => ({ file, tag: tagAt(text, m.index) }));
  });
  expect(tags.length).toBeGreaterThanOrEqual(9);
  expect(tags.filter(({ tag }) => !tag.includes('keyboardShouldPersistTaps="handled"'))).toEqual([]);
});

/** Signing out takes the page away at once, so every such button waits for the end of a double tap. */
test('every "Sign out" goes through the one that waits', () => {
  const own = join('features', 'start', 'signOut.ts');
  const all = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && f !== own);
  expect(all.filter((file) => readFileSync(join(src, file), 'utf8').includes('actions.signOut'))).toEqual([]);
  expect(readFileSync(join(src, own), 'utf8')).toContain('actions.signOut');
});
