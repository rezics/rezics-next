import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { PatternStory } from '../../page';
import { sessionQuery } from '../../../session/query';
import recorded from '../../../kernel/recorded/thread-owned.json';

export function AuthoringStory({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    const fixture = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    fixture.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: recorded.thread.firstPost.authorId,
      csrfToken: 'prepared-authoring-session',
    });
    return fixture;
  });
  return (
    <PatternStory visitor="Signed In">
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </PatternStory>
  );
}
