import '../people/natives';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import Paused from '@/app/(start)/paused';
import Permission from '@/app/(start)/permission';
import type { Child } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { ANA, makeRuntime } from '../../data/helpers';
import { render } from './render';

const child = (patch: Partial<Child>): Child => ({
  enrollment_id: 'e-kit', child_id: 'kit', display_name: 'Kit', status: 'consent_revoked', sharing_enabled: true, connections: [], pending: [], ...patch,
});
const RELEASE = /^Release .+’s account/;

async function show(element: React.ReactElement, state: string, children: Child[]) {
  const t = makeRuntime();
  Object.assign(t.server.add(ANA), { state, children });
  t.auth.user = { id: ANA, email: 'ana@example.test' };
  setAppForTests(t.runtime);
  await t.runtime.start();
  await render(element);
  return () => t.server.calls.filter((c) => c.name === 'child_release').map((c) => c.args);
}
afterEach(() => setAppForTests(null));

describe.each([
  ['paused', 'suspended', <Paused key="p" />],
  ['resting', 'consent_required', <Permission key="r" />],
])('a guardian whose account is %s', (_name, state, element) => {
  it('releases the chosen child, after a confirmation', async () => {
    const released = await show(element, state, [child({}), child({ enrollment_id: 'e-lou', child_id: 'lou', display_name: 'Lou' })]);
    await fireEvent.press(screen.getByRole('button', { name: /^Release Lou’s account/ }));
    expect(screen.getByText('Release Lou’s account?')).toBeOnTheScreen();
    // They cannot get a copy from here, so nothing suggests it.
    expect(screen.queryByText(/get it first/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(released()).toEqual([]);

    await fireEvent.press(screen.getByRole('button', { name: /^Release Lou’s account/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Release account' }));
    await waitFor(() => expect(released()).toEqual([{ p_child_id: 'lou' }]));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Release Lou/ })).toBeNull());
    expect(screen.getByRole('button', { name: /^Release Kit/ })).toBeOnTheScreen();
  });
  it.each([
    ['there are no children', []],
    ['permission still counts', [child({ status: 'active' })]],
    ['the child never joined', [child({ child_id: null })]],
  ])('offers nothing when %s', async (_when, children) => {
    await show(element, state, children);
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: RELEASE })).toBeNull();
    expect(screen.queryByText('Family')).toBeNull();
  });
});
