import { readFileSync } from 'node:fs';

import { ageBand } from '@/domain/age';
import { CODE_ALPHABET, NOTE_ID_PATTERN, STAMPS } from '@/domain/catalog';
import { ERROR_TEXT, SERVER_ERRORS } from '@/domain/errors';
import { EMAIL_CODE_LENGTH, LIMITS } from '@/domain/limits';
import { PROMPT_CATEGORIES, PROMPTS } from '@/domain/prompts';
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
  it('unlocks stamps in rising order', () => {
    const days = STAMPS.map((s) => s.givingDays);
    expect(days).toEqual([...days].sort((a, b) => a - b));
    expect(days.filter((d) => d === 0)).toHaveLength(3);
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
