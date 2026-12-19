import { type KnowledgeProvenance } from './knowledge-portable.ts';
import type { Actor } from '../request/access.ts';
import { type CommandAuthorization } from '../command/command.ts';
import { type KnowledgeCommandContext, type KnowledgeCreateDocumentInput, type KnowledgeCreateNotebookInput, type KnowledgeDependencies, type KnowledgeDocumentInput, type KnowledgeMovePlacementInput, type KnowledgePublicationInput, type KnowledgeRenameNotebookInput, type KnowledgeReviseDocumentInput } from './knowledge-model.ts';
import siblings from './knowledge-siblings.sql.d.ts';
export declare function accountUpdateAuthorization(deps: KnowledgeDependencies, actor: Actor, ownerId: string, context: KnowledgeCommandContext): Promise<CommandAuthorization>;
type SiblingPage = Readonly<{
    omit?: string;
    anchor?: {
        position: string;
        placementId: string;
    };
    direction: 'before' | 'from' | 'after';
    limit: number;
}>;
export declare function knowledgeSiblingQuery(parentId: string | null, input: SiblingPage): typeof siblings;
export declare function createKnowledgeNotebook(deps: KnowledgeDependencies, actor: Actor, input: KnowledgeCreateNotebookInput, context: KnowledgeCommandContext): Promise<import("../command/command.ts").CommandOutcome<{
    notebookId: string;
    structureRevisionId: string;
}>>;
type KnowledgeNotebookIdentity = Readonly<{
    notebookId: string;
    structureRevisionId: string;
}>;
export declare function renameKnowledgeNotebook(deps: KnowledgeDependencies, actor: Actor, notebookId: string, input: KnowledgeRenameNotebookInput, context: KnowledgeCommandContext): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    notebookId: string;
    metadataRevisionId: string;
}>>>;
export declare function createKnowledgeDocument(deps: KnowledgeDependencies, actor: Actor, notebookId: string, input: KnowledgeCreateDocumentInput, context: KnowledgeCommandContext): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    notebookId: string;
    documentId: string;
    placementId: string;
    revisionId: string;
    structureRevisionId: string;
}>>>;
/** Shared destination path: account authority, structure CAS, ancestry, private insert, event and receipt. */
type KnowledgeWrittenDocument = Readonly<{
    notebookId: string;
    documentId: string;
    placementId: string;
    revisionId: string;
    structureRevisionId: string;
}>;
export declare function writeKnowledgeDocument(deps: KnowledgeDependencies, actor: Actor, notebookId: string, placement: Readonly<{
    expectedStructureRevisionId: string;
    parentPlacementId: string | null;
}>, context: KnowledgeCommandContext, source: Readonly<{
    kind: string;
    receiptInput: unknown;
    prepare: (destination: KnowledgeWrittenDocument) => Promise<KnowledgeDocumentPreparation>;
}>): Promise<import("../command/command.ts").CommandOutcome<Readonly<{
    notebookId: string;
    documentId: string;
    placementId: string;
    revisionId: string;
    structureRevisionId: string;
}>>>;
type KnowledgePrivateBasis = Readonly<{
    documentId: string;
    revisionId: string;
}>;
type KnowledgeDocumentPreparation = Readonly<{
    input: KnowledgeDocumentInput;
    provenance: KnowledgeProvenance | null;
    privateBasis?: KnowledgePrivateBasis;
}>;
export type KnowledgeNotebookRestoreReceipt = Readonly<KnowledgeNotebookIdentity & {
    documentCount: number;
}>;
/** One account-home transaction admits and creates a fresh notebook and all its reviewed placements. */
export declare function writeRestoredKnowledgeNotebook(deps: KnowledgeDependencies, actor: Actor, context: KnowledgeCommandContext, source: Readonly<{
    notebook: KnowledgeCreateNotebookInput;
    sha256: string;
    parents: readonly (number | null)[];
    prepare: (destinations: readonly KnowledgeWrittenDocument[]) => readonly KnowledgeDocumentPreparation[];
}>): Promise<import("../command/command.ts").CommandOutcome<Readonly<Readonly<{
    notebookId: string;
    structureRevisionId: string;
}> & {
    documentCount: number;
}>>>;
export declare function moveKnowledgePlacement(deps: KnowledgeDependencies, actor: Actor, notebookId: string, placementId: string, input: KnowledgeMovePlacementInput, context: KnowledgeCommandContext): Promise<import("../command/command.ts").CommandOutcome<{
    notebookId: string;
    placementId: string;
    structureRevisionId: string;
}>>;
export declare function reviseKnowledgeDocument(deps: KnowledgeDependencies, actor: Actor, documentId: string, input: KnowledgeReviseDocumentInput, context: KnowledgeCommandContext, collaboration?: Readonly<{
    notebookId: string;
    authorization?: CommandAuthorization;
}>): Promise<import("../command/command.ts").CommandOutcome<{
    documentId: string;
    revisionId: string;
}>>;
export declare function setKnowledgePublication(deps: KnowledgeDependencies, actor: Actor, documentId: string, input: KnowledgePublicationInput, context: KnowledgeCommandContext): Promise<import("../command/command.ts").CommandOutcome<{
    documentId: string;
    publicationId: string | null;
    revisionId?: string;
}>>;
export {};
