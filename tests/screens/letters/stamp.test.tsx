/** Nobody picks the stamp. The one on the envelope while writing is the one that is sent, and a letter keeps it for good. */
import { params } from './natives';

import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { useState, type ReactNode } from 'react';
import { Pressable } from 'react-native';

import Notes from '@/app/(tabs)/index';
import LetterScreen from '@/app/letter/[id]';
import PersonalizeScreen from '@/app/personalize';
import Practice from '@/app/practice';
import Write from '@/app/write';
import { STAMPS, type StampId } from '@/domain/catalog';
import { PAPER_STAMPS } from '@/domain/stamps';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, makeLetter, tick } from '../../data/helpers';
import { press, show } from '../people/render';

// The picture itself says nothing in a test, so its name stands there.
jest.mock('@/art/StampArt', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { ...jest.requireActual<object>('@/art/StampArt'), StampArt: ({ id }: { id: StampId }) => <Text testID="stamp">{id}</Text> };
});

const settle = () => act(async () => tick(40));
const drawn = () => [...new Set(screen.getAllByTestId('stamp', { includeHiddenElements: true }).map((node) => String(node.props.children)))];
const paper = (name: string) => fireEvent.press(within(screen.getByLabelText('Stationery')).getByRole('radio', { name }));

beforeEach(() => {
  params.to = BEN;
});
afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});

it.each(['Meadow', 'Midnight', 'Cloud Nine'])('is the same in the preview, while sealing, in the outbox, after a retry and on the letter: %s', async (name) => {
  const t = await show(<Write />);
  await fireEvent.changeText(screen.getByLabelText('Your note'), 'Hello');
  await paper(name);
  await press('Choose an envelope');
  const [preview, ...others] = drawn();
  expect(others).toEqual([]);
  const papers = { Meadow: 'meadow', Midnight: 'midnight', 'Cloud Nine': 'cloud' } as const;
  expect(PAPER_STAMPS[papers[name as keyof typeof papers]]).toContain(preview);
  expect(screen.queryByRole('radiogroup', { name: 'Stamp' })).toBeNull();

  t.server.failNext('send_letter', 'offline', 'unknown', 'unknown', 'unknown');
  await press('Seal and send');
  await press('Send to Ben');
  await settle();
  expect(drawn()).toEqual([preview]);
  const scope = t.runtime.scope();
  const [item] = await scope.outbox.list();
  expect(item).toMatchObject({ kind: 'letter', letter: { stamp: preview } });
  for (let i = 0; i < 5 && (await scope.outbox.list()).length > 0; i++) await act(async () => void (await scope.retry(item!.id).catch(() => undefined)));
  await settle();
  const sent = t.server.calls.filter((c) => c.name === 'send_letter').map((c) => c.args.p_stamp);
  expect(sent.length).toBeGreaterThan(1);
  expect(new Set(sent)).toEqual(new Set([preview]));
  expect((await scope.find({ direction: 'sent' })).items.map((i) => i.letter.stamp)).toEqual([preview]);
});

it('goes with the paper, and comes back with it', async () => {
  await show(<Write />);
  await fireEvent.changeText(screen.getByLabelText('Your note'), 'Hello');
  const on = async (name: string) => {
    await paper(name);
    await press('Choose an envelope');
    const [stamp] = drawn();
    await press('Back');
    return stamp;
  };
  const meadow = await on('Meadow');
  const midnight = await on('Midnight');
  expect(PAPER_STAMPS.midnight).toContain(midnight);
  expect(await on('Meadow')).toBe(meadow);
  expect(await on('Midnight')).toBe(midnight);
});

/** A door, so that something can be in the database before the screen reads it. */
function Later({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return open ? children : <Pressable accessibilityRole="button" accessibilityLabel="Open" onPress={() => setOpen(true)} />;
}

it('a draft from the time when stamps were picked opens and is sent', async () => {
  delete params.to;
  params.draft = 'note:old';
  const t = await show(<Later><Write /></Later>);
  const scope = t.runtime.scope();
  const style = { stationery: 'cloud', stamp: 'golden' } as object; // golden is not one of this paper's
  scope.autosave.put('note:old', { kind: 'note', connectionId: 'conn-ben', letterId: null, body: 'Old words', style });
  await scope.autosave.flush();
  await press('Open');
  await settle();
  expect(screen.getByLabelText('Your note').props.value).toBe('Old words');
  await press('Choose an envelope');
  const [preview] = drawn();
  expect(PAPER_STAMPS.cloud).toContain(preview);
  await press('Seal and send');
  await press('Send to Ben');
  await settle();
  expect(t.server.calls.find((c) => c.name === 'send_letter')!.args).toMatchObject({ p_body: 'Old words', p_stationery: 'cloud', p_stamp: preview });
});

it('a letter keeps the stamp it was given, whatever its paper', async () => {
  delete params.to;
  const letter = makeLetter({ stationery: 'midnight', stamp: 'strawberry', opened_at: null });
  expect(PAPER_STAMPS.midnight).not.toContain('strawberry');
  params.id = letter.id;
  const t = await show(<><Notes /><LetterScreen /></>);
  await act(async () => {
    t.server.put(ANA, letter);
    await t.runtime.scope().sync();
    await tick(30);
  });
  expect(drawn()).toEqual(['strawberry']);
});

it('is on practice letters and in the preview of the usual look, and cannot be chosen there', async () => {
  await show(<PersonalizeScreen />);
  expect(PAPER_STAMPS.meadow).toContain(drawn()[0]);
  expect(screen.queryByRole('radiogroup', { name: 'Stamp' })).toBeNull();
  await screen.unmount();
  params.start = 'receive';
  await show(<Practice />);
  expect(STAMPS).toContain(drawn()[0]);
});
