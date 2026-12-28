import type { QueryClient } from '@tanstack/react-query';
import { notFound, type ParsedLocation } from '@tanstack/react-router';
import { privateReaderRouteCoordinates } from '../private-reader-navigation';
import { loadModerationReports, prepareModerationReportRead } from '../reports-read';
import { workbenchCaseInput, type WorkbenchCaseSearch } from './read-model';

type LoaderInput = {
  params: { id: string };
  deps: WorkbenchCaseSearch;
  context: { queryClient: QueryClient };
  abortController: { signal: AbortSignal };
  location: Pick<ParsedLocation, 'publicHref' | 'state'>;
};

export async function loadWorkbenchCaseRoute({ params, deps, context, abortController, location }: LoaderInput) {
  if (!params.id || params.id.length > 128) throw notFound();
  const input = workbenchCaseInput(deps, params.id);
  const page = await prepareModerationReportRead(
    context.queryClient,
    input,
    (data) => loadModerationReports({ data }),
    abortController.signal,
  );
  return { ...page, readNavigation: privateReaderRouteCoordinates(location) };
}
