import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { EVENT_LIMITS, isEventSearchPage, type EventSearchPage } from '@rezics/filter';
import type { KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { CollectionPopulation } from '../library/contract/index.ts';
import { beginEventPopulation, seekEventPopulation } from '../semantic/index.ts';
import { openCollectionCoverage } from './collection-coverage.ts';
import { createCurrentTextMatcher } from './disclosure/current-text.ts';
import { analyzeInstalledMany } from './engine-analysis.ts';
import { admitEventSearch, parseEventRequest } from './event-admission.ts';
import { openEventCursor, type EventIndex } from './event-cursor.ts';
import { readDirectEventPage, readGlobalEventPage, type EventPage } from './event-page.ts';
import { eventHitPlan, eventIndexRelations } from './event-query.ts';
import { readRetainedEventPage } from './event-retained.ts';
import { EVENT_BATCH, openEventSelections, restart, unavailable } from './event-selections.ts';
import { SEARCH_GLOBAL_CONTEXT } from './global-context.ts';
import { subjectIndexName } from './indices.ts';
import { SearchOperationError, SearchUnavailableError } from './operation-outcomes.ts';
import { searchSubjectHits } from './query.ts';
import { ScopeWork, ScopeWorkExceededError, scopeAllowance } from './scope-work.ts';
import type { SearchServiceContract, SearchServiceOptions } from './service-contract.ts';

type ExecuteEvents = NonNullable<SearchServiceContract['events']>;
type EventInputs = Parameters<ExecuteEvents>;
type Runtime = Pick<SearchServiceOptions, 'pool' | 'prefix' | 'client' | 'cursors' | 'library'> & {
  clock: KernelClock;
  observeRelease(): Promise<{ digest: string; head?: number } | null>;
  identity(): Promise<string>;
  index(): Promise<EventIndex>;
  publication(generation: number): Promise<string | undefined>;
  runSearch<T>(read: () => Promise<T>): Promise<T>;
};

async function execute(
  runtime: Runtime,
  [principal, request, now, active, reader]: EventInputs,
): Promise<EventSearchPage> {
  const { pool, prefix, client, cursors, clock, library } = runtime;
  const { scope, deadline, zoneConsumer, eventMembership } = reader;
  const { access } = scope;
  const actor = scope.actor ?? unavailable();
  if (principal !== (actor.kind === 'account' ? `account:${actor.accountId}` : 'anonymous')) unavailable();
  // The Zone independently rechecks the fixed source and route. Subject Search already admitted its own request.
  if (zoneConsumer !== undefined) await admitEventSearch({ pool, access, clock }, { actor, deadline });
  const plan = parseEventRequest(request, active.release);
  const { collectionId, criteria, types } = plan;
  if (zoneConsumer !== undefined ? !zoneConsumer || !!collectionId === !!eventMembership : !!eventMembership)
    unavailable();
  if (eventMembership && !eventMembership.basis) unavailable();
  const allowance = scopeAllowance(1000, randomUUID());
  const work = new ScopeWork({ ...allowance, remaining: { ...allowance.remaining, emptySeeks: 4096 } });
  async function authorize() {
    await reader.authorizeEvents();
    if (zoneConsumer !== undefined) await admitEventSearch({ pool, access, clock }, { actor, deadline });
  }
  let population: CollectionPopulation | undefined;
  if (collectionId) {
    const read = library?.source.readPopulation ?? unavailable();
    const source = await read({
      pool,
      access,
      actor,
      clock,
      deadline,
      collectionId,
      allowance: work.remaining(),
      limit: EVENT_BATCH + 1,
      visitorLimit: EVENT_BATCH + 1,
      visitorOrder: true,
    });
    if (source.kind === 'unbuilt') {
      work.native(source.work);
      if (reader.workClient && actor.kind === 'account' && request.cursor === undefined) {
        await authorize();
        source.requireLive();
        work.native(await source.wake(await reader.workClient(), work.remaining()));
      }
      unavailable();
    }
    population = source;
    work.native(source.kind === 'direct' ? source.population.work : source.source.work);
  }

  const identity = await runtime.identity();
  const global = !population && (!criteria.contextId || criteria.contextId === SEARCH_GLOBAL_CONTEXT.id);
  const index = global || plan.text ? await runtime.index() : undefined;
  const matcher = createCurrentTextMatcher((analyzer, values) => {
    if (!index) unavailable();
    return runtime.runSearch(() =>
      analyzeInstalledMany(client, subjectIndexName(prefix, index.generation), {
        analyzer,
        text: values,
      }),
    );
  });
  const { cursor: token, ...submitted } = request;
  const binding = {
    operation: 'subjects.search.events-v1',
    principal,
    request: {
      ...submitted,
      limit: plan.limit,
      zoneConsumer: zoneConsumer ?? null,
      reader:
        actor.kind === 'anonymous'
          ? actor
          : {
              accountId: actor.accountId,
              clientId: actor.clientId,
              requestedBy: actor.requestedBy,
              scopes: [...new Set(actor.scopes)].sort(),
              authnEpoch: actor.authnEpoch,
            },
    },
  };
  const selections = await openEventSelections({ pool, prefix, plan, reader, binding, matcher });
  const direct = population?.kind === 'direct' ? population.population : undefined;
  const members = population && population.kind !== 'direct' ? population.source : undefined;
  const observation = [
    prefix,
    active.digest,
    active.head ?? null,
    identity,
    selections.basis,
    eventMembership?.basis ?? null,
    population?.kind ?? null,
    direct?.digest ?? members?.digest ?? null,
  ];
  const cursor = await openEventCursor(cursors, binding, index, observation, now, token);
  const page: EventPage = {
    plan,
    cursor,
    selections,
    asOf: new Date(now).toISOString(),
    coverage: (previous, source) =>
      openCollectionCoverage({
        pool,
        actor,
        access,
        clock,
        deadline,
        work,
        previous,
        ...(source && { source }),
        // Timeline visibility and exact order depend on the selected work, related Events and Concept graph.
        prepared: { statements: true, foreign: true, properties: new Set() },
      }),
    async finish(coverage, witnesses) {
      if (members) work.native(await members.prove(witnesses ?? [], work.remaining(), coverage.reader));
      if (direct) work.native(await direct.revalidate(work.remaining()));
      await selections.confirm();
      const current = await runtime.observeRelease();
      if (
        !current ||
        current.digest !== active.digest ||
        (active.head !== undefined && current.head !== active.head) ||
        identity !== (await runtime.identity()) ||
        (index && !isDeepStrictEqual(index, await runtime.index()))
      )
        restart();
      const watermark = await coverage.close();
      if (population?.kind === 'visitor') work.native(await population.source.close(work.remaining()));
      await authorize();
      coverage.requireLive();
      return watermark;
    },
  };

  if (direct) return readDirectEventPage(page, direct.subjectIds);
  const shared = { pool, prefix, deadline, work };
  if (members) return readRetainedEventPage(page, { ...shared, source: members });
  if (collectionId) unavailable();
  // Once a native build starts it must finish there, even if the projection becomes usable mid-visit.
  if (global && index && (!cursor.current || cursor.current.mode === 'stream')) {
    const { generation, indexUuid } = index;
    const result = await readGlobalEventPage(page, async (size, after) => {
      const asOf = await runtime.publication(generation);
      if (!asOf) return;
      const confirm = await beginEventPopulation({
        pool,
        deadline,
        target: subjectIndexName(prefix, generation),
        incarnation: indexUuid,
        digest: active.digest,
        routeKey: scope.routeKey,
        properties: eventIndexRelations(criteria).map(({ property }) => property),
      });
      if (!confirm) return;
      const query = eventHitPlan(plan, generation, size, after);
      const { hits } = await runtime.runSearch(() => searchSubjectHits(client, prefix, query));
      return { hits, confirm, asOf };
    });
    if (result) return result;
    if (cursor.current) restart();
  }
  return readRetainedEventPage(page, {
    ...shared,
    candidates: (after, limit) =>
      seekEventPopulation({
        pool,
        types,
        deadline,
        after,
        limit,
        charge: (charge) => work.consume(charge),
      }),
  });
}

/** The installed execution host and every Zone share one reader-bound operation and its native errors. */
export async function readEventSearch(runtime: Runtime, ...input: EventInputs): Promise<EventSearchPage> {
  try {
    const result = await execute(runtime, input);
    const request = input[1];
    if (!isEventSearchPage(result, request.events, request.limit ?? EVENT_LIMITS.defaultPage, request.cursor))
      unavailable();
    return result;
  } catch (error) {
    if (error instanceof ScopeWorkExceededError || error instanceof SearchUnavailableError) unavailable();
    if (error instanceof SearchOperationError) {
      if (error.code === 'index_not_ready' || error.code === 'dependency_unavailable') unavailable();
      throw new ProblemError(error.code, error.errors ? { errors: error.errors } : {});
    }
    if (error instanceof ProblemError) {
      if (error.code === 'stale_cursor') restart();
      if (error.code === 'dependency_unavailable') unavailable();
    }
    throw error;
  }
}
