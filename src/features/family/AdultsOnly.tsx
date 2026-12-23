import { EmptyState } from '@/ui/components';

import { Page } from '../settings/parts';

export const AdultsOnly = ({ title }: { title: string }) => (
  <Page title={title}>
    <EmptyState
      illustration="guardian" title="This is for parents and guardians"
      message="Adults set up and look after accounts for 12-year-olds here."
    />
  </Page>
);
