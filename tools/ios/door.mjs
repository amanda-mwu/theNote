// The front door of the iPhone journeys' server: like tools/pilot/gateway.conf, only what the app uses is there. It is thrown away after each run.
// A second port is for the journeys alone: it closes and opens the door (the simulator has no flight mode) and lets the second person act.
import { Buffer } from 'node:buffer';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { resolve } from 'node:path';
import { ben } from './people.mjs';

const env = process.env;
const root = resolve(import.meta.dirname, '../..');
const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const visitor = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ role: 'anon', exp: Math.floor(Date.now() / 1000) + 86400 })}`;
const ANON = `Bearer ${visitor}.${createHmac('sha256', env.GOTRUE_JWT_SECRET).update(visitor).digest('base64url')}`;

let cutting = false;
const door = createServer((ask, reply) => {
  const { pathname, search } = new URL(ask.url, 'http://door');
  const auth = /^\/auth\/v1\/(otp|verify|token|logout|user)$/.exec(pathname);
  const rest = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(pathname);
  // Of what is refused only that: an address nobody knows could hold anything.
  const end = (status) => { console.log('refused', status); ask.resume(); reply.writeHead(status).end(); };
  if (!auth && !rest) return end(404);
  if (ask.headers.apikey !== env.PUBLIC_KEY) return end(401);
  // Without a signed-in person the app sends its public key; the server knows that visitor as `anon`.
  const bearer = ask.headers.authorization;
  // Never headers, bodies or queries. A look of the widget brings nothing but its key, in the body: anything more is told by its kind.
  const more = rest?.[1] !== 'mailbox_look' ? '' : `${search && ' with a query'}${bearer ? ' with a session' : ''}${ask.headers.cookie ? ' with a cookie' : ''}`;
  console.log(`${cutting ? 'cut ' : ''}${ask.method} ${pathname}${more}`);
  if (cutting) return ask.destroy();
  const begin = Date.now();
  const took = () => `${pathname} after ${((Date.now() - begin) / 1000).toFixed(1)} s`;
  // The app waits 20 seconds and then says "offline". service.mjs puts these lines into the report.
  if (auth) reply.on('close', () => { if (!reply.writableFinished) console.log(`given up: ${took()}`); });
  const headers = { ...ask.headers, authorization: !bearer || bearer.startsWith('Bearer sb_') ? ANON : bearer };
  const next = request(
    { host: '127.0.0.1', port: auth ? env.AUTH_PORT : env.REST_PORT, method: ask.method, path: `${auth ? `/${auth[1]}` : `/rpc/${rest[1]}`}${search}`, headers },
    (answer) => {
      if (auth && (answer.statusCode >= 500 || Date.now() - begin > 3000)) console.log(`late or failed: ${answer.statusCode} ${took()}`);
      reply.writeHead(answer.statusCode, answer.headers); answer.pipe(reply);
    },
  );
  next.on('error', () => (reply.headersSent ? reply.destroy() : end(502)));
  ask.pipe(next);
});
const open = () => new Promise((done, fail) => {
  cutting = false;
  if (door.listening) return done();
  door.once('error', fail).listen(Number(env.DOOR_PORT), '127.0.0.1', done);
});
const close = () => new Promise((done) => { door.close(done); door.closeAllConnections(); });

const actions = {
  open, close, ...ben,
  // As when the connection breaks: no answer to anybody, but the log still tells who asked. "open" ends it.
  cut: () => { cutting = true; },
  health: async () => 'here',
};
createServer(async (ask, reply) => {
  const { pathname, searchParams } = new URL(ask.url, 'http://control');
  const template = /^\/templates\/(code|email-change)\.html$/.exec(pathname);
  if (template) return reply.end(readFileSync(resolve(root, 'supabase/templates', `${template[1]}.html`)));
  const name = pathname.slice(1) || 'health';
  try {
    if (!Object.hasOwn(actions, name)) throw new Error(`There is no "${name}".`);
    reply.end(JSON.stringify({ ok: true, value: (await actions[name](Object.fromEntries(searchParams))) ?? null }));
  } catch (error) {
    console.log(name, 'failed:', error.message);
    reply.writeHead(500).end(JSON.stringify({ ok: false, error: error.message }));
  }
}).listen(Number(env.CONTROL_PORT), '127.0.0.1');
await open();
