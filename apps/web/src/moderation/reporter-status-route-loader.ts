import type { QueryClient } from '@tanstack/react-query';
import type { ParsedLocation } from '@tanstack/react-router';
import { privateReaderRouteCoordinates } from './private-reader-navigation';
import { readReporterStatus } from './reporter-status-read';
import { prepareReporterStatusRead } from './reporter-status-read-model';

type LoaderInput = {
  params: { id: string };
  context: { queryClient: QueryClient };
  abortController: { signal: AbortSignal };
  location: Pick<ParsedLocation, 'publicHref' | 'state' | 'searchStr'>;
};

export async function loadReporterStatusRoute({ params, context, abortController, location }: LoaderInput) {
  const read = await prepareReporterStatusRead(
    context.queryClient,
    params.id,
    (data) => readReporterStatus({ data }),
    abortController.signal,
  );
  return { ...read, direct: location.searchStr === '', readNavigation: privateReaderRouteCoordinates(location) };
}
