const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');

/**
 * Adds every failure to `test-results/failed-tests.log`, so that one that never comes back still has a name. Files that
 * changed while the tests ran are listed too: someone else's half-finished edit looks exactly like an unreliable test.
 */
module.exports = class Failures {
  constructor({ rootDir, seed, randomize, maxWorkers }) {
    this.rootDir = rootDir;
    this.run = `workers ${maxWorkers}, seed ${seed}${randomize ? ', random order' : ''}`;
  }

  changedSince(start) {
    return ['src', 'tests'].flatMap((folder) =>
      fs.readdirSync(path.join(this.rootDir, folder), { recursive: true, withFileTypes: true })
        .filter((file) => file.isFile())
        .map((file) => path.join(file.parentPath, file.name))
        .filter((file) => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs > start)
        .map((file) => path.relative(this.rootDir, file)));
  }

  onRunComplete(_contexts, { startTime, testResults }) {
    const failed = testResults.flatMap(({ testFilePath, failureMessage, testResults: tests }) => {
      const names = tests
        .filter((test) => test.status === 'failed')
        .map((test) => [`${test.fullName} (${test.duration ?? '?'} ms)`, test.failureMessages.join('\n')]);
      if (failureMessage && !names.length) names.push(['the file itself', failureMessage]);
      const file = path.relative(this.rootDir, testFilePath);
      return names.map(([name, why]) => `${file}: ${name}\n${stripVTControlCharacters(why).slice(0, 1500)}\n`);
    });
    if (!failed.length) return;
    const log = path.join(this.rootDir, 'test-results', 'failed-tests.log');
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.appendFileSync(log, [
      `==== ${new Date(startTime).toISOString()}, ${this.run}, time zone ${Intl.DateTimeFormat().resolvedOptions().timeZone}`,
      `changed meanwhile: ${this.changedSince(startTime).join(', ') || 'nothing'}`, ...failed, '',
    ].join('\n'));
    process.stdout.write(`\nKept in ${log}\n`);
  }
};
