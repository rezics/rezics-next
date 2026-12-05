import type { Pool } from 'pg';
import type { DiscoveryTarget } from './account-discovery.ts';
import {
  activateBookRankGrant,
  readPublishedBookRankCustody,
  readRetiredBookRankProof,
  reserveBookRankGrant,
  retireBookRankGrant,
} from './book-rank-grant-custody.ts';
import type { BookRankGrant, BookRankReceiver, BookRankReceiverContext } from './book-rank-receiver.ts';
import { reservePublishedBookRankAtCheckpoint, type ReserveBookRank } from './discovery-replacement.ts';
import { discoveryIndexName } from './indices.ts';
import type { OpenSearch } from './opensearch.ts';
import type { PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';

type RefillOutcome = 'ready' | 'busy' | 'waiting';

export type BookRankPublisher = Readonly<{
  prepare(
    target: DiscoveryTarget,
    context: BookRankReceiverContext,
  ): Promise<ReserveBookRank<BookRankGrant> | undefined>;
  refill(context: BookRankReceiverContext): Promise<RefillOutcome>;
  wake(): void;
  resume(): void;
  pause(): Promise<void>;
}>;

/** Worker-owned preparation, activation and replenishment for the current published Book pointer. */
export function createBookRankPublisher(options: {
  pool: Pool;
  search: OpenSearch;
  receiver: BookRankReceiver;
  prefix: string;
  lifetime: string;
  repair?(job: PublicFilterConsumerJob, deadline: number): Promise<void>;
}): BookRankPublisher {
  const { pool, search, receiver, prefix, lifetime } = options;
  const capture = async (target: DiscoveryTarget, context: BookRankReceiverContext) => {
    if (target.prefix !== prefix || context.signal?.aborted) return;
    const index = discoveryIndexName(target.prefix, target.generation);
    const scorer = await receiver.capture({ index, indexUuid: target.uuid }, context);
    if (scorer?.lifetime === lifetime && !context.signal?.aborted) return scorer;
  };
  const reserve = (scorer: NonNullable<Awaited<ReturnType<typeof capture>>>) =>
    reserveBookRankGrant(scorer, { slots: 64, active: 4, expires: Date.now() + 60_000 });
  const activate = (id: string, context: BookRankReceiverContext) => activateBookRankGrant(pool, receiver, id, context);
  const refill: BookRankPublisher['refill'] = async (context) => {
    if (context.signal?.aborted) return 'waiting';
    const selected = await readPublishedBookRankCustody(pool, prefix, lifetime, context);
    if (!selected || context.signal?.aborted) return 'waiting';

    const { target, named, grant: previous } = selected;
    let retiredId = selected.priorGrant;
    const current = previous?.matches && previous.state !== 'fencing' ? previous : undefined;
    if (current && !current.lifetimeMatches) return 'waiting';
    if (previous && !current) {
      if ((await retireBookRankGrant(pool, receiver, context, previous.id)) !== 'retired') return 'busy';
      retiredId = previous.id;
    }
    if (!selected.canIssue || context.signal?.aborted) return 'waiting';

    let knownRollover = false;
    if (current?.state === 'reserved') {
      // Recover a committed reservation even when a separate capture is unavailable.
      if (await activate(current.id, context)) return 'ready';
    } else if (current) {
      const observed = await receiver.activate(current, context);
      if (observed?.mode === 'active') {
        const remaining = current.slots - observed.spent;
        const nearingExpiry = current.expires <= Date.now() + 3_000;
        if (!nearingExpiry && remaining > current.active) return remaining > 2 * current.active ? 'ready' : 'busy';
        if (observed.inFlight > 0) return 'busy';
      }
      knownRollover = observed !== undefined;
    }
    const scorer = await capture(target, context);
    if (!scorer) return 'waiting';

    if (current) {
      if (!knownRollover && current.boot === scorer.boot && current.reader === scorer.reader) return 'waiting';
      if ((await retireBookRankGrant(pool, receiver, context, current.id)) !== 'retired') return 'busy';
      retiredId = current.id;
    }
    if (context.signal?.aborted) return 'waiting';

    const reserveRank = reserve(scorer);
    const { rank, repair } = await reservePublishedBookRankAtCheckpoint(
      pool,
      search,
      target,
      named,
      context.deadline,
      async (client, proof) => {
        if (!context.signal?.aborted) return reserveRank(client, proof);
      },
      retiredId ? (client) => readRetiredBookRankProof(client, target, retiredId, scorer.history) : undefined,
    );
    if (rank && !context.signal?.aborted && (await activate(rank.id, context))) return 'ready';
    if (repair && !context.signal?.aborted) await options.repair?.(repair, context.deadline);
    return 'waiting';
  };

  let admission: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let turn: Promise<void> | undefined;
  let preparing: Promise<ReserveBookRank<BookRankGrant> | undefined> | undefined;
  let queued = false;
  let retries = 0;
  function schedule(delay: number) {
    if (!admission || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      const controller = admission;
      if (!controller || turn) return;
      if (preparing) {
        schedule(100);
        return;
      }
      const context = { deadline: Date.now() + 5_000, signal: controller.signal };
      turn = refill(context)
        .catch((): RefillOutcome => 'waiting')
        .then((outcome) => {
          turn = undefined;
          if (admission !== controller) {
            schedule(0);
            return;
          }
          const immediate = queued;
          queued = false;
          retries = outcome === 'waiting' ? Math.min(retries + 1, 4) : 0;
          schedule(immediate ? 0 : outcome === 'busy' ? 100 : outcome === 'ready' ? 250 : 250 * 2 ** retries);
        });
    }, delay);
  }
  return {
    async prepare(target, context) {
      if (!admission || turn || preparing) return;
      const controller = admission;
      preparing = capture(target, { ...context, signal: controller.signal }).then((scorer) => {
        if (scorer && !controller.signal.aborted)
          return async (client, proof) => {
            if (!controller.signal.aborted) return reserve(scorer)(client, proof);
          };
      });
      try {
        return await preparing;
      } finally {
        preparing = undefined;
      }
    },
    refill,
    wake() {
      if (!admission) return;
      if (turn) {
        queued = true;
        return;
      }
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      schedule(0);
    },
    resume() {
      if (admission) return;
      admission = new AbortController();
      retries = 0;
      schedule(0);
    },
    async pause() {
      admission?.abort();
      admission = undefined;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      queued = false;
      await Promise.allSettled([turn, preparing]);
    },
  };
}
