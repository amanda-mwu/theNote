import { router } from '../people/natives';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import Age from '@/app/(start)/age';
import { setAppForTests } from '@/state/app';

import { makeRuntime } from '../../data/helpers';
import { render, said } from './render';

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const born = async (month: string, year: string) => {
  await fireEvent.press(screen.getByRole('radio', { name: month }));
  await fireEvent.changeText(screen.getByLabelText('Year'), year);
};
beforeEach(() => jest.clearAllMocks());
afterEach(() => setAppForTests(null));

describe('the age question', () => {
  // Counted from the clock of the test runtime, which stands still.
  const year = new Date(makeRuntime().deps.now()).getUTCFullYear();
  it.each([
    ['under 12', year - 11, 'replace', '/too-young'],
    ['12', year - 13, 'replace', '/ask-parent'],
    ['a teen', year - 15, 'push', '/email'],
    ['an adult', year - 40, 'push', '/email'],
  ] as const)('%s', async (_who, born_in, method, path) => {
    const t = makeRuntime();
    setAppForTests(t.runtime);
    await t.runtime.start();
    await render(<Age />);
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await born('December', String(born_in));
    await press('Continue');
    await waitFor(() => expect(router[method]).toHaveBeenCalledWith(path));
    expect(router[method === 'push' ? 'replace' : 'push']).not.toHaveBeenCalled();
    expect(t.server.calls).toEqual([]); // the answer never leaves the device here
  });
  it('gives no hint about which answer is needed', async () => {
    const t = makeRuntime();
    setAppForTests(t.runtime);
    await t.runtime.start();
    await render(<Age />);
    expect(said()).not.toMatch(/\b1[2-8]\b|old enough|at least|older/i);
  });
});
