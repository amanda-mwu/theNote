import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Up to Android 10 a scroll area without this setting uses the first tap to put away the keyboard, even one that is
 * already gone, for as long as a text field has the focus. The button under the finger never hears of it.
 */
const SCROLLING = /<(?:Animated\.)?(?:ScrollView|FlatList|SectionList)\s/g;
const src = join(__dirname, '..', '..', '..', 'src');
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx'));

/** The opening tag: up to the first `>` outside braces. */
function tagAt(text: string, start: number) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') depth--;
    else if (text[i] === '>' && depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
}

test('every scroll area leaves the first tap to the button under it', () => {
  const tags = files.flatMap((file) => {
    const text = readFileSync(join(src, file), 'utf8');
    return [...text.matchAll(SCROLLING)].map((m) => ({ file, tag: tagAt(text, m.index) }));
  });
  expect(tags.length).toBeGreaterThanOrEqual(9);
  expect(tags.filter(({ tag }) => !tag.includes('keyboardShouldPersistTaps="handled"'))).toEqual([]);
});
