import { CODE_ALPHABET, INVITE_CODE_LENGTH, NOTE_ID_PATTERN } from '@/domain/catalog';

const allowed = new RegExp(`^[${CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`);

export const inviteLink = (code: string) => `thenote://invite/${code}`;

/** Two groups of five are easier to read out loud. */
export const groupCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;

/** Accepts a typed code, a pasted link or the whole message around it. Null when it cannot be an invitation code. */
export function readInviteCode(text: string): string | null {
  const code = (/\/invite\/([0-9a-z-]+)/i.exec(text)?.[1] ?? text).toUpperCase().replace(/[^0-9A-Z]/g, '');
  return allowed.test(code) ? code : null;
}

/** Accepts `note-7k3p9m`, `7K3P9M` or with spaces. Null when it cannot be a Note ID. */
export function readNoteId(text: string): string | null {
  const bare = text.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^NOTE(?=.{6}$)/, '');
  const id = `NOTE-${bare}`;
  return NOTE_ID_PATTERN.test(id) ? id : null;
}
