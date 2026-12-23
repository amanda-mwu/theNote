/**
 * Postgres writes 0 to 6 decimals and `+00:00`; JavaScript engines only promise 3 and `Z`.
 * Everything leaving the data layer is `YYYY-MM-DDTHH:MM:SS.sssZ`, which also sorts as text.
 */
export function toMs(iso: string): number {
  const ms = Date.parse(iso.replace(/(\.\d{3})\d+/, '$1').replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  if (Number.isNaN(ms)) throw new Error('bad timestamp');
  return ms;
}

export const toIso = (ms: number) => new Date(ms).toISOString();
export const cleanIso = (iso: string) => toIso(toMs(iso));
