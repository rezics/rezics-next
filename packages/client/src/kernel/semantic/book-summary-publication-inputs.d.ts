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
export declare function readBookSummaryPublicationBasis(client: AccessClient, partitions: readonly number[]): Promise<{
    lineage: string;
    release: {
        digest: string;
        head: number;
    };
    homes: SummaryHome[];
} | undefined>;
/** Read live Summary visibility, lookahead and representative inputs on one closing snapshot. */
export declare function readBookSummaryClosingInputs(client: AccessClient, partitions: readonly number[], subjects: readonly SummaryKey[], representatives: readonly SummaryKey[], lookahead?: string): Promise<{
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
}>;
export {};
