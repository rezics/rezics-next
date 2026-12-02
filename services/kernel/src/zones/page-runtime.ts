import {
  documentRead,
  planReads,
  platformRegistry,
  readCost,
  type CompositionDocument,
  type GeoTypeListRead,
  type PageRead as CompositionPageRead,
  type PageReadPlan,
} from '@rezics/composition';
import { parseFilter, type FilterDocument } from '@rezics/filter';
import type { GeoClusterPage } from '@rezics/geo-contract';
import canonicalize from 'canonicalize';
import { isDeepStrictEqual } from 'node:util';
import { admitGroup } from '../access/gates/admission.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { validateGeoScopedClusterRequest } from '../geo/http-schema.ts';
import { ProblemError, PROBLEMS } from '../http/problem.ts';
import { createBuiltinRuntime } from '../library/builtin-runtime.ts';
import { presentationApplication } from '../presentation/page-application.ts';
import { PageReadBudget, preparePageRead, readPage, type PageRead } from '../presentation/reads.ts';
import { observeComposedSlot, uniqueCanonicalRows } from '../search/index.ts';
import type { Actor } from '../request/access.ts';
import { validateHitOptions } from '../search/hits.ts';
import { activeRelease, readRelease } from '../semantic/definitions.ts';
import { readSubjectSummaries, readSubjectSummaryObservation, type SubjectSummary } from '../semantic/summaries.ts';
import { decodeSession, type SessionComponent } from '../tokens/session.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { ZonePageRequest, ZonePageResponse, ZoneSubjectListItem, ZoneSubjectListResponse } from './contract.ts';
import { requireZoneResourceRuntime } from './resource-application.ts';
import { zoneIfMatch } from './resource-commands.ts';
import {
  createZoneMembership,
  zoneDigest,
  zoneUnavailable,
  zoneWork,
  type ZoneMembership,
  type ZonePending,
  type ZoneSourceDependencies,
} from './membership.ts';
import { advanceZoneUnion, initialUnionPosition, revalidateZoneUnion, type ZoneReplayPosition } from './union.ts';
import { zonePageWork, type ZonePagePosition } from './page-work.ts';
import { readZoneGeoList, zoneGeoTypeList, zoneNativeListCount } from './geo-list.ts';

type SelectedZonePage = Awaited<ReturnType<ReturnType<typeof requireZoneResourceRuntime>['reads']['page']>>;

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
  const streams = sourceMembership.streams.map((stream) => ({
    ...stream,
    async member(id: string, pending?: ZonePending) {
      const own = await stream.member(id, pending?.conjunct === 'zone' ? undefined : pending);
      if (own.value !== true)
        return {
          ...own,
          ...(own.pending ? { pending: { ...own.pending, source: 0, conjunct: 'source' as const } } : {}),
        };
      const match = await union.contains(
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

async function composeZoneGeoPage(input: {
  dependencies: ZoneSourceDependencies & { tokens: KeyRing };
  request: Parameters<typeof composeZonePage>[1];
  selected: SelectedZonePage;
  profile: string;
  route: string;
  document: CompositionDocument;
  plan: PageReadPlan;
  list: [key: string, descriptor: GeoTypeListRead];
  languages: readonly string[] | undefined;
  expectedRevision: string | undefined;
  admitGeo(): Promise<void>;
}) {
  const { dependencies, request, selected, profile, route, document, plan, list, languages } = input;
  const [listKey, descriptor] = list;
  const { actor, deadline, id } = request;
  const { geoClusters } = request.body;
  const consumer = zoneDigest({ id, profile, route, sources: selected.sources, descriptor });
  const cursor = new URL(request.request.url).searchParams.get('cursor');
  const release = await readRelease(dependencies.pool, selected.sources.releaseDigest);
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
  const result = await readZoneGeoList(dependencies, {
    actor,
    deadline,
    at: selected.time,
    sources: selected.sources,
    release,
    descriptor,
    consumer,
    ...(cursor ? { cursor } : {}),
    ...(geoClusters ? { geoClusters } : {}),
    ...(languages ? { languages } : {}),
    async revalidate() {
      const current = await requireZoneResourceRuntime(dependencies).reads.page(
        actor,
        id,
        route,
        deadline,
        input.expectedRevision,
      );
      if (!isDeepStrictEqual(current.sources, selected.sources) || !isDeepStrictEqual(current.document, document))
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
      await input.admitGeo();
    },
  });
  if (geoClusters) {
    if (!('items' in result)) return zoneUnavailable();
    requireAccessDeadline(deadline);
    return { status: 200 as const, value: result, component: selected.component, components: [] };
  }
  if (!page || 'items' in result) return zoneUnavailable();
  const components = page.session ? (decodeSession(dependencies.tokens, session.scope, page.session) ?? []) : [];
  if ('status' in result)
    return { status: 202 as const, value: { next: result.next }, component: selected.component, components };
  const observedResult = observeComposedSlot(descriptor, { status: 200, body: result });
  if (!observedResult) return zoneUnavailable();
  page.results[listKey] = observedResult;
  requireAccessDeadline(deadline);
  const value: ZonePageResponse = {
    profile,
    template: { scope: 'route', key: route },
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
  const { geoClusters } = input.body;
  if (geoClusters) {
    if (new URL(input.request.url).searchParams.has('cursor')) throw new ProblemError('invalid_cursor');
    validateGeoScopedClusterRequest(geoClusters);
  }
  const expectedRevision = geoClusters ? zoneIfMatch(input.request.headers.get('if-match') ?? undefined) : undefined;
  const { languages } = validateHitOptions({ languages: input.body.languages });
  requireAccessDeadline(input.deadline);
  const reads = requireZoneResourceRuntime(dependencies).reads;
  const selected = await reads.page(input.actor, input.id, route, input.deadline, expectedRevision);
  let document = selected.document;
  let plan = document === null ? null : planReads(platformRegistry, document, { subject: null });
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
    return composeZoneGeoPage({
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
        template: { scope: 'route', key: route },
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
          .filter((read) => read.kind === 'search')
          .map(readCost)
      : [128],
  );
  const base = { actor: input.actor, at: selected.time, deadline: input.deadline, sources: selected.sources, work };
  const observed = new Map<string, { status: number; body: unknown }>();
  let subject: string | undefined;
  let views: readonly string[] | undefined;
  let template: ZonePageResponse['template'] = { scope: 'route', key: route };
  const components: SessionComponent[] = [];
  let direct: ZoneMembership | undefined;
  let directPending: ZonePending | undefined;
  const retainCompleted =
    route !== null &&
    plan !== null &&
    Object.values(plan.reads).filter((read) => read.kind === 'search' || read.kind === 'members').length === 1;
  const preparation = await zonePageWork(dependencies, {
    id: input.id,
    actor: input.actor,
    body: input.body,
    work,
    retainCompleted,
    basis: zoneDigest({ sources: selected.sources, profile: active.digest }),
    ...(new URL(input.request.url).searchParams.get('cursor')
      ? { cursor: new URL(input.request.url).searchParams.get('cursor')! }
      : {}),
  });
  const position: ZonePagePosition = structuredClone(preparation.position);
  if ('subject' in input.body.target) {
    work.select('target', 'id', 1);
    direct = await createZoneMembership(dependencies, base);
    const prior = position.reads.target;
    const result = await direct.contains(
      input.body.target.subject,
      prior?.basis === direct.basis ? prior.pending : undefined,
    );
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
  budget.admit(
    outstanding.length,
    outstanding.reduce((sum, read) => sum + readCost(read), 0),
  );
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
    const preparedMembership = await zoneTypeListMembership(dependencies, {
      actor: input.actor,
      at: selected.time,
      deadline: input.deadline,
      sources: selected.sources,
      work,
      descriptor,
    });
    if ('status' in preparedMembership) {
      if (preparation.replay) return zoneUnavailable();
      observed.set(zoneObservedReadKey(descriptor, languages), preparedMembership);
      continue;
    }
    const membership = preparedMembership;
    if (preparation.replay) {
      const replay = preparation.replay;
      if (replay.key !== key || replay.position.basis !== membership.basis) return zoneUnavailable();
      prepared.push({ key, membership, position: replay.position, kind: descriptor.kind });
      continue;
    }
    const saved = position.reads[key];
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
  // One native summaries batch over actual selected canonical IDs. It is not a Search page surrogate.
  const ids = [...new Set(prepared.flatMap((read) => read.position.rows.map((row) => row.id)))];
  const summaries = await readSubjectSummaries(
    { ...dependencies, actor: input.actor, deadline: input.deadline },
    ids,
    languages ? { languages } : {},
  );
  for (const read of prepared) {
    const descriptor = plan.reads[read.key]!;
    if (read.position.rows.some((row) => !summaries.get(row.id))) {
      if (preparation.replay) return zoneUnavailable();
      // A retained locator can cease to be readable. Only the native current verdict can repair it;
      // missing summary evidence itself says nothing about membership or exhaustion.
      work.select(
        read.key,
        descriptor.kind === 'search' && !descriptor.body.geo ? descriptor.body.sort : 'id',
        readCost(descriptor),
      );
      const prior = zoneDigest(read.position);
      if (!(await revalidateZoneUnion(read.membership, read.position)) && zoneDigest(read.position) !== prior) {
        return {
          status: 202,
          value: { next: await preparation.progress(position) },
          component: selected.component,
          components,
        };
      }
      return zoneUnavailable();
    }
    const mapped: { id: string; type: string; labels: Record<string, string>; summary: SubjectSummary }[] = [];
    for (const row of read.position.rows) {
      const summary = summaries.get(row.id);
      if (!summary) return zoneUnavailable();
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
    reads: plan.reads,
    session,
    observed,
    budget,
    ...(documents ? { documents } : {}),
    ...(languages ? { languages } : {}),
  });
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
  if (dependent) {
    const current = await reads.page(input.actor, input.id, route, input.deadline);
    if (
      !isDeepStrictEqual(current.sources, selected.sources) ||
      !isDeepStrictEqual(current.document, selected.document)
    )
      return zoneUnavailable();
    if ((await presentationApplication().activeProfile(dependencies.pool))?.digest !== active.digest)
      return zoneUnavailable();
    if (direct && 'subject' in input.body.target) {
      work.select('target', 'id', 1);
      if ((await direct.contains(input.body.target.subject)).value !== true) return zoneUnavailable();
    }
  }
  // Recheck retained rows after ordinary reads and before cursor publication. Unknown final work can itself advance.
  for (const read of prepared) {
    const descriptor = plan.reads[read.key]!;
    work.select(
      read.key,
      descriptor.kind === 'search' && !descriptor.body.geo ? descriptor.body.sort : 'id',
      readCost(descriptor),
    );
    const prior = zoneDigest(read.position);
    if (!(await revalidateZoneUnion(read.membership, read.position))) {
      if (preparation.replay || zoneDigest(read.position) === prior) return zoneUnavailable();
      return {
        status: 202,
        value: { next: await preparation.progress(position) },
        component: selected.component,
        components,
      };
    }
  }
  const following =
    !preparation.replay && prepared.some((read) => !read.position.exhausted) ? structuredClone(position) : undefined;
  if (following) {
    for (const read of prepared)
      if (!read.position.exhausted) {
        const cursor = following.reads[read.key]!;
        cursor.rows = [];
      }
  }
  requireAccessDeadline(input.deadline);
  let continuation: string | null = null;
  const [completed] = prepared;
  if (retainCompleted && completed)
    continuation = await preparation.complete(completed.key, completed.position, following);
  else if (following) continuation = await preparation.progress(following);
  else await preparation.finish();
  for (const read of prepared) {
    const result = page.results[read.key];
    if (result?.status === 200 && result.body && typeof result.body === 'object')
      page.results[read.key] = {
        ...result,
        body: { ...result.body, next: read.position.exhausted ? null : continuation },
      };
  }
  requireAccessDeadline(input.deadline);
  const value: ZonePageResponse = {
    profile: active.digest,
    template,
    document,
    reads: page.results,
    zone: selected.zone,
    ...(subject ? { subject } : {}),
    ...(views ? { views: [...views] } : {}),
  };
  return { value, status: 200, component: selected.component, components };
}

/** Preserve native failure reasons while giving every native 503 the page transport's retry profile. */
export async function readZonePage(...args: Parameters<typeof composeZonePage>): ReturnType<typeof composeZonePage> {
  try {
    return await composeZonePage(...args);
  } catch (error) {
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
  } catch (error) {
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
