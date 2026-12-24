/** Inviting, waiting, and the page of one person. */
import { params, router } from '../letters/natives';

import { act, fireEvent, screen } from '@testing-library/react-native';
import { Share } from 'react-native';

import PeopleScreen from '@/app/(tabs)/people';
import InviteScreen from '@/app/invite/[code]';
import JustForYouScreen from '@/app/just-for-you/[id]';
import PersonScreen from '@/app/person/[id]';
import { config } from '@/data';
import { InvitationCard } from '@/features/people/InvitationCard';
import { readInviteCode } from '@/features/people/codes';
import { nameError, nameOrNull } from '@/features/people/names';
import { setAppForTests } from '@/state/app';

import { ANA, BEN, makeLetter, tick } from '../../data/helpers';
import { said } from '../start/render';
import { press, show } from './render';

const CODE = 'ABCDE23456';
const INVITATION = { id: 'i1', code: CODE, created_at: '2026-12-20T10:00:00Z', expires_at: '2026-12-27T10:00:00Z' };
beforeEach(() => jest.clearAllMocks());
afterEach(() => {
  for (const key of Object.keys(params)) delete params[key];
  setAppForTests(null);
});

describe('the invitation that is shared', () => {
  const shared = async (element: React.ReactElement) => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await show(element);
    await press('Share invitation');
    const { message } = share.mock.calls[0]![0] as { message: string };
    share.mockRestore();
    return message;
  };
  it('begins with the code and works without the app or the link', async () => {
    const message = await shared(<InvitationCard invitation={INVITATION} />);
    expect(message).toMatch(/^ABCDE-23456 is your code to write to me/);
    expect(message.indexOf('Ask me for it')).toBeLessThan(message.indexOf('://'));
    expect(message).toMatch(/open People.*Add someone.*I have a code/);
    // Pasting everything into the field is what people do.
    expect(readInviteCode(message)).toBe(CODE);
  });
  describe('its link', () => {
    const values = config as { siteUrl: string };
    afterEach(() => Object.assign(values, { siteUrl: '' }));
    it.each(['https://thenote.app', 'https://thenote.app/pages'])('is the page of a public site: %s', async (siteUrl) => {
      Object.assign(values, { siteUrl });
      const message = await shared(<InvitationCard invitation={INVITATION} />);
      expect(message).toMatch(/^ABCDE-23456 is your code/);
      expect(message.endsWith(`: ${siteUrl}/invite.html#${CODE}`)).toBe(true);
      expect(message).not.toContain('thenote://');
      expect(readInviteCode(message)).toBe(CODE);
      expect(screen.queryByText(/need The Note installed/)).toBeNull();
    });
    it.each([
      '', 'http://thenote.app', 'http://192.168.1.20:55380/site', 'https://192.168.1.20:55380/site', 'https://the-pc.local/site', 'https://203.0.113.7/site',
    ])('is the app’s own where a phone elsewhere could not open the site: "%s"', async (siteUrl) => {
      Object.assign(values, { siteUrl });
      expect(await shared(<InvitationCard invitation={INVITATION} />)).toMatch(/: thenote:\/\/invite\/ABCDE23456$/);
      expect(screen.getByText(/need The Note installed/)).toBeOnTheScreen();
    });
  });
  it('names the child when a guardian shares it', async () => {
    expect(await shared(<InvitationCard invitation={INVITATION} childName="Kit" />)).toMatch(/^ABCDE-23456 is your code to write to Kit/);
  });
  it.each([['abcde-23456'], [' ABCDE 23456 '], ['thenote://invite/ABCDE23456'], ['https://x.test/invite/abcde-23456 .'],
    ['https://x.test/invite.html#ABCDE23456'], ['Look: https://x.test/note/invite.html#abcde-23456, bye'], ['https://x.test/invite#ABCDE23456']])('reads %s', (text) => {
    expect(readInviteCode(text)).toBe(CODE);
  });
  it.each([['hello'], ['ABCDE2345'], [''], ['https://x.test/invite.html'], ['https://x.test/invite.html#ABCDE2345'], ['https://x.test/invite.html#<b>ABCDE23456']])('refuses "%s"', (text) => expect(readInviteCode(text)).toBeNull());
});

describe('while the other person has not answered', () => {
  const EXPLAINED = /next time they open The Note.*let them know/;
  it('suggests a first note right after the request', async () => {
    params.code = CODE;
    await show(<InviteScreen />, { replies: { redeem_invitation: { ok: true, request_id: 'r', other_is_adult: null } } });
    await press('Send request');
    expect(await screen.findByText(EXPLAINED)).toBeOnTheScreen();
    await press('Start a first note');
    expect(router.replace).toHaveBeenCalledWith('/write');
  });
  it('says it in People too, without telling whether anybody saw it', async () => {
    const waiting = { id: 'r', display_name: null, avatar: null, created_at: '2026-12-20T10:00:00Z' };
    await show(<PeopleScreen />, { account: { requests_out: [waiting] as never } });
    expect(screen.getByText(EXPLAINED)).toBeOnTheScreen();
    expect(said()).not.toMatch(/\bseen\b|has opened|hasn’t opened/i);
    await press('Start a first note');
    expect(router.push).toHaveBeenCalledWith('/write');
  });
});

describe('one person’s page', () => {
  const open = async (count: number) => {
    params.id = BEN;
    const t = await show(<PersonScreen />);
    await act(async () => {
      for (let i = 0; i < count; i++) t.server.put(ANA, makeLetter({ body: `marmalade ${i}` }));
      await t.runtime.scope().sync();
      await tick(30);
    });
  };
  it('leads to all letters, without counting them or showing their words', async () => {
    await open(5);
    await press('Everything between you and Ben');
    expect(router.push).toHaveBeenCalledWith(`/archive?person=${BEN}`);
    expect(said()).not.toMatch(/marmalade|\b5\b/);
  });
  it('encourages when there are none', async () => {
    await open(0);
    expect(screen.getByText('Your first letter could be a small one.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Everything between/ })).toBeNull();
  });
  it('keeps the boundaries in sight and the private details one tap away', async () => {
    await open(0);
    for (const name of ['Report Ben', 'Remove connection', 'Block Ben']) expect(screen.getByRole('button', { name })).toBeOnTheScreen();
    expect(screen.queryByRole('switch', { name: 'Quiet' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Just for you/ }));
    expect(router.push).toHaveBeenCalledWith(`/just-for-you/${BEN}`);
  });
  it('changes the private details on their own page', async () => {
    params.id = BEN;
    const t = await show(<JustForYouScreen />);
    await act(async () => tick(30));
    await fireEvent.press(screen.getByRole('switch', { name: 'Quiet' }));
    await act(async () => tick(30));
    expect(t.server.calls.find((c) => c.name === 'set_connection_prefs')?.args).toMatchObject({ p_patch: { muted: true } });
  });
});

describe('names', () => {
  const HIDDEN = 'Th\u200beo';
  it('are refused when something in them can’t be seen', () => {
    expect(nameError(HIDDEN, 40)).toMatch(/can’t be seen/);
    expect(nameError('\u200b\u2060', 40, 'Please enter a name.')).toBe('Please enter a name.');
    expect(nameError('Theo  van Dijk', 40, 'x')).toBeUndefined();
  });
  it('that show nothing are no nickname at all', () => {
    expect(nameOrNull('\u200b')).toBeNull();
    expect(nameOrNull('  My   Theo ')).toBe('My Theo');
  });
  it('stop a nickname before it is saved', async () => {
    params.id = BEN;
    const t = await show(<JustForYouScreen />);
    await act(async () => tick(30));
    await fireEvent.press(screen.getByRole('button', { name: /^Nickname/ }));
    await fireEvent.changeText(screen.getByLabelText('Your name for Ben'), HIDDEN);
    expect(screen.getByRole('button', { name: 'Save nickname' })).toBeDisabled();
    expect(t.server.count('set_connection_prefs')).toBe(0);
  });
});
