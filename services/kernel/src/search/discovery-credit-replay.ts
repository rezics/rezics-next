import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { noEffect, runCommand, withSingleCommandAttempt } from '../command/command.ts';
import { jsonArrayParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { discoveryConsumer } from './consumer-name.ts';
import { SEMANTIC_PROJECTION_CHUNK } from './credit-dependent-run.ts';
import { CREDIT_SEARCH_LIMITS, validCreditSearchEntry } from './credit-search.ts';
import { parseCreditedNameEvidence } from './credit-search-query.ts';
import type { DiscoveryKey, DiscoveryRegistry, IndexedDiscoveryDocument } from './discovery.ts';
import { validateDiscoveryDocument } from './discovery-documents.ts';
import creditPosition from './discovery-credit-position.sql';
import { discoveryIndexName } from './indices.ts';
import { SearchUnavailableError } from './opensearch.ts';
import { DISCOVERY_CREDIT_POSITION_ADVANCED } from './query-events.ts';

type Work = Extract<IndexedDiscoveryDocument, { owner: 'semantic' }>;

export function completeDiscoveryCredits(work: Work): boolean {
  const limits = CREDIT_SEARCH_LIMITS;
  const statements = new Set<string>();
  let bytes = 0;
  let previous: unknown;
  let names = new Set<string>();
  if (!work.credit_search_complete) return false;
  for (const entry of work.credited_names) {
    const parsed = parseCreditedNameEvidence(entry);
    if (
      !parsed ||
      !isDeepStrictEqual(parsed, entry) ||
      routeOf(parsed.targetId) === null ||
      routeOf(parsed.statementId) !== work.route
    )
      return false;
    const { name, ...witness } = parsed;
    if (!validCreditSearchEntry({ witness, names: [name], namesComplete: true }, work.id)) return false;
    if (!isDeepStrictEqual(previous, witness)) {
      if (statements.has(witness.statementId)) return false;
      statements.add(witness.statementId);
      previous = witness;
      names = new Set();
    }
    const identity = JSON.stringify(name);
    bytes += Buffer.byteLength(JSON.stringify(entry));
    if (
      statements.size > limits.pages * limits.creditsPerPage ||
      bytes > limits.documentBytes ||
      names.size >= limits.namesPerCreator ||
      names.has(identity)
    )
      return false;
    names.add(identity);
  }
  return true;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Only a complete positive at this exact position can justify an advance. An absent or
 * older winner can authorize ordinary strict dispatch for a pending intent, never settlement. */
export function requiresCreditAdvance(
  registry: DiscoveryRegistry,
  index: string,
  body: unknown,
  next: Work,
  pending: boolean,
): boolean {
  assertCompleteSearch(body);
  const hits = record(body) && record(body.hits) ? body.hits.hits : undefined;
  if (!Array.isArray(hits) || !record(body) || !record(body._shards) || body._shards.total === 0)
    throw new SearchUnavailableError('Discovery credit winner is unavailable');
  if (pending && !completeDiscoveryCredits(next))
    throw new SearchUnavailableError('Discovery pending credit observation is incomplete');
  if (pending && hits.length === 0) return false;
  const hit = hits[0];
  if (
    hits.length !== 1 ||
    !record(hit) ||
    hit._index !== index ||
    hit._id !== next.identity ||
    (typeof hit._version !== 'string' && !Number.isSafeInteger(hit._version))
  )
    throw new SearchUnavailableError('Discovery credit winner is unavailable');
  if (String(hit._version) === next.source_position && isDeepStrictEqual(hit._source, next)) return false;

  const winner = validateDiscoveryDocument(registry, hit._source);
  if (
    winner.owner !== 'semantic' ||
    winner.identity !== next.identity ||
    winner.source_position !== String(hit._version) ||
    !completeDiscoveryCredits(winner)
  )
    throw new SearchUnavailableError('Discovery credit winner changed or is not visible');
  if (pending && BigInt(winner.source_position) < BigInt(next.source_position)) return false;
  if (
    winner.source_position !== next.source_position ||
    !winner.credited_names.length ||
    (!pending && !completeDiscoveryCredits(next)) ||
    !isDeepStrictEqual({ ...winner, credited_names: next.credited_names }, next)
  )
    throw new Error('Native discovery repair winner changed or is not visible');
  return true;
}

export type CreditConflict = {
  copies: { key: Extract<DiscoveryKey, { owner: 'semantic' }>; attempt: string | null }[];
  position: bigint;
  epoch: number;
};

/** Outside writer custody. A race or an uncertain command leaves the original relay page pending. */
export async function advanceCreditPosition(pool: Pool, target: DiscoveryTarget, conflict: CreditConflict) {
  const { copies, position, epoch } = conflict;
  if (!copies.length || copies.length > SEMANTIC_PROJECTION_CHUNK)
    throw new RangeError('Invalid Discovery credit conflict group');
  const partition = partitionOf(copies[0]!.key.route);
  const required = jsonArrayParameter(
    copies.map(({ key, attempt }) => ({ route: key.route, source_id: key.id, kind: key.kind, attempt })),
  );
  const result = await withSingleCommandAttempt(() =>
    runCommand(pool, { maintenance: true, partition }, async (tx) => {
      const row = await nativeSourceQuery(tx, creditPosition, {
        physical_target: discoveryIndexName(target.prefix, target.generation),
        partition_no: partition,
        consumer: discoveryConsumer(target.prefix, target.generation),
        prefix: target.prefix,
        generation: String(target.generation),
        index_uuid: target.uuid,
        incarnation: target.incarnation,
        epoch,
        position: String(position),
        copies: required,
      });
      if (row.admitted !== true) return noEffect(false);
      return { value: true, events: [{ type: DISCOVERY_CREDIT_POSITION_ADVANCED, data: {} }] };
    }),
  );
  if (!result.value || result.epoch !== epoch || result.position !== position + 1n)
    throw new SearchUnavailableError('Discovery credit position changed');
  return result.position;
}
