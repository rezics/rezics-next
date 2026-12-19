import { ImportReturn } from '../../library/personal-list-import/presentation';
import { AdmittedImportSources } from '../../library/personal-list-import/admitted-sources';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { hasKernelOrigin, kernelClient, preparePrivatePage } from '../../kernel/client';
import { prepareExposure, useOperation } from '../../kernel/exposure';
import { PersonalMalImportPage } from '../../library/personal-mal-import';
import { nativeMalImport } from '../../library/personal-mal-import/native';
import { m } from '../../paraglide/messages.js';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

const loadAvailability = createServerFn({ method: 'GET' }).handler(() => {
  preparePrivatePage();
  return { available: hasKernelOrigin() && !!nativeMalImport(kernelClient()) };
});

export const Route = createFileRoute('/library/import-mal')({
  beforeLoad: async (context) => {
    await requireSignedIn(context);
    await prepareExposure(context.context.queryClient);
  },
  loader: () => loadAvailability(),
  staleTime: 0,
  gcTime: 0,
  head: ({ match }) =>
    pageHead({ title: m.library_mal_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: MalImportRoute,
});

function MalImportRoute() {
  const { available } = Route.useLoaderData();
  const admitted = useOperation('library_mal.preview');
  if (!available || !admitted) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-6">
        <h1 className="text-4xl font-semibold tracking-tight">{m.library_mal_title()}</h1>
        <p role="status">{m.library_mal_unavailable()}</p>
        <ImportReturn />
      </main>
    );
  }
  return (
    <AdmittedImportSources current="mal">
      <PersonalMalImportPage />
    </AdmittedImportSources>
  );
}
