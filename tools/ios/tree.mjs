// Turns what Maestro sees on the screen into lines a person can read: one per element that a screen reader could name, top to bottom.
//   node tools/ios/tree.mjs FILE      `maestro hierarchy`, or a screen-hierarchy file that Maestro keeps when a step fails
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Maestro prints notes before the tree. */
const read = (text) => JSON.parse(text.slice(text.indexOf('{')));

export function lines(text) {
  const found = [];
  const walk = (node) => {
    const a = node.attributes ?? {};
    const [name, value, hint] = [a.accessibilityText, a.value || a.text, a.hintText].map((s) => (s ?? '').trim());
    const box = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(a.bounds ?? '')?.slice(1).map(Number);
    const words = [
      name || value, name && value && value !== name ? `= ${value}` : '', hint && hint !== name ? `(grey: ${hint})` : '',
      a.enabled === 'false' || node.enabled === false ? '[off]' : '', a.selected === 'true' || node.selected === true ? '[selected]' : '',
      a.focused === 'true' || node.focused === true ? '[typing here]' : '', box ? `${box[2] - box[0]}x${box[3] - box[1]}` : '',
    ].filter(Boolean).join(' ');
    if (name || value) found.push(words.replace(/\s+/g, ' '));
    for (const child of node.children ?? []) walk(child);
  };
  const tree = read(text);
  walk(tree.root ?? tree.hierarchy ?? tree);
  return found;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(lines(readFileSync(process.argv[2], 'utf8')).join('\n'));
