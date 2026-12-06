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
const rankWriterRetryWindowMs = 1_000;
const busyPollMs = 100;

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
  let retired: { id: string; index: string; uuid: string; allocation: string } | undefined;
  const refill = async (
    context: BookRankReceiverContext,
    observeBusyWriter?: (retiredGrant: string) => void,
  ): Promise<RefillOutcome> => {
    if (context.signal?.aborted) return 'waiting';
    const selected = await readPublishedBookRankCustody(pool, prefix, lifetime, context);
    if (!selected || context.signal?.aborted) return 'waiting';

    const { target, named, grant: previous } = selected;
    const index = discoveryIndexName(target.prefix, target.generation);
    const retiredForTarget =
      retired?.index === index && retired.uuid === target.uuid && retired.allocation === target.incarnation
        ? retired.id
        : null;
    let retiredId = selected.priorGrant ?? retiredForTarget;
    const current = previous?.matches && previous.state !== 'fencing' ? previous : undefined;
    if (current && !current.lifetimeMatches) return 'waiting';
    if (previous && !current) {
      if ((await retireBookRankGrant(pool, receiver, context, previous.id)) !== 'retired') return 'busy';
      const sameTarget =
        previous.index === index && previous.index_uuid === target.uuid && previous.allocation === target.incarnation;
      retiredId = sameTarget ? previous.id : null;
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
    if (retiredId) retired = { id: retiredId, index, uuid: target.uuid, allocation: target.incarnation };

    const reserveRank = reserve(scorer);
    const { rank, repair, rankWriterBusy } = await reservePublishedBookRankAtCheckpoint(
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
    if (rankWriterBusy && retiredId) observeBusyWriter?.(retiredId);
    if (repair && !context.signal?.aborted) await options.repair?.(repair, context.deadline);
    return 'waiting';
  };

  let admission: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let turn: Promise<void> | undefined;
  let preparing: Promise<ReserveBookRank<BookRankGrant> | undefined> | undefined;
  let queued = false;
  let retries = 0;
  let writerRetry: { retiredGrant: string; until: number } | undefined;

  function retryBusyWriter(retiredGrant: string | undefined) {
    if (!retiredGrant) return false;
    if (writerRetry?.retiredGrant !== retiredGrant) {
      // A retired grant has no signed serving path. Give its exact writer a short chance to yield.
      writerRetry = { retiredGrant, until: Date.now() + rankWriterRetryWindowMs };
    }
    return Date.now() < writerRetry.until;
  }

  function schedule(delay: number) {
    if (!admission || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      const controller = admission;
      if (!controller || turn) return;
      if (preparing) {
        schedule(busyPollMs);
        return;
      }
      const context = { deadline: Date.now() + 5_000, signal: controller.signal };
      let busyWriterAfterGrant: string | undefined;
      turn = refill(context, (retiredGrant) => {
        busyWriterAfterGrant = retiredGrant;
      })
        .catch((): RefillOutcome => 'waiting')
        .then((outcome) => {
          turn = undefined;
          if (admission !== controller) {
            schedule(0);
            return;
          }
          const immediate = queued;
          queued = false;
          const busy = outcome === 'busy' || retryBusyWriter(busyWriterAfterGrant);
          retries = outcome === 'waiting' && !busy ? Math.min(retries + 1, 4) : 0;
          schedule(immediate ? 0 : busy ? busyPollMs : outcome === 'ready' ? 250 : 250 * 2 ** retries);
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
