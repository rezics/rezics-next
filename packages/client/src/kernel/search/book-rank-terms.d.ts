import type { BookBirthAnalysis } from './book-birth-analysis.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import type { DiscoveryConsumerCaptureInput } from './discovery.ts';
import type { SubjectDocument } from './document.ts';
import type { OpenSearch } from './opensearch.ts';
/** Counts of distinct native terms, split on the analyzed token rather than the source language. */
export type BookTermCounts = readonly [number, number];
export declare function indexedBookTerms(search: OpenSearch, target: DiscoveryTarget, document: Pick<SubjectDocument, 'names' | 'descriptions'>, birth?: BookBirthAnalysis): Promise<{
    terms: BookTermCounts;
    termSlots?: number[];
} | undefined>;
/** Only positive AND operands with no neutral alternatives supply mandatory terms.
 * The cache holds a digest, two counts and one mandatory slot. Each cold read pays the owner's engine meter.
 */
export declare function createRequiredBookTerms(owner: OpenSearch): (search: OpenSearch, target: DiscoveryTarget, plan: Pick<DiscoveryConsumerCaptureInput, 'text' | 'textField' | 'creditQualifiers'>) => Promise<{
    counts: BookTermCounts;
    slot: number;
} | undefined>;
