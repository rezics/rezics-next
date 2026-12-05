import type { Pool } from 'pg';
import type { DiscoveryTarget } from './account-discovery.ts';
import {
  activateBookRankGrant,
  readPublishedBookRankCustody,
  reserveBookRankGrant,
  retireBookRankGrant,
} from './book-rank-grant-custody.ts';
import type { BookRankGrant, BookRankReceiver, BookRankReceiverContext } from './book-rank-receiver.ts';
import type { DiscoveryCandidateRegistration } from './discovery-candidate-coverage.ts';
import { reservePublishedBookRankAtCheckpoint } from './discovery-replacement.ts';
import { discoveryIndexName } from './indices.ts';
import type { OpenSearch } from './opensearch.ts';

export type BookRankPublisher = (
  target: DiscoveryTarget,
  named: DiscoveryCandidateRegistration,
  context: BookRankReceiverContext,
) => Promise<void>;

/** One worker-owned refill turn. Ordinary visitors neither reserve grants nor inspect the receiver. */
export function createBookRankPublisher(options: {
  pool: Pool;
  search: OpenSearch;
  receiver: BookRankReceiver;
  prefix: string;
  lifetime: string;
}): BookRankPublisher {
  const { pool, search, receiver, prefix, lifetime } = options;
  return async (target, named, context) => {
    if (target.prefix !== prefix) return;
    const selected = await readPublishedBookRankCustody(pool, target, named, lifetime, context);
    if (!selected) return;
    const previous = selected.grant;
    const current = previous?.matches && previous.state !== 'fencing' ? previous : undefined;
    if (current && !current.lifetimeMatches) return;
    if (previous && !current) {
      if ((await retireBookRankGrant(pool, receiver, context, previous.id)) !== 'retired') return;
    }
    let knownRollover = false;
    if (current?.state === 'reserved') {
      // Recover a committed reservation even when a separate capture is unavailable.
      if (await activateBookRankGrant(pool, receiver, current.id, context)) return;
    } else if (current) {
      const observed = await receiver.activate(current, context);
      if (observed?.mode === 'active' && (observed.inFlight > 0 || current.slots - observed.spent > current.active))
        return;
      knownRollover = observed !== undefined;
    }
    const index = discoveryIndexName(target.prefix, target.generation);
    const scorer = await receiver.capture({ index, indexUuid: target.uuid }, context);
    if (!scorer || scorer.lifetime !== lifetime) return;

    if (current) {
      if (!knownRollover && current.boot === scorer.boot && current.reader === scorer.reader) return;
      if ((await retireBookRankGrant(pool, receiver, context, current.id)) !== 'retired') return;
    }

    const limit: Pick<BookRankGrant, 'slots' | 'active' | 'expires'> = {
      slots: 64,
      active: 4,
      expires: Date.now() + 60_000,
    };
    const { rank } = await reservePublishedBookRankAtCheckpoint(
      pool,
      search,
      target,
      named,
      context.deadline,
      reserveBookRankGrant(scorer, limit),
    );
    if (rank) await activateBookRankGrant(pool, receiver, rank.id, context);
  };
}
