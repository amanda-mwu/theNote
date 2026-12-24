import { config } from '@/data';
import { publicConfigProblems } from '@/data/env';
import { CODE_ALPHABET, INVITE_CODE_LENGTH, NOTE_ID_PATTERN } from '@/domain/catalog';

const allowed = new RegExp(`^[${CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`);

/**
 * Whether any phone anywhere can open the site: https, and neither a home address nor a bare number, whose certificate
 * only prepared phones would trust.
 */
const siteIsPublic = (url: string) =>
  !publicConfigProblems({ EXPO_PUBLIC_SITE_URL: url }, true).some((p) => p.startsWith('EXPO_PUBLIC_SITE_URL')) && !/^https:\/\/[\d.]+(?=[:/]|$)/i.test(url);

/**
 * What is shared and shown as a picture. The page of the site opens on every phone, with or without the app; the code
 * stands after the #, which browsers never send. Without a public site it is the app's own link, which needs the app.
 */
export const inviteLink = (code: string) =>
  siteIsPublic(config.siteUrl) ? `${config.siteUrl}/invite.html#${code}` : `thenote://invite/${code}`;

/** Two groups of five are easier to read out loud. */
export const groupCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;

/** Accepts a typed code, a pasted link of either kind or the whole message around it. Null when it cannot be an invitation code. */
export function readInviteCode(text: string): string | null {
  const code = (/\/invite(?:\/|(?:\.html)?(?:\?[^#\s]*)?#)([0-9a-z-]+)/i.exec(text)?.[1] ?? text).toUpperCase().replace(/[^0-9A-Z]/g, '');
  return allowed.test(code) ? code : null;
}

/** Accepts `note-7k3p9m`, `7K3P9M` or with spaces. Null when it cannot be a Note ID. */
export function readNoteId(text: string): string | null {
  const bare = text.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^NOTE(?=.{6}$)/, '');
  const id = `NOTE-${bare}`;
  return NOTE_ID_PATTERN.test(id) ? id : null;
}
