/** Losing the connection is said once, by the bar that all tabs share, and not by each tab. */
import '../people/natives';

import { act } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import TabsLayout from '@/app/(tabs)/_layout';
import { setAppForTests } from '@/state/app';

import { show } from '../people/render';

jest.mock('expo-router/js-tabs', () => {
  const Tabs = ({ tabBar }: { tabBar: (props: object) => unknown }) =>
    tabBar({ state: { index: 0, routes: [{ key: 'index', name: 'index' }] }, emitter: { emit: () => ({}) }, navigateToTab: () => undefined });
  return { Tabs: Object.assign(Tabs, { Screen: () => null }) };
});
afterEach(() => setAppForTests(null));

it('an iPhone says when the connection is gone, once each time', async () => {
  const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  const t = await show(<TabsLayout />);
  const go = (online: boolean) => act(async () => t.runtime.setOnline(online));
  expect(said).not.toHaveBeenCalled();
  await go(false);
  expect(said.mock.calls).toEqual([['You are offline.']]);
  await go(true);
  await go(false);
  expect(said).toHaveBeenCalledTimes(2);
});
