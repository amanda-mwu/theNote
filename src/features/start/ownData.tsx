import { useState, type ReactElement } from 'react';

import { DeleteFlow, ExportFlow } from '@/features/settings/DataFlows';
import { Header, ListRow, Screen } from '@/ui/components';
import { useHardwareBack } from '@/ui/useHardwareBack';

/** Taking one's data along or deleting the account, for screens that stand in front of the settings. */
export function useOwnData(): { page: ReactElement | null; rows: ReactElement[] } {
  const [open, setOpen] = useState<'export' | 'delete' | null>(null);
  const close = () => setOpen(null);
  useHardwareBack(() => {
    if (open) close();
    return open !== null;
  });
  return {
    page:
      open === 'export' ? (
        <Screen header={<Header title="Download my data" onBack={close} />}><ExportFlow /></Screen>
      ) : open === 'delete' ? (
        <Screen header={<Header title="Delete my account" onBack={close} />}><DeleteFlow /></Screen>
      ) : null,
    rows: [
      <ListRow key="export" title="Download my data" icon="download" onPress={() => setOpen('export')} />,
      <ListRow key="delete" title="Delete my account" icon="trash" onPress={() => setOpen('delete')} />,
    ],
  };
}
