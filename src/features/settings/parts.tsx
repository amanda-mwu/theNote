import { Children, isValidElement, type ReactNode } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { config } from '@/data';
import { Icon, type IconName } from '@/art';
import {
  Banner, Card, Divider, Header, ListRow, Screen, SectionHeader, Skeleton, Tap, Text, useToast,
} from '@/ui/components';
import { openSite, type SitePage } from '@/ui/site';
import { TOUCH, useTheme } from '@/ui/theme';
import { useBack } from '@/features/start/useBack';

export interface PageProps {
  title: string;
  subtitle?: string | undefined;
  children: ReactNode;
  footer?: ReactNode;
}

/** An ordinary screen with a back button. */
export function Page({ title, subtitle, children, footer }: PageProps) {
  return <Screen header={<Header title={title} subtitle={subtitle} onBack={useBack()} />} footer={footer}>{children}</Screen>;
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
  /** An explanation behind a question mark. */
  help?: string | undefined;
  children: ReactNode;
}

export const Section = ({ title, subtitle, help, children }: SectionProps) => (
  <View style={styles.section}>
    <SectionHeader title={title} subtitle={subtitle} help={help} />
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

const NO_SITE = 'This test build has no website address.';
function useOpenSite() {
  const toast = useToast();
  return async (page: SitePage) => {
    if (await openSite(page)) return;
    toast.show({ message: config.siteUrl ? 'We couldn’t open that page. Please try again.' : NO_SITE, tone: 'error' });
  };
}

/** Opens a page of the public site. Development builds may not have one. */
export function SiteRow({ page, title, icon }: { page: SitePage; title: string; icon?: IconName }) {
  const open = useOpenSite();
  if (!config.siteUrl) return <ListRow title={title} icon={icon} subtitle={NO_SITE} />;
  return <ListRow title={title} icon={icon} accessibilityHint="Opens a web page" onPress={() => void open(page)} />;
}

/** The same pages in one quiet line, for where they must be within reach but not in the way. */
export function SiteLinks({ pages }: { pages: readonly { page: SitePage; title: string }[] }) {
  const open = useOpenSite();
  const { largeText } = useTheme();
  return (
    <View style={[styles.links, largeText ? styles.stacked : null]}>
      {pages.map(({ page, title }) => (
        <Tap key={page} accessibilityRole="link" accessibilityLabel={title} accessibilityHint="Opens a web page" onPress={() => void open(page)} style={styles.link}>
          <Text variant="caption" tone="primary" align="center" style={styles.underline}>{title}</Text>
        </Tap>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 8 },
  stacked: { flexDirection: 'column', alignItems: 'center' },
  link: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: 6, justifyContent: 'center' },
  underline: { textDecorationLine: 'underline' },
  waiting: { gap: 14 },
  section: { gap: 8 },
  points: { gap: 12 },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  fill: { flex: 1 },
});
