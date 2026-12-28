import type { QueryClient } from '@tanstack/react-query';
import type { ParsedLocation } from '@tanstack/react-router';
import { privateReaderRouteCoordinates } from './private-reader-navigation';
import { readDecisionPage } from './decision-read';
import { prepareDecisionRead } from './decision-read-model';

type LoaderInput = {
  params: { id: string };
  context: { queryClient: QueryClient };
  abortController: { signal: AbortSignal };
  location: Pick<ParsedLocation, 'publicHref' | 'state'>;
};

export async function loadDecisionRoute({ params, context, abortController, location }: LoaderInput) {
  const page = await prepareDecisionRead(
    context.queryClient,
    params.id,
    (id) => readDecisionPage({ data: { id } }),
    abortController.signal,
  );
  return { ...page, readNavigation: privateReaderRouteCoordinates(location) };
}
