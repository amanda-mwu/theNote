/** A name someone recognizes. The apps identify themselves only through their system's network library. */
export function deviceName(userAgent: string | null): string {
  const agent = userAgent ?? '';
  if (/iPad/i.test(agent)) return 'iPad';
  if (/iPhone/i.test(agent)) return 'iPhone';
  if (/CFNetwork|Darwin/i.test(agent)) return 'iPhone or iPad';
  if (/Android|okhttp/i.test(agent)) return 'Android device';
  if (/Windows/i.test(agent)) return 'Windows computer';
  if (/Macintosh|Mac OS/i.test(agent)) return 'Mac';
  if (/Linux|CrOS/i.test(agent)) return 'Computer';
  return 'Unknown device';
}
