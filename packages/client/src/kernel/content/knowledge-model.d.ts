import type { KnowledgeReference } from './knowledge-portable.ts';
import type { ContentCommandDependencies } from './commands.ts';
import type { ContentReadDependencies } from './reads.ts';
export declare const KNOWLEDGE_ANCESTOR_LIMIT = 31;
export declare const KNOWLEDGE_REFERENCE_LIMIT = 64;
export declare const KNOWLEDGE_PAGE_LIMIT = 50;
export declare const KNOWLEDGE_OUTLINE_SCAN_LIMIT = 128;
export declare const KNOWLEDGE_ORDER_GAP = 1000000n;
export declare const KNOWLEDGE_REBALANCE_SIDE_LIMIT = 64;
export declare const KNOWLEDGE_REBALANCE_CHANGE_LIMIT: number;
export type KnowledgeStructureChangeKind = 'legacy' | 'baseline' | 'notebook_created' | 'placement_added' | 'placement_moved' | 'placement_reordered';
export type KnowledgeStructureChangeAction = 'placement_added' | 'placement_moved' | 'placement_reordered' | 'order_rebalanced';
export type KnowledgeDependencies = ContentCommandDependencies & ContentReadDependencies;
export type KnowledgeCommandContext = Readonly<{
    idempotencyKey: string;
    deadline: number;
    requestId: string;
}>;
export type KnowledgeReadContext = Readonly<{
    actor: import('../request/access.ts').Actor;
    deadline: number;
}>;
export type KnowledgePageInput = Readonly<{
    limit?: number;
    cursor?: string;
}>;
export type KnowledgeOwnedNotebookPageInput = KnowledgePageInput & Readonly<{
    subjectId?: string;
}>;
export type KnowledgeOutlinePageInput = KnowledgePageInput & Readonly<{
    parentPlacementId?: string;
    revisionId?: string;
    appliedSubjectId?: string;
}>;
export type KnowledgeStructureHistoryInput = KnowledgePageInput;
export type KnowledgeMovePlacementInput = Readonly<{
    expectedStructureRevisionId: string;
    destinationParentPlacementId: string | null;
    beforePlacementId: string | null;
}>;
export type KnowledgeDocumentInput = Readonly<{
    title: string;
    language?: string | null;
    body: unknown;
    licence: string;
    subjectIds: readonly string[];
    references?: readonly KnowledgeReference[];
}>;
export type KnowledgeCreateNotebookInput = Readonly<{
    subjectId: string;
    title: string;
}>;
export type KnowledgeRenameNotebookInput = Readonly<{
    title: string;
    expectedMetadataRevisionId: string;
}>;
export type KnowledgeNotebookRenameReceipt = Readonly<{
    notebookId: string;
    metadataRevisionId: string;
}>;
export type KnowledgeCreateDocumentInput = KnowledgeDocumentInput & Readonly<{
    expectedStructureRevisionId: string;
    parentPlacementId: string | null;
}>;
export type KnowledgeReviseDocumentInput = KnowledgeDocumentInput & Readonly<{
    expectedHeadRevisionId: string;
}>;
export type KnowledgePublicationInput = Readonly<{
    expectedHeadRevisionId: string;
    expectedPublicationId: string | null;
} & ({
    revisionId: null;
    previewSha256?: never;
} | {
    revisionId: string;
    previewSha256: string;
})>;
export type KnowledgeCommandValue = Readonly<{
    notebookId?: string;
    documentId?: string;
    placementId?: string;
    structureRevisionId?: string;
    revisionId?: string;
    publicationId?: string | null;
}>;
export type KnowledgeDocumentView = Readonly<{
    documentId: string;
    notebookId: string;
    publicationId: string | null;
    revisionId: string;
    title: string;
    language: string | null;
    canonicalBytes: string;
    sha256: string;
    licence: string;
    subjectIds: readonly string[];
}>;
export type KnowledgePublicDocumentView = Omit<KnowledgeDocumentView, 'notebookId' | 'publicationId'> & Readonly<{
    sourceSha256: string;
    publicationId: string;
    subjectId: string;
    publishedAt: string;
    authorId: string | null;
}>;
export declare class KnowledgeNotFoundError extends Error {
    constructor();
}
export declare class KnowledgeInvalidInputError extends Error {
    constructor();
}
export declare class KnowledgeInvalidCursorError extends Error {
    constructor();
}
export declare class KnowledgeStaleCursorError extends Error {
    constructor();
}
/** One bounded currentness pass covers the notebook's anchor and this revision's managed Subject references. */
export declare function knowledgeSubjectTargets(subjectId: string, references: readonly string[]): readonly string[];
