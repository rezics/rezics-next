import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { admitCollectionFilter, FilterError, type CollectionFilter } from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import { observePublicFigureViews } from '../rating/public-figure-http.ts';
import { createRealmRankOrderSource } from '../rating/realm-rank.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import {
  collectionPredicate,
  collectionWindow,
  openCollectionPage,
  type CollectionOrderInput,
} from './collection-order.ts';
import { readCollectionRelevance } from './collection-relevance.ts';
import { createCurrentTextMatcher } from './disclosure/current-text.ts';
import type { CurrentRelationRelease } from './disclosure/check.ts';
import { analyzeInstalledMany } from './engine-analysis.ts';
import { admitProperties, projectFacts, projectHit } from './hits.ts';
import { subjectIndexName } from './indices.ts';
import type { OpenSearch } from './opensearch.ts';
import type { PublicRatingEpoch } from './rating-source.ts';
import { unsupported } from './request.ts';
import type { WorkReceipt } from './scope-execution.ts';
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

function meter(client: OpenSearch, work: ScopeWork, deadline: number): OpenSearch {
  return {
    ...client,
    request(method, path, body, options) {
      const timeoutMs = Math.floor(deadline - Date.now());
      if (timeoutMs <= 0) unavailable();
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

/** No Collection membership or private conditions enter the catalogue planner or a retained Search job. */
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
        reader: actor.kind === 'anonymous' ? actor : { ...actor, scopes: [...new Set(actor.scopes)].sort() },
      },
    },
  });

  const { candidates, bound } = collectionWindow(limit, sort === 'relevance');
  const work = new ScopeWork(scopeAllowance(candidates, randomUUID()));
  // Library settles dispatched work even when it cannot disclose a result.
  function settleFailure(error: unknown): never {
    if (error instanceof Error && 'work' in error && error.work) work.native(error.work as WorkReceipt);
    throw error;
  }
  try {
    const selected = request.population
      ? { realmId: request.population.realm, questionId: STANDARD_QUESTION_ID }
      : undefined;
    const realm = selected && createRealmRankOrderSource({ pool, access, tokens: cursors });
    const authority = realm && selected && (await realm.observeFigureScope(actor, selected, { deadline }));
    const members = await library.source
      .readComplete({
        pool,
        actor,
        access,
        collectionId,
        deadline,
        limit: bound,
        allowance: work.remaining(),
        ...(options.clock && { clock: options.clock }),
      })
      .catch(settleFailure);
    work.native(members.work);
    if (members.subjectIds.length >= bound) unavailable();
    const search = meter(options.client, work, deadline);
    const physical = text || !selected ? await options.index(search) : undefined;
    const index = physical && subjectIndexName(options.prefix, physical.generation);
    const matcher = createCurrentTextMatcher((analyzer, values) =>
      analyzeInstalledMany(search, index, { analyzer, text: values }),
    );
    let order: CollectionOrderInput['order'];
    if (selected) {
      if (!authority || !realm) unavailable();
      order = {
        kind: 'realm',
        read: (subjectIds) => realm.proveFigureBatch(actor, { ...selected, subjectIds }, authority, { deadline }),
      };
    } else if (sort === 'rating') {
      order = { kind: 'global', read: options.ratingEpoch };
    } else if (sort === 'relevance' && text && physical) {
      order = {
        kind: 'relevance',
        read: (ids) => {
          work.consume({ ...zeroScopeWork(), candidateKeys: ids.length });
          return readCollectionRelevance({ search, prefix: options.prefix, ...physical, text, ids, deadline });
        },
      };
    } else if (sort === 'name') order = { kind: 'name' };
    else unsupported('/sort');

    const result = await page(
      {
        source,
        release,
        observeRelease: options.observeRelease,
        order,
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
      },
      predicate,
      {
        ...(physical ?? { generation: release.head, indexUuid: null }),
        digest: members.digest,
        subjectIds: members.subjectIds,
      },
    );
    const facts = hitOptions.properties
      ? await projectFacts(
          source,
          result.page.map(({ subject }) => subject),
          hitOptions.properties,
          hitOptions.languages,
        )
      : undefined;
    const response: PublicSearchPage = {
      subjects: result.page.map(({ subject, figure }, i) => ({
        ...projectHit(subject, hitOptions),
        ...(facts && { facts: facts[i]! }),
        matchEvidence: text ? { state: 'unavailable' } : { state: 'absent' },
        figure,
      })),
      next: result.next,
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
        result.page.map(({ subject }) => subject),
        hitOptions.properties,
        hitOptions.languages,
      );
      if (!isDeepStrictEqual(facts, latest)) throw new ProblemError('search_restart_required');
    }
    await result.finalize();
    if (physical && !isDeepStrictEqual(physical, await options.index(search)))
      throw new ProblemError('search_restart_required');
    await options.observeRelease();
    work.native(await members.revalidate(work.remaining()).catch(settleFailure));
    return response;
  } catch (error) {
    if (error instanceof ScopeWorkExceededError) unsupported('/filter');
    if (error instanceof ProblemError) {
      if (error.code === 'stale_cursor') throw new ProblemError('search_restart_required');
      if (error.code === 'dependency_unavailable') unavailable();
    }
    throw error;
  }
}
