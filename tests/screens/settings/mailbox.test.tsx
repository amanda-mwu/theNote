/** The mailbox in Personalize, and the page of Questions that a tap on it asks for. */
import { params, router } from '../letters/natives';

import { act, fireEvent, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import Questions from '@/app/(tabs)/questions';
import PersonalizeScreen from '@/app/personalize';
import * as data from '@/data';
import { MAILBOX_COLORS } from '@/domain/catalog';
import { setAppForTests } from '@/state/app';

import { ANA, makeLetter, tick } from '../../data/helpers';
import { show } from '../people/render';

const mockPin = { can: false, pin: jest.fn() };
jest.mock('@/data', () => ({ ...jest.requireActual<object>('@/data'), canPinMailbox: () => mockPin.can, pinMailbox: () => mockPin.pin() }));

const settle = () => act(async () => tick(40));
const system = Platform.OS;
afterEach(() => {
  Platform.OS = system;
  mockPin.can = false;
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});

it('every color can be chosen, and the home screen gets it', async () => {
  const t = await show(<PersonalizeScreen />);
  await settle();
  expect(screen.getByRole('radio', { name: 'Forest green' })).toBeChecked();
  for (const { id, name } of [...MAILBOX_COLORS].reverse()) {
    await fireEvent.press(screen.getByRole('radio', { name }));
    await settle();
    expect(screen.getByRole('radio', { name })).toBeChecked();
    expect(screen.getByRole('image', { name: `Preview: ${name} mailbox, empty and with a note` })).toBeOnTheScreen();
    expect(JSON.parse(t.mailbox.record!)).toMatchObject({ color: id });
  }
  // It stays on this phone.
  expect(t.server.calls.map((c) => c.name)).not.toContain('set_preferences');
});

it.each([
  ['android', 'adult', true], ['android', 'teen', true], ['android', 'child', false], ['ios', 'adult', false],
] as const)('says when it changes: %s, %s', async (os, band, wakes) => {
  Platform.OS = os;
  await show(<PersonalizeScreen />, { band });
  await settle();
  expect(screen.queryByText(/a few times a day/) !== null).toBe(wakes);
  expect(screen.queryByText(/whenever you use The Note/) !== null).toBe(!wakes);
  expect(screen.getByText(/never from whom, what it says or how many/)).toBeOnTheScreen();
});

it('is put up by a button where the home screen takes it', async () => {
  await show(<PersonalizeScreen />);
  await settle();
  expect(screen.queryByRole('button', { name: 'Put it on my home screen' })).toBeNull();
  mockPin.can = true;
  await show(<PersonalizeScreen />);
  await settle();
  await fireEvent.press(screen.getByRole('button', { name: 'Put it on my home screen' }));
  expect(mockPin.pin).toHaveBeenCalledTimes(1);
});

it.each([['toAnswer', 'For you'], ['answered', 'Answered'], ['nonsense', 'For you']])('Questions opened with %s shows %s, and nothing counts as opened', async (wanted, name) => {
  params.show = wanted;
  const letter = makeLetter({ kind: 'question', mine: true, answer: { body: 'Yes', stationery: 'cloud', answered_at: '2026-12-05T00:00:00Z' } });
  const t = await show(<Questions />);
  await act(async () => {
    t.server.put(ANA, letter);
    await t.runtime.scope().sync({ fresh: true });
  });
  await settle();
  expect(screen.getByRole('radio', { name: new RegExp(`^${name}`) })).toBeChecked();
  if (wanted !== 'nonsense') expect(router.setParams).toHaveBeenCalledWith({ show: undefined });
  expect(t.server.mailboxes.get(ANA)!.letters.get(letter.id)!.opened_at).toBeNull();
  expect(t.mailbox.mail).toBe('answer');
  expect(await data.actions.mailboxGo()).toBe('answered');
});
