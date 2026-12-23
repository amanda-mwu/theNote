import { useAccount } from '@/data';
import { formatDate } from '@/features/settings/format';
import { Page, Rows, WaitingPage } from '@/features/settings/parts';
import { EmptyState, ListRow, Text } from '@/ui/components';

const TITLE = 'Your reports';

export default function ReportsScreen() {
  const account = useAccount();
  if (!account) return <WaitingPage title={TITLE} />;
  const reports = [...account.reports].reverse(); // newest first
  return (
    <Page title={TITLE}>
      {reports.length === 0 ? (
        <EmptyState
          illustration="ownTime" title="No reports"
          message="If something feels wrong, open the letter or the person’s page and choose Report. They aren’t told."
        />
      ) : (
        <>
          <Text tone="muted">
            We look at the most serious reports first. To protect everyone’s privacy, we don’t share what we decided.
          </Text>
          <Rows>
            {reports.map((report) => {
              const closed = report.status === 'closed';
              return (
                <ListRow
                  key={report.id} icon={closed ? 'check' : 'clock'} title={`Report from ${formatDate(report.created_at)}`}
                  subtitle={closed ? 'Finished. Thank you for telling us.' : 'We have it. It’s waiting or being looked at.'}
                />
              );
            })}
          </Rows>
        </>
      )}
    </Page>
  );
}
