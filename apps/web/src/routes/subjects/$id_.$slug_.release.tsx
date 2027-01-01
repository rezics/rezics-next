import { SpecialistVisit } from '../../features/catalogue/specialist-visit';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { ReleaseFidelitySession } from '../../features/catalogue/release-fidelity/session';
import { getLocale } from '../../paraglide/runtime';
import { m } from '../../paraglide/messages.js';
import { canonicalReleaseInput, subjectReleaseSearch } from '../../subject/release-address';
import { loadCanonicalRelease } from '../../subject/release-load';
import { keepSearch } from '../../subject/subject-href';
import { ProjectBuilds } from '../../open-source-market/project-builds';

// Keep the server function identity on this route while Subject owns the address and read.
const canonicalRelease = createServerFn({ method: 'GET', strict: false })
  .validator(canonicalReleaseInput)
  .handler(loadCanonicalRelease);

export const Route = createFileRoute('/subjects/$id_/$slug_/release')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  validateSearch: subjectReleaseSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps, location }) => {
    const query = new URLSearchParams({ context: deps.context });
    for (const key of ['realm', 'reviewProperty', 'candidate', 'via'] as const)
      if (deps[key]) query.set(key, deps[key]);
    if (deps.launcher) {
      query.set('builds', '1');
      for (const [key, value] of Object.entries(deps.launcher)) if (value) query.set(key, value);
    }
    return canonicalRelease({
      data: {
        ...params,
        locale: getLocale(),
        context: deps.context,
        ...(deps.realm ? { realm: deps.realm } : {}),
        ...(deps.launcher ? { launcher: deps.launcher } : {}),
        hash: location.hash ? `#${location.hash.replace(/^#/, '')}` : '',
        search: keepSearch('', query.toString()),
      },
    });
  },
  head: () => ({ meta: [{ title: m.release_fidelity_title() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: ReleaseRoute,
});

function ReleaseRoute() {
  const { reviewProperty, candidate, context, realm, via, launcher } = Route.useSearch();
  const page = Route.useLoaderData();
  const locale = getLocale();
  if (launcher) {
    if (!('builds' in page) || !page.builds) return <p role="status">{m.launcher_download_unavailable()}</p>;
    return (
      <ProjectBuilds
        subject={page.canonical}
        label={page.label}
        type={page.type}
        query={launcher}
        results={page.builds}
      />
    );
  }
  return (
    <SpecialistVisit>
      <ReleaseFidelitySession
        identity={'identity' in page ? page.identity : undefined}
        id={page.id}
        locale={locale}
        acquisition={
          'buildsHref' in page && page.buildsHref ? (
            <a
              href={page.buildsHref}
              className="ui-control inline-flex items-center text-primary underline underline-offset-4"
            >
              {m.launcher_builds()}
            </a>
          ) : undefined
        }
        context={context}
        realm={realm}
        returnTo={via}
        initialReview={reviewProperty && candidate ? { property: reviewProperty, candidate } : undefined}
      />
    </SpecialistVisit>
  );
}
