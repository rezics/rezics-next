import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { PersonReviewTransport } from '../../../features/import-review/person-identity';
import { ProviderQueueJourney } from '../../../features/import-review/provider-queue-journey';
import type { providerQueueFixture } from '../../../kernel/fake/provider-review-queue';
import { sessionQuery } from '../../../session/query';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

export function ReviewJourney({
  fixture,
  persons,
}: {
  fixture: ReturnType<typeof providerQueueFixture>;
  persons?: PersonReviewTransport;
}) {
  const client = useMemo(() => {
    const value = new QueryClient();
    value.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: fixture.native.id,
      csrfToken: 'AAAAAAAAAAAAAAAAAAAAAA',
    });
    return value;
  }, [fixture.native.id]);
  const adapters = useMemo(
    () => () => ({ transport: fixture.transport, contexts: fixture.contexts, ...(persons ? { persons } : {}) }),
    [fixture, persons],
  );
  return (
    <PatternStory path="/imports/review" visitor="Signed In">
      <QueryClientProvider client={client}>
        <AppShell>
          <ProviderQueueJourney adapters={adapters} />
        </AppShell>
      </QueryClientProvider>
    </PatternStory>
  );
}
