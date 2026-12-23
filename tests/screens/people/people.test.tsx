import './natives';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import PeopleScreen from '@/app/(tabs)/people';
import AddPersonScreen from '@/app/add-person';
import type { RequestIn } from '@/domain/types';
import { setAppForTests } from '@/state/app';

import { show } from './render';

afterEach(() => setAppForTests(null));

const request = (patch: Partial<RequestIn> = {}): RequestIn => ({
  id: 'req-1', display_name: 'Hugo', avatar: 'otter', created_at: '2026-12-20T10:00:00Z', other_is_adult: true, ...patch,
});
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const REPLY = 'If that Note ID belongs to someone who can receive requests, they’ll see yours.';

describe('asking with a Note ID', () => {
  it.each([
    ['someone who exists', { status: 'pending', id: 'x' }],
    ['nobody', { ok: true }],
    ['someone who switched it off', null],
  ])('says the same about %s', async (_who, reply) => {
    const t = await show(<AddPersonScreen />, { replies: { request_by_note_id: reply } });
    await fireEvent.press(screen.getByText('Note ID'));
    await fireEvent.changeText(screen.getByPlaceholderText('NOTE-7K3P9M'), 'note-7k3p9m');
    await press('Send request');
    expect(await screen.findByText(REPLY)).toBeOnTheScreen();
    expect(t.server.count('request_by_note_id')).toBe(1);
  });
});

describe('who may add people', () => {
  it('gives a child no way to add someone', async () => {
    await show(<AddPersonScreen />, { band: 'child' });
    expect(screen.getByText('Your parent or guardian does this')).toBeOnTheScreen();
    expect(screen.queryByText('Make an invitation')).toBeNull();
    expect(screen.queryByText('I have a code')).toBeNull();
    expect(screen.queryByText('Note ID')).toBeNull();
  });
  it.each([['child', 0], ['teen', 1]] as const)('People for a %s', async (band, least) => {
    await show(<PeopleScreen />, { band, account: { connections: [] } });
    const ways = screen.queryAllByRole('button', { name: /add|invit/i });
    if (least) expect(ways.length).toBeGreaterThanOrEqual(least);
    else expect(ways).toHaveLength(0);
  });
  it('gives a teen codes, not Note IDs', async () => {
    await show(<AddPersonScreen />, { band: 'teen' });
    expect(screen.getByText('I have a code')).toBeOnTheScreen();
    expect(screen.queryByText('Note ID')).toBeNull();
  });
});

describe('a request to a minor', () => {
  it('says that the person is an adult and asks before accepting', async () => {
    const t = await show(<PeopleScreen />, { band: 'teen', account: { requests_in: [request()] } });
    expect(screen.getByText('Hugo is an adult')).toBeOnTheScreen();
    await press('Accept Hugo');
    expect(screen.getByText('Do you know this person in real life?')).toBeOnTheScreen();
    expect(t.server.count('accept_request')).toBe(0);
    await press('Yes, I know them');
    await waitFor(() => expect(t.server.count('accept_request')).toBe(1));
  });
  it('asks about another minor too, without the adult notice', async () => {
    const t = await show(<PeopleScreen />, { band: 'teen', account: { requests_in: [request({ other_is_adult: false })] } });
    expect(screen.queryByText('Hugo is an adult')).toBeNull();
    await press('Accept Hugo');
    expect(screen.getByText('Do you know this person in real life?')).toBeOnTheScreen();
    expect(t.server.count('accept_request')).toBe(0);
  });
  it('says when a guardian still has to agree', async () => {
    await show(<PeopleScreen />, {
      band: 'child', account: { requests_in: [request()] }, replies: { accept_request: { needs_guardian: true } },
    });
    await press('Accept Hugo');
    await press('Yes, I know them');
    expect(await screen.findByText(/Your parent or guardian needs to say yes to Hugo first/)).toBeOnTheScreen();
    expect(screen.queryByText(/^Accepted/)).toBeNull();
  });
  it('never claims a connection that may still wait for the other side', async () => {
    await show(<PeopleScreen />, { account: { requests_in: [request()] }, replies: { accept_request: { needs_guardian: false } } });
    await press('Accept Hugo');
    expect(await screen.findByText('Accepted. You can write to Hugo as soon as they’re in your people.')).toBeOnTheScreen();
  });
});
