import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import canonicalize from 'canonicalize';
import { admitCollectionFilter, FilterError, type CollectionFilter } from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import { ORDINARY_COLLECTION_PAGE_LIMIT } from '../library/contract/collection-page-limits.ts';
import type {
  CollectionPopulation,
  CollectionTitleIndex,
  CollectionWitness,
  OrderedCollectionClaim,
  OrderedCollectionRead,
  OrderedCollectionTurn,
  VisitorCollectionSource,
  WorkDimensions,
  WorkReceipt,
} from '../library/contract/index.ts';
import type { UnbuiltCollectionSource } from './library-scope-port.ts';
import { observePublicFigureViews } from '../rating/public-figure-views.ts';
import { createRealmRankOrderSource, type RealmRankFigureScope } from '../rating/realm-rank.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import { collectionProjection } from './collection-candidates.ts';
import { CollectionCoverageProgress, openCollectionCoverage } from './collection-coverage.ts';
import {
  captureCollection,
  captureTitlePackets,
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
  TITLE_VISIT,
  titleCollectionIdentity,
  verifyCollectionPage,
  visitorCollectionIdentity,
} from './collection-ordered-page.ts';
import {
  closePreparedCollectionRelevance,
  readCollectionRelevance,
  readPreparedCollectionRelevance,
} from './collection-relevance.ts';
import { readTitlePage } from './collection-title-page.ts';
import {
  collectionTitleFormat,
  collectionTitleInstallation,
  verifyCollectionTitleKey,
} from './collection-title-projector.ts';
import { openTitleWindow } from './collection-title-window.ts';
import { openVisitorOrder, visitorReader } from './collection-visit-store.ts';
import { createCurrentTextMatcher } from './disclosure/current-text.ts';
import type { CurrentRelationRelease } from './current-filter-plan.ts';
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
  index(search: OpenSearch, guestTitle: boolean): Promise<{ generation: number; indexUuid: string }>;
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
  | Advanced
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
  const cardTargets = page[0]?.cardTargets;
  if (page.some((point) => point.cardTargets !== cardTargets)) restart();
  const facts = hitOptions.properties
    ? await projectFacts(
        source,
        page.map(({ subject }) => subject),
        hitOptions.properties,
        hitOptions.languages,
        cardTargets,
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
  // Title captures re-read both populations after completion, including withheld dependencies.
  if (
    !cardTargets &&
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

function progress(mode: 'collection' | 'visitor'): never {
  throw new ProblemError('index_not_ready', {
    headers: {
      'cache-control': 'private, no-store',
      'retry-after': mode === 'visitor' ? '0' : '1',
      'search-preparation': mode,
    },
  });
}

type Advanced = { kind: 'advanced'; episode: string; digest: string; title?: true };

/** Amortize a visitor round trip over at most four independently paid steps.
 * Each step reopens all cuts. Never hide a later denial behind earlier progress. */
export async function readCollectionSearch(options: Options): Promise<PublicSearchPage> {
  let previous: Advanced | undefined;
  let reserve = 100;
  const visit = options.reader.collectionVisit;
  for (let i = 0; i < 4; i++) {
    visit?.signal?.throwIfAborted();
    // A committed frontier lets us yield this permit to a waiting request.
    if (previous && visit?.hasSpareCapacity?.() === false) break;
    const start = Date.now();
    const result = await collectionStep(options, previous);
    if (!('kind' in result)) return result;
    previous = result;
    const now = Date.now();
    reserve = Math.max(reserve, 2 * (now - start));
    if (now + reserve >= options.reader.deadline) break;
  }
  return progress('visitor');
}

/** Only Library can admit ordered work. A failed private read never falls through to public discovery. */
async function collectionStep(options: Options, previous?: Advanced): Promise<PublicSearchPage | Advanced> {
  const { pool, library, cursors, request, reader, principal, admission, now, release, source } = options;
  const { text, limit, sort, hitOptions } = admission;
  const { deadline, scope, collectionVisit: visit } = reader;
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
  const visitorPage = page.cursor?.after[0] === 'visitor';
  const titlePage = page.cursor?.after[0] === TITLE_VISIT;
  if ((visitorPage || titlePage) && !visit) restart();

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
  const attempt: {
    turn?: OrderedCollectionTurn;
    preparing?: boolean;
    visitor?: { source: VisitorCollectionSource; digest: string };
  } = {};
  const search = meter(options.client, () => work, deadline);

  function settleFailure(error: unknown): never {
    if (error instanceof Error && 'work' in error && error.work) work.native(error.work as WorkReceipt);
    throw error;
  }

  async function stage(rank?: RealmRankFigureScope): Promise<Staged> {
    const wantsTitles =
      !!visit && !selected && sort === 'name' && (!page.cursor || titlePage) && (!previous || previous.title);
    let hintedFormat: string | undefined;
    function visitorTitleFormat() {
      try {
        return (hintedFormat = collectionTitleFormat(options.prefix, release));
      } catch {
        // Invalid configuration must still fail in its original slot after parent admission.
        return undefined;
      }
    }
    const requestSource = {
      ...deps,
      actor,
      collectionId,
      deadline,
      limit: bound,
      visitorLimit: visitorWindow,
      ...(wantsTitles && actor.kind === 'anonymous' && !text && { visitorTitleFormat }),
      allowance: work.remaining(),
    };
    const population: CollectionPopulation | UnbuiltCollectionSource = sourcePort.readPopulation
      ? await sourcePort
          .readPopulation(visit ? { ...requestSource, visitorOrder: true } : requestSource)
          .catch(settleFailure)
      : { kind: 'direct', population: await sourcePort.readComplete(requestSource).catch(settleFailure) };
    if ((previous || visitorPage || titlePage) && population.kind !== 'visitor') restart();
    if (population.kind === 'visitor' && !visit) unavailable();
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
    const guestTitle =
      actor.kind === 'anonymous' &&
      population.kind === 'visitor' &&
      !!population.source.titles &&
      sort === 'name' &&
      !text;
    // A ready title publication is sufficient for a no-text visit. A text
    // matcher must still open the live allocation and pin that installation.
    if (population.kind === 'visitor' && page.cursor && !visitorPage && !titlePage) restart();
    const textIndex = text ? await options.index(search, guestTitle) : undefined;
    let title: { index: CollectionTitleIndex; format: string } | undefined;
    if (population.kind === 'visitor' && population.source.titles && wantsTitles) {
      const format = hintedFormat ?? collectionTitleFormat(options.prefix, release);
      const installation = textIndex && collectionTitleInstallation(options.prefix, textIndex, release);
      const opening = await population.source.titles(format, work.remaining(), installation).catch(settleFailure);
      work.native(opening.work);
      if (opening.index) {
        if (installation && opening.index.installation !== installation) restart();
        title = { index: opening.index, format };
      }
    }
    if (!title && (titlePage || previous?.title)) restart();
    const physical = textIndex ?? (!title && !selected ? await options.index(search, guestTitle) : undefined);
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
      if (physical && !isDeepStrictEqual(physical, await options.index(search, guestTitle))) restart();
      await options.observeRelease();
    }
    const global = !rank && sort === 'rating' && population.kind !== 'direct' ? await options.ratingEpoch() : undefined;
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

    if (rank && !rank.durableBasis) unavailable();
    const members = population.source;
    const observation = canonicalize([
      members.digest,
      release.digest,
      release.head,
      physical ?? null,
      rank?.durableBasis ?? global ?? null,
    ])!;
    const prepared = orderedSelectionInputs(predicate, release, !!text, admission.spoilerThreshold);
    if (title && population.kind === 'visitor' && visit) {
      const { index, format } = title;
      const identity = titleCollectionIdentity(
        page,
        visit.nonce,
        collectionId,
        canonicalize([observation, format, index.build, index.installation, index.digest, index.lineage])!,
        coordinates.generation,
      );
      if (previous && previous.digest !== identity.basis) restart();
      const window = await openTitleWindow({
        pool,
        prefix: options.prefix,
        basis: identity.slot,
        page: identity.page,
        observation: identity.basis,
        deadline,
        limit,
        charge: (cost) => work.consume(cost),
      });
      if (previous && (previous.episode !== window.episode || !window.state)) restart();
      if (window.state?.ready) work = orderedWork(2 * limit + 2, reservation, work.receipt());
      attempt.visitor = { source: population.source, digest: identity.basis };
      return readTitlePage({
        coverage: { ...deps, actor, deadline, work, prepared },
        index,
        source: population.source,
        identity,
        window,
        limit,
        authorize,
        checkCatalogue,
        settleFailure,
        project: (points, next) => project(options, points, next),
        verify(point, original) {
          try {
            return verifyCollectionTitleKey(format, index.build, point, original);
          } catch {
            restart();
          }
        },
        capture: (batches, display) =>
          captureTitlePackets(
            {
              ...common,
              prepared,
              order,
              termsDeadline: deadline,
              ...(display && hitOptions.properties && { displayProperties: hitOptions.properties }),
            },
            predicate,
            { ...coordinates, digest: identity.basis, batches },
          ),
      });
    }
    const identity =
      population.kind === 'visitor'
        ? visitorCollectionIdentity(
            page,
            visit?.nonce ?? unavailable(),
            collectionId,
            observation,
            coordinates.generation,
          )
        : readerBinding.kind === 'account'
          ? orderedCollectionIdentity(page, readerBinding, collectionId, admission, observation, coordinates.generation)
          : unavailable();
    if (previous && previous.digest !== identity.digest) restart();
    const claim = {
      collectionId,
      deadline,
      source: members,
      reservationId: reservation,
      charge: (cost: WorkDimensions) => work.consume(cost),
      basis: identity.basis,
      observation: identity.observation,
      ...(identity.episode !== undefined && { episode: identity.episode, after: identity.after }),
    };
    let turn: OrderedCollectionTurn;
    if (population.kind === 'visitor') {
      attempt.visitor = { source: population.source, digest: identity.digest };
      turn = await openVisitorOrder({ ...claim, pool, prefix: options.prefix });
      if (previous && previous.episode !== turn.episode) restart();
      // Even validation-only progress on Next belongs to the original seal.
      if (visitorPage && (turn.kind !== 'ready' || turn.episode !== identity.episode || turn.count !== identity.count))
        restart();
    } else {
      if (!route || !ordered || actor.kind !== 'account') unavailable();
      turn = await ordered({ ...deps, ...claim, actor, workClient: await route.workClient() });
    }
    attempt.turn = turn;
    if (turn.kind === 'ready') work = orderedWork(2 * limit + 2, reservation, work.receipt());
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
          ...((turn.kind === 'building' || attempt.visitor) && { termsDeadline: deadline }),
          ...(turn.kind === 'ready' &&
            attempt.visitor &&
            hitOptions.properties && { displayProperties: hitOptions.properties }),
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
    const retained = turn.reader;
    let successor = retained;
    if (sort === 'relevance' && text && physical) {
      // One keyed score observation for both captures. The closing read must
      // still prove the same live text, selection and security revisions.
      let observed: Awaited<ReturnType<typeof readPreparedCollectionRelevance>> | undefined;
      order = {
        kind: 'relevance',
        retained: retained !== null,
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
              reader: retained,
              ...(attempt.visitor && { visit: visitorReader(turn, options.client) }),
            });
            successor = observed.reader;
            if ((retained || ids.length) && !successor) restart();
          }
          return observed.hits;
        },
      };
    } else if (retained !== null) restart();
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
      // Visitor custody moves to the indexed close queue in the seal CAS.
      releaseReader: sealed && !attempt.visitor ? successor : null,
    };
  }

  async function authorize(requireLive: () => void, title?: CollectionTitleIndex) {
    if (attempt.visitor) {
      if (!visit) unavailable();
      const { source } = attempt.visitor;
      if (title?.closeWithSource) visit.signal?.throwIfAborted();
      const joint = title?.closeWithSource?.(source, work.remaining());
      if (joint) work.native(await joint.catch(settleFailure));
      else if (title) work.native(await title.close(work.remaining()).catch(settleFailure));
      visit.signal?.throwIfAborted();
      requireLive();
      if (!joint) work.native(await source.close(work.remaining()).catch(settleFailure));
      await visit.authorize(requireLive);
      visit.signal?.throwIfAborted();
      requireLive();
    } else {
      if (title || !route) unavailable();
      await route.authorize(requireLive);
    }
  }

  function committed(turn: OrderedCollectionTurn): Advanced {
    if (!attempt.visitor) return progress('collection');
    return { kind: 'advanced', episode: turn.episode, digest: attempt.visitor.digest };
  }

  async function advanceCoverage(error: unknown): Promise<Advanced> {
    if (!(error instanceof CollectionCoverageProgress) || !attempt.turn) throw error;
    const { turn } = attempt;
    if (!turn.watermark || !error.watermark || turn.watermark === error.watermark) unavailable();
    await authorize(error.requireLive);
    delete attempt.turn;
    await turn.validateThrough(error.watermark);
    error.requireLive();
    return committed(turn);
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
    if (result.kind === 'advanced') return result;
    if (result.kind === 'direct') return result.response;
    await authorize(result.requireLive);
    if (result.kind === 'unbuilt') {
      if (!route) unavailable();
      work.native(await result.wake(await route.workClient(), work.remaining()).catch(settleFailure));
      // Queue admission or reuse proves no advancement of the ordered result.
      unavailable();
    }
    // Each final command consumes its handle even on a failed compare-and-set.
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
    return committed(result.turn);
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
