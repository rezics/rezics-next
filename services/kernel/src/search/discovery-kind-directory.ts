import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { nativeDiscoveryRegistry } from './account-discovery.ts';
import { decodeSearchCursor, encodeSearchCursor } from './cursor.ts';
import type { DiscoveryKindDirectoryPage } from './discovery-api.ts';
import { readActiveDiscoveryDirectoryScope, resolveDiscoveryOwnerAdapters } from './discovery-owner-registry.ts';
import { discoveryKindDirectory } from './discovery-registry.ts';
import { discoveryAliasMatches } from './generations.ts';
import { discoveryCapabilityMatches } from './discovery-capability.ts';
import { withSearchTurn, searchTurnMetadataProducers } from './search-turn.ts';
import { validateHitOptions } from './hits.ts';
import type { DiscoveryProducerEntry } from './index.ts';
import type { OpenSearch } from './opensearch.ts';

export type DiscoveryKindDirectoryRead = (
  principal: 'anonymous' | `account:${string}`,
  request: { limit: number; cursor?: string; languages?: readonly string[] },
  deadline: number,
) => Promise<DiscoveryKindDirectoryPage>;

type Dependencies = {
  pool: Pool;
  routeKey: Uint8Array;
  search: OpenSearch;
  prefix: string;
  keys: KeyRing;
  clock: KernelClock;
};
const unavailable = () => new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
const restart = () => new ProblemError('search_restart_required');

/** Filter labels depend on the published reader catalogue. Reading them discloses no member of the population. */
export function createDiscoveryKindDirectory(
  config: Dependencies,
  producers: DiscoveryProducerEntry,
): DiscoveryKindDirectoryRead {
  return async (principal, { limit, cursor, languages: inputLanguages }, deadline) => {
    if (!Number.isInteger(limit) || limit < 1 || limit > 8) throw new ProblemError('invalid_request');
    const languages = [...(validateHitOptions({ languages: inputLanguages }).languages ?? ['en'])];
    const binding = { operation: 'discovery.kindDirectory', request: { languages, limit }, principal };
    const now = config.clock().getTime();
    const token = cursor === undefined ? undefined : await decodeSearchCursor(config.keys, binding, cursor, now);
    if (token && !token.ok) {
      if (token.reason === 'expired') throw restart();
      throw new ProblemError('invalid_request', { errors: [{ pointer: '/kindPage/cursor', code: 'invalid_format' }] });
    }
    try {
      return await withSearchTurn({ deadline }, async (turn) => {
        const observe = async () => {
          const opening = await readActiveDiscoveryDirectoryScope(config.pool, config.prefix, turn.deadline);
          if (!opening) throw unavailable();
          const { scope, release, digest: releaseDigest, head } = opening;
          const owners = await resolveDiscoveryOwnerAdapters(
            { ...producers, metadataProducers: searchTurnMetadataProducers(producers.metadataProducers) },
            scope.metadataKinds,
          );
          if (scope.metadataKinds.some((kind) => !owners.metadataProducers[kind])) throw unavailable();
          const requiresBinding = scope.capability !== null || Object.keys(owners.capabilityWitnesses).length > 0;
          if (requiresBinding && !discoveryCapabilityMatches(scope, scope.capability, owners.capabilityWitnesses))
            throw unavailable();
          if (!(await discoveryAliasMatches(turn.search(config.search), scope))) throw unavailable();
          const registry = await nativeDiscoveryRegistry(config.pool, config.routeKey, producers.subjects, {
            release,
            languages,
            accounts: producers.accounts,
            ownerAdapters: owners.ownerAdapters,
            omittedKinds: owners.omittedKinds,
          });
          const entries = discoveryKindDirectory(registry);
          const digest = createHash('sha256')
            .update(
              canonicalize([
                scope.prefix,
                scope.generation,
                scope.uuid,
                scope.incarnation,
                scope.capability,
                releaseDigest,
                head,
                entries,
                owners.omittedKinds,
              ])!,
            )
            .digest('hex');
          return { entries, digest, generation: scope.generation, omitted: owners.omittedKinds };
        };
        const initial = await observe();
        let offset = 0;
        if (token) {
          const [digest, last] = token.after;
          if (token.generation !== initial.generation || digest !== initial.digest) throw restart();
          const index = initial.entries.findIndex((entry) => entry.kind === last);
          if (token.after.length !== 2 || index < 0) throw restart();
          offset = index + 1;
        }
        const selected = initial.entries.slice(offset, offset + limit);
        const next =
          offset + selected.length === initial.entries.length
            ? null
            : await encodeSearchCursor(
                config.keys,
                binding,
                { generation: initial.generation, after: [initial.digest, selected.at(-1)!.kind] },
                now,
              );
        if ((await observe()).digest !== initial.digest) throw restart();
        return {
          kinds: {
            values: selected.map(({ metadata: { id, labels, icon } }) => ({ id, labels, icon })),
            omitted: [...initial.omitted],
            next,
          },
          as_of: config.clock().toISOString(),
        };
      });
    } catch (error) {
      if (error instanceof ProblemError) throw error;
      if (Date.now() >= deadline) throw new ProblemError('deadline_exceeded');
      throw unavailable();
    }
  };
}
