import type { CommandTransaction } from '../command/command.ts';
import type { FactRow } from './item.ts';
import globalLinkPreviews from './subject-global-link-previews.sql.d.ts';
export type GlobalRelationPreview = {
    property: string;
    slot: string;
    statement: string;
    target: string | null;
    external: string | null;
    value: 'value' | 'somevalue' | 'novalue';
    order_key: string;
};
export declare function publicGlobalRelationPreviewSql(): string;
export declare const publicBookHolders: {
    sql: string;
    load: (client: import("pg").PoolClient, keys: readonly {
        ordinal: number;
        subject_id: string;
    }[]) => Promise<Map<number, import("./subject-reading-application.ts").SubjectReadRow[]>>;
    properties: (client: import("pg").PoolClient, rows: import("./subject-reading-application.ts").SubjectReadRow[], id: string, scalars: readonly string[], relations: readonly string[]) => {
        views: Map<string, {
            facts: FactRow[];
            resolution?: 'unresolved' | 'suppressed';
        }>;
        previews: {
            property: string;
            slot: string;
            statement: string;
            target: string | null;
            external: string | null;
            value: 'value' | 'somevalue' | 'novalue';
            order_key: string;
        }[];
    } | undefined;
    singleSql: string;
    single: (client: import("pg").PoolClient, subject: string, linkConsumer: string) => Promise<{
        identity: import("./eligibility.ts").SubjectDetailIdentity;
        checkedAt: string;
        terms: import("./subject-reading-application.ts").SubjectReadRow[];
    } | undefined>;
    observe: (client: import("pg").PoolClient, members: readonly {
        subject: string;
        linkConsumer: string;
    }[]) => Promise<Map<number, {
        identity: import("./eligibility.ts").SubjectDetailIdentity;
        checkedAt: string;
        terms: import("./subject-reading-application.ts").SubjectReadRow[];
    }> | undefined>;
};
/** Keep native compact provenance on the preview read's transaction only. */
export declare function readGlobalRelationPreviews(client: CommandTransaction, input: Parameters<typeof globalLinkPreviews.run>[1]): Promise<GlobalRelationPreview[]>;
export type CurrentRelationCandidate = {
    subject: string;
    property: string;
    candidate: string;
    target: string | null;
    external?: string | null;
    value?: 'value' | 'somevalue' | 'novalue';
    anyResolvedTarget?: boolean;
    context?: string;
    defaults?: Readonly<Record<string, 'inherit' | 'suppress'>>;
    slot?: string;
    filter?: string;
    filterProperties?: readonly string[];
    requireRelation?: boolean;
};
export declare function currentRelationKey(candidate: Pick<CurrentRelationCandidate, 'subject' | 'property' | 'candidate'>): string;
/**
 * Resolve only the supplied candidate keys in the caller's repeatable-read snapshot.
 * The caller releases this snapshot before preparing foreign Access evidence.
 */
export declare function currentRelationFacts(client: CommandTransaction, routeKey: Uint8Array | undefined, candidates: readonly CurrentRelationCandidate[], options?: {
    sourceFences?: 'caller';
    previews?: readonly GlobalRelationPreview[];
    /** Detail alone may display deprecated alternatives. They never enter the current relation map. */
    deprecatedBySelection?: Map<FactRow, readonly FactRow[]>;
}): Promise<Map<string, FactRow>>;
