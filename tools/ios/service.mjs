// What the test server says about signing in, for a report that is published: errors of the sign-in service, and answers at the front door that
// failed or took long. Never an address or a code.
//   node tools/ios/service.mjs LOGS
import { readFileSync } from 'node:fs';

const lines = (name) => { try { return readFileSync(`${process.argv[2]}/${name}.log`, 'utf8').split('\n'); } catch { return []; } };
const clean = (text) => text.replace(/\S+@\S+/g, '[address]').replace(/\d{6,}/g, '[number]').slice(0, 300);
const found = new Map();
const add = (text) => found.set(text, (found.get(text) ?? 0) + 1);
for (const line of lines('auth')) {
  let said; try { said = JSON.parse(line); } catch { continue; }
  if (said?.level === 'error' || said?.status >= 500) add(clean(`sign-in service: ${[said.path, said.status, said.msg, said.error].filter(Boolean).join(' | ')}`));
}
for (const line of lines('door')) if (/^(late or failed|given up): /.test(line)) add(clean(`front door: ${line}`));
for (const [text, times] of [...found].slice(0, 12)) console.log(`${times} x ${text}`);
