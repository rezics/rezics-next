import { ComposedSubjectViewReader, SubjectCommunityReader } from '../../features/pages/subject-view-reader';
import { questionListReturn } from '../../threads/publication-return';
import { subjectReplyStatus } from '../../threads/subject-discussion-selection';
import { contextSubjectAddress } from '../../features/pages/context-subject';
import { isView, literaryReaderType, type View } from '@rezics/composition';
import { bookReviewWindowSearch } from '../../shell/reading-continuity';
import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { viewLabel } from '../../features/pages/view-labels';
import { pageRelationProperties, subjectPageType } from '../../features/pages/subject-page-summary';
import { readSubjectDiscussionVisit } from '../../features/pages/subject-discussion-actions';
import { subjectFrame } from '../../features/pages/subject-frame-model';
import { subjectDetailIdentity } from '../../features/pages/subject-read';
import { subjectTabs } from '../../features/pages/views';
import {
  subjectCanonicalQuery,
  subjectRequestReader,
  subjectKernelClient,
  subjectVerification,
  subjectPageQuery,
  subjectFrameQuery,
  canonicalRedirect,
  accountHref,
  keepSearch,
  subjectUrlForView,
  subjectViewPaths,
  subjectViewPagesQuery,
  subjectRelationsQuery,
} from '../../features/pages/subject-queries';
import {
  validateViewCursor,
  validatePageBoard,
  validatePageRealm,
  validatePageNode,
  validateSubjectReviewQuery,
  validateSubjectThreadSort,
} from '../../features/pages/view-cursor';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHead } from '../../features/pages/subject-head';
import { pageHeadContext } from '../../shell/head-context';
import { subjectRouteSearchLimit, subjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { SubjectViewError } from '../../subject/view-error';
import { awaitSubjectRoute, readSubjectCanonicalQuery } from '../../features/pages/subject-canonical-lifetime';

function subjectViewLabel(view: unknown): string {
  if (view === 'questions') return m.subject_questions();
  return isView(view) ? viewLabel(view) : '';
}

const readView = createServerFn({ method: 'GET', strict: false })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('id' in input) ||
      typeof input.id !== 'string' ||
      input.id.length > 128 ||
      !('slug' in input) ||
      typeof input.slug !== 'string' ||
      input.slug.length > 128 ||
      !('view' in input) ||
      !isView(input.view) ||
      !('locale' in input) ||
      typeof input.locale !== 'string' ||
      !('search' in input) ||
      typeof input.search !== 'string' ||
      input.search.length >
        subjectRouteSearchLimit(
          input.search,
          'cursor' in input && typeof input.cursor === 'string' ? input.cursor : undefined,
        )
    )
      throw notFound();
    const cursor = validateViewCursor('cursor' in input ? input.cursor : undefined);
    return {
      reader: 'reader' in input && typeof input.reader === 'string' ? input.reader : null,
      id: input.id,
      slug: input.slug,
      view: input.view,
      locale: input.locale,
      search: input.search,
      cursor,
    };
  })
  .handler(async ({ data }) => {
    const signal = getRequest().signal;
    signal.throwIfAborted();
    const { loadContextSubject } = await import('../../features/pages/context-subject');
    const { client, authorization } = await subjectKernelClient(data.locale, undefined, data.reader, signal);
    signal.throwIfAborted();
    const canonical = await loadContextSubject(client, data.id, data.locale, {
      authorization,
      signal,
    });
    signal.throwIfAborted();
    if (canonical.kind === 'missing') throw notFound();
    if (canonical.value.id !== data.id || canonical.value.slug !== data.slug || canonical.value.href.includes('/@'))
      throw redirect(canonicalRedirect(subjectUrlForView(canonical.value, data.view), data.search));

    return {
      href: canonical.value.href,
      paths: subjectViewPaths(canonical.value.paths, data.view),
      verification: await subjectVerification(),
    };
  });

export const Route = createFileRoute('/subjects/$id_/$slug_/$view')({
  staticData: { publicCache: false, readingWindowSearch: bookReviewWindowSearch },
  staleTime: 0,
  gcTime: 0,
  shouldReload: true,
  errorComponent: SubjectViewError,
  // Validate the cursor in the loader so invalid input answers the not-found document.
  validateSearch: (search: Record<string, unknown>) => {
    const node = validatePageNode(search.node);
    const realm = validatePageRealm(search.realm);
    const replyStatus = subjectReplyStatus(search.replyStatus);
    const streamProperty = search.streamProperty;
    const streamDirection = search.streamDirection;
    const validatedStreamDirection: 'forward' | 'inverse' | undefined =
      streamDirection === 'forward' || streamDirection === 'inverse' ? streamDirection : undefined;
    if (
      (search.cursor !== undefined && node === undefined) ||
      (search.replyStatus !== undefined && !replyStatus) ||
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
    return {
      cursor: search.cursor,
      communityCursor: validateViewCursor(search.communityCursor),
      replyStatus,
      realmsCursor: validateViewCursor(search.realmsCursor),
      realm,
      reviewPlace: validatePageRealm(search.reviewPlace),
      placeReturn: questionListReturn(search.placeReturn, realm, getLocale()),
      board: validatePageBoard(search.board),
      node,
      q: search.q,
      reviewTagId: search.reviewTagId,
      ratingQuestionId: search.ratingQuestionId,
      stars: search.stars,
      sort: search.sort,
      ...(typeof streamProperty === 'string' ? { streamProperty } : {}),
      ...(validatedStreamDirection ? { streamDirection: validatedStreamDirection } : {}),
      via: subjectVisitReturn(search.via, getLocale()),
    };
  },
  loaderDeps: ({ search }) => ({
    cursor: search.cursor,
    communityCursor: search.communityCursor,
    replyStatus: search.replyStatus,
    realmsCursor: search.realmsCursor,
    realm: search.realm,
    reviewPlace: search.reviewPlace,
    placeReturn: search.placeReturn,
    board: search.board,
    node: search.node,
    q: search.q,
    reviewTagId: search.reviewTagId,
    ratingQuestionId: search.ratingQuestionId,
    stars: search.stars,
    sort: search.sort,
    streamProperty: search.streamProperty,
    streamDirection: search.streamDirection,
    via: search.via,
  }),
  loader: async ({ params, location, context, deps, abortController }) => {
    const signal = abortController.signal;
    const requested = params.view;
    if ((!isView(requested) && requested !== 'questions') || requested === 'overview') throw notFound();
    const view = requested as Exclude<View, 'overview'> | 'questions';
    if (deps.reviewPlace && (view !== 'reviews' || deps.realm || deps.board || deps.streamProperty)) throw notFound();
    const discussion = view === 'questions' || (view === 'discussion' && !deps.realm && !deps.board && !deps.node);
    if (discussion) {
      if (
        deps.board ||
        deps.node ||
        deps.cursor ||
        deps.streamProperty ||
        deps.streamDirection ||
        deps.q !== undefined ||
        deps.reviewTagId !== undefined ||
        deps.ratingQuestionId !== undefined ||
        deps.stars !== undefined ||
        (view === 'questions' && deps.realmsCursor !== undefined)
      )
        throw notFound();
      const locale = getLocale();
      const sort = deps.sort === 'active' ? 'active' : validateSubjectThreadSort(deps.sort, 'discussion');
      const search = new URLSearchParams({
        ...(sort ? { sort } : {}),
        ...(deps.replyStatus ? { replyStatus: deps.replyStatus } : {}),
        ...(deps.realm ? { realm: deps.realm } : {}),
        ...(view === 'questions' && deps.placeReturn ? { placeReturn: deps.placeReturn } : {}),
        ...(deps.communityCursor ? { communityCursor: deps.communityCursor } : {}),
        ...(deps.realmsCursor ? { realmsCursor: deps.realmsCursor } : {}),
      }).toString();
      const canonical = await readSubjectCanonicalQuery(
        context.queryClient,
        subjectCanonicalQuery(params.id, locale),
        signal,
      );
      if (canonical.kind === 'missing') throw notFound();
      const identity = canonical.value;
      if (identity.id !== params.id || identity.slug !== params.slug || identity.href.includes('/@'))
        throw redirect(canonicalRedirect(subjectUrlForView(identity, view), search, location.hash));
      const overview = await awaitSubjectRoute(signal, () =>
        context.queryClient.fetchQuery(subjectPageQuery(params.id, locale, 'overview')),
      );
      if (overview.kind !== 'page' || overview.page.account) throw notFound();
      const frame = subjectFrame(overview.page, locale);
      if (!frame) throw notFound();
      const [type, read] = await awaitSubjectRoute(signal, () =>
        Promise.all([
          context.queryClient.ensureQueryData(subjectFrameQuery(frame.type, locale)),
          readSubjectDiscussionVisit({
            data: {
              id: frame.id,
              sort,
              replyStatus: deps.replyStatus,
              view,
              locale,
              ...(deps.realm ? { realm: deps.realm } : {}),
              ...(deps.communityCursor ? { communityCursor: deps.communityCursor } : {}),
              ...(deps.realmsCursor ? { realmsCursor: deps.realmsCursor } : {}),
            },
            signal,
          }),
        ]),
      );
      const tabs = subjectTabs(overview.page);
      if (!tabs.some((tab) => tab.view === 'discussion')) tabs.push({ view: 'discussion' });
      return {
        kind: 'community' as const,
        href: identity.href,
        paths: subjectViewPaths(identity.paths, view),
        type,
        frame,
        page: overview.page,
        tabs,
        read,
        view,
        visitHref: keepSearch(subjectUrlForView(identity, view), search),
        authoringRealm: deps.realm,
        cursor: deps.communityCursor ?? deps.realmsCursor,
      };
    }
    if (deps.communityCursor !== undefined || deps.realmsCursor !== undefined || deps.replyStatus !== undefined)
      throw notFound();
    const reader =
      deps.realm || deps.board || deps.reviewPlace
        ? await awaitSubjectRoute(signal, () =>
            subjectRequestReader({ data: { realm: deps.realm ?? deps.reviewPlace, board: deps.board }, signal }),
          )
        : null;
    const cursor = validateViewCursor(deps.cursor);
    const reviewQuery = validateSubjectReviewQuery(
      deps.q === undefined &&
        deps.reviewTagId === undefined &&
        deps.ratingQuestionId === undefined &&
        deps.stars === undefined
        ? undefined
        : { q: deps.q, reviewTagId: deps.reviewTagId, ratingQuestionId: deps.ratingQuestionId, stars: deps.stars },
      view,
    );
    const locale = getLocale();
    const globalVisit = !deps.realm && !deps.board;
    const search = keepSearch('', location.searchStr, location.hash);
    if (globalVisit && search.length > subjectRouteSearchLimit(search, cursor)) throw notFound();
    const scopedCanonical =
      !deps.realm && deps.board
        ? await awaitSubjectRoute(signal, () =>
            readView({
              data: {
                reader,
                id: params.id,
                slug: params.slug,
                view,
                locale,
                search,
                cursor,
              },
              signal,
            }),
          )
        : undefined;
    // Reuse the current native reading for the head, never a retained navigation result.
    const communityQuery = subjectViewPagesQuery(
      params.id,
      locale,
      view,
      cursor,
      deps.realm,
      deps.node,
      reader,
      deps.board,
      reviewQuery,
      globalVisit ? params.slug : undefined,
      undefined,
      validateSubjectThreadSort(deps.sort, view),
      deps.reviewPlace,
    );
    const loaded = await awaitSubjectRoute(signal, () => context.queryClient.fetchQuery(communityQuery));
    signal.throwIfAborted();
    if ('visitRedirect' in loaded && typeof loaded.visitRedirect === 'string')
      throw redirect(canonicalRedirect(loaded.visitRedirect, search));
    const canonical = ('visit' in loaded && loaded.visit) || scopedCanonical;
    if (loaded.kind === 'missing') {
      const overview = await awaitSubjectRoute(signal, () =>
        context.queryClient.fetchQuery(
          subjectPageQuery(params.id, getLocale(), 'overview', deps.realm, reader, deps.board),
        ),
      );
      if (overview.kind !== 'page') throw notFound();
      const href = canonical?.href ?? `/${locale}/subjects/${params.id}/${params.slug}`;
      throw redirect(canonicalRedirect(href, location.searchStr, location.hash, 302));
    }
    if (loaded.kind === 'redirect') {
      if (loaded.target === 'account')
        throw redirect({
          href: keepSearch(accountHref(locale, loaded.id, view), location.searchStr, location.hash),
          statusCode: 301,
          headers: { 'Cache-Control': 'private, no-store' },
        });
      const survivor = await readSubjectCanonicalQuery(
        context.queryClient,
        subjectCanonicalQuery(loaded.id, locale, deps.realm, reader),
        signal,
      );
      if (survivor.kind === 'missing') throw notFound();
      throw redirect({
        href: keepSearch(subjectUrlForView(survivor.value, view), location.searchStr, location.hash),
        statusCode: 301,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    let href: string;
    let paths: ReturnType<typeof subjectViewPaths>;
    if (canonical) {
      ({ href, paths } = canonical);
    } else {
      const address = contextSubjectAddress(loaded.overview, locale);
      if (address.slug !== params.slug)
        throw redirect(canonicalRedirect(subjectUrlForView(address, view), location.searchStr, location.hash));
      href = address.href;
      paths = subjectViewPaths(address.paths, view);
    }
    const frame = subjectFrame(loaded.overview, locale);
    if (!frame) throw notFound();
    const tabs = subjectTabs(loaded.overview);
    if (
      (loaded.overview.views !== undefined && !loaded.overview.views.includes(view)) ||
      ((view === 'reviews' || view === 'discussion') && !tabs.some((tab) => tab.view === view))
    ) {
      const survivor = await readSubjectCanonicalQuery(
        context.queryClient,
        subjectCanonicalQuery(params.id, locale, deps.realm, reader),
        signal,
      );
      if (survivor.kind === 'missing') throw notFound();
      throw redirect(canonicalRedirect(subjectUrlForView(survivor.value), location.searchStr, location.hash, 302));
    }
    const type = subjectPageType(loaded.overview);
    const [typeData, relations] = await awaitSubjectRoute(signal, () =>
      Promise.all([
        loaded.bookFrame ?? context.queryClient.ensureQueryData(subjectFrameQuery(type ?? '', locale)),
        deps.streamProperty
          ? context.queryClient.ensureQueryData(subjectRelationsQuery(pageRelationProperties(loaded.page), locale))
          : Promise.resolve(undefined),
      ]),
    );
    const nextHref =
      loaded.next !== undefined
        ? `${href}/${encodeURIComponent(view)}?${new URLSearchParams({
            ...(loaded.node ? { node: loaded.node } : {}),
            cursor: loaded.next,
            ...(deps.realm ? { realm: deps.realm } : {}),
            ...(deps.board ? { board: deps.board } : {}),
            ...(deps.streamProperty ? { streamProperty: deps.streamProperty } : {}),
            ...(deps.streamDirection ? { streamDirection: deps.streamDirection } : {}),
            ...(deps.via ? { via: deps.via } : {}),
          })}`
        : undefined;
    const currentHref = location.publicHref;
    return {
      kind: 'composed' as const,
      href,
      paths,
      verification: scopedCanonical?.verification ?? loaded.verification,
      currentHref,
      publicBookReview:
        view === 'reviews' &&
        !deps.realm &&
        !deps.reviewPlace &&
        !deps.board &&
        reader === null &&
        literaryReaderType(frame.type, frame.summary?.types),
      reader,
      view,
      page: loaded.page,
      detailIdentity: subjectDetailIdentity(loaded.overview, view),
      communityQueryKey: communityQuery.queryKey,
      shareCard: loaded.shareCard,
      type: typeData,
      frame,
      tabs,
      title: frame.title.text,
      cursor,
      nextHref,
      realm: deps.realm,
      reviewPlace: deps.reviewPlace,
      node: deps.node,
      streamProperty: deps.streamProperty,
      streamDirection: deps.streamDirection,
      relations,
    };
  },
  head: ({ loaderData, match }) =>
    loaderData
      ? subjectHead(loaderData.page, {
          ...pageHeadContext(match.pathname),
          paths: loaderData.paths,
          ...(loaderData.kind === 'composed' ? { shareCard: loaderData.shareCard, realm: loaderData.realm } : {}),
          ...(loaderData.type.label ? { typeLabel: loaderData.type.label } : {}),
          ...(loaderData.type.schemaOrgType ? { schemaOrgType: loaderData.type.schemaOrgType } : {}),
          view: loaderData.view,
          viewLabel: subjectViewLabel(loaderData.view),
          ...(loaderData.cursor === undefined ? {} : { cursor: loaderData.cursor }),
          includeJsonLd: false,
        })
      : { meta: [{ title: m.not_found_heading() }] },
  component: SubjectViewRoute,
});

function SubjectViewRoute() {
  const data = Route.useLoaderData();
  return data.kind === 'community' ? (
    <SubjectCommunityReader data={data} />
  ) : (
    <ComposedSubjectViewReader data={data} subjectViewLabel={subjectViewLabel} />
  );
}
