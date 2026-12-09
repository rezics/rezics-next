import type { AccessClient } from '../request/access.ts';
import type { ContentCoverRef } from './contract/domain-ports.ts';
type SummaryHome = {
    partition: number;
    epoch: number;
    revision: string | null;
};
export type BookSummaryPublicationBasis = {
    lineage: string;
    release: {
        digest: string;
        head: number;
    };
    homes: SummaryHome[];
};
type RepresentativeSlot = {
    slot_id: string;
    ordinal: number;
};
type RepresentativeRow = RepresentativeSlot & {
    id: string | null;
};
type SummaryKey = {
    route: number;
    partition_no: number;
    id: string;
};
export declare function summaryKeys(ids: readonly string[]): SummaryKey[];
export declare function readSummaryRepresentativeSlots(client: AccessClient, subjects: SummaryKey[]): Promise<Map<string, RepresentativeSlot[]>>;
export type BookSummaryPublicationInputs = {
    basis: BookSummaryPublicationBasis;
    edition: string | null;
    /** A direct image takes precedence. Null means representative slots cannot affect its selection. */
    representatives: RepresentativeSlot[] | null;
    media: string | null;
    reference: ContentCoverRef | null;
    sourceAllowed: boolean;
};
type BasisRow = {
    lineage: string | null;
    release: BookSummaryPublicationBasis['release'] | null;
    homes: SummaryHome[];
};
export declare function readBookSummaryPublicationBasis(client: AccessClient, partitions: readonly number[]): Promise<{
    lineage: string;
    release: {
        digest: string;
        head: number;
    };
    homes: SummaryHome[];
} | undefined>;
export declare function bookSummaryClosingInputsSql({ partitions, routes, ids, lookahead, representatives, }: Record<'partitions' | 'routes' | 'ids' | 'lookahead' | 'representatives', string>): string;
export type BookSummaryClosingRow = BasisRow & {
    visible: string[];
    lookahead_ready: boolean;
    representatives: RepresentativeRow[];
};
export declare function bookSummaryClosingObservation(row: BookSummaryClosingRow | undefined, homeCount: number): {
    basis: {
        lineage: string;
        release: {
            digest: string;
            head: number;
        };
        homes: SummaryHome[];
    } | undefined;
    visible: Set<string>;
    lookaheadReady: boolean;
    selected: Map<string, RepresentativeSlot[]>;
};
export type BookSummaryClosingObservation = ReturnType<typeof bookSummaryClosingObservation>;
/** Read live Summary visibility, lookahead and representative inputs on one closing snapshot. */
export declare function prepareBookSummaryClosingInputs(partitions: readonly number[], subjects: readonly SummaryKey[], representatives: readonly SummaryKey[], lookahead?: string): (client: AccessClient, databaseDeadline?: string) => Promise<{
    row: {
        basis: {
            lineage: string;
            release: {
                digest: string;
                head: number;
            };
            homes: SummaryHome[];
        } | undefined;
        visible: Set<string>;
        lookaheadReady: boolean;
        selected: Map<string, RepresentativeSlot[]>;
    };
    observation?: Readonly<{
        ids: readonly string[];
        at: string;
        live: boolean;
    }>;
}>;
export {};
