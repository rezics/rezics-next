import { type Extension } from '@rezics/definitions/extension';
import { type Release } from '@rezics/definitions';
import type { FilterRelease } from '@rezics/filter';
import { Pool } from 'pg';
import { type CommandTransaction } from '../command/command.ts';
import type { SubjectGlobalReleaseHeads } from './contract/subject-reading.ts';
/** A published release uses its own digest. A derived layer carries the exact published base used to build it. */
export type DefinitionReleaseSelection = {
    digest: string;
    release: Release;
    baseDigest?: string;
};
type Layer = Required<DefinitionReleaseSelection>;
/** Reuse a verified base body after the caller observes its stored digest or active pointer in its snapshot. */
export declare function verifiedBaseRelease(digest: string): Release | undefined;
/** A cache hit reads the digest only. The cache stores validated, digest-checked bodies, and a release is immutable. */
export declare function readRelease(pool: Pool | CommandTransaction, digest: string, options?: {
    composed?: boolean;
}): Promise<Release | null>;
/** Recover the exact published base through the stored parent chain as part of the same native observation. */
export declare function readReleaseLayer(db: Db, digest: string, options?: {
    composed?: boolean;
}): Promise<Layer | null>;
/** Observe each base digest on the caller's snapshot. Only uncached immutable bodies cross the wire. */
export declare function readBaseReleases(db: Db, digests: readonly string[], requireActiveHome?: boolean, maxColdBodies?: number): Promise<Map<string, Release | null>>;
type ActiveRelease = {
    digest: string;
    head: number;
    release: Release;
};
declare function activeHead(db: Db, mode?: 'native'): Promise<{
    digest: string;
    head: number;
} | null>;
/** Composable pointer for a caller's current Global read snapshot. */
export declare function routeZeroReleasePointer(): string;
/** Resolve a pointer observed in the caller's snapshot, including a cold body read. */
export declare function observedActiveRelease(db: Pick<Pool, 'query'>, head: NonNullable<Awaited<ReturnType<typeof activeHead>>>): Promise<ActiveRelease>;
export declare function activeRelease(pool: Pool | CommandTransaction, mode?: 'native', deadline?: number): Promise<ActiveRelease | null>;
/** Create a live relation-release reader whose native owner can be checked at close. */
export declare function createActiveRelationReleaseObserver(pool: Pool, deadline: number): () => Promise<Readonly<{
    digest: string;
    head: number;
    release: FilterRelease;
    definitions: Release;
}> | null>;
export declare function ownsActiveRelationReleaseObserver(pool: Pool, observe: object, deadline: number): boolean;
/** A Search observation retains its caller's deadline and uncertain-connection policy on both paths. */
export declare function boundedActiveRelease(pool: Pool, deadline: number, deadlineError: () => Error): Promise<ActiveRelease | null>;
type Db = Pool | CommandTransaction;
/** Reuse this validated immutable base body after observing its exact (route 0, digest) row. */
export declare function verifiedBaseReleaseBody(digest: string): Release | undefined;
/** Identify the immutable body already digest-checked by the Definitions owner. This grants no current read. */
export declare function hasVerifiedReleaseDigest(release: Release, digest: string): boolean;
export declare function contextRoute(context: string): number | null;
/** Independently reread one published extension body; never the current head. */
export declare function readPublishedExtension(db: Db, context: string, digest: string): Promise<Extension | null>;
/** Current availability and head are point probes; a cached body supplies immutable meaning. */
export declare function activeExtension(db: Db, context: string): Promise<{
    digest: string;
    head: number;
    extension: Extension;
} | null>;
/** Retained definition meaning/birth evidence, never current Context read eligibility. */
export declare function storedActiveExtension(db: Db, route: number, context: string): Promise<{
    digest: string;
    head: number;
    extension: Extension;
} | null>;
/**
 * Apply Global's extension and the Context's own to the selected published base. Each layer carries that base
 * through to the caller even if its cached body is evicted.
 */
export declare function layeredRelease(db: Db, base: DefinitionReleaseSelection, context: string, persist?: boolean, deadline?: number): Promise<Layer>;
/** Resolve Subject facts against their stored revision and summaries against the current base. */
export declare function readSubjectRevisionReleases(db: Db, digest: string, context: string, includeActive: boolean, observedGlobalHeads?: SubjectGlobalReleaseHeads | null): Promise<{
    active: ActiveRelease | null;
    layer: Required<DefinitionReleaseSelection>;
}>;
/** The base release and its Global interpretation share the same observed pointers. */
export declare function activeGlobalRelease(db: Db, persist?: boolean, deadline?: number): Promise<{
    active: {
        digest: string;
        head: number;
        release: Release;
    };
    global: Required<DefinitionReleaseSelection>;
} | null>;
/**
 * The active release with the terms `context` sees; Global's view is the default. A write passes `persist`, so the
 * composed digest it stores is registered; a read never writes.
 */
export declare function effectiveRelease(pool: Pool, context?: string, persist?: boolean, deadline?: number): Promise<(Layer & {
    head: number;
}) | null>;
/** The Context whose extension a statement on `property` would use, when the property is a Context term. */
export declare function propertyContext(property: string): string | null;
export {};
