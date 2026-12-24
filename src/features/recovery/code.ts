import { RECOVERY_CODE_LENGTH } from '@/domain/catalog';
import { RECOVERY_WAIT_DAYS } from '@/domain/limits';
import { formatDate } from '@/features/settings/format';

const groups = (code: string) => code.match(/.{1,4}/g) ?? [];

/** For the screen: two groups on a line, which still fit on a small phone at the largest text. */
export const asLines = (code: string) => groups(code).map((group, i) => `${i === 0 ? '' : i % 2 ? ' ' : '\n'}${group}`).join('');
/** For the clipboard and the file: one word that can be typed as it stands. */
export const asWord = (code: string) => groups(code).join('-');
/** For screen readers: one letter at a time, with a pause after each group. */
export const asSpoken = (code: string) => groups(code).map((group) => group.split('').join(' ')).join(', ');

/** A day comes without a time. As midnight in London it would be the day before in America. */
export const formatDay = (day: string) => formatDate(day.length === 10 ? `${day}T12:00:00` : day);
/** For the words only: whether a code works is decided by the server. */
export const sinceOrFrom = (moment: string) => `${Date.parse(moment) <= Date.now() ? 'It has worked since' : 'It works from'} ${formatDay(moment)}.`;
export const inAWeek = () => formatDate(new Date(Date.now() + RECOVERY_WAIT_DAYS * 86_400_000).toISOString());

export const recoveryFile = (code: string, worksFrom: string) => `Your recovery code for The Note

${asWord(code)}

It works from ${worksFrom}, and only once.

If you can’t open your old mailbox anymore: where you sign in, choose “I can’t reach my old email” and enter this code.

Whoever has this code and any mailbox can take over your account and read your letters. Keep it somewhere safe.
`;

/** What was typed so far, without the spaces and dashes. */
export const countTyped = (text: string) => `${text.replace(/[^0-9a-z]/gi, '').length} of ${RECOVERY_CODE_LENGTH} letters and numbers`;
