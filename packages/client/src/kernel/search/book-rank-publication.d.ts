import type { Pool } from 'pg';
import type { DiscoveryTarget } from './account-discovery.ts';
import type { BookRankGrant, BookRankReceiver, BookRankReceiverContext } from './book-rank-receiver.ts';
import { type ReserveBookRank } from './discovery-replacement.ts';
import type { OpenSearch } from './opensearch.ts';
import type { PublicFilterConsumerJob } from './public-filter-consumer-contract.ts';
type RefillOutcome = 'ready' | 'busy' | 'waiting';
export type BookRankPublisher = Readonly<{
    prepare(target: DiscoveryTarget, context: BookRankReceiverContext): Promise<ReserveBookRank<BookRankGrant> | undefined>;
    refill(context: BookRankReceiverContext): Promise<RefillOutcome>;
    wake(): void;
    resume(): void;
    pause(): Promise<void>;
}>;
/** Worker-owned preparation, activation and replenishment for the current published Book pointer. */
export declare function createBookRankPublisher(options: {
    pool: Pool;
    search: OpenSearch;
    receiver: BookRankReceiver;
    prefix: string;
    lifetime: string;
    repair?(job: PublicFilterConsumerJob, deadline: number): Promise<void>;
}): BookRankPublisher;
export {};
