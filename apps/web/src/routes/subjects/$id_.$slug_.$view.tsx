import { ClassificationReaderContext } from '../../features/pages/subject-classification-assessment-view';
import { useOperationAdmission } from '../../kernel/exposure';
import { questionListReturn } from '../../threads/publication-return';
import { subjectReplyStatus } from '../../threads/subject-discussion-selection';
import { SubjectCommunityRealmSettings } from '../../community/subject-community-realm-settings';
import { contextSubjectAddress } from '../../features/pages/context-subject';
import { PendingPage } from '../../shell/pending';
import { subjectReaderPartition, useSubjectReaderRefresh } from '../../features/pages/context-reader';
import { useSubjectPersonalReader } from '../../features/pages/subject-personal-reader';
import { isView, literaryReaderType, type PageContinuation, type View } from '@rezics/composition';
import { useQuery } from '@tanstack/react-query';
import { useContext, useState } from 'react';
import { RatingControlContext } from '../../features/pages/rating-control-context';
import { workQuestionDomain } from '../../features/pages/work-question-domain';
import { useReaderVisit } from '../../reader/lifetime';
import { ReadingUpdateContext, bookReviewWindowSearch } from '../../shell/reading-continuity';
import { createFileRoute, notFound, redirect, useLocation, useRouter } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { SubjectLink, subjectPageMessages, viewTabLabels } from '../../features/pages/route-support';
import { pageRelationProperties, subjectPageType } from '../../features/pages/subject-page-summary';
import { WorkFranchiseReading } from '../../features/pages/showcase-work';
import { SubjectFrame, SubjectViewPage } from '../../features/pages/subject-frame';
import { readSubjectDiscussionVisit } from '../../features/pages/subject-discussion-actions';
import { SubjectDiscussionView } from '../../features/pages/subject-discussion-view';
import { subjectFrame } from '../../features/pages/subject-frame-model';
import { SubjectLibraryLeaf } from '../../features/pages/subject-library-leaf';
import { subjectHref } from '../../subject/subject-href';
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
import { useSession } from '../../session/query';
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
import { subjectReviewArrival } from '../../features/pages/subject-review-arrival';
import { SubjectCandidateCuration } from '../../features/pages/subject-candidate-curation';
import { SubjectViewError } from '../../subject/view-error';
import { awaitSubjectRoute, readSubjectCanonicalQuery } from '../../features/pages/subject-canonical-lifetime';

const viewLabel = {
  overview: () => m.subject_overview(),
  gallery: () => m.subject_gallery(),
  requirements: () => m.subject_requirements(),
  releases: () => m.subject_releases(),
  editions: () => m.subject_editions(),
  contents: () => m.subject_contents(),
  characters: () => m.subject_characters(),
  appearances: () => m.subject_appearances(),
  credits: () => m.subject_credits(),
  works: () => m.subject_works(),
  relations: () => m.subject_relations(),
  posts: () => m.subject_posts(),
  reviews: () => m.subject_reviews(),
  discussion: () => m.subject_discussion(),
  questions: () => m.subject_questions(),
  lists: () => m.subject_lists(),
  collections: () => m.subject_collections(),
  details: () => m.subject_details(),
} satisfies Record<View | 'questions', () => string>;

function subjectViewLabel(view: unknown): string {
  return view === 'questions' || isView(view) ? viewLabel[view]() : '';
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

type SubjectRouteData = ReturnType<typeof Route.useLoaderData>;

function SubjectViewRoute() {
  const data = Route.useLoaderData();
  return data.kind === 'community' ? <SubjectCommunityRoute data={data} /> : <ComposedSubjectViewRoute data={data} />;
}

function SubjectCommunityRoute({ data }: { data: Extract<SubjectRouteData, { kind: 'community' }> }) {
  const session = useSession();
  const router = useRouter();
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const locale = getLocale();
  const currentReader = subjectReaderPartition(data.frame.id, data.read.reader, session);
  const admitted = useSubjectReaderRefresh(data.read.reader, currentReader);
  const location = useLocation();
  const visitKey = JSON.stringify([location.state.__TSR_key, location.publicHref, data.read.reader, data.read.now]);
  const visit = useReaderVisit(visitKey, locale, getLocale);
  const identified = session.state === 'signed-in' || session.state === 'signed-out';
  if (!admitted) return <PendingPage />;
  return (
    <SubjectDiscussionView
      read={data.read}
      rowActions={
        identified && visit.isCurrent()
          ? {
              reader: data.read.reader,
              origin: { key: visitKey, isCurrent: visit.isCurrent },
              verification: data.read.verification,
            }
          : undefined
      }
      view={data.view}
      base={data.href}
      visitHref={data.visitHref}
      routeHash={location.hash}
      subjectId={data.frame.id}
      selectedRealm={data.authoringRealm}
      locale={locale}
      onRetry={() => router.invalidate()}
      settings={
        data.view === 'discussion' && session.state === 'signed-in' ? (
          <SubjectCommunityRealmSettings
            subjectId={data.frame.id}
            realms={data.read.realms?.state === 'ready' ? data.read.realms.items : []}
            onSaved={async () => {
              if (search.communityCursor || search.realmsCursor) {
                await navigate({
                  search: (previous) => ({ ...previous, communityCursor: undefined, realmsCursor: undefined }),
                  resetScroll: false,
                  replace: true,
                });
              } else await router.invalidate();
            }}
          />
        ) : undefined
      }
      frame={
        <SubjectFrame
          frame={data.frame}
          locale={locale}
          link={SubjectLink}
          unlabelled={m.subject_value_unlabelled()}
          coverLabels={{
            withheld: m.subject_cover_withheld(),
            reveal: m.subject_cover_reveal(),
            credit: m.subject_cover_credit(),
            via: m.subject_cover_via(),
          }}
          {...(data.type.label ? { typeLabel: data.type.label } : {})}
          {...(data.type.ratio ? { ratio: data.type.ratio } : {})}
          tabs={data.tabs}
          tabLabels={viewTabLabels()}
          view="discussion"
          {...(data.view === 'questions' ? { activeTab: 'questions' } : {})}
          library={<SubjectLibraryLeaf frame={data.frame} locale={locale} session={session} />}
        />
      }
    />
  );
}

function ComposedSubjectViewRoute({ data }: { data: Extract<SubjectRouteData, { kind: 'composed' }> }) {
  const {
    type,
    frame,
    tabs,
    view,
    cursor,
    nextHref,
    realm,
    node,
    streamProperty,
    streamDirection,
    relations,
    reader: initialReader,
    page,
    detailIdentity,
    verification,
    communityQueryKey,
    currentHref: readingHref,
  } = data;
  const browserSession = useSession();
  const search = Route.useSearch();
  const readerKey = subjectReaderPartition(
    realm ?? data.reviewPlace ?? page.requestedBoard,
    initialReader,
    browserSession,
  );
  const currentReader = useSubjectReaderRefresh(initialReader, readerKey);
  const ratingAdmission = useOperationAdmission('rating.vote_get');
  const domain = view === 'reviews' && !page.account && frame.id === page.subject
    ? workQuestionDomain(frame.type, frame.summary?.types) : undefined;
  const [ratingSubject, readRating] = useState<string>();
  const personal = useSubjectPersonalReader({
    subjectId: page.subject!,
    locale: getLocale(),
    view,
    session: browserSession,
    enabled: currentReader,
    includeOwnRating: !!domain && ratingSubject === frame.id && ratingAdmission === 'available',
  });
  const reader = personal.reader;
  const location = useLocation();
  const currentHref = useContext(ReadingUpdateContext) ? readingHref : location.publicHref;
  const bookReviews = view === 'reviews' && literaryReaderType(frame.type, frame.summary?.types);
  const navigate = Route.useNavigate();
  const nonce = useRouter().options.ssr?.nonce;
  const locale = getLocale();
  // The region checks this exact loader source. Observe it without starting a second read.
  useQuery({
    ...subjectViewPagesQuery(
      page.subject!,
      locale,
      view,
      cursor,
      realm,
      node,
      initialReader,
      page.requestedBoard,
      page.reviewQuery,
      undefined,
      undefined,
      page.sort,
      data.reviewPlace,
    ),
    queryKey: communityQueryKey,
    enabled: false,
    notifyOnChangeProps: [],
  });
  const onWorkContinue = (continuation: PageContinuation) => {
    void navigate({
      search: (previous) => ({ ...previous, node: continuation.node, cursor: continuation.cursor }),
      hash: '#work-franchise',
      resetScroll: false,
    });
  };
  const inventory = useOperationAdmission('classification_ballot.own_page');
  if (!currentReader) return <PendingPage />;
  const content = (
    <SubjectViewPage
      readerPreferencesPending={personal.preferencesLoading}
      communityQueryKey={communityQueryKey}
      page={page}
      detailIdentity={detailIdentity}
      detailNavigation={
        view === 'details' || view === 'characters'
          ? {
              base: subjectHref({ id: frame.id, label: frame.title.text }, locale).href,
              locale,
              tabs,
              labels: viewTabLabels(),
              realm,
              returnTo: subjectVisitReturn(search.via, locale),
            }
          : undefined
      }
      currentHref={currentHref}
      readingAdmission={JSON.stringify([browserSession.state, browserSession.subject, browserSession.csrfToken])}
      selectedNode={node}
      selectedStreamProperty={streamProperty}
      selectedStreamDirection={streamDirection}
      selectedCursor={cursor}
      onWorkContinue={onWorkContinue}
      finiteWorkRegionReader={WorkFranchiseReading}
      {...(relations ? { relations } : {})}
      {...(search.via ? { returnTo: search.via } : {})}
      subjectLabel={frame.title.text}
      curation={
        view === 'details' && !realm && subjectReviewArrival(location.publicHref, page.subject!, locale) ? (
          <SubjectCandidateCuration id={page.subject!} locale={locale} />
        ) : undefined
      }
      locale={locale}
      messages={subjectPageMessages()}
      {...(verification ? { verification } : {})}
      reader={reader}
      {...(type.label ? { typeLabel: type.label } : {})}
      {...(type.ratio ? { ratio: type.ratio } : {})}
      link={SubjectLink}
      view={view}
      bookReviews={bookReviews}
      label={subjectViewLabel(view)}
      {...(nextHref ? { nextHref } : {})}
      frame={
        <SubjectFrame
          frame={frame}
          realm={realm}
          locale={locale}
          link={SubjectLink}
          reader={reader}
          coverLabels={{
            withheld: m.subject_cover_withheld(),
            reveal: m.subject_cover_reveal(),
            credit: m.subject_cover_credit(),
            via: m.subject_cover_via(),
          }}
          unlabelled={m.subject_value_unlabelled()}
          {...(type.label ? { typeLabel: type.label } : {})}
          {...(type.ratio ? { ratio: type.ratio } : {})}
          tabs={tabs}
          tabLabels={viewTabLabels()}
          view={view}
          {...(search.via ? { returnTo: search.via } : {})}
          library={<SubjectLibraryLeaf frame={frame} locale={locale} session={browserSession} />}
        />
      }
      {...(nonce !== undefined ? { nonce } : {})}
      renderJsonLd={false}
    />
  );
  if (domain) return (
    <RatingControlContext.Provider value={{
      subjectId: frame.id, locale, returnTo: currentHref, session: browserSession.state,
      own: personal.ownRating,
      ...(personal.binding ? { binding: personal.binding } : {}),
      reviews: { domain, readOverall: () => readRating(frame.id) },
    }}>
      {content}
    </RatingControlContext.Provider>
  );
  if (view !== 'details') return content;
  return (
    <ClassificationReaderContext.Provider
      value={{
        session: browserSession.state,
        reader: personal.sessionReady ? personal.readerId : null,
        csrfToken: browserSession.csrfToken,
        inventory: inventory === 'available',
      }}
    >
      {content}
    </ClassificationReaderContext.Provider>
  );
}
