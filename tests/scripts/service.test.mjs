// What a phone run's report tells about the test server when signing in fails (tools/ios/door.mjs, service.mjs). Everything is made up.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const tool = (name) => fileURLToPath(new URL(`../../tools/ios/${name}`, import.meta.url));
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const free = () => new Promise((done) => {
  const server = createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => done(port)); });
});

test('failed, late and given up are told; quick answers, addresses and codes are not', async () => {
  const at = mkdtempSync(join(tmpdir(), 'note-door-'));
  const logs = join(at, 'logs');
  mkdirSync(logs);
  // A sign-in service that is quick, late, broken, or never answers, as the address asks.
  const waits = { quick: 0, late: 3100, broken: 0 };
  const service = createServer((ask, reply) => {
    const kind = new URL(ask.url, 'http://service').searchParams.get('kind');
    ask.resume();
    if (kind in waits) setTimeout(() => reply.writeHead(kind === 'broken' ? 504 : 200).end('{}'), waits[kind]);
  });
  await new Promise((done) => service.listen(0, '127.0.0.1', done));
  const [door, control] = [await free(), await free()];
  const program = spawn(process.execPath, [tool('door.mjs')], {
    env: {
      ...process.env, PUBLIC_KEY: 'made-up', GOTRUE_JWT_SECRET: 'made-up', AUTH_PORT: service.address().port, REST_PORT: 1, DOOR_PORT: door, CONTROL_PORT: control,
    },
  });
  let said = '';
  program.stdout.on('data', (text) => { said += text; });
  try {
    for (let i = 0; !await fetch(`http://127.0.0.1:${control}/health`).then((r) => r.ok, () => false); i += 1) {
      assert.ok(i < 100, 'the door never opened');
      await pause(100);
    }
    const ask = (kind, more) => fetch(`http://127.0.0.1:${door}/auth/v1/otp?kind=${kind}`, { method: 'POST', body: '{}', headers: { apikey: 'made-up' }, ...more });
    const replies = await Promise.all([ask('quick'), ask('late'), ask('broken'), ask('never', { signal: AbortSignal.timeout(500) }).catch(() => ({ status: 'given up' }))]);
    assert.deepEqual(replies.map((r) => r.status), [200, 200, 504, 'given up']);
    await pause(200);
  } finally {
    program.kill();
    service.closeAllConnections();
    service.close();
  }
  writeFileSync(join(logs, 'door.log'), said);
  const broken = '{"level":"error","path":"/otp","msg":"504: timeout for somebody@example.com 12345678"}';
  writeFileSync(join(logs, 'auth.log'), ['{"level":"info","path":"/otp","status":200,"msg":"request completed"}', 'not json', 'null', broken, broken].join('\n'));
  const tell = (folder) => execFileSync(process.execPath, [tool('service.mjs'), folder], { encoding: 'utf8' });
  const report = tell(logs);
  assert.match(report, /^2 x sign-in service: \/otp \| 504: timeout for \[address\] \[number\]$/m);
  assert.match(report, /^1 x front door: late or failed: 200 \/auth\/v1\/otp after 3\.\d s$/m);
  assert.match(report, /^1 x front door: late or failed: 504 \/auth\/v1\/otp after 0\.\d s$/m);
  assert.match(report, /^1 x front door: given up: \/auth\/v1\/otp after 0\.\d s$/m);
  assert.equal(report.trim().split('\n').length, 4, report);
  assert.equal(tell(join(at, 'nothing-here')), '');
  rmSync(at, { recursive: true, force: true });
});
