import type { AccessClient } from '../request/access.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import { type RevisionDisclosureMembership } from './revision-disclosure.ts';
import type { HostedChapterTarget, HostedDependencies, HostedPostTarget } from './hosted-chapters-model.ts';
export type HostedBookTargetDocument = Readonly<{
    anchor: AnchoredPosition;
    canonicalBytes: string;
    authorId: string;
    licence: string;
    subjectIds?: string[];
}>;
export type HostedPostConsents = Map<HostedPostTarget, {
    disclosureId: string;
    anchor: AnchoredPosition;
}>;
/** Recheck the immutable disclosure IDs in the catalogue's closing snapshot.
 * Revoking and issuing again cannot replace a selected occurrence's proof. */
export declare function closeHostedPostConsents(client: AccessClient, catalogueId: string, consents: HostedPostConsents): Promise<{
    withheld: Set<Readonly<{
        threadId: string;
        postId: string;
        revisionId: string;
        sha256: string;
    }>>;
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
/** Public targets keep ordinary Content disclosure. A private target can
 * expose metadata only after the Book has selected this exact occurrence and
 * Content observes its current scoped consent and native source chain. */
export declare function discloseHostedBookTargetMetadata(deps: HostedDependencies, target: HostedChapterTarget, membership: RevisionDisclosureMembership, context: ReadContext, language?: string | null, consents?: HostedPostConsents): Promise<{
    anchor: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>;
} | null>;
/** Retain one selected occurrence's membership, source chain and native Access
 * checks so page work cannot replace an observation that changes mid-page. */
export declare function prepareHostedBookTargetMetadata(deps: HostedDependencies, target: HostedChapterTarget, membership: RevisionDisclosureMembership, context: ReadContext, language?: string | null, consents?: HostedPostConsents): Promise<{
    final(verify?: (client: AccessClient) => Promise<void>): Promise<{
        canonicalBytes?: string;
        subjectIds?: string[];
        authorId: string;
        licence: string;
        anchor: Readonly<{
            partition: import("../partition/partition.ts").Partition;
            epoch: number;
            position: bigint;
        }>;
    } | null>;
} | {
    final(): Promise<{
        anchor: Readonly<{
            partition: import("../partition/partition.ts").Partition;
            epoch: number;
            position: bigint;
        }>;
    } | null>;
} | null>;
/** Resolve one exact body through the native Content reader after Book
 * membership has already selected the immutable publication occurrence. */
export declare function readHostedBookTarget(deps: HostedDependencies, target: HostedChapterTarget, membership: RevisionDisclosureMembership, context: ReadContext, language?: string | null, consents?: HostedPostConsents): Promise<HostedBookTargetDocument | null>;
