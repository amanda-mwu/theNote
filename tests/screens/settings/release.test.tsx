import { params, router } from '../people/natives';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import ChildScreen from '@/app/family/[id]/index';
import type { Child } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { show } from '../people/render';

afterEach(() => setAppForTests(null));
const open = (patch: Partial<Child>) => {
  params.id = 'enrol-1';
  router.replace.mockClear();
  const kit: Child = {
    enrollment_id: 'enrol-1', child_id: 'kid', display_name: 'Kit', status: 'consent_revoked', sharing_enabled: true,
    connections: [], pending: [], ...patch,
  };
  return show(<ChildScreen />, { account: { children: [kit] } });
};

it('offers four ways on after permission was taken back, and releases only after a confirmation', async () => {
  const t = await open({});
  for (const name of [/^Give permission again/, /^Get a copy/, /^Release this account/, /^Delete Kit’s account/]) {
    expect(screen.getByRole('button', { name })).toBeOnTheScreen();
  }
  await fireEvent.press(screen.getByRole('button', { name: /^Release this account/ }));
  expect(screen.getByText(/Another parent or guardian can then give permission/)).toBeOnTheScreen();
  expect(t.server.count('child_release')).toBe(0);
  await fireEvent.press(screen.getByRole('button', { name: 'Release account' }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/family'));
  expect(t.server.calls.filter((c) => c.name === 'child_release').map((c) => c.args)).toEqual([{ p_child_id: 'kid' }]);
});

it.each([
  ['permission is given', { status: 'active' }],
  ['the child never joined', { child_id: null }],
] as const)('has nothing to release while %s', async (_when, patch) => {
  await open(patch);
  expect(screen.queryByRole('button', { name: /^Release/ })).toBeNull();
});
