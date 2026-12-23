const parts = (version: string | null | undefined) =>
  /^\d+\.\d+\.\d+$/.test(version ?? '') ? version!.split('.').map(Number) : null;

/** Compares by number: 1.10.0 is newer than 1.9.0. A missing or strange version never locks anybody out. */
export function isOlder(version: string | null | undefined, minimum: string | null | undefined): boolean {
  const [own, needed] = [parts(version), parts(minimum)];
  if (!own || !needed) return false;
  const at = own.findIndex((n, i) => n !== needed[i]);
  return at !== -1 && own[at]! < needed[at]!;
}
