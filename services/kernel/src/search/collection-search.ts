import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import canonicalize from 'canonicalize';
import { admitCollectionFilter, FilterError, type CollectionFilter } from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import {
  ORDINARY_COLLECTION_PAGE_LIMIT,
  type CollectionPopulation,
  type CollectionWitness,
  type OrderedCollectionClaim,
  type OrderedCollectionRead,
  type OrderedCollectionTurn,
  type WorkReceipt,
} from '../library/contract/index.ts';
import type { UnbuiltCollectionSource } from './library-scope-port.ts';
import { observePublicFigureViews } from '../rating/public-figure-http.ts';
import { createRealmRankOrderSource, type RealmRankFigureScope } from '../rating/realm-rank.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import { collectionProjection } from './collection-candidates.ts';
import { CollectionCoverageProgress, openCollectionCoverage } from './collection-coverage.ts';
import {
  captureCollection,
  collectionPredicate,
  collectionWindow,
  openCollectionPage,
  orderedSelectionInputs,
  type CollectionOrderInput,
  type CollectionSelection,
} from './collection-order.ts';
import {
  orderedCollectionIdentity,
  orderedCollectionRows,
  sealedCollectionScores,
  seekCollectionPage,
  verifyCollectionPage,
} from './collection-ordered-page.ts';
import {
  closePreparedCollectionRelevance,
  readCollectionRelevance,
  readPreparedCollectionRelevance,
} from './collection-relevance.ts';
import { createCurrentTextMatcher } from './disclosure/current-text.ts';
import type { CurrentRelationRelease } from './disclosure/check.ts';
import { analyzeInstalledMany } from './engine-analysis.ts';
import { admitProperties, projectFacts, projectHit } from './hits.ts';
import { subjectIndexName } from './indices.ts';
import type { OpenSearch } from './opensearch.ts';
import type { PublicRatingEpoch } from './rating-source.ts';
import { unsupported } from './request.ts';
import { scopeAllowance, ScopeWork, ScopeWorkExceededError, zeroScopeWork } from './scope-work.ts';
import type {
  AdmittedSearchRequest,
  PublicSearchPage,
  PublicSearchReadContext,
  SearchPrincipal,
  SearchRequest,
  SearchServiceOptions,
} from './service-contract.ts';

type Options = Pick<SearchServiceOptions, 'pool' | 'source' | 'library' | 'clock' | 'cursors' | 'prefix' | 'client'> & {
  admission: AdmittedSearchRequest;
  collection: CollectionFilter;
  request: SearchRequest;
  principal: SearchPrincipal;
  reader: PublicSearchReadContext;
  now: number;
  release: CurrentRelationRelease;
  observeRelease(): Promise<CurrentRelationRelease>;
  index(search: OpenSearch): Promise<{ generation: number; indexUuid: string }>;
  ratingEpoch(): Promise<PublicRatingEpoch>;
};

function unavailable(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function admit({ collection, release, admission }: Options) {
  try {
    return admitCollectionFilter(collection.filter, release.release, {
      inverse: true,
      ...(admission.spoilerThreshold !== undefined && { spoilerThreshold: admission.spoilerThreshold }),
    });
  } catch (error) {
    if (error instanceof FilterError)
      throw new ProblemError(error.problem, {
        errors: error.errors.map(({ pointer, code }) => ({ pointer: `/filter${pointer}`, code })),
      });
    throw error;
  }
}

function meter(client: OpenSearch, current: () => ScopeWork, deadline: number): OpenSearch {
  return {
    ...client,
    request(method, path, body, options) {
      const timeoutMs = Math.floor(deadline - Date.now());
      if (timeoutMs <= 0) unavailable();
      const work = current();
      return client.request(method, path, body, {
        ...options,
        timeoutMs: Math.min(timeoutMs, options?.timeoutMs ?? Infinity),
        work: {
          bytes: work.remaining().remaining.bytes,
          deadline,
          settle(bytes) {
            work.consume({ ...zeroScopeWork(), bytes, statements: 1 });
          },
        },
      });
    },
  };
}

type Staged =
  | UnbuiltCollectionSource
  | { kind: 'direct'; response: PublicSearchPage }
  | { kind: 'ready'; turn: OrderedCollectionRead; response: PublicSearchPage; watermark: string; requireLive(): void }
  | {
      kind: 'building';
      turn: OrderedCollectionClaim;
      requireLive(): void;
      batch: Parameters<OrderedCollectionClaim['commit']>[0];
      releaseReader: string | null;
    };

function restart(): never {
  throw new ProblemError('search_restart_required');
}

function orderedWork(candidates: number, reservation: string, prior: WorkReceipt): ScopeWork {
  const root = scopeAllowance(candidates, reservation);
  // Empty index probes include the request-mode Members guard, claim and final write.
  const work = new ScopeWork({ ...root, remaining: { ...root.remaining, emptySeeks: 4096 } });
  work.native(prior);
  return work;
}

async function project(
  { source, admission: { hitOptions, text }, reader, now }: Options,
  page: readonly CollectionSelection['point'][],
  next: string | null,
): Promise<PublicSearchPage> {
  const facts = hitOptions.properties
    ? await projectFacts(
        source,
        page.map(({ subject }) => subject),
        hitOptions.properties,
        hitOptions.languages,
      )
    : undefined;
  const response: PublicSearchPage = {
    subjects: page.map(({ subject, figure }, i) => ({
      ...projectHit(subject, hitOptions),
      ...(facts && { facts: facts[i]! }),
      matchEvidence: text ? { state: 'unavailable' } : { state: 'absent' },
      figure,
    })),
    next,
    as_of: new Date(now).toISOString(),
    freshness: { state: 'unavailable' },
  };
  await reader.complete(response);
  if (
    facts &&
    hitOptions.properties?.length &&
    facts.some((row) => Object.values(row).some((values) => values.some((fact) => fact.kind === 'item')))
  ) {
    const latest = await projectFacts(
      source,
      page.map(({ subject }) => subject),
      hitOptions.properties,
      hitOptions.languages,
    );
    if (!isDeepStrictEqual(facts, latest)) throw new ProblemError('search_restart_required');
  }
  return response;
}

function progress(): never {
  throw new ProblemError('index_not_ready', {
    headers: { 'cache-control': 'private, no-store', 'retry-after': '1', 'search-preparation': 'collection' },
  });
}

/** Only Library can admit ordered work. A failed private read never falls through to public discovery. */
export async function readCollectionSearch(options: Options): Promise<PublicSearchPage> {
  const { pool, library, cursors, request, reader, principal, admission, now, release, source } = options;
  const { text, limit, sort, hitOptions } = admission;
  const { deadline, scope } = reader;
  if (!scope?.actor || !library?.source.readComplete) unavailable();
  if (reader.savedCollection || reader.geoConsumer || reader.bookPage || reader.geoClusters || scope.work)
    unsupported('/filter');
  const { actor, access } = scope;
  if (principal !== (actor.kind === 'account' ? `account:${actor.accountId}` : 'anonymous')) unavailable();
  if (request.population && (reader.realmAuthority?.actor !== actor || reader.realmAuthority.access !== access))
    unavailable();
  const { collectionId, residual } = admit(options);
  if (hitOptions.properties) admitProperties(hitOptions.properties, release.release);
  const predicate = collectionPredicate(residual, release);
  const readerBinding =
    actor.kind === 'anonymous'
      ? actor
      : {
          kind: actor.kind,
          accountId: actor.accountId,
          clientId: actor.clientId,
          requestedBy: actor.requestedBy,
          authnEpoch: actor.authnEpoch,
          scopes: [...new Set(actor.scopes)].sort(),
        };
  const page = await openCollectionPage({
    cursors,
    limit,
    now,
    ...(request.cursor !== undefined && { cursor: request.cursor }),
    binding: {
      operation: 'subjects.search.collection',
      principal,
      request: {
        ...admission.bindingRequest,
        reader: readerBinding,
      },
    },
  });

  const { candidates, bound, visitorLimit } = collectionWindow(limit, sort === 'relevance');
  // Realm figures are proved separately. Global order needs each figure in
  // the terminal's snapshot, including for a Collection with no other filter.
  const byGlobalRating = sort === 'rating' && !request.population;
  const expandable =
    (sort === 'name' || sort === 'rating') &&
    !hitOptions.properties?.length &&
    (predicate.useTerms(byGlobalRating)
      ? source.readCandidateTerms
      : collectionProjection(source, release, predicate, byGlobalRating, admission.spoilerThreshold));
  const visitorWindow = expandable ? visitorLimit : Math.min(bound, visitorLimit);
  const reservation = randomUUID();
  let work = new ScopeWork(scopeAllowance(candidates, reservation));
  const route = reader.collectionPreparation;
  const selected = request.population
    ? { realmId: request.population.realm, questionId: STANDARD_QUESTION_ID }
    : undefined;
  const deps = { pool, access, ...(options.clock && { clock: options.clock }) };
  const sourcePort = library.source;
  const ordered = library.members?.ordered;
  const attempt: { turn?: OrderedCollectionTurn; preparing?: boolean } = {};
  const search = meter(options.client, () => work, deadline);

  function settleFailure(error: unknown): never {
    if (error instanceof Error && 'work' in error && error.work) work.native(error.work as WorkReceipt);
    throw error;
  }

  async function stage(rank?: RealmRankFigureScope): Promise<Staged> {
    const requestSource = {
      ...deps,
      actor,
      collectionId,
      deadline,
      limit: bound,
      visitorLimit: visitorWindow,
      allowance: work.remaining(),
    };
    const population: CollectionPopulation | UnbuiltCollectionSource = sourcePort.readPopulation
      ? await sourcePort.readPopulation(requestSource).catch(settleFailure)
      : { kind: 'direct', population: await sourcePort.readComplete(requestSource).catch(settleFailure) };
    if (population.kind === 'unbuilt') {
      attempt.preparing = true;
      work = orderedWork(candidates, reservation, population.work);
      if (!route?.wakeSource || !ordered || actor.kind !== 'account' || request.cursor !== undefined || page.cursor)
        unavailable();
      // Close the exact selection even though the missing source cannot supply rows.
      if (rank) {
        if (!rank.durableBasis) unavailable();
        await rank.read([]);
        await rank.read([]);
      }
      await options.observeRelease();
      return population;
    }
    if (population.kind === 'direct') {
      work.native(population.population.work);
      const { expanded, subjectIds } = population.population;
      if (subjectIds.length >= (expanded ? visitorWindow : bound) || (expanded && !expandable)) unavailable();
    } else {
      attempt.preparing = true;
      work = orderedWork(1000, reservation, population.source.work);
    }
    const physical = text || !selected ? await options.index(search) : undefined;
    const coordinates = physical ?? { generation: release.head, indexUuid: null };
    const index = physical && subjectIndexName(options.prefix, physical.generation);
    const matcher = createCurrentTextMatcher((analyzer, values) =>
      analyzeInstalledMany(search, index, { analyzer, text: values }),
    );
    const common: Omit<CollectionOrderInput, 'order'> = {
      source,
      release,
      observeRelease: options.observeRelease,
      ...(!hitOptions.properties?.length && { termsDeadline: deadline }),
      async normalizeNames(names) {
        if (!index) unavailable();
        const actions = names.map((name_sort) => ({ op: 'index' as const, document: { name_sort } }));
        return (await prepareBoundedSortKeys(search, index, actions)).map(({ document }) => document.name_sort);
      },
      views: (ids) => observePublicFigureViews(pool, ids, deadline),
      ...(residual && { filter: residual }),
      ...(admission.spoilerThreshold !== undefined && { spoilerThreshold: admission.spoilerThreshold }),
      ...(text && { currentText: (subjects) => matcher.matchesTexts(subjects, text) }),
    };
    async function checkCatalogue() {
      if (physical && !isDeepStrictEqual(physical, await options.index(search))) restart();
      await options.observeRelease();
    }
    const global =
      !rank && sort === 'rating' && population.kind === 'ordered' ? await options.ratingEpoch() : undefined;
    let order: CollectionOrderInput['order'];
    if (rank) {
      order = { kind: 'realm', read: rank.read };
    } else if (sort === 'rating') {
      order = { kind: 'global', read: global ? async () => global : options.ratingEpoch };
    } else if (sort === 'name') order = { kind: 'name' };
    else if (sort === 'relevance' && text && physical) {
      order = {
        kind: 'relevance',
        read(ids) {
          work.consume({ ...zeroScopeWork(), candidateKeys: ids.length });
          return readCollectionRelevance({ search, prefix: options.prefix, ...physical, text, ids, deadline });
        },
      };
    } else unsupported('/sort');

    if (population.kind === 'direct') {
      const members = population.population;
      const result = await page({ ...common, order, requirePacket: !!members.expanded }, predicate, {
        ...coordinates,
        digest: members.digest,
        subjectIds: members.subjectIds,
      });
      const response = await project(options, result.page, result.next);
      await result.finalize();
      await checkCatalogue();
      work.native(await members.revalidate(work.remaining()).catch(settleFailure));
      return { kind: 'direct', response };
    }

    if (!route || !ordered || actor.kind !== 'account' || readerBinding.kind !== 'account') unavailable();
    if (rank && !rank.durableBasis) unavailable();
    const members = population.source;
    const observation = canonicalize([
      members.digest,
      release.digest,
      release.head,
      physical ?? null,
      rank?.durableBasis ?? global ?? null,
    ])!;
    const identity = orderedCollectionIdentity(
      page,
      readerBinding,
      collectionId,
      admission,
      observation,
      coordinates.generation,
    );
    const turn = await ordered({
      ...deps,
      actor,
      collectionId,
      deadline,
      source: members,
      reservationId: reservation,
      workClient: await route.workClient(),
      charge: (cost) => work.consume(cost),
      basis: identity.basis,
      observation,
      ...(identity.episode !== undefined && { episode: identity.episode, after: identity.after }),
    });
    attempt.turn = turn;
    if (turn.kind === 'ready') work = orderedWork(2 * limit + 2, reservation, work.receipt());
    const prepared = orderedSelectionInputs(predicate, release, !!text);
    const {
      close,
      requireLive,
      reader: cut,
    } = await openCollectionCoverage({
      ...deps,
      actor,
      deadline,
      source: members,
      previous: turn.watermark,
      work,
      prepared,
      ...(selected ? { rating: { realm: selected.realmId } } : global ? { rating: 'global' as const } : {}),
    });

    const capture = (witnesses: readonly CollectionWitness[]) =>
      captureCollection(
        {
          ...common,
          prepared,
          order,
          ...(turn.kind === 'building' && { termsDeadline: deadline }),
        },
        predicate,
        { ...coordinates, digest: members.digest, subjectIds: witnesses.map(({ terminal }) => terminal) },
      );
    async function finish(witnesses: readonly CollectionWitness[]) {
      work.native(await members.prove(witnesses, work.remaining(), cut).catch(settleFailure));
      await checkCatalogue();
      if (global && !isDeepStrictEqual(global, await options.ratingEpoch())) restart();
      return close();
    }

    if (turn.kind === 'ready') {
      const { rows, next } = await seekCollectionPage(page, identity, turn, cut);
      if (sort === 'relevance') order = { kind: 'sealed-relevance', scores: sealedCollectionScores(rows) };
      const result = await capture(rows);
      verifyCollectionPage(sort, rows, result.rows);
      const response = await project(
        options,
        result.rows.map(({ point }) => point),
        next,
      );
      await result.finalize();
      return { kind: 'ready', turn, response, watermark: await finish(rows), requireLive };
    }

    if (page.cursor) restart();
    const slice = await members
      .advance(turn.after, ORDINARY_COLLECTION_PAGE_LIMIT, work.remaining(), cut)
      .catch(settleFailure);
    work.native(slice.work);
    if (
      slice.witnesses.length > ORDINARY_COLLECTION_PAGE_LIMIT ||
      (slice.next !== null && (!slice.next || slice.next === turn.after))
    )
      unavailable();
    let successor = turn.reader;
    if (sort === 'relevance' && text && physical) {
      // One keyed score observation for both captures. The closing read must
      // still prove the same live text, selection and security revisions.
      let observed: Awaited<ReturnType<typeof readPreparedCollectionRelevance>> | undefined;
      order = {
        kind: 'relevance',
        retained: turn.reader !== null,
        async read(ids) {
          if (!observed) {
            work.consume({ ...zeroScopeWork(), candidateKeys: ids.length });
            observed = await readPreparedCollectionRelevance({
              search,
              prefix: options.prefix,
              ...physical,
              text,
              ids,
              deadline,
              reader: turn.reader,
            });
            successor = observed.reader;
            if ((turn.reader || ids.length) && !successor) restart();
          }
          return observed.hits;
        },
      };
    } else if (turn.reader !== null) restart();
    const result = await capture(slice.witnesses);
    const rows = orderedCollectionRows(sort, slice.witnesses, result.rows);
    await result.finalize();
    const watermark = await finish(slice.witnesses);
    const sealed = slice.next === null;
    return {
      kind: 'building',
      turn,
      requireLive,
      batch: { rows, next: slice.next, watermark, reader: sealed ? null : successor },
      releaseReader: sealed ? successor : null,
    };
  }

  async function advanceCoverage(error: unknown): Promise<never> {
    if (!(error instanceof CollectionCoverageProgress) || !attempt.turn || !route) throw error;
    const { turn } = attempt;
    if (!turn.watermark || !error.watermark || turn.watermark === error.watermark) unavailable();
    await route.authorize(error.requireLive);
    delete attempt.turn;
    await turn.validateThrough(error.watermark);
    error.requireLive();
    return progress();
  }

  try {
    // No derived write or public disclosure until the enclosing selection
    // (including its definitions grant) and originating request close cleanly.
    const pending = selected
      ? createRealmRankOrderSource({ pool, access, tokens: cursors }).withFigureScope(
          actor,
          selected,
          { deadline },
          stage,
        )
      : stage();
    const result = await pending.catch(advanceCoverage);
    if (result.kind === 'direct') return result.response;
    if (!route) unavailable();
    await route.authorize(result.requireLive);
    if (result.kind === 'unbuilt') {
      work.native(await result.wake(await route.workClient(), work.remaining()).catch(settleFailure));
      // Queue admission or reuse proves no advancement of the ordered result.
      unavailable();
    }
    // Each owner command consumes its handle even on a failed compare-and-set.
    // An obsolete command cannot then retire a newer episode.
    delete attempt.turn;
    if (result.kind === 'ready') {
      await result.turn.finish(result.watermark);
      result.requireLive();
      return result.response;
    }
    await result.turn.commit(result.batch);
    if (result.releaseReader) await closePreparedCollectionRelevance(search, result.releaseReader, deadline);
    result.requireLive();
    return progress();
  } catch (error) {
    if (error instanceof ScopeWorkExceededError) {
      if (attempt.preparing) unavailable();
      unsupported('/filter');
    }
    if (error instanceof ProblemError) {
      if (error.code === 'stale_cursor' || error.code === 'search_restart_required') {
        await attempt.turn?.retire().catch((failure: unknown) => {
          if (!(failure instanceof ProblemError && failure.code === 'stale_cursor')) throw failure;
        });
        restart();
      }
      if (error.code === 'dependency_unavailable') unavailable();
    }
    throw error;
  }
}
