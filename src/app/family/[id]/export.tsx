import { ChildMissing } from '@/features/family/ChildMissing';
import { useChild } from '@/features/family/useChild';
import { ExportFlow } from '@/features/settings/DataFlows';
import { Page, WaitingPage } from '@/features/settings/parts';

export default function ChildExportScreen() {
  const { loading, child, ref } = useChild();
  if (loading) return <WaitingPage title="Get a copy" />;
  if (!ref || !child?.child_id) return <ChildMissing />;
  return <Page title="Get a copy" subtitle={ref.name}><ExportFlow child={ref} /></Page>;
}
