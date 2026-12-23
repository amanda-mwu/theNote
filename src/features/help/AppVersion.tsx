import Constants from 'expo-constants';

import { Text } from '@/ui/components';

export const appVersion = Constants.expoConfig?.version ?? 'unknown';

export const AppVersion = () => (
  <Text variant="caption" tone="muted" align="center">The Note, version {appVersion}</Text>
);
