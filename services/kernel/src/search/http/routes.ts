import canonicalize from 'canonicalize';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { FILTER_LIMITS } from '@rezics/filter';
import { recoveryCut, type RecoveryCut } from '../recovery-cut.ts';
import { runBookCatalogueRead } from '../composed-book-reads.ts';
import { createRouteCatalogue } from './catalogue-search.ts';
import {
  classifySubjectSearch,
  hasBookCharacterSearchShape,
  hasPublicBookSearchShape,
  hasPublicCatalogueShape,
  hasSoleBookType,
  isBookTopicSample,
} from '../request.ts';
import { knowledgeDiscoveryRoutes } from '../http.ts';
import type { KeyRing } from '../../tokens/seal.ts';
import { memoizedValue } from '../../memoized.ts';
import { searchSubjectAbout } from '../about-search.ts';
import { prepareAboutText } from '../native-bindings.ts';
import { aboutSearchSchemas } from './about-search.ts';
import { TextDiagnosticSchema } from './text-diagnostic.ts';
import { searchResponse, type SearchHttpResponse } from './catalogue.ts';
import { releaseGroupsResponse, releaseChildrenResponse, releaseResponse } from './releases.ts';
import { eventSchemas } from '../event-schema.ts';
import { admitEventSearch } from '../event-admission.ts';
import { facetPreviewProblem, facetSchemas, selectFacetPreview, type FacetPreviewResponse } from './facets.ts';
import { suggestResponse } from './suggest.ts';
import { prepareQueryShare, unavailableQueryShare } from '../query-share.ts';
import { QueryShareSchema } from './query-share-schemas.ts';
import { createTrendingSearchesService } from '../trending-searches.ts';
import { isBookViewRequest, requiresAdvancedDiscoverySearch } from '../discovery-request.ts';
import type { DiscoverySearch } from '../discovery-service.ts';
import type { DiscoveryKindDirectoryRead } from '../discovery-kind-directory.ts';
import {
  DiscoveryPageSchema,
  DiscoveryKindDirectorySchema,
  discoveryHttpPage,
  type DiscoveryHttpPage,
  type DiscoveryKindDirectoryHttpPage,
} from '../discovery-http.ts';
import { createNativeSuggestionWorkContextReader } from '../suggestion-context-native.ts';
import { activeRelease, createActiveRelationReleaseObserver } from '../../semantic/definitions.ts';
import type { AccessCheck, Actor, Resource } from '../../request/access.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import { Compile } from 'typebox/compile';
import type { Pool } from 'pg';
import { withBoundedReadConnection } from '../../database/pool.ts';
import { requireLiveJob } from '../../http/job.ts';
import { customMethod, type createApp } from '../../http/route-metadata.ts';
import { noteKernelSearchMode } from '../../telemetry.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { problemSchema } from '../../http/problem.ts';
import {
  actionCatalogue,
  BOOK_DETAIL_ADMISSION_HEADER,
  requiresNativeAdmission,
  type Admission,
  type AdmissionYield,
  type JobContext,
} from '../../http/request.ts';
import type { Access, AccessFactory } from '../../request/access.ts';
import { GLOBAL_CONTEXT } from '../../semantic/definitions.ts';
import { canShareBookGlobalRead, withBookGlobalPeerRead } from '../../access/global-read-preparation.ts';
import {
  globalReadEligibility,
  observeAnonymousBookSearchOpening,
  observeGuestCollectionSearchOpening,
} from '../../semantic/eligibility.ts';
import { admitAnonymousGroups, admitGroup, PlatformClosedError } from '../../access/gates/admission.ts';
import { GEO_READ_GATE, withCurrentExposureGroups } from '../../access/gates/catalogue.ts';
import { createSearchService, requiresAdvancedSearch } from '../service.ts';
import type { OpenAPIV3 } from 'openapi-types';
import { searchRequest, type SearchRequestFields } from './search-request.ts';
import type { FacetRequest } from '../facets.ts';
import { systemClock, type KernelClock } from '../../clock.ts';
import { PublicFigureSchema } from '../../rating/public-figure-schema.ts';
import { readEmptyRecovery, type EmptyRecoveryAction, type EmptyRecoveryCandidate } from '../empty-recovery.ts';
import { EmptyRecoverySchema } from './empty-recovery-schemas.ts';
import { searchHttpExecute, searchHttpPrincipal } from './search.ts';
import {
  bookSessionAvailable,
  createBookRankContinuations,
  createStockBookRankOpenings,
  type DeferBookOpeningCheck,
} from './stock-book-rank-openings.ts';
import type { StockBookRankOpening } from '../stock-book-rank-window.ts';
import type { BookTurn } from './book-turn.ts';
import { createPublicBookIssuers, type BookHandoff, type BookIssue } from './public-book-issuers.ts';
import { createPublicBookReads } from './public-book-reads.ts';
import { PublicBookSessions } from '../public-book-session.ts';
import { withDiscoveryBookDetails } from '../book-card-details.ts';
import type { GeoClusterPage } from '@rezics/geo-contract';
import { geoClusterPageSchema, validateGeoScopedClusterRequest } from '../../geo/http-schema.ts';

type SearchServiceImplementation = ReturnType<typeof createSearchService>;
export type SearchRouteTransport = ReturnType<typeof createApp>;
export type SearchService = Omit<SearchServiceImplementation, 'releaseGroups'> & {
  releaseGroups?: SearchServiceImplementation['releaseGroups'];
};

const object = { additionalProperties: false } as const;
const advancedSearchGroups = ['search', 'search_advanced'] as const;
function unauthorized() {
  return memoizedValue(unauthorized, () => problemSchema('authentication_required', 'invalid_credentials'));
}
function unavailable() {
  return memoizedValue(unavailable, () =>
    problemSchema('semantic_not_ready', 'index_not_ready', 'overloaded', 'deadline_exceeded'),
  );
}
function resource() {
  return memoizedValue(resource, () => ({ route: 0, id: GLOBAL_CONTEXT }));
}
function subjectSearchResponse() {
  return memoizedValue(subjectSearchResponse, () => {
    const { facetPreviewResponseSchema } = facetSchemas();
    return t.Union([
      t.Object({ ...searchResponse().properties, facetPreview: t.Optional(facetPreviewResponseSchema) }, object),
      geoClusterPageSchema,
      t.Object({ ...DiscoveryPageSchema().properties, facetPreview: t.Optional(facetPreviewResponseSchema) }, object),
      DiscoveryKindDirectorySchema(),
      releaseGroupsResponse(),
      releaseChildrenResponse(),
      eventSchemas().eventSearchPageSchema,
      QueryShareSchema,
    ]);
  });
}
function emptyRecoveryCheck() {
  return memoizedValue(emptyRecoveryCheck, () => Compile(EmptyRecoverySchema));
}

function hasFacetScope(filter: unknown, scope: NonNullable<FacetRequest['scope']>): boolean {
  if (filter === null || typeof filter !== 'object') return false;
  if ('and' in filter && Array.isArray(filter.and))
    return filter.and.some((child: unknown) => hasFacetScope(child, scope));
  const leaf = (filter as Record<string, unknown>)[scope.kind];
  return (
    leaf !== null &&
    typeof leaf === 'object' &&
    'id' in leaf &&
    typeof leaf.id === 'string' &&
    leaf.id.toLowerCase() === scope.id.toLowerCase()
  );
}

/** Privacy classification only. The shared request grammar admits the complete tree. */
function hasCollectionScope(filter: unknown, depth = 0): boolean {
  if (!filter || typeof filter !== 'object' || depth > FILTER_LIMITS.depth) return false;
  return (
    'collection' in filter ||
    ('and' in filter && Array.isArray(filter.and) && filter.and.some((item) => hasCollectionScope(item, depth + 1)))
  );
}

export function searchRoutes<App>(
  app: App,
  {
    pool,
    routeKey,
    issueBookDetailAdmission,
    search,
    discovery,
    discoveryKinds,
    access,
    gateAccess,
    installedAccess,
    collectionWorkClient,
    clock = systemClock,
    tokens,
  }: {
    pool: Pool;
    routeKey: Uint8Array;
    issueBookDetailAdmission: (
      admission: Admission,
      cursor: string,
      originals: readonly string[],
    ) => string | undefined;
    search?: SearchService;
    discovery?: DiscoverySearch;
    discoveryKinds?: DiscoveryKindDirectoryRead;
    access?: Access | AccessFactory;
    gateAccess?: () => Access;
    /** Passive lookup only. Never run a lazy factory to select a faster gate. */
    installedAccess?: () => Access | undefined;
    collectionWorkClient?: () => Promise<import('../../work/client.ts').WorkClient>;
    clock?: KernelClock;
    tokens?: KeyRing;
  },
) {
  const { facetRequestSchema, facetResponse } = facetSchemas();
  const { searchRequestBody, searchRequestSchema, checkSearchFields } = searchRequest();
  // A direct Access override without prepare owns its full decision and cannot evaluate domain floors.
  const includeEligibility = !access || typeof access === 'function' || typeof access.prepare === 'function';
  let actionCatalogueApp: Parameters<typeof actionCatalogue>[0] | undefined;
  const routeAccess = (): Access | undefined => {
    if (gateAccess) return gateAccess();
    if (typeof access !== 'function') return access;
    if (!actionCatalogueApp) throw new Error('Search route action catalogue is not mounted');
    return access({ actions: actionCatalogue(actionCatalogueApp) });
  };
  const admitSearchGroup = (actor: Actor, job: JobContext, group: 'search' | 'search_advanced') =>
    admitGroup({
      pool,
      access: gateAccess ?? (() => routeAccess()!),
      actor,
      group,
      clientAction: 'subject:read',
      deadline: job.deadline,
      clock,
    });
  function readFacets(
    body: FacetRequest,
    {
      admission,
      job,
      actor,
      authorize,
    }: {
      admission: Admission;
      job: JobContext;
      actor: Actor;
      authorize: (resource: Resource, permit?: AdmissionYield) => Promise<AccessCheck>;
    },
    admit?: () => Promise<void>,
  ) {
    return admission.run('normal', job, async (permit) => {
      if (admit) await admit();
      const check = await authorize(
        {
          ...resource(),
          ...(includeEligibility ? { eligibility: globalReadEligibility('subject:read') } : {}),
        },
        permit,
      );
      if (
        !(await withBoundedReadConnection(pool, job.deadline, (client) => check(client), {
          deadlineError: () => new ProblemError('deadline_exceeded'),
        }))
      )
        throw new ProblemError('forbidden');
      if (!search) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      const scopeAccess = routeAccess();
      return searchHttpExecute(body, () =>
        search.facets(searchHttpPrincipal(actor), body, clock().getTime(), {
          deadline: job.deadline,
          ...(scopeAccess ? { scope: { access: scopeAccess, actor, deadline: job.deadline, routeKey } } : {}),
        }),
      );
    });
  }
  const { catalogue: catalogueResponses, execute: executeCatalogueSearch } = createRouteCatalogue({ pool, routeKey });
  const { fill } = catalogueResponses;
  type BookGroupOpening = true | Awaited<ReturnType<typeof observeAnonymousBookSearchOpening>>;
  type MixedPreparation = { needsAdvanced: boolean; check: AccessCheck };
  const bookRankOpenings = createStockBookRankOpenings<
    MixedPreparation,
    DiscoveryHttpPage | DiscoveryKindDirectoryHttpPage,
    BookGroupOpening
  >(
    async (deadline) => {
      const at = clock();
      if (includeEligibility) return observeAnonymousBookSearchOpening({ pool, deadline }, advancedSearchGroups, at);
      await admitAnonymousGroups(pool, advancedSearchGroups, at, deadline);
      return true;
    },
    (deadline, check) =>
      withBoundedReadConnection(
        pool,
        deadline,
        (client) => withBookGlobalPeerRead(client, undefined, () => check(client)),
        { deadlineError: () => new ProblemError('deadline_exceeded') },
      ),
  );
  const bookRankContinuations = createBookRankContinuations();
  const publicBooks = new PublicBookSessions(pool);
  const publicBookIssuers = createPublicBookIssuers(
    (admission, request) =>
      (admission.publicationReserved || !bookRankOpenings.enrolling(admission, request)) &&
      publicBooks.awaitingReplacement(request),
  );
  type MixedPage = DiscoveryHttpPage | DiscoveryKindDirectoryHttpPage;
  type PendingBookPage = { page: DiscoveryHttpPage; publish(): boolean; reopen(): Promise<MixedPage> };
  const publicBookReads = createPublicBookReads<MixedPreparation, PendingBookPage | undefined>(
    pool,
    clock,
    advancedSearchGroups,
  );

  const trending = createTrendingSearchesService({ pool, clock });
  const mounted = knowledgeDiscoveryRoutes(app, {
    pool,
    ...(tokens ? { tokens } : {}),
    access: routeAccess,
    now: () => clock().getTime(),
  });
  const routed = (mounted as ReturnType<typeof createApp>)
    .model('PublicFigure', PublicFigureSchema)
    .get(
      '/v1/trendingSearches',
      {
        query: t.Object(
          {
            language: t.String({ minLength: 2, maxLength: 35 }),
            limit: t.Optional(t.IntegerString({ minimum: 1, maximum: 10 })),
          },
          object,
        ),
        response: {
          200: t.Object(
            {
              trendingSearches: t.Array(t.Object({ query: t.String(), display: t.String() }, object), { maxItems: 10 }),
              next: t.Null(),
            },
            object,
          ),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          503: problemSchema('semantic_not_ready', 'index_not_ready', 'overloaded', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'trending_searches.list',
          'x-exposure': 'gate:search',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ query, authorize, admission, job, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, async (permit) => {
          const check = await authorize(
            {
              ...resource(),
              ...(includeEligibility ? { eligibility: globalReadEligibility('subject:read') } : {}),
            },
            permit,
          );
          if (
            !(await withBoundedReadConnection(pool, job.deadline, (client) => check(client), {
              deadlineError: () => new ProblemError('deadline_exceeded'),
            }))
          )
            throw new ProblemError('forbidden');
          const outcome = await trending.read(query.language, query.limit);
          if (outcome.status !== 'ready')
            throw new ProblemError('semantic_not_ready', {
              headers: { 'retry-after': '1', 'cache-control': 'private, no-store' },
            });
          return outcome.page;
        });
      },
    )
    .post(
      customMethod('/v1/subjects', 'searchAbout'),
      {
        body: aboutSearchSchemas().body,
        response: {
          200: aboutSearchSchemas().page,
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden', 'platform_closed'),
          409: problemSchema('search_restart_required'),
          422: problemSchema('unsupported_query'),
          503: unavailable(),
        },
        detail: {
          operationId: 'subject.search_about',
          'x-read-only': true,
          'x-exposure': 'gate:search',
          'x-action': 'subject:read',
          'x-private-response': true,
          security: [{ bearerAuth: [] }, {}],
          description:
            'Search current public About posts in the preferred language with normal fallback. Supply up to 24 whitespace-separated alternatives or omit text to browse a positive filter. The filter always applies. With text, includeNames adds catalogue names and descriptions, and alternativeFilter adds another way to match. Reuse the same request with nextCursor even after an empty page.',
        },
      },
      async ({ body, authorize, admission, job, actor, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, async (permit) => {
          if (
            requiresAdvancedDiscoverySearch({ representation: 'discovery-v1', filter: body.filter }) ||
            requiresAdvancedDiscoverySearch(
              { representation: 'discovery-v1', filter: body.alternativeFilter },
              '/alternativeFilter',
            )
          )
            await admitSearchGroup(actor, job, 'search_advanced');
          const check = await authorize(
            {
              ...resource(),
              ...(includeEligibility ? { eligibility: globalReadEligibility('subject:read') } : {}),
            },
            permit,
          );
          if (
            !(await withBoundedReadConnection(pool, job.deadline, (client) => check(client), {
              deadlineError: () => new ProblemError('deadline_exceeded'),
            }))
          )
            throw new ProblemError('forbidden');
          const ownerAccess = routeAccess();
          if (!discovery || !ownerAccess || !prepareAboutText) throw new ProblemError('index_not_ready');
          return searchHttpExecute(body, () =>
            searchSubjectAbout(
              discovery,
              (input) => prepareAboutText({ pool, routeKey, clock, access: ownerAccess }, input),
              {
                actor,
                access: ownerAccess,
                deadline: job.deadline,
                spoilerThreshold: 0,
                observeRelationRelease: createActiveRelationReleaseObserver(pool, job.deadline),
              },
              searchHttpPrincipal(actor),
              body,
            ),
          );
        });
      },
    )
    .post(
      customMethod('/v1/subjects', 'search'),
      {
        body: searchRequestBody,
        response: {
          200: subjectSearchResponse(),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden', 'platform_closed'),
          404: problemSchema('not_found'),
          409: problemSchema('search_restart_required'),
          422: t.Union([
            problemSchema('unsupported_query', { textDiagnostic: t.Optional(TextDiagnosticSchema()) }),
            problemSchema('geo_cohort_limit'),
          ]),
          503: problemSchema('semantic_not_ready', 'index_not_ready', 'overloaded', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'subject.search',
          'x-read-only': true,
          parameters: [
            {
              in: 'header',
              name: 'Search-Visit',
              required: false,
              description:
                'For one ordinary shared Collection search, generate 32 random bytes as lowercase hex. Send the same value on repeats and every Next. Keep it in this tab. It grants no access. Event timelines carry their own continuation.',
              schema: { type: 'string', pattern: '^[0-9a-f]{64}$' },
            },
          ],
          responses: {
            503: {
              description: 'Search unavailable or preparing a complete Collection order',
              headers: {
                'Search-Preparation': {
                  description:
                    'Only index_not_ready with this marker confirms progress. Repeat the identical POST after Retry-After. A visitor must keep Search-Visit.',
                  schema: { type: 'string', enum: ['collection', 'visitor'] },
                },
                'Retry-After': {
                  description:
                    'Minimum retry delay in seconds. Committed visitor progress can allow immediate continuation.',
                  schema: { type: 'integer', minimum: 0 },
                },
              },
            },
          },
          requestBody: {
            required: true,
            content: { 'application/json': { schema: searchRequestSchema as unknown as OpenAPIV3.SchemaObject } },
          },
          [requiresNativeAdmission]: true,
          'x-exposure': 'public',
          'x-action': 'subject:read',
          'x-private-response': true,
          description:
            'Exact Book, Book Series and Edition searches are public. For Book length, use filter.and with the Book type and a rezics:characterCount quantity range in unit 1. Use one fixed band or a flat OR of distinct bands. The bands start at zero, 100000, 200000, 500000 and 1000000 characters. Omit the first lower and last upper bounds. Use inclusive decimal strings ending one below the next start. Omit sort. Other requests use Search grants. Use filter.saved visual-novel/all for Games with the reviewed genre, visual-novel/releases for Game Releases linked to those Games or visual-novel/before-2000 for linked releases published before 2000. A release list can request properties containing only schema:datePublished. These selectors can return short or empty windows. Follow next until it is null. For an Event timeline set representation to events-v1. Use events.axis calendar for an inclusive overlap range or story with a fixed work and through value. Optionally select events.contextId and one filter.collection.id. Repeat the request with cursor set to next during preparation or to fetch the next chronological page.',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ body: input, request: httpRequest, authorize, admission, job, actor, set }) => {
        if (input.representation === 'events-v1') {
          set.headers['cache-control'] = 'private, no-store';
          return admission.run('normal', job, async (permit) => {
            const current = routeAccess();
            if (!current) throw new ProblemError('semantic_not_ready');
            const deadline = job.deadline;
            const authorizeEvents = () =>
              admitEventSearch(
                { pool, access: current, clock },
                { actor, deadline, authorize: (target) => authorize(target, permit) },
              );
            await authorizeEvents();
            checkSearchFields(input);
            const events = search?.events;
            if (!events) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
            const active = await activeRelease(pool, undefined, deadline);
            if (!active) throw new ProblemError('semantic_not_ready');
            return searchHttpExecute(input, () =>
              events(searchHttpPrincipal(actor), input, clock().getTime(), active, {
                deadline,
                scope: { access: current, actor, deadline, routeKey },
                authorizeEvents,
                ...(actor.kind === 'account' && collectionWorkClient && { workClient: collectionWorkClient }),
              }),
            );
          });
        }
        const bookTopicPreview = actor.kind === 'anonymous' && isBookTopicSample(input);
        const hasSpareCapacity = () =>
          !job.signal?.aborted && admission.waiting === 0 && admission.running.normal < admission.normalConcurrency;
        const {
          emptyRecovery: recoveryPreference,
          facetPreview,
          ...body
        }: Omit<SearchRequestFields, 'representation'> & {
          representation?: 'discovery-v1' | 'release-groups-v1';
        } = input;
        const showBookDetails = body.descriptions && !body.properties && !body.prepareShare;
        const characterSearch = hasBookCharacterSearchShape(body);
        const collection = hasCollectionScope(body.filter);
        const visit = collection ? httpRequest.headers.get('search-visit') : null;
        if (collection) set.headers['cache-control'] = 'private, no-store';
        async function withFacetPreview<Page extends DiscoveryHttpPage | SearchHttpResponse>(page: Page) {
          if (!facetPreview || body.geo !== undefined) return page;
          const discoveryPage = 'hits' in page;
          const count = discoveryPage ? page.hits.length : page.subjects.length;
          if (count === 0 && (body.cursor !== undefined || page.next !== null)) return page;
          if (page.next !== null && (page.next.length === 0 || page.next === body.cursor)) return page;
          const scope = facetPreview.query.scope;
          const applicability = discoveryPage
            ? page.applicability
            : scope?.kind === 'realm' && hasFacetScope(body.filter, scope)
              ? ({ type: 'all', statement: 'all' } as const)
              : undefined;
          if (!applicability) return page;
          if (
            facetPreview.deferForCheckedBook &&
            actor.kind === 'anonymous' &&
            !scope &&
            discoveryPage &&
            page.bookDisclosureChecked
          )
            return page;
          const facets = selectFacetPreview(facetPreview, applicability);
          if (facets.length === 0) return page;
          set.headers['cache-control'] = 'private, no-store';
          let result: FacetPreviewResponse;
          try {
            if (scope && !hasFacetScope(body.filter, scope))
              throw new ProblemError('invalid_request', { errors: [{ pointer: '/scope', code: 'invalid_format' }] });
            const data = await readFacets({ ...facetPreview.query, facets }, { authorize, admission, job, actor }, () =>
              admitSearchGroup(actor, job, 'search_advanced'),
            );
            result = { status: 200, data };
          } catch (error) {
            job.signal?.throwIfAborted();
            result = await facetPreviewProblem(error);
          }
          return { ...page, facetPreview: result };
        }
        const geoClusters = body.geoClusters;
        const openedAt = { wall: Date.now(), monotonic: performance.now() };
        const { emptyRecoveryActions: _emptyRecoveryActions, geoClusters: _geoClusters, ...nativeBody } = body;
        const openSearchGroups = () => admitAnonymousGroups(pool, advancedSearchGroups, clock(), job.deadline);
        function guestOpening(phase: 'advanced' | 'repeat') {
          if (
            !includeEligibility ||
            actor.kind !== 'anonymous' ||
            visit === null ||
            body.representation !== undefined ||
            body.geo !== undefined ||
            geoClusters !== undefined ||
            body.population !== undefined ||
            body.text !== undefined ||
            (body.sort !== undefined && body.sort !== 'name')
          )
            return;
          const owner = installedAccess?.();
          if (owner)
            return observeGuestCollectionSearchOpening({ pool, deadline: job.deadline }, owner, actor, phase, clock);
        }
        async function admitOpening(
          groupsOpened?: true,
          openBook: () => Promise<void> = openSearchGroups,
          bookView?: boolean,
        ) {
          if (body.geo !== undefined || geoClusters !== undefined) {
            set.headers['cache-control'] = 'private, no-store';
            await admitGroup({
              pool,
              access: gateAccess ?? (() => routeAccess()!),
              actor,
              group: GEO_READ_GATE,
              clientAction: 'geo:read',
              deadline: job.deadline,
              clock,
            });
            if (geoClusters !== undefined) {
              if (body.geo === undefined)
                throw new ProblemError('invalid_request', { errors: [{ pointer: '/geo', code: 'required' }] });
              checkSearchFields(input);
              validateGeoScopedClusterRequest(geoClusters);
            } else if (
              body.representation !== undefined ||
              body.prepareShare ||
              body.kindPage ||
              body.collectionDirectory
            )
              throw new ProblemError('unsupported_query', {
                errors: [{ pointer: '/geo', code: 'unsupported' }],
              });
          }
          const publicBook =
            (hasPublicBookSearchShape(body) || (characterSearch && !facetPreview)) && !requiresAdvancedSearch(body);
          noteKernelSearchMode(
            publicBook
              ? 'book'
              : body.representation === 'discovery-v1'
                ? 'discovery'
                : body.representation === 'release-groups-v1'
                  ? 'release-groups'
                  : 'subjects',
          );
          // Keep the individual Search gate ahead of validation for every other request.
          const bookOpening =
            !publicBook &&
            actor.kind === 'anonymous' &&
            body.representation === 'discovery-v1' &&
            body.geo === undefined &&
            geoClusters === undefined &&
            body.population === undefined &&
            !body.kindPage?.metadataOnly &&
            (bookView ?? isBookViewRequest({ ...body, representation: 'discovery-v1' }));
          if (bookOpening) {
            if (!groupsOpened) await openBook();
          } else if (!publicBook) await admitSearchGroup(actor, job, 'search');
          if (geoClusters === undefined) checkSearchFields(input);
          if (collection) {
            if (visit !== null && !/^[a-f0-9]{64}$/.test(visit)) throw new ProblemError('invalid_request');
            for (const key of ['representation', 'prepareShare', 'facetPreview', 'emptyRecoveryActions'] as const) {
              if (input[key] !== undefined)
                throw new ProblemError('unsupported_query', { errors: [{ pointer: `/${key}`, code: 'unsupported' }] });
            }
          }
          const ordinary =
            !publicBook && body.representation !== 'discovery-v1'
              ? classifySubjectSearch(body)
              : { advanced: false, gameGenre: undefined };
          if (
            body.population !== undefined ||
            body.representation === 'discovery-v1' ||
            (actor.kind === 'account' && (ordinary.gameGenre || hasPublicCatalogueShape(nativeBody)))
          )
            set.headers['cache-control'] = 'private, no-store';
          const needsAdvanced =
            bookOpening ||
            ((characterSearch || ordinary.gameGenre !== undefined) && facetPreview !== undefined) ||
            (body.representation === 'discovery-v1'
              ? requiresAdvancedDiscoverySearch({ ...body, representation: 'discovery-v1' })
              : ordinary.advanced);
          const proposed = needsAdvanced && !bookOpening && guestOpening('advanced');
          const opening = proposed ? await proposed : undefined;
          if (needsAdvanced && !bookOpening && !opening) await admitSearchGroup(actor, job, 'search_advanced');
          return { needsAdvanced, publicBook, opening, gameGenre: ordinary.gameGenre };
        }
        function prepare(
          permit: AdmissionYield,
          eligibility?: ReturnType<typeof globalReadEligibility>,
        ): Promise<AccessCheck> {
          return authorize(
            {
              ...resource(),
              ...(includeEligibility ? { eligibility: eligibility ?? globalReadEligibility('subject:read') } : {}),
            },
            permit,
          );
        }
        async function admitCatalogue(permit: AdmissionYield, opening?: Awaited<ReturnType<typeof guestOpening>>) {
          const check = await prepare(permit, opening?.eligibility);
          opening?.requireLive();
          const allowed = await withBoundedReadConnection(
            pool,
            opening?.deadline ?? job.deadline,
            (client) => check(client),
            { deadlineError: () => new ProblemError('deadline_exceeded') },
          );
          opening?.requireLive();
          if (!allowed) throw new ProblemError('forbidden');
        }
        if (geoClusters !== undefined) {
          return admission.run('normal', job, async (permit) => {
            const { needsAdvanced } = await admitOpening();
            await admitCatalogue(permit);
            const scopeAccess = routeAccess();
            if (!search || !scopeAccess) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
            if (actor.kind !== 'account') throw new ProblemError('platform_closed');
            const active = await activeRelease(pool);
            const authority = { access: scopeAccess, actor };
            let completed: GeoClusterPage | undefined;
            await searchHttpExecute(body, () =>
              search.search(searchHttpPrincipal(actor), nativeBody, clock().getTime(), active, {
                deadline: job.deadline,
                scope: { ...authority, deadline: job.deadline, routeKey },
                bookViewer: {
                  actor,
                  readAllowed: (ids, deadline) =>
                    catalogueResponses.readAllowedSubjects(
                      ids,
                      deadline,
                      (resource) => authorize(resource, permit),
                      authority,
                    ),
                },
                geoClusters: {
                  request: geoClusters,
                  complete(page) {
                    completed = page;
                  },
                },
                async complete() {
                  await admitSearchGroup(actor, job, 'search');
                  if (needsAdvanced) await admitSearchGroup(actor, job, 'search_advanced');
                  await admitCatalogue(permit);
                },
              }),
            );
            if (!completed) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
            return completed;
          });
        }
        async function recoveryForPage(
          permit: AdmissionYield,
          page: { count: number; next: string | null; as_of: string; cut?: RecoveryCut | null | undefined },
          scope: NonNullable<Parameters<SearchService['search']>[4]>['scope'],
          active?: Awaited<ReturnType<typeof activeRelease>>,
        ): Promise<Static<typeof EmptyRecoverySchema> | undefined> {
          if (
            recoveryPreference === false ||
            page.count !== 0 ||
            page.next !== null ||
            body.cursor !== undefined ||
            body.kindCursor !== undefined ||
            typeof body.text !== 'string' ||
            !body.text.trim()
          )
            return undefined;
          const actions: EmptyRecoveryAction[] = [
            { kind: 'edit-query' },
            ...(body.emptyRecoveryActions ?? []).filter((action) => action.kind !== 'edit-query'),
          ].slice(0, 8) as EmptyRecoveryAction[];
          return readEmptyRecovery({
            query: body.text,
            asOf: page.as_of,
            cut: page.cut,
            actions,
            failureStatus: (error) =>
              error instanceof ProblemError && (error.code === 'index_not_ready' || error.code === 'semantic_not_ready')
                ? 'preparing'
                : 'unavailable',
            async read(prefix, limit) {
              // Realm populations do not have an installed suggestion adapter; never suggest from Global.
              if (body.population !== undefined || !search)
                throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
              let completed: { asOf: string; candidates: EmptyRecoveryCandidate[] } | undefined;
              let cut: RecoveryCut | undefined;
              await search.suggest(prefix, limit, body.languages, {
                ...(page.cut
                  ? {
                      ...(page.cut.pair && { recoveryPair: page.cut.pair }),
                      recoveryCut: (current: RecoveryCut | undefined) => {
                        cut = current;
                      },
                    }
                  : {}),
                deadline: job.deadline,
                ...(body.filter === undefined ? {} : { filter: body.filter }),
                ...(scope ? { scope } : {}),
                async complete(suggestions) {
                  const current = await fill(
                    suggestions,
                    (resource) => authorize(resource, permit),
                    body.languages ?? [],
                    active,
                    { deadline: job.deadline, ...(scope ? { authority: { access: scope.access, actor } } : {}) },
                  );
                  completed = {
                    asOf: current.as_of,
                    candidates: current.subjects.flatMap((subject) => {
                      const label = subject.summary?.label;
                      return label?.value.trim() ? [{ id: subject.id, label: label.value }] : [];
                    }),
                  };
                },
              });
              if (!completed) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
              return { ...completed, cut };
            },
          });
        }
        function detailCredit(page: Pick<DiscoveryHttpPage, 'hits'>, cursor: string) {
          const originals = page.hits.flatMap(({ key }) =>
            key.owner === 'semantic' && key.kind === 'schema:Book' ? [key.id] : [],
          );
          const credit = issueBookDetailAdmission(admission, cursor, originals);
          if (credit) set.headers[BOOK_DETAIL_ADMISSION_HEADER] = credit;
        }
        async function readMixed(
          permit: AdmissionYield,
          { needsAdvanced, check }: MixedPreparation,
          stock?: StockBookRankOpening,
          rankRequest?: string,
          issue?: BookIssue,
          keepGrant = false,
        ): Promise<DiscoveryHttpPage | DiscoveryKindDirectoryHttpPage> {
          if (body.kindPage?.metadataOnly) {
            if (!discoveryKinds) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
            const { limit, cursor } = body.kindPage;
            return searchHttpExecute(nativeBody, () =>
              discoveryKinds(
                searchHttpPrincipal(actor),
                {
                  limit,
                  ...(cursor === undefined ? {} : { cursor }),
                  ...(body.languages === undefined ? {} : { languages: body.languages }),
                },
                job.deadline,
              ),
            );
          }
          if (!discovery) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
          const ownerAccess: Access | undefined = routeAccess();
          if (!ownerAccess) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
          const session =
            rankRequest && canShareBookGlobalRead(check) && stock?.kind !== 'borrow'
              ? publicBooks.capture(rankRequest, openedAt)
              : undefined;
          const observeRelationRelease = createActiveRelationReleaseObserver(pool, job.deadline);
          const bookDisclosure: { state: 'pending' | 'checked' | 'confirmed' } = { state: 'pending' };
          let continuedRank: string | undefined;
          const opening = stock?.kind === 'borrow' ? undefined : stock;
          const waitForBookOwner: AdmissionYield = (work, options) =>
            keepGrant ||
            stock?.kind === 'borrow' ||
            (opening?.kind === 'open' ? opening.members.length : opening?.share)
              ? (options?.ifUnfunded ?? work)()
              : permit(work, options);
          let authorized = new Set<string>();
          const checkBook = (client: Parameters<AccessCheck>[0], includePeers = false) =>
            withCurrentExposureGroups(client, advancedSearchGroups, clock, async (groups, time) => {
              if (groups.some((group) => !group.open)) throw new ProblemError('platform_closed');
              const checkLeader = async () => {
                if (!(await check(client, time))) throw new ProblemError('forbidden');
              };
              const peers = includePeers ? opening?.share?.peers : undefined;
              if (peers) {
                const current = new Set<string>();
                const shareLeader = peers.length > 0 && canShareBookGlobalRead(check);
                if (!shareLeader) await checkLeader();
                const checkGroup = async () => {
                  if (shareLeader) await checkLeader();
                  for (const peer of peers) if (await peer.check(client, time)) current.add(peer.member.id);
                };
                if (shareLeader || peers.length > 1) await withBookGlobalPeerRead(client, time, checkGroup);
                else await checkGroup();
                authorized = current;
              } else {
                await checkLeader();
              }
              bookDisclosure.state = 'checked';
            });
          let frontier: RecoveryCut | null | undefined;
          const { bookDisclosureChecked: _reportedByOwner, ...page } = discoveryHttpPage(
            await searchHttpExecute(nativeBody, () =>
              discovery(
                searchHttpPrincipal(actor),
                { ...nativeBody, representation: 'discovery-v1' },
                {
                  access: ownerAccess,
                  actor,
                  deadline: job.deadline,
                  ...(showBookDetails && { bookCardCapacity: hasSpareCapacity }),
                  ...(recoveryPreference !== false &&
                    body.text &&
                    !body.cursor &&
                    !body.kindCursor &&
                    !body.population && {
                      recoveryCut: (cut: RecoveryCut | null) => {
                        frontier = cut;
                      },
                    }),
                  ...(needsAdvanced && actor.kind === 'anonymous'
                    ? {
                        bookOwnerAdmission: {
                          job,
                          wait: waitForBookOwner,
                          hasQueuedNativeWork: () => admission.waitingNormal > 0,
                        },
                        ...(stock && { bookStockRank: stock }),
                        bookDisclosure: {
                          ...(session && { session }),
                          check: (client: Parameters<AccessCheck>[0]) => checkBook(client),
                          ...((opening?.share || opening?.seal) && {
                            checkGroup: (client: Parameters<AccessCheck>[0]) => checkBook(client, true),
                          }),
                          confirmed() {
                            if (bookDisclosure.state === 'checked') bookDisclosure.state = 'confirmed';
                          },
                          continued(cursor: string) {
                            continuedRank = cursor;
                          },
                        },
                      }
                    : {}),
                  ...(body.languages === undefined ? {} : { languages: body.languages }),
                  descriptions: body.descriptions === true,
                  ...(body.spoilerThreshold === undefined
                    ? {}
                    : { spoilerThreshold: body.spoilerThreshold as 0 | 1 | 2 }),
                  observeRelationRelease,
                },
              ),
            ),
          );
          const emptyRecovery = await recoveryForPage(
            permit,
            { count: page.hits.length, next: page.next, as_of: page.as_of, cut: frontier },
            ownerAccess ? { access: ownerAccess, actor, deadline: job.deadline, routeKey } : undefined,
          );
          if (emptyRecovery !== undefined && !emptyRecoveryCheck().Check(emptyRecovery))
            throw new ProblemError('index_not_ready');
          if (bookDisclosure.state === 'confirmed') opening?.share?.confirm(authorized);
          const capture = bookDisclosure.state === 'confirmed' && session?.finish(page);
          if (capture === 'sealed' && rankRequest) publicBookIssuers.published(admission, rankRequest);
          if (rankRequest && continuedRank && page.next === continuedRank && bookDisclosure.state === 'confirmed')
            bookRankContinuations.issue(
              admission,
              rankRequest,
              continuedRank,
              opening?.share?.group,
              undefined,
              capture === 'proposed' ? issue?.proposed() : undefined,
            );
          if (rankRequest && body.cursor && bookDisclosure.state === 'confirmed') detailCredit(page, body.cursor);
          return {
            ...page,
            ...(emptyRecovery ? { emptyRecovery } : {}),
            ...(bookDisclosure.state === 'confirmed' ? { bookDisclosureChecked: true as const } : {}),
          };
        }
        function mixed(shareStockRank = false): Promise<MixedPage | PendingBookPage> {
          set.headers['cache-control'] = 'private, no-store';
          // Reuse the shape across reentry. If rank selection skips this check,
          // admission still classifies the request before choosing the gates.
          const bookView =
            shareStockRank &&
            discovery &&
            actor.kind === 'anonymous' &&
            body.geo === undefined &&
            geoClusters === undefined &&
            body.population === undefined &&
            body.kindCursor === undefined &&
            body.kindPage?.cursor === undefined &&
            !body.kindPage?.metadataOnly
              ? isBookViewRequest({ ...nativeBody, representation: 'discovery-v1' })
              : undefined;
          async function prepareMixed(
            permit: AdmissionYield,
            groupOpening?: BookGroupOpening,
            deferCheck?: DeferBookOpeningCheck,
          ) {
            const accessContext = { pool, deadline: job.deadline };
            let eligibility = typeof groupOpening === 'function' ? groupOpening(actor, accessContext) : undefined;
            const { needsAdvanced } = await admitOpening(
              groupOpening ? true : undefined,
              includeEligibility
                ? async () => {
                    const opening = await observeAnonymousBookSearchOpening(
                      accessContext,
                      advancedSearchGroups,
                      clock(),
                    );
                    eligibility = opening(actor, accessContext);
                  }
                : undefined,
              bookView,
            );
            const check = await prepare(permit, eligibility);
            const verify = async (client?: Parameters<AccessCheck>[0]) => {
              const allowed = client
                ? await check(client)
                : await withBoundedReadConnection(pool, job.deadline, (resourceClient) => check(resourceClient), {
                    deadlineError: () => new ProblemError('deadline_exceeded'),
                  });
              if (!allowed) throw new ProblemError('forbidden');
            };
            if (deferCheck && canShareBookGlobalRead(check)) deferCheck(verify);
            else await verify();
            return { needsAdvanced, check };
          }
          let rankRequest: string | undefined;
          const individual = (credited: boolean) =>
            admission.run(
              'normal',
              job,
              async (permit) => readMixed(permit, await prepareMixed(permit), undefined, rankRequest),
              credited ? 'continuation' : 'entry',
            );
          if (bookView) {
            rankRequest = canonicalize({ ...nativeBody, cursor: undefined });
            if (!rankRequest) return individual(false);
            const request = rankRequest;
            const cursor = body.cursor;
            const credit = cursor ? bookRankContinuations.claim(admission, request, cursor) : undefined;
            const openRank = (
              request: string,
              options?: { issue?: BookIssue; reentry?: true; recovery?: BookTurn; reselect?: true },
            ) => {
              // Only locally issued siblings can propose the same retained rank.
              // A visitor that already used its preference rejoins at ordinary
              // priority, apart from fresh continuations and First requests.
              const limited =
                !cursor &&
                !options?.recovery &&
                admission.publicationReserved &&
                publicBooks.awaitingReplacement(request);
              const group = limited
                ? (options?.reselect ? 'vacant:' : 'stock:') + request
                : credit?.session
                  ? (options?.reentry ? 'recheck:' : 'continue:session:') + credit.session + ':' + request
                  : credit?.group
                    ? 'continue:' + credit.group
                    : request;
              return bookRankOpenings(group, admission, job, {
                ...(cursor && { cursor }),
                ...(options?.reentry && { reentry: true }),
                ...(options?.recovery && { recovery: options.recovery }),
                ...(limited && {
                  limited: {
                    key: request,
                    ...(options?.reselect && { published: () => !publicBooks.awaitingReplacement(request) }),
                  },
                }),
                joinDuringCapture: true,
                prepare: prepareMixed,
                read: (permit, prepared, stock) => readMixed(permit, prepared, stock, request, options?.issue, limited),
                share: {
                  check: async ({ needsAdvanced, check }, client, time) => needsAdvanced && (await check(client, time)),
                  reply(page, { next, kindsNext }, group) {
                    if (!('hits' in page) || !page.bookDisclosureChecked || (page.next === null) !== (next === null))
                      return;
                    if (!cursor && next === null) return;
                    if (next) bookRankContinuations.issue(admission, request, next, group);
                    if (cursor) detailCredit(page, cursor);
                    return { ...page, next, kinds: { ...page.kinds, next: kindsNext } };
                  },
                },
              });
            };
            const reopen = () => {
              requireLiveJob(job);
              if (!cursor) return openRank(request);
              return credit && credit.expires > Date.now() ? openRank(request, { reentry: true }) : individual(false);
            };
            // Re-select the First cut only after queueing. A Next credit selects its
            // own candidate, and never replaces signature and exact-state checks.
            const published = (request: string, handoff?: BookHandoff) => {
              if (!includeEligibility || (cursor && !credit?.session)) return;
              const key = handoff?.key ?? publicBooks.group(request, credit?.session);
              const access = key && routeAccess();
              if (!access || !key) return;
              return publicBookReads(admission, job, key, !!cursor, {
                ...(handoff && { handoff }),
                async select() {
                  const session = publicBooks.lookup(
                    request,
                    cursor,
                    credit?.session,
                    access,
                    actor,
                    job.deadline,
                    clock().getTime(),
                  );
                  return session && (await session.eligible()) ? session : undefined;
                },
                prepare: prepareMixed,
                async reply(_permit, session, prepared) {
                  if (session && prepared && canShareBookGlobalRead(prepared.check)) {
                    const held = await session.reply();
                    if (held)
                      return {
                        page:
                          showBookDetails && held.tags
                            ? await withDiscoveryBookDetails(
                                held.page,
                                { pool, routeKey, access, actor, deadline: held.tags.deadline },
                                held.tags.activation,
                                body.languages ?? ['en'],
                                body.filter,
                                hasSpareCapacity,
                              )
                            : held.page,
                        reopen,
                        publish() {
                          if (!held.publish()) return false;
                          if (held.page.next)
                            bookRankContinuations.issue(admission, request, held.page.next, undefined, session.id);
                          if (cursor) detailCredit(held.page, cursor);
                          return true;
                        },
                      };
                  }
                  // Leave this permit before any member re-enters at the
                  // original deadline. A Next must reopen the signed rank.
                },
              });
            };
            if (cursor !== undefined) {
              const finish = credit?.pending?.resume();
              const recovery = finish?.recovery;
              const retained = async () => {
                if (recovery) {
                  const page = await recovery.run(job, async (permit) => {
                    const prepared = await prepareMixed(permit);
                    requireLiveJob(job);
                    return readMixed(permit, prepared, undefined, request);
                  });
                  requireLiveJob(job);
                  if (credit?.pending?.current() && 'hits' in page && page.bookDisclosureChecked)
                    publicBooks.observeReplacementShape(request, 'next', page.next !== null);
                  return page;
                }
                const held = published(request);
                if (held) {
                  const page = await held;
                  if (page) return page;
                  return reopen();
                }
                return credit?.group || credit?.session ? openRank(request) : individual(!!credit);
              };
              return finish ? retained().finally(finish) : retained();
            }
            const fallback = async () => {
              try {
                return await openRank(request, { reselect: true });
              } catch (error) {
                if (error !== bookSessionAvailable) throw error;
                requireLiveJob(job);
                // One ordinary re-selection, followed by a final normal
                // opening on a miss. The original deadline never restarts.
                return (await published(request)) ?? openRank(request);
              }
            };
            const cold = async () => {
              if (!includeEligibility) return openRank(request);
              // Give a replacement issuer the first chance to complete the
              // pair alone. Fund every other arrival or use ordinary stock.
              const enrolling = bookRankOpenings.enrolling(admission, request);
              const replacing =
                enrolling &&
                publicBookIssuers.replacing(admission, request) &&
                publicBooks.previouslyPublished(request);
              if (
                enrolling &&
                !replacing &&
                !(admission.publicationReserved && publicBooks.awaitingReplacement(request))
              )
                return openRank(request);
              const position = publicBookIssuers(admission, request, job);
              if (!position) {
                if (!replacing && !publicBooks.previouslyPublished(request)) return openRank(request);
                const handoff = publicBookIssuers.handoff(admission, request, job);
                if (!handoff) return fallback();
                return (await published(request, handoff)) ?? fallback();
              }
              const issue = 'wait' in position ? await position.wait : position.issue;
              if (!issue?.current()) return (await published(request)) ?? fallback();
              try {
                const recovery =
                  admission.publicationReserved && publicBooks.awaitingReplacement(request)
                    ? await issue.reserve(job)
                    : undefined;
                if (!issue.current()) return (await published(request)) ?? fallback();
                const page = await openRank(request, { issue, ...(recovery && { recovery }) });
                if (recovery && issue.current() && 'hits' in page && page.bookDisclosureChecked)
                  publicBooks.observeReplacementShape(request, 'first', page.next !== null);
                return page;
              } finally {
                issue.finished();
              }
            };
            const held = published(request);
            return held ? held.then(async (page) => page ?? cold()) : cold();
          }
          return individual(false);
        }
        async function catalogue(): Promise<SearchHttpResponse> {
          return runBookCatalogueRead(admission, job, async (permit, composed) => {
            const { publicBook, needsAdvanced, opening, gameGenre } = await admitOpening();
            await admitCatalogue(permit, opening);
            if (!search) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
            const realmAccess = body.population ? routeAccess() : undefined;
            if (body.population && !realmAccess)
              throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
            const active = await activeRelease(pool);
            const scopeAccess: Access | undefined = realmAccess ?? routeAccess();
            const scopeOptions = scopeAccess
              ? { access: scopeAccess, actor, deadline: job.deadline, routeKey }
              : undefined;
            let checkReaderLifetime: (() => void) | undefined;
            async function authorizeCollection(requireLive?: () => void) {
              if (requireLive) checkReaderLifetime = requireLive;
              // Validation already chose both gates. Take a fresh observation for each late check.
              if (actor.kind === 'anonymous' && needsAdvanced) {
                const proposed = guestOpening('repeat');
                const current = proposed ? await proposed : undefined;
                if (!current) await openSearchGroups();
                await admitCatalogue(permit, current);
              } else {
                await admitSearchGroup(actor, job, 'search');
                if (needsAdvanced) await admitSearchGroup(actor, job, 'search_advanced');
                await admitCatalogue(permit);
              }
              checkReaderLifetime?.();
            }
            const completed = await executeCatalogueSearch({
              search,
              body: nativeBody,
              now: clock().getTime(),
              actor,
              active,
              authorize: (resource) => authorize(resource, permit),
              standaloneBooks:
                publicBook &&
                !characterSearch &&
                !composed &&
                actor.kind === 'anonymous' &&
                body.bookPreviewDay === undefined &&
                hasSoleBookType(body.filter) &&
                scopeAccess !== undefined &&
                scopeAccess === installedAccess?.(),
              ...(publicBook && bookTopicPreview && !composed ? { topicSample: hasSpareCapacity } : {}),
              ...(!composed &&
                showBookDetails &&
                body.bookPreviewDay === undefined &&
                hasPublicCatalogueShape(nativeBody) && { bookCardCapacity: hasSpareCapacity }),
              context: {
                emptyRecovery: !collection && !characterSearch && !gameGenre && body.geo === undefined,
                ...(visit !== null && {
                  collectionVisit: {
                    nonce: visit,
                    ...(job.signal && { signal: job.signal }),
                    hasSpareCapacity,
                    authorize: authorizeCollection,
                  },
                }),
                ...(collection && actor.kind === 'account' && collectionWorkClient
                  ? {
                      collectionPreparation: {
                        workClient: collectionWorkClient,
                        authorize: authorizeCollection,
                        ...(!body.prepareShare && body.cursor === undefined && { wakeSource: true as const }),
                      },
                    }
                  : {}),
                deadline: job.deadline,
                ...(scopeOptions ? { scope: scopeOptions } : {}),
                ...(publicBook && !characterSearch && scopeAccess?.prepareReadDecisions
                  ? {
                      bookAdmission: { wait: permit, run: (work) => admission.run('normal', job, work) },
                    }
                  : {}),
                ...(realmAccess ? { realmAuthority: { access: realmAccess, actor } } : {}),
              },
            });
            if (collection) {
              await authorizeCollection();
              return completed;
            }
            const emptyRecovery =
              !characterSearch && !gameGenre && body.geo === undefined
                ? await recoveryForPage(
                    permit,
                    {
                      count: completed.subjects.length,
                      next: completed.next,
                      as_of: completed.as_of,
                      cut: recoveryCut(completed),
                    },
                    scopeOptions,
                    active,
                  )
                : undefined;
            if (body.geo === undefined) await trending.submitted(actor, nativeBody);
            return emptyRecovery ? { ...completed, emptyRecovery } : completed;
          });
        }
        async function grouped() {
          return admission.run('normal', job, async (permit) => {
            await admitOpening();
            const check = await prepare(permit);
            set.headers['cache-control'] = 'private, no-store';
            if (
              !(await withBoundedReadConnection(pool, job.deadline, (client) => check(client), {
                deadlineError: () => new ProblemError('deadline_exceeded'),
              }))
            )
              throw new ProblemError('forbidden');
            const releaseGroups = search?.releaseGroups;
            if (!releaseGroups) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
            const active = await activeRelease(pool);
            const page = await searchHttpExecute(nativeBody, () =>
              releaseGroups(searchHttpPrincipal(actor), nativeBody, clock().getTime(), active, {
                deadline: job.deadline,
                complete: async () => {},
              }),
            );
            await trending.submitted(actor, body);
            return releaseResponse(
              page,
              catalogueResponses,
              (resource) => authorize(resource, permit),
              body.languages ?? [],
              active,
            );
          });
        }
        if (body.prepareShare) {
          set.headers['cache-control'] = 'private, no-store';
          // Reuse exactly the mounted execution and grants. The link itself grants nothing.
          if (body.representation === 'discovery-v1') await mixed();
          else if (body.representation === 'release-groups-v1') await grouped();
          else await catalogue();
          const active = await activeRelease(pool);
          const labels: Record<string, Record<string, string>> = {};
          if (active) {
            for (const [id, definition] of Object.entries(active.release.types)) labels[id] = definition.labels;
            for (const [id, definition] of Object.entries(active.release.properties)) labels[id] = definition.labels;
          }
          const projection =
            body.representation === 'discovery-v1'
              ? prepareQueryShare(body, labels)
              : unavailableQueryShare('unsupported');
          projection.viewer = actor.kind === 'account' ? 'signed-in' : 'anonymous';
          return projection;
        }
        if (body.representation === 'discovery-v1') {
          const selected = await mixed(true);
          const encode = async (page: DiscoveryHttpPage) => {
            const response = await withFacetPreview(page);
            return Response.json(response) as unknown as typeof response;
          };
          if ('publish' in selected) {
            const encoded = await encode(selected.page);
            requireLiveJob(job);
            if (selected.publish()) return encoded;
            // Discard the provisional body and cursors. Reopen at most once,
            // on the same request deadline, with a Next bound to its signed rank.
            const reopened = await selected.reopen();
            return 'hits' in reopened ? encode(reopened) : reopened;
          }
          return 'hits' in selected ? encode(selected) : selected;
        }
        if (body.representation === 'release-groups-v1') return grouped();
        return withFacetPreview(await catalogue());
      },
    )
    .post(
      customMethod('/v1/subjects', 'facets'),
      {
        body: facetRequestSchema,
        response: {
          200: facetResponse,
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden'),
          409: problemSchema('search_restart_required'),
          422: problemSchema('unsupported_query', { textDiagnostic: t.Optional(TextDiagnosticSchema()) }),
          503: problemSchema('semantic_not_ready', 'index_not_ready', 'overloaded', 'deadline_exceeded'),
        },
        detail: {
          operationId: 'subject.facets',
          'x-read-only': true,
          description:
            'Optional languages selects one label per facet value in preference order. Omit it to return all labels.',
          'x-exposure': 'gate:search_advanced',
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      ({ body, authorize, admission, job, actor }) => readFacets(body, { authorize, admission, job, actor }),
    )
    .get(
      customMethod('/v1/subjects', 'suggest'),
      {
        query: t.Object(
          {
            q: t.String(),
            limit: t.Optional(t.IntegerString()),
            languages: t.Optional(t.Array(t.String(), { minItems: 1, maxItems: 8 })),
            filter: t.Optional(t.String()),
            picker: t.Optional(t.Union([t.Literal('subject'), t.Literal('work')])),
          },
          object,
        ),
        response: {
          200: suggestResponse(),
          400: problemSchema('invalid_request'),
          401: unauthorized(),
          403: problemSchema('forbidden', 'platform_closed'),
          404: problemSchema('not_found'),
          409: problemSchema('search_restart_required'),
          422: problemSchema('unsupported_query', { textDiagnostic: t.Optional(TextDiagnosticSchema()) }),
          503: unavailable(),
        },
        detail: {
          operationId: 'subject.suggest',
          [requiresNativeAdmission]: true,
          description:
            'Exact Book, Book Series and Edition prefixes are public. Without a filter, picker selects Subjects or creative works within the viewer’s Search access, limited to books when Search is closed. Keep a selected Realm or Collection in the filter. Filtered results require current access to the selected resource. Repeat languages in preference order to select one label.',
          'x-exposure': 'public',
          'x-private-response': true,
          'x-action': 'subject:read',
          security: [{ bearerAuth: [] }, {}],
        },
      },
      async ({ query, authorize, admission, job, actor, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        return admission.run('normal', job, async (permit) => {
          let filter: unknown;
          if (query.filter !== undefined) {
            if (query.picker !== undefined)
              throw new ProblemError('invalid_request', { errors: [{ pointer: '/picker', code: 'invalid_format' }] });
            try {
              filter = JSON.parse(query.filter);
            } catch {
              throw new ProblemError('invalid_request', { errors: [{ pointer: '/filter', code: 'invalid_format' }] });
            }
          }
          if (!hasPublicBookSearchShape({ filter })) {
            try {
              await admitSearchGroup(actor, job, 'search');
            } catch (error) {
              // Only an unfiltered picker can narrow to books. Never discard a caller's predicate.
              if (!query.picker || !(error instanceof PlatformClosedError)) throw error;
              filter = { type: { in: BOOK_CATALOGUE_TYPES } };
            }
          }
          if (query.limit !== undefined && (query.limit < 1 || query.limit > 10))
            throw new ProblemError('invalid_request', { errors: [{ pointer: '/limit', code: 'out_of_range' }] });
          const check = await authorize(
            {
              ...resource(),
              ...(includeEligibility ? { eligibility: globalReadEligibility('subject:read') } : {}),
            },
            permit,
          );
          if (
            !(await withBoundedReadConnection(pool, job.deadline, (client) => check(client), {
              deadlineError: () => new ProblemError('deadline_exceeded'),
            }))
          )
            throw new ProblemError('forbidden');
          if (!search) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
          const scopeAccess = routeAccess();
          const suggestionWorkContext = scopeAccess
            ? createNativeSuggestionWorkContextReader({ pool, access: scopeAccess, actor, routeKey })
            : undefined;
          let completed: Static<ReturnType<typeof suggestResponse>> | undefined;
          await searchHttpExecute(query, () =>
            search.suggest(query.q, query.limit, query.languages, {
              deadline: job.deadline,
              ...(filter === undefined ? {} : { filter }),
              ...(query.picker === 'work' && filter === undefined ? { creativeWorks: true } : {}),
              ...(scopeAccess ? { scope: { access: scopeAccess, actor, deadline: job.deadline, routeKey } } : {}),
              ...(suggestionWorkContext ? { suggestionWorkContext } : {}),
              async complete(page) {
                completed = await fill(page, (resource) => authorize(resource, permit), query.languages, undefined, {
                  deadline: job.deadline,
                  ...(scopeAccess ? { authority: { access: scopeAccess, actor } } : {}),
                });
              },
            }),
          );
          if (!completed) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
          return completed;
        });
      },
    );
  actionCatalogueApp = routed as Parameters<typeof actionCatalogue>[0];
  return routed as typeof routed & typeof mounted & App;
}
