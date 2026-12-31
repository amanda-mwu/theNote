// When the workflows at GitHub may start a machine that costs money while the repository is private, and what each of them may do.
// Reads the conditions out of .github/workflows and works them out as GitHub does, for every way of starting a run.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import yaml from 'js-yaml';

const folder = new URL('../../.github/workflows/', import.meta.url);
const files = Object.fromEntries(readdirSync(folder).map((name) => [name, yaml.load(readFileSync(new URL(name, folder), 'utf8'))]));
const jobs = Object.entries(files).flatMap(([file, { jobs: all }]) => Object.entries(all).map(([name, job]) => ({ file, name, job })));

/** One `${{ }}`: names are looked up, == compares loosely as GitHub does, the rest means the same in JavaScript. */
function work(expression, context) {
  const code = expression.trim().replace(/^\$\{\{([\s\S]*)\}\}$/, '$1')
    .replace(/'[^']*'|[a-z_][\w.-]*(\()?/gi, (word, call) => (word[0] === "'" || call || ['true', 'false'].includes(word) ? word : `get('${word}')`));
  const get = (path) => path.split('.').reduce((at, key) => at?.[key], context) ?? null;
  const contains = (text, part) => String(text ?? '').toLowerCase().includes(part.toLowerCase());
  return new Function('get', 'contains', 'cancelled', `return ${code}`)(get, contains, () => context.cancelled ?? false);
}
const fill = (text, context) => text.replace(/\$\{\{[\s\S]*?\}\}/g, (one) => work(one, context));

/** The jobs that cost money: all but the small one that asks and the one that publishes. */
const phonesOf = (file) => Object.keys(files[file].jobs).filter((name) => !['now', 'publish'].includes(name));
/** What starts in one try of a run. `told` is what the run heard about "private" when it began, `is` what is true now. `kept`: "Re-run failed jobs". */
function start(file, { event = 'push', told = 'public', is = told, tick = false, store, only, text = 'words', attempt = 1, kept = false }, name = phonesOf(file)[0]) {
  const { jobs: { now, ...others }, concurrency } = files[file];
  const [phone, job] = [name, others[name]];
  const github = {
    event_name: event, run_attempt: String(attempt), run_id: '77',
    event: { repository: { private: told === 'private' }, ...(event === 'push' && { head_commit: { message: text } }) },
  };
  const context = { github, inputs: event === 'push' ? {} : { use_included_minutes: tick, store_pictures: store ?? false, ...(only && { [`only_${only}`]: true }) } };
  const group = fill(concurrency.group, context);
  const asked = kept || Boolean(work(now.if, context));
  context.needs = { now: { outputs: asked ? { visibility: is, attempt: kept ? '1' : fill(now.outputs.attempt, context), mac: now.outputs.mac && fill(now.outputs.mac, context) } : {} } };
  // A job whose `needs` was left out is left out itself.
  const machine = asked && Boolean(work(job.if, context));
  const limit = typeof job['timeout-minutes'] === 'number' ? job['timeout-minutes'] : work(job['timeout-minutes'], context);
  return { asked: asked && !kept, machine, on: fill(job['runs-on'], context), limit, group, phone, job, context, store: job.env.STORE && fill(job.env.STORE, context) };
}

const hand = { event: 'workflow_dispatch' };
const PHONES = ['ios.yml', 'android.yml', 'widget-ios.yml'];
// The widget is developed on a branch of its own.
const branchOf = (file) => (file === 'widget-ios.yml' ? 'feature/home-screen-widget' : 'main');
const table = [
  // what happens, how it is started, the small machine that asks, the Mac or emulator
  ['public, push', {}, true, true],
  ['public, by hand', hand, true, true],
  ['public, by hand, box ticked', { ...hand, tick: true }, true, true],
  ['public, all jobs again', { attempt: 2 }, true, true],
  ['public, failed jobs again', { attempt: 2, kept: true }, false, false],
  ['private, push', { told: 'private' }, false, false],
  ['private, push again', { told: 'private', attempt: 2 }, false, false],
  ['private, by hand, box not ticked', { ...hand, told: 'private' }, false, false],
  ['private, by hand, box ticked', { ...hand, told: 'private', tick: true }, true, true],
  ['private, the ticked run again', { ...hand, told: 'private', tick: true, attempt: 2 }, true, false],
  ['private, its failed jobs again', { ...hand, told: 'private', tick: true, attempt: 2, kept: true }, false, false],
  ['private now, a push from public days again', { is: 'private', attempt: 2 }, true, false],
  ['private now, its failed jobs again', { is: 'private', attempt: 2, kept: true }, false, false],
  ['private now, a run by hand from public days again', { ...hand, is: 'private', tick: true, attempt: 2 }, true, false],
  ['private since a moment ago, push', { is: 'private' }, true, false],
  ['private since a moment ago, by hand, box not ticked', { ...hand, is: 'private' }, true, false],
  ['GitHub gave no answer', { is: '' }, true, false],
];
for (const file of PHONES) {
  for (const [name, how, asked, machine] of table) {
    test(`${file}: ${name}: ${machine ? 'starts' : 'does not start'}`, () => {
      for (const phone of phonesOf(file)) {
        const run = start(file, how, phone);
        assert.deepEqual({ asked: run.asked, machine: run.machine }, { asked, machine }, phone);
      }
    });
  }
  test(`${file}: a run that does nothing stops no other; one that does replaces the last`, () => {
    assert.equal(start(file, {}).group, start(file, { ...hand, told: 'private', tick: true }).group);
    for (const how of [{ told: 'private' }, { ...hand, told: 'private' }]) assert.match(start(file, how).group, /-77$/);
  });
  test(`${file}: by hand the answer is no unless somebody says yes, and nothing else starts it`, () => {
    const { on } = files[file];
    assert.deepEqual(Object.keys(on).sort(), ['push', 'workflow_dispatch']);
    assert.deepEqual(on.push.branches, [branchOf(file)]);
    for (const input of Object.values(on.workflow_dispatch.inputs)) assert.deepEqual([input.type, input.default], ['boolean', false]);
    assert.match(on.workflow_dispatch.inputs.use_included_minutes.description, /private.*included minutes.*\$/);
  });
}

// Windows has a bash of its own that is not the one of Git.
const bash = process.platform === 'win32' ? join(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), '../../../bin/bash.exe') : 'bash';
/** Whether the first step on the machine lets the job go on, when GitHub answers this by then. No answer: gh fails. */
function goesOn({ job, context }, answer) {
  const [{ run, env }] = job.steps;
  const gh = answer === undefined ? 'gh() { return 1; }' : `gh() { [ "$*" = "api repos/o/r --jq .visibility" ] && echo "${answer}"; }`;
  const { status, error } = spawnSync(bash, ['-e', '-c', `${gh}\n${run}`], {
    env: { ...process.env, GITHUB_REPOSITORY: 'o/r', ...Object.fromEntries(Object.entries(env).map(([name, value]) => [name, fill(value, context)])) },
  });
  assert.ifError(error);
  return status === 0;
}
for (const file of PHONES) {
  for (const phone of phonesOf(file)) test(`${file} ${phone}: a job that waited asks again, and ends at once when it may not go on`, () => {
    const [push, unticked, ticked, again] = [{}, hand, { ...hand, tick: true }, { ...hand, tick: true, attempt: 2 }].map((how) => start(file, how, phone));
    for (const run of [push, unticked, ticked, again]) assert.equal(goesOn(run, 'public'), true);
    for (const run of [push, unticked, again]) assert.equal(goesOn(run, 'private'), false);
    assert.equal(goesOn(ticked, 'private'), true);
    for (const run of [push, ticked]) for (const answer of [undefined, '', 'internal']) assert.equal(goesOn(run, answer), false);
    // Nothing comes before it, and no later step runs in spite of it.
    const [first, ...rest] = push.job.steps;
    assert.equal(first.id, 'allowed');
    assert.deepEqual([first.if, first['continue-on-error']], [undefined, undefined]);
    for (const step of rest) if (/always|cancelled|failure/.test(step.if ?? '')) assert.equal(step.if, "${{ always() && steps.allowed.outcome == 'success' }}");
  });
}

test('the store pictures: by the text of a commit or by choice', () => {
  assert.equal(start('ios.yml', {}).store, 'false');
  assert.equal(start('ios.yml', { text: "New icon\n\nstore pictures $(exit 1) '" }).store, 'true');
  assert.equal(start('ios.yml', hand).store, 'false');
  assert.equal(start('ios.yml', { ...hand, store: true }).store, 'true');
});

/** Which stages of the widget a run gets, as its first job works them out. GitHub may not answer: then `is` is ''. */
function stagesOf(how) {
  const { context } = start('widget-ios.yml', how);
  const [{ run, env }] = files['widget-ios.yml'].jobs.now.steps;
  const { status, stdout } = spawnSync(bash, ['-e', '-c', `gh() { echo "${how.is ?? how.told ?? 'public'}"; }\nGITHUB_OUTPUT=/dev/null\n${run}`], {
    encoding: 'utf8', env: { ...process.env, GITHUB_REPOSITORY: 'o/r', ...Object.fromEntries(Object.entries(env).map(([name, value]) => [name, String(fill(value, context) ?? '').replace(/^null$/, '')])) },
  });
  assert.equal(status, 0);
  return JSON.parse(/^stages=(.*)$/m.exec(stdout)[1]);
}
test('widget-ios.yml: all stages side by side, one when somebody asks for it, and only one at a time while a Mac costs money', () => {
  assert.deepEqual(stagesOf({}), ['pictures', 'app', 'ended']);
  assert.deepEqual(stagesOf({ text: "Fix\n\nwidget only ended $(exit 1) '" }), ['ended']);
  assert.deepEqual(stagesOf({ ...hand, only: 'pictures' }), ['pictures']);
  for (const is of ['private', '', 'internal']) assert.deepEqual(stagesOf({ ...hand, is, tick: true }), ['app']);
  assert.deepEqual(stagesOf({ ...hand, told: 'private', tick: true, only: 'ended' }), ['ended']);
  const { stage } = files['widget-ios.yml'].jobs;
  assert.equal(stage.strategy['fail-fast'], false);
  assert.deepEqual(Object.keys(stage.strategy.matrix), ['stage']);
});

test('widget-ios.yml on Intel Macs: only by the text of a push, beside the other run, everything made for that chip', () => {
  const wish = { text: "Fix\n\nwidget on intel, widget only app $(exit 1) '" };
  assert.deepEqual(stagesOf(wish), ['app']);
  for (const phone of phonesOf('widget-ios.yml')) {
    const on = (how) => start('widget-ios.yml', how, phone).on;
    assert.equal(on(wish), 'macos-26-intel', phone);
    for (const how of [{}, { text: 'widget only app' }, { text: 'macos-26-xlarge' }, hand, { ...hand, told: 'private', tick: true }]) assert.equal(on(how), 'macos-26', phone);
    // The same questions before it starts. While the repository is private nothing starts it.
    for (const change of [{ told: 'private' }, { is: 'private' }, { is: '' }, { attempt: 2, kept: true }]) assert.equal(start('widget-ios.yml', { ...wish, ...change }, phone).machine, false);
    assert.equal(goesOn(start('widget-ios.yml', wish, phone), 'private'), false);
    // Slower, so it has longer, also each step, and the script counts by the same limit.
    const [usual, intel] = [{}, wish].map((how) => start('widget-ios.yml', how, phone));
    assert.ok(intel.limit > usual.limit);
    if (phone === 'stage') assert.equal(fill(intel.job.env.JOB_MINUTES, intel.context), String(intel.limit));
    for (const { 'timeout-minutes': limit } of intel.job.steps) {
      if (typeof limit === 'string') assert.ok(work(limit, intel.context) > work(limit, usual.context) && work(limit, intel.context) < intel.limit, limit);
    }
  }
  const [usual, intel] = [{}, wish].map((how) => start('widget-ios.yml', how));
  assert.notEqual(intel.group, usual.group);
  assert.equal(intel.group, start('widget-ios.yml', { text: 'widget on intel' }).group);
  assert.deepEqual([usual, intel].map(({ job, context }) => fill(job.env.CHIP, context)), ['arm64', 'x86_64']);
  // Nothing in a script names a chip by itself, except where Java lies on each.
  for (const phone of phonesOf('widget-ios.yml')) {
    for (const { run = '' } of files['widget-ios.yml'].jobs[phone].steps) assert.doesNotMatch(run.replace(/JAVA_HOME_21_\w+/g, ''), /arm64|x86_64/);
  }
});

test('what a run by hand can cost at most is what its box says', () => {
  const price = { 'macos-26': 0.062, 'macos-26-intel': 0.062, 'ubuntu-24.04': 0.006, 'ubuntu-latest': 0.006 };
  const cost = (file) => {
    const how = { ...hand, told: 'private', tick: true };
    return Object.entries(files[file].jobs).reduce((sum, [name, job]) => {
      const { limit: minutes, on } = phonesOf(file).includes(name) ? start(file, how, name) : { limit: job['timeout-minutes'], on: job['runs-on'] };
      return sum + price[on] * minutes * (job.strategy ? stagesOf(how).length : 1);
    }, 0);
  };
  for (const file of PHONES) {
    const said = /at most \$([\d.]+) /.exec(files[file].on.workflow_dispatch.inputs.use_included_minutes.description)[1];
    assert.equal(said, cost(file).toFixed(2));
  }
  assert.ok(2 * cost('ios.yml') + cost('android.yml') < 12);
  assert.equal(start('ios.yml', {}).limit, 145);
  // Together no longer than the one job it was before.
  const minutes = (how) => phonesOf('widget-ios.yml').map((phone) => start('widget-ios.yml', how, phone).limit);
  assert.deepEqual(minutes({}), [60, 85]);
  assert.deepEqual(minutes({ ...hand, told: 'private', tick: true }), [25, 50]);
  // The script counts its time by the same limit.
  for (const how of [{}, { ...hand, told: 'private', tick: true }]) {
    const { limit, job, context } = start('widget-ios.yml', how, 'stage');
    assert.equal(fill(job.env.JOB_MINUTES, context), String(limit));
  }
});

test('what starts anything at all: no clock, no other workflow than these, and a push only on main or on the branch of the widget', () => {
  const starts = Object.fromEntries(Object.entries(files).map(([file, { on }]) => [file, Object.keys(on).sort().join()]));
  assert.deepEqual(starts, {
    'android.yml': 'push,workflow_dispatch', 'ci.yml': 'push,workflow_dispatch', 'ios-again.yml': 'workflow_run', 'ios.yml': 'push,workflow_dispatch', 'repository-scan.yml': 'pull_request,push',
    'widget-ios.yml': 'push,workflow_dispatch',
  });
  for (const [file, { on }] of Object.entries(files)) if (on.push) assert.deepEqual(on.push.branches, [branchOf(file)], file);
  // Each stops only runs of its own.
  assert.equal(new Set(PHONES.map((file) => start(file, {}).group)).size, PHONES.length);
});

test('a finished app from the cache is used only for the same sources, and a change of them starts the phones', () => {
  const keys = {};
  for (const file of PHONES) {
    const { on, jobs: all } = files[file];
    const { steps } = all[phonesOf(file)[0]];
    keys[file] = steps.find((step) => step.id === 'built').with.key;
    const sources = [...keys[file].matchAll(/'([^']+)'/g)].map(([, name]) => name);
    for (const name of ['src/**', 'plugins/**', 'modules/**', 'app.config.ts', 'babel.config.js', 'metro.config.js', 'package.json', 'package-lock.json']) assert.ok(sources.includes(name), `${file} ${name}`);
    for (const name of sources) assert.ok(on.push.paths.includes(name), `${file} ${name}`);
  }
  // Not the same app: the one for the widget is built to look every few minutes. Neither may ever use what the other has built.
  const chip = (text, on) => { const { job, context } = start('widget-ios.yml', { text: on }); return text.replace('${{ env.CHIP }}', fill(job.env.CHIP, context)); };
  const kind = (file, on = '') => chip(keys[file], on).split('${{')[0];
  const { build, stage } = files['widget-ios.yml'].jobs;
  assert.deepEqual([kind('ios.yml'), kind('widget-ios.yml')], ['ios-arm64-', `ios-arm64-look${build.env.MAILBOX_LOOK_MINUTES}-`]);
  assert.equal(kind('widget-ios.yml', 'widget on intel'), `ios-x86_64-look${build.env.MAILBOX_LOOK_MINUTES}-`);
  assert.match(build.steps.find((step) => step.id === 'hands').with.key, /^ios-\$\{\{ env\.CHIP \}\}-hands-/);
  assert.equal(stage.env.MAILBOX_LOOK_MINUTES, build.env.MAILBOX_LOOK_MINUTES);
  for (const [file, content] of Object.entries(files)) {
    if (file !== 'widget-ios.yml') assert.ok(!JSON.stringify(content).includes('MAILBOX_LOOK_MINUTES'), `${file} may not change how often the widget asks`);
  }
  // It is kept before any step that can still fail, and the stages take that one and no other.
  const names = build.steps.map((step) => step.name ?? step.uses.split('@')[0]);
  assert.equal(names[names.indexOf('Build without signing') + 1], 'actions/cache/save');
  assert.deepEqual(stage.steps.filter((step) => step.uses?.startsWith('actions/cache/')).map((step) => [step.with.key, step.with['fail-on-cache-miss']]),
    [['${{ needs.build.outputs.app }}', true], ['${{ needs.build.outputs.hands }}', true]]);
});

test('ios-again.yml: never while private, never when repeated itself, only for the newest commit and not for ever', () => {
  const runs = (change = {}, { hidden = false, attempt = 1 } = {}) => Boolean(work(files['ios-again.yml'].jobs.again.if, { github: {
    sha: 'a', run_attempt: String(attempt), event: { repository: { private: hidden }, workflow_run: { conclusion: 'failure', head_sha: 'a', run_attempt: 1, ...change } },
  } }));
  assert.equal(runs(), true);
  assert.equal(runs({}, { hidden: true }), false);
  assert.equal(runs({}, { attempt: 2 }), false);
  for (const change of [{ conclusion: 'success' }, { conclusion: 'cancelled' }, { head_sha: 'b' }, { run_attempt: 8 }]) assert.equal(runs(change), false);
});

test('every job: a standard machine, a time limit, and only the rights it needs', () => {
  const rights = { 'ios.yml publish': { contents: 'write' }, 'android.yml publish': { contents: 'write' }, 'ios-again.yml again': { actions: 'write' }, 'widget-ios.yml publish': { contents: 'write' } };
  for (const { file, name, job } of jobs) {
    const which = `${file} ${name}`;
    // "-large" and "-xlarge" always cost money, also while the repository is public. A choice is only between names that stand in the file.
    const names = job['runs-on'] === '${{ needs.now.outputs.mac }}' ? files[file].jobs.now.outputs.mac.match(/(?<=(&&|\|\|) ')[^']+/g) : [job['runs-on']];
    for (const one of names) assert.ok(['ubuntu-latest', 'ubuntu-24.04', 'macos-26', 'macos-26-intel'].includes(one), `${which} ${one}`);
    assert.ok(names.length > 0, which);
    assert.ok(job['timeout-minutes'], `${which} has no limit`);
    const may = job.permissions ?? files[file].permissions;
    if (rights[which]) assert.deepEqual(may, rights[which]);
    else assert.ok(may && Object.entries(may).every(([what, how]) => what === 'contents' && how === 'read'), which);
  }
});

test('no machine that always costs money is named anywhere but in a comment', () => {
  for (const name of Object.keys(files)) assert.doesNotMatch(JSON.stringify(files[name]), /macos-[\w.]+-x?large/, name);
});

test('every step: pinned by commit, no expression inside a script, no token left behind', () => {
  for (const { file, name, job } of jobs) {
    for (const { uses, run = '', with: options } of job.steps) {
      if (uses) assert.match(uses, /@[0-9a-f]{40}$/, file);
      assert.ok(!run.includes('${{'), `${file} ${name}: hand it over with env`);
      if (uses?.startsWith('actions/checkout@') && name !== 'publish') assert.equal(options?.['persist-credentials'], false, `${file} ${name}`);
    }
  }
  for (const [file, { on }] of Object.entries(files)) assert.ok(!('pull_request_target' in on), file);
});

test('repository-scan.yml: every push and every pull request, the whole history, a fixed scanner, and nothing handed to it', () => {
  const { on, permissions, jobs: { scan } } = files['repository-scan.yml'];
  assert.deepEqual(on, { push: { branches: ['main'] }, pull_request: null });
  assert.deepEqual(permissions, { contents: 'read' });
  assert.deepEqual(Object.keys(scan).sort(), ['runs-on', 'steps', 'timeout-minutes']);
  assert.equal(scan.steps.length, 2);
  const [checkout, scanner] = scan.steps;
  assert.deepEqual(checkout.with, { 'fetch-depth': 0, 'persist-credentials': false });
  assert.deepEqual(Object.keys(scanner).sort(), ['env', 'run']);
  assert.match(scanner.run, /gitleaks:v\d+\.\d+\.\d+@sha256:[0-9a-f]{64} \\\n +git \/repo /);
  // What is in the repository cannot silence it. Exceptions have to be made here, too: only with all four parts, the first a whole commit.
  assert.deepEqual(scanner.env, { KNOWN: 'dd5b0f2838836a060d3b7973646f68e686e516f2:tools/ios/backend.sh:generic-api-key:45' });
  assert.match(scanner.env.KNOWN, /^[0-9a-f]{40}:[^:\s]+:[^:\s]+:\d+$/);
  assert.ok(scanner.run.includes(`printf '%s\\n' "$KNOWN" > "$RUNNER_TEMP/known.txt"\n`));
  assert.match(scanner.run, / --gitleaks-ignore-path \/known\.txt /);
  // It always reads its own files in /repo, too. So only the history is there.
  assert.deepEqual(scanner.run.match(/-v "[^"]+"/g), ['-v "$PWD/.git:/repo/.git:ro"', '-v "$RUNNER_TEMP/known.txt:/known.txt:ro"']);
  assert.match(scanner.run, / -e GIT_ATTR_SOURCE=4b825dc642cb6eb9a060e54bf8d69288fbee4904 /);
  assert.match(scanner.run, / --ignore-gitleaks-allow /);
  assert.match(scanner.run, /--log-opts="--full-history --all --diff-filter=uxdb --diff-merges=first-parent"/);
  for (const name of ['.gitleaks.toml', '.gitleaksignore']) assert.ok(!existsSync(new URL(`../../${name}`, folder)), name);
  assert.doesNotMatch(scanner.run, /--exit-code/);
  // The scanner calls a history it could not read clean.
  assert.match(scanner.run, /^set -o pipefail\n/);
  assert.match(scanner.run, /if grep -q ' ERR ' .* \|\| ! grep -qE ' \[1-9\]\[0-9\]\* commits scanned' .*; then\n.*exit 1\n/);
});
