/** The phone may only celebrate what the server has. */
import { holdAnimations } from './natives';

import { act, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo } from 'react-native';

import { Sending, type SendingProps } from '@/features/write/Sending';
import { setAppForTests } from '@/state/app';

import { show } from '../people/render';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success' },
}));
afterEach(() => {
  jest.clearAllMocks();
  setAppForTests(null);
});

const send = (result: SendingProps['result']) => show(
  <Sending
    style={{ stationery: 'meadow', envelope: 'classic', seal: 'flower', stamp: 'heart' }} name="Ben" result={result} onDone={() => undefined}
    onSeeWaiting={() => undefined}
  />,
);

it('gives the sign of success once the envelope is sealed and the server has the letter', async () => {
  const end = holdAnimations();
  await send({ status: 'sent', newStamp: null });
  expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  await act(async () => end());
  expect(screen.getByText('Tucked away for Ben.')).toBeOnTheScreen();
  expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
});

it.each([
  ['nobody has answered yet', undefined],
  ['it waits on this device', { status: 'waiting' }],
  ['it was refused', { status: 'attention', error: 'not_allowed' }],
] as const)('gives none while %s', async (_when, result) => {
  await send(result);
  expect(Haptics.notificationAsync).not.toHaveBeenCalled();
});

// iPhones don't read a changed text by themselves.
it.each([
  ['sent', { status: 'sent', newStamp: null }, 'Tucked away for Ben.'],
  ['waiting', { status: 'waiting' }, 'Sealed, not sent yet.'],
  ['refused', { status: 'attention', error: 'not_allowed' }, 'This one hasn’t gone out.'],
] as const)('says aloud what became of the letter: %s', async (_when, result, words) => {
  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  await send(result);
  expect(say).toHaveBeenCalledTimes(1);
  expect(say).toHaveBeenCalledWith(expect.stringContaining(words));
});

it('says nothing before the envelope is sealed', async () => {
  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  const end = holdAnimations();
  await send({ status: 'sent', newStamp: null });
  expect(say).not.toHaveBeenCalled();
  await act(async () => end());
  expect(say).toHaveBeenCalledTimes(1);
});
