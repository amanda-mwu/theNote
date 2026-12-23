import { lazy, Suspense, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStore } from 'zustand';

import { captcha } from '@/data/captcha';
import { config } from '@/data/config';

// Loaded with the first check, so a build without a site key never runs any of it. Jest cannot run `import()`.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const CaptchaCheck = lazy(async () => require('./CaptchaCheck') as typeof import('./CaptchaCheck'));

/** Mount once around the screens, inside the theme. Without a site key it only passes them through. */
export function CaptchaGate({ children }: { children: ReactNode }) {
  return config.captchaSiteKey ? <Gate>{children}</Gate> : <>{children}</>;
}

function Gate({ children }: { children: ReactNode }) {
  const check = useStore(captcha.store, (s) => s.check);
  const covered = check?.interactive === true;
  return (
    <View style={styles.fill}>
      <View style={styles.fill} accessibilityElementsHidden={covered} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {check ? (
        <Suspense fallback={null}>
          <CaptchaCheck key={check.id} id={check.id} interactive={check.interactive} />
        </Suspense>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
