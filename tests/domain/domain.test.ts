import { readFileSync } from 'node:fs';

import { ageBand } from '@/domain/age';
import { CODE_ALPHABET, NOTE_ID_PATTERN, STAMPS, STATIONERY } from '@/domain/catalog';
import { ERROR_TEXT, SERVER_ERRORS } from '@/domain/errors';
import { EMAIL_CODE_LENGTH, LIMITS } from '@/domain/limits';
import { PROMPT_CATEGORIES, PROMPTS } from '@/domain/prompts';
import { PAPER_STAMPS, stampFor } from '@/domain/stamps';
import { checkText, cleanText, textLength, visibleCount } from '@/domain/text';

describe('ageBand', () => {
  const today = new Date('2026-12-23T12:00:00Z');
  it.each([
    ['2014-12', 'too_young'], // turns 12 this month, counted from next month
    ['2014-11', 'child'],
    ['2013-12', 'child'],
    ['2013-11', 'teen'],
    ['2008-12', 'teen'],
    ['2008-11', 'adult'],
    ['1940-01', 'adult'],
    ['2020-05', 'too_young'],
    ['2026-12', 'too_young'],
    ['2027-01', null],
    ['2010-13', null],
    ['1890-01', null],
    ['', null],
  ])('%s is %s', (month, expected) => expect(ageBand(month, today)).toBe(expected));
});

it('expects as many digits as the servers mail', () => {
  const setting = (file: string, pattern: RegExp) => Number(pattern.exec(readFileSync(file, 'utf8'))?.[1]);
  expect(setting('supabase/config.toml', /^otp_length = (\d+)/m)).toBe(EMAIL_CODE_LENGTH);
  expect(setting('tools/pilot/compose.yaml', /GOTRUE_MAILER_OTP_LENGTH\W+(\d+)/)).toBe(EMAIL_CODE_LENGTH);
});

describe('text rules', () => {
  it('trims, normalises and counts code points', () => {
    expect(cleanText('  cafe\u0301 \n')).toBe('café');
    expect(textLength('cafe\u0301')).toBe(4);
    expect(textLength('🌷안녕')).toBe(3);
  });
  it('drops what cannot be stored and keeps whole emoji', () => {
    expect(cleanText('a\u0000b\uD83Cc\uDF37d 🌷')).toBe('abcd 🌷');
    expect(checkText('\u0000', 10)).toBe('empty_text');
  });
  it('takes out control characters and keeps every way to write', () => {
    expect(cleanText('a\u0007b\u001b[31mc\u007f\u009f\ufffcd\r\n\te')).toBe('ab[31mcd\r\n\te');
    expect(cleanText('one\u000btwo\u0085three')).toBe('one\ntwo\nthree');
    for (const text of ['Grüße, José!', 'Привет, как дела?', 'שלום עליכם', 'می\u200cخواهم', 'नमस्ते दुनिया', '今日はいい天気ですね。', '안녕하세요', 'สวัสดีครับ',
      '👩\u200d👩\u200d👧 ❤\ufe0f 🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}', '\u200fمرحبا (abc)\u200e', 'x = 5; // <b>not html</b> & "quoted"']) {
      expect(cleanText(text)).toBe(text.normalize('NFC'));
      expect(checkText(text, 100)).toBeNull();
    }
  });
  it.each([
    ['data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==', 'text_only'],
    ['look: DATA:Image/JPEG;base64,\n/9j/4AAQSkZJRgABAQAAAQ', 'text_only'],
    ['data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D', 'text_only'],
    ['data:audio/mpeg;name=a.mp3;base64,SUQzBAAAAAAAI1RTU0UAAAA', 'text_only'],
    ['I lost my data: all of it, really everything.', null],
    ['Data:image/png is how such an address starts.', null],
    ['data:text/plain,hello', null],
    ['data:image/png;base64, is what the browser shows', null],
    ['https://example.org/a/very/long/address?with=parameters,and-commas-in-it', null],
  ])('%s: %s', (text, expected) => expect(checkText(text, 1500)).toBe(expected));
  it('rejects empty and long text at the exact limit', () => {
    expect(checkText(' \n ', 10)).toBe('empty_text');
    expect(checkText('🌷'.repeat(LIMITS.question), LIMITS.question)).toBeNull();
    expect(checkText('🌷'.repeat(LIMITS.question + 1), LIMITS.question)).toBe('too_long');
  });
  it('shows the count only near the limit', () => {
    expect(visibleCount('a'.repeat(1299), 1500)).toBeNull();
    expect(visibleCount('a'.repeat(1300), 1500)).toBe(200);
    expect(visibleCount('a'.repeat(1501), 1500)).toBe(-1);
  });
});

describe('catalogues', () => {
  it('has unique prompts in known categories, each short enough to send', () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(24);
    expect(new Set(PROMPTS.map((p) => p.id)).size).toBe(PROMPTS.length);
    expect(new Set(PROMPTS.map((p) => p.category))).toEqual(new Set(PROMPT_CATEGORIES.map((c) => c.id)));
    for (const p of PROMPTS) expect(checkText(p.text, LIMITS.question)).toBeNull();
  });
  it('gives every paper stamps that go with it, and leaves none out', () => {
    expect(new Set(Object.values(PAPER_STAMPS).flat())).toEqual(new Set(STAMPS));
    for (const { id } of STATIONERY) {
      expect(new Set(PAPER_STAMPS[id]).size).toBe(PAPER_STAMPS[id].length);
      // Ids as the app makes them differ in little; still each of the stamps comes about as often as the others.
      const drawn = Array.from({ length: 400 }, (_, i) => stampFor(`note:mc${(1_000_000 + i).toString(36)}-${i % 3}`, id));
      for (const stamp of PAPER_STAMPS[id]) expect(drawn.filter((s) => s === stamp).length).toBeGreaterThan(50);
      expect(drawn.every((stamp) => PAPER_STAMPS[id].includes(stamp))).toBe(true);
    }
  });
  it('gives one draft on one paper the same stamp every time, in every version of the app', () => {
    // Fixed values: a changed rule would change the stamp of a draft between two looks at it.
    expect(['note', 'question', 'note:mc0a1b2-1', 'ü'].map((id) => stampFor(id, 'meadow'))).toEqual(['sprout', 'strawberry', 'wildflower', 'strawberry']);
  });
  it('avoids look-alike characters in codes', () => {
    expect(CODE_ALPHABET).not.toMatch(/[01OILU]/);
    expect(NOTE_ID_PATTERN.test('NOTE-7K3P9M')).toBe(true);
    expect(NOTE_ID_PATTERN.test('NOTE-7K3P9O')).toBe(false);
  });
  it('has words for every server error', () => {
    for (const code of SERVER_ERRORS) expect(ERROR_TEXT[code]).toBeTruthy();
  });
});
