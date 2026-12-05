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
import { reservePublishedBookRankAtCheckpoint, type ReserveBookRank } from './discovery-replacement.ts';
import { discoveryIndexName } from './indices.ts';
import type { OpenSearch } from './opensearch.ts';

export type BookRankPublisher = Readonly<{
  prepare(
    target: DiscoveryTarget,
    context: BookRankReceiverContext,
  ): Promise<ReserveBookRank<BookRankGrant> | undefined>;
  activate(id: string, context: BookRankReceiverContext): Promise<boolean>;
  refill(
    target: DiscoveryTarget,
    named: DiscoveryCandidateRegistration,
    context: BookRankReceiverContext,
  ): Promise<void>;
}>;

/** One worker-owned refill turn. Ordinary visitors neither reserve grants nor inspect the receiver. */
export function createBookRankPublisher(options: {
  pool: Pool;
  search: OpenSearch;
  receiver: BookRankReceiver;
  prefix: string;
  lifetime: string;
}): BookRankPublisher {
  const { pool, search, receiver, prefix, lifetime } = options;
  const capture = async (target: DiscoveryTarget, context: BookRankReceiverContext) => {
    if (target.prefix !== prefix) return;
    const index = discoveryIndexName(target.prefix, target.generation);
    const scorer = await receiver.capture({ index, indexUuid: target.uuid }, context);
    if (scorer?.lifetime === lifetime) return scorer;
  };
  const reserve = (scorer: NonNullable<Awaited<ReturnType<typeof capture>>>) =>
    reserveBookRankGrant(scorer, { slots: 64, active: 4, expires: Date.now() + 60_000 });
  const activate = (id: string, context: BookRankReceiverContext) => activateBookRankGrant(pool, receiver, id, context);
  const refill: BookRankPublisher['refill'] = async (target, named, context) => {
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
      if (await activate(current.id, context)) return;
    } else if (current) {
      const observed = await receiver.activate(current, context);
      if (observed?.mode === 'active' && (observed.inFlight > 0 || current.slots - observed.spent > current.active))
        return;
      knownRollover = observed !== undefined;
    }
    const scorer = await capture(target, context);
    if (!scorer) return;

    if (current) {
      if (!knownRollover && current.boot === scorer.boot && current.reader === scorer.reader) return;
      if ((await retireBookRankGrant(pool, receiver, context, current.id)) !== 'retired') return;
    }

    const { rank } = await reservePublishedBookRankAtCheckpoint(
      pool,
      search,
      target,
      named,
      context.deadline,
      reserve(scorer),
    );
    if (rank) await activate(rank.id, context);
  };
  return {
    async prepare(target, context) {
      const scorer = await capture(target, context);
      if (scorer) return reserve(scorer);
    },
    activate,
    refill,
  };
}
