import type { Pool } from 'pg';
import type { Access, Actor } from '../request/access.ts';
import type { Fact } from '../search/hits.ts';
import { type SubjectSummary } from '../semantic/summaries.ts';
export type CollectionListFactsDependencies = {
    pool: Pool;
    access: Access;
    actor: Actor;
    routeKey: Uint8Array;
    deadline: number;
};
/**
 * Shared FULL shelf/Collection and future preview attachment boundary. Pass the complete raw prefix,
 * duplicates included, <=100 rows.
 * `revalidate` must reauthorize and compare the caller's current source/membership fence after foreign reads.
 * No checkout may be held when calling this helper. Null/denied subjects are omitted, never given sibling facts.
 * Preview producers must use this same helper once over their globally bounded prefix, not once per Collection.
 */
export declare function attachCollectionListFacts<T extends {
    subjectId: string;
}>(deps: CollectionListFactsDependencies, members: readonly T[], options: {
    languages?: readonly string[];
    revalidate: () => Promise<void>;
}): Promise<(T & {
    subject: SubjectSummary;
    facts: Record<string, Fact[]>;
})[]>;
/** Labels keep withheld assignments. The label reader owns its independent Source observation and raw cursor. */
export declare function readLabelListFacts(deps: CollectionListFactsDependencies, rows: readonly {
    subjectId: string;
}[], languages: readonly string[]): Promise<import("../semantic/copy-work-reader-port.ts").CopyWorkListPresentationResult>;
