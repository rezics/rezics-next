import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { noEffect, runCommand, withSingleCommandAttempt } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { discoveryConsumer } from './consumer-name.ts';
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

/** Called only for a different, visible winner with the same physical key and external version. */
export function creditOnlyDifference(registry: DiscoveryRegistry, source: unknown, next: Work): boolean {
  const winner = validateDiscoveryDocument(registry, source);
  return (
    winner.owner === 'semantic' &&
    winner.credited_names.length > 0 &&
    completeDiscoveryCredits(winner) &&
    completeDiscoveryCredits(next) &&
    isDeepStrictEqual({ ...winner, credited_names: next.credited_names }, next)
  );
}

export type CreditConflict = {
  key: Extract<DiscoveryKey, { owner: 'semantic' }>;
  position: bigint;
  epoch: number;
};

/** Outside writer custody. A race or an uncertain command leaves the original relay page pending. */
export async function advanceCreditPosition(pool: Pool, target: DiscoveryTarget, conflict: CreditConflict) {
  const { key, position, epoch } = conflict;
  const partition = partitionOf(key.route);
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
        route: key.route,
        source_id: key.id,
        kind: key.kind,
      });
      if (row.admitted !== true) return noEffect(false);
      return { value: true, events: [{ type: DISCOVERY_CREDIT_POSITION_ADVANCED, data: {} }] };
    }),
  );
  if (!result.value || result.epoch !== epoch || result.position !== position + 1n)
    throw new SearchUnavailableError('Discovery credit position changed');
  return result.position;
}
