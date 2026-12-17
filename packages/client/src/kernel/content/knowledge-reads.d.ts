import { type KnowledgeReference, type KnowledgeProvenance } from './knowledge-portable.ts';
import type { AccessClient } from '../request/access.ts';
import type { ReadContext } from './model.ts';
import { type KnowledgeOutlinePageInput, type KnowledgeOwnedNotebookPageInput, type KnowledgePageInput, type KnowledgeReadContext, type KnowledgeStructureHistoryInput, type KnowledgeStructureChangeAction, type KnowledgeStructureChangeKind, type KnowledgeDependencies } from './knowledge-model.ts';
/** Prepared for one viewer and one addressed notebook by the gated collaboration routes. */
export type KnowledgeNotebookReadCheck = (client: AccessClient) => Promise<boolean>;
/** A public read selects the live pointer or an exact revision retained in the current publication generation.
 * Search may be behind or paused; its candidate is never authority to return an unselected revision. */
export declare function readKnowledgePublicDocument(deps: KnowledgeDependencies, documentId: string, selection: Readonly<{
    revisionId?: string;
}>, context: ReadContext): Promise<{
    value: {
        document: {
            documentId: string;
            revisionId: string;
            title: string;
            language: string | null;
            licence: string;
            subjectIds: string[];
            canonicalBytes: string;
            sha256: string;
            sourceSha256: string;
            references: Readonly<{
                id: string;
                role: "about" | "cites" | "explains" | "inspired-by" | "uses";
                sourceBlockId?: string;
                target: {
                    kind: "subject";
                    subjectId: string;
                } | {
                    kind: "document";
                    documentId: string;
                } | {
                    kind: "conversation";
                    conversationId: string;
                    revisionId: string;
                    messageId: string;
                } | {
                    kind: "revision";
                    documentId: string;
                    revisionId: string;
                    sha256: string;
                    blockId?: string;
                } | null;
            }>[];
            provenance: KnowledgeProvenance | null;
            publicationId: string;
            subjectId: string;
            publishedAt: string;
            authorId: null;
        };
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
/** Select an exact same-owner revision under the complete active ancestry and account authority. */
export declare function readKnowledgePrivateRevision(deps: KnowledgeDependencies, accountId: string, notebookId: string, documentId: string, context: ReadContext, revisionId?: string, action?: 'account:read' | 'account:update', notebookRead?: KnowledgeNotebookReadCheck): Promise<{
    value: Readonly<{
        route: number;
        notebook_id: string;
        owner_account_id: string;
        subject_id: string;
        structure_revision_id: string;
        notebook_title: string;
        document_id: string;
        head_revision_id: string;
        revision_id: string;
        current_publication_id: string | null;
        placement_id: string;
        parent_id: string | null;
        title: string;
        language: string | null;
        reference_manifest: readonly KnowledgeReference[];
        copy_provenance: KnowledgeProvenance | null;
        canonical_bytes: Buffer;
        body_sha256: Buffer;
        licence: string;
        subject_ids: string[];
        author_account_id: string | null;
    }>;
    anchor: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>;
    check: KnowledgeNotebookReadCheck | import("../request/access.ts").AccessCheck;
}>;
/** The private route is same-home only. Full ancestry and account authority are rechecked in the
 * notebook partition snapshot before exact current-head bytes are disclosed. */
export declare function readKnowledgePrivateDocument(deps: KnowledgeDependencies, accountId: string, notebookId: string, documentId: string, context: ReadContext, revisionId?: string, notebookRead?: KnowledgeNotebookReadCheck): Promise<{
    value: {
        document: {
            documentId: string;
            revisionId: string;
            title: string;
            language: string | null;
            canonicalBytes: string;
            sha256: string;
            licence: string;
            subjectIds: string[];
            references: Readonly<{
                id: string;
                role: "about" | "cites" | "explains" | "inspired-by" | "uses";
                sourceBlockId?: string;
                target: {
                    kind: "subject";
                    subjectId: string;
                } | {
                    kind: "document";
                    documentId: string;
                } | {
                    kind: "conversation";
                    conversationId: string;
                    revisionId: string;
                    messageId: string;
                } | {
                    kind: "revision";
                    documentId: string;
                    revisionId: string;
                    sha256: string;
                    blockId?: string;
                } | null;
            }>[];
            provenance: KnowledgeProvenance | null;
            notebookId: string;
            publicationId: string | null;
            placement: {
                placementId: string;
                structureRevisionId: string;
                notebookSubjectId: string;
                notebookTitle: string;
            };
        };
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
/** Reloads an owner's notebook directory with the native encrypted keyset cursor. */
export declare function readKnowledgeOwnedNotebooks(deps: KnowledgeDependencies, accountId: string, query: KnowledgeOwnedNotebookPageInput, context: ReadContext): Promise<{
    value: {
        notebooks: {
            notebookId: string;
            subjectId: string;
            title: string;
            structureRevisionId: string;
            createdAt: string;
        }[];
        next: string | null;
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
/** Reads an exact owned notebook and its current title revision with one primary-key lookup. */
export declare function readKnowledgeNotebookMetadata(deps: KnowledgeDependencies, accountId: string, notebookId: string, context: KnowledgeReadContext, notebookRead?: KnowledgeNotebookReadCheck): Promise<{
    value: {
        notebookId: string;
        title: string;
        subjectId: string;
        metadataRevisionId: string;
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
/** Pages the immediate children of the current selected outline. Each request examines at most
 * 128 indexed siblings and resumes from the last eligible or examined key when rows are sparse. */
export declare function readKnowledgeOutline(deps: KnowledgeDependencies, accountId: string, notebookId: string, query: KnowledgeOutlinePageInput, context: ReadContext, notebookRead?: KnowledgeNotebookReadCheck): Promise<{
    value: {
        notebookId: string;
        structureRevisionId: string;
        parentPlacementId: string | null;
        placements: {
            placementId: string;
            documentId: string;
            parentPlacementId: string | null;
            position: string;
            title: string;
        }[];
        next: string | null;
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
export declare function readKnowledgeHistoricalOutline(deps: KnowledgeDependencies, accountId: string, notebookId: string, revisionId: string, query: KnowledgeOutlinePageInput, context: ReadContext): Promise<{
    value: {
        notebookId: string;
        structureRevisionId: string;
        revisionNumber: string;
        parentPlacementId: string | null;
        placements: {
            placementId: string;
            documentId: string;
            parentPlacementId: string | null;
            position: string;
            title: string;
        }[];
        next: string | null;
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
export declare function readKnowledgeStructureHistory(deps: KnowledgeDependencies, accountId: string, notebookId: string, query: KnowledgeStructureHistoryInput, context: ReadContext): Promise<{
    value: {
        notebookId: string;
        revisions: {
            structureRevisionId: string;
            revisionNumber: string;
            historyAvailable: boolean;
            changeKind: KnowledgeStructureChangeKind;
            createdAt: string;
            changes: {
                placementId: string;
                action: KnowledgeStructureChangeAction;
                previousParentPlacementId: string | null;
                previousPosition: string | null;
                parentPlacementId: string | null;
                position: string;
            }[];
        }[];
        next: string | null;
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
export declare function readKnowledgeDocumentHistory(deps: KnowledgeDependencies, accountId: string, notebookId: string, documentId: string, query: KnowledgePageInput, context: ReadContext): Promise<{
    value: {
        documentId: string;
        revisions: {
            revisionId: string;
            title: string;
            language: string | null;
            sha256: string;
            licence: string;
            createdAt: string;
        }[];
        next: string | null;
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
export declare function readKnowledgeDocumentCompare(deps: KnowledgeDependencies, accountId: string, notebookId: string, documentId: string, revisionIds: readonly [string, string], context: ReadContext, notebookRead?: KnowledgeNotebookReadCheck): Promise<{
    value: {
        documentId: string;
        left: {
            documentId: string;
            revisionId: string;
            title: string;
            language: string | null;
            canonicalBytes: string;
            sha256: string;
            licence: string;
            subjectIds: string[];
            references: Readonly<{
                id: string;
                role: "about" | "cites" | "explains" | "inspired-by" | "uses";
                sourceBlockId?: string;
                target: {
                    kind: "subject";
                    subjectId: string;
                } | {
                    kind: "document";
                    documentId: string;
                } | {
                    kind: "conversation";
                    conversationId: string;
                    revisionId: string;
                    messageId: string;
                } | {
                    kind: "revision";
                    documentId: string;
                    revisionId: string;
                    sha256: string;
                    blockId?: string;
                } | null;
            }>[];
            provenance: KnowledgeProvenance | null;
        };
        right: {
            documentId: string;
            revisionId: string;
            title: string;
            language: string | null;
            canonicalBytes: string;
            sha256: string;
            licence: string;
            subjectIds: string[];
            references: Readonly<{
                id: string;
                role: "about" | "cites" | "explains" | "inspired-by" | "uses";
                sourceBlockId?: string;
                target: {
                    kind: "subject";
                    subjectId: string;
                } | {
                    kind: "document";
                    documentId: string;
                } | {
                    kind: "conversation";
                    conversationId: string;
                    revisionId: string;
                    messageId: string;
                } | {
                    kind: "revision";
                    documentId: string;
                    revisionId: string;
                    sha256: string;
                    blockId?: string;
                } | null;
            }>[];
            provenance: KnowledgeProvenance | null;
        };
    };
    anchors: Readonly<{
        partition: import("../partition/partition.ts").Partition;
        epoch: number;
        position: bigint;
    }>[];
}>;
