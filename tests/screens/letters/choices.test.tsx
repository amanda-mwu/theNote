/** What was chosen while writing is what is sent, and what under-18s read before their first letter. */
import { holdAnimations, params, router } from './natives';

import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import Write from '@/app/write';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, makeLetter, tick } from '../../data/helpers';
import { press, show } from '../people/render';

const WORDS = 'You make Mondays better.';
const REMINDER = 'Only connect with people you know in real life.';
const choose = (group: string, name: string) => fireEvent.press(within(screen.getByLabelText(group)).getByRole('radio', { name }));

beforeEach(() => {
  params.to = BEN;
});
afterEach(() => {
  delete params.to;
  setAppForTests(null);
});

it('sends the paper, envelope, stamp and seal that were chosen, and shows the letter once more before', async () => {
  const t = await show(<Write />);
  await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
  await choose('Stationery', 'Sunset');
  await press('Choose an envelope');
  await choose('Envelope', 'Airmail');
  await choose('Stamp', 'Moon');
  await choose('Seal', 'Star');
  for (const name of ['Airmail', 'Moon', 'Star']) expect(screen.getByRole('radio', { name })).toBeChecked();

  expect(screen.queryByText(WORDS)).toBeNull();
  await press('Read it once more');
  expect(screen.getByText('What Ben will see')).toBeOnTheScreen();
  expect(screen.getByText(WORDS)).toBeOnTheScreen();
  await press('Close');
  expect(screen.queryByText(WORDS)).toBeNull();
  expect(t.server.count('send_letter')).toBe(0);

  await press('Seal and send');
  await press('Send to Ben');
  await screen.findByText('Tucked away for Ben.');
  expect(t.server.calls.find((c) => c.name === 'send_letter')?.args).toMatchObject({
    p_body: WORDS, p_stationery: 'sunset', p_envelope: 'airmail', p_stamp: 'moon', p_seal: 'star',
  });
});

it('stays while the letter is on its way, and can be left midway once it has arrived', async () => {
  const { addEventListener } = BackHandler;
  let back = () => undefined as unknown;
  BackHandler.addEventListener = (_event, handle) => {
    back = () => handle({} as never);
    return { remove: () => undefined };
  };
  const t = await show(<Write />);
  await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
  await press('Choose an envelope');
  await press('Seal and send');
  const end = holdAnimations();
  const release = t.server.hold('send_letter');
  await press('Send to Ben');
  router.back.mockClear();
  await act(async () => void back());
  expect(router.back).not.toHaveBeenCalled();
  await act(async () => {
    release();
    await tick(30);
  });
  expect(screen.queryByText('Tucked away for Ben.')).toBeNull(); // still being sealed
  await act(async () => void back());
  expect(router.back).toHaveBeenCalledTimes(1);
  expect(t.server.accepted).toHaveLength(1);
  await act(async () => end());
  BackHandler.addEventListener = addEventListener;
});

describe('the safety reminder before sending', () => {
  const ask = async (band: 'adult' | 'teen' | 'child', sentBefore = false) => {
    const t = await show(<Write />, { band });
    if (sentBefore) {
      await act(async () => {
        t.server.put(ANA, makeLetter({ mine: true }));
        await t.runtime.scope().sync();
        await tick(30);
      });
    }
    await fireEvent.changeText(screen.getByLabelText('Your note'), WORDS);
    await press('Choose an envelope');
    await press('Seal and send');
    expect(screen.getByText('Send this note to Ben?')).toBeOnTheScreen();
    return screen.queryByText(REMINDER);
  };
  it.each(['teen', 'child'] as const)('is there for a %s who has not sent anything', async (band) => {
    expect(await ask(band)).toBeOnTheScreen();
  });
  it('is not there for an adult', async () => {
    expect(await ask('adult')).toBeNull();
  });
  it('comes only before the first letter', async () => {
    expect(await ask('teen', true)).toBeNull();
  });
});
