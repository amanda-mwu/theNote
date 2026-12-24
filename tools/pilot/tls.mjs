// The encrypted connection of the private pilot: its own certificate authority, the server's certificate, and requests that check both.
// Node can sign but cannot write certificates, so the few lines of their format (RFC 5280) are here. No other program sees a key.
import { Buffer } from 'node:buffer';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, X509Certificate } from 'node:crypto';
import { request as plainRequest } from 'node:http';
import { request as secureRequest } from 'node:https';
import { connect } from 'node:net';
import { connect as connectTls } from 'node:tls';

const DAY = 86400_000;
export const SERVER_DAYS = 90;
/** Every start renews a certificate that has less than this left, so one start a month is enough. */
export const RENEW_DAYS = 60;
const CA_DAYS = 5 * 365;

const der = (tag, ...parts) => {
  const body = Buffer.concat(parts);
  if (body.length < 128) return Buffer.concat([Buffer.from([tag, body.length]), body]);
  return Buffer.concat([Buffer.from([tag, 0x82, body.length >> 8, body.length & 0xff]), body]);
};
const list = (...parts) => der(0x30, ...parts);
const octets = (...parts) => der(0x04, ...parts);
const number = (bytes) => der(0x02, Buffer.from(bytes));
const oid = (hex) => der(0x06, Buffer.from(hex, 'hex'));
const YES = Buffer.from([0x01, 0x01, 0xff]);
const commonName = (text) => list(der(0x31, list(oid('550403'), der(0x0c, Buffer.from(text, 'utf8')))));
const time = (ms) => der(0x17, Buffer.from(`${new Date(ms).toISOString().slice(2, 19).replace(/[-:T]/g, '')}Z`));
const extension = (id, critical, value) => list(oid(id), ...(critical ? [YES] : []), octets(value));
const keyId = (publicKey) => createHash('sha1').update(publicKey).digest();
const ECDSA_SHA256 = list(oid('2a8648ce3d040302'));

function certificate({ subject, issuer, publicKey, signWith, from, days, extensions }) {
  const serial = randomBytes(16);
  serial[0] = (serial[0] & 0x3f) | 0x40; // positive, and never shortened
  const content = list(
    der(0xa0, number([2])), number(serial), ECDSA_SHA256, commonName(issuer),
    list(time(from - DAY), time(from + days * DAY)), // from yesterday: the clock of a phone may be a little behind
    commonName(subject), publicKey, der(0xa3, list(...extensions)),
  );
  const bytes = list(content, ECDSA_SHA256, der(0x03, Buffer.from([0]), sign('sha256', content, signWith)));
  return `-----BEGIN CERTIFICATE-----\n${bytes.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
}
const newKey = () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return { privateKey, publicKey: publicKey.export({ type: 'spki', format: 'der' }), pem: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
};
const nameOf = (cert) => new X509Certificate(cert).subject.replace(/^CN=/, '');

/** An authority that can vouch for servers only, not for other authorities. */
export function makeAuthority(name, now = Date.now()) {
  const key = newKey();
  const cert = certificate({
    subject: name, issuer: name, publicKey: key.publicKey, signWith: key.privateKey, from: now, days: CA_DAYS,
    extensions: [
      extension('551d13', true, list(YES, number([0]))),
      extension('551d0f', true, Buffer.from([0x03, 0x02, 0x02, 0x04])), // signs certificates
      extension('551d0e', false, octets(keyId(key.publicKey))),
    ],
  });
  return { key: key.pem, cert };
}

export function makeServerCertificate(authority, addresses, now = Date.now(), days = SERVER_DAYS) {
  const key = newKey();
  const signWith = createPrivateKey(authority.key);
  const cert = certificate({
    subject: 'The Note pilot server', issuer: nameOf(authority.cert), publicKey: key.publicKey, signWith, from: now, days,
    extensions: [
      extension('551d13', true, list()),
      extension('551d0f', true, Buffer.from([0x03, 0x02, 0x07, 0x80])), // signs connections
      extension('551d25', false, list(oid('2b06010505070301'))), // is a web server
      extension('551d11', false, list(...addresses.map((ip) => der(0x87, Buffer.from(ip.split('.').map(Number)))))),
      extension('551d23', false, list(der(0x80, keyId(createPublicKey(signWith).export({ type: 'spki', format: 'der' }))))),
    ],
  });
  return { key: key.pem, cert };
}

export const fingerprint = (cert) => new X509Certificate(cert).fingerprint256;
const lasts = (cert, days, now) => new Date(cert.validFrom).getTime() <= now && new Date(cert.validTo).getTime() - now >= days * DAY;

/** Is this pair whole, and will it outlive any server certificate made today? */
export function authorityFits({ key, cert }, now = Date.now()) {
  try {
    const own = new X509Certificate(cert);
    return own.ca && own.checkPrivateKey(createPrivateKey(key)) && lasts(own, SERVER_DAYS, now);
  } catch {
    return false;
  }
}

export function serverCertificateFits({ key, cert }, authority, addresses, now = Date.now()) {
  try {
    const own = new X509Certificate(cert);
    return own.verify(new X509Certificate(authority.cert).publicKey) && own.checkPrivateKey(createPrivateKey(key))
      && addresses.every((ip) => own.checkIP(ip) !== undefined) && lasts(own, RENEW_DAYS, now);
  } catch {
    return false;
  }
}

/** A request as a phone makes it. `https` needs the pilot's authority in `ca`; checking is never switched off. */
export function ask(url, { method = 'GET', headers = {}, body, ca, timeout = 5000 } = {}) {
  const secure = url.startsWith('https:');
  return new Promise((done, fail) => {
    const call = (secure ? secureRequest : plainRequest)(url, {
      method, headers, agent: false, signal: AbortSignal.timeout(timeout), ...(secure && { ca, rejectUnauthorized: true }),
    }, (reply) => {
      const parts = [];
      reply.on('data', (part) => parts.push(part)).on('error', fail)
        .on('end', () => done({ status: reply.statusCode, headers: reply.headers, text: Buffer.concat(parts).toString() }));
    });
    call.on('error', fail).end(body);
  });
}

const handshake = (host, port, options) => new Promise((done) => {
  const socket = connectTls({ host, port, rejectUnauthorized: true, ...options });
  const end = (result) => { socket.destroy(); done(result); };
  socket.setTimeout(3000, () => end({ error: 'TIMEOUT' }));
  socket.once('secureConnect', () => end({ protocol: socket.getProtocol() })).on('error', (error) => end({ error: error.code ?? error.message }));
});

/** What is wrong with the door the app uses, in words; empty when only TLS 1.2 or newer with this authority gets in. */
export async function doorProblems(host, port, authority) {
  const good = await handshake(host, port, { ca: authority.cert });
  // Without this, a server that is down would pass everything below.
  if (!/^TLSv1\.[23]$/.test(good.protocol ?? '')) return [`the encrypted connection does not work (${good.error ?? good.protocol})`];

  const problems = [];
  // The authorities every program knows, and one of someone else with the same name as ours.
  for (const [who, options] of [['public authorities', {}], ['another authority', { ca: makeAuthority(nameOf(authority.cert)).cert }]]) {
    const { protocol, error } = await handshake(host, port, options);
    if (protocol) problems.push(`the certificate is also accepted with ${who}`);
    else if (!/CERT|SIGNATURE/.test(error)) problems.push(`the check with ${who} did not work (${error})`);
  }
  // Security level 0, or this side would refuse the old versions by itself and the check would prove nothing.
  const old = await handshake(host, port, { ca: authority.cert, minVersion: 'TLSv1', maxVersion: 'TLSv1.1', ciphers: 'DEFAULT@SECLEVEL=0' });
  if (old.protocol) problems.push(`the outdated ${old.protocol} is accepted`);
  else if (!/ALERT|ECONNRESET/.test(old.error)) problems.push(`the check for outdated versions did not work (${old.error})`);

  const plain = await new Promise((done) => {
    let text = '';
    const socket = connect(port, host, () => socket.write(`GET / HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`));
    socket.setTimeout(3000, () => { text += '(kept open)'; socket.destroy(); });
    socket.on('data', (part) => { text += part; }).on('error', () => {}).on('close', () => done(text));
  });
  if (plain) problems.push('plain HTTP gets an answer');
  return problems;
}

export const isOpen = (host, port) => new Promise((done) => {
  const socket = connect(port, host);
  const end = (open) => { socket.destroy(); done(open); };
  socket.setTimeout(1500, () => end(false));
  socket.once('connect', () => end(true)).on('error', () => end(false));
});

/** Doors that should not be there. `ports` is what Docker reports, by service: { gateway: { "8443/tcp": [{ HostIp, HostPort }] } }. */
export const unexpectedDoors = (ports, allowed) => Object.entries(ports)
  .flatMap(([service, doors]) => Object.values(doors ?? {}).flatMap((bound) => (bound ?? [])
    .map(({ HostIp, HostPort }) => `${service} ${HostIp || '0.0.0.0'}:${HostPort}`)))
  .filter((door) => !allowed.includes(door));
