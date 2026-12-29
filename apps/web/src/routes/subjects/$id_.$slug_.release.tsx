import { SpecialistVisit } from '../../features/catalogue/specialist-visit';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { ReleaseFidelitySession } from '../../features/catalogue/release-fidelity/session';
import { getLocale } from '../../paraglide/runtime';
import { m } from '../../paraglide/messages.js';
import { canonicalReleaseInput, subjectReleaseSearch } from '../../subject/release-address';
import { loadCanonicalRelease } from '../../subject/release-load';
import { keepSearch } from '../../subject/subject-href';
import { ProjectRelease } from '../../open-source-market/project-release';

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
    for (const key of ['realm', 'reviewProperty', 'candidate', 'via', 'launcherPackage', 'launcherRelease'] as const)
      if (deps[key]) query.set(key, deps[key]);
    return canonicalRelease({
      data: {
        ...params,
        locale: getLocale(),
        context: deps.context,
        ...(deps.realm ? { realm: deps.realm } : {}),
        ...(deps.launcherPackage && deps.launcherRelease
          ? { launcher: { packageId: deps.launcherPackage, releaseId: deps.launcherRelease } }
          : {}),
        hash: location.hash ? `#${location.hash.replace(/^#/, '')}` : '',
        search: keepSearch('', query.toString()),
      },
    });
  },
  head: () => ({ meta: [{ title: m.release_fidelity_title() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: ReleaseRoute,
});

function ReleaseRoute() {
  const { reviewProperty, candidate, context, realm, via } = Route.useSearch();
  const page = Route.useLoaderData();
  const locale = getLocale();
  return (
    <SpecialistVisit>
      <ReleaseFidelitySession
        identity={'identity' in page ? page.identity : undefined}
        id={page.id}
        locale={locale}
        acquisition={
          'type' in page && page.type ? (
            <ProjectRelease
              data={page.projectRelease}
              alternatives={page.alternatives ?? []}
              context={{ subjectId: page.id, subjectType: page.type, locale }}
            />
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
