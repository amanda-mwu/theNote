/**
 * Search text normalisation. Letters and queries go through the same `fold`, so matching is a plain
 * substring test that ignores case, accents, width and how characters were composed.
 *
 * Text is folded one written character at a time (letter plus marks, a Hangul syllable, an emoji
 * sequence), which keeps a map back to the original for highlighting and never cuts one in half.
 */
const CHARACTER =
  /\p{RI}\p{RI}|\p{Extended_Pictographic}(?:[\uFE0E\uFE0F\u20E3]|\p{EMod}|\u200D\p{Extended_Pictographic})*|[\u1100-\u115F\uA960-\uA97C]+[\u1160-\u11A7\uD7B0-\uD7C6]*[\u11A8-\u11FF\uD7CB-\uD7FB]*|[^][\p{M}\uFF9E\uFF9F\u200C\u200D]*/gu;

/** Accents and vowel points that people leave out when typing, and invisible characters. */
const IGNORED =
  /[\u0000\u00AD\u0300-\u036F\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u0610-\u061A\u0640\u064B-\u065F\u0670\u1AB0-\u1AFF\u1DC0-\u1DFF\u200B-\u200F\u2060\u20D0-\u20FF\uFE00-\uFE0F\uFE20-\uFE2F\uFEFF]/g;

/** Letters that Unicode does not break into a base letter and an accent. */
const SPECIAL: Record<string, string> = {
  ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', ł: 'l', þ: 'th', ı: 'i', ħ: 'h', ς: 'σ',
};

const foldCharacter = (character: string) =>
  character
    .normalize('NFKD')
    .toLowerCase()
    .replace(IGNORED, '')
    .replace(/[ßæœøđðłþıħς]/g, (letter) => SPECIAL[letter]!)
    .normalize('NFC');

const isPlain = (text: string) => {
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) > 127 || text.charCodeAt(i) === 0) return false;
  return true;
};

export const fold = (text: string): string =>
  isPlain(text) ? text.toLowerCase() : text.replace(CHARACTER, foldCharacter);

/** Words of a query; every one has to be found somewhere in the letter. */
export function searchTerms(query: string): string[] {
  return [...new Set(fold(query).split(/\s+/).filter(Boolean))];
}

/** Half-open `[start, end)` positions for `text.slice`. */
export type Range = [start: number, end: number];

export function matchRanges(text: string, terms: string[]): Range[] {
  if (terms.length === 0) return [];
  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  for (const match of text.matchAll(CHARACTER)) {
    const piece = foldCharacter(match[0]);
    folded += piece;
    for (let i = 0; i < piece.length; i++) {
      starts.push(match.index);
      ends.push(match.index + match[0].length);
    }
  }
  const found: Range[] = [];
  for (const term of terms) {
    for (let at = folded.indexOf(term); at !== -1; at = folded.indexOf(term, at + term.length)) {
      found.push([starts[at]!, ends[at + term.length - 1]!]);
    }
  }
  found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Range[] = [];
  for (const range of found) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}
