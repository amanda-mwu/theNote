/** Small helps that are offered and never pushed: beginnings, the reminder, drafts, months and stamps. */
import { params, router } from './natives';

import { act, fireEvent, screen } from '@testing-library/react-native';

import Archive from '@/app/(tabs)/archive';
import DraftsScreen from '@/app/drafts';
import StampBookScreen from '@/app/stamps';
import Write from '@/app/write';
import { allMonths, NO_FILTERS, periodName, toLetterFilters } from '@/features/archive/filters';
import { ReminderOffer } from '@/features/letters/ReminderOffer';
import { NOTE_STARTERS } from '@/features/write/starters';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, makeLetter, tick } from '../../data/helpers';
import { press, show } from '../people/render';
import { said } from '../start/render';

const mockKeychain = new Map<string, string>();
jest.mock('@/data/platform/keychain', () => ({
  keychain: {
    get: async (key: string) => mockKeychain.get(key) ?? null,
    set: async (key: string, value: string) => void mockKeychain.set(key, value),
    remove: async (key: string) => void mockKeychain.delete(key),
  },
}));
const OPENED = '2026-12-05T00:00:00Z';
const settle = () => act(async () => tick(40));

beforeEach(() => {
  mockKeychain.clear();
  jest.clearAllMocks();
});
afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});

describe('beginnings for a note', () => {
  const field = () => screen.getByLabelText('Your note');
  it('come only when asked for, and leave room to go on writing', async () => {
    params.to = BEN;
    await show(<Write />);
    const first = NOTE_STARTERS[0]!.text;
    expect(field().props.value).toBe('');
    expect(screen.queryByRole('button', { name: first })).toBeNull();
    await press('Need an idea?');
    expect(screen.queryByRole('radio', { name: 'Everyday' })).toBeNull();
    await press(first);
    expect(field().props.value).toBe(`${first} `);
  });
  it('ask for nothing', () => {
    expect(NOTE_STARTERS.length).toBeGreaterThanOrEqual(8);
    expect(NOTE_STARTERS.length).toBeLessThanOrEqual(12);
    for (const { text } of NOTE_STARTERS) expect(text).not.toMatch(/\?|reply|answer|write back|let me know/i);
  });
});

describe('the reminder', () => {
  const offer = () => screen.queryByText('Letters arrive without a sound');
  const open = async (opened: boolean) => {
    const t = await show(<ReminderOffer />);
    await act(async () => {
      t.server.put(ANA, makeLetter({ opened_at: opened ? OPENED : null }));
      await t.runtime.scope().sync();
      await tick(40);
    });
    return t;
  };
  it('is not offered before a letter was opened', async () => {
    await open(false);
    expect(offer()).toBeNull();
  });
  it('is offered once, and is never switched on by itself', async () => {
    const t = await open(true);
    expect(offer()).toBeOnTheScreen();
    expect(said()).not.toMatch(/waiting for you|someone/i);
    expect(t.reminders).toMatchObject({ scheduled: null, asked: 0 });
    await press('Dismiss');
    expect(offer()).toBeNull();
    await screen.unmount();
    await open(true);
    expect(offer()).toBeNull();
  });
  it('leads to the settings', async () => {
    await open(true);
    await press('Choose a time');
    expect(router.push).toHaveBeenCalledWith('/settings/notifications');
  });
});

it.each([['', true], ['question', false]])('drafts opened with kind "%s"', async (kind, notes) => {
  if (kind) params.kind = kind;
  const t = await show(<DraftsScreen />);
  await act(async () => {
    const { autosave } = t.runtime.scope();
    for (const [id, one, body] of [['note', 'note', 'Plum jam'], ['question', 'question', 'Which jam?']] as const) {
      autosave.put(id, { kind: one, body, connectionId: null, letterId: null, style: {} });
    }
    await autosave.flush();
  });
  await settle();
  expect(said()).toMatch(/Which jam/);
  expect(/Plum jam/.test(said())).toBe(notes);
});

it('names the person a draft is for', async () => {
  const t = await show(<DraftsScreen />);
  await act(async () => {
    const { autosave } = t.runtime.scope();
    for (const kind of ['note', 'question'] as const) autosave.put(kind, { kind, body: 'Jam', connectionId: 'conn-ben', letterId: null, style: {} });
    autosave.put('new', { kind: 'note', body: 'Jam', connectionId: null, letterId: null, style: {} });
    await autosave.flush();
  });
  await settle();
  for (const title of ['A note to Ben', 'A question for Ben', 'A note, not addressed yet']) expect(screen.getByText(title)).toBeOnTheScreen();
});

describe('months in the archive', () => {
  const NOW = new Date(2026, 11, 23);
  it('cover both ends of a range', () => {
    expect(toLetterFilters('all', { ...NO_FILTERS, period: '2026-03..2026-12' })).toEqual({
      from: new Date(2026, 2, 1).toISOString(), before: new Date(2027, 0, 1).toISOString(),
    });
    expect(periodName('2026-03..2026-05')).toBe('March 2026 to May 2026');
    expect(periodName('2026-03..2026-03')).toBe('March 2026');
    expect(allMonths('2025-11-20T12:00:00Z', NOW)).toEqual(['2025-11', '2026-12']);
    expect(allMonths('2027-02-20T12:00:00Z', NOW)).toEqual(['2026-12', '2026-12']); // a clock that is behind
  });
  it('can be chosen, and never cross', async () => {
    const t = await show(<Archive />, {});
    const box = t.server.mailboxes.get(ANA)!;
    box.account.profile.created_at = '2026-01-10T12:00:00Z';
    await act(async () => {
      t.server.put(ANA, makeLetter({ body: 'spring', opened_at: OPENED, sent_at: '2026-04-10T10:00:00Z' }));
      t.server.put(ANA, makeLetter({ body: 'winter', opened_at: OPENED, sent_at: '2026-01-15T10:00:00Z' }));
      await t.runtime.scope().sync();
    });
    await settle();
    await press('Filters');
    await fireEvent.press(screen.getByRole('radio', { name: 'Choose months' }));
    expect(screen.getByRole('button', { name: 'From: one month earlier' })).toBeDisabled();
    await press('From: one month later');
    await press('Show letters');
    await settle();
    expect(said()).toMatch(/spring/);
    expect(said()).not.toMatch(/winter/);
    expect(said()).toMatch(/February 2026 to/);
  });
  it('stand once above their letters, and not while searching', async () => {
    const t = await show(<Archive />);
    await act(async () => {
      for (const day of ['2026-12-10', '2026-12-04', '2026-11-20']) t.server.put(ANA, makeLetter({ body: `plum ${day}`, opened_at: OPENED, sent_at: `${day}T10:00:00Z` }));
      await t.runtime.scope().sync();
    });
    await settle();
    expect(screen.getAllByText('December 2026')).toHaveLength(1);
    expect(screen.getAllByText('November 2026')).toHaveLength(1);
    await fireEvent.changeText(screen.getByLabelText('Search'), 'plum');
    await settle();
    expect(screen.queryByText('December 2026')).toBeNull();
  });
});

describe('the stamp book', () => {
  const account = {
    stamps: { giving_days: 0, unlocked: (['heart', 'sprout', 'moon'] as const).map((stamp) => ({ stamp, unlocked_at: OPENED })) },
  };
  it('starts as a small collection, not as a score of zero', async () => {
    await show(<StampBookScreen />, { account });
    expect(screen.getByText('Your first stamps')).toBeOnTheScreen();
    expect(said()).not.toMatch(/\b0 giving|\d+ of \d+/);
  });
  it('still tells a screen reader how a stamp comes', async () => {
    await show(<StampBookScreen />, { account });
    expect(screen.getByText('After your first giving day')).toBeOnTheScreen();
    expect(screen.getByLabelText(/Unlocks after your first day of giving/)).toBeOnTheScreen();
  });
});
