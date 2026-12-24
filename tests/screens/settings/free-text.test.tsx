/** Words that go to the safety team: an invisible character must never get them refused. */
import { params } from '../people/natives';

import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import ReportScreen from '@/app/report';
import { ERROR_TEXT } from '@/domain/errors';
import { Appeal } from '@/features/start/Appeal';
import { setAppForTests } from '@/state/app';

import { BEN } from '../../data/helpers';
import { press, show } from '../people/render';

// The place holder of a pasted picture, two old line breaks, a control character and half an emoji.
const PASTED = ' He wrote\ufffc\u000bthis\u0085again\u0007 and again\ud83d ';
const CLEAN = 'He wrote\nthis\nagain and again';
const PICTURE = `look: data:image/png;base64,${'iVBORw0KGgo'.repeat(4)}`;

beforeEach(() => void (params.person = BEN));
afterEach(() => {
  delete params.person;
  setAppForTests(null);
});

const FIELDS = [
  ['a report', 'Anything we should know? (optional)', 'Send report', 'report', 'p_details', <ReportScreen key="report" />],
  ['an appeal', 'Your message', 'Send', 'submit_appeal', 'p_text', <Appeal key="appeal" helper="" />],
] as const;

describe.each(FIELDS)('%s', (what, label, button, rpc, argument, element) => {
  async function open() {
    const sent: Record<string, unknown>[] = [];
    await show(element, { replies: { [rpc]: (args: Record<string, unknown>) => void sent.push(args) } });
    if (what === 'a report') await fireEvent.press(screen.getAllByRole('radio')[0]!);
    return sent;
  }
  it('is sent without characters that the server refuses', async () => {
    const sent = await open();
    await fireEvent.changeText(screen.getByLabelText(label), PASTED);
    await press(button);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]![argument]).toBe(CLEAN);
  });
  it('says why a file written out as text is not sent', async () => {
    const sent = await open();
    await fireEvent.changeText(screen.getByLabelText(label), PICTURE);
    expect(screen.getByText(ERROR_TEXT.text_only)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: button })).toBeDisabled();
    expect(sent).toEqual([]);
  });
});

it('a report whose details show nothing is sent without them', async () => {
  const sent: Record<string, unknown>[] = [];
  await show(<ReportScreen />, { replies: { report: (args: Record<string, unknown>) => void sent.push(args) } });
  await fireEvent.press(screen.getAllByRole('radio')[0]!);
  await fireEvent.changeText(screen.getByLabelText('Anything we should know? (optional)'), ' \u200b\ufe0f ');
  await press('Send report');
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]!.p_details).toBe('');
});
