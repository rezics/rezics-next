import type { ReactNode } from 'react';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { viewerExposureQuery } from '../../src/kernel/viewer-exposure';
import { browserObservation } from '../../src/reader/lifetime/index';
import { LibraryApplicationContext } from '../../src/library/application';
import { libraryApplication } from '../../src/session/library-application';

export function shelfApplication(client: QueryClient, admitted: string[]) {
  const lifetime = browserObservation(client);
  const release = lifetime.subscribe(() => {});
  const viewer = lifetime.getSnapshot();
  if (viewer.state !== 'signed-in') throw new Error('Expected a signed-in shelf viewer');
  client.setQueryData(viewerExposureQuery(viewer.observation).queryKey, {
    state: 'ready',
    subject: viewer.observation.subject,
    admitted,
  });
  return {
    release,
    render: (children: ReactNode) => (
      <QueryClientProvider client={client}>
        <LibraryApplicationContext value={libraryApplication}>{children}</LibraryApplicationContext>
      </QueryClientProvider>
    ),
  };
}
