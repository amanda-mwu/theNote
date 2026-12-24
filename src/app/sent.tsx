import { useRouter } from 'expo-router';

import { useArchive, useOutbox } from '@/data';
import { LetterPages } from '@/features/letters/LetterPages';
import { SyncNotice } from '@/features/letters/status';
import { isUnsent, UnsentItem } from '@/features/letters/UnsentItem';
import { EmptyState, Header, Screen, SectionHeader } from '@/ui/components';
import { routes } from '@/ui/routes';
import { useBack } from '@/features/start/useBack';

/** What this person wrote. First what still has to go out, then the letters the server has. */
export default function Sent() {
  const router = useRouter();
  const list = useArchive('', { direction: 'sent' });
  const unsent = (useOutbox() ?? []).filter(isUnsent);
  return (
    <Screen scroll={false} padded={false} header={<Header title="Sent" onBack={useBack()} />}>
      <LetterPages
        list={list}
        header={
          <>
            <SyncNotice />
            {unsent.length > 0 ? (
              <>
                <SectionHeader title="Not sent yet" />
                {unsent.map((item) => <UnsentItem key={item.id} item={item} />)}
                {list.items?.length ? <SectionHeader title="Sent" /> : null}
              </>
            ) : null}
          </>
        }
        empty={
          <EmptyState
            illustration="leaveNote" title="Nothing sent yet" message="The notes and questions you send are kept here."
            action={{ label: 'Write something', onPress: () => router.push(routes.write()) }}
          />
        }
      />
    </Screen>
  );
}
