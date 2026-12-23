import '../screens/people/natives';

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Captcha, captcha, captchaPage, mayLoad } from '@/data/captcha';
import { config } from '@/data/config';
import { CaptchaGate } from '@/state/CaptchaGate';
import { ThemeProvider } from '@/ui/theme';

import { codeOf, tick } from './helpers';

const mockView: { loaded: boolean; mounts: number; props: Record<string, unknown> } = { loaded: false, mounts: 0, props: {} };
jest.mock('react-native-webview', () => {
  mockView.loaded = true;
  const { useEffect } = jest.requireActual('react');
  return {
    WebView: (props: Record<string, unknown>) => {
      mockView.props = props;
      useEffect(() => void mockView.mounts++, []);
      return null;
    },
  };
});

const say = (id: number, type: string, token?: string) => JSON.stringify({ id, type, token });

describe('one check per request', () => {
  it('hands out one token at a time', async () => {
    const c = new Captcha();
    const [first, second] = [c.token(), c.token()];
    await tick();
    expect(c.store.getState().check).toEqual({ id: 1, interactive: false });
    c.message(say(1, 'token', 'a'));
    expect(await first).toBe('a');
    await tick();
    c.message(say(1, 'token', 'late')); // from the first page
    expect(c.store.getState().check?.id).toBe(2);
    c.message(say(2, 'token', 'b'));
    expect(await second).toBe('b');
    expect(c.store.getState().check).toBeNull();
  });

  it.each([
    ['a failure', (c: Captcha) => c.message(say(1, 'failed'))],
    ['an empty token', (c: Captcha) => c.message(say(1, 'token', ''))],
    ['no token', (c: Captcha) => c.message(say(1, 'token'))],
    ['an endless token', (c: Captcha) => c.message(say(1, 'token', 'x'.repeat(5_000)))],
    ['cancelling', (c: Captcha) => c.fail(1)],
  ])('ends in an error after %s, and works again afterwards', async (_, end) => {
    const c = new Captcha();
    const result = codeOf(c.token());
    await tick();
    c.message('not json');
    c.message('null');
    c.fail(9);
    expect(c.store.getState().check).not.toBeNull();
    end(c);
    expect(await result).toBe('check_failed');
    const next = c.token();
    await tick();
    c.message(say(2, 'token', 'ok'));
    expect(await next).toBe('ok');
  });

  it('gives up when nothing answers, but never while the person is busy with it', async () => {
    jest.useFakeTimers();
    try {
      const c = new Captcha();
      const silent = codeOf(c.token());
      await jest.advanceTimersByTimeAsync(31_000);
      expect(await silent).toBe('check_failed');
      const shown = c.token();
      await jest.advanceTimersByTimeAsync(0);
      c.message(say(2, 'interactive'));
      await jest.advanceTimersByTimeAsync(600_000);
      expect(c.store.getState().check).toEqual({ id: 2, interactive: true });
      c.message(say(2, 'token', 'ok'));
      expect(await shown).toBe('ok');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('the page', () => {
  it('may load itself and Cloudflare’s frames only', () => {
    const base = 'https://thenote.app/';
    const allowed = [base, 'about:blank', 'about:srcdoc', 'https://challenges.cloudflare.com/cdn-cgi/x'];
    const refused = [
      'https://thenote.app/other', 'https://www.cloudflare.com/privacypolicy/', 'https://challenges.cloudflare.com.evil.app/',
      'https://challenges.cloudflare.com@evil.app/', 'http://challenges.cloudflare.com/', 'intent://x', 'tel:1', 'javascript:1',
    ];
    expect(allowed.filter((url) => !mayLoad(url, base))).toEqual([]);
    expect(refused.filter((url) => mayLoad(url, base))).toEqual([]);
  });
  it('cannot be broken out of by the site key', () => {
    const page = captchaPage({ siteKey: '</script><script>alert(1)', id: 1, dark: false, nonce: 'n' });
    expect(page.match(/<script/g)).toHaveLength(1);
    expect(page).toContain("default-src 'none'");
  });
});

describe('the gate', () => {
  const show = () => render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ThemeProvider><CaptchaGate><Text>Sign in</Text></CaptchaGate></ThemeProvider>
    </SafeAreaProvider>,
  );
  const values = config as { captchaSiteKey: string; siteUrl: string };
  afterEach(() => Object.assign(values, { captchaSiteKey: '', siteUrl: '' }));

  it('only passes the screens through without a site key', async () => {
    await show();
    expect(screen.getByText('Sign in')).toBeTruthy();
    expect(screen.queryByTestId('captcha', { includeHiddenElements: true })).toBeNull();
    expect(mockView.loaded).toBe(false);
  });

  it('stays unseen until the person is needed, keeps the same page, and can be cancelled', async () => {
    Object.assign(values, { captchaSiteKey: '1x00000000000000000000AA', siteUrl: 'https://thenote.app' });
    await show();
    expect(mockView.loaded).toBe(false);
    let result!: Promise<string>;
    await act(async () => {
      result = codeOf(captcha.token());
      await tick(50);
    });
    expect(screen.getByTestId('captcha', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('Cancel')).toBeNull(); // hidden from screen readers too
    expect(screen.getByText('Sign in')).toBeTruthy();
    expect(mockView.props).toMatchObject({ incognito: true, cacheEnabled: false, source: { baseUrl: 'https://thenote.app/' } });
    const { id } = captcha.store.getState().check!;
    await act(async () => (mockView.props.onMessage as (event: object) => void)({ nativeEvent: { data: say(id, 'interactive') } }));
    expect(screen.queryByText('Sign in')).toBeNull();
    expect(mockView.props.accessibilityLabel).toBe('Security check');
    expect(mockView.mounts).toBe(1);
    await fireEvent.press(screen.getByText('Cancel'));
    expect(await result).toBe('check_failed');
    expect(screen.getByText('Sign in')).toBeTruthy();
    expect(screen.queryByTestId('captcha', { includeHiddenElements: true })).toBeNull();
  }, 20_000); // The first render compiles the whole component library on a cold cache.
});
