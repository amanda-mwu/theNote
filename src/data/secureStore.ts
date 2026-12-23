import { Mutex } from './mutex';

/** Small values in the iOS Keychain or behind the Android Keystore. */
export interface KeyValue {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Some systems refuse values over about 2048 bytes. */
export const MAX_PART_BYTES = 1800;

function split(value: string): string[] {
  let ascii = true;
  for (let i = 0; i < value.length && ascii; i++) ascii = value.charCodeAt(i) < 128;
  const size = ascii ? MAX_PART_BYTES : MAX_PART_BYTES / 3; // a UTF-16 unit is at most 3 bytes in UTF-8
  const parts: string[] = [];
  for (let start = 0; start < value.length; ) {
    let end = Math.min(start + size, value.length);
    const last = value.charCodeAt(end - 1);
    if (end < value.length && last >= 0xd800 && last <= 0xdbff) end--; // keep surrogate pairs whole
    parts.push(value.slice(start, end));
    start = end;
  }
  return parts;
}

type Slot = 'a' | 'b';
interface Manifest { slot: Slot; parts: number; length: number }

/**
 * Stores long values (the sign-in session) as several small ones. Parts go to the unused slot and
 * the manifest switches to them last, so being killed half way leaves the old value intact.
 */
export class ChunkedStore implements KeyValue {
  private readonly queue = new Mutex();
  constructor(private readonly store: KeyValue) {}

  private async manifest(key: string): Promise<Manifest | null> {
    const raw = await this.store.get(key);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as Manifest;
      return value.slot === 'a' || value.slot === 'b' ? value : null;
    } catch {
      return null;
    }
  }

  private async clearSlot(key: string, slot: Slot, from = 0) {
    for (let i = from; (await this.store.get(`${key}.${slot}.${i}`)) !== null; i++) {
      await this.store.remove(`${key}.${slot}.${i}`);
    }
  }

  get(key: string): Promise<string | null> {
    return this.queue.run(async () => {
      const manifest = await this.manifest(key);
      if (!manifest) return null;
      let value = '';
      for (let i = 0; i < manifest.parts; i++) {
        const part = await this.store.get(`${key}.${manifest.slot}.${i}`);
        if (part === null) return null;
        value += part;
      }
      return value.length === manifest.length ? value : null;
    });
  }

  set(key: string, value: string): Promise<void> {
    return this.queue.run(async () => {
      const old = await this.manifest(key);
      const slot: Slot = old?.slot === 'a' ? 'b' : 'a';
      const parts = split(value);
      for (const [i, part] of parts.entries()) await this.store.set(`${key}.${slot}.${i}`, part);
      const next: Manifest = { slot, parts: parts.length, length: value.length };
      await this.store.set(key, JSON.stringify(next));
      await this.clearSlot(key, slot, parts.length);
      await this.clearSlot(key, slot === 'a' ? 'b' : 'a');
    });
  }

  remove(key: string): Promise<void> {
    return this.queue.run(async () => {
      await this.store.remove(key);
      await this.clearSlot(key, 'a');
      await this.clearSlot(key, 'b');
    });
  }
}
