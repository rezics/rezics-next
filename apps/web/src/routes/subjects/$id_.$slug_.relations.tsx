import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { contextSubjectAddress } from '../../features/pages/context-subject';
import { SubjectRelationsReader } from '../../features/pages/subject-relations';
import { SubjectChangesSession } from '../../features/catalogue/subject-changes-session';
import { subjectFrame } from '../../features/pages/subject-frame-model';
import { pageRelationProperties, subjectPageType } from '../../features/pages/subject-page-summary';
import { subjectDetailIdentity } from '../../features/pages/subject-read';
import { subjectTabs } from '../../features/pages/views';
import { getLocale } from '../../paraglide/runtime.js';
import {
  subjectCanonicalQuery,
  subjectRequestReader,
  subjectKernelClient,
  subjectFrameQuery,
  subjectLinksQuery,
  canonicalRedirect,
  accountHref,
  keepSearch,
  subjectPageQuery,
  subjectRelationsQuery,
  subjectUrlForView,
  subjectViewPaths,
  subjectViewPagesQuery,
} from '../../features/pages/subject-queries';
import { m } from '../../paraglide/messages.js';
import {
  validateViewCursor,
  validatePageRealm,
  validatePageNode,
  validateRelationEvidence,
} from '../../features/pages/view-cursor';
import { subjectHead } from '../../features/pages/subject-head';
import { pageHeadContext } from '../../shell/head-context';
import { subjectRouteSearchLimit, subjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { awaitSubjectRoute, readSubjectCanonicalQuery } from '../../features/pages/subject-canonical-lifetime';

const subjectIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const curiePattern = /^[A-Za-z][A-Za-z0-9_-]*:[A-Za-z0-9_.-]+$/;

const readRelations = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    const record = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
    const { id, slug, locale, property, cursor, search } = record;
    if (
      typeof id !== 'string' ||
      !subjectIdPattern.test(id) ||
      typeof slug !== 'string' ||
      slug.length > 128 ||
      typeof locale !== 'string' ||
      locale.length > 35 ||
      typeof search !== 'string' ||
      search.length > subjectRouteSearchLimit(search, typeof cursor === 'string' ? cursor : undefined)
    )
      throw notFound();
    if (
      property !== undefined &&
      (typeof property !== 'string' || !curiePattern.test(property) || property.length > 128)
    )
      throw notFound();
    validateViewCursor(cursor);
    return {
      realm: validatePageRealm(record.realm),
      reader: typeof record.reader === 'string' ? record.reader : null,
      id,
      slug,
      locale,
      search,
      property: property as string | undefined,
      cursor: cursor as string | undefined,
    };
  })
  .handler(async ({ data }) => {
    const signal = getRequest().signal;
    signal.throwIfAborted();
    if (data.realm)
      return { href: `/${data.locale}/subjects/${data.id}/${data.slug}`, paths: {} as Record<string, string> };
    const { loadContextSubject } = await import('../../features/pages/context-subject');
    const { client, authorization } = await subjectKernelClient(data.locale, data.realm, data.reader, signal);
    signal.throwIfAborted();
    const canonical = await loadContextSubject(client, data.id, data.locale, {
      realm: data.realm,
      authorization,
      signal,
    });
    signal.throwIfAborted();
    if (canonical.kind === 'missing') throw notFound();
    if (canonical.value.id !== data.id || canonical.value.slug !== data.slug || canonical.value.href.includes('/@'))
      throw redirect({
        href: keepSearch(subjectUrlForView(canonical.value, 'relations'), data.search),
        statusCode: 301,
        headers: { 'Cache-Control': 'private, no-store' },
      });

    return { href: canonical.value.href, paths: subjectViewPaths(canonical.value.paths, 'relations') };
  });

export const Route = createFileRoute('/subjects/$id_/$slug_/relations')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  // Validate the cursor in the loader so invalid input answers the not-found document.
  validateSearch: (search: Record<string, unknown>) => {
    const node = validatePageNode(search.node);
    const streamProperty = search.streamProperty;
    const streamDirection = search.streamDirection;
    const validatedStreamDirection: 'forward' | 'inverse' | undefined =
      streamDirection === 'forward' || streamDirection === 'inverse' ? streamDirection : undefined;
    if (
      (streamProperty !== undefined &&
        (typeof streamProperty !== 'string' ||
          !streamProperty.trim() ||
          streamProperty.length > 256 ||
          /[\u0000-\u001f\u007f]/u.test(streamProperty))) ||
      (streamDirection !== undefined && streamDirection !== 'forward' && streamDirection !== 'inverse') ||
      ((streamProperty !== undefined || streamDirection !== undefined) &&
        (node === undefined || streamProperty === undefined || streamDirection === undefined))
    )
      throw notFound();
    const evidence = validateRelationEvidence(search.evidenceProperty, search.evidence, search.evidenceKey);
    return {
      ...(typeof search.property === 'string' && search.property.length <= 128 ? { property: search.property } : {}),
      cursor: search.cursor,
      realm: validatePageRealm(search.realm),
      node,
      ...(typeof streamProperty === 'string' ? { streamProperty } : {}),
      ...(validatedStreamDirection ? { streamDirection: validatedStreamDirection } : {}),
      ...(evidence
        ? {
            evidence: evidence.target,
            evidenceProperty: evidence.property,
            ...(evidence.key ? { evidenceKey: evidence.key } : {}),
          }
        : {}),
      via: subjectVisitReturn(search.via, getLocale()),
    };
  },
  loaderDeps: ({ search }) => ({
    property: search.property,
    cursor: search.cursor,
    realm: search.realm,
    node: search.node,
    streamProperty: search.streamProperty,
    streamDirection: search.streamDirection,
    via: search.via,
  }),
  loader: async ({ params, deps, location, context, abortController }) => {
    const signal = abortController.signal;
    const reader = await awaitSubjectRoute(signal, () => subjectRequestReader({ data: { realm: deps.realm }, signal }));
    const cursor = validateViewCursor(deps.cursor);
    let canonical = await awaitSubjectRoute(signal, () =>
      readRelations({
        data: {
          realm: deps.realm,
          reader,
          id: params.id,
          slug: params.slug,
          locale: getLocale(),
          property: deps.property,
          cursor,
          search: keepSearch('', location.searchStr, location.hash),
        },
        signal,
      }),
    );
    // Configured groups use their native incoming/outgoing descriptors and independent signed continuations.
    // Keep the older Global property-only URL for callers whose profile has no corresponding view node.
    if (!deps.property || deps.realm || deps.node) {
      const loaded = await awaitSubjectRoute(signal, () =>
        context.queryClient.fetchQuery(
          subjectViewPagesQuery(params.id, getLocale(), 'relations', cursor, deps.realm, deps.node, reader),
        ),
      );
      signal.throwIfAborted();
      if ('visitRedirect' in loaded && typeof loaded.visitRedirect === 'string')
        throw redirect(canonicalRedirect(loaded.visitRedirect, location.searchStr, location.hash));
      if (loaded.kind === 'redirect') {
        if ('target' in loaded && loaded.target === 'account')
          throw redirect(
            canonicalRedirect(accountHref(getLocale(), loaded.id, 'relations'), location.searchStr, location.hash),
          );
        const survivor = await readSubjectCanonicalQuery(
          context.queryClient,
          subjectCanonicalQuery(loaded.id, getLocale(), deps.realm, reader),
          signal,
        );
        if (survivor.kind === 'missing') throw notFound();
        throw redirect(
          canonicalRedirect(subjectUrlForView(survivor.value, 'relations'), location.searchStr, location.hash),
        );
      }
      if (loaded.kind !== 'page') throw notFound();
      if (deps.realm) {
        const address = contextSubjectAddress(loaded.overview, getLocale());
        if (address.slug !== params.slug)
          throw redirect(canonicalRedirect(subjectUrlForView(address, 'relations'), location.searchStr, location.hash));
        canonical = { href: address.href, paths: subjectViewPaths(address.paths, 'relations') };
      }
      const frame = subjectFrame(loaded.overview, getLocale());
      if (!frame) throw notFound();
      const type = subjectPageType(loaded.overview);
      const [typeData, relations] = await awaitSubjectRoute(signal, () =>
        Promise.all([
          context.queryClient.ensureQueryData(subjectFrameQuery(type ?? '', getLocale())),
          context.queryClient.ensureQueryData(subjectRelationsQuery(pageRelationProperties(loaded.page), getLocale())),
        ]),
      );
      return {
        configured: true as const,
        reader,
        page: loaded.page,
        detailIdentity: subjectDetailIdentity(loaded.overview, 'relations'),
        title: frame.title.text,
        frame,
        tabs: subjectTabs(loaded.overview),
        type: typeData,
        relations,
        paths: canonical.paths,
        cursor,
        realm: deps.realm,
        via: deps.via,
        node: deps.node,
        streamProperty: deps.streamProperty,
        streamDirection: deps.streamDirection,
      };
    }
    const [overview, links] = await awaitSubjectRoute(signal, () =>
      Promise.all([
        context.queryClient.fetchQuery(subjectPageQuery(params.id, getLocale(), 'overview')),
        // Restart can revisit a previously empty window or the same failed first page.
        context.queryClient.fetchQuery({
          ...subjectLinksQuery(params.id, getLocale(), deps.property, cursor),
          staleTime: 0,
        }),
      ]),
    );
    signal.throwIfAborted();
    if (links.status === 400) throw notFound();
    if (overview.kind === 'redirect') {
      if (overview.target === 'account')
        throw redirect(
          canonicalRedirect(accountHref(getLocale(), overview.id, 'relations'), location.searchStr, location.hash),
        );
      const survivor = await readSubjectCanonicalQuery(
        context.queryClient,
        subjectCanonicalQuery(overview.id, getLocale()),
        signal,
      );
      if (survivor.kind === 'missing') throw notFound();
      throw redirect({
        href: keepSearch(subjectUrlForView(survivor.value, 'relations'), location.searchStr, location.hash),
        statusCode: 301,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    if (overview.kind !== 'page') throw notFound();
    const frame = subjectFrame(overview.page, getLocale());
    if (!frame) throw notFound();
    const type = subjectPageType(overview.page);
    const body: Record<string, unknown> = links.status === 200 ? (links.body as Record<string, unknown>) : {};
    const properties = new Set<string>(deps.property ? [deps.property] : []);
    if (Array.isArray(body.links))
      for (const link of body.links) if (typeof link?.property === 'string') properties.add(link.property);
    const [typeData, relations] = await awaitSubjectRoute(signal, () =>
      Promise.all([
        type
          ? context.queryClient.ensureQueryData(subjectFrameQuery(type, getLocale()))
          : Promise.resolve({ label: undefined, ratio: undefined, schemaOrgType: undefined }),
        context.queryClient.ensureQueryData(subjectRelationsQuery([...properties], getLocale())),
      ]),
    );
    return {
      configured: false as const,
      reader,
      page: overview.page,
      title: frame.title.text,
      frame,
      tabs: subjectTabs(overview.page),
      type: typeData,
      relations,
      body,
      paths: canonical.paths,
      cursor,
      realm: undefined,
      via: deps.via,
    };
  },
  head: ({ loaderData, match }) =>
    loaderData
      ? subjectHead(loaderData.page, {
          ...pageHeadContext(match.pathname),
          paths: loaderData.paths,
          ...(loaderData.type.label ? { typeLabel: loaderData.type.label } : {}),
          ...(loaderData.type.schemaOrgType ? { schemaOrgType: loaderData.type.schemaOrgType } : {}),
          view: 'relations',
          viewLabel: m.subject_relations(),
          ...(loaderData.cursor === undefined ? {} : { cursor: loaderData.cursor }),
          includeJsonLd: false,
        })
      : { meta: [{ title: m.not_found_heading() }] },
  component: RelationsRoute,
});

function RelationsRoute() {
  return <SubjectRelationsReader history={SubjectChangesSession} />;
}
