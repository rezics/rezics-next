import {
  ListSelectionError,
  bookFeedFilter,
  documentRead,
  isBookList,
  isAssetList,
  assetFacetCost,
  PageReadLimitError,
  planReads,
  platformRegistry,
  readCost,
  selectListPage,
  typeListFilter,
  zoneStatisticSource,
  walkStructuralContent,
  type BookEditorialEntry,
  type CompositionDocument,
  type CompositionNode,
  type PageRead as CompositionPageRead,
  type PageReadPlan,
} from '@rezics/composition';
import { parseFilter, type FilterDocument } from '@rezics/filter';
import type { GeoClusterPage } from '@rezics/geo-contract';
import canonicalize from 'canonicalize';
import { channel } from 'node:diagnostics_channel';
import { isDeepStrictEqual } from 'node:util';
import { admitGroup } from '../access/gates/admission.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { validateGeoScopedClusterRequest } from '../geo/http-schema.ts';
import { ProblemError, PROBLEMS } from '../http/problem.ts';
import { createBuiltinRuntime } from '../library/builtin-runtime.ts';
import { presentationApplication } from '../presentation/page-application.ts';
import { PageReadBudget, PageReadError, preparePageRead, readPage, type PageRead } from '../presentation/reads.ts';
import { assetEvidenceBudget, openAssetProjection } from '../search/asset-list-evidence.ts';
import { prepareAssetDiscovery } from './asset-discovery.ts';
import { observeComposedSlot, uniqueCanonicalRows } from '../search/index.ts';
import type { Actor } from '../request/access.ts';
import { validateHitOptions } from '../search/hits.ts';
import { ScopeWorkExceededError } from '../search/scope-work.ts';
import { searchOperationProblem } from '../search/http/operation-problems.ts';
import { activeRelease, readRelease } from '../semantic/definitions.ts';
import { readSubjectSummaries, readSubjectSummaryObservation, type SubjectSummary } from '../semantic/summaries.ts';
import { decodeSession, type SessionComponent } from '../tokens/session.ts';
import type { KeyRing } from '../tokens/seal.ts';
import {
  BOOK_CLASSIFICATION_LIMIT,
  type ZonePageRequest,
  type ZonePageResponse,
  type ZoneSubjectListItem,
  type ZoneSubjectListResponse,
} from './contract.ts';
import { requireZoneResourceRuntime } from './resource-application.ts';
import { zoneIfMatch } from './resource-commands.ts';
import {
  createZoneMembership,
  observeZoneMembers,
  zoneCursorFailure,
  zoneDigest,
  zoneUnavailable,
  zoneWork,
  type ZoneMembership,
  type ZonePending,
  type ZoneSourceDependencies,
  type ZoneStream,
} from './membership.ts';
import { advanceZoneUnion, initialUnionPosition, revalidateZoneUnion, type ZoneReplayPosition } from './union.ts';
import { zonePageWork, type ZonePagePosition } from './page-work.ts';
import {
  readZoneNativeList,
  zoneEventTimeline,
  zoneGameTypeList,
  zoneGeoTypeList,
  zoneNativeListCount,
} from './native-list.ts';
import {
  readBookClassifications,
  validateBookSelections,
  type PreparedBookClassifications,
} from './book-classification.ts';
import {
  cataloguePoint,
  coversEditionList,
  prepareCompleteBookWindow,
  prepareCompleteEditionWindow,
} from './complete-book-window.ts';
import { readBookEditorial } from './book-editorial.ts';
import type { ZoneBookContentPort } from './book-content-port.ts';
import { readZoneBookOrder } from './book-orders.ts';
import { readZoneBookReviews } from './book-reviews.ts';

type SelectedZonePage = Awaited<ReturnType<ReturnType<typeof requireZoneResourceRuntime>['reads']['page']>>;

function invalidSelection(field: ListSelectionError['field'] = 'selection'): never {
  const pointer = field === 'selection' ? '/selection' : `/selection/${field}`;
  throw new ProblemError('invalid_request', { errors: [{ pointer, code: 'invalid_format' }] });
}

/** Resolve only against the disclosed route. The saved predicate remains the source of the tag menu. */
function configuredPage(saved: SelectedZonePage['document'], selection: ZonePageRequest['selection']) {
  if (!saved) {
    if (selection) return invalidSelection();
    return { document: null, plan: null };
  }
  try {
    const document = selection ? selectListPage(saved, selection) : saved;
    const plan = planReads(platformRegistry, document, { subject: null });
    const nodes = [...walkStructuralContent(platformRegistry, saved.content)];
    const lists = nodes.filter((node) => isBookList(node) && Object.hasOwn(plan.nodes, node.props.id));
    const works = lists.find(({ props }) => props.id === 'works');
    // A tab switch elsewhere on the page cannot turn a standalone Work preview into a catalogue.
    const discovery = new Set(selection?.filters?.map(({ node }) => node));
    for (const node of Object.keys(selection?.characterBands ?? {})) discovery.add(node);
    for (const { type, props } of nodes) {
      if (type !== 'ListTabs') continue;
      for (const child of props.children as CompositionNode[])
        if (Object.hasOwn(plan.nodes, child.props.id)) discovery.add(child.props.id);
    }
    for (const read of Object.values(plan.reads)) if (read.kind === 'bookFeed') discovery.add(read.source);
    const catalogue =
      works ?? lists.find(({ props }) => props.paged === true) ?? lists.find(({ props }) => discovery.has(props.id));
    const asset = nodes.filter((node) => Object.hasOwn(plan.nodes, node.props.id)).find(isAssetList);
    if (selection && !catalogue && !selection.asset && !selection.events && !Object.keys(selection.tabs ?? {}).length)
      return invalidSelection();
    return { document, plan, catalogue, works, asset, statistic: zoneStatisticSource(nodes, plan) };
  } catch (error) {
    if (error instanceof ListSelectionError) return invalidSelection(error.field);
    if (error instanceof PageReadLimitError) return invalidSelection();
    throw error;
  }
}

function zoneBookRead(descriptor: CompositionPageRead) {
  return descriptor.kind === 'bookEditorial' || descriptor.kind === 'bookFeed';
}

/** Strip scheduled, concealed and unverified entries from the document as well as the observed slots. */
function editorialPage(
  document: CompositionDocument,
  plan: PageReadPlan,
  approved: ReadonlyMap<string, BookEditorialEntry[]>,
  results: ZonePageResponse['reads'],
) {
  const visible = structuredClone(document);
  for (const node of walkStructuralContent(platformRegistry, visible.content)) {
    if (node.type !== 'BookEditorial') continue;
    node.props.entries = approved.get(plan.nodes[node.props.id]!) ?? [];
  }
  // Two distinct sections may now be identical (for example, both were withdrawn).
  // Use the same keys the visitor will derive from the disclosed document.
  const reads: ZonePageResponse['reads'] = {};
  const projected = planReads(platformRegistry, visible, { subject: null });
  for (const [node, key] of Object.entries(projected.nodes)) {
    const result = results[plan.nodes[node]!];
    if (!result) return zoneUnavailable();
    reads[key] = result;
  }
  return { document: visible, reads };
}

/** Match `readPage`'s search canonical form so Zone-restricted results cannot leak into a global TypeList dispatch. */
export function zoneObservedReadKey(descriptor: PageRead, languages?: readonly string[]): string {
  return preparePageRead(descriptor, languages).canonical;
}

/** TypeList and Members descriptors inherit the Zone's admitted source union and native order. */
async function zoneTypeListMembership(
  dependencies: ZoneSourceDependencies,
  input: Parameters<typeof createZoneMembership>[1] & {
    descriptor: Extract<CompositionPageRead, { kind: 'search' } | { kind: 'members' }>;
  },
): Promise<ZoneMembership | { status: 404; body: { code: 'not_found' } }> {
  const { descriptor, ...base } = input;
  if (descriptor.kind === 'search') {
    if (descriptor.body.geo !== undefined) return zoneUnavailable();
    return createZoneMembership(dependencies, {
      ...base,
      order: descriptor.body.sort,
      filter: parseFilter(descriptor.body.filter),
      pageSize: descriptor.body.limit,
    });
  }
  const source =
    descriptor.source.kind === 'collection'
      ? { id: descriptor.source.id }
      : await createBuiltinRuntime({ pool: dependencies.pool }).resolve(input.actor, descriptor.source, input.deadline);
  if (!source) return { status: 404, body: { code: 'not_found' } };
  // The sole mounted Collection is already the whole union. Authorize and check it once per phase.
  const sameSource =
    base.sources.scopes.length === 0 &&
    base.sources.mounts.length === 1 &&
    base.sources.mounts[0] === source.id &&
    !descriptor.filter;
  const union = sameSource ? undefined : await createZoneMembership(dependencies, base);
  const sourceMembership = await createZoneMembership(dependencies, {
    ...base,
    sources: { ...input.sources, scopes: [], mounts: [source.id] },
    pageSize: descriptor.limit,
    ...(descriptor.filter ? { filter: parseFilter(JSON.parse(descriptor.filter) as FilterDocument) } : {}),
  });
  if (!union) return sourceMembership;
  function intersection(member: ZoneStream['member'], contains: ZoneMembership['contains']): ZoneStream['member'] {
    return async (id, pending) => {
      const own = await member(id, pending?.conjunct === 'zone' ? undefined : pending);
      if (own.value !== true)
        return {
          ...own,
          ...(own.pending ? { pending: { ...own.pending, source: 0, conjunct: 'source' as const } } : {}),
        };
      const match = await contains(
        id,
        pending?.conjunct === 'zone' ? { ...pending, source: pending.zoneSource ?? -1 } : undefined,
      );
      return {
        ...match,
        ...(match.pending
          ? {
              pending: { ...match.pending, source: 0, zoneSource: match.pending.source, conjunct: 'zone' as const },
            }
          : {}),
      };
    };
  }
  const streams = sourceMembership.streams.map<ZoneStream>((stream) => ({
    ...stream,
    member: intersection(stream.member, union.contains),
    async observe(ids, closing) {
      const own = stream.observe ? await stream.observe(ids, closing) : stream.member;
      return intersection(own, await observeZoneMembers(union, ids, closing));
    },
  }));
  return {
    ...sourceMembership,
    streams,
    basis: zoneDigest([sourceMembership.basis, union.basis]),
    async contains(id, pending) {
      if (!streams[0]) return { value: false };
      const match = await streams[0].member(id, pending);
      return { ...match, source: 0 };
    },
  };
}

async function composeZoneNativeListPage(input: {
  dependencies: ZoneSourceDependencies & { tokens: KeyRing };
  request: Parameters<typeof composeZonePage>[1];
  selected: SelectedZonePage;
  profile: string;
  route: string;
  document: CompositionDocument;
  plan: PageReadPlan;
  list: [key: string, descriptor: Extract<CompositionPageRead, { kind: 'search' | 'eventTimeline' }>];
  game?: { filter: FilterDocument; release: NonNullable<Awaited<ReturnType<typeof readRelease>>> };
  languages: readonly string[] | undefined;
  expectedRevision: string | undefined;
  admitGeo?(): Promise<void>;
}) {
  const { dependencies, request, selected, profile, route, document, plan, list, languages } = input;
  const [listKey, descriptor] = list;
  const { actor, deadline, id } = request;
  const { geoClusters } = request.body;
  const consumer = zoneDigest({
    id,
    profile,
    route: selected.route,
    sources: selected.sources,
    descriptor,
    ...(input.game ? { key: listKey, selection: request.body.selection ?? null } : {}),
    ...(descriptor.kind === 'eventTimeline' ? { key: listKey, events: request.body.selection?.events ?? {} } : {}),
  });
  const cursor = new URL(request.request.url).searchParams.get('cursor');
  const release = input.game?.release ?? (await readRelease(dependencies.pool, selected.sources.releaseDigest));
  if (!release) return zoneUnavailable();
  const budget = new PageReadBudget();
  budget.admit(
    Object.keys(plan.reads).length,
    Object.values(plan.reads).reduce((sum, read) => sum + readCost(read), 0),
  );
  budget.charge(readCost(descriptor));
  const session = {
    ring: dependencies.tokens,
    scope: actor.kind === 'account' ? `account:${actor.accountId}` : 'anonymous',
  };
  const page = geoClusters
    ? null
    : await readPage({
        dispatch: request.dispatch,
        incoming: request.request,
        reads: Object.fromEntries(Object.entries(plan.reads).filter(([key]) => key !== listKey)),
        session,
        budget,
        ...(languages ? { languages } : {}),
      });
  const components = page?.session ? (decodeSession(dependencies.tokens, session.scope, page.session) ?? []) : [];
  const result = await readZoneNativeList(dependencies, {
    actor,
    deadline,
    at: selected.time,
    sources: selected.sources,
    release,
    descriptor,
    ...(input.game ? { gameFilter: input.game.filter } : {}),
    ...(request.body.selection?.events ? { events: request.body.selection.events } : {}),
    consumer,
    ...(cursor ? { cursor } : {}),
    ...(geoClusters ? { geoClusters } : {}),
    ...(languages ? { languages } : {}),
    async revalidate(sources) {
      const current = await requireZoneResourceRuntime(dependencies).reads.page(
        actor,
        id,
        route,
        deadline,
        input.expectedRevision,
        request.body.selection,
      );
      if (
        !isDeepStrictEqual(current.sources, selected.sources) ||
        !isDeepStrictEqual(current.document, selected.document)
      )
        return zoneUnavailable();
      if ((await presentationApplication().activeProfile(dependencies.pool))?.digest !== profile)
        return zoneUnavailable();
      await admitGroup({
        pool: dependencies.pool,
        access: () => dependencies.access,
        actor,
        group: 'zone_sources',
        clientAction: request.clientAction,
        deadline,
        clock: dependencies.clock,
      });
      await input.admitGeo?.();
      if (sources) components.push(...sources);
    },
  });
  if (geoClusters) {
    if (!('items' in result)) return zoneUnavailable();
    requireAccessDeadline(deadline);
    return { status: 200 as const, value: result, component: selected.component, components: [] };
  }
  if (!page || 'items' in result) return zoneUnavailable();
  if ('status' in result)
    return { status: 202 as const, value: { next: result.next }, component: selected.component, components };
  const observedResult = observeComposedSlot(descriptor, { status: 200, body: result });
  if (!observedResult) return zoneUnavailable();
  page.results[listKey] = observedResult;
  requireAccessDeadline(deadline);
  const value: ZonePageResponse = {
    profile,
    template: { scope: 'route', key: selected.route },
    ...(selected.route !== route ? { alias: route } : {}),
    document,
    reads: page.results,
    zone: selected.zone,
  };
  return {
    status: 200 as const,
    value,
    component: selected.component,
    components,
  };
}

/** The sole mounted composition. Static routes need neither exposure nor owner-source construction. */
async function composeZonePage(
  dependencies: ZoneSourceDependencies & { tokens: KeyRing },
  input: {
    actor: Actor;
    id: string;
    body: ZonePageRequest;
    request: Request;
    dispatch: (request: Request) => Promise<Response>;
    deadline: number;
    clientAction: string;
  },
  books: ZoneBookContentPort,
): Promise<
  | {
      value: ZonePageResponse | GeoClusterPage;
      status: 200;
      component: SessionComponent;
      components: SessionComponent[];
    }
  | {
      value: { next: string };
      status: 202;
      component: SessionComponent;
      components: SessionComponent[];
    }
> {
  const route = 'route' in input.body.target ? input.body.target.route : null;
  if (route?.split('/')[0] === 'subjects')
    throw new ProblemError('invalid_request', { errors: [{ pointer: '/target/route', code: 'invalid_format' }] });
  const { geoClusters, selection } = input.body;
  if (selection && (geoClusters || route === null)) return invalidSelection();
  const cursor = new URL(input.request.url).searchParams.get('cursor');
  if (geoClusters) {
    if (cursor !== null) throw new ProblemError('invalid_cursor');
    validateGeoScopedClusterRequest(geoClusters);
  }
  const expectedRevision = geoClusters ? zoneIfMatch(input.request.headers.get('if-match') ?? undefined) : undefined;
  const { languages } = validateHitOptions({ languages: input.body.languages });
  requireAccessDeadline(input.deadline);
  const reads = requireZoneResourceRuntime(dependencies).reads;
  const selected = await reads.page(input.actor, input.id, route, input.deadline, expectedRevision, selection);
  const configured = configuredPage(selected.document, selection);
  const { catalogue, asset } = configured;
  let { document, plan } = configured;
  const dependent = document === null || plan === null || Object.keys(plan.reads).length > 0;
  if (dependent || geoClusters)
    await admitGroup({
      pool: dependencies.pool,
      access: () => dependencies.access,
      actor: input.actor,
      group: 'zone_sources',
      clientAction: input.clientAction,
      deadline: input.deadline,
      clock: dependencies.clock,
    });
  // Exposure never supplies source permission or a source for an empty union.
  if (document === null && !selected.sources.scopes.length && !selected.sources.mounts.length)
    throw new ProblemError('not_found');
  const active = await presentationApplication().activeProfile(dependencies.pool);
  requireAccessDeadline(input.deadline);
  if (!active) return zoneUnavailable();
  const geo = route !== null && plan ? zoneGeoTypeList(plan) : undefined;
  if (geo || geoClusters) {
    const admitGeo = async () => {
      await admitGroup({
        pool: dependencies.pool,
        access: () => dependencies.access,
        actor: input.actor,
        group: 'geo_read',
        clientAction: 'geo:read',
        deadline: input.deadline,
        clock: dependencies.clock,
      });
    };
    await admitGeo();
    if (plan && Object.values(plan.reads).some(zoneBookRead)) throw new ProblemError('unsupported_query');
    if (
      route === null ||
      !document ||
      !plan ||
      !geo ||
      zoneNativeListCount(plan) !== 1 ||
      !selected.sources.scopes.length ||
      selected.sources.mounts.length
    ) {
      if (geoClusters) throw new ProblemError('unsupported_query');
      return zoneUnavailable();
    }
    return composeZoneNativeListPage({
      dependencies,
      request: input,
      selected,
      profile: active.digest,
      route,
      document,
      plan,
      list: geo,
      languages,
      expectedRevision,
      admitGeo,
    });
  }
  if (route !== null && document && plan && !asset && !catalogue && !Object.values(plan.reads).some(zoneBookRead)) {
    const timeline = zoneEventTimeline(plan);
    if (timeline) {
      if (zoneNativeListCount(plan) !== 1) return zoneUnavailable();
      return composeZoneNativeListPage({
        dependencies,
        request: input,
        selected,
        profile: active.digest,
        route,
        document,
        plan,
        list: timeline,
        languages,
        expectedRevision,
      });
    }
    const game = await zoneGameTypeList(dependencies, plan, selected.sources);
    if (game)
      return composeZoneNativeListPage({
        dependencies,
        request: input,
        selected,
        profile: active.digest,
        route,
        document,
        plan,
        ...game,
        languages,
        expectedRevision,
      });
  }
  if (!dependent) {
    // Profile resolution can wait across a visibility or configuration change.
    const current = await reads.page(input.actor, input.id, route, input.deadline);
    if (
      current.sources.revision !== selected.sources.revision ||
      !isDeepStrictEqual(current.document, selected.document)
    )
      return zoneUnavailable();
    requireAccessDeadline(input.deadline);
    return {
      status: 200,
      value: {
        profile: active.digest,
        template: { scope: 'route', key: current.route },
        ...(route !== null && current.route !== route ? { alias: route } : {}),
        document: current.document,
        reads: {},
        zone: current.zone,
      },
      component: current.component,
      components: [],
    };
  }
  const session = {
    ring: dependencies.tokens,
    scope: input.actor.kind === 'account' ? `account:${input.actor.accountId}` : 'anonymous',
  };
  const budget = new PageReadBudget();
  const work = zoneWork(
    input.deadline,
    plan
      ? Object.values(plan.reads)
          .filter((read) => read.kind === 'search' || (read.kind === 'bookFeed' && read.order === 'topRatedCompleted'))
          .map(readCost)
      : [128],
    asset ? assetEvidenceBudget : undefined,
  );
  const base = { actor: input.actor, at: selected.time, deadline: input.deadline, sources: selected.sources, work };
  const observed = new Map<string, { status: number; body: unknown }>();
  let subject: string | undefined;
  let views: readonly string[] | undefined;
  let template: ZonePageResponse['template'] = { scope: 'route', key: selected.route };
  const components: SessionComponent[] = [];
  let direct: Pick<ZoneMembership, 'basis' | 'contains'> | undefined;
  let completeBooks: Awaited<ReturnType<typeof prepareCompleteBookWindow>>;
  const editions = new Map<string, NonNullable<Awaited<ReturnType<typeof prepareCompleteEditionWindow>>>>();
  let directPending: ZonePending | undefined;
  const retainCompleted =
    route !== null &&
    plan !== null &&
    Object.values(plan.reads).filter((read) => read.kind === 'search' || read.kind === 'members').length === 1;
  const boundDocument =
    catalogue ||
    asset ||
    (plan &&
      Object.values(plan.reads).some(
        (read) =>
          read.kind === 'search' &&
          !read.body.geo &&
          read.body.sort === 'name' &&
          coversEditionList(selected.sources, parseFilter(read.body.filter)),
      ));
  const boundList = (key: string) => catalogue || asset || editions.has(key);
  const preparation = await zonePageWork(dependencies, {
    id: input.id,
    actor: input.actor,
    // Links and cursors from an alias continue on the canonical route. Authorization still checks the requested path.
    body: selected.route === null ? input.body : { ...input.body, target: { route: selected.route } },
    work,
    retainCompleted,
    basis: zoneDigest({
      sources: selected.sources,
      profile: active.digest,
      ...(boundDocument ? { document } : {}),
    }),
    ...(boundDocument ? { unusable: 'stale' } : {}),
    ...(cursor ? { cursor } : {}),
  });
  const opening = asset
    ? await openAssetProjection({
        pool: dependencies.pool,
        deadline: input.deadline,
        releaseDigest: selected.sources.releaseDigest,
      })
    : undefined;
  const position: ZonePagePosition = structuredClone(preparation.position);
  if ('subject' in input.body.target) {
    work.select('target', 'id', 1);
    const prior = position.reads.target;
    const point = prior?.pending ? undefined : cataloguePoint(dependencies, base);
    direct = point ?? (await createZoneMembership(dependencies, base));
    const locator = input.body.target.subject;
    let result = await direct.contains(locator, prior?.basis === direct.basis ? prior.pending : undefined);
    if (point && result.value === 'not_proven') {
      // The closed predicate reader cannot advance a deferred or non-catalogue leaf.
      direct = await createZoneMembership(dependencies, base);
      result = await direct.contains(locator);
    }
    if (result.value === false) throw new ProblemError('not_found');
    if (result.value === 'not_proven') {
      directPending = result.pending;
      if (!directPending) return zoneUnavailable();
      position.reads.target = { ...initialUnionPosition(direct.basis), pending: directPending };
      return {
        status: 202,
        value: { next: await preparation.progress(position) },
        component: selected.component,
        components,
      };
    }
    // The common Subject reader supplies its actual canonical target and current type, never a Source ID hint.
    const probe = await readPage({
      dispatch: input.dispatch,
      incoming: input.request,
      reads: { target: { kind: 'subject', id: input.body.target.subject } },
      session,
      budget,
      ...(languages ? { languages } : {}),
    });
    if (probe.session) components.push(...(decodeSession(dependencies.tokens, session.scope, probe.session) ?? []));
    const resultBody = probe.results.target;
    if (resultBody?.status !== 200) {
      if (resultBody?.status === 404) throw new ProblemError('not_found');
      return zoneUnavailable();
    }
    const entity = (resultBody.body as { subject?: { id: string; type: string } }).subject;
    if (!entity || typeof entity.id !== 'string' || typeof entity.type !== 'string') return zoneUnavailable();
    subject = entity.id;
    const release = await activeRelease(dependencies.pool);
    const page = presentationApplication().semanticPageView(
      active.profile,
      release?.release,
      entity.type,
      input.body.target.view ?? 'overview',
    );
    if (!page) throw new ProblemError('not_found');
    document = page.resolved.document;
    views = page.views;
    template = { scope: page.resolved.scope, key: page.resolved.key };
    observed.set(canonicalize({ kind: 'subject', id: subject })!, resultBody);
    plan = planReads(platformRegistry, document, { subject });
  }
  if (!document || !plan) return zoneUnavailable();
  // Admission includes native list slots even though their result locators are supplied internally to readPage.
  const outstanding = Object.values(plan.reads).filter((read) => !observed.has(canonicalize(read)!));
  if (route === null && outstanding.some(zoneBookRead)) throw new ProblemError('unsupported_query');
  try {
    if (catalogue) budget.charge(BOOK_CLASSIFICATION_LIMIT);
    if (asset) budget.charge(assetFacetCost(asset.props.discovery));
    budget.admit(
      outstanding.length,
      outstanding.reduce((sum, read) => sum + readCost(read), 0),
    );
    for (const descriptor of outstanding) if (zoneBookRead(descriptor)) budget.charge(readCost(descriptor));
  } catch (error) {
    if (error instanceof PageReadError) throw new ProblemError('unsupported_query', { errors: error.errors });
    throw error;
  }
  if (selection?.filters?.length)
    await validateBookSelections(dependencies, { ...base, selections: selection.filters });
  const prepared: {
    key: string;
    membership: ZoneMembership;
    position: ZoneReplayPosition;
    kind: 'search' | 'members';
  }[] = [];
  for (const [key, descriptor] of Object.entries(plan.reads)) {
    if (descriptor.kind !== 'search' && descriptor.kind !== 'members') continue;
    budget.charge(readCost(descriptor));
    work.select(
      key,
      descriptor.kind === 'search' && !descriptor.body.geo ? descriptor.body.sort : 'id',
      readCost(descriptor),
    );
    const isCatalogue = catalogue && plan.nodes[catalogue.props.id] === key;
    if (isCatalogue && descriptor.kind === 'search' && !descriptor.body.geo && descriptor.body.sort === 'name') {
      completeBooks = await prepareCompleteBookWindow(dependencies, {
        ...base,
        key,
        pageSize: readCost(descriptor),
        selectionCount: selection?.filters?.filter(({ node }) => node === catalogue.props.id).length ?? 0,
        source: parseFilter(typeListFilter(['schema:Book'], catalogue.props.filter)),
        selected: parseFilter(descriptor.body.filter),
      });
    }
    if (
      !isCatalogue &&
      descriptor.kind === 'search' &&
      descriptor.body.geo === undefined &&
      descriptor.body.sort === 'name'
    ) {
      const edition = await prepareCompleteEditionWindow(dependencies, {
        ...base,
        pageSize: readCost(descriptor),
        filter: parseFilter(descriptor.body.filter),
        after: (preparation.replay?.position ?? position.reads[key])?.editionAfter,
      });
      if (edition) editions.set(key, edition);
    }
    const preparedMembership =
      (isCatalogue ? completeBooks?.list : editions.get(key)?.list) ??
      (await zoneTypeListMembership(dependencies, {
        actor: input.actor,
        at: selected.time,
        deadline: input.deadline,
        sources: selected.sources,
        work,
        descriptor,
      }));
    if ('status' in preparedMembership) {
      if (preparation.replay) return zoneUnavailable();
      observed.set(zoneObservedReadKey(descriptor, languages), preparedMembership);
      continue;
    }
    const membership = preparedMembership;
    if (boundList(key) && descriptor.kind === 'search') {
      // Collection-backed search may use the current definition. Never mix it with the Zone's pinned release.
      for (const { basis } of membership.streams)
        if (
          !basis ||
          typeof basis !== 'object' ||
          !('release' in basis) ||
          basis.release !== selected.sources.releaseDigest
        )
          return zoneUnavailable();
    }
    if (preparation.replay) {
      const replay = preparation.replay;
      if (replay.key !== key || replay.position.basis !== membership.basis)
        return boundList(key) ? zoneCursorFailure('stale') : zoneUnavailable();
      prepared.push({ key, membership, position: replay.position, kind: descriptor.kind });
      continue;
    }
    const saved = position.reads[key];
    if (boundList(key) && saved && saved.basis !== membership.basis) return zoneCursorFailure('stale');
    const before = saved?.basis === membership.basis ? saved : initialUnionPosition(membership.basis);
    const step = await advanceZoneUnion(
      membership,
      before,
      readCost(descriptor),
      () => work.allowance().remaining.candidateKeys,
    );
    position.reads[key] = step.position;
    if (!step.complete) {
      if (!step.advanced) return zoneUnavailable();
      // No partial document or native-readiness token; only a changed retained frontier can produce 202.
      return {
        status: 202,
        value: { next: await preparation.progress(position) },
        component: selected.component,
        components,
      };
    }
    prepared.push({ key, membership, position: step.position, kind: descriptor.kind });
  }
  let discovery: Extract<Awaited<ReturnType<typeof prepareAssetDiscovery>>, { status: 200 }> | undefined;
  if (asset) {
    const list = prepared[0];
    if (!opening || !list || list.key !== plan.nodes[asset.props.id]) return zoneUnavailable();
    const answer = await prepareAssetDiscovery(dependencies, {
      ...base,
      list: asset,
      selection: selection?.asset,
      roots: list.position,
      position,
      opening,
      languages,
      replay: !!preparation.replay,
      fresh: !cursor,
    });
    if (answer.status === 202) {
      if (preparation.replay) return zoneCursorFailure('stale');
      return {
        status: 202,
        value: { next: await preparation.progress(position) },
        component: selected.component,
        components,
      };
    }
    discovery = answer;
    components.push(...discovery.components);
  }
  let classifications: ZonePageResponse['classifications'];
  let classificationScan: PreparedBookClassifications | undefined;
  if (catalogue) {
    const result = await readBookClassifications(
      dependencies,
      {
        ...base,
        node: catalogue.props.id,
        ...(completeBooks ? { membership: completeBooks.menu } : {}),
        filter: typeListFilter(['schema:Book'], catalogue.props.filter),
        filters: selection?.filters,
        position,
        replay: !!preparation.replay,
        ...(languages ? { languages } : {}),
      },
      'prepare',
    );
    if (result.status === 202) {
      if (preparation.replay) return zoneCursorFailure('stale');
      return {
        status: 202,
        value: { next: await preparation.progress(position) },
        component: selected.component,
        components,
      };
    }
    if (result.status === 'prepared') classificationScan = result;
    else classifications = result.entries;
  }
  const descriptors = plan.reads;
  const revalidateRows = async (read: (typeof prepared)[number]) => {
    const descriptor = descriptors[read.key]!;
    work.select(
      read.key,
      descriptor.kind === 'search' && !descriptor.body.geo ? descriptor.body.sort : 'id',
      readCost(descriptor),
    );
    const prior = preparation.replay ? undefined : zoneDigest(read.position);
    const count = read.position.rows.length;
    if (await revalidateZoneUnion(read.membership, read.position)) return true;
    // Only a native negative removes a row. A pending seek can also change the digest.
    if (preparation.replay) {
      if (boundList(read.key) && read.position.rows.length < count) return zoneCursorFailure('stale');
      return zoneUnavailable();
    }
    if (zoneDigest(read.position) === prior) return zoneUnavailable();
    return false;
  };
  // The positive successor of each Edition range also needs reader authority.
  // Even 16 distinct lists add at most 16 keys to the shared 128-slot batch.
  const ids = [
    ...new Set(
      prepared.flatMap((read) => editions.get(read.key)?.witnesses ?? read.position.rows.map((row) => row.id)),
    ),
  ];
  const summaryDependencies = { ...dependencies, actor: input.actor, deadline: input.deadline };
  const display = languages ? { languages } : {};
  const observation = editions.size
    ? await readSubjectSummaryObservation(summaryDependencies, ids, { ...display, exactSubjectCurrentness: true })
    : undefined;
  const summaries =
    discovery?.summaries ?? observation?.summaries ?? (await readSubjectSummaries(summaryDependencies, ids, display));
  for (const read of prepared) {
    const descriptor = plan.reads[read.key]!;
    const edition = editions.get(read.key);
    if (
      edition &&
      (read.position.exhausted !== edition.exhausted ||
        !isDeepStrictEqual(
          read.position.rows.map((row) => row.id),
          edition.ids,
        ) ||
        edition.witnesses.some((id) => {
          const summary = summaries.get(id);
          return summary?.id !== id || summary.type !== 'bf:Instance';
        }))
    )
      return zoneUnavailable();
    if (read.position.rows.some((row) => !summaries.get(row.id))) {
      if (preparation.replay && !catalogue) return zoneUnavailable();
      // A retained locator can cease to be readable. Only the native current verdict can repair it;
      // missing summary evidence itself says nothing about membership or exhaustion.
      if (!(await revalidateRows(read))) {
        return {
          status: 202,
          value: { next: await preparation.progress(position) },
          component: selected.component,
          components,
        };
      }
      if (preparation.replay) await completeBooks?.confirm(preparation.replay.position.rows);
      return zoneUnavailable();
    }
    const mapped: { id: string; type: string; labels: Record<string, string>; summary: SubjectSummary }[] = [];
    for (const row of read.position.rows) {
      const summary = summaries.get(row.id);
      if (!summary) return zoneUnavailable();
      if (discovery && !discovery.matches.has(row.id)) continue;
      mapped.push({
        id: row.id,
        type: summary.type,
        labels: summary.label ? { [summary.label.language]: summary.label.value } : {},
        summary,
      });
    }
    const rows = uniqueCanonicalRows(mapped);
    const next = null;
    const body =
      read.kind === 'search'
        ? { subjects: rows, next }
        : {
            members: uniqueCanonicalRows(
              rows.map((row) => ({ kind: 'dynamic' as const, subjectId: row.id, summary: row.summary })),
            ),
            next,
          };
    const admitted = observeComposedSlot(descriptor, { status: 200, body });
    if (!admitted) return zoneUnavailable();
    observed.set(zoneObservedReadKey(descriptor, languages), {
      status: 200,
      body: admitted.body,
    });
  }
  const properties = subject
    ? Object.keys(
        (observed.get(canonicalize({ kind: 'subject', id: subject })!)?.body as { subject?: { statements?: object } })
          ?.subject?.statements ?? {},
      )
    : [];
  const documents = documentRead(document, subject ?? null, properties);
  const page = await readPage({
    dispatch: input.dispatch,
    incoming: input.request,
    reads: Object.fromEntries(Object.entries(plan.reads).filter(([, read]) => !zoneBookRead(read))),
    session,
    observed,
    budget,
    ...(documents ? { documents } : {}),
    ...(languages ? { languages } : {}),
  });
  const approved = new Map<string, BookEditorialEntry[]>();
  const ordered = new Map<string, Extract<Awaited<ReturnType<typeof readZoneBookOrder>>, { status: 200 }>>();
  for (const [key, descriptor] of Object.entries(plan.reads)) {
    if (!zoneBookRead(descriptor)) continue;
    work.select(key, 'id', descriptor.limit);
    if (descriptor.kind === 'bookEditorial') {
      const body = await readBookEditorial(dependencies, {
        ...base,
        descriptor,
        ...(languages ? { languages } : {}),
        ...(configured.works ? { filter: typeListFilter(['schema:Book'], configured.works.props.filter) } : {}),
      });
      approved.set(
        key,
        body.entries.map(({ id, note, day, workId, collectionId, catalogueId, chapterId }) => ({
          id,
          note,
          ...(day ? { day } : {}),
          ...(workId ? { workId } : {}),
          ...(collectionId ? { collectionId } : {}),
          ...(catalogueId ? { catalogueId } : {}),
          ...(chapterId ? { chapterId } : {}),
        })),
      );
      page.results[key] = { status: 200, body };
      continue;
    }
    const filter = bookFeedFilter(document, descriptor);
    if (descriptor.order === 'recentReviews') {
      const name = 'book-reviews/' + key;
      const prior = position.reads[name];
      const basis = zoneDigest({ descriptor, filter });
      if (prior && (prior.basis !== basis || !prior.reviews)) return zoneCursorFailure('stale');
      const { rows, next } = await readZoneBookReviews(
        dependencies,
        {
          ...base,
          filter,
          limit: descriptor.limit,
          ...(prior?.reviews ? { position: prior.reviews.position, retained: prior.reviews.retained } : {}),
          ...(languages ? { languages } : {}),
        },
        books,
      );
      // A bounded seek can finish without filling the preview. Reconfirm every prior locator
      // on resume, and reopen this last seek on replay instead of retaining a disclosed row.
      if (next && rows.length < descriptor.limit) {
        if (preparation.replay) return zoneCursorFailure('stale');
        if (next === prior?.reviews?.position) return zoneUnavailable();
        position.reads[name] = {
          ...initialUnionPosition(basis),
          reviews: {
            position: next,
            retained: rows.map(({ threadId, workId, publishedAt }) => ({ threadId, workId, publishedAt })),
          },
        };
        return {
          status: 202,
          value: { next: await preparation.progress(position) },
          component: selected.component,
          components,
        };
      }
      page.results[key] = { status: 200, body: { entries: rows } };
      continue;
    }
    const result = await readZoneBookOrder(dependencies, { ...base, descriptor, filter, position }, books);
    if (result.status === 202) {
      if (preparation.replay) return zoneCursorFailure('stale');
      return {
        status: 202,
        value: { next: await preparation.progress(position) },
        component: selected.component,
        components,
      };
    }
    ordered.set(key, result);
  }
  if (ordered.size) {
    const ids = [...new Set([...ordered.values()].flatMap(({ entries }) => entries.map(({ id }) => id)))];
    const observation = await readSubjectSummaryObservation(
      { ...dependencies, actor: input.actor, deadline: input.deadline },
      ids,
      { ...(languages ? { languages } : {}), displayFallback: true },
    );
    for (const [key, result] of ordered) {
      const entries = result.entries.map((entry) => {
        const summary = observation.summaries.get(entry.id);
        if (!summary || summary.id !== entry.id || !summary.types.includes('schema:Book')) return zoneUnavailable();
        return { ...entry, summary, ...('chapter' in entry ? { publishedAt: entry.chapter.releasedAt } : {}) };
      });
      page.results[key] = { status: 200, body: { entries } };
      await result.revalidate();
    }
    if (!(await observation.current())) return zoneUnavailable();
    components.push(...observation.components);
  }
  if (subject)
    for (const [key, descriptor] of Object.entries(plan.reads)) {
      const result = page.results[key];
      if (
        descriptor.kind === 'subject' &&
        descriptor.id === subject &&
        result?.status === 200 &&
        result.body &&
        typeof result.body === 'object'
      )
        page.results[key] = { ...result, body: { ...result.body, documents: page.documents, account: null } };
    }
  if (page.session) components.push(...(decodeSession(dependencies.tokens, session.scope, page.session) ?? []));
  let bookContinuation: SelectedZonePage['bookContinuation'];
  if (dependent) {
    if (selection?.filters?.length)
      await validateBookSelections(dependencies, { ...base, selections: selection.filters });
    const current = await reads.page(input.actor, input.id, route, input.deadline, undefined, selection);
    if (
      !isDeepStrictEqual(current.sources, selected.sources) ||
      !isDeepStrictEqual(current.document, selected.document)
    )
      return zoneUnavailable();
    const hint = selected.bookContinuation;
    const slot = hint && plan.nodes[hint.node];
    // A composed slot can belong to several nodes after refinement.
    if (
      hint &&
      slot &&
      configured.works?.props.id === hint.node &&
      (configured.statistic?.key === slot ||
        selection?.filters?.some(({ node }) => node === hint.node) ||
        Object.hasOwn(selection?.characterBands ?? {}, hint.node)) &&
      Object.values(plan.nodes).filter((key) => key === slot).length === 1 &&
      isDeepStrictEqual(current.bookContinuation, hint)
    )
      bookContinuation = hint;
    if ((await presentationApplication().activeProfile(dependencies.pool))?.digest !== active.digest)
      return zoneUnavailable();
    if (direct && 'subject' in input.body.target) {
      work.select('target', 'id', 1);
      if ((await direct.contains(input.body.target.subject)).value !== true) return zoneUnavailable();
    }
  }
  // Recheck retained rows after ordinary reads and before cursor publication. Unknown final work can itself advance.
  for (const read of prepared) {
    if (!(await revalidateRows(read))) {
      return {
        status: 202,
        value: { next: await preparation.progress(position) },
        component: selected.component,
        components,
      };
    }
  }
  if (discovery) {
    await admitGroup({
      pool: dependencies.pool,
      access: () => dependencies.access,
      actor: input.actor,
      group: 'zone_sources',
      clientAction: input.clientAction,
      deadline: input.deadline,
      clock: dependencies.clock,
    });
    if (!(await discovery.confirm())) {
      return {
        status: 202,
        value: { next: await preparation.progress(position) },
        component: selected.component,
        components,
      };
    }
  }
  // Only complete native observations can certify a slot. Retained windows carry no count.
  const statisticKey = configured.statistic?.key;
  let exactCount: number | undefined;
  if (completeBooks) {
    const total = await completeBooks.confirm(preparation.replay?.position.rows);
    if (completeBooks.key === statisticKey) exactCount = total;
  }
  for (const [key, edition] of editions) {
    work.select(key, 'name', readCost(descriptors[key]!));
    await edition.confirm();
  }
  if (observation) {
    if (!(await observation.current())) return zoneUnavailable();
    components.push(...observation.components);
    // Each Edition key matched its canonical, readable summary and passed final currentness.
    const edition = statisticKey && editions.get(statisticKey);
    if (edition) exactCount = edition.count;
  }
  // The unfiltered menu has witnesses outside the selected rows. Verify them after all other page reads.
  if (classificationScan) {
    const result = await classificationScan.disclose();
    if (result.status === 202) {
      if (preparation.replay) return zoneCursorFailure('stale');
      return {
        status: 202,
        value: { next: await preparation.progress(position) },
        component: selected.component,
        components,
      };
    }
    classifications = result.entries;
  }
  const following =
    !preparation.replay && prepared.some((read) => !read.position.exhausted) ? structuredClone(position) : undefined;
  if (following) {
    for (const read of prepared)
      if (!read.position.exhausted) {
        const cursor = following.reads[read.key]!;
        const edition = editions.get(read.key);
        if (edition) {
          if (!edition.last || !isDeepStrictEqual(cursor.after, edition.last)) return zoneUnavailable();
          cursor.editionAfter = edition.last;
        }
        cursor.rows = [];
      }
  }
  requireAccessDeadline(input.deadline);
  let continuation: string | null = null;
  const [completed] = prepared;
  if (retainCompleted && completed)
    continuation = await preparation.complete(completed.key, completed.position, following, position);
  else if (following) continuation = await preparation.progress(following);
  else await preparation.finish();
  for (const read of prepared) {
    const result = page.results[read.key];
    const count = statisticKey === read.key ? exactCount : undefined;
    if (result?.status === 200 && result.body && typeof result.body === 'object')
      page.results[read.key] = {
        ...result,
        body: {
          ...result.body,
          ...(discovery
            ? {
                assetFacets: discovery.facets,
                subjects: (result.body as { subjects: { id: string }[] }).subjects.map((row) => ({
                  ...row,
                  asset: discovery!.matches.get(row.id)!,
                })),
              }
            : {}),
          next: read.position.exhausted ? null : continuation,
          ...(count === undefined ? {} : { zoneStatistic: { count, relation: 'exact' } }),
          ...(bookContinuation && read.kind === 'search' && plan.nodes[bookContinuation.node] === read.key
            ? { bookContinuation }
            : {}),
        },
      };
  }
  requireAccessDeadline(input.deadline);
  const value: ZonePageResponse = {
    profile: active.digest,
    template,
    ...(route !== null && selected.route !== route ? { alias: route } : {}),
    ...(approved.size ? editorialPage(document, plan, approved, page.results) : { document, reads: page.results }),
    zone: selected.zone,
    ...(classifications ? { classifications } : {}),
    ...(subject ? { subject } : {}),
    ...(views ? { views: [...views] } : {}),
  };
  return { value, status: 200, component: selected.component, components };
}

// Both preparation and direct streams can exhaust a valid native allowance.
// An invalid reservation or unrelated RangeError is still a programming error.
function zoneReadFailure(cause: unknown) {
  return cause instanceof ScopeWorkExceededError
    ? new ProblemError('semantic_not_ready')
    : searchOperationProblem(cause);
}

/** Preserve native failure reasons while giving every native 503 the page transport's retry profile. */
export async function readZonePage(...args: Parameters<typeof composeZonePage>): ReturnType<typeof composeZonePage> {
  try {
    return await composeZonePage(...args);
  } catch (cause) {
    const error = zoneReadFailure(cause);
    if (!(error instanceof ProblemError) || PROBLEMS[error.code].status !== 503) throw error;
    // Keep transport failures private. A local observer can distinguish unavailable owners
    // by source location without collecting SQL, request data, or exception messages.
    const diagnostics = channel('rezics.zones.page.unavailable');
    if (diagnostics.hasSubscribers && cause instanceof Error) {
      const origin = cause.cause instanceof Error ? cause.cause : cause;
      const frames = origin.stack
        ?.split('\n')
        .slice(1)
        .flatMap((line) => line.match(/services\/kernel\/src\/[a-zA-Z0-9_./-]+\.ts:\d+:\d+/)?.[0] ?? [])
        .slice(0, 6);
      diagnostics.publish({ code: error.code, frames });
    }
    throw new ProblemError(error.code, {
      ...(error.detail === undefined ? {} : { detail: error.detail }),
      ...(error.errors === undefined ? {} : { errors: error.errors }),
      ...(error.extensions === undefined ? {} : { extensions: error.extensions }),
      ...(error.effectStatus === undefined ? {} : { effectStatus: error.effectStatus }),
      headers: { 'retry-after': '1', ...error.headers, 'cache-control': 'private, no-store' },
    });
  }
}

// Retain the original internal import while every route uses the one composition.
export const readStaticZonePage = readZonePage;

const LIST_ROUTE = 'GET /v1/zones/:id/subjects';

export type ZoneSubjectListResult =
  | {
      value: ZoneSubjectListResponse;
      status: 200;
      component: SessionComponent;
      components: SessionComponent[];
    }
  | {
      value: { next: string };
      status: 202;
      component: SessionComponent;
      components: SessionComponent[];
    };

async function composeZoneSubjects(
  dependencies: ZoneSourceDependencies & { tokens: KeyRing },
  input: {
    actor: Actor;
    id: string;
    limit?: number;
    cursor?: string;
    deadline: number;
    clientAction: string;
  },
): Promise<ZoneSubjectListResult> {
  const limit = input.limit ?? 20;
  requireAccessDeadline(input.deadline);
  const reads = requireZoneResourceRuntime(dependencies).reads;
  const selected = await reads.page(input.actor, input.id, null, input.deadline);
  await admitGroup({
    pool: dependencies.pool,
    access: () => dependencies.access,
    actor: input.actor,
    group: 'zone_sources',
    clientAction: input.clientAction,
    deadline: input.deadline,
    clock: dependencies.clock,
  });
  const work = zoneWork(input.deadline);
  work.select('list', 'id', limit);
  const membership = await createZoneMembership(dependencies, {
    actor: input.actor,
    at: selected.time,
    deadline: input.deadline,
    sources: selected.sources,
    work,
  });
  const basis = zoneDigest({
    operation: LIST_ROUTE,
    sources: selected.sources,
    streams: membership.streams.map((stream) => stream.basis),
    profile: selected.zone.revision,
  });
  const preparation = await zonePageWork(dependencies, {
    id: input.id,
    actor: input.actor,
    body: { operation: LIST_ROUTE, limit },
    work,
    basis,
    route: LIST_ROUTE,
    profile: 'default',
    query: { zone: input.id, limit },
    unusable: 'stale',
    ...(input.cursor ? { cursor: input.cursor } : {}),
  });
  const position = structuredClone(preparation.position);
  const saved = position.reads.list;
  const before = saved?.basis === membership.basis ? saved : initialUnionPosition(membership.basis);
  const step = await advanceZoneUnion(membership, before, limit, () => work.allowance().remaining.candidateKeys);
  position.reads.list = step.position;
  if (!step.complete) {
    if (!step.advanced) return zoneUnavailable();
    return {
      status: 202,
      value: { next: await preparation.progress(position) },
      component: selected.component,
      components: [],
    };
  }
  const ids = [...new Set(step.position.rows.map((row) => row.id))];
  const observation = await readSubjectSummaryObservation(
    { ...dependencies, actor: input.actor, deadline: input.deadline },
    ids,
  );
  const summariesCurrent = ids.every((id) => observation.summaries.get(id)) && (await observation.current());
  const current = await reads.page(input.actor, input.id, null, input.deadline);
  if (!isDeepStrictEqual(current.sources, selected.sources)) return zoneUnavailable();

  // Verify mounted source membership after reading the independently disclosed summaries.
  work.select('list', 'id', limit);
  const prior = zoneDigest(step.position);
  if (!(await revalidateZoneUnion(membership, step.position))) {
    if (zoneDigest(step.position) === prior) return zoneUnavailable();
    position.reads.list = step.position;
    return {
      status: 202,
      value: { next: await preparation.progress(position) },
      component: selected.component,
      components: [],
    };
  }
  if (!summariesCurrent) return zoneUnavailable();
  requireAccessDeadline(input.deadline);
  const subjects: ZoneSubjectListItem[] = step.position.rows.map((row) => {
    const summary = observation.summaries.get(row.id)!;
    return {
      id: row.id,
      type: summary.type,
      labels: summary.label ? { [summary.label.language]: summary.label.value } : {},
      summary,
    };
  });
  let next: string | null = null;
  if (!step.position.exhausted) {
    const following = structuredClone(position);
    following.reads.list = { ...step.position, rows: [], exhausted: false };
    next = await preparation.progress(following);
  } else await preparation.finish();
  return {
    status: 200,
    value: { subjects, next },
    component: selected.component,
    components: [...observation.components],
  };
}

export async function readZoneSubjects(
  dependencies: ZoneSourceDependencies & { tokens: KeyRing },
  input: Parameters<typeof composeZoneSubjects>[1],
): Promise<ZoneSubjectListResult> {
  try {
    return await composeZoneSubjects(dependencies, input);
  } catch (cause) {
    const error = zoneReadFailure(cause);
    if (!(error instanceof ProblemError) || PROBLEMS[error.code].status !== 503) throw error;
    throw new ProblemError(error.code, {
      ...(error.detail === undefined ? {} : { detail: error.detail }),
      ...(error.errors === undefined ? {} : { errors: error.errors }),
      ...(error.extensions === undefined ? {} : { extensions: error.extensions }),
      ...(error.effectStatus === undefined ? {} : { effectStatus: error.effectStatus }),
      headers: { 'retry-after': '1', ...error.headers, 'cache-control': 'private, no-store' },
    });
  }
}
