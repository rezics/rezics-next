import type { Pool } from 'pg';
import { type CommandTransaction } from '../command/command.ts';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
export declare const CANONICAL_GENERATION_PAGE_SIZE = 200;
export type CanonicalGenerationDelivery = Readonly<{
    partition: number;
    generation: string;
}>;
export type CanonicalGenerationPageRequest = Readonly<{
    after: number | null;
    limit: number;
    unannouncedOnly?: true;
}>;
export type CanonicalGenerationReceiver = (tx: CommandTransaction, generation: CanonicalGenerationDelivery, event: CloudEvent) => Promise<Readonly<{
    partition: number;
    canonicalGeneration: string;
    revision: string;
    complete: boolean;
}>>;
/** Only the installed receiver may close an empty projection in the source command. */
export type EmptyCanonicalReceiver = (tx: CommandTransaction, generation: CanonicalGenerationDelivery) => Promise<Awaited<ReturnType<CanonicalGenerationReceiver>> | undefined>;
/** One keyset seek over the existing <=4096 home counters, including retained empty homes.
 * The pending view excludes the installation seed and stays writable so announcement
 * rechecks the same eligibility under the home command.
 * The connection is released before the caller starts any command or foreign work.
 */
export declare function readCanonicalGenerationDeliveryPage(pool: Pool, input: CanonicalGenerationPageRequest, { deadline }: Readonly<{
    deadline: number;
}>): Promise<Readonly<{
    homes: readonly CanonicalGenerationDelivery[];
    after: number | null;
}>>;
/** Announce the retained native generation in the same command as its marker. Recovery also
 * redelivers announced generations until the receiver commits the delivered watermark.
 * Book discovery treats this announcement as publication-only when it is the sole event.
 * Callers making other changes must include their own event in the same command. */
export declare function canonicalGenerationAnnouncement(tx: CommandTransaction, partition: number, unannouncedOnly: boolean): Promise<{
    type: "com.rezics.semantic.canonical-generation.committed.v1";
    data: {
        partition: number;
        generation: string;
    };
}[]>;
/** Each emitted notification uses runCommand's real home envelope.
 * The generation is re-read under that command; a sequence increment or an old event cannot
 * supply it. The native log retains the keyset continuation, so there is no second cursor table.
 * Replays may coalesce to a newer generation, but never reset Rating's existing rebuild cursor.
 *
 * The source emits at most 32 native homes per turn before handing off the next page.
 * This bounds how many relay homes a single recovery wake can place ahead of ordinary traffic.
 * One <=32-row inventory seek, <=32 single-home commands and at most one continuation.
 * An installed empty receiver adds one rank prefix check per announcement. On absence,
 * charge its zero-key rebuild and acknowledgement inside the same command. Independent
 * home commands run in groups of four, and the continuation waits for the entire page.
 */
export declare function resumeCanonicalGenerationDelivery(pool: Pool, input?: CanonicalGenerationPageRequest, coverEmpty?: EmptyCanonicalReceiver): Promise<void>;
/** Run one receiving page under the native home command. A full page commits a continuation
 * with the original notification intact. A terminal page and its checked watermark commit
 * together, so a failed receiver or a bad witness leaves both unchanged.
 */
export declare function deliverCanonicalGenerationEvent(pool: Pool, event: CloudEvent, receive: CanonicalGenerationReceiver): Promise<void>;
/** The partial index is the durable work list. Native mutations move a home
 * back onto it atomically. The cursor only orders attempts within one process.
 * Newer changes behind it and failed commands remain visible on the next lap.
 * Scans release their connection before any of the home commands starts. */
export declare function createCanonicalGenerationSource(pool: Pool, coverEmpty?: EmptyCanonicalReceiver): {
    advance: () => Promise<number>;
    start: () => {
        stop(): Promise<void>;
    };
};
/** Startup replays unacknowledged generations, including those already
 * announced. Only its explicit continuation requires an outbox subscription. */
export declare function createCanonicalGenerationWakeEffect(pool: Pool, coverEmpty?: EmptyCanonicalReceiver): Effect;
