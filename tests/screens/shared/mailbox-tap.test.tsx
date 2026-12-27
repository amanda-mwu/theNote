/** A tap on the mailbox of the home screen, through the real navigator: where it leads, and what it never does. */
import { act, screen } from '@testing-library/react-native';
import { router, Stack, useLocalSearchParams, usePreventRemove, type Href } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import { useState } from 'react';
import { Text } from 'react-native';

import Mailbox from '@/app/mailbox';

const mockGo = jest.fn<Promise<string>, []>();
jest.mock('@/data', () => ({ actions: { mailboxGo: () => mockGo() } }));
jest.mock('@/ui/components', () => ({ Screen: () => null }));

let opened = 0;
const page = (name: string) => function Page() {
  // A page that is left and opened anew has another number.
  const [number] = useState(() => ++opened);
  const { show } = useLocalSearchParams<{ show?: string }>();
  return <Text testID="page">{`${name}${show ? ` ${show}` : ''} #${number}`}</Text>;
};
/** Like the page of a recovery code: it asks before it closes. */
const held = jest.fn();
const Guarded = () => {
  usePreventRemove(true, held);
  return <Text testID="page">guarded</Text>;
};
const pages = {
  _layout: () => <Stack />, code: Guarded, index: page('notes'), questions: page('questions'), write: page('write'), 'letter/[id]': page('letter'), mailbox: Mailbox,
};
const tap = (url: string) => act(async () => router.push(url as Href));
const now = () => String(screen.getByTestId('page').props.children);
const start = async (url: string) => {
  opened = 0;
  await renderRouter(pages, { initialUrl: url });
  await act(async () => undefined);
};
beforeEach(() => mockGo.mockReset());

it.each([
  ['notes', /^notes #/], ['toAnswer', /^questions toAnswer #/], ['answered', /^questions answered #/],
])('the mailbox itself: %s, started by the tap or from another page', async (place, expected) => {
  mockGo.mockResolvedValue(place);
  await start('/mailbox');
  expect(now()).toMatch(expected);
  await tap('/letter/1');
  await tap('/mailbox');
  expect(now()).toMatch(expected);
});

it('without an account, or if looking fails, it is Notes', async () => {
  mockGo.mockRejectedValue(new Error('no'));
  await start('/mailbox');
  expect(now()).toMatch(/^notes/);
});

it.each([['notes', /^notes #/], ['questions', /^questions #/], ['write', /^write #/]])('the shortcut %s asks nothing', async (go, expected) => {
  await start(`/mailbox?go=${go}`);
  expect(now()).toMatch(expected);
  expect(mockGo).not.toHaveBeenCalled();
});

it.each(['letter/1', 'https://example.com', '../settings/account', 'WRITE', '', 'write&go=notes'])('an address with "%s" is only the mailbox', async (go) => {
  mockGo.mockResolvedValue('notes');
  await start(`/mailbox?go=${go}`);
  expect(now()).toMatch(/^notes/);
  expect(mockGo).toHaveBeenCalledTimes(1);
});

it('Write leads back to the page somebody is writing on, and leaves no empty page behind', async () => {
  await start('/');
  await tap('/write');
  const writing = now();
  await tap('/mailbox?go=write');
  expect(now()).toBe(writing);
  await act(async () => router.back());
  expect(now()).toBe('notes #1');
  await tap('/mailbox?go=write');
  expect(now()).toMatch(/^write/);
  await act(async () => router.back());
  expect(now()).toBe('notes #1');
});

it.each(['/mailbox', '/mailbox?go=notes', '/mailbox?go=questions'])('%s: a page that asks before it closes stays in sight', async (url) => {
  mockGo.mockResolvedValue('answered');
  await start('/');
  await tap('/code');
  held.mockClear();
  await tap(url);
  expect(now()).toBe('guarded');
  expect(held).toHaveBeenCalledTimes(1);
});
