import type { ConceptStatementReader } from '../search/concept-browse-statements.ts';
export { indexedStatement } from './scope-leaf-selection.ts';
import { type SubjectCanonicalNames, type SubjectSourceKeyTraversal as SubjectSourceKeyPages } from './subject-source-key-pages.ts';
import { relationSource } from './search-relations.ts';
import type { Pool, PoolClient } from 'pg';
import { type IndexedSubject, type SubjectSnapshot, type SubjectSource } from '../search/source.ts';
import { type CommandTransaction } from '../command/command.ts';
import { readPartition, type Partition } from '../partition/partition.ts';
import type { IdentityJobRef } from './identity-adapters/identity-epoch-contract.ts';
import type { PublicFilterCost, PublicFilterProjectionFrontier, PublicFilterProjectionPage, PublicFilterProjectionRequest, PublicFilterProjectionRetirement, PublicFilterSource, PublicFilterSourceFactory } from './public-filter-source-contract.ts';
export { readPartition };
type SubjectRow = {
    selection_ready: boolean;
    current_revision: number | null;
    route: number;
    id: string;
    type: string;
    visibility: IndexedSubject['visibility'];
    securityRevision: string;
    currentRelease: string | null;
    redirect: string | null;
};
/** Existing `read` id cap; a larger batch is refused before SQL. */
export declare const SEARCH_SOURCE_SUBJECT_BATCH = 256;
/** `current_facts` current-slot budget per Subject. */
export declare const SEARCH_SOURCE_CURRENT_SLOT_BUDGET = 512;
/** Global adoption selection cap per expanded slot. */
export declare const SEARCH_SOURCE_CURRENT_CANDIDATE_BUDGET = 32;
/** Current name/fact/visibility publication fence used by complete Search traversals. */
export declare const readSearchCanonicalGenerationSql = "SELECT last_value::text,is_called FROM semantic.search_canonical_generation";
export declare function readSearchCanonicalGeneration(pool: CommandTransaction): Promise<string>;
export declare function inSearchSnapshot<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T>;
type SubjectSnapshotObservation = Pick<SubjectSnapshot, 'partition' | 'position'> & {
    emptyBookCredit?: object;
};
type SubjectSnapshotObserver = (client: Pick<PoolClient, 'query'>, observation?: SubjectSnapshotObservation) => Promise<void>;
type BookIndexSourceRow = Readonly<{
    snapshot: SubjectSnapshot;
    emptyCredit: object;
}>;
export declare function readBookIndexCohortHeaders(client: PoolClient, ids: readonly string[]): Promise<{
    keys: {
        id: string;
        route: number;
        home: number;
    }[];
    homes: Map<number, {
        partitionNo: number;
        node: string;
        writeState: import("../partition/partition.ts").WriteState;
        movedTo: string | null;
        epoch: number;
        position: bigint;
    }>;
    cuts: {
        work: SubjectRow;
        epoch: number;
        ready: boolean;
    }[];
} | undefined>;
export declare function subjectSource(pool: Pool, routeKey?: Uint8Array): Omit<SubjectSource, 'read'> & SubjectSourceKeyPages & {
    read(partition: number, ids: readonly string[], observe?: SubjectSnapshotObserver, captureEmptyBookCredit?: boolean): Promise<SubjectSnapshot>;
    readBookIndexSources(ids: readonly string[], observe: (client: Pick<PoolClient, 'query'>, admitted: readonly string[]) => Promise<void>, birth?: true): Promise<ReadonlyMap<string, BookIndexSourceRow>>;
    canonicalNames: SubjectCanonicalNames;
    conceptBrowse: ReturnType<typeof relationSource>['conceptBrowse'];
    readConceptStatements: ConceptStatementReader;
    readCompleteWorkLinks: NonNullable<SubjectSource['readCompleteWorkLinks']>;
};
/** Revalidate retained support using one released snapshot of the installed native Pool. */
export declare function prepareRetainedIdentitySourceProjections(config: Parameters<PublicFilterSourceFactory>[0], input: Readonly<{
    job: IdentityJobRef;
    original: string;
    terminal: string;
    release: string;
    originalSupport: PublicFilterProjectionFrontier | null;
    terminalSupport: PublicFilterProjectionFrontier | null;
    deadline: number;
    phase?: 'original' | 'terminal';
}>): Promise<((tx: CommandTransaction) => Promise<ReadonlyMap<number, Partition> | null>) | null>;
/** Resolve the exact admitted root on the native projection's Source snapshot. */
export declare function readIdentitySourceProjection(config: Parameters<PublicFilterSourceFactory>[0], source: PublicFilterSource, request: Omit<PublicFilterProjectionRequest, 'subject'> & {
    job: IdentityJobRef;
    original: string;
    terminal: string;
}): Promise<{
    status: 'projected';
    projection: Extract<PublicFilterProjectionPage, {
        status: 'progress' | 'complete';
    }> | null;
    cost: PublicFilterCost;
} | {
    status: 'changed' | 'unready' | 'unavailable';
    cost: PublicFilterCost;
    retirement?: PublicFilterProjectionRetirement;
}>;
