import { DeleteFlow } from '@/features/settings/DataFlows';
import { Page } from '@/features/settings/parts';

/** After deleting, the session ends and the root layout shows the first page. */
export default function DeleteAccountScreen() {
  return <Page title="Delete account"><DeleteFlow /></Page>;
}
