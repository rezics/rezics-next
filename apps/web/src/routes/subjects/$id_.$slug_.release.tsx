import { SpecialistVisit } from '../../features/catalogue/specialist-profile';
import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { ReleaseFidelitySession } from '../../features/catalogue/release-fidelity/session';
import { getLocale } from '../../paraglide/runtime';
import { releaseSearch, releaseVisitFromHash } from '../../features/catalogue/release-fidelity/navigation';
import { subjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { pickText } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { canonicalRedirect, keepSearch, subjectHref } from '../../subject/subject-href';
import { candidateContext } from '../../features/catalogue/candidate-context';
import {
  launcherReleaseRef,
  projectReleaseHref,
  readProjectRelease,
  type LauncherReleaseRef,
} from '../../open-source-market/project-release-data';
import { ProjectRelease } from '../../open-source-market/project-release';

const canonicalRelease = createServerFn({ method: 'GET', strict: false })
  .validator(
    (input: {
      id: string;
      slug: string;
      locale: string;
      search: string;
      hash: string;
      context: string;
      realm?: string;
      launcher?: LauncherReleaseRef;
    }) => {
      if (
        !input ||
        typeof input.id !== 'string' ||
        input.id.length > 128 ||
        typeof input.slug !== 'string' ||
        input.slug.length > 768 ||
        typeof input.locale !== 'string' ||
        typeof input.search !== 'string' ||
        input.search.length > 32768
      )
        throw notFound();
      if (input.hash && !releaseVisitFromHash(input.hash)) throw notFound();
      if (input.launcher !== undefined && !launcherReleaseRef(input.launcher?.packageId, input.launcher?.releaseId))
        throw notFound();
      releaseSearch({ context: input.context, realm: input.realm });
      return input;
    },
  )
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    // A Realm is not a native Context override. Let the mounted reader explain its unsupported address.
    if (data.realm) return { id: data.id };
    const { subjectKernelClient } = await import('../../features/pages/subject-queries');
    const { client, authorization } = await subjectKernelClient(data.locale, data.context);
    const read = (id: string) =>
      client.subjects({ id }).get({
        query: { context: data.context, language: data.locale },
        headers: authorization ? { authorization } : {},
        fetch: { redirect: 'manual' },
      });
    let current = await read(data.id);
    if (current.status === 308) {
      const body = current.data ?? current.error?.value;
      const target = body && 'redirect' in body ? body.redirect : undefined;
      if (!target || target.from !== data.id || typeof target.to !== 'string') throw notFound();
      current = await read(target.to);
    }
    if (current.status !== 200 || !current.data) return { id: data.id };
    if (current.data.subject.context !== data.context) return { id: data.id };
    const canonical = subjectHref(
      { id: current.data.subject.id, label: pickText(current.data.subject.labels, data.locale).text },
      data.locale,
    );
    if (canonical.params.id !== data.id || canonical.params.slug !== data.slug)
      throw redirect(canonicalRedirect(`${canonical.href}/release`, data.search, data.hash));
    const { id, type } = current.data.subject;
    // Only an anonymous public reading may supply the guest heading.
    const identity =
      authorization || data.context !== candidateContext
        ? undefined
        : {
            id,
            href: canonical.href,
            typeId: type,
            summary: current.data.summary,
            label:
              pickText(current.data.subject.labels, data.locale).text ||
              m.subject_value_unlabelled({}, { locale: data.locale as never }),
          };
    if (!data.launcher || data.context !== candidateContext) return { id, identity };
    const { kernelClient } = await import('../../kernel/client');
    const selected = await readProjectRelease(kernelClient(data.locale), id, data.launcher, getRequest().signal);
    const alternatives =
      selected?.state === 'unavailable'
        ? selected.alternatives.map(({ ref, version }) => ({
            id: ref.releaseId,
            href: projectReleaseHref(canonical, ref, data.search, data.hash),
            version,
          }))
        : [];
    return {
      id,
      identity,
      projectRelease: selected?.state === 'published' ? selected.data : undefined,
      alternatives,
      type,
    };
  });

export const Route = createFileRoute('/subjects/$id_/$slug_/release')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  validateSearch: (input: Record<string, unknown>) => {
    try {
      const { launcherPackage, launcherRelease, ...reader } = input;
      const launcher = launcherReleaseRef(launcherPackage, launcherRelease);
      if ((launcherPackage !== undefined || launcherRelease !== undefined) && !launcher) throw notFound();
      const selected = releaseSearch(reader);
      const via = subjectVisitReturn(input.via, getLocale());
      if (input.via !== undefined && !via) throw notFound();
      return {
        ...selected,
        via,
        launcherPackage: launcher?.packageId,
        launcherRelease: launcher?.releaseId,
      };
    } catch {
      throw notFound();
    }
  },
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
