// The encrypted door of the home pilot: every check says yes to a good server and no to a bad one. Needs no Docker.
//   node --test "tests/pilot/*.test.mjs"
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { createServer as createTlsServer } from 'node:tls';
import {
  ask, authorityFits, doorProblems, isOpen, makeAuthority, makeServerCertificate, RENEW_DAYS, SERVER_DAYS, serverCertificateFits, unexpectedDoors,
} from '../../tools/pilot/tls.mjs';

const DAY = 86400_000;
const HERE = '127.0.0.1';
const ours = makeAuthority('The Note pilot test');
const pair = makeServerCertificate(ours, ['192.168.1.20', HERE]);

/** Speaks TLS with `options`; what plain HTTP gets back is `plain`, or nothing. */
async function server(t, options = {}, plain = '') {
  const secure = createTlsServer({ key: pair.key, cert: pair.cert, ...options }, (socket) => {
    socket.on('error', () => {}).once('data', () => socket.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'));
  }).on('tlsClientError', () => {});
  const door = createServer((socket) => {
    socket.on('error', () => {}).once('data', (first) => {
      if (first[0] !== 0x16) return socket.end(plain);
      socket.pause();
      socket.unshift(first);
      secure.emit('connection', socket);
    });
  });
  door.listen(0, HERE);
  await once(door, 'listening');
  t.after(() => door.close());
  return door.address().port;
}

test('a good door has no problems, and answers whoever knows the authority', async (t) => {
  const port = await server(t);
  assert.deepEqual(await doorProblems(HERE, port, ours), []);
  assert.equal((await ask(`https://${HERE}:${port}/`, { ca: ours.cert })).status, 404);
  await assert.rejects(ask(`https://${HERE}:${port}/`), /certificate/);
  await assert.rejects(ask(`https://${HERE}:${port}/`, { ca: makeAuthority('The Note pilot test').cert }), /certificate/);
});

test('names each way in which a door can be bad', async (t) => {
  const other = makeServerCertificate(makeAuthority('Someone else'), [HERE]);
  const elsewhere = makeServerCertificate(ours, ['192.168.1.99']);
  const over = makeServerCertificate(ours, [HERE], Date.now() - 100 * DAY);
  const problems = async (...options) => (await doorProblems(HERE, await server(t, ...options), ours)).join('; ');
  assert.match(await problems({ minVersion: 'TLSv1', ciphers: 'DEFAULT@SECLEVEL=0' }), /^the outdated TLSv1\.1 is accepted$/);
  assert.match(await problems({}, 'HTTP/1.1 400 Bad Request\r\n\r\n'), /^plain HTTP gets an answer$/);
  assert.match(await problems(other), /does not work/);
  assert.match(await problems(elsewhere), /does not work \(ERR_TLS_CERT_ALTNAME_INVALID\)/);
  assert.match(await problems(over), /does not work \(CERT_HAS_EXPIRED\)/);
  assert.match((await doorProblems(HERE, 1, ours)).join(), /does not work/, 'a server that is down is no safe server');
});

test('a server certificate is made again for another address, before its end, and for another authority or key', () => {
  const now = Date.now();
  const fits = (...args) => serverCertificateFits(pair, ours, ...args);
  assert.ok(fits(['192.168.1.20', HERE], now));
  assert.ok(fits([HERE], now + (SERVER_DAYS - RENEW_DAYS - 1) * DAY));
  assert.ok(!fits([HERE], now + (SERVER_DAYS - RENEW_DAYS + 1) * DAY));
  assert.ok(!fits(['192.168.1.21'], now));
  assert.ok(!serverCertificateFits(pair, makeAuthority('The Note pilot test'), [HERE], now));
  assert.ok(!serverCertificateFits({ ...pair, key: ours.key }, ours, [HERE], now));
  assert.ok(!serverCertificateFits({}, ours, [HERE], now));
  assert.ok(authorityFits(ours, now) && authorityFits(ours, now + 4 * 365 * DAY));
  assert.ok(!authorityFits(ours, now + 5 * 365 * DAY) && !authorityFits({}) && !authorityFits({ ...ours, key: pair.key }) && !authorityFits(pair));
});

test('finds a port nobody meant to open', async (t) => {
  const bound = (HostIp, HostPort) => [{ HostIp, HostPort }];
  const allowed = ['gateway 0.0.0.0:1', 'mail 127.0.0.1:2'];
  const good = { gateway: { '8443/tcp': bound('0.0.0.0', '1') }, mail: { '8025/tcp': bound('127.0.0.1', '2'), '1025/tcp': null }, db: {}, rest: null };
  assert.deepEqual(unexpectedDoors(good, allowed), []);
  assert.deepEqual(unexpectedDoors({ ...good, db: { '5432/tcp': bound('0.0.0.0', '5432') } }, allowed), ['db 0.0.0.0:5432']);
  assert.deepEqual(unexpectedDoors({ ...good, mail: { '8025/tcp': bound('0.0.0.0', '2') } }, allowed), ['mail 0.0.0.0:2']);
  assert.deepEqual(unexpectedDoors({ gateway: { '8443/tcp': [...bound('0.0.0.0', '1'), ...bound('::', '1')] } }, allowed), ['gateway :::1']);
  const port = await server(t);
  assert.deepEqual([await isOpen(HERE, port), await isOpen(HERE, 1)], [true, false]);
});
