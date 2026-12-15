import type { ListInputHeader } from './list-input-page.ts';
import type { ListHome } from './list-presentation-identity.ts';
type ProvenanceKey = {
    route: number;
    id: string;
    candidate: string;
    revision: number;
};
type OriginRow = {
    id: string;
    candidate: string;
    principal_kind: string | null;
};
export type PublishedFactProof = {
    home: number;
    epoch: number;
    revision: string;
    subject: string;
    inputs: string;
    selected: {
        candidate: string;
        revision: number;
    }[];
    origins: string;
};
export declare const publicationFingerprint: (value: unknown) => string;
export declare function publishedFactHomeMatches(proof: PublishedFactProof, home: ListHome | undefined): boolean;
/** Plan exact selected origins after admission. Only confirm after covering
 * the checkpoint and proving every ordered relation input on this snapshot. */
export declare function publishedFactInputs(proofs: ReadonlyMap<string, PublishedFactProof>, partitions: ReadonlyMap<number, ListHome>, holders: [string, {
    header: ListInputHeader;
    slotInputs: unknown[];
}][]): {
    keys: ProvenanceKey[];
    eligible: number;
    confirm(origins: OriginRow[]): Set<string>;
};
/** Historical editorial receipts can expire without a semantic home revision. */
export declare function confirmPublishedFactProofs(proofs: ReadonlyMap<string, PublishedFactProof>, partitions: ReadonlyMap<number, ListHome>, holders: [string, {
    header: ListInputHeader;
    slotInputs: unknown[];
}][], readOrigins: (keys: ProvenanceKey[]) => Promise<OriginRow[]>): Promise<Set<string>>;
export {};
