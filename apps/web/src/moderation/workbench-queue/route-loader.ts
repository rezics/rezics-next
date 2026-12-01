import type { QueryClient } from '@tanstack/react-query';
import type { ParsedLocation } from '@tanstack/react-router';
import { privateReaderRouteCoordinates } from '../private-reader-navigation';
import { loadWorkbench, prepareWorkbenchRead, type WorkbenchReader } from './read';
import type { WorkbenchSearch } from './scope';

type LoaderInput = {
  deps: WorkbenchSearch;
  abortController: { signal: AbortSignal };
  context: { queryClient: QueryClient };
  location: Pick<ParsedLocation, 'publicHref' | 'state'>;
};

/** The served loader and supplied-source review use the same preparation and visit boundary.
 * The default always reaches the production server reader, and its installed native directory/history sources.
 */
export function createWorkbenchLoader(
  read: WorkbenchReader = (data, signal) => loadWorkbench({ data, ...(signal ? { signal } : {}) }),
) {
  return async ({ deps, abortController, context, location }: LoaderInput) => {
    const page = await prepareWorkbenchRead(context.queryClient, deps, read, abortController.signal);
    return { ...page, readNavigation: privateReaderRouteCoordinates(location) };
  };
}
