import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { routeOf } from '../route/route.ts';
import {
  DISCOVERY_BOOK_RANK_CUT_KEYS,
  DISCOVERY_BOOK_RANK_SCOPED_KEYS,
  type BookRankCopyCuts,
} from '../semantic/source-binding-port.ts';
import type { PublicFilterProjectionMeaning } from '../semantic/index.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { compileDiscoveryConsumerCapture } from './discovery-filter.ts';
import { discoveryDocumentId } from './discovery-documents.ts';
import type { DiscoveryConsumerCaptureInput, DiscoveryRegistry } from './discovery.ts';
import { discoveryIndexName } from './indices.ts';
import type { OpenSearch } from './opensearch.ts';
import { encode } from './public-filter-codec.ts';
import type { PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';

const statement = {
  name: 'search_discovery_book_rank_delta_v6',
  text: readFileSync(new URL('./discovery-book-rank-delta.sql', import.meta.url), 'utf8'),
};
const globalCut = 'search.discovery_book_rank_copy_cut(i.physical,i.index_uuid)';
const scopedCut = 'search.discovery_book_rank_registered_cut(i.physical,i.index_uuid,r.consumer,';
const scopedStatement = {
  name: 'search_discovery_book_rank_delta_scoped_v3',
  text: statement.text.replace(globalCut, scopedCut + 'b.book_request_capture)'),
};

// Only the retained coordinates differ. Both readers classify the same bounded Book change history.
const windowScope = statement.text.indexOf('), scope AS MATERIALIZED (');
const windowDelta =
  `WITH input(prefix,physical,index_uuid,generation,ceiling) AS (
  VALUES ($3::text,$4::text,$5::text,$6::bigint,$7::integer)
), retained AS MATERIALIZED (
  SELECT g.publication->'cut' AS original,r.consumer,$8::text AS request_capture,true AS index_settled,
    ${globalCut} AS current
  FROM search.book_rank_window w
  JOIN search.public_filter_observation o USING (partition_no,observation)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
  JOIN search.book_rank_grant g ON g.id=w.grant_id
  JOIN search.book_rank_admission a ON a.singleton AND a.erasure_revision=g.erasure_revision
  CROSS JOIN input i
  WHERE (o.partition_no,o.observation,o.queried)=(0,$1,$2)
    AND (g.physical_target,g.index_uuid)=(i.physical,i.index_uuid)
    AND g.activation_receipt IS NOT NULL AND o.state='open'
    AND o.expires_at>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
    AND o.consumer_bootstrap IS NULL AND o.prepared_build IS NOT NULL
    AND r.physical_target=i.physical AND r.state='active'
` + statement.text.slice(windowScope);
const windowStatement = { name: 'search_discovery_book_window_rank_delta_v2', text: windowDelta };
const scopedWindowStatement = {
  name: 'search_discovery_book_window_rank_delta_scoped_v2',
  text: windowDelta.replace(globalCut, scopedCut + '$8::text)'),
};

const maximumChangedBooks = 24;
const discoveryDeltaKeys = 16;
const possible = 'book_rank_possible';
const disjoint = 'book_rank_disjoint';

export type BookRankDelta =
  | Readonly<{ status: 'stable'; cuts?: BookRankCopyCuts }>
  | Readonly<{ status: 'changed' | 'unproven' }>
  | Readonly<{ status: 'disjoint'; cuts: BookRankCopyCuts }>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function hasLiteralBookRankKind(registry: DiscoveryRegistry, meaning: PublicFilterProjectionMeaning): boolean {
  // The copy interval stamps literal Book documents. The type filter can expand
  // to descendants under another pinned release.
  const bookKinds = registry.entries.filter(
    ({ owner, kind }) =>
      owner === 'semantic' && (kind === 'schema:Book' || meaning.release.types[kind]?.bases?.includes('schema:Book')),
  );
  return bookKinds.length === 1 && bookKinds[0]!.kind === 'schema:Book';
}

/** The exact ranked predicate already broadens relation overflow. Each requested
 * current version must report either that predicate or its explicit complement. */
export async function readDiscoveryBookRankDelta(
  input: Readonly<{
    queried: PublicFilterQueriedObservation;
    target: DiscoveryTarget;
    registry: DiscoveryRegistry;
    capture: DiscoveryConsumerCaptureInput;
    requestCapture?: string;
    meaning: PublicFilterProjectionMeaning;
    remainingInputs: number;
    scoped?: boolean;
    retainedWindow?: boolean;
    reserve(keys: number): void;
    read(
      statement: Readonly<{ name: string; text: string }>,
      values: unknown[],
    ): Promise<{ rows: Record<string, unknown>[] }>;
    search: OpenSearch;
  }>,
): Promise<BookRankDelta> {
  const { queried, target, reserve } = input;
  const index = discoveryIndexName(target.prefix, target.generation);
  if (
    queried.snapshot.kind !== (input.retainedWindow ? 'prepared' : 'pit') ||
    (input.retainedWindow && input.requestCapture === undefined) ||
    queried.consumer.incarnation !== target.uuid ||
    queried.consumer.physicalTarget !== index
  )
    return { status: 'unproven' };
  if (!hasLiteralBookRankKind(input.registry, input.meaning)) return { status: 'unproven' };
  const initialScope = input.scoped ? DISCOVERY_BOOK_RANK_SCOPED_KEYS : 0;
  let deltaKeys = discoveryDeltaKeys + initialScope;
  let finalKeys = DISCOVERY_BOOK_RANK_CUT_KEYS + initialScope;
  let limit = Math.min(maximumChangedBooks, input.remainingInputs - deltaKeys - finalKeys - 1);
  if (limit < 0) return { status: 'unproven' };
  const coordinates = [
    queried.snapshot.observation,
    encode(queried),
    target.prefix,
    index,
    target.uuid,
    target.generation,
  ];
  const global = input.retainedWindow ? windowStatement : statement;
  const scoped = input.retainedWindow ? scopedWindowStatement : scopedStatement;
  reserve(deltaKeys);
  let delta = (await input.read(input.scoped ? scoped : global, [...coordinates, limit, input.requestCapture ?? null]))
    .rows[0];
  if (
    !input.scoped &&
    delta?.status === 'unproven' &&
    delta.examined === 0 &&
    record(delta.original_cut) &&
    delta.copy_cut === null
  ) {
    const scopedKeys = discoveryDeltaKeys + DISCOVERY_BOOK_RANK_SCOPED_KEYS;
    deltaKeys += scopedKeys;
    finalKeys += DISCOVERY_BOOK_RANK_SCOPED_KEYS;
    limit = Math.min(maximumChangedBooks, input.remainingInputs - deltaKeys - finalKeys - 1);
    if (limit < 0) return { status: 'unproven' };
    reserve(scopedKeys);
    delta = (await input.read(scoped, [...coordinates, limit, input.requestCapture ?? null])).rows[0];
  }
  if (
    !delta ||
    typeof delta.examined !== 'number' ||
    !Number.isInteger(delta.examined) ||
    delta.examined < 0 ||
    delta.examined > limit + 1
  )
    return { status: 'unproven' };
  reserve(delta.examined);
  if (
    delta.status !== 'complete' ||
    !record(delta.original_cut) ||
    !record(delta.copy_cut) ||
    !Array.isArray(delta.live) ||
    delta.live.length > delta.examined
  )
    return { status: 'unproven' };
  const cuts = { original: delta.original_cut, current: delta.copy_cut };
  if (isDeepStrictEqual(cuts.original, cuts.current)) {
    if (delta.examined !== 0) return { status: 'unproven' };
    return { status: 'stable', ...(input.retainedWindow && { cuts }) };
  }
  if (!delta.live.length) return { status: 'disjoint', cuts };

  const versions = new Map<string, string>();
  for (const row of delta.live) {
    if (
      !record(row) ||
      typeof row.id !== 'string' ||
      typeof row.route !== 'number' ||
      routeOf(row.id) !== row.route ||
      typeof row.version !== 'string' ||
      !/^[1-9][0-9]{0,18}$/.test(row.version)
    )
      return { status: 'unproven' };
    const id = discoveryDocumentId(input.registry, {
      owner: 'semantic',
      kind: 'schema:Book',
      id: row.id,
      route: row.route,
    });
    if (versions.has(id)) return { status: 'unproven' };
    versions.set(id, row.version);
  }
  if (deltaKeys + delta.examined + versions.size + finalKeys > input.remainingInputs) return { status: 'unproven' };
  reserve(versions.size);
  const { query } = compileDiscoveryConsumerCapture(input.capture, input.meaning, input.registry);
  const answer = await input.search.request<unknown>(
    'POST',
    `/${index}/_search`,
    {
      query: {
        bool: {
          filter: [
            { ids: { values: [...versions.keys()] } },
            {
              bool: {
                minimum_should_match: 1,
                should: [
                  { bool: { _name: possible, filter: [query] } },
                  { bool: { _name: disjoint, must_not: [query] } },
                ],
              },
            },
          ],
        },
      },
      size: versions.size,
      version: true,
      track_total_hits: false,
      _source: false,
    },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(answer.body);
  if (
    answer.status !== 200 ||
    !record(answer.body) ||
    !record(answer.body.hits) ||
    !Array.isArray(answer.body.hits.hits) ||
    answer.body.hits.hits.length !== versions.size
  )
    return { status: 'unproven' };
  let changed = false;
  for (const hit of answer.body.hits.hits) {
    if (
      !record(hit) ||
      hit._index !== index ||
      typeof hit._id !== 'string' ||
      (typeof hit._version !== 'string' && !Number.isSafeInteger(hit._version)) ||
      versions.get(hit._id) !== String(hit._version) ||
      !Array.isArray(hit.matched_queries)
    )
      return { status: 'unproven' };
    const matches = hit.matched_queries.includes(possible);
    if (matches === hit.matched_queries.includes(disjoint)) return { status: 'unproven' };
    versions.delete(hit._id);
    changed ||= matches;
  }
  return changed ? { status: 'changed' } : { status: 'disjoint', cuts };
}
