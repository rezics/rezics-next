import { AdmittedImportSources } from '../../library/personal-list-import/admitted-sources';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { hasKernelOrigin, preparePrivatePage } from '../../kernel/client';
import { prepareExposure, useOperation } from '../../kernel/exposure';
import { GoodreadsImportPage, GoodreadsUnavailable } from '../../library/personal-goodreads-import/page';
import { m } from '../../paraglide/messages.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

const loadAvailability = createServerFn({ method: 'GET' }).handler(() => {
  preparePrivatePage();
  return { available: hasKernelOrigin() };
});

export const Route = createFileRoute('/library/import-goodreads')({
  beforeLoad: async (context) => {
    await requireSignedIn(context);
    await prepareExposure(context.context.queryClient);
  },
  loader: () => loadAvailability(),
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.library_goodreads_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: GoodreadsImportRoute,
});

function GoodreadsImportRoute() {
  const { available } = Route.useLoaderData();
  const admitted = useOperation('library_import_goodreads.preview');
  if (!available || !admitted) return <GoodreadsUnavailable />;
  return (
    <AdmittedImportSources current="goodreads">
      <GoodreadsImportPage />
    </AdmittedImportSources>
  );
}
