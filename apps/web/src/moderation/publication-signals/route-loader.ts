import type { QueryClient } from '@tanstack/react-query';
import type { ParsedLocation } from '@tanstack/react-router';
import { getLocale } from '../../paraglide/runtime.js';
import { privateReaderRouteCoordinates } from '../private-reader-navigation';
import type { PublicationSignalsInput } from './model';
import { preparePublicationSignalsRead } from './read';

type LoaderInput = {
  params: { placeId: string };
  deps: Omit<PublicationSignalsInput, 'placeId'>;
  context: { queryClient: QueryClient };
  abortController: { signal: AbortSignal };
  location: Pick<ParsedLocation, 'publicHref' | 'state'>;
};

export async function loadPublicationSignalsRoute({ params, deps, context, location, abortController }: LoaderInput) {
  const input = { placeId: params.placeId, ...deps };
  const read = await preparePublicationSignalsRead(context.queryClient, input, abortController.signal);
  return { ...read, input, locale: getLocale(), readNavigation: privateReaderRouteCoordinates(location) };
}
