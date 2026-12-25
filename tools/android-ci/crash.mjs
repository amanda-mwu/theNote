// The last crash of the app, from the phone's crash log: kind, thread and the way through the code, nothing else.
//   adb logcat -b crash -d -v threadtime | node tools/android-ci/crash.mjs APP_ID
// Anybody may read the result. So nothing is taken out of the text; only what is known to be harmless is put in. A crash log also holds messages,
// registers and the memory around them, and any of these may hold a letter, a code or a token.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FRAMES = 40;
const name = (text) => (/^[\w .:/@-]{1,40}$/.test(text) ? text : '?');

/** One crash of native code, as `debuggerd` writes it. */
function native(lines, app) {
  const [, thread, process] = lines.map((line) => /^pid: \d+, tid: \d+, name: (.*?)\s+>>> (\S+) <<<$/.exec(line)).find(Boolean) ?? [];
  if (process !== app) return null;
  const [, signal = '?', code = '?'] = lines.map((line) => /^signal \d+ \((SIG[A-Z0-9]+)\), code -?\d+ \(([A-Z_]+)/.exec(line)).find(Boolean) ?? [];
  const frames = [];
  for (const line of lines.slice(lines.indexOf('backtrace:') + 1)) {
    const frame = /^\s*#(\d+) pc ([0-9a-f]+)\s+(.*)$/.exec(line);
    if (!frame) break;
    const [, number, at, rest] = frame;
    const file = /^\S*?([\w.+-]+)(?= |$)/.exec(rest)?.[1] ?? '?';
    const code = /\(([\w:<>~$., *&()[\]-]+\+\d+)\)/.exec(rest.replace(/\(offset 0x[0-9a-f]+\)/, ''))?.[1] ?? '';
    frames.push(`  #${number} 0x${at.replace(/^0+(?=.)/, '')} ${file} ${code}`.trimEnd());
  }
  return [`${signal} (${code}) in ${app}, thread ${name(thread)}`, ...(lines.includes('backtrace:') ? frames.slice(0, FRAMES) : [])];
}

/** One crash of Java or Kotlin code. What the exception says is left out: it may quote anything. */
function java(lines, app) {
  if (!lines.some((line) => line.startsWith(`Process: ${app}, PID: `))) return null;
  const found = [`Exception in ${app}, thread ${name(lines[0].slice('FATAL EXCEPTION: '.length))}`];
  for (const line of lines.slice(1)) {
    const kind = /^(Caused by: )?((?:[a-z]\w*\.)+[A-Z][\w$]*(?:Exception|Error))(?=:|$)/.exec(line);
    const frame = /^\s+at ([\w$]+(?:\.[\w$<>]+)+)\(([\w$]+\.(?:java|kt):\d+|SourceFile:\d+|Unknown Source:\d+|Native Method)\)$/.exec(line);
    if (kind) found.push(`${kind[1] ?? ''}${kind[2]}`);
    if (frame) found.push(`  at ${frame[1]} (${frame[2]})`);
  }
  return found.slice(0, FRAMES + 1);
}

/** The lines about the last crash of `app` in the text of the crash log; none if there is no such crash. */
export function lastCrash(text, app) {
  const crashes = [], open = {};
  let short = [];
  for (const line of text.split(/\r?\n/)) {
    const [, tag, said] = /^\S+ \S+\s+\d+\s+\d+ [A-Z] (\S+)\s*: (.*)$/.exec(line) ?? [];
    if (tag === 'DEBUG' || tag === 'AndroidRuntime') {
      if (said.startsWith(tag === 'DEBUG' ? '*** *** ***' : 'FATAL EXCEPTION: ')) crashes.push(open[tag] = { read: tag === 'DEBUG' ? native : java, lines: [] });
      open[tag]?.lines.push(said);
    }
    // The first word of a native crash. It counts only when the phone never wrote the rest, and holds the last 15 letters of the app's name.
    const fatal = tag === 'libc' && /^Fatal signal \d+ \((SIG[A-Z0-9]+)\), code -?\d+ \(([A-Z_]+).* in tid \d+ \((.*?)\), pid \d+ \((.*)\)$/.exec(said);
    if (fatal && fatal[4] === app.slice(-15)) short = [`${fatal[1]} (${fatal[2]}) in ${app}, thread ${name(fatal[3])}`, '  The phone wrote no more about it.'];
  }
  return crashes.map(({ read, lines }) => read(lines, app)).findLast(Boolean) ?? short;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const lines = lastCrash(readFileSync(0, 'utf8'), process.argv[2]);
  if (lines.length > 0) console.log(lines.join('\n'));
}
