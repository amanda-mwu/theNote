import { createStore } from 'zustand/vanilla';

import { AppError } from '@/domain/errors';

import { Mutex } from './mutex';

/** Cloudflare Turnstile. The only host the check may load from. */
export const CAPTCHA_ORIGIN = 'https://challenges.cloudflare.com';

/** How long the check may take while nothing is shown. */
const SILENT_MS = 30_000;
/** Longer than any token of Turnstile. */
const MAX_TOKEN = 4_096;

export interface CaptchaCheck {
  id: number;
  /** The person has to do something, so the check is shown. */
  interactive: boolean;
}

/**
 * Gets one token for one request. `CaptchaGate` runs the check while `store.check` is set and reports
 * back through `message`, `fail` and `cancel`. Whatever goes wrong ends in `check_failed`, also when no
 * gate is mounted, so a request is never sent, or reported as sent, without its token.
 */
export class Captcha {
  readonly store = createStore<{ check: CaptchaCheck | null }>(() => ({ check: null }));
  private readonly queue = new Mutex();
  private count = 0;
  private finish: ((token: string | null) => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  token(): Promise<string> {
    return this.queue.run(
      () =>
        new Promise<string>((resolve, reject) => {
          this.finish = (token) => {
            this.finish = null;
            this.stopTimer();
            this.store.setState({ check: null });
            if (token) resolve(token);
            else reject(new AppError('check_failed'));
          };
          this.show(++this.count, false);
        }),
    );
  }

  private show(id: number, interactive: boolean) {
    this.stopTimer();
    if (!interactive) this.timer = setTimeout(() => this.finish?.(null), SILENT_MS);
    this.store.setState({ check: { id, interactive } });
  }

  private stopTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** What the page sent. Anything that is not about the current check is ignored. */
  message(raw: string): void {
    const { check } = this.store.getState();
    let data: { id?: unknown; type?: unknown; token?: unknown } | null;
    try {
      data = JSON.parse(raw) as typeof data;
    } catch {
      return;
    }
    if (!check || data?.id !== check.id) return;
    if (data.type === 'interactive' || data.type === 'silent') this.show(check.id, data.type === 'interactive');
    else if (data.type === 'token' && typeof data.token === 'string' && data.token.length <= MAX_TOKEN) this.finish?.(data.token);
    else this.finish?.(null);
  }

  /** The page could not run, or the person closed it. */
  fail(id: number): void {
    if (this.store.getState().check?.id === id) this.finish?.(null);
  }
}

export const captcha = new Captcha();

/**
 * Only the page itself and Cloudflare's frames may load; links in the check open nothing. Frames are not told
 * apart from the page, because Android's web view reports every request as the page's own.
 */
export function mayLoad(url: string, baseUrl: string): boolean {
  return url === baseUrl || url === 'about:blank' || url === 'about:srcdoc' || url.startsWith(`${CAPTCHA_ORIGIN}/`);
}

/** The page around the check. It is opened under the public site's address, which the site key is bound to. */
export function captchaPage(options: { siteKey: string; id: number; dark: boolean; nonce: string }): string {
  const { id, nonce } = options;
  const widget = JSON.stringify({ sitekey: options.siteKey, theme: options.dark ? 'dark' : 'light' }).replace(/</g, '\\u003c');
  const policy =
    `default-src 'none'; script-src 'nonce-${nonce}' ${CAPTCHA_ORIGIN}; frame-src ${CAPTCHA_ORIGIN}; ` +
    `style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Security check</title>
<style>html,body{margin:0;background:transparent}#check{display:flex;justify-content:center}</style></head>
<body><div id="check"></div><script nonce="${nonce}">
function send(type, token) { window.ReactNativeWebView.postMessage(JSON.stringify({ id: ${id}, type: type, token: token })); }
function failed() { send('failed'); return true; }
window.onCheckReady = function () {
  var id = turnstile.render('#check', Object.assign(${widget}, {
    size: 'flexible', appearance: 'interaction-only', retry: 'never', 'refresh-expired': 'never', 'refresh-timeout': 'never',
    'response-field': false,
    callback: function (token) { send('token', token); },
    'before-interactive-callback': function () { send('interactive'); },
    'after-interactive-callback': function () { send('silent'); },
    'error-callback': failed, 'expired-callback': failed, 'timeout-callback': failed, 'unsupported-callback': failed
  }));
  if (!id) failed();
};
var script = document.createElement('script');
script.onerror = failed;
script.src = '${CAPTCHA_ORIGIN}/turnstile/v0/api.js?render=explicit&onload=onCheckReady';
document.head.appendChild(script);
</script></body></html>`;
}
