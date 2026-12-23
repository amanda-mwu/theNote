/** "Your words are safe": whatever happens to an answer, the person can still get at the text they wrote. */
import { params, router } from './natives';

import { act, fireEvent, screen } from '@testing-library/react-native';

import Answer from '@/app/answer/[id]';
import Drafts from '@/app/drafts';
import LetterScreen from '@/app/letter/[id]';
import Sent from '@/app/sent';
import type { Letter } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, makeLetter, tick } from '../../data/helpers';
import { show } from '../people/render';
import { render, said } from '../start/render';

const WORDS = 'The lake, early, with a thermos of tea and nobody else around. Then breakfast at the place with the blue door.';
const question = () => makeLetter({ kind: 'question', body: 'Where to?', opened_at: '2026-12-05T00:00:00Z' });
const settle = () => act(async () => tick(50));

beforeEach(() => jest.clearAllMocks());
afterEach(() => setAppForTests(null));

/** Goes where the app sends the person, until it stays on a screen. */
async function follow(href: string) {
  for (let i = 0; i < 4; i++) {
    const [, page, id] = /^\/(answer|letter)\/([^?]+)/.exec(href) ?? [];
    if (!page) throw new Error(`the test does not know ${href}`);
    params.id = decodeURIComponent(id!);
    router.replace.mockClear();
    await screen.unmount();
    await render(page === 'answer' ? <Answer /> : <LetterScreen />);
    await settle();
    const next = router.replace.mock.calls[0]?.[0] as string | undefined;
    if (!next) return;
    href = next;
  }
}

/** An answer written offline, taken back into a draft after something happened to the question. */
async function takenBack(happens: (t: Awaited<ReturnType<typeof show>>, letter: Letter) => void) {
  const letter = question();
  const t = await show(<Sent />);
  await act(async () => {
    t.server.put(ANA, letter);
    await t.runtime.scope().sync();
    t.runtime.setOnline(false);
    await t.runtime.scope().sendAnswer({ letterId: letter.id, body: WORDS, stationery: 'meadow' });
    happens(t, letter);
    t.runtime.setOnline(true);
    await t.runtime.scope().sync({ fresh: true });
    await tick(30);
  });
  expect(await t.runtime.scope().outbox.list()).toMatchObject([{ kind: 'answer', status: 'attention' }]);
  await fireEvent.press(screen.getByRole('button', { name: 'Take it back' }));
  await settle();
  expect(await t.runtime.scope().drafts()).toMatchObject([{ kind: 'answer', body: WORDS }]);
  return t;
}
const openTheDraft = async () => {
  await screen.unmount();
  await render(<Drafts />);
  await settle();
  router.push.mockClear();
  await fireEvent.press(screen.getByText('An answer'));
  await follow(router.push.mock.calls[0]![0] as string);
};

it('can be read after another phone answered first', async () => {
  await takenBack((t, letter) =>
    t.server.put(ANA, { ...letter, answer: { body: 'Home', stationery: 'cloud', answered_at: '2026-12-19T00:00:00Z' } }));
  await openTheDraft();
  expect(said()).toContain(WORDS);
});

it('can be read after the question was removed', async () => {
  await takenBack((t, letter) => t.server.drop(ANA, letter.id));
  await openTheDraft();
  expect(said()).toContain(WORDS);
});

it('stay on the screen when the question disappears while they are being typed', async () => {
  const letter = question();
  params.id = letter.id;
  const t = await show(<Answer />);
  await act(async () => {
    t.server.put(ANA, letter);
    await t.runtime.scope().sync();
    await tick(30);
  });
  await fireEvent.changeText(await screen.findByLabelText('Your answer'), WORDS);
  await act(async () => {
    t.server.drop(ANA, letter.id);
    await t.runtime.scope().sync();
    await tick(30);
  });
  expect(said()).toContain(WORDS);
});

it('are all there while an ordinary draft is continued', async () => {
  const letter = question();
  const t = await show(<Drafts />);
  await act(async () => {
    t.server.put(ANA, letter);
    await t.runtime.scope().sync();
    t.runtime.scope().autosave.put(`answer:${letter.id}`, { kind: 'answer', connectionId: null, letterId: letter.id, body: WORDS, style: {} });
    await t.runtime.scope().autosave.flush();
    await tick(30);
  });
  await openTheDraft();
  expect(said()).toContain(WORDS);
});
