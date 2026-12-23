import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Linking, StyleSheet, View, type RefreshControlProps } from 'react-native';

import { config } from '@/data';
import { Icon, type IconName } from '@/art';
import {
  Banner, Card, Divider, Header, ListRow, Screen, SectionHeader, Skeleton, Text, useToast,
} from '@/ui/components';
import { openSite, type SitePage } from '@/ui/site';
import { useTheme } from '@/ui/theme';
import { useBack } from '@/ui/useBack';

export interface PageProps {
  title: string;
  subtitle?: string | undefined;
  children: ReactNode;
  footer?: ReactNode;
  actions?: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
}

/** An ordinary screen with a back button. */
export function Page({ title, subtitle, children, footer, actions, refreshControl }: PageProps) {
  return (
    <Screen
      header={<Header title={title} subtitle={subtitle} onBack={useBack()} actions={actions} />}
      footer={footer}
      refreshControl={refreshControl}
    >
      {children}
    </Screen>
  );
}

/** While the account is being opened, or closed by signing out. */
export const WaitingPage = ({ title }: { title: string }) => (
  <Page title={title}>
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading" style={styles.waiting}>
      <Skeleton height={64} radius={14} />
      <Skeleton height={64} radius={14} />
      <Skeleton height={64} radius={14} />
    </View>
  </Page>
);

/** Rows on one sheet with a line between them. */
export function Rows({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) return null;
  return (
    <Card padded={false}>
      {rows.map((row, i) => (
        <View key={row.key}>
          {i > 0 ? <Divider /> : null}
          {row}
        </View>
      ))}
    </Card>
  );
}

export interface SectionProps {
  title: string;
  subtitle?: string | undefined;
  action?: { label: string; onPress: () => void } | undefined;
  children: ReactNode;
}

export const Section = ({ title, subtitle, action, children }: SectionProps) => (
  <View style={styles.section}>
    <SectionHeader title={title} subtitle={subtitle} action={action} />
    {children}
  </View>
);

/** A few short lines with an icon each, for "what happens" lists. */
export function Points({ items }: { items: readonly { icon: IconName; text: string }[] }) {
  const { colors } = useTheme();
  return (
    <View style={styles.points}>
      {items.map((item) => (
        <View key={item.text} style={styles.point}>
          <Icon name={item.icon} size={21} color={colors.primary} />
          <Text style={styles.fill}>{item.text}</Text>
        </View>
      ))}
    </View>
  );
}

/** The message of `useTask`, close to the button that caused it. */
export const Problem = ({ message }: { message: string | undefined }) =>
  message ? <Banner tone="danger" message={message} /> : null;

/** The page of this app in the phone's settings. */
export const openPhoneSettings = (toast: ReturnType<typeof useToast>) =>
  Promise.resolve()
    .then(() => Linking.openSettings())
    .catch(() =>
      toast.show({ message: 'We couldn’t open them from here. Look for The Note in your phone’s settings.', tone: 'error' }),
    );

/** Opens a page of the public site. Development builds may not have one. */
export function SiteRow({ page, title, icon }: { page: SitePage; title: string; icon?: IconName }) {
  const toast = useToast();
  if (!config.siteUrl) return <ListRow title={title} icon={icon} subtitle="This test build has no website address." />;
  const open = async () => {
    if (!(await openSite(page))) toast.show({ message: 'We couldn’t open that page. Please try again.', tone: 'error' });
  };
  return <ListRow title={title} icon={icon} accessibilityHint="Opens a web page" onPress={open} />;
}

const styles = StyleSheet.create({
  waiting: { gap: 14 },
  section: { gap: 8 },
  points: { gap: 12 },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  fill: { flex: 1 },
});
