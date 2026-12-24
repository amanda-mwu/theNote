import { useEffect, useState } from 'react';
import { AccessibilityInfo, BackHandler, Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { captcha, captchaPage, mayLoad } from '@/data/captcha';
import { config } from '@/data/config';
import { Button, Text } from '@/ui/components';
import { useTheme } from '@/ui/theme';

const TITLE = 'One quick check';
const MESSAGE = 'Please confirm below that you’re a person. Then we’ll carry on.';

/**
 * One run of Cloudflare Turnstile. It works unseen and untouchable at first; the same view appears only
 * when Turnstile needs the person. The tree stays the same, because a new web view would start again.
 */
export default function CaptchaCheck({ id, interactive }: { id: number; interactive: boolean }) {
  const { colors, radii, shadows, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const baseUrl = `${config.siteUrl}/`;
  const [html] = useState(() =>
    captchaPage({ siteKey: config.captchaSiteKey, id, dark: isDark, nonce: `n${Math.random().toString(36).slice(2)}` }),
  );
  const cancel = () => captcha.fail(id);

  useEffect(() => {
    if (!interactive) return;
    Keyboard.dismiss();
    AccessibilityInfo.announceForAccessibility(`${TITLE}. ${MESSAGE}`);
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      captcha.fail(id);
      return true;
    });
    return () => back.remove();
  }, [interactive, id]);

  return (
    <View
      style={[
        StyleSheet.absoluteFill, styles.cover,
        { backgroundColor: colors.scrim, paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10, opacity: interactive ? 1 : 0, pointerEvents: interactive ? 'auto' : 'none' },
      ]}
      accessibilityViewIsModal={interactive}
      accessibilityElementsHidden={!interactive}
      importantForAccessibility={interactive ? 'yes' : 'no-hide-descendants'}
      testID="captcha"
    >
      <View style={[styles.card, { backgroundColor: colors.background, borderRadius: radii.lg, boxShadow: shadows.floating }]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          <Text variant="heading" accessibilityRole="header" style={styles.words}>{TITLE}</Text>
          <Text tone="muted" style={styles.words}>{MESSAGE}</Text>
          <WebView
            source={{ html, baseUrl }}
            style={styles.page}
            accessibilityLabel="Security check"
            onMessage={(event) => captcha.message(event.nativeEvent.data)}
            onError={cancel}
            onRenderProcessGone={cancel}
            onContentProcessDidTerminate={cancel}
            // Everything passes this list, because the library opens what it refuses in the browser.
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={(request) => mayLoad(request.url, baseUrl)}
            setSupportMultipleWindows={false}
            javaScriptCanOpenWindowsAutomatically={false}
            incognito
            cacheEnabled={false}
            sharedCookiesEnabled={false}
            thirdPartyCookiesEnabled={false}
            allowFileAccess={false}
            geolocationEnabled={false}
            allowsLinkPreview={false}
            webviewDebuggingEnabled={false}
            scrollEnabled={false}
          />
          <Button variant="quiet" label="Cancel" onPress={cancel} style={styles.words} />
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Turnstile needs 300 points of width, which leaves 10 on each side of the smallest phones.
  cover: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  card: { width: '100%', maxWidth: 400, maxHeight: '100%', overflow: 'hidden' },
  body: { paddingVertical: 22, gap: 10 },
  words: { marginHorizontal: 22 },
  page: { height: 80, flexGrow: 0, backgroundColor: 'transparent' },
});
